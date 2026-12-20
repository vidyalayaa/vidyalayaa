#pragma once
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Arduino.h>
#include <Wire.h>

struct DisplayStatus {
  String deviceCode;
  String timeText;
  bool usbMode = false;
  bool provisioned = false;
  bool wifiConnected = false;
  int wifiRssi = 0;
  bool readerOk = false;
  bool rtcOk = false;
  size_t pendingEvents = 0;
  size_t rosterCount = 0;
  int lastHttp = 0;
  int batteryPct = -1;
  String chargingState = "UNKNOWN";
};

class OledDisplay {
 public:
  bool begin(SemaphoreHandle_t i2cMutex) {
    busMutex = i2cMutex;
    stateMutex = xSemaphoreCreateMutex();
    if (!busMutex || !stateMutex) return false;
    xSemaphoreTake(busMutex, portMAX_DELAY);
    ready = oled.begin(SSD1306_SWITCHCAPVCC, 0x3C, false, false);
    if (ready) {
      oled.clearDisplay();
      oled.setTextColor(SSD1306_WHITE);
      oled.setTextWrap(false);
      oled.display();
    }
    xSemaphoreGive(busMutex);
    return ready;
  }

  bool isReady() const { return ready; }

  void showBoot(const char* firmwareVersion, const char* deviceCode) {
    if (!ready) return;
    xSemaphoreTake(busMutex, portMAX_DELAY);
    oled.clearDisplay();
    oled.setTextSize(1);
    oled.setCursor(0, 4);
    oled.println("VIDYALAYAA");
    oled.drawFastHLine(0, 15, 128, SSD1306_WHITE);
    oled.setCursor(0, 22);
    oled.printf("FW: %s\n", firmwareVersion ? firmwareVersion : "-");
    oled.setCursor(0, 34);
    oled.printf("ID: %s\n", (deviceCode && *deviceCode) ? deviceCode : "UNPROVISIONED");
    oled.setCursor(0, 48);
    oled.println("Initializing...");
    oled.display();
    xSemaphoreGive(busMutex);
  }

  void updateStatus(const DisplayStatus& next) {
    if (!ready || !stateMutex) return;
    xSemaphoreTake(stateMutex, portMAX_DELAY);
    status = next;
    dirty = true;
    xSemaphoreGive(stateMutex);
  }

  void showTap(const String& studentName, const String& studentCode, const String& cardUid,
               const String& resultText, const String& timeText, bool isError = false) {
    if (!ready || !stateMutex) return;
    xSemaphoreTake(stateMutex, portMAX_DELAY);
    overlayActive = true;
    overlayIsError = isError;
    overlayUntil = millis() + 3500;
    overlayHeader = isError ? "TAP ERROR" : "ATTENDANCE";
    overlayTime = timeText;
    overlayLine1 = studentName.isEmpty() ? "Unregistered Card" : studentName;
    overlayLine2 = studentCode.isEmpty() ? ("UID: " + cardUid) : ("ID: " + studentCode);
    overlayLine3 = "UID:" + cardUid + " " + resultText;
    dirty = true;
    xSemaphoreGive(stateMutex);
  }

  void showMessage(const String& header, const String& line1, const String& line2,
                   uint32_t durationMs = 2500, bool isError = false) {
    if (!ready || !stateMutex) return;
    xSemaphoreTake(stateMutex, portMAX_DELAY);
    overlayActive = true;
    overlayIsError = isError;
    overlayUntil = millis() + durationMs;
    overlayHeader = header;
    overlayTime = status.timeText;
    overlayLine1 = line1;
    overlayLine2 = line2;
    overlayLine3 = "";
    dirty = true;
    xSemaphoreGive(stateMutex);
  }

  void refresh() {
    if (!ready || !stateMutex) return;
    const uint32_t now = millis();
    if (int32_t(now - nextDraw) < 0) return;

    DisplayStatus s;
    bool showOverlay = false;
    bool isErr = false;
    String hdr, tm, l1, l2, l3;
    bool shouldDraw = false;

    xSemaphoreTake(stateMutex, portMAX_DELAY);
    if (overlayActive && int32_t(now - overlayUntil) >= 0) {
      overlayActive = false;
      dirty = true;
    }
    if (dirty) {
      shouldDraw = true;
      dirty = false;
      s = status;
      showOverlay = overlayActive;
      isErr = overlayIsError;
      hdr = overlayHeader;
      tm = overlayTime;
      l1 = overlayLine1;
      l2 = overlayLine2;
      l3 = overlayLine3;
    }
    xSemaphoreGive(stateMutex);

    if (!shouldDraw) return;
    nextDraw = now + 200;

    xSemaphoreTake(busMutex, portMAX_DELAY);
    oled.clearDisplay();
    if (showOverlay) {
      drawOverlay(hdr, tm, l1, l2, l3, isErr);
    } else {
      drawIdle(s);
    }
    oled.display();
    xSemaphoreGive(busMutex);
  }

 private:
  Adafruit_SSD1306 oled{128, 64, &Wire, -1, 100000UL, 100000UL};
  SemaphoreHandle_t busMutex = nullptr;
  SemaphoreHandle_t stateMutex = nullptr;
  bool ready = false;
  bool dirty = false;
  bool overlayActive = false;
  bool overlayIsError = false;
  uint32_t overlayUntil = 0;
  uint32_t nextDraw = 0;
  DisplayStatus status;
  String overlayHeader, overlayTime, overlayLine1, overlayLine2, overlayLine3;

  static String fit(const String& text, size_t maxChars) {
    if (text.length() <= maxChars) return text;
    if (maxChars <= 2) return text.substring(0, maxChars);
    return text.substring(0, maxChars - 2) + "..";
  }

  void drawIdle(const DisplayStatus& s) {
    oled.setTextSize(1);
    oled.setCursor(0, 0);
    if (!s.provisioned) {
      oled.print("SETUP");
    } else if (s.usbMode) {
      oled.print("USB ENROLL");
    } else {
      oled.print(fit(s.deviceCode.isEmpty() ? "GATE" : s.deviceCode, 11));
    }

    String net = s.usbMode ? "USB" : (s.wifiConnected ? (String(s.wifiRssi) + "dB") : "OFFLINE");
    const int netX = 128 - int(net.length()) * 6;
    oled.setCursor(max(68, netX), 0);
    oled.print(net);
    oled.drawFastHLine(0, 10, 128, SSD1306_WHITE);

    oled.setTextSize(2);
    oled.setCursor(16, 16);
    oled.print(s.timeText.isEmpty() ? "--:--:--" : fit(s.timeText, 8));

    oled.setTextSize(1);
    oled.setCursor(0, 36);
    if (!s.provisioned) {
      oled.print("Provision via USB");
    } else if (s.usbMode) {
      oled.print("Ready for enrollment");
    } else if (!s.readerOk) {
      oled.print("ERR: NFC Reader!");
    } else {
      oled.print("Ready - Tap Card");
    }

    oled.drawFastHLine(0, 46, 128, SSD1306_WHITE);
    oled.setCursor(0, 48);
    oled.printf("NFC:%s RTC:%s API:%d", s.readerOk ? "OK" : "ER", s.rtcOk ? "OK" : "ER",
                s.lastHttp);
    oled.setCursor(0, 56);
    if (s.batteryPct >= 0) {
      const char *suffix = s.chargingState == "CHARGING" ? "+"
                           : s.chargingState == "FULL"   ? "F"
                                                         : "";
      oled.printf("Q:%u R:%u BAT:%d%%%s", unsigned(s.pendingEvents),
                  unsigned(s.rosterCount), s.batteryPct, suffix);
    } else if (s.chargingState == "CHARGING" || s.chargingState == "FULL") {
      oled.printf("Q:%u R:%u %s", unsigned(s.pendingEvents),
                  unsigned(s.rosterCount),
                  s.chargingState == "CHARGING" ? "CHG" : "FULL");
    } else {
      oled.printf("Q:%u  Roster:%u", unsigned(s.pendingEvents),
                  unsigned(s.rosterCount));
    }
  }

  void drawOverlay(const String& hdr, const String& tm, const String& l1, const String& l2,
                   const String& l3, bool isErr) {
    oled.setTextSize(1);
    if (isErr) {
      oled.fillRect(0, 0, 128, 11, SSD1306_WHITE);
      oled.setTextColor(SSD1306_BLACK);
    }
    oled.setCursor(2, 2);
    oled.print(fit(hdr, 12));
    if (!tm.isEmpty()) {
      const int tx = 126 - int(tm.length()) * 6;
      oled.setCursor(max(76, tx), 2);
      oled.print(fit(tm, 8));
    }
    if (isErr) oled.setTextColor(SSD1306_WHITE);
    oled.drawFastHLine(0, 12, 128, SSD1306_WHITE);

    if (l1.length() <= 10) {
      oled.setTextSize(2);
      oled.setCursor(0, 16);
      oled.print(l1);
      oled.setTextSize(1);
      oled.setCursor(0, 37);
      oled.print(fit(l2, 21));
    } else {
      oled.setTextSize(1);
      oled.setCursor(0, 16);
      oled.print(fit(l1, 21));
      if (l1.length() > 21) {
        oled.setCursor(0, 26);
        oled.print(fit(l1.substring(21), 21));
      }
      oled.setCursor(0, 38);
      oled.print(fit(l2, 21));
    }

    if (!l3.isEmpty()) {
      oled.drawFastHLine(0, 50, 128, SSD1306_WHITE);
      oled.setTextSize(1);
      oled.setCursor(0, 54);
      oled.print(fit(l3, 21));
    }
  }
};
