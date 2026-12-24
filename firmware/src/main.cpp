#include "battery_monitor.h"
#include "buzzer.h"
#include "durable_queue.h"
#include "esp_sntp.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "oled_display.h"
#include "ota_manager.h"
#include "rc522_reader.h"
#include "reader_provisioning.h"
#include "rgb_led.h"
#include "student_roster.h"
#include "usb_enrollment.h"
#include <HTTPClient.h>
#include <RTClib.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <Wire.h>
#include <atomic>


extern "C" bool verifyRollbackLater() { return true; }

namespace {
constexpr char version[] = "1.2.11";
constexpr int greenLed = 26, redLed = 27, blueLed = 33, buzzerPin = 25,
              usbModePin = 32;
constexpr uint32_t plausibleTime = 1704067200, trustedRtcAge = 7 * 86400;
constexpr size_t batchLimit = 8;
Rc522Reader nfc;
RTC_DS3231 rtc;
Preferences clockState;
DurableQueue queue;
OledDisplay oled;
RgbLed rgbLed;
Buzzer buzzer;
OtaManager otaManager;
StudentRoster roster;
BatteryMonitor battery;
ReaderProvisioning provision;
UsbEnrollment enrollment;
UsbLines<6144> usb;
SemaphoreHandle_t busMutex, queueMutex;
bool usbMode = true, provisioned = false, storageReady = false,
     rtcPresent = false;
std::atomic<bool> readerReady{false};
std::atomic<uint8_t> ledBrightness{85};
std::atomic<uint32_t> syncedRtc{0}, receivedNtp{0}, debounceMs{1500};
std::atomic<int> lastHttp{0};
uint32_t heartbeatMs = 60000, rtcUpdateMs = 21600000, configVersion = 1;
uint32_t authRetryAt = 0;
size_t batchMax = batchLimit;
String bootId;
String locationName;
portMUX_TYPE uiSpinlock = portMUX_INITIALIZER_UNLOCKED;

class Lock {
public:
  explicit Lock(SemaphoreHandle_t mutex) : mutex(mutex) {
    xSemaphoreTake(mutex, portMAX_DELAY);
  }
  ~Lock() { xSemaphoreGive(mutex); }

private:
  SemaphoreHandle_t mutex;
};

bool due(uint32_t deadline) { return int32_t(millis() - deadline) >= 0; }

String uuid() {
  uint8_t b[16];
  esp_fill_random(b, sizeof(b));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  char out[37];
  snprintf(
      out, sizeof(out),
      "%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x",
      b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10], b[11],
      b[12], b[13], b[14], b[15]);
  return out;
}

String iso(uint32_t seconds) {
  const time_t value = seconds;
  struct tm utc;
  gmtime_r(&value, &utc);
  char out[32];
  strftime(out, sizeof(out), "%Y-%m-%dT%H:%M:%S.000Z", &utc);
  return out;
}

String clock12h(uint32_t seconds) {
  if (!seconds)
    return "--:--";
  // Display local IST (UTC+05:30) on OLED while keeping RTC and API payloads in UTC.
  const time_t value = seconds + 19800u;
  struct tm localTm;
  gmtime_r(&value, &localTm);
  char out[12];
  strftime(out, sizeof(out), "%I:%M %p", &localTm);
  return out[0] == '0' ? String(out + 1) : String(out);
}

String clockDate(uint32_t seconds) {
  if (!seconds)
    return "";
  const time_t value = seconds + 19800u;
  struct tm localTm;
  gmtime_r(&value, &localTm);
  char out[16];
  strftime(out, sizeof(out), "%a, %d %b", &localTm);
  return out;
}

struct ClockSample {
  uint32_t seconds;
  const char *source;
  const char *rtcStatus;
};

ClockSample clockSample() {
  Lock lock(busMutex);
  const bool rtcOk = rtcPresent && !rtc.lostPower();
  const uint32_t chipTime = rtcOk ? rtc.now().unixtime() : 0;
  const uint32_t now = time(nullptr);
  const uint32_t last = syncedRtc.load();
  const bool rtcTrusted = last >= plausibleTime && chipTime >= last &&
                          chipTime - last <= trustedRtcAge;
  const bool drift = rtcOk && receivedNtp.load() &&
                     abs(int64_t(chipTime) - int64_t(now)) > 120;
  const char *health = !rtcPresent ? "UNKNOWN"
                       : !rtcOk    ? "LOST_POWER"
                       : drift     ? "DRIFT"
                                   : "OK";
  if (rtcTrusted && !drift)
    return {chipTime, "RTC_SYNCED", health};
  if (receivedNtp.load() && now >= plausibleTime)
    return {now, "NTP", health};
  if (chipTime >= plausibleTime)
    return {chipTime, "RTC_UNSYNCED", health};
  return {0, "MONOTONIC", health};
}

void updateRtc() {
  Lock lock(busMutex);
  const uint32_t now = time(nullptr);
  if (rtcPresent && receivedNtp.load() && now >= plausibleTime) {
    rtc.adjust(DateTime(now));
    if (!rtc.lostPower() &&
        abs(int64_t(rtc.now().unixtime()) - int64_t(now)) <= 2 &&
        clockState.putUInt("last_sync", now) == sizeof(uint32_t))
      syncedRtc = now;
  }
}

void onOtaEvent(bool success) {
  buzzer.play(success ? BuzzerPattern::OtaReady : BuzzerPattern::OtaFailed);
}

void tapSaved(bool knownStudent) {
  rgbLed.flash(knownStudent ? RgbPalette::TapSavedGreen
                            : RgbPalette::OfflineAmber,
               400);
  buzzer.play(knownStudent ? BuzzerPattern::TapRegistered
                           : BuzzerPattern::TapUnknown);
}

void storageFailure() {
  rgbLed.flash(RgbPalette::ErrorRed, 600, 150);
  buzzer.play(BuzzerPattern::ErrorAlert);
}

int request(const char *method, const char *path, const String &body,
            String &response, uint32_t &retryAfter,
            const String &ifNoneMatch = "") {
  retryAfter = 0;
  WiFiClientSecure tls;
  tls.setCACert(provision.rootCa.c_str());
  HTTPClient http;
  http.setConnectTimeout(5000);
  http.setTimeout(25000);
  if (!http.begin(tls, provision.origin + path))
    return -1;
  const char *headers[] = {"Retry-After"};
  http.collectHeaders(headers, 1);
  http.addHeader("X-Device-Id", provision.code);
  http.addHeader("Authorization", "Bearer " + provision.secret);
  if (!ifNoneMatch.isEmpty())
    http.addHeader("If-None-Match", String("\"") + ifNoneMatch + "\"");
  if (strcmp(method, "POST") == 0)
    http.addHeader("Content-Type", "application/json");
  const int status = strcmp(method, "GET") == 0 ? http.GET() : http.POST(body);
  const long seconds = http.header("Retry-After").toInt();
  if (seconds > 0)
    retryAfter = uint32_t(std::min(seconds, 3600L)) * 1000;
  if (status == 200 && http.getSize() <= 131072)
    response = http.getString();
  http.end();
  lastHttp = status;
  if (status == 401 || status == 403)
    authRetryAt = millis() + 300000;
  return status;
}

int post(const char *path, JsonDocument &doc, String &response,
         uint32_t &retryAfter) {
  String body;
  serializeJson(doc, body);
  return request("POST", path, body, response, retryAfter);
}

bool fetchConfig(bool conditional) {
  String body;
  uint32_t retryAfter;
  const int status =
      request("GET", "/api/v1/device/config", "", body, retryAfter,
              conditional ? String(configVersion) : "");
  if (status != 200)
    return conditional && status == 304;
  JsonDocument config;
  if (deserializeJson(config, body))
    return false;
  configVersion = config["config_version"] | configVersion;
  heartbeatMs =
      constrain(config["heartbeat_interval_s"] | 60u, 30u, 300u) * 1000;
  debounceMs = constrain(config["tap_debounce_ms"] | 1500u, 500u, 10000u);
  batchMax = constrain(config["batch_max_events"] | uint32_t(batchLimit), 1u,
                       uint32_t(batchLimit));
  rtcUpdateMs =
      constrain(config["time_sync_interval_h"] | 6u, 1u, 24u) * 3600000;
  buzzer.setEnabled(config["feedback"]["buzzer"] | true);
  const uint32_t rawBrightness = config["feedback"]["led_brightness"] | 85u;
  ledBrightness = uint8_t(rawBrightness > 100u ? 100u : rawBrightness);
  rgbLed.setBrightness(ledBrightness.load());
  const String loc = config["location"]["name"] | "";
  if (!loc.isEmpty()) {
    portENTER_CRITICAL(&uiSpinlock);
    locationName = loc;
    portEXIT_CRITICAL(&uiSpinlock);
    clockState.putString("loc", loc);
  }
  return true;
}

bool fetchRoster() {
  if (!storageReady)
    return false;
  String body;
  uint32_t retryAfter;
  const int status = request("GET", "/api/v1/device/roster", "", body,
                             retryAfter, roster.currentVersion());
  if (status == 304)
    return true;
  if (status != 200)
    return false;
  JsonDocument doc;
  if (deserializeJson(doc, body))
    return false;
  const String newVersion = doc["roster_version"] | "";
  JsonArrayConst cards = doc["cards"].as<JsonArrayConst>();
  if (newVersion.isEmpty() || cards.isNull())
    return false;
  return roster.saveFromJson(cards, newVersion);
}

bool postOtaStatus(const String &targetVersion, const char *state,
                   const String &detailCode, size_t bytes, size_t total,
                   const char *runningVersion, uint32_t chipRevision) {
  const auto clock = clockSample();
  if (clock.seconds < plausibleTime)
    return false;
  JsonDocument body;
  body["device_id"] = provision.code;
  body["target_version"] = targetVersion;
  body["state"] = state;
  body["reported_at"] = iso(clock.seconds);
  auto detail = body["detail"].to<JsonObject>();
  if (!detailCode.isEmpty())
    detail["code"] = detailCode;
  if (total > 0) {
    detail["bytes"] = uint64_t(bytes);
    detail["size"] = uint64_t(total);
    detail["percent"] = int((uint64_t(bytes) * 100u) / total);
  }
  if (runningVersion && *runningVersion)
    detail["running_version"] = runningVersion;
  detail["chip_revision"] = chipRevision;
  String response;
  uint32_t retryAfter;
  const int status =
      post("/api/v1/device/ota/status", body, response, retryAfter);
  return status == 204 || status == 200;
}

uint32_t heartbeat(bool &configured, bool &heartbeatOk) {
  const auto clock = clockSample();
  JsonDocument body;
  body["device_id"] = provision.code;
  body["boot_id"] = bootId;
  body["device_time"] = iso(clock.seconds);
  body["uptime_ms"] = uint64_t(esp_timer_get_time() / 1000);
  body["firmware_version"] = version;
  body["config_version"] = configVersion;
  body["reader_status"] = readerReady ? "OK" : "FAIL";
  body["rtc_status"] = clock.rtcStatus;
  const auto ntp = receivedNtp.load();
  if (ntp)
    body["last_ntp_sync"] = iso(ntp);
  else
    body["last_ntp_sync"] = nullptr;
  body["wifi_rssi_dbm"] = constrain(WiFi.RSSI(), -127, 0);
  const auto bat = battery.sample();
  if (bat.valid && bat.percent >= 0)
    body["battery_pct"] = bat.percent;
  else
    body["battery_pct"] = nullptr;
  body["charging_state"] = bat.chargingState;
  body["reset_reason"] = String(int(esp_reset_reason()));
  {
    Lock lock(queueMutex);
    body["pending_events"] = queue.items.size();
    if (queue.items.empty())
      body["oldest_pending_sequence"] = nullptr;
    else
      body["oldest_pending_sequence"] = queue.items.front();
    body["last_sequence"] = queue.lastSequence();
    body["storage_used_pct"] = storageReady ? queue.usedPercent() : 100;
    if (!storageReady || queue.corruptionCount) {
      auto log = body["logs"].to<JsonArray>().add<JsonObject>();
      log["ts"] = iso(clock.seconds);
      log["level"] = "ERROR";
      log["code"] = storageReady ? "QUEUE_CORRUPTION" : "QUEUE_UNAVAILABLE";
      log["detail"]["count"] = queue.corruptionCount;
    }
  }
  String response;
  uint32_t retryAfter;
  if (post("/api/v1/device/heartbeat", body, response, retryAfter) == 200) {
    heartbeatOk = true;
    JsonDocument result;
    if (!deserializeJson(result, response)) {
      if ((result["config_version"] | configVersion) != configVersion) {
        if (fetchConfig(true))
          configured = true;
      }
      if (configured)
        otaManager.confirmBootValid();
      otaManager.reportBootOutcome(postOtaStatus);
      otaManager.handleOffer(result["ota"].as<JsonObjectConst>(),
                             provision.origin, provision.code, provision.secret,
                             provision.rootCa, oled, postOtaStatus, onOtaEvent);
    }
  }
  return std::max(heartbeatMs, retryAfter);
}

void syncAck(uint64_t *nextExpected = nullptr) {
  JsonDocument body;
  body["device_id"] = provision.code;
  body["boot_id"] = bootId;
  {
    Lock lock(queueMutex);
    body["purged_through_sequence"] = queue.purged;
    body["pending_events"] = queue.items.size();
    body["queue_corruption_count"] = queue.corruptionCount;
  }
  String response;
  uint32_t retryAfter;
  if (post("/api/v1/device/sync-ack", body, response, retryAfter) == 200 &&
      nextExpected) {
    JsonDocument reply;
    if (!deserializeJson(reply, response)) {
      *nextExpected = reply["next_expected_sequence"] | 0ULL;
    }
  }
}

uint32_t syncQueue(uint32_t &backoff) {
  JsonDocument batch;
  const String id = uuid();
  batch["batch_id"] = id;
  batch["device_id"] = provision.code;
  batch["firmware_version"] = version;
  batch["sent_at"] = iso(clockSample().seconds);
  JsonArray events = batch["events"].to<JsonArray>();
  {
    Lock lock(queueMutex);
    for (size_t i = 0; i < queue.items.size() && events.size() < batchMax;
         ++i) {
      JsonDocument event;
      String payload;
      const uint64_t sequence = queue.items[i];
      if (!queue.read(sequence, payload) || deserializeJson(event, payload) ||
          !event["event_id"].is<const char *>() ||
          event["sequence_number"].as<uint64_t>() != sequence) {
        queue.quarantine(sequence);
        break;
      }
      events.add(event.as<JsonObject>());
    }
  }
  if (!events.size())
    return 2200;
  String response;
  uint32_t retryAfter;
  const int status =
      post("/api/v1/device/events/batch", batch, response, retryAfter);
  if (status == 200) {
    JsonDocument reply;
    if (!deserializeJson(reply, response) && id == (reply["batch_id"] | "")) {
      uint64_t last = 0;
      const char *retainedStatus = "";
      const char *retainedAction = "";
      for (JsonObject event : events) {
        bool acknowledged = false;
        for (JsonObject item : reply["results"].as<JsonArray>()) {
          if (!strcmp(item["event_id"] | "", event["event_id"] | "")) {
            acknowledged = !strcmp(item["device_action"] | "", "DELETE");
            if (!acknowledged) {
              retainedStatus = item["status"] | "";
              retainedAction = item["device_action"] | "";
            }
            break;
          }
        }
        if (!acknowledged)
          break;
        last = event["sequence_number"].as<uint64_t>();
      }
      if (last > 0) {
        bool purged;
        {
          Lock lock(queueMutex);
          purged = queue.purgeThrough(last);
        }
        if (purged) {
          syncAck();
          backoff = 2000;
          return 2200;
        }
      } else {
        const uint64_t firstSeq = events[0]["sequence_number"].as<uint64_t>();
        Serial.printf("[SYNC] retained seq=%llu status=%s action=%s\n",
                      (unsigned long long)firstSeq, retainedStatus,
                      retainedAction);
        uint64_t nextExpected = 0;
        syncAck(&nextExpected);
        if (nextExpected > firstSeq) {
          bool resequenced = false;
          {
            Lock lock(queueMutex);
            resequenced = queue.resequenceFrom(nextExpected);
          }
          if (resequenced) {
            Serial.printf("[SYNC] resequenced queue to %llu\n",
                          (unsigned long long)nextExpected);
            backoff = 2000;
            return 500;
          }
        }
      }
    } else {
      Serial.printf("[SYNC] invalid batch reply len=%u\n",
                    unsigned(response.length()));
    }
  } else {
    if (status == 413)
      batchMax = std::max<size_t>(1, batchMax / 2);
    Serial.printf("[SYNC] batch=%s count=%u http=%d\n", id.c_str(),
                  unsigned(events.size()), status);
  }
  backoff = std::min(backoff * 2, 300000u);
  return std::max(retryAfter, backoff * (75 + esp_random() % 51) / 100);
}

void networkTask(void *) {
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(provision.ssid.c_str(), provision.password.c_str());
  sntp_set_time_sync_notification_cb(
      [](struct timeval *tv) { receivedNtp = uint32_t(tv->tv_sec); });
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  bool configured = false;
  bool heartbeatOk = false;
  const uint32_t bootAt = millis();
  uint32_t nextConfig = millis();
  uint32_t nextHeartbeat = millis(), nextUpload = millis(),
           nextRtcUpdate = millis(), nextRoster = millis(), backoff = 2000;
  for (;;) {
    if (otaManager.isPendingVerify() && millis() - bootAt > 180000u) {
      otaManager.triggerRollback();
    }
    if (WiFi.status() == WL_CONNECTED) {
      if (receivedNtp.load() && due(nextRtcUpdate)) {
        updateRtc();
        nextRtcUpdate = millis() + rtcUpdateMs;
      }
      if ((!authRetryAt || due(authRetryAt)) &&
          time(nullptr) >= plausibleTime) {
        authRetryAt = 0;
        if (!configured && due(nextConfig)) {
          configured = fetchConfig(false);
          nextConfig = millis() + 30000;
        }
        if (!authRetryAt && due(nextRoster)) {
          const bool synced = fetchRoster();
          nextRoster = millis() + (synced ? 300000u : 30000u);
        }
        if (!authRetryAt && due(nextHeartbeat)) {
          const auto interval = heartbeat(configured, heartbeatOk);
          nextHeartbeat = millis() + interval;
        }
        if (!authRetryAt && storageReady && due(nextUpload)) {
          const auto interval = syncQueue(backoff);
          nextUpload = millis() + interval;
        }
      }
    }
    vTaskDelay(pdMS_TO_TICKS(100));
  }
}

void updateStatusLed(const DisplayStatus &s) {
  if (!storageReady) {
    rgbLed.setStatus(RgbPalette::ErrorRed, RgbPattern::BlinkFast);
  } else if (!s.readerOk) {
    rgbLed.setStatus(RgbPalette::ErrorRed, RgbPattern::BlinkSlow);
  } else if (otaManager.isUpdating()) {
    rgbLed.setStatus(RgbPalette::OtaViolet, RgbPattern::PulseFast);
  } else if (!s.provisioned) {
    rgbLed.setStatus(RgbPalette::ProvisionCyan, RgbPattern::PulseSlow);
  } else if (s.usbMode) {
    if (enrollment.scanning()) {
      rgbLed.setStatus(RgbPalette::EnrollArmedCyan, RgbPattern::PulseFast);
    } else {
      rgbLed.setStatus(RgbPalette::EnrollBlue, RgbPattern::Solid);
    }
  } else if (s.lastHttp == 401 || s.lastHttp == 403) {
    rgbLed.setStatus(RgbPalette::OfflineAmber, RgbPattern::BlinkSlow);
  } else if (!s.wifiConnected) {
    rgbLed.setStatus(RgbPalette::OfflineAmber, RgbPattern::Solid);
  } else if (!s.rtcOk) {
    rgbLed.setStatus(RgbPalette::OfflineAmber, RgbPattern::BlinkSlow);
  } else if (s.pendingEvents > 0) {
    rgbLed.setStatus(RgbPalette::BrandLime, RgbPattern::PulseSlow);
  } else {
    rgbLed.setStatus(RgbPalette::BrandLime, RgbPattern::Solid);
  }
}

void syncStatusIndicators() {
  const auto clock = clockSample();
  DisplayStatus s;
  portENTER_CRITICAL(&uiSpinlock);
  s.locationName = locationName;
  portEXIT_CRITICAL(&uiSpinlock);
  s.deviceCode = provision.code;
  s.timeText = clock12h(clock.seconds);
  s.dateText = clockDate(clock.seconds);
  s.usbMode = usbMode;
  s.usbScanning = enrollment.scanning();
  s.provisioned = provisioned;
  s.wifiConnected = WiFi.status() == WL_CONNECTED;
  s.wifiRssi = s.wifiConnected ? constrain(WiFi.RSSI(), -127, 0) : 0;
  s.readerOk = readerReady.load();
  s.rtcOk = rtcPresent && strcmp(clock.rtcStatus, "OK") == 0;
  s.storageOk = storageReady;
  {
    Lock lock(queueMutex);
    s.pendingEvents = storageReady ? queue.items.size() : 0;
  }
  s.rosterCount = roster.count();
  s.lastHttp = lastHttp.load();
  const auto bat = battery.sample();
  s.batteryPct = bat.valid ? bat.percent : -1;
  s.chargingState = bat.chargingState;
  static uint32_t nextLowBatBeep = 0;
  const bool lowBattery = bat.valid && bat.percent < 15 &&
                          strcmp(bat.chargingState, "CHARGING") != 0 &&
                          strcmp(bat.chargingState, "FULL") != 0;
  if (lowBattery && (!nextLowBatBeep || due(nextLowBatBeep))) {
    buzzer.play(BuzzerPattern::LowBattery);
    nextLowBatBeep = millis() + 60000u;
  } else if (!lowBattery) {
    nextLowBatBeep = 0;
  }
  updateStatusLed(s);
  if (oled.isReady())
    oled.updateStatus(s);
}

void attend(const char *uid) {
  String studentName, studentCode;
  roster.lookup(uid, studentName, studentCode);
  if (!storageReady) {
    oled.showTap(studentName, studentCode, "Storage Error", "--:--", true);
    storageFailure();
    return;
  }
  const auto clock = clockSample();
  JsonDocument event;
  event["event_id"] = uuid();
  event["device_id"] = provision.code;
  event["card_uid"] = uid;
  event["event_timestamp"] = iso(clock.seconds);
  event["time_source"] = clock.source;
  event["boot_id"] = bootId;
  event["uptime_ms"] = uint64_t(esp_timer_get_time() / 1000);
  event["firmware_version"] = version;
  bool saved = false;
  {
    Lock lock(queueMutex);
    const uint64_t sequence = queue.reserveSequence();
    if (sequence) {
      event["sequence_number"] = sequence;
      String payload;
      serializeJson(event, payload);
      saved = queue.append(sequence, payload);
    }
  }
  const char *tapMsg = !saved ? "Contact Office"
                              : (WiFi.status() == WL_CONNECTED
                                     ? "Attendance Marked!"
                                     : "Saved (Offline)");
  oled.showTap(studentName, studentCode, tapMsg, clock12h(clock.seconds),
               !saved);
  if (saved)
    tapSaved(!studentName.isEmpty());
  else
    storageFailure();
}

bool initReader() { return nfc.begin(); }

bool matchesQueue(const String &code) {
  Lock lock(queueMutex);
  if (!storageReady || queue.items.empty())
    return true;
  String payload;
  JsonDocument event;
  return queue.read(queue.items.front(), payload) &&
         !deserializeJson(event, payload) && code == (event["device_id"] | "");
}

void serialCommand(const char *line) {
  if (!strcmp(line, "STATUS")) {
    const auto clock = clockSample();
    const auto bat = battery.sample();
    Lock lock(queueMutex);
    Serial.printf("VIDYALAYAA STATUS firmware=%s mode=%s provisioned=%u nfc=%s "
                  "rtc=%s storage=%s wifi=%u api=%d pending=%u battery=%d "
                  "battery_mv=%u charging=%s\n",
                  version, usbMode ? "enrollment" : "gate",
                  unsigned(provisioned), readerReady ? "OK" : "MISSING",
                  clock.rtcStatus, storageReady ? "OK" : "UNAVAILABLE",
                  unsigned(WiFi.status() == WL_CONNECTED), lastHttp.load(),
                  unsigned(queue.items.size()), bat.percent,
                  unsigned(bat.millivolts), bat.chargingState);
  } else if (!strncmp(line, "PROVISION ", 10)) {
    if (!usbMode) {
      Serial.println("VIDYALAYAA PROVISION ERROR MODE");
      return;
    }
    ReaderProvisioning input;
    if (!input.parse(line + 10) ||
        (provisioned && input.code != provision.code) ||
        !matchesQueue(input.code)) {
      Serial.println("VIDYALAYAA PROVISION ERROR INVALID_CONFIG");
    } else if (!ReaderProvisioning::save(line + 10)) {
      Serial.println("VIDYALAYAA PROVISION ERROR STORAGE");
    } else {
      provision = input;
      provisioned = true;
      oled.showMessage("PROVISIONED", input.code, "Restart required", 5000);
      rgbLed.flash(RgbPalette::SuccessWhite, 1500, 300);
      buzzer.play(BuzzerPattern::ProvisionedOk);
      Serial.println("VIDYALAYAA PROVISION OK RESTART_REQUIRED");
    }
  } else {
    enrollment.command(line, usbMode, readerReady);
  }
}
} // namespace

void setup() {
  Serial.setRxBufferSize(2048);
  Serial.begin(115200);
  pinMode(usbModePin, INPUT_PULLUP);
  buzzer.begin(buzzerPin, true);
  battery.begin();
  // Power-on indicator: glow website lime green (#c7f55b) immediately on boot.
  rgbLed.begin(redLed, greenLed, blueLed, ledBrightness.load());
  busMutex = xSemaphoreCreateMutex();
  queueMutex = xSemaphoreCreateMutex();
  if (!busMutex || !queueMutex)
    ESP.restart();
  bootId = uuid();
  provisioned = provision.load();
  usbMode = !provisioned || digitalRead(usbModePin) == LOW;
  storageReady = queue.begin();
  otaManager.begin(version);
  if (otaManager.isPendingVerify() && !storageReady) {
    otaManager.triggerRollback();
  }
  if (storageReady)
    roster.begin();
  if (usbMode && storageReady)
    otaManager.confirmBootValid();
  Wire.begin(21, 22);
  Wire.setClock(100000);
  Wire.setTimeOut(25);
  if (oled.begin(busMutex))
    oled.showBoot(version, provision.code.c_str());
  rgbLed.playStartupSweep();
  rgbLed.startTask();
  rtcPresent = rtc.begin(&Wire);
  if (clockState.begin("clock", false)) {
    syncedRtc = clockState.getUInt("last_sync", 0);
    locationName = clockState.getString("loc", "");
  }
  const auto initial = clockSample();
  if (!strcmp(initial.source, "RTC_SYNCED")) {
    const timeval tv{time_t(initial.seconds), 0};
    settimeofday(&tv, nullptr);
  }
  readerReady = initReader();
  syncStatusIndicators();
  if (readerReady && storageReady)
    buzzer.play(BuzzerPattern::BootReady);
  else
    buzzer.play(BuzzerPattern::ErrorAlert);
  if (!usbMode && xTaskCreate(networkTask, "vidya-network", 16384, nullptr, 1,
                              nullptr) != pdPASS)
    Serial.println("VIDYALAYAA NETWORK ERROR TASK");
  serialCommand("STATUS");
}

void loop() {
  static uint32_t nextProbe = millis() + 30000,
                  nextStatusDraw = millis() + 1000, lastTap = 0;
  static uint8_t clearReads = 2;
  static String lastUid;
  static bool wasScanning = false;
  usb.poll(serialCommand);
  const bool scanningNow = enrollment.scanning();
  if (due(nextStatusDraw) || scanningNow != wasScanning) {
    wasScanning = scanningNow;
    syncStatusIndicators();
    nextStatusDraw = millis() + 1000;
  }
  oled.refresh();
  if (!rgbLed.hasTask())
    rgbLed.refresh();
  if (due(nextProbe) && !enrollment.scanning()) {
    readerReady = readerReady ? nfc.isHealthy() : initReader();
    nextProbe = millis() + (readerReady ? 60000 : 10000);
  }
  if (readerReady && (!usbMode || enrollment.scanning())) {
    uint8_t uid[16]{}, size = 0;
    const bool present = nfc.readUid(uid, size, sizeof(uid));
    if (usbMode) {
      const int enrolled = enrollment.sample(present, uid, size);
      if (enrolled > 0) {
        rgbLed.flash(RgbPalette::SuccessWhite, 350);
        buzzer.play(BuzzerPattern::EnrollScanned);
      } else if (enrolled < 0) {
        rgbLed.flash(RgbPalette::ErrorRed, 500, 150);
        buzzer.play(BuzzerPattern::ErrorAlert);
      }
    } else if (present) {
      char hex[15]{};
      const bool valid = formatCardUid(uid, size, hex);
      const bool different = valid && lastUid != hex;
      if (valid && (different ||
                    (clearReads >= 2 && millis() - lastTap >= debounceMs))) {
        lastUid = hex;
        lastTap = millis();
        attend(hex);
      } else if (valid && !different && clearReads >= 2) {
        buzzer.play(BuzzerPattern::TapRepeat);
      }
      clearReads = 0;
    } else if (clearReads < 2) {
      ++clearReads;
    }
  }
  delay(5);
}
