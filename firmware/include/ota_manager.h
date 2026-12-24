#pragma once
#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <Update.h>
#include <WiFiClientSecure.h>
#include <atomic>
#include <cstring>
#include "esp_chip_info.h"
#include "esp_flash.h"
#include "esp_ota_ops.h"
#include "mbedtls/sha256.h"
#include "oled_display.h"

struct OtaOffer {
  bool available = false;
  String version;
  String sha256;
  size_t size = 0;
  uint32_t securityVersion = 0;
  String hardwareModel;
  String url;
};

class OtaManager {
 public:
  using StatusPoster = bool (*)(const String& targetVersion, const char* state,
                                const String& detailCode, size_t bytes, size_t total,
                                const char* runningVersion, uint32_t chipRevision);
  using EventNotifier = void (*)(bool success);

  void begin(const char* runningVer) {
    currentVersion = runningVer ? runningVer : "";
    if (prefs.begin("ota", false)) {
      currentSecurityVersion = prefs.getUInt("sec_ver", 1);
      pendingVersion = prefs.getString("pending_ver", "");
      pendingSecurityVersion = prefs.getUInt("pending_sec", 0);
    }
    const esp_partition_t* running = esp_ota_get_running_partition();
    esp_ota_img_states_t state = ESP_OTA_IMG_UNDEFINED;
    pendingVerify = running && esp_ota_get_state_partition(running, &state) == ESP_OK &&
                    state == ESP_OTA_IMG_PENDING_VERIFY;
  }

  bool isPendingVerify() const { return pendingVerify; }
  bool isUpdating() const { return updating.load(); }

  bool confirmBootValid() {
    if (!pendingVerify) return true;
    if (esp_ota_mark_app_valid_cancel_rollback() != ESP_OK) return false;
    pendingVerify = false;
    if (!pendingVersion.isEmpty() && currentVersion == pendingVersion && pendingSecurityVersion > 0) {
      currentSecurityVersion = pendingSecurityVersion;
      prefs.putUInt("sec_ver", currentSecurityVersion);
    }
    return true;
  }

  [[noreturn]] void triggerRollback() {
    esp_ota_mark_app_invalid_rollback_and_reboot();
    ESP.restart();
    for (;;) delay(1000);
  }

  void reportBootOutcome(StatusPoster postStatus) {
    if (outcomeReported || pendingVersion.isEmpty() || !postStatus) return;
    esp_chip_info_t chip{};
    esp_chip_info(&chip);
    const bool matched = currentVersion == pendingVersion;
    const char* state = matched ? "INSTALLED" : "ROLLED_BACK";
    const char* code = matched ? "OK" : "SELF_TEST_OR_BOOT_FAILURE";
    if (postStatus(pendingVersion, state, code, 0, 0, currentVersion.c_str(), chip.revision)) {
      if (matched && pendingSecurityVersion > currentSecurityVersion) {
        currentSecurityVersion = pendingSecurityVersion;
        prefs.putUInt("sec_ver", currentSecurityVersion);
      }
      prefs.remove("pending_ver");
      prefs.remove("pending_sec");
      pendingVersion = "";
      pendingSecurityVersion = 0;
      outcomeReported = true;
    }
  }

  static bool isValidSemver(const String& ver) {
    if (ver.length() < 5 || ver.length() > 17) return false;
    int parts = 0;
    int digits = 0;
    for (size_t i = 0; i < ver.length(); ++i) {
      const char c = ver[i];
      if (c >= '0' && c <= '9') {
        if (++digits > 5) return false;
      } else if (c == '.') {
        if (digits == 0 || ++parts > 2) return false;
        digits = 0;
      } else {
        return false;
      }
    }
    return parts == 2 && digits > 0;
  }

  static bool isLowerHex64(const String& hex) {
    if (hex.length() != 64) return false;
    for (size_t i = 0; i < 64; ++i) {
      const char c = hex[i];
      if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
    }
    return true;
  }

  void handleOffer(JsonObjectConst offerJson, const String& origin, const String& deviceCode,
                   const String& deviceSecret, const String& rootCa, OledDisplay& oled,
                   StatusPoster postStatus, EventNotifier notifyEvent = nullptr) {
    if (offerJson.isNull() || !(offerJson["available"] | false)) return;

    OtaOffer offer;
    offer.available = true;
    offer.version = offerJson["version"] | "";
    offer.sha256 = offerJson["sha256"] | "";
    offer.size = size_t(offerJson["size"] | 0u);
    offer.securityVersion = offerJson["security_version"] | 0u;
    offer.hardwareModel = offerJson["hardware_model"] | "";
    offer.url = offerJson["url"] | "";

    if (offer.version.isEmpty() || offer.version == currentVersion) return;
    if (!isValidSemver(offer.version)) return;

    if (offer.version == failedVersion) {
      if (failCount >= 3 || int32_t(millis() - retryAfterMs) < 0) return;
    } else {
      failedVersion = "";
      failCount = 0;
    }

    esp_chip_info_t chip{};
    esp_chip_info(&chip);
    uint32_t flashBytes = 0;
    esp_flash_get_size(nullptr, &flashBytes);

    const String expectedPath = String("/api/v1/device/ota/image/") + offer.version;
    if (offer.hardwareModel != "ESP32_ECO3_4MB" || flashBytes != 4u * 1024u * 1024u) {
      recordFailure(offer.version, postStatus, "HARDWARE_MODEL_MISMATCH", 0, offer.size,
                    chip.revision, notifyEvent);
      return;
    }
    if (offer.url != expectedPath || !isLowerHex64(offer.sha256) || offer.size < 1024) {
      recordFailure(offer.version, postStatus, "INVALID_OFFER", 0, offer.size, chip.revision,
                    notifyEvent);
      return;
    }
    if (offer.securityVersion < 1 || offer.securityVersion < currentSecurityVersion) {
      recordFailure(offer.version, postStatus, "SECURITY_ROLLBACK_BLOCKED", 0, offer.size,
                    chip.revision, notifyEvent);
      return;
    }

    const esp_partition_t* nextPart = esp_ota_get_next_update_partition(nullptr);
    if (!nextPart || offer.size > nextPart->size) {
      recordFailure(offer.version, postStatus, "PARTITION_TOO_SMALL", 0, offer.size, chip.revision,
                    notifyEvent);
      return;
    }

    UpdatingGuard guard(updating);
    postStatus(offer.version, "OFFERED", "ACCEPTED", 0, offer.size, currentVersion.c_str(),
               chip.revision);
    oled.showMessage("OTA UPDATE", offer.version, "Starting download...", 3000);

    WiFiClientSecure tls;
    tls.setCACert(rootCa.c_str());
    HTTPClient http;
    http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
    http.setConnectTimeout(8000);
    http.setTimeout(15000);

    if (!http.begin(tls, origin + offer.url)) {
      recordFailure(offer.version, postStatus, "DOWNLOAD_CONNECT", 0, offer.size, chip.revision,
                    notifyEvent);
      return;
    }
    http.addHeader("X-Device-Id", deviceCode);
    http.addHeader("Authorization", "Bearer " + deviceSecret);

    const int status = http.GET();
    const int contentLength = http.getSize();
    if (status != 200 || (contentLength > 0 && size_t(contentLength) != offer.size)) {
      http.end();
      recordFailure(offer.version, postStatus,
                    status != 200 ? "DOWNLOAD_HTTP" : "CONTENT_LENGTH_MISMATCH", 0, offer.size,
                    chip.revision, notifyEvent);
      return;
    }

    if (!Update.begin(offer.size, U_FLASH)) {
      http.end();
      recordFailure(offer.version, postStatus, "OTA_BEGIN_FAILED", 0, offer.size, chip.revision,
                    notifyEvent);
      return;
    }

    postStatus(offer.version, "DOWNLOADING", "STARTED", 0, offer.size, currentVersion.c_str(),
               chip.revision);

    mbedtls_sha256_context shaCtx;
    mbedtls_sha256_init(&shaCtx);
    mbedtls_sha256_starts(&shaCtx, 0);

    WiFiClient* stream = http.getStreamPtr();
    uint8_t buf[1024];
    uint8_t headerBuf[36]{};
    size_t headerFilled = 0;
    size_t downloaded = 0;
    uint32_t lastByteAt = millis();
    int lastShownPct = -1;
    bool midReported = false;
    bool aborted = false;
    const char* failCode = nullptr;

    while (downloaded < offer.size) {
      const size_t avail = stream ? stream->available() : 0;
      if (!avail) {
        if (!http.connected() || millis() - lastByteAt > 15000) {
          aborted = true;
          failCode = "DOWNLOAD_INTERRUPTED";
          break;
        }
        vTaskDelay(pdMS_TO_TICKS(5));
        continue;
      }

      const size_t toRead = std::min(avail, std::min(sizeof(buf), offer.size - downloaded));
      const int readBytes = stream->readBytes(buf, toRead);
      if (readBytes <= 0) {
        aborted = true;
        failCode = "DOWNLOAD_READ_ERROR";
        break;
      }
      lastByteAt = millis();

      if (headerFilled < sizeof(headerBuf)) {
        const size_t take = std::min(sizeof(headerBuf) - headerFilled, size_t(readBytes));
        memcpy(headerBuf + headerFilled, buf, take);
        headerFilled += take;
        if (headerFilled >= 1 && headerBuf[0] != 0xE9) {
          aborted = true;
          failCode = "INVALID_IMAGE_MAGIC";
          break;
        }
        if (headerFilled == sizeof(headerBuf)) {
          const uint32_t appDescMagic = uint32_t(headerBuf[32]) | (uint32_t(headerBuf[33]) << 8) |
                                        (uint32_t(headerBuf[34]) << 16) |
                                        (uint32_t(headerBuf[35]) << 24);
          if (appDescMagic != 0xABCD5432u) {
            aborted = true;
            failCode = "INVALID_APP_DESC";
            break;
          }
        }
      }

      mbedtls_sha256_update(&shaCtx, buf, size_t(readBytes));
      if (Update.write(buf, size_t(readBytes)) != size_t(readBytes)) {
        aborted = true;
        failCode = "FLASH_WRITE_FAILED";
        break;
      }
      downloaded += size_t(readBytes);

      const int pct = int((uint64_t(downloaded) * 100u) / offer.size);
      if (pct >= lastShownPct + 10 || downloaded == offer.size) {
        lastShownPct = pct;
        oled.showMessage("OTA UPDATE", offer.version, String("Downloading ") + pct + "%", 3500);
      }
      if (!midReported && pct >= 50) {
        midReported = true;
        postStatus(offer.version, "DOWNLOADING", "IN_PROGRESS", downloaded, offer.size,
                   currentVersion.c_str(), chip.revision);
      }
      vTaskDelay(pdMS_TO_TICKS(1));
    }

    http.end();

    if (aborted || downloaded != offer.size) {
      mbedtls_sha256_free(&shaCtx);
      Update.abort();
      oled.showMessage("OTA FAILED", offer.version, failCode ? failCode : "DOWNLOAD_SIZE", 3500,
                       true);
      recordFailure(offer.version, postStatus, failCode ? failCode : "DOWNLOAD_SIZE", downloaded,
                    offer.size, chip.revision, notifyEvent);
      return;
    }

    unsigned char rawDigest[32]{};
    mbedtls_sha256_finish(&shaCtx, rawDigest);
    mbedtls_sha256_free(&shaCtx);

    char digestHex[65]{};
    for (int i = 0; i < 32; ++i) snprintf(digestHex + i * 2, 3, "%02x", rawDigest[i]);

    postStatus(offer.version, "VERIFYING", "SHA256", downloaded, offer.size,
               currentVersion.c_str(), chip.revision);

    if (offer.sha256 != digestHex) {
      Update.abort();
      oled.showMessage("OTA FAILED", offer.version, "SHA256 mismatch", 3500, true);
      recordFailure(offer.version, postStatus, "IMAGE_HASH_MISMATCH", downloaded, offer.size,
                    chip.revision, notifyEvent);
      return;
    }

    if (!Update.end(false)) {
      Update.abort();
      oled.showMessage("OTA FAILED", offer.version, "Verify/activate err", 3500, true);
      recordFailure(offer.version, postStatus, "IMAGE_VERIFY_OR_ACTIVATE", downloaded, offer.size,
                    chip.revision, notifyEvent);
      return;
    }

    if (prefs.putString("pending_ver", offer.version) != offer.version.length() ||
        prefs.putUInt("pending_sec", offer.securityVersion) != sizeof(uint32_t)) {
      oled.showMessage("OTA FAILED", offer.version, "NVS state error", 3500, true);
      recordFailure(offer.version, postStatus, "OTA_STATE_STORAGE", downloaded, offer.size,
                    chip.revision, notifyEvent);
      return;
    }

    oled.showMessage("OTA READY", offer.version, "Rebooting...", 2000);
    if (notifyEvent) notifyEvent(true);
    vTaskDelay(pdMS_TO_TICKS(600));
    ESP.restart();
  }

 private:
  Preferences prefs;
  String currentVersion;
  uint32_t currentSecurityVersion = 1;
  String pendingVersion;
  uint32_t pendingSecurityVersion = 0;
  bool pendingVerify = false;
  bool outcomeReported = false;
  String failedVersion;
  uint8_t failCount = 0;
  uint32_t retryAfterMs = 0;
  std::atomic<bool> updating{false};

  struct UpdatingGuard {
    std::atomic<bool>& flag;
    explicit UpdatingGuard(std::atomic<bool>& f) : flag(f) { flag = true; }
    ~UpdatingGuard() { flag = false; }
  };

  void recordFailure(const String& targetVersion, StatusPoster postStatus, const char* code,
                     size_t bytes, size_t total, uint32_t chipRevision,
                     EventNotifier notifyEvent = nullptr) {
    if (failedVersion == targetVersion) ++failCount;
    else {
      failedVersion = targetVersion;
      failCount = 1;
    }
    retryAfterMs = millis() + (failCount >= 2 ? 900000u : 300000u);
    if (notifyEvent) notifyEvent(false);
    if (postStatus) {
      postStatus(targetVersion, "FAILED", code, bytes, total, currentVersion.c_str(), chipRevision);
    }
  }
};
