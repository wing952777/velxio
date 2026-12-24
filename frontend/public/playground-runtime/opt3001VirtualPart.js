import { encodeCosimRegister, encodeI2cClaim } from './svm41VirtualPart.js'

export const OPT3001_I2C_ADDRESS_DEFAULT = 0x44
export const OPT3001_I2C_ADDRESSES = Object.freeze([0x44, 0x45, 0x46, 0x47])
export const OPT3001_MANUFACTURER_ID = 0x5449 // "TI"
export const OPT3001_DEVICE_ID = 0x3001
export const OPT3001_MAX_LUX = 83865.6

const REG = Object.freeze({
  RESULT: 0x00,
  CONFIG: 0x01,
  LOW_LIMIT: 0x02,
  HIGH_LIMIT: 0x03,
  MANUFACTURER_ID: 0x7E,
  DEVICE_ID: 0x7F,
})

const CFG_DEFAULT = 0xC810
const LIMIT_LOW_DEFAULT = 0xC000
const LIMIT_HIGH_DEFAULT = 0xBFFF

const CFG_OVF_BIT = 1 << 8
const CFG_CRF_BIT = 1 << 7
const CFG_FH_BIT = 1 << 6
const CFG_FL_BIT = 1 << 5
const CFG_LATCH_BIT = 1 << 4
const CFG_POL_BIT = 1 << 3
const CFG_ME_BIT = 1 << 2
const CFG_MODE_SHIFT = 9
const CFG_MODE_MASK = 0x03 << CFG_MODE_SHIFT
const CFG_RN_SHIFT = 12

const DEFAULT_DATA = Object.freeze({
  lux: 320.0,
})

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const asUint8Array = value => value instanceof Uint8Array ? value : Uint8Array.from(value || [])

function gpioNumber(value) {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  const str = String(value || '').trim().toUpperCase()
  if (str === 'RXD') return 20
  if (str === 'TXD') return 21
  const match = str.match(/^(?:GPIO|IO)?(\d+)$/)
  return match ? Number(match[1]) : null
}

export function normalizeOpt3001Address(address = OPT3001_I2C_ADDRESS_DEFAULT) {
  const numeric = typeof address === 'string' && address.startsWith('0x')
    ? Number.parseInt(address, 16)
    : Number(address)
  return OPT3001_I2C_ADDRESSES.includes(numeric) ? numeric : null
}

export function encodeOpt3001Lux(luxValue, rangeNumber = 0x0C, maskExponent = false) {
  const lux = Math.max(0, Number(luxValue) || 0)
  let exponent = 0
  let mantissa = 0
  let overflow = false

  if (rangeNumber >= 0x0C) {
    // Auto full-scale selection (datasheet §7.6.1.1)
    exponent = 11
    for (let candidate = 0; candidate <= 11; candidate += 1) {
      const lsbSize = 0.01 * (1 << candidate)
      const ticks = Math.round(lux / lsbSize)
      if (ticks <= 0x0FFF) {
        exponent = candidate
        mantissa = ticks
        break
      }
      if (candidate === 11) {
        exponent = 11
        mantissa = 0x0FFF
        overflow = ticks > 0x0FFF
      }
    }
  } else {
    exponent = clamp(rangeNumber, 0, 11)
    const lsbSize = 0.01 * (1 << exponent)
    const ticks = Math.round(lux / lsbSize)
    if (ticks > 0x0FFF) {
      mantissa = 0x0FFF
      overflow = true
    } else {
      mantissa = ticks
    }
  }

  const encodedExp = maskExponent ? 0 : (exponent & 0x0F)
  return {
    word: ((encodedExp << 12) | (mantissa & 0x0FFF)) & 0xFFFF,
    overflow,
  }
}

export function decodeOpt3001Word(word) {
  const exponent = Math.min(11, (word >>> 12) & 0x0F)
  const mantissa = word & 0x0FFF
  return 0.01 * (1 << exponent) * mantissa
}

export function createOpt3001VirtualPart(options = {}) {
  const address = normalizeOpt3001Address(options.address) ?? OPT3001_I2C_ADDRESS_DEFAULT
  const data = { ...DEFAULT_DATA, ...(options.data || {}) }

  const model = {
    address,
    pins: {
      sda: gpioNumber(options.pins?.SDA),
      scl: gpioNumber(options.pins?.SCL),
      int: gpioNumber(options.pins?.INT),
    },
    data,
    nowNs: 0,
    registerPointer: REG.RESULT,
    resultReg: 0x0000,
    configReg: CFG_DEFAULT,
    lowLimitReg: LIMIT_LOW_DEFAULT,
    highLimitReg: LIMIT_HIGH_DEFAULT,
    pendingRead: null,
    intAsserted: false,
    conversionCount: 0,
    setNow(nowNs) {
      model.nowNs = Number(nowNs) || 0
    },
    setData(patch = {}) {
      if (!patch || typeof patch !== 'object') return
      if (Number.isFinite(Number(patch.lux))) {
        model.data.lux = clamp(Number(patch.lux), 0, 100000)
        const mode = (model.configReg & CFG_MODE_MASK) >>> CFG_MODE_SHIFT
        if (mode !== 0) model.performConversion(mode)
      }
    },
    powerCycle() {
      model.registerPointer = REG.RESULT
      model.resultReg = 0x0000
      model.configReg = CFG_DEFAULT
      model.lowLimitReg = LIMIT_LOW_DEFAULT
      model.highLimitReg = LIMIT_HIGH_DEFAULT
      model.pendingRead = null
      model.intAsserted = false
      model.conversionCount = 0
    },
    performConversion(mode) {
      const rangeNumber = (model.configReg >>> CFG_RN_SHIFT) & 0x0F
      const maskExponent = Boolean(model.configReg & CFG_ME_BIT)
      const { word, overflow } = encodeOpt3001Lux(model.data.lux, rangeNumber, maskExponent)
      model.resultReg = word
      model.conversionCount += 1

      if (overflow) model.configReg |= CFG_OVF_BIT
      else model.configReg &= ~CFG_OVF_BIT

      model.configReg |= CFG_CRF_BIT

      // Single-shot mode (0b01) returns to shutdown (0b00) after conversion completes.
      if (mode === 0x01) {
        model.configReg &= ~CFG_MODE_MASK
      }

      const endOfConversionMode = ((model.lowLimitReg >>> 14) & 0x03) === 0x03
      const lowThreshold = decodeOpt3001Word(model.lowLimitReg)
      const highThreshold = decodeOpt3001Word(model.highLimitReg)
      const isHigh = model.data.lux > highThreshold
      const isLow = !endOfConversionMode && model.data.lux < lowThreshold
      const latched = Boolean(model.configReg & CFG_LATCH_BIT)

      if (latched) {
        if (isHigh) model.configReg |= CFG_FH_BIT
        if (isLow) model.configReg |= CFG_FL_BIT
        if (endOfConversionMode || isHigh || isLow) model.intAsserted = true
      } else {
        if (isHigh) model.configReg |= CFG_FH_BIT
        else model.configReg &= ~CFG_FH_BIT
        if (isLow) model.configReg |= CFG_FL_BIT
        else model.configReg &= ~CFG_FL_BIT
        model.intAsserted = Boolean(isHigh || isLow)
      }
    },
    gpioOutputs() {
      if (model.pins.int === null) return []
      const activeHigh = Boolean(model.configReg & CFG_POL_BIT)
      const level = model.intAsserted ? activeHigh : !activeHigh
      return [{ pin: model.pins.int, high: level }]
    },
    writeRegister(regAddr, word) {
      const val = word & 0xFFFF
      if (regAddr === REG.CONFIG) {
        // Read-only status bits [8:5] (OVF, CRF, FH, FL) are not directly overwritten.
        const writableMask = ~(CFG_OVF_BIT | CFG_CRF_BIT | CFG_FH_BIT | CFG_FL_BIT) & 0xFFFF
        const preserved = model.configReg & ~writableMask
        model.configReg = (val & writableMask) | preserved
        const mode = (model.configReg & CFG_MODE_MASK) >>> CFG_MODE_SHIFT
        if (mode !== 0) model.performConversion(mode)
      } else if (regAddr === REG.LOW_LIMIT) {
        model.lowLimitReg = val
      } else if (regAddr === REG.HIGH_LIMIT) {
        model.highLimitReg = val
      }
    },
    readRegister(regAddr) {
      const mode = (model.configReg & CFG_MODE_MASK) >>> CFG_MODE_SHIFT
      if (mode >= 0x02) {
        model.performConversion(mode)
      }
      switch (regAddr) {
        case REG.RESULT:
          if (Boolean(model.configReg & CFG_LATCH_BIT) && ((model.lowLimitReg >>> 14) & 0x03) === 0x03) {
            model.intAsserted = false
          }
          return model.resultReg
        case REG.CONFIG: {
          const current = model.configReg
          // Reading Configuration clears CRF, and in latched mode clears FH/FL & INT.
          model.configReg &= ~CFG_CRF_BIT
          if (current & CFG_LATCH_BIT) {
            model.configReg &= ~(CFG_FH_BIT | CFG_FL_BIT)
            model.intAsserted = false
          }
          return current
        }
        case REG.LOW_LIMIT:
          return model.lowLimitReg
        case REG.HIGH_LIMIT:
          return model.highLimitReg
        case REG.MANUFACTURER_ID:
          return OPT3001_MANUFACTURER_ID
        case REG.DEVICE_ID:
          return OPT3001_DEVICE_ID
        default:
          return 0x0000
      }
    },
    i2c(request) {
      if (request.address !== model.address) return { ack: false, data: new Uint8Array() }
      model.setNow(request.simTimeNs)
      const write = asUint8Array(request.write)

      if (!request.continues && write.length > 0) {
        model.pendingRead = null
        if (write[0] === 0x06 && request.address === 0x00) {
          model.powerCycle()
          return { ack: true, data: new Uint8Array() }
        }
        model.registerPointer = write[0] & 0xFF
        if (write.length >= 3) {
          const word = ((write[1] & 0xFF) << 8) | (write[2] & 0xFF)
          model.writeRegister(model.registerPointer, word)
        }
      } else if (request.continues && write.length >= 2) {
        const word = ((write[0] & 0xFF) << 8) | (write[1] & 0xFF)
        model.writeRegister(model.registerPointer, word)
      }

      if (!request.readLength) return { ack: true, data: new Uint8Array() }

      if (!request.continues || !model.pendingRead || model.pendingRead.length === 0) {
        const word = model.readRegister(model.registerPointer)
        model.pendingRead = Uint8Array.from([(word >>> 8) & 0xFF, word & 0xFF])
      }
      const reply = new Uint8Array(request.readLength)
      reply.set(model.pendingRead.slice(0, request.readLength))
      model.pendingRead = model.pendingRead.slice(request.readLength)
      return { ack: true, data: reply }
    },
    state() {
      return {
        address: `0x${model.address.toString(16)}`,
        lux: String(model.data.lux),
        configReg: `0x${model.configReg.toString(16).padStart(4, '0')}`,
        intAsserted: String(model.intAsserted),
        conversionCount: String(model.conversionCount),
      }
    },
  }

  model.powerCycle()
  return model
}

export function createOpt3001Registration({ peerName = 'fpc-opt3001', address = OPT3001_I2C_ADDRESS_DEFAULT, pins = {} } = {}) {
  const normalizedAddress = normalizeOpt3001Address(address) ?? OPT3001_I2C_ADDRESS_DEFAULT
  const sda = gpioNumber(pins.SDA)
  const scl = gpioNumber(pins.SCL)
  return encodeCosimRegister(peerName, [encodeI2cClaim(normalizedAddress, scl, sda)])
}

export function validateOpt3001Pins({ address = OPT3001_I2C_ADDRESS_DEFAULT, pins = {} } = {}) {
  const vcc = pins.VCC
  const gnd = pins.GND
  const sda = gpioNumber(pins.SDA)
  const scl = gpioNumber(pins.SCL)
  const normalizedAddress = normalizeOpt3001Address(address)
  const validSupply = Boolean(vcc && gnd && vcc !== gnd && gpioNumber(vcc) === null && gpioNumber(gnd) === null)
  return Boolean(validSupply && sda !== null && scl !== null && sda !== scl && normalizedAddress !== null)
}
