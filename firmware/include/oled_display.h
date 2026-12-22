#pragma once
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Arduino.h>
#include <Wire.h>

struct DisplayStatus {
  String locationName;
  String deviceCode;
  String timeText;
  String dateText;
  bool usbMode = false;
  bool usbScanning = false;
  bool provisioned = false;
  bool wifiConnected = false;
  int wifiRssi = 0;
  bool readerOk = false;
  bool rtcOk = false;
  bool storageOk = true;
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
    (void)firmwareVersion;
    (void)deviceCode;
    if (!ready) return;
    xSemaphoreTake(busMutex, portMAX_DELAY);
    oled.clearDisplay();
    oled.setTextSize(1);
    printCentered("VIDYALAYAA", 4);
    oled.drawFastHLine(0, 15, 128, SSD1306_WHITE);
    printCentered("Smart Attendance", 26);
    printCentered("Starting up...", 42);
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

  void showTap(const String& studentName, const String& studentCode, const String& resultText,
               const String& timeText, bool isError = false) {
    if (!ready || !stateMutex) return;
    xSemaphoreTake(stateMutex, portMAX_DELAY);
    overlayActive = true;
    overlayIsError = isError;
    overlayUntil = millis() + 3500;
    if (isError) {
      overlayHeader = "TRY AGAIN";
      overlayLine1 = studentName.isEmpty() ? "Tap Error" : studentName;
      overlayLine2 = "Could Not Save";
      overlayLine3 = resultText;
    } else if (studentName.isEmpty()) {
      overlayIsError = true;
      overlayHeader = "UNKNOWN CARD";
      overlayLine1 = "Not Registered";
      overlayLine2 = "Ask School Office";
      overlayLine3 = "Card Not Linked";
    } else {
      overlayHeader = "RECORDED";
      overlayLine1 = studentName;
      overlayLine2 = studentCode.isEmpty() ? "Student" : ("ID: " + studentCode);
      overlayLine3 = resultText;
    }
    overlayTime = timeText;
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

  void printCentered(const String& text, int y, uint8_t size = 1) {
    oled.setTextSize(size);
    const String shown = fit(text, size >= 2 ? 10 : 21);
    const int charW = 6 * int(size);
    const int x = max(0, (128 - int(shown.length()) * charW) / 2);
    oled.setCursor(x, y);
    oled.print(shown);
  }

  void drawWifiBars(int x, int y, int rssi) {
    const int bars = rssi >= -60 ? 4 : rssi >= -72 ? 3 : rssi >= -82 ? 2 : 1;
    for (int i = 0; i < 4; ++i) {
      const int h = (i + 1) * 2;
      const int bx = x + i * 3;
      const int by = y + (8 - h);
      if (i < bars) oled.fillRect(bx, by, 2, h, SSD1306_WHITE);
      else oled.drawRect(bx, by, 2, h, SSD1306_WHITE);
    }
  }

  void drawIdle(const DisplayStatus& s) {
    oled.setTextSize(1);
    int rightEdge = 128;

    const bool hasBattery =
        s.batteryPct >= 0 || s.chargingState == "CHARGING" || s.chargingState == "FULL";
    if (hasBattery) {
      String batText;
      if (s.batteryPct >= 0) {
        batText = String(s.batteryPct) + "%";
        if (s.chargingState == "CHARGING") batText += "+";
      } else {
        batText = s.chargingState == "FULL" ? "FULL" : "CHG";
      }
      rightEdge -= int(batText.length()) * 6;
      oled.setCursor(rightEdge, 1);
      oled.print(batText);
      rightEdge -= 4;
    }

    if (s.usbMode) {
      rightEdge -= 18;
      oled.setCursor(rightEdge, 1);
      oled.print("USB");
      rightEdge -= 4;
    } else if (s.wifiConnected) {
      rightEdge -= 12;
      drawWifiBars(rightEdge, 0, s.wifiRssi);
      rightEdge -= 4;
    } else {
      rightEdge -= 42;
      oled.setCursor(rightEdge, 1);
      oled.print("Offline");
      rightEdge -= 4;
    }

    String title;
    if (!s.provisioned) title = "SETUP";
    else if (s.usbMode) title = "CARD ISSUE";
    else if (!s.locationName.isEmpty()) title = s.locationName;
    else title = "VIDYALAYAA";

    const size_t maxTitleChars = rightEdge > 12 ? size_t(rightEdge / 6) : 2;
    oled.setCursor(0, 1);
    oled.print(fit(title, maxTitleChars));
    oled.drawFastHLine(0, 11, 128, SSD1306_WHITE);

    printCentered(s.timeText.isEmpty() ? "--:--" : s.timeText, 16, 2);

    String subLine;
    if (!s.provisioned) {
      subLine = "Setup Needed";
    } else if (s.usbMode) {
      subLine = "Connect to PC";
    } else if (s.pendingEvents > 0 && !s.wifiConnected) {
      subLine = "Saved Offline (" + String(s.pendingEvents) + ")";
    } else if (s.pendingEvents > 0 && s.wifiConnected) {
      subLine = "Syncing (" + String(s.pendingEvents) + " left)";
    } else if (!s.dateText.isEmpty()) {
      subLine = s.dateText;
    } else {
      subLine = "School Attendance";
    }
    printCentered(subLine, 36, 1);

    oled.drawFastHLine(0, 48, 128, SSD1306_WHITE);

    String prompt;
    if (!s.storageOk) {
      prompt = "Storage Error";
    } else if (!s.readerOk) {
      prompt = "Scanner Error";
    } else if (!s.provisioned) {
      prompt = "Plug USB into PC";
    } else if (s.usbMode) {
      prompt = s.usbScanning ? "Tap Card Now..." : "Ready for Card Setup";
    } else if (s.lastHttp == 401 || s.lastHttp == 403) {
      prompt = "Check Device Setup";
    } else if (!s.rtcOk && s.timeText == "--:--") {
      prompt = "Syncing Clock...";
    } else {
      prompt = "Tap Your Card";
    }
    printCentered(prompt, 53, 1);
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
      printCentered(l1, 16, 2);
      printCentered(l2, 37, 1);
    } else {
      oled.setTextSize(1);
      oled.setCursor(0, 16);
      oled.print(fit(l1, 21));
      if (l1.length() > 21) {
        oled.setCursor(0, 26);
        oled.print(fit(l1.substring(21), 21));
      }
      printCentered(l2, 38, 1);
    }

    if (!l3.isEmpty()) {
      oled.drawFastHLine(0, 50, 128, SSD1306_WHITE);
      printCentered(l3, 54, 1);
    }
  }
};
