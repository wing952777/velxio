import { encodeCosimRegister, encodeI2cClaim } from './svm41VirtualPart.js'
import { sensirionCrc8 } from './sht30VirtualPart.js'

export const SHT40_I2C_ADDRESS_LOW = 0x44
export const SHT40_I2C_ADDRESS_HIGH = 0x45
export const SHT40_I2C_ADDRESSES = Object.freeze([SHT40_I2C_ADDRESS_LOW, SHT40_I2C_ADDRESS_HIGH])

const DEFAULT_DATA = Object.freeze({
  temperatureC: 24.8,
  humidityRh: 49.0,
})

const DEFAULT_SERIAL_NUMBER = 0x53485440 // "SHT@"

const MEASURE_COMMANDS = new Set([
  0xFD, // High precision
  0xF6, // Medium precision
  0xE0, // Lowest precision
  0x39, // 200 mW heater, 1 s
  0x32, // 200 mW heater, 0.1 s
  0x2F, // 110 mW heater, 1 s
  0x24, // 110 mW heater, 0.1 s
  0x1E, // 20 mW heater, 1 s
  0x15, // 20 mW heater, 0.1 s
])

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

export function normalizeSht40Address(address = SHT40_I2C_ADDRESS_LOW) {
  if (address === 0x45 || address === '0x45' || address === 69) return SHT40_I2C_ADDRESS_HIGH
  if (address === 0x44 || address === '0x44' || address === 68) return SHT40_I2C_ADDRESS_LOW
  return null
}

function encodeWordsWithCrc(words) {
  const output = new Uint8Array(words.length * 3)
  words.forEach((word, index) => {
    const unsigned = word & 0xFFFF
    const msb = (unsigned >>> 8) & 0xFF
    const lsb = unsigned & 0xFF
    const offset = index * 3
    output[offset] = msb
    output[offset + 1] = lsb
    output[offset + 2] = sensirionCrc8([msb, lsb])
  })
  return output
}

// SHT4x datasheet §4.6 conversion formulas:
// T = -45 + 175 * S_T / 65535
// RH = -6 + 125 * S_RH / 65535
function encodeSht40Measurement(temperatureC, humidityRh) {
  const temp = clamp(Number(temperatureC) || 0, -45, 130)
  const rh = clamp(Number(humidityRh) || 0, 0, 100)
  const rawTemp = clamp(Math.round(((temp + 45) / 175) * 65535), 0, 65535)
  const rawRh = clamp(Math.round(((rh + 6) / 125) * 65535), 0, 65535)
  return encodeWordsWithCrc([rawTemp, rawRh])
}

function encodeSerialNumber(serialNumber) {
  const value = (Number(serialNumber) >>> 0) || DEFAULT_SERIAL_NUMBER
  return encodeWordsWithCrc([(value >>> 16) & 0xFFFF, value & 0xFFFF])
}

export function createSht40VirtualPart(options = {}) {
  const address = normalizeSht40Address(options.address) ?? SHT40_I2C_ADDRESS_LOW
  const data = { ...DEFAULT_DATA, ...(options.data || {}) }
  const serialNumber = options.serialNumber ?? DEFAULT_SERIAL_NUMBER

  const model = {
    address,
    pins: {
      sda: gpioNumber(options.pins?.SDA),
      scl: gpioNumber(options.pins?.SCL),
    },
    data,
    serialNumber,
    nowNs: 0,
    lastCommand: null,
    pendingRead: null,
    measurementCount: 0,
    setNow(nowNs) {
      model.nowNs = Number(nowNs) || 0
    },
    setData(patch = {}) {
      if (!patch || typeof patch !== 'object') return
      const nextTemp = patch.temperatureC ?? patch.temperature
      const nextRh = patch.humidityRh ?? patch.humidity
      if (Number.isFinite(Number(nextTemp))) {
        model.data.temperatureC = clamp(Number(nextTemp), -45, 130)
      }
      if (Number.isFinite(Number(nextRh))) {
        model.data.humidityRh = clamp(Number(nextRh), 0, 100)
      }
    },
    powerCycle() {
      model.lastCommand = null
      model.pendingRead = encodeSht40Measurement(model.data.temperatureC, model.data.humidityRh)
      model.measurementCount = 0
    },
    i2c(request) {
      if (request.address !== model.address) return { ack: false, data: new Uint8Array() }
      model.setNow(request.simTimeNs)
      const write = asUint8Array(request.write)

      if (request.continues) {
        const buffer = model.pendingRead || new Uint8Array()
        const reply = buffer.slice(0, request.readLength)
        model.pendingRead = buffer.slice(request.readLength)
        return { ack: true, data: reply }
      }

      if (write.length >= 1) {
        const cmd = write[0] & 0xFF
        model.lastCommand = cmd
        if (MEASURE_COMMANDS.has(cmd)) {
          model.measurementCount += 1
          model.pendingRead = encodeSht40Measurement(model.data.temperatureC, model.data.humidityRh)
        } else if (cmd === 0x89) {
          model.pendingRead = encodeSerialNumber(model.serialNumber)
        } else if (cmd === 0x94) {
          model.powerCycle()
        } else if (!request.readLength) {
          return { ack: false, data: new Uint8Array() }
        }
      }

      if (!request.readLength) return { ack: true, data: new Uint8Array() }

      const source = model.pendingRead || encodeSht40Measurement(model.data.temperatureC, model.data.humidityRh)
      const reply = new Uint8Array(request.readLength)
      reply.set(source.slice(0, request.readLength))
      model.pendingRead = source.slice(request.readLength)
      return { ack: true, data: reply }
    },
    state() {
      return {
        address: `0x${model.address.toString(16)}`,
        temperatureC: String(model.data.temperatureC),
        humidityRh: String(model.data.humidityRh),
        measurementCount: String(model.measurementCount),
      }
    },
  }

  model.powerCycle()
  return model
}

export function createSht40Registration({ peerName = 'fpc-sht40', address = SHT40_I2C_ADDRESS_LOW, pins = {} } = {}) {
  const normalizedAddress = normalizeSht40Address(address) ?? SHT40_I2C_ADDRESS_LOW
  const sda = gpioNumber(pins.SDA)
  const scl = gpioNumber(pins.SCL)
  return encodeCosimRegister(peerName, [encodeI2cClaim(normalizedAddress, scl, sda)])
}

export function validateSht40Pins({ address = SHT40_I2C_ADDRESS_LOW, pins = {} } = {}) {
  const vcc = pins.VCC
  const gnd = pins.GND
  const sda = gpioNumber(pins.SDA)
  const scl = gpioNumber(pins.SCL)
  const normalizedAddress = normalizeSht40Address(address)
  const validSupply = Boolean(vcc && gnd && vcc !== gnd && gpioNumber(vcc) === null && gpioNumber(gnd) === null)
  return Boolean(validSupply && sda !== null && scl !== null && sda !== scl && normalizedAddress !== null)
}
