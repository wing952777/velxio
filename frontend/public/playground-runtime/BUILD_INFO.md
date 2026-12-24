# YY Playground Arduino demo firmware

This image is compiled from `arduino-demo.ino`, the first built-in example in
`playground/src/project.js`.

- Framework: Arduino ESP32 core 3.3.10
- Board: `espressif:esp32:esp32c3` (ESP32C3 Dev Module)
- Options: 4 MB flash, USB CDC On Boot default
- Output: 4 MiB ESP32-C3 merged image, suitable for the browser ESP-EMU runtime
- Build command: `arduino-cli compile --fqbn espressif:esp32:esp32c3 --board-options CDCOnBoot=default,FlashSize=4M --output-dir output sketch`
- License of the Arduino ESP32 core used to build this example: LGPL-2.1-or-later (see the upstream core `LICENSE.md`). The example source is part of YYStudio documentation.

The demo writes UART0 at 115200 baud and toggles the TFT backlight on GPIO5
once per second. It does not represent an onboard LED.
