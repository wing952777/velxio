import { encodeCosimRegister, encodeI2cClaim } from './svm41VirtualPart.js'

export const IMU_BMI270_I2C_ADDRESS = 0x68
export const IMU_BMM150_AUX_I2C_ADDRESS = 0x10
export const BMI270_CHIP_ID = 0x24
export const BMM150_CHIP_ID = 0x32

const BMI2_REG = Object.freeze({
  CHIP_ID: 0x00,
  ERR_REG: 0x02,
  STATUS: 0x03,
  AUX_X_LSB: 0x04,
  ACC_X_LSB: 0x0C,
  GYR_X_LSB: 0x12,
  SENSORTIME_0: 0x18,
  EVENT: 0x1B,
  INT_STATUS_0: 0x1C,
  INT_STATUS_1: 0x1D,
  INTERNAL_STATUS: 0x21,
  TEMPERATURE_0: 0x22,
  FIFO_LENGTH_0: 0x24,
  FIFO_DATA: 0x26,
  FEAT_PAGE: 0x2F,
  FEATURES: 0x30,
  ACC_CONF: 0x40,
  ACC_RANGE: 0x41,
  GYR_CONF: 0x42,
  GYR_RANGE: 0x43,
  AUX_CONF: 0x44,
  FIFO_CONFIG_0: 0x48,
  FIFO_CONFIG_1: 0x49,
  AUX_DEV_ID: 0x4B,
  AUX_IF_CONF: 0x4C,
  AUX_RD_ADDR: 0x4D,
  AUX_WR_ADDR: 0x4E,
  AUX_WR_DATA: 0x4F,
  INIT_CTRL: 0x59,
  INIT_ADDR_0: 0x5B,
  INIT_ADDR_1: 0x5C,
  INIT_DATA: 0x5E,
  AUX_IF_TRIM: 0x68,
  IF_CONF: 0x6B,
  PWR_CONF: 0x7C,
  PWR_CTRL: 0x7D,
  CMD: 0x7E,
})

const BMM150_REG = Object.freeze({
  CHIP_ID: 0x40,
  DATA_X_LSB: 0x42,
  DATA_READY_STATUS: 0x48,
  INTERRUPT_STATUS: 0x4A,
  POWER_CONTROL: 0x4B,
  OP_MODE: 0x4C,
  INT_CONFIG: 0x4D,
  AXES_ENABLE: 0x4E,
  LOW_THRESHOLD: 0x4F,
  HIGH_THRESHOLD: 0x50,
  REP_XY: 0x51,
  REP_Z: 0x52,
  DIG_X1: 0x5D,
  DIG_Y1: 0x5E,
  DIG_Z4_LSB: 0x62,
  DIG_X2: 0x64,
  DIG_Y2: 0x65,
  DIG_Z2_LSB: 0x68,
  DIG_Z1_LSB: 0x6A,
  DIG_XYZ1_LSB: 0x6C,
  DIG_Z3_LSB: 0x6E,
  DIG_XY2: 0x70,
  DIG_XY1: 0x71,
})

const BMI2_CMD_SOFT_RESET = 0xB6
const BMI2_CMD_FIFO_FLUSH = 0xB0
const BMI2_AUX_EN_MASK = 0x01
const BMI2_GYR_EN_MASK = 0x02
const BMI2_ACC_EN_MASK = 0x04
const BMI2_STATUS_CMD_RDY = 0x10
const BMI2_DRDY_AUX = 0x20
const BMI2_DRDY_GYR = 0x40
const BMI2_DRDY_ACC = 0x80

const DEFAULT_DATA = Object.freeze({
  accelXG: 0.02,
  accelYG: -0.01,
  accelZG: 1.00,
  gyroXDps: 0.15,
  gyroYDps: -0.10,
  gyroZDps: 0.05,
  magXUt: 22.0,
  magYUt: -6.0,
  magZUt: 41.0,
  temperatureC: 25.0,
})

const ACC_LSB_PER_G = Object.freeze([16384, 8192, 4096, 2048])
const GYR_LSB_PER_DPS = Object.freeze([16.384, 32.768, 65.536, 131.072, 262.144])
const AUX_BURST_LENGTHS = Object.freeze([1, 2, 6, 8])
const BMM150_DEFAULT_RHALL = 4096

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const asUint8Array = value => value instanceof Uint8Array ? value : Uint8Array.from(value || [])

function gpioNumber(value) {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  const match = String(value || '').match(/^(?:GPIO)?(\d+)$/i)
  return match ? Number(match[1]) : null
}

function writeInt16LE(target, offset, value) {
  const clamped = clamp(Math.round(value), -32768, 32767)
  const unsigned = clamped & 0xFFFF
  target[offset] = unsigned & 0xFF
  target[offset + 1] = (unsigned >> 8) & 0xFF
}

function odrPeriodNs(odrCode) {
  const code = clamp(odrCode & 0x0F, 1, 12)
  const hz = (1 << code) * 0.390625
  return Math.max(250_000, Math.round(1_000_000_000 / hz))
}

function createBmm150State(data) {
  const regs = new Uint8Array(256)
  const state = {
    regs,
    selfTestPassed: false,
    resetToSuspend() {
      regs.fill(0)
      state.selfTestPassed = false
      // Factory trim values engineered so BMM150 fixed-point and float
      // compensation yield exact 0.5 uT/LSB (X/Y) and 1.0 uT/LSB (Z) at RHALL=4096.
      regs[BMM150_REG.DIG_X1] = 0x00
      regs[BMM150_REG.DIG_Y1] = 0x00
      regs[BMM150_REG.DIG_Z4_LSB] = 0x00
      regs[BMM150_REG.DIG_Z4_LSB + 1] = 0x00
      regs[BMM150_REG.DIG_X2] = 96
      regs[BMM150_REG.DIG_Y2] = 96
      regs[BMM150_REG.DIG_Z2_LSB] = 0x00
      regs[BMM150_REG.DIG_Z2_LSB + 1] = 0x04 // 1024
      regs[BMM150_REG.DIG_Z1_LSB] = 0x00
      regs[BMM150_REG.DIG_Z1_LSB + 1] = 0x20 // 8192
      regs[BMM150_REG.DIG_XYZ1_LSB] = 0x00
      regs[BMM150_REG.DIG_XYZ1_LSB + 1] = 0x10 // 4096
      regs[BMM150_REG.DIG_Z3_LSB] = 0x00
      regs[BMM150_REG.DIG_Z3_LSB + 1] = 0x00
      regs[BMM150_REG.DIG_XY2] = 0x00
      regs[BMM150_REG.DIG_XY1] = 0x00
    },
    enterSleepDefaults() {
      regs[BMM150_REG.CHIP_ID] = BMM150_CHIP_ID
      regs[BMM150_REG.OP_MODE] = 0x06 // Sleep mode (op_mode = 0x03 in bits 2:1)
      regs[BMM150_REG.INT_CONFIG] = 0x3F
      regs[BMM150_REG.AXES_ENABLE] = 0x07
    },
    isPowered() {
      return Boolean(regs[BMM150_REG.POWER_CONTROL] & 0x01)
    },
    refreshDataRegisters() {
      if (!state.isPowered()) {
        regs[BMM150_REG.CHIP_ID] = 0x00
        return
      }
      regs[BMM150_REG.CHIP_ID] = BMM150_CHIP_ID
      const opMode = (regs[BMM150_REG.OP_MODE] >> 1) & 0x03
      const advSt = (regs[BMM150_REG.OP_MODE] >> 6) & 0x03
      const axesDisabled = (regs[BMM150_REG.AXES_ENABLE] >> 3) & 0x07

      const zBiasUt = advSt === 0x03 ? 105 : advSt === 0x02 ? -105 : 0
      const rawX = (axesDisabled & 0x01) ? 0 : clamp(Math.round((Number(data.magXUt) || 0) * 2), -4095, 4095)
      const rawY = (axesDisabled & 0x02) ? 0 : clamp(Math.round((Number(data.magYUt) || 0) * 2), -4095, 4095)
      const rawZ = (axesDisabled & 0x04) ? 0 : clamp(Math.round((Number(data.magZUt) || 0) + zBiasUt), -16383, 16383)
      const rawR = BMM150_DEFAULT_RHALL
      const stBit = state.selfTestPassed ? 1 : 0
      const drdyBit = opMode === 0x00 || regs[BMM150_REG.DATA_READY_STATUS] & 0x01 ? 1 : 0

      regs[BMM150_REG.DATA_X_LSB] = ((rawX & 0x1F) << 3) | stBit
      regs[BMM150_REG.DATA_X_LSB + 1] = (rawX >> 5) & 0xFF
      regs[BMM150_REG.DATA_X_LSB + 2] = ((rawY & 0x1F) << 3) | stBit
      regs[BMM150_REG.DATA_X_LSB + 3] = (rawY >> 5) & 0xFF
      regs[BMM150_REG.DATA_X_LSB + 4] = ((rawZ & 0x7F) << 1) | stBit
      regs[BMM150_REG.DATA_X_LSB + 5] = (rawZ >> 7) & 0xFF
      regs[BMM150_REG.DATA_READY_STATUS] = ((rawR & 0x3F) << 2) | drdyBit
      regs[BMM150_REG.DATA_READY_STATUS + 1] = (rawR >> 6) & 0xFF
    },
    write(regAddr, value) {
      const addr = regAddr & 0xFF
      const byte = value & 0xFF
      if (addr === BMM150_REG.POWER_CONTROL) {
        const wasPowered = state.isPowered()
        const softReset = (byte & 0x82) === 0x82
        regs[BMM150_REG.POWER_CONTROL] = byte & 0x7D
        if (!state.isPowered()) {
          state.resetToSuspend()
          return
        }
        if (!wasPowered || softReset) {
          state.enterSleepDefaults()
        }
        state.refreshDataRegisters()
        return
      }
      if (!state.isPowered()) return
      if (addr === BMM150_REG.CHIP_ID || (addr >= BMM150_REG.DIG_X1 && addr <= BMM150_REG.DIG_XY1)) return
      regs[addr] = byte
      if (addr === BMM150_REG.OP_MODE) {
        // Normal self-test bit (bit 0) runs immediately and clears itself.
        if (byte & 0x01) {
          state.selfTestPassed = true
          regs[BMM150_REG.OP_MODE] &= ~0x01
        }
        const opMode = (regs[BMM150_REG.OP_MODE] >> 1) & 0x03
        if (opMode === 0x00) {
          // Normal continuous mode: data ready
          regs[BMM150_REG.DATA_READY_STATUS] |= 0x01
        } else if (opMode === 0x01) {
          // Forced single-shot mode: sample once, assert DRDY, return to Sleep (0x03)
          regs[BMM150_REG.DATA_READY_STATUS] |= 0x01
          state.refreshDataRegisters()
          regs[BMM150_REG.OP_MODE] = (regs[BMM150_REG.OP_MODE] & ~0x06) | (0x03 << 1)
          return
        }
      }
      state.refreshDataRegisters()
    },
    read(regAddr, length) {
      state.refreshDataRegisters()
      const output = new Uint8Array(length)
      for (let index = 0; index < length; index += 1) {
        output[index] = regs[(regAddr + index) & 0xFF]
      }
      return output
    },
  }
  state.resetToSuspend()
  return state
}

export function createImuVirtualPart(options = {}) {
  const data = { ...DEFAULT_DATA, ...(options.data || {}) }
  const regs = new Uint8Array(256)
  const configRam = new Uint8Array(8192)
  const featurePages = Array.from({ length: 8 }, () => new Uint8Array(16))
  const bmm150 = createBmm150State(data)

  const model = {
    address: IMU_BMI270_I2C_ADDRESS,
    auxAddress: IMU_BMM150_AUX_I2C_ADDRESS,
    pins: {
      sda: gpioNumber(options.pins?.SDA),
      scl: gpioNumber(options.pins?.SCL),
      int1: gpioNumber(options.pins?.INT1),
      int2: gpioNumber(options.pins?.INT2),
    },
    data,
    nowNs: 0,
    registerPointer: 0,
    configLoaded: false,
    lastAccSampleNs: -1_000_000_000,
    lastGyrSampleNs: -1_000_000_000,
    lastAuxSampleNs: -1_000_000_000,
    setNow(nowNs) {
      model.nowNs = Number(nowNs) || 0
    },
    setData(patch = {}) {
      if (!patch || typeof patch !== 'object') return
      const fields = [
        ['accelXG', -16, 16],
        ['accelYG', -16, 16],
        ['accelZG', -16, 16],
        ['gyroXDps', -2000, 2000],
        ['gyroYDps', -2000, 2000],
        ['gyroZDps', -2000, 2000],
        ['magXUt', -1300, 1300],
        ['magYUt', -1300, 1300],
        ['magZUt', -2500, 2500],
        ['temperatureC', -40, 85],
      ]
      for (const [key, min, max] of fields) {
        if (Object.hasOwn(patch, key) && Number.isFinite(Number(patch[key]))) {
          model.data[key] = clamp(Number(patch[key]), min, max)
        }
      }
      bmm150.refreshDataRegisters()
      model.refreshSensorRegisters()
    },
    gpioOutputs() {
      const drdy = Boolean(regs[BMI2_REG.INT_STATUS_1] & (BMI2_DRDY_ACC | BMI2_DRDY_GYR | BMI2_DRDY_AUX))
      const outputs = []
      if (model.pins.int1 !== null) outputs.push({ pin: model.pins.int1, high: drdy })
      if (model.pins.int2 !== null) outputs.push({ pin: model.pins.int2, high: false })
      return outputs
    },
    resetBmi270Registers() {
      regs.fill(0)
      configRam.fill(0)
      for (const page of featurePages) page.fill(0)
      // Default BMI270 reset register values per datasheet
      regs[BMI2_REG.CHIP_ID] = BMI270_CHIP_ID
      regs[BMI2_REG.STATUS] = BMI2_STATUS_CMD_RDY
      regs[BMI2_REG.EVENT] = 0x01
      regs[BMI2_REG.ACC_CONF] = 0xA8
      regs[BMI2_REG.ACC_RANGE] = 0x02 // +-8g power-on default; driver sets 0x01 (+-4g)
      regs[BMI2_REG.GYR_CONF] = 0xA9
      regs[BMI2_REG.GYR_RANGE] = 0x00 // +-2000 dps
      regs[BMI2_REG.AUX_CONF] = 0x46
      regs[BMI2_REG.FIFO_CONFIG_0] = 0x02
      regs[BMI2_REG.FIFO_CONFIG_1] = 0x10
      regs[BMI2_REG.AUX_DEV_ID] = (IMU_BMM150_AUX_I2C_ADDRESS << 1) & 0xFE
      regs[BMI2_REG.AUX_IF_CONF] = 0x83
      regs[BMI2_REG.AUX_RD_ADDR] = BMM150_REG.DATA_X_LSB
      regs[BMI2_REG.PWR_CONF] = 0x03
      regs[BMI2_REG.PWR_CTRL] = 0x00
      // Default axes remap on feature page 0 (identity X/Y/Z, positive signs)
      featurePages[0][0] = 0x01
      featurePages[0][1] = 0x00
      model.configLoaded = false
      model.lastAccSampleNs = -1_000_000_000
      model.lastGyrSampleNs = -1_000_000_000
      model.lastAuxSampleNs = -1_000_000_000
    },
    powerCycle() {
      model.registerPointer = 0
      model.resetBmi270Registers()
      bmm150.resetToSuspend()
    },
    auxTargetMatchesBmm150() {
      const targetAddr = (regs[BMI2_REG.AUX_DEV_ID] >> 1) & 0x7F
      return targetAddr === model.auxAddress
    },
    performAuxRead(auxRegAddr, burstCode) {
      const burstLen = AUX_BURST_LENGTHS[burstCode & 0x03] || 8
      regs.fill(0, BMI2_REG.AUX_X_LSB, BMI2_REG.AUX_X_LSB + 8)
      if (!model.auxTargetMatchesBmm150()) return
      const auxBytes = bmm150.read(auxRegAddr, burstLen)
      regs.set(auxBytes.subarray(0, Math.min(8, auxBytes.length)), BMI2_REG.AUX_X_LSB)
    },
    refreshSensorRegisters() {
      const pwr = regs[BMI2_REG.PWR_CTRL]
      const accEnabled = Boolean(pwr & BMI2_ACC_EN_MASK)
      const gyrEnabled = Boolean(pwr & BMI2_GYR_EN_MASK)
      const auxEnabled = Boolean(pwr & BMI2_AUX_EN_MASK)

      let status = BMI2_STATUS_CMD_RDY
      if (accEnabled) {
        const scale = ACC_LSB_PER_G[regs[BMI2_REG.ACC_RANGE] & 0x03] || 8192
        writeInt16LE(regs, BMI2_REG.ACC_X_LSB, (Number(model.data.accelXG) || 0) * scale)
        writeInt16LE(regs, BMI2_REG.ACC_X_LSB + 2, (Number(model.data.accelYG) || 0) * scale)
        writeInt16LE(regs, BMI2_REG.ACC_X_LSB + 4, (Number(model.data.accelZG) || 0) * scale)
        status |= BMI2_DRDY_ACC
        if (model.nowNs - model.lastAccSampleNs >= odrPeriodNs(regs[BMI2_REG.ACC_CONF])) {
          regs[BMI2_REG.INT_STATUS_1] |= BMI2_DRDY_ACC
        }
      } else {
        regs.fill(0, BMI2_REG.ACC_X_LSB, BMI2_REG.ACC_X_LSB + 6)
      }

      if (gyrEnabled) {
        const rangeCode = Math.min(regs[BMI2_REG.GYR_RANGE] & 0x07, GYR_LSB_PER_DPS.length - 1)
        const scale = GYR_LSB_PER_DPS[rangeCode] || 16.384
        writeInt16LE(regs, BMI2_REG.GYR_X_LSB, (Number(model.data.gyroXDps) || 0) * scale)
        writeInt16LE(regs, BMI2_REG.GYR_X_LSB + 2, (Number(model.data.gyroYDps) || 0) * scale)
        writeInt16LE(regs, BMI2_REG.GYR_X_LSB + 4, (Number(model.data.gyroZDps) || 0) * scale)
        status |= BMI2_DRDY_GYR
        if (model.nowNs - model.lastGyrSampleNs >= odrPeriodNs(regs[BMI2_REG.GYR_CONF])) {
          regs[BMI2_REG.INT_STATUS_1] |= BMI2_DRDY_GYR
        }
      } else {
        regs.fill(0, BMI2_REG.GYR_X_LSB, BMI2_REG.GYR_X_LSB + 6)
      }

      if (auxEnabled) {
        status |= BMI2_DRDY_AUX
        const manualMode = Boolean(regs[BMI2_REG.AUX_IF_CONF] & 0x80)
        if (!manualMode) {
          const dataBurstCode = regs[BMI2_REG.AUX_IF_CONF] & 0x03
          model.performAuxRead(regs[BMI2_REG.AUX_RD_ADDR], dataBurstCode)
        }
        if (model.nowNs - model.lastAuxSampleNs >= odrPeriodNs(regs[BMI2_REG.AUX_CONF])) {
          regs[BMI2_REG.INT_STATUS_1] |= BMI2_DRDY_AUX
        }
      }

      regs[BMI2_REG.STATUS] = status

      // 24-bit sensor time at 39.0625 us/LSB (25.6 kHz)
      const ticks = Math.floor(Math.max(0, model.nowNs) / 39062.5) >>> 0
      regs[BMI2_REG.SENSORTIME_0] = ticks & 0xFF
      regs[BMI2_REG.SENSORTIME_0 + 1] = (ticks >>> 8) & 0xFF
      regs[BMI2_REG.SENSORTIME_0 + 2] = (ticks >>> 16) & 0xFF

      // Internal temperature: 0x0000 = 23 C, 512 LSB/C
      if (gyrEnabled || (pwr & 0x08)) {
        writeInt16LE(regs, BMI2_REG.TEMPERATURE_0, ((Number(model.data.temperatureC) || 23) - 23) * 512)
      } else {
        regs[BMI2_REG.TEMPERATURE_0] = 0x00
        regs[BMI2_REG.TEMPERATURE_0 + 1] = 0x80
      }
    },
    writeBurst(startAddr, payload) {
      if (startAddr === BMI2_REG.INIT_DATA) {
        // Burst configuration SRAM upload window; does not advance register address.
        const wordOffset = ((regs[BMI2_REG.INIT_ADDR_1] << 4) | (regs[BMI2_REG.INIT_ADDR_0] & 0x0F)) >>> 0
        const byteOffset = wordOffset * 2
        if (byteOffset < configRam.length) {
          configRam.set(payload.subarray(0, Math.min(payload.length, configRam.length - byteOffset)), byteOffset)
        }
        const nextWords = wordOffset + Math.floor(payload.length / 2)
        regs[BMI2_REG.INIT_ADDR_0] = nextWords & 0x0F
        regs[BMI2_REG.INIT_ADDR_1] = (nextWords >>> 4) & 0xFF
        return
      }

      for (let index = 0; index < payload.length; index += 1) {
        const addr = (startAddr + index) & 0xFF
        const byte = payload[index] & 0xFF

        if (addr === BMI2_REG.CMD) {
          if (byte === BMI2_CMD_SOFT_RESET) model.resetBmi270Registers()
          else if (byte === BMI2_CMD_FIFO_FLUSH) {
            regs[BMI2_REG.FIFO_LENGTH_0] = 0
            regs[BMI2_REG.FIFO_LENGTH_0 + 1] = 0
          }
          continue
        }

        if (
          addr === BMI2_REG.CHIP_ID
          || addr === BMI2_REG.STATUS
          || addr === BMI2_REG.INTERNAL_STATUS
          || (addr >= BMI2_REG.AUX_X_LSB && addr <= BMI2_REG.INT_STATUS_1)
        ) {
          continue
        }

        if (addr >= BMI2_REG.FEATURES && addr < BMI2_REG.FEATURES + 16) {
          const page = regs[BMI2_REG.FEAT_PAGE] & 0x07
          featurePages[page][addr - BMI2_REG.FEATURES] = byte
          continue
        }

        const prevPwr = regs[BMI2_REG.PWR_CTRL]
        regs[addr] = byte

        if (addr === BMI2_REG.INIT_CTRL && (byte & 0x01)) {
          model.configLoaded = true
          regs[BMI2_REG.INTERNAL_STATUS] = 0x01
        } else if (addr === BMI2_REG.PWR_CTRL) {
          if (!(prevPwr & BMI2_ACC_EN_MASK) && (byte & BMI2_ACC_EN_MASK)) {
            regs[BMI2_REG.INT_STATUS_1] |= BMI2_DRDY_ACC
          }
          if (!(prevPwr & BMI2_GYR_EN_MASK) && (byte & BMI2_GYR_EN_MASK)) {
            regs[BMI2_REG.INT_STATUS_1] |= BMI2_DRDY_GYR
          }
          if (!(prevPwr & BMI2_AUX_EN_MASK) && (byte & BMI2_AUX_EN_MASK)) {
            regs[BMI2_REG.INT_STATUS_1] |= BMI2_DRDY_AUX
          }
        } else if (addr === BMI2_REG.AUX_RD_ADDR) {
          const manBurstCode = (regs[BMI2_REG.AUX_IF_CONF] >> 2) & 0x03
          model.performAuxRead(byte, manBurstCode)
        } else if (addr === BMI2_REG.AUX_WR_ADDR) {
          if (model.auxTargetMatchesBmm150()) {
            bmm150.write(byte, regs[BMI2_REG.AUX_WR_DATA])
          }
        }
      }
    },
    readBurst(startAddr, length) {
      model.refreshSensorRegisters()
      const output = new Uint8Array(length)
      let clearedIntStatus1 = false

      for (let index = 0; index < length; index += 1) {
        const addr = (startAddr + index) & 0xFF
        if (addr >= BMI2_REG.FEATURES && addr < BMI2_REG.FEATURES + 16) {
          const page = regs[BMI2_REG.FEAT_PAGE] & 0x07
          output[index] = featurePages[page][addr - BMI2_REG.FEATURES]
        } else {
          output[index] = regs[addr]
        }
        if (addr === BMI2_REG.INT_STATUS_1) clearedIntStatus1 = true
      }

      if (clearedIntStatus1) {
        if (regs[BMI2_REG.INT_STATUS_1] & BMI2_DRDY_ACC) model.lastAccSampleNs = model.nowNs
        if (regs[BMI2_REG.INT_STATUS_1] & BMI2_DRDY_GYR) model.lastGyrSampleNs = model.nowNs
        if (regs[BMI2_REG.INT_STATUS_1] & BMI2_DRDY_AUX) model.lastAuxSampleNs = model.nowNs
        regs[BMI2_REG.INT_STATUS_1] = 0
      }

      return output
    },
    i2c(request) {
      if (request.address !== model.address) return { ack: false, data: new Uint8Array() }
      model.setNow(request.simTimeNs)

      const write = asUint8Array(request.write)
      if (!request.continues && write.length > 0) {
        model.registerPointer = write[0] & 0xFF
        if (write.length > 1) {
          model.writeBurst(model.registerPointer, write.subarray(1))
        }
      }

      if (!request.readLength) return { ack: true, data: new Uint8Array() }

      const reply = model.readBurst(model.registerPointer, request.readLength)
      if (request.continues && model.registerPointer !== BMI2_REG.FIFO_DATA) {
        model.registerPointer = (model.registerPointer + request.readLength) & 0xFF
      }
      return { ack: true, data: reply }
    },
    state() {
      return {
        address: `0x${model.address.toString(16)}`,
        auxAddress: `0x${model.auxAddress.toString(16)}`,
        configLoaded: String(model.configLoaded),
        bmm150Powered: String(bmm150.isPowered()),
        accelXG: String(model.data.accelXG),
        accelYG: String(model.data.accelYG),
        accelZG: String(model.data.accelZG),
        gyroXDps: String(model.data.gyroXDps),
        gyroYDps: String(model.data.gyroYDps),
        gyroZDps: String(model.data.gyroZDps),
        magXUt: String(model.data.magXUt),
        magYUt: String(model.data.magYUt),
        magZUt: String(model.data.magZUt),
      }
    },
  }

  model.powerCycle()
  return model
}

export function createImuRegistration({ peerName = 'imu', pins = {} } = {}) {
  const sda = gpioNumber(pins.SDA)
  const scl = gpioNumber(pins.SCL)
  return encodeCosimRegister(peerName, [encodeI2cClaim(IMU_BMI270_I2C_ADDRESS, scl, sda)])
}

export function validateImuPins({ pins = {} } = {}) {
  const vcc = pins.VCC
  const gnd = pins.GND
  const sda = gpioNumber(pins.SDA)
  const scl = gpioNumber(pins.SCL)
  const validSupply = Boolean(vcc && gnd && vcc !== gnd && gpioNumber(vcc) === null && gpioNumber(gnd) === null)
  return Boolean(validSupply && sda !== null && scl !== null && sda !== scl)
}
