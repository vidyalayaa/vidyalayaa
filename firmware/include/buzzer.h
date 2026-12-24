#pragma once
#include <Arduino.h>
#include <atomic>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <freertos/task.h>

enum class BuzzerPattern : uint8_t {
  BootReady,
  TapRegistered,
  TapUnknown,
  TapRepeat,
  EnrollScanned,
  ProvisionedOk,
  ErrorAlert,
  LowBattery,
  OtaReady,
  OtaFailed,
};

class Buzzer {
 public:
  bool begin(uint8_t gpioPin, bool initiallyEnabled = true) {
    pin = gpioPin;
    enabled = initiallyEnabled;
    pinMode(pin, OUTPUT);
    digitalWrite(pin, LOW);
    queue = xQueueCreate(8, sizeof(BuzzerPattern));
    if (!queue) return false;
    return xTaskCreate(taskLoop, "vidya-buz", 2048, this, 1, &taskHandle) == pdPASS;
  }

  void setEnabled(bool isEnabled) { enabled = isEnabled; }
  bool isEnabled() const { return enabled.load(); }

  void play(BuzzerPattern pattern) {
    if (!queue || !enabled.load()) return;
    xQueueSend(queue, &pattern, 0);
  }

 private:
  struct Note {
    uint16_t freqHz;
    uint16_t durationMs;
    uint16_t pauseAfterMs;
  };

  uint8_t pin = 0;
  std::atomic<bool> enabled{true};
  QueueHandle_t queue = nullptr;
  TaskHandle_t taskHandle = nullptr;

  void playNotes(const Note* notes, size_t count) {
    for (size_t i = 0; i < count; ++i) {
      if (!enabled.load()) {
        noTone(pin);
        return;
      }
      if (notes[i].freqHz > 0 && notes[i].durationMs > 0) {
        tone(pin, notes[i].freqHz, notes[i].durationMs);
        vTaskDelay(pdMS_TO_TICKS(notes[i].durationMs + 5));
      }
      if (notes[i].pauseAfterMs > 0) {
        vTaskDelay(pdMS_TO_TICKS(notes[i].pauseAfterMs));
      }
    }
  }

  void dispatch(BuzzerPattern pattern) {
    switch (pattern) {
      case BuzzerPattern::BootReady: {
        static constexpr Note seq[] = {{1200, 70, 40}, {2000, 90, 0}};
        playNotes(seq, 2);
        break;
      }
      case BuzzerPattern::TapRegistered: {
        static constexpr Note seq[] = {{2200, 80, 0}};
        playNotes(seq, 1);
        break;
      }
      case BuzzerPattern::TapUnknown: {
        static constexpr Note seq[] = {{900, 80, 70}, {900, 80, 0}};
        playNotes(seq, 2);
        break;
      }
      case BuzzerPattern::TapRepeat: {
        static constexpr Note seq[] = {{1000, 40, 0}};
        playNotes(seq, 1);
        break;
      }
      case BuzzerPattern::EnrollScanned: {
        static constexpr Note seq[] = {{2400, 60, 0}};
        playNotes(seq, 1);
        break;
      }
      case BuzzerPattern::ProvisionedOk: {
        static constexpr Note seq[] = {{1568, 80, 35}, {1976, 80, 35}, {2637, 120, 0}};
        playNotes(seq, 3);
        break;
      }
      case BuzzerPattern::ErrorAlert: {
        static constexpr Note seq[] = {{500, 150, 80}, {500, 150, 0}};
        playNotes(seq, 2);
        break;
      }
      case BuzzerPattern::LowBattery: {
        static constexpr Note seq[] = {{800, 50, 0}};
        playNotes(seq, 1);
        break;
      }
      case BuzzerPattern::OtaReady: {
        static constexpr Note seq[] = {{1760, 80, 40}, {2349, 120, 0}};
        playNotes(seq, 2);
        break;
      }
      case BuzzerPattern::OtaFailed: {
        static constexpr Note seq[] = {{500, 180, 80}, {400, 220, 0}};
        playNotes(seq, 2);
        break;
      }
    }
  }

  static void taskLoop(void* param) {
    auto* self = static_cast<Buzzer*>(param);
    BuzzerPattern pattern{};
    for (;;) {
      if (xQueueReceive(self->queue, &pattern, portMAX_DELAY) == pdTRUE) {
        self->dispatch(pattern);
      }
    }
  }
};
