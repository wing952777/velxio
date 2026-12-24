import { encodeCosimRegister, encodeI2cClaim } from './svm41VirtualPart.js'

export const SHT30_I2C_ADDRESS_LOW = 0x44
export const SHT30_I2C_ADDRESS_HIGH = 0x45
export const SHT30_I2C_ADDRESSES = Object.freeze([SHT30_I2C_ADDRESS_LOW, SHT30_I2C_ADDRESS_HIGH])

const DEFAULT_DATA = Object.freeze({
  temperatureC: 25.2,
  humidityRh: 52.5,
})

const DEFAULT_SERIAL_NUMBER = 0x53485430 // "SHT0"

const STATUS_RESET_DETECTED = 0x0010
const STATUS_PERIODIC_DATA_READY = 0x0200
const STATUS_HEATER_ON = 0x2000

const SINGLE_SHOT_COMMANDS = new Set([
  0x2C06, 0x2C0D, 0x2C10, // Clock stretching enabled: high / medium / low
  0x2400, 0x240B, 0x2416, // Clock stretching disabled: high / medium / low
])

const PERIODIC_COMMANDS = new Set([
  0x2032, 0x2024, 0x202F, // 0.5 mps
  0x2130, 0x2126, 0x212D, // 1 mps
  0x2236, 0x2220, 0x222B, // 2 mps
  0x2334, 0x2322, 0x2329, // 4 mps
  0x2737, 0x2721, 0x272A, // 10 mps
  0x2B32,                 // ART (4 Hz accelerated response time)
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

export function normalizeSht30Address(address = SHT30_I2C_ADDRESS_LOW) {
  if (address === 0x45 || address === '0x45' || address === 69) return SHT30_I2C_ADDRESS_HIGH
  if (address === 0x44 || address === '0x44' || address === 68) return SHT30_I2C_ADDRESS_LOW
  return null
}

export function sensirionCrc8(twoBytes) {
  let crc = 0xFF
  for (let index = 0; index < twoBytes.length; index += 1) {
    crc ^= twoBytes[index] & 0xFF
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x80) ? ((crc << 1) ^ 0x31) & 0xFF : (crc << 1) & 0xFF
    }
  }
  return crc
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

function encodeMeasurement(temperatureC, humidityRh) {
  const temp = clamp(Number(temperatureC) || 0, -45, 130)
  const rh = clamp(Number(humidityRh) || 0, 0, 100)
  const rawTemp = clamp(Math.round(((temp + 45) / 175) * 65535), 0, 65535)
  const rawRh = clamp(Math.round((rh / 100) * 65535), 0, 65535)
  return encodeWordsWithCrc([rawTemp, rawRh])
}

function encodeSerialNumber(serialNumber) {
  const value = (Number(serialNumber) >>> 0) || DEFAULT_SERIAL_NUMBER
  return encodeWordsWithCrc([(value >>> 16) & 0xFFFF, value & 0xFFFF])
}

export function createSht30VirtualPart(options = {}) {
  const address = normalizeSht30Address(options.address) ?? SHT30_I2C_ADDRESS_LOW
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
    periodic: false,
    heaterOn: false,
    statusRegister: STATUS_RESET_DETECTED,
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
      model.periodic = false
      model.heaterOn = false
      model.statusRegister = STATUS_RESET_DETECTED
      model.pendingRead = encodeMeasurement(model.data.temperatureC, model.data.humidityRh)
      model.measurementCount = 0
    },
    executeCommand(command) {
      if (SINGLE_SHOT_COMMANDS.has(command)) {
        model.measurementCount += 1
        model.pendingRead = encodeMeasurement(model.data.temperatureC, model.data.humidityRh)
        return true
      }
      if (PERIODIC_COMMANDS.has(command)) {
        model.periodic = true
        model.measurementCount += 1
        model.pendingRead = encodeMeasurement(model.data.temperatureC, model.data.humidityRh)
        return true
      }
      switch (command) {
        case 0xE000: // Fetch data in periodic mode
          model.measurementCount += 1
          model.pendingRead = encodeMeasurement(model.data.temperatureC, model.data.humidityRh)
          return true
        case 0x3093: // Break / stop periodic measurement
          model.periodic = false
          return true
        case 0x30A2: // Soft reset
          model.periodic = false
          model.heaterOn = false
          model.statusRegister = STATUS_RESET_DETECTED
          model.pendingRead = encodeMeasurement(model.data.temperatureC, model.data.humidityRh)
          return true
        case 0xF32D: { // Read status register
          const status = (model.statusRegister & ~(STATUS_HEATER_ON | STATUS_PERIODIC_DATA_READY))
            | (model.heaterOn ? STATUS_HEATER_ON : 0)
            | (model.periodic ? STATUS_PERIODIC_DATA_READY : 0)
          model.pendingRead = encodeWordsWithCrc([status])
          return true
        }
        case 0x3041: // Clear status register
          model.statusRegister = 0
          return true
        case 0x306D: // Heater enable
          model.heaterOn = true
          model.statusRegister |= STATUS_HEATER_ON
          return true
        case 0x3066: // Heater disable
          model.heaterOn = false
          model.statusRegister &= ~STATUS_HEATER_ON
          return true
        case 0x3780:
        case 0x3682:
          model.pendingRead = encodeSerialNumber(model.serialNumber)
          return true
        default:
          return false
      }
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

      if (write.length === 1) {
        // Real SHT30 uses 16-bit commands; 1-byte commands (such as SHT4x 0x89
        // used by multi-sensor probes to distinguish SHT40 vs SHT30 at 0x44) NACK.
        return { ack: false, data: new Uint8Array() }
      }
      if (write.length >= 2) {
        const command = ((write[0] & 0xFF) << 8) | (write[1] & 0xFF)
        if (!model.executeCommand(command) && !request.readLength) {
          return { ack: false, data: new Uint8Array() }
        }
      }

      if (!request.readLength) return { ack: true, data: new Uint8Array() }

      const source = model.pendingRead || encodeMeasurement(model.data.temperatureC, model.data.humidityRh)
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
        periodic: String(model.periodic),
        heaterOn: String(model.heaterOn),
        measurementCount: String(model.measurementCount),
      }
    },
  }

  model.powerCycle()
  return model
}

export function createSht30Registration({ peerName = 'fpc-sht30', address = SHT30_I2C_ADDRESS_LOW, pins = {} } = {}) {
  const normalizedAddress = normalizeSht30Address(address) ?? SHT30_I2C_ADDRESS_LOW
  const sda = gpioNumber(pins.SDA)
  const scl = gpioNumber(pins.SCL)
  return encodeCosimRegister(peerName, [encodeI2cClaim(normalizedAddress, scl, sda)])
}

export function validateSht30Pins({ address = SHT30_I2C_ADDRESS_LOW, pins = {} } = {}) {
  const vcc = pins.VCC
  const gnd = pins.GND
  const sda = gpioNumber(pins.SDA)
  const scl = gpioNumber(pins.SCL)
  const normalizedAddress = normalizeSht30Address(address)
  const validSupply = Boolean(vcc && gnd && vcc !== gnd && gpioNumber(vcc) === null && gpioNumber(gnd) === null)
  return Boolean(validSupply && sda !== null && scl !== null && sda !== scl && normalizedAddress !== null)
}
