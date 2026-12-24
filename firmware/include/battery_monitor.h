#pragma once
#include <Arduino.h>

// Configurable hardware pins (override via PlatformIO build_flags if needed).
// Default mode: FM5324 power bank module
//   - BAT+ via equal divider (100 kOhm + 100 kOhm) -> GPIO34 (ADC1_CH6)
//   - VIN (5V USB in) via equal divider (10 kOhm + 10 kOhm) -> GPIO35 (~2.5V = HIGH)
// Define BATTERY_CHARGER_TP4056 to use TP4056 open-drain active-LOW CHRG (GPIO35)
// + STDBY (GPIO39) with external 10 kOhm pull-ups to 3.3V instead.
#ifndef BATTERY_ADC_PIN
#define BATTERY_ADC_PIN 34
#endif
#ifndef BATTERY_DIVIDER_RATIO
#define BATTERY_DIVIDER_RATIO 2.0f
#endif
#ifndef BATTERY_ADC_SAMPLES
#define BATTERY_ADC_SAMPLES 16
#endif

#ifdef BATTERY_CHARGER_TP4056
#ifndef BATTERY_CHRG_PIN
#define BATTERY_CHRG_PIN 35
#endif
#ifndef BATTERY_STDBY_PIN
#define BATTERY_STDBY_PIN 39
#endif
#else
#ifndef BATTERY_VBUS_PIN
#define BATTERY_VBUS_PIN 35
#endif
#ifndef BATTERY_FULL_MV
#define BATTERY_FULL_MV 4150u
#endif
#endif

struct BatterySample {
  bool valid = false;
  int percent = -1; // 0..100 when valid, -1 when unavailable/unwired
  uint32_t millivolts = 0;
  const char *chargingState = "UNKNOWN"; // CHARGING, DISCHARGING, FULL, UNKNOWN
};

class BatteryMonitor {
public:
  void begin() {
    if (BATTERY_ADC_PIN >= 0) {
      pinMode(BATTERY_ADC_PIN, INPUT);
      analogSetPinAttenuation(BATTERY_ADC_PIN, ADC_11db);
    }
#ifdef BATTERY_CHARGER_TP4056
    if (BATTERY_CHRG_PIN >= 0) {
      pinMode(BATTERY_CHRG_PIN, INPUT);
    }
    if (BATTERY_STDBY_PIN >= 0) {
      pinMode(BATTERY_STDBY_PIN, INPUT);
    }
#else
    if (BATTERY_VBUS_PIN >= 0) {
      pinMode(BATTERY_VBUS_PIN, INPUT);
    }
#endif
  }

  BatterySample sample() const {
    BatterySample out;
    if (BATTERY_ADC_PIN >= 0) {
      uint32_t totalMv = 0;
      for (int i = 0; i < BATTERY_ADC_SAMPLES; ++i) {
        totalMv += analogReadMilliVolts(BATTERY_ADC_PIN);
      }
      const float avgPinMv = float(totalMv) / float(BATTERY_ADC_SAMPLES);
      const float batMv = avgPinMv * BATTERY_DIVIDER_RATIO;
      if (batMv >= 1000.0f && batMv <= 5000.0f) {
        out.valid = true;
        out.millivolts = uint32_t(batMv + 0.5f);
        out.percent = voltageToPercent(out.millivolts);
      }
    }
    out.chargingState = readChargingState(out.valid, out.millivolts);
    return out;
  }

private:
  // Piecewise-linear discharge curve for a single-cell (1S) LiPo/Li-ion battery.
  static int voltageToPercent(uint32_t mv) {
    struct Point {
      uint32_t mv;
      int pct;
    };
    static constexpr Point curve[] = {
        {4200, 100}, {4060, 90}, {3980, 80}, {3920, 70}, {3870, 60}, {3820, 50},
        {3790, 40},  {3770, 30}, {3740, 20}, {3680, 10}, {3450, 5},  {3300, 0},
    };
    if (mv >= curve[0].mv)
      return 100;
    constexpr size_t n = sizeof(curve) / sizeof(curve[0]);
    if (mv <= curve[n - 1].mv)
      return 0;
    for (size_t i = 0; i + 1 < n; ++i) {
      const auto &high = curve[i];
      const auto &low = curve[i + 1];
      if (mv >= low.mv) {
        const float ratio = float(mv - low.mv) / float(high.mv - low.mv);
        return low.pct + int(ratio * float(high.pct - low.pct) + 0.5f);
      }
    }
    return 0;
  }

#ifdef BATTERY_CHARGER_TP4056
  // TP4056 open-drain active-LOW status pins:
  //   CHRG=LOW,  STDBY=HIGH -> CHARGING
  //   CHRG=HIGH, STDBY=LOW  -> FULL
  //   CHRG=HIGH, STDBY=HIGH -> DISCHARGING (when battery divider connected)
  //   CHRG=LOW,  STDBY=LOW  -> UNKNOWN (fault / unwired)
  static const char *readChargingState(bool hasBattery, uint32_t) {
    if (BATTERY_CHRG_PIN < 0 || BATTERY_STDBY_PIN < 0)
      return "UNKNOWN";
    const bool chrgLow = digitalRead(BATTERY_CHRG_PIN) == LOW;
    const bool stdbyLow = digitalRead(BATTERY_STDBY_PIN) == LOW;
    if (chrgLow && !stdbyLow)
      return "CHARGING";
    if (!chrgLow && stdbyLow)
      return "FULL";
    if (!chrgLow && !stdbyLow)
      return hasBattery ? "DISCHARGING" : "UNKNOWN";
    return "UNKNOWN";
  }
#else
  // FM5324 5V USB input sense (active-HIGH via 10 kOhm + 10 kOhm divider):
  //   VBUS=HIGH -> FULL if battery >= BATTERY_FULL_MV, else CHARGING
  //   VBUS=LOW  -> DISCHARGING (when battery divider connected), else UNKNOWN
  static const char *readChargingState(bool hasBattery, uint32_t batMv) {
    if (BATTERY_VBUS_PIN < 0)
      return "UNKNOWN";
    const bool vbusHigh = digitalRead(BATTERY_VBUS_PIN) == HIGH;
    if (vbusHigh)
      return (hasBattery && batMv >= BATTERY_FULL_MV) ? "FULL" : "CHARGING";
    return hasBattery ? "DISCHARGING" : "UNKNOWN";
  }
#endif
};
