#pragma once
#include <Arduino.h>
#include <MFRC522.h>
#include <SPI.h>

class Rc522Reader {
 public:
  static constexpr uint8_t kSsPin = 5;
  static constexpr uint8_t kRstPin = 4;
  static constexpr uint8_t kSckPin = 18;
  static constexpr uint8_t kMisoPin = 19;
  static constexpr uint8_t kMosiPin = 23;

  Rc522Reader() : mfrc522(kSsPin, kRstPin) {}

  bool begin() {
    pinMode(kSsPin, OUTPUT);
    digitalWrite(kSsPin, HIGH);
    pinMode(kRstPin, OUTPUT);
    digitalWrite(kRstPin, LOW);
    delay(2);
    digitalWrite(kRstPin, HIGH);
    delay(5);

    SPI.begin(kSckPin, kMisoPin, kMosiPin, kSsPin);
    const byte ver = mfrc522.PCD_ReadRegister(MFRC522::VersionReg);
    if (ver == 0x00 || ver == 0xFF) return false;

    mfrc522.PCD_Init();
    return isHealthy();
  }

  bool isHealthy() {
    const byte ver = mfrc522.PCD_ReadRegister(MFRC522::VersionReg);
    const byte txCtrl = mfrc522.PCD_ReadRegister(MFRC522::TxControlReg);
    return ver != 0x00 && ver != 0xFF && (txCtrl & 0x03) == 0x03;
  }

  bool readUid(uint8_t* uid, uint8_t& size, size_t maxSize) {
    // Use WUPA so a card held on the antenna stays detected until lifted.
    mfrc522.PCD_WriteRegister(MFRC522::TxModeReg, 0x00);
    mfrc522.PCD_WriteRegister(MFRC522::RxModeReg, 0x00);
    mfrc522.PCD_WriteRegister(MFRC522::ModWidthReg, 0x26);

    byte atqa[2]{};
    byte atqaSize = sizeof(atqa);
    const auto wake = mfrc522.PICC_WakeupA(atqa, &atqaSize);
    if (wake != MFRC522::STATUS_OK && wake != MFRC522::STATUS_COLLISION) {
      return false;
    }
    if (!mfrc522.PICC_ReadCardSerial()) {
      return false;
    }

    size = mfrc522.uid.size <= maxSize ? mfrc522.uid.size : uint8_t(maxSize);
    memcpy(uid, mfrc522.uid.uidByte, size);
    mfrc522.PICC_HaltA();
    mfrc522.PCD_StopCrypto1();
    return size > 0;
  }

 private:
  MFRC522 mfrc522;
};
