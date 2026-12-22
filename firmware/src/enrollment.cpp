#include "rc522_reader.h"
#include "usb_enrollment.h"

namespace {
Rc522Reader nfc;
UsbEnrollment enrollment;
UsbLines<64> usb;
bool readerReady = false;
}

void setup() {
  Serial.begin(115200);
  readerReady = nfc.begin();
}

void loop() {
  usb.poll([](const char* line) { enrollment.command(line, true, readerReady); });
  if (enrollment.scanning()) {
    uint8_t uid[16]{}, size = 0;
    const bool present = nfc.readUid(uid, size, sizeof(uid));
    enrollment.sample(present, uid, size);
  }
  delay(5);
}
