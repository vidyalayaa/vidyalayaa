#pragma once
#include <Arduino.h>
#include <ArduinoJson.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <algorithm>
#include <vector>

struct RosterEntry {
  String uid;
  String code;
  String name;
};

class StudentRoster {
 public:
  bool begin() {
    mutex = xSemaphoreCreateMutex();
    if (!mutex) return false;
    if (prefs.begin("roster", false)) {
      version = prefs.getString("version", "");
    }
    return loadFromFlash();
  }

  String currentVersion() const {
    if (!mutex) return version;
    xSemaphoreTake(mutex, portMAX_DELAY);
    String copy = version;
    xSemaphoreGive(mutex);
    return copy;
  }

  size_t count() const {
    if (!mutex) return 0;
    xSemaphoreTake(mutex, portMAX_DELAY);
    const size_t n = entries.size();
    xSemaphoreGive(mutex);
    return n;
  }

  bool lookup(const char* cardUid, String& studentName, String& studentCode) const {
    if (!mutex || !cardUid || !*cardUid) return false;
    String key(cardUid);
    key.toUpperCase();
    xSemaphoreTake(mutex, portMAX_DELAY);
    const auto it = std::lower_bound(
        entries.begin(), entries.end(), key,
        [](const RosterEntry& entry, const String& target) { return entry.uid < target; });
    const bool found = it != entries.end() && it->uid == key;
    if (found) {
      studentName = it->name;
      studentCode = it->code;
    }
    xSemaphoreGive(mutex);
    return found;
  }

  bool saveFromJson(JsonArrayConst cards, const String& newVersion) {
    if (!mutex) return false;
    std::vector<RosterEntry> next;
    next.reserve(cards.size());

    File file = LittleFS.open(tempPath, "w");
    if (!file) return false;

    for (JsonObjectConst card : cards) {
      String uid = card["card_uid"] | "";
      String code = card["student_code"] | "";
      String name = card["student_name"] | "";
      uid.trim();
      uid.toUpperCase();
      code.trim();
      name.trim();
      code.replace('\t', ' ');
      code.replace('\n', ' ');
      name.replace('\t', ' ');
      name.replace('\n', ' ');
      if (uid.isEmpty()) continue;
      if (name.isEmpty()) name = "Student";
      file.printf("%s\t%s\t%s\n", uid.c_str(), code.c_str(), name.c_str());
      next.push_back({uid, code, name});
    }
    file.flush();
    file.close();

    if (!LittleFS.rename(tempPath, rosterPath)) {
      LittleFS.remove(tempPath);
      return false;
    }

    std::sort(next.begin(), next.end(),
              [](const RosterEntry& a, const RosterEntry& b) { return a.uid < b.uid; });

    xSemaphoreTake(mutex, portMAX_DELAY);
    entries.swap(next);
    version = newVersion;
    if (prefs.begin("roster", false)) {
      prefs.putString("version", version);
    }
    xSemaphoreGive(mutex);
    return true;
  }

 private:
  static constexpr const char* rosterPath = "/roster.tsv";
  static constexpr const char* tempPath = "/roster.tsv.tmp";
  SemaphoreHandle_t mutex = nullptr;
  Preferences prefs;
  String version;
  std::vector<RosterEntry> entries;

  bool loadFromFlash() {
    if (!LittleFS.exists(rosterPath)) return true;
    File file = LittleFS.open(rosterPath, "r");
    if (!file) return false;
    std::vector<RosterEntry> loaded;
    while (file.available()) {
      String line = file.readStringUntil('\n');
      line.trim();
      if (line.isEmpty()) continue;
      const int firstTab = line.indexOf('\t');
      const int secondTab = firstTab >= 0 ? line.indexOf('\t', firstTab + 1) : -1;
      if (firstTab <= 0 || secondTab <= firstTab) continue;
      String uid = line.substring(0, firstTab);
      uid.toUpperCase();
      String code = line.substring(firstTab + 1, secondTab);
      String name = line.substring(secondTab + 1);
      loaded.push_back({uid, code, name});
    }
    file.close();
    std::sort(loaded.begin(), loaded.end(),
              [](const RosterEntry& a, const RosterEntry& b) { return a.uid < b.uid; });
    xSemaphoreTake(mutex, portMAX_DELAY);
    entries.swap(loaded);
    xSemaphoreGive(mutex);
    return true;
  }
};
