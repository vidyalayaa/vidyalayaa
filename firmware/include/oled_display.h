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
      lastActivityAt = millis();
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
    lastActivityAt = millis();
    nextDraw = 0;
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
    lastActivityAt = millis();
    nextDraw = 0;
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
    bool showScreensaver = false;
    uint32_t saverPhaseMs = 0;
    String hdr, tm, l1, l2, l3;
    bool shouldDraw = false;

    xSemaphoreTake(stateMutex, portMAX_DELAY);
    if (overlayActive && int32_t(now - overlayUntil) >= 0) {
      overlayActive = false;
      dirty = true;
    }
    const bool readyToAnimate = !overlayActive && canAnimate(status);
    if (!overlayActive && !canAnimate(status)) {
      lastActivityAt = now;
    }
    bool showTapWave = false;
    uint32_t wavePhaseMs = 0;
    if (readyToAnimate) {
      shouldDraw = true;
      dirty = false;
      s = status;
      const uint32_t idleElapsed = now - lastActivityAt;
      if (idleElapsed >= kSplashDelayMs) {
        const uint32_t cyclePos = (idleElapsed - kSplashDelayMs) % kSplashCycleMs;
        if (cyclePos < kSplashDurationMs) {
          showScreensaver = true;
          saverPhaseMs = cyclePos;
        } else {
          showTapWave = true;
          wavePhaseMs = now;
        }
      } else {
        showTapWave = true;
        wavePhaseMs = now;
      }
    } else if (dirty) {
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
    if (showScreensaver) {
      // Slightly slower pacing while splash holds steady; ~7 FPS during active motion.
      const bool splashHold = saverPhaseMs >= 2400u && saverPhaseMs < kSplashDurationMs;
      nextDraw = now + (splashHold ? 250u : 140u);
    } else if (showTapWave) {
      // Keeps every 280 ms NFC wave step crisp without stressing I2C.
      nextDraw = now + 200u;
    } else {
      nextDraw = now + 200u;
    }

    xSemaphoreTake(busMutex, portMAX_DELAY);
    oled.clearDisplay();
    if (showOverlay) {
      drawOverlay(hdr, tm, l1, l2, l3, isErr);
    } else if (showScreensaver) {
      drawSplashFrame(saverPhaseMs);
    } else if (showTapWave) {
      drawTapWaveFrame(s, wavePhaseMs);
    } else {
      drawIdle(s);
    }
    oled.display();
    xSemaphoreGive(busMutex);
  }

 private:
  static constexpr uint32_t kSplashDelayMs = 60000u;        // 1 min idle before screensaver starts.
  static constexpr uint32_t kSplashDurationMs = 6000u;      // 6 s horizontal v. vidyalayaa. splash.
  static constexpr uint32_t kIdleBetweenSplashMs = 6000u;   // 6 s Tap-Wave between splashes in loop.
  static constexpr uint32_t kSplashCycleMs = kSplashDurationMs + kIdleBetweenSplashMs;

  Adafruit_SSD1306 oled{128, 64, &Wire, -1, 100000UL, 100000UL};
  SemaphoreHandle_t busMutex = nullptr;
  SemaphoreHandle_t stateMutex = nullptr;
  bool ready = false;
  bool dirty = false;
  bool overlayActive = false;
  bool overlayIsError = false;
  uint32_t overlayUntil = 0;
  uint32_t lastActivityAt = 0;
  uint32_t nextDraw = 0;
  DisplayStatus status;
  String overlayHeader, overlayTime, overlayLine1, overlayLine2, overlayLine3;

  static bool canAnimate(const DisplayStatus& s) {
    return s.provisioned && !s.usbMode && s.storageOk && s.readerOk &&
           s.lastHttp != 401 && s.lastHttp != 403 &&
           (s.rtcOk || s.timeText != "--:--");
  }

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

  void drawTopBar(const DisplayStatus& s) {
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
  }

  void drawBrandBadge(int bx, int by, int bw, int bh) {
    const int br = min(8, min(bw, bh) / 4);
    oled.fillRoundRect(bx, by, bw, bh, br, SSD1306_WHITE);
    if (bw >= 18 && bh >= 20) {
      const int leftX = bx + (bw * 5) / 24;
      const int midX = bx + (bw * 10) / 24;
      const int rightX = bx + (bw * 15) / 24;
      const int topY = by + (bh * 6) / 26;
      const int botY = by + (bh * 19) / 26;
      const int thick = bw >= 26 ? 3 : 2;
      for (int t = 0; t < thick; ++t) {
        oled.drawLine(leftX + t, topY, midX + t, botY, SSD1306_BLACK);
        oled.drawLine(rightX + t, topY, midX + t, botY, SSD1306_BLACK);
      }
      const int dotSize = bw >= 36 ? 4 : (bw >= 26 ? 3 : 2);
      const int padR = bw >= 36 ? 6 : 4;
      const int padB = bh >= 36 ? 7 : 7;
      oled.fillRect(bx + bw - (dotSize + padR),
                    by + bh - (dotSize + padB),
                    dotSize, dotSize, SSD1306_BLACK);
    }
  }

  // Draws one bold geometric 20 px tall glyph for the full-screen horizontal wordmark.
  void drawSplashGlyph(int x, int y, char ch) {
    static constexpr uint8_t kHeight = 20;
    static constexpr uint8_t kGlyphV[kHeight] = {
        0x00, 0x00, 0x00, 0x00, 0x00, 0xC3, 0xC3, 0x66, 0x66, 0x66,
        0x3C, 0x3C, 0x3C, 0x18, 0x18, 0x18, 0x00, 0x00, 0x00, 0x00};
    static constexpr uint8_t kGlyphI[kHeight] = {
        0xC0, 0xC0, 0xC0, 0x00, 0x00, 0xC0, 0xC0, 0xC0, 0xC0, 0xC0,
        0xC0, 0xC0, 0xC0, 0xC0, 0xC0, 0xC0, 0x00, 0x00, 0x00, 0x00};
    static constexpr uint8_t kGlyphD[kHeight] = {
        0x03, 0x03, 0x03, 0x03, 0x03, 0x3F, 0x7F, 0xE3, 0xC3, 0xC3,
        0xC3, 0xC3, 0xC3, 0xE7, 0x7F, 0x3B, 0x00, 0x00, 0x00, 0x00};
    static constexpr uint8_t kGlyphY[kHeight] = {
        0x00, 0x00, 0x00, 0x00, 0x00, 0xC3, 0xC3, 0x66, 0x66, 0x66,
        0x3C, 0x3C, 0x3C, 0x18, 0x18, 0x18, 0x30, 0x70, 0xE0, 0xC0};
    static constexpr uint8_t kGlyphA[kHeight] = {
        0x00, 0x00, 0x00, 0x00, 0x00, 0x7C, 0x7E, 0x07, 0x03, 0x3F,
        0x7F, 0xC3, 0xC3, 0xC7, 0x7F, 0x3B, 0x00, 0x00, 0x00, 0x00};
    static constexpr uint8_t kGlyphL[kHeight] = {
        0xC0, 0xC0, 0xC0, 0xC0, 0xC0, 0xC0, 0xC0, 0xC0, 0xC0, 0xC0,
        0xC0, 0xC0, 0xC0, 0xC0, 0xC0, 0xC0, 0x00, 0x00, 0x00, 0x00};
    static constexpr uint8_t kGlyphDot[kHeight] = {
        0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x00, 0xE0, 0xE0, 0xE0, 0x00, 0x00, 0x00, 0x00};

    const uint8_t* rows = nullptr;
    uint8_t width = 8;
    switch (ch) {
      case 'v': rows = kGlyphV; width = 8; break;
      case 'i': rows = kGlyphI; width = 2; break;
      case 'd': rows = kGlyphD; width = 8; break;
      case 'y': rows = kGlyphY; width = 8; break;
      case 'a': rows = kGlyphA; width = 8; break;
      case 'l': rows = kGlyphL; width = 2; break;
      case '.': rows = kGlyphDot; width = 3; break;
      default: return;
    }
    for (uint8_t ry = 0; ry < kHeight; ++ry) {
      const uint8_t bits = rows[ry];
      if (!bits) continue;
      for (uint8_t rx = 0; rx < width; ++rx) {
        if (bits & uint8_t(0x80u >> rx)) {
          oled.drawPixel(x + rx, y + ry, SSD1306_WHITE);
        }
      }
    }
  }

  // Full-screen 128x64 horizontal lockup: v. badge on the left, "vidyalayaa." on the right.
  void drawSplashFrame(uint32_t phaseMs) {
    static constexpr char kWordmark[] = "vidyalayaa.";
    static constexpr size_t kWordLen = 11;
    // Spans x=35..125 (2 px left margin, 28x28 badge at x=2..29, 5 px gap, 2 px right margin).
    static constexpr uint8_t kCursorX[kWordLen] = {
        35, 45, 49, 59, 69, 79, 83, 93, 103, 113, 123};
    static constexpr int kBaseY = 22;  // Centered vertically alongside 28x28 badge at y=18..45.

    if (phaseMs < 750u) {
      // Phase 1: Giant v. badge pops in centered on screen.
      int bw = 44;
      if (phaseMs < 450u) {
        bw = 12 + int((phaseMs * 38u) / 450u);  // 12 -> 50 (overshoot)
      } else {
        bw = 50 - int(((phaseMs - 450u) * 6u) / 300u);  // 50 -> 44
      }
      drawBrandBadge(64 - bw / 2, 32 - bw / 2, bw, bw);
      return;
    }

    // Phase 2: Badge glides LEFT to (2, 18) and shrinks cleanly to 28x28.
    const uint32_t moveElapsed = min(phaseMs - 750u, 450u);
    const int bw = 44 - int((moveElapsed * 16u) / 450u);
    const int bx = 42 - int((moveElapsed * 40u) / 450u);
    const int by = 32 - bw / 2;
    drawBrandBadge(bx, by, bw, bw);

    // Phase 3: Bold "vidyalayaa." reveals letter by letter on the right with zero overlap.
    if (phaseMs >= 1200u) {
      const uint32_t revealElapsed = phaseMs - 1200u;
      for (size_t i = 0; i < kWordLen; ++i) {
        const uint32_t letterStart = uint32_t(i) * 75u;
        if (revealElapsed < letterStart) break;
        const uint32_t lt = min(revealElapsed - letterStart, 220u);
        const int yOffset = 5 - int((lt * 5u) / 220u);
        drawSplashGlyph(kCursorX[i], kBaseY + yOffset, kWordmark[i]);
      }
    }
  }

  void drawNfcWaveArc(int cx, int cy, int r) {
    for (int dy = -r; dy <= r; ++dy) {
      if (abs(dy) * 10 > r * 7) continue;
      int dx = 0;
      while ((dx + 1) * (dx + 1) + dy * dy <= r * r) ++dx;
      oled.drawPixel(cx + dx, cy + dy, SSD1306_WHITE);
    }
  }

  void drawTapWaveFrame(const DisplayStatus& s, uint32_t phaseMs) {
    drawTopBar(s);
    printCentered(s.timeText.isEmpty() ? "--:--" : s.timeText, 15, 2);

    // Compact NFC card + animated expanding wave arcs on left.
    oled.drawRoundRect(6, 42, 10, 14, 2, SSD1306_WHITE);
    oled.fillRect(8, 45, 3, 2, SSD1306_WHITE);
    const uint8_t step = uint8_t((phaseMs / 280u) % 4u);
    if (step >= 1) drawNfcWaveArc(16, 49, 6);
    if (step >= 2) drawNfcWaveArc(16, 49, 10);
    if (step >= 3) drawNfcWaveArc(16, 49, 14);

    oled.setTextSize(1);
    oled.setCursor(36, 40);
    oled.print("Tap Your Card");

    String subLine;
    if (s.pendingEvents > 0 && !s.wifiConnected) {
      subLine = "Offline (" + String(s.pendingEvents) + ")";
    } else if (s.pendingEvents > 0 && s.wifiConnected) {
      subLine = "Syncing (" + String(s.pendingEvents) + ")";
    } else if (!s.dateText.isEmpty()) {
      subLine = s.dateText;
    } else {
      subLine = "Ready";
    }
    oled.setCursor(36, 51);
    oled.print(fit(subLine, 15));
  }

  void drawIdle(const DisplayStatus& s) {
    drawTopBar(s);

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
