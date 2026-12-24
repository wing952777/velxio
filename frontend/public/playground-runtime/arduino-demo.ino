#include <Arduino.h>

// YYStudio ESP32-C3 TFT Devkit
// GPIO5 controls the TFT backlight (not an onboard LED).
constexpr uint8_t TFT_BACKLIGHT = 5;
bool backlightOn = false;
unsigned long counter = 0;

void setup() {
  Serial.begin(115200); // UART0: TX=21, RX=20
  pinMode(TFT_BACKLIGHT, OUTPUT);
  Serial.println("Hello from YY Playground!");
}

void loop() {
  backlightOn = !backlightOn;
  digitalWrite(TFT_BACKLIGHT, backlightOn ? HIGH : LOW);
  Serial.printf("Tick %lu | GPIO5 backlight: %s\n",
                counter++, backlightOn ? "ON" : "OFF");
  delay(1000);
}
