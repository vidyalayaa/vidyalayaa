#pragma once
#include <Arduino.h>
#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>

struct RgbColor {
  uint8_t r;
  uint8_t g;
  uint8_t b;
};

namespace RgbPalette {
// Calibrated for 3.3 V Common Cathode with 330 ohm (Red) and 150 ohm (Green/Blue).
// Website brand accent (#c7f55b -> 199, 245, 91).
constexpr RgbColor BrandLime{140, 255, 20};
constexpr RgbColor TapSavedGreen{0, 255, 35};
constexpr RgbColor ErrorRed{255, 0, 0};
constexpr RgbColor OfflineAmber{255, 165, 0};
constexpr RgbColor ProvisionCyan{0, 220, 255};
constexpr RgbColor EnrollBlue{0, 40, 255};
constexpr RgbColor EnrollArmedCyan{0, 240, 255};
constexpr RgbColor OtaViolet{200, 0, 255};
constexpr RgbColor SuccessWhite{215, 255, 255};
constexpr RgbColor Off{0, 0, 0};
}  // namespace RgbPalette

enum class RgbPattern : uint8_t {
  Solid,
  PulseSlow,
  PulseFast,
  BlinkSlow,
  BlinkFast,
};

class RgbLed {
 public:
  bool begin(uint8_t rPin, uint8_t gPin, uint8_t bPin, uint8_t initialBrightness = 85) {
    redPin = rPin;
    greenPin = gPin;
    bluePin = bPin;
    brightness = initialBrightness > 100 ? 100 : initialBrightness;
    mutex = xSemaphoreCreateMutex();
    if (!mutex) return false;

#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcAttach(redPin, kPwmFreqHz, kPwmBits);
    ledcAttach(greenPin, kPwmFreqHz, kPwmBits);
    ledcAttach(bluePin, kPwmFreqHz, kPwmBits);
#else
    // Use channels 2-4 (Timers 1-2) so tone() on channel 0 (Timer 0) never conflicts.
    ledcSetup(kRedChannel, kPwmFreqHz, kPwmBits);
    ledcSetup(kGreenChannel, kPwmFreqHz, kPwmBits);
    ledcSetup(kBlueChannel, kPwmFreqHz, kPwmBits);
    ledcAttachPin(redPin, kRedChannel);
    ledcAttachPin(greenPin, kGreenChannel);
    ledcAttachPin(bluePin, kBlueChannel);
#endif

    initialized = true;
    setStatus(RgbPalette::BrandLime, RgbPattern::Solid);
    refresh();
    return true;
  }

  bool startTask() {
    if (!initialized || taskHandle) return taskHandle != nullptr;
    return xTaskCreate(taskLoop, "vidya-led", 2048, this, 2, &taskHandle) == pdPASS;
  }

  bool hasTask() const { return taskHandle != nullptr; }

  void playStartupSweep(uint16_t stepMs = 180) {
    if (!initialized || !mutex) return;
    static constexpr RgbColor kStartupColors[] = {
        RgbPalette::ErrorRed,
        RgbPalette::OfflineAmber,
        RgbPalette::BrandLime,
        RgbPalette::TapSavedGreen,
        RgbPalette::ProvisionCyan,
        RgbPalette::EnrollBlue,
        RgbPalette::OtaViolet,
        RgbPalette::SuccessWhite,
    };
    for (const auto& color : kStartupColors) {
      setStatus(color, RgbPattern::Solid);
      refresh();
      delay(stepMs);
    }
    // Settle onto website lime green (#c7f55b) after initialization sweep.
    setStatus(RgbPalette::BrandLime, RgbPattern::Solid);
    refresh();
  }

  void setBrightness(uint8_t percent) {
    if (!initialized || !mutex) return;
    xSemaphoreTake(mutex, portMAX_DELAY);
    brightness = percent > 100 ? 100 : percent;
    xSemaphoreGive(mutex);
  }

  void setStatus(RgbColor color, RgbPattern pattern = RgbPattern::Solid) {
    if (!initialized || !mutex) return;
    xSemaphoreTake(mutex, portMAX_DELAY);
    baseColor = color;
    basePattern = pattern;
    xSemaphoreGive(mutex);
  }

  void flash(RgbColor color, uint32_t durationMs, uint16_t blinkPeriodMs = 0) {
    if (!initialized || !mutex) return;
    xSemaphoreTake(mutex, portMAX_DELAY);
    overlayActive = true;
    overlayColor = color;
    overlayUntil = millis() + durationMs;
    overlayBlinkMs = blinkPeriodMs;
    overlayStartedAt = millis();
    xSemaphoreGive(mutex);
    refresh();
  }

  void refresh() {
    if (!initialized || !mutex) return;
    const uint32_t now = millis();

    RgbColor activeColor{};
    RgbPattern activePattern = RgbPattern::Solid;
    bool isOverlay = false;
    uint16_t blinkMs = 0;
    uint32_t overlayStart = 0;
    uint8_t level = 0;

    xSemaphoreTake(mutex, portMAX_DELAY);
    if (overlayActive && int32_t(now - overlayUntil) >= 0) {
      overlayActive = false;
    }
    if (overlayActive) {
      isOverlay = true;
      activeColor = overlayColor;
      blinkMs = overlayBlinkMs;
      overlayStart = overlayStartedAt;
    } else {
      activeColor = baseColor;
      activePattern = basePattern;
    }
    level = brightness;
    xSemaphoreGive(mutex);

    uint16_t scale256 = 256;
    if (isOverlay) {
      if (blinkMs > 0) {
        const uint32_t phase = (now - overlayStart) % blinkMs;
        scale256 = phase < (blinkMs / 2) ? 256 : 0;
      }
    } else {
      scale256 = patternScale256(activePattern, now);
    }

    const uint32_t r = (uint32_t(activeColor.r) * kRedChannelScale * scale256 * level) /
                       (255u * 256u * 100u);
    const uint32_t g = (uint32_t(activeColor.g) * kGreenChannelScale * scale256 * level) /
                       (255u * 256u * 100u);
    const uint32_t b = (uint32_t(activeColor.b) * kBlueChannelScale * scale256 * level) /
                       (255u * 256u * 100u);

    xSemaphoreTake(mutex, portMAX_DELAY);
    writeRaw(uint8_t(min(r, 255u)), uint8_t(min(g, 255u)), uint8_t(min(b, 255u)));
    xSemaphoreGive(mutex);
  }

 private:
  static constexpr uint32_t kPwmFreqHz = 5000;
  static constexpr uint8_t kPwmBits = 8;
  static constexpr uint8_t kRedChannel = 2;
  static constexpr uint8_t kGreenChannel = 3;
  static constexpr uint8_t kBlueChannel = 4;
  // Channel balance for 3.3 V with 330 ohm on Red (Vf ~2.0 V) vs 150 ohm on Green/Blue (Vf ~2.9 V).
  static constexpr uint8_t kRedChannelScale = 200;
  static constexpr uint8_t kGreenChannelScale = 255;
  static constexpr uint8_t kBlueChannelScale = 255;

  SemaphoreHandle_t mutex = nullptr;
  TaskHandle_t taskHandle = nullptr;
  bool initialized = false;
  uint8_t redPin = 0;
  uint8_t greenPin = 0;
  uint8_t bluePin = 0;
  uint8_t brightness = 85;

  RgbColor baseColor = RgbPalette::BrandLime;
  RgbPattern basePattern = RgbPattern::Solid;

  bool overlayActive = false;
  RgbColor overlayColor = RgbPalette::Off;
  uint32_t overlayUntil = 0;
  uint32_t overlayStartedAt = 0;
  uint16_t overlayBlinkMs = 0;

  static uint16_t patternScale256(RgbPattern pattern, uint32_t nowMs) {
    switch (pattern) {
      case RgbPattern::Solid:
        return 256;
      case RgbPattern::PulseSlow:
        return triangleScale(nowMs, 1800, 48, 256);
      case RgbPattern::PulseFast:
        return triangleScale(nowMs, 600, 32, 256);
      case RgbPattern::BlinkSlow:
        return (nowMs % 1000u) < 500u ? 256 : 0;
      case RgbPattern::BlinkFast:
        return (nowMs % 300u) < 150u ? 256 : 0;
    }
    return 256;
  }

  static uint16_t triangleScale(uint32_t nowMs, uint32_t periodMs, uint16_t minScale,
                                uint16_t maxScale) {
    const uint32_t half = periodMs / 2;
    const uint32_t phase = nowMs % periodMs;
    const uint32_t pos = phase < half ? phase : (periodMs - phase);
    return uint16_t(minScale + ((maxScale - minScale) * pos) / half);
  }

  static void taskLoop(void* param) {
    auto* self = static_cast<RgbLed*>(param);
    for (;;) {
      self->refresh();
      vTaskDelay(pdMS_TO_TICKS(20));
    }
  }

  void writeRaw(uint8_t r, uint8_t g, uint8_t b) {
    // Common Cathode: active-HIGH PWM duty (0 = OFF, 255 = full ON).
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcWrite(redPin, r);
    ledcWrite(greenPin, g);
    ledcWrite(bluePin, b);
#else
    ledcWrite(kRedChannel, r);
    ledcWrite(kGreenChannel, g);
    ledcWrite(kBlueChannel, b);
#endif
  }
};
