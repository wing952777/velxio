const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

export const SVM41_I2C_ADDRESS = 0x6A
export const SVM41_SHDLC_ADDRESS = 0x00
export const SVM41_PROTOCOLS = Object.freeze({ I2C: 'i2c', UART: 'uart' })

const DEFAULT_DATA = Object.freeze({
  temperatureC: 23.5,
  humidityRh: 45.0,
  vocIndex: 120.0,
  noxIndex: 10.0,
})

const DEFAULT_IDENTITY = Object.freeze({
  serialNumber: 'SVM41-PLAYGROUND-0001',
  productType: 'SVM41',
  productName: 'SVM41',
  firmwareMajor: 3,
  firmwareMinor: 2,
  firmwareDebug: false,
  hardwareMajor: 1,
  hardwareMinor: 0,
  protocolMajor: 1,
  protocolMinor: 0,
})

const I2C_COMMANDS = Object.freeze({
  START_MEASUREMENT: 0x0010,
  STOP_MEASUREMENT: 0x0104,
  READ_MEASURED_VALUES: 0x0405,
  READ_MEASURED_RAW_VALUES: 0x03D2,
  SET_TEMPERATURE_OFFSET: 0x6014,
  GET_TEMPERATURE_OFFSET: 0x6014,
  SET_VOC_PARAMETERS: 0x60D0,
  GET_VOC_PARAMETERS: 0x60D0,
  SET_NOX_PARAMETERS: 0x60E1,
  GET_NOX_PARAMETERS: 0x60E1,
  STORE_NV_DATA: 0x6002,
  SET_VOC_STATE: 0x6181,
  GET_VOC_STATE: 0x6181,
  GET_VERSION: 0xD100,
  GET_SERIAL_NUMBER: 0xD033,
  DEVICE_RESET: 0xD304,
})

const UART_COMMANDS = Object.freeze({
  GET_PRODUCT: 0xD0,
  GET_VERSION: 0xD1,
  DEVICE_RESET: 0xD3,
  GET_UPTIME: 0x93,
  START_MEASUREMENT: 0x00,
  STOP_MEASUREMENT: 0x01,
  READ_MEASURED_VALUES: 0x03,
  SET_TEMPERATURE_OFFSET: 0x60,
  SET_VOC_PARAMETERS: 0x60,
  SET_NOX_PARAMETERS: 0x60,
})

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const asUint8Array = value => value instanceof Uint8Array ? value : Uint8Array.from(value || [])

function concatBytes(...parts) {
  const arrays = parts.map(asUint8Array)
  const length = arrays.reduce((total, part) => total + part.length, 0)
  const output = new Uint8Array(length)
  let offset = 0
  for (const part of arrays) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

function encodeVarint(value) {
  let current = typeof value === 'bigint' ? value : BigInt(Math.max(0, Number(value) || 0))
  const bytes = []
  do {
    let byte = Number(current & 0x7Fn)
    current >>= 7n
    if (current) byte |= 0x80
    bytes.push(byte)
  } while (current)
  return Uint8Array.from(bytes)
}

function decodeVarint(bytes, offset) {
  let value = 0n
  let shift = 0n
  let index = offset
  while (index < bytes.length) {
    const byte = bytes[index++]
    value |= BigInt(byte & 0x7F) << shift
    if (!(byte & 0x80)) {
      return { value: value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value, offset: index }
    }
    shift += 7n
  }
  throw new Error('Truncated protobuf varint.')
}

function protobufField(number, payload) {
  return concatBytes(encodeVarint(number << 3), payload)
}

function protobufBytes(number, payload) {
  const bytes = asUint8Array(payload)
  return concatBytes(encodeVarint((number << 3) | 2), encodeVarint(bytes.length), bytes)
}

function decodeProto(bytes) {
  const fields = new Map()
  let offset = 0
  while (offset < bytes.length) {
    const tag = decodeVarint(bytes, offset)
    offset = tag.offset
    const number = Number(tag.value) >> 3
    const wireType = Number(tag.value) & 0x07
    let value
    if (wireType === 0) {
      const decoded = decodeVarint(bytes, offset)
      value = decoded.value
      offset = decoded.offset
    } else if (wireType === 1) {
      value = bytes.slice(offset, offset + 8)
      offset += 8
    } else if (wireType === 2) {
      const length = decodeVarint(bytes, offset)
      offset = length.offset
      const end = offset + Number(length.value)
      value = bytes.slice(offset, end)
      offset = end
    } else if (wireType === 5) {
      value = bytes.slice(offset, offset + 4)
      offset += 4
    } else {
      throw new Error(`Unsupported protobuf wire type ${wireType}.`)
    }
    fields.set(number, value)
  }
  return fields
}

function readUint32(bytes, offset = 0) {
  return ((bytes[offset] || 0) << 24) | ((bytes[offset + 1] || 0) << 16) | ((bytes[offset + 2] || 0) << 8) | (bytes[offset + 3] || 0)
}

function writeUint16(value) {
  const normalized = Number(value) & 0xFFFF
  return Uint8Array.from([normalized >> 8, normalized & 0xFF])
}

function writeInt16(value) {
  return writeUint16(value)
}

function readInt16(bytes, offset = 0) {
  const value = ((bytes[offset] || 0) << 8) | (bytes[offset + 1] || 0)
  return value & 0x8000 ? value - 0x10000 : value
}

function writeUint32(value) {
  const normalized = Number(value) >>> 0
  return Uint8Array.from([normalized >>> 24, normalized >>> 16, normalized >>> 8, normalized])
}

function crc8(data, initial = 0xFF) {
  let crc = initial
  for (const byte of asUint8Array(data)) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 0x80 ? ((crc << 1) ^ 0x31) & 0xFF : (crc << 1) & 0xFF
  }
  return crc
}

function encodeI2cWords(rawBytes) {
  const bytes = asUint8Array(rawBytes)
  const output = []
  for (let offset = 0; offset < bytes.length; offset += 2) {
    const word = bytes.slice(offset, offset + 2)
    output.push(word)
    output.push(Uint8Array.from([crc8(word)]))
  }
  return concatBytes(...output)
}

function decodeI2cWords(bytes) {
  const input = asUint8Array(bytes)
  if (input.length % 3 !== 0) return null
  const raw = []
  for (let offset = 0; offset < input.length; offset += 3) {
    const word = input.slice(offset, offset + 2)
    if (crc8(word) !== input[offset + 2]) return null
    raw.push(word)
  }
  return concatBytes(...raw)
}

function encodeShdlcByte(byte) {
  const value = Number(byte) & 0xFF
  return [0x11, 0x13, 0x7D, 0x7E].includes(value) ? Uint8Array.from([0x7D, value ^ 0x20]) : Uint8Array.from([value])
}

function encodeShdlcFrame({ address = SVM41_SHDLC_ADDRESS, command, state = 0, data = [] }) {
  const payload = asUint8Array(data)
  const header = Uint8Array.from([address & 0xFF, command & 0xFF, state & 0xFF, payload.length & 0xFF])
  const checksum = (~[...header, ...payload].reduce((sum, byte) => (sum + byte) & 0xFF, 0)) & 0xFF
  return concatBytes(
    Uint8Array.from([0x7E]),
    ...[...header, ...payload, checksum].map(encodeShdlcByte),
    Uint8Array.from([0x7E]),
  )
}

function encodeShdlcRequest({ address = SVM41_SHDLC_ADDRESS, command, data = [] }) {
  const payload = asUint8Array(data)
  const header = Uint8Array.from([address & 0xFF, command & 0xFF, payload.length & 0xFF])
  const checksum = (~[...header, ...payload].reduce((sum, byte) => (sum + byte) & 0xFF, 0)) & 0xFF
  return concatBytes(
    Uint8Array.from([0x7E]),
    ...[...header, ...payload, checksum].map(encodeShdlcByte),
    Uint8Array.from([0x7E]),
  )
}

function decodeShdlcFrames(buffer) {
  const bytes = asUint8Array(buffer)
  const frames = []
  let cursor = 0
  let remainder = bytes
  while (remainder.length) {
    const start = remainder.indexOf(0x7E)
    if (start < 0) return { frames, remainder: new Uint8Array() }
    if (start > 0) remainder = remainder.slice(start)
    let end = -1
    for (let index = 1; index < remainder.length; index += 1) {
      if (remainder[index] !== 0x7E) continue
      if (remainder[index - 1] === 0x7D) continue
      end = index
      break
    }
    if (end < 0) return { frames, remainder }
    const stuffed = remainder.slice(1, end)
    const unstuffed = []
    for (let index = 0; index < stuffed.length; index += 1) {
      if (stuffed[index] === 0x7D && index + 1 < stuffed.length) unstuffed.push(stuffed[++index] ^ 0x20)
      else unstuffed.push(stuffed[index])
    }
    if (unstuffed.length >= 4) {
      const [address, command, length] = unstuffed
      const data = Uint8Array.from(unstuffed.slice(3, 3 + length))
      const checksum = unstuffed[3 + length]
      const expected = (~unstuffed.slice(0, 3 + length).reduce((sum, byte) => (sum + byte) & 0xFF, 0)) & 0xFF
      if (unstuffed.length === length + 4 && checksum === expected) frames.push({ address, command, data })
    }
    remainder = remainder.slice(end)
    cursor += end
  }
  return { frames, remainder }
}

function encodeClaimI2c(address, sclPin, sdaPin) {
  return protobufBytes(2, concatBytes(
    protobufField(1, encodeVarint(address)),
    protobufField(2, encodeVarint(sclPin)),
    protobufField(3, encodeVarint(sdaPin)),
  ))
}

function encodeClaimUart(txPin, rxPin) {
  return protobufBytes(4, concatBytes(
    protobufField(1, encodeVarint(txPin)),
    protobufField(2, encodeVarint(rxPin)),
  ))
}

export function encodeCosimRegister(name, claims) {
  const register = concatBytes(
    protobufField(1, encodeVarint(1)),
    protobufBytes(2, textEncoder.encode(name)),
    ...claims.map(claim => protobufBytes(3, claim)),
  )
  return protobufBytes(4, register)
}

export function encodeI2cClaim(address, sclPin, sdaPin) {
  return encodeClaimI2c(address, sclPin, sdaPin)
}

export function encodeUartClaim(txPin, rxPin) {
  return encodeClaimUart(txPin, rxPin)
}

function encodeI2cReply(correlationId, data, ack = true) {
  const reply = concatBytes(
    protobufField(1, encodeVarint(correlationId)),
    protobufField(2, encodeVarint(ack ? 1 : 0)),
    protobufBytes(3, data),
    protobufField(4, encodeVarint(1)),
  )
  return protobufBytes(8, reply)
}

function encodeUartReply(data, simTimeNs) {
  return concatBytes(
    protobufField(1, encodeVarint(simTimeNs)),
    protobufBytes(11, protobufBytes(1, data)),
  )
}

function decodeCosimFrame(frame) {
  const bytes = asUint8Array(frame)
  if (bytes.length < 2) return null
  const topicLength = bytes[0] | (bytes[1] << 8)
  if (bytes.length < topicLength + 2) return null
  return {
    topic: textDecoder.decode(bytes.slice(2, topicLength + 2)),
    payload: bytes.slice(topicLength + 2),
  }
}

function decodeI2cRequest(payload) {
  const envelope = decodeProto(payload)
  const busRequestBytes = envelope.get(7)
  if (!busRequestBytes) return null
  const busRequest = decodeProto(busRequestBytes)
  const transactionBytes = busRequest.get(2)
  if (!transactionBytes) return null
  const transaction = decodeProto(transactionBytes)
  return {
    simTimeNs: Number(envelope.get(1) || 0),
    correlationId: Number(busRequest.get(1) || 0),
    bus: Number(transaction.get(1) || 0),
    address: Number(transaction.get(2) || 0),
    write: asUint8Array(transaction.get(3) || []),
    readLength: Number(transaction.get(4) || 0),
    continues: Boolean(transaction.get(5) || false),
  }
}

function decodeUartRequest(payload) {
  const envelope = decodeProto(payload)
  const uartBytes = envelope.get(10)
  if (!uartBytes) return null
  const uart = decodeProto(uartBytes)
  return {
    simTimeNs: Number(envelope.get(1) || 0),
    port: Number(uart.get(1) || 0),
    data: asUint8Array(uart.get(2) || []),
  }
}

function decodeSimTime(payload) {
  return Number(decodeProto(payload).get(1) || 0)
}

function gpioNumber(value) {
  if (typeof value === 'number') return value
  const match = String(value || '').match(/^(?:GPIO)?(\d+)$/i)
  return match ? Number(match[1]) : null
}

function fixedStringBytes(value, length) {
  const bytes = textEncoder.encode(String(value || ''))
  const output = new Uint8Array(length)
  output.set(bytes.slice(0, length))
  return output
}

function buildMeasurementWords(model, raw = false) {
  const elapsed = model.measurementStarted && model.nowNs >= model.measurementStartedAtNs
    ? model.nowNs - model.measurementStartedAtNs
    : 0
  const ready = model.instantWarmup ? model.measurementStarted : elapsed >= 1_000_000_000
  const warm = model.instantWarmup ? model.measurementStarted : elapsed >= 45_000_000_000
  if (!ready) return [0, 0, 0, 0]
  const humidity = Math.round(clamp(model.data.humidityRh, 0, 100) * 100)
  const temperature = Math.round(clamp(model.data.temperatureC, -40, 85) * 200)
  const voc = warm ? Math.round(clamp(model.data.vocIndex, 0, 500) * (raw ? 1 : 10)) : 0
  const nox = warm ? Math.round(clamp(model.data.noxIndex, 0, 500) * (raw ? 1 : 10)) : 0
  return [humidity, temperature, voc, nox]
}

function i2cResponseForCommand(model, command, rawPayload) {
  const payload = asUint8Array(rawPayload)
  switch (command) {
    case I2C_COMMANDS.READ_MEASURED_VALUES:
      return encodeI2cWords(concatBytes(...buildMeasurementWords(model).map(writeInt16)))
    case I2C_COMMANDS.READ_MEASURED_RAW_VALUES: {
      const [humidity, temperature, voc, nox] = buildMeasurementWords(model, true)
      return encodeI2cWords(concatBytes(writeInt16(humidity), writeInt16(temperature), writeUint16(voc), writeUint16(nox)))
    }
    case I2C_COMMANDS.GET_VERSION:
      return encodeI2cWords(Uint8Array.from([
        model.identity.firmwareMajor,
        model.identity.firmwareMinor,
        model.identity.firmwareDebug ? 1 : 0,
        model.identity.hardwareMajor,
        model.identity.hardwareMinor,
        model.identity.protocolMajor,
        model.identity.protocolMinor,
        0,
      ]))
    case I2C_COMMANDS.GET_SERIAL_NUMBER:
      return encodeI2cWords(fixedStringBytes(model.identity.serialNumber, 26))
    case I2C_COMMANDS.GET_TEMPERATURE_OFFSET:
      return encodeI2cWords(writeInt16(model.temperatureOffsetTicks))
    case I2C_COMMANDS.GET_VOC_PARAMETERS:
      return encodeI2cWords(concatBytes(...model.vocParameters.map(writeInt16)))
    case I2C_COMMANDS.GET_NOX_PARAMETERS:
      return encodeI2cWords(concatBytes(...model.noxParameters.map(writeInt16)))
    case I2C_COMMANDS.GET_VOC_STATE:
      return encodeI2cWords(model.vocState)
    default:
      return null
  }
}

function applyI2cCommand(model, command, payload) {
  if (command === I2C_COMMANDS.START_MEASUREMENT) {
    model.measurementStarted = true
    model.measurementStartedAtNs = model.nowNs
    return true
  }
  if (command === I2C_COMMANDS.STOP_MEASUREMENT) {
    model.measurementStarted = false
    model.pendingI2cRead = null
    return true
  }
  if (command === I2C_COMMANDS.DEVICE_RESET) {
    model.powerCycle()
    return true
  }
  if (command === I2C_COMMANDS.SET_TEMPERATURE_OFFSET && payload.length >= 2) {
    model.temperatureOffsetTicks = readInt16(payload)
    return true
  }
  if (command === I2C_COMMANDS.SET_VOC_PARAMETERS && payload.length >= 12) {
    model.vocParameters = Array.from({ length: 6 }, (_, index) => readInt16(payload, index * 2))
    return true
  }
  if (command === I2C_COMMANDS.SET_NOX_PARAMETERS && payload.length >= 12) {
    model.noxParameters = Array.from({ length: 6 }, (_, index) => readInt16(payload, index * 2))
    return true
  }
  if (command === I2C_COMMANDS.SET_VOC_STATE && payload.length >= 12) {
    model.vocState = payload.slice(0, 12)
    return true
  }
  if (command === I2C_COMMANDS.STORE_NV_DATA) return true
  return Boolean(i2cResponseForCommand(model, command, payload))
}

function createModel(options = {}) {
  const data = { ...DEFAULT_DATA, ...(options.data || {}) }
  const identity = { ...DEFAULT_IDENTITY, ...(options.identity || {}) }
  const model = {
    protocol: options.protocol || SVM41_PROTOCOLS.I2C,
    pins: {
      sda: gpioNumber(options.pins?.SDA),
      scl: gpioNumber(options.pins?.SCL),
      tx: gpioNumber(options.pins?.TX || options.pins?.SDA),
      rx: gpioNumber(options.pins?.RX || options.pins?.SCL),
    },
    data,
    identity,
    instantWarmup: Boolean(options.instantWarmup),
    nowNs: 0,
    powerOnNs: 0,
    measurementStarted: false,
    measurementStartedAtNs: 0,
    pendingI2cRead: null,
    temperatureOffsetTicks: 0,
    vocParameters: [0, 12, 12, 0, 50, 1],
    noxParameters: [0, 12, 12, 0, 50, 1],
    vocState: new Uint8Array(12),
    noxState: new Uint8Array(12),
    uartBuffer: new Uint8Array(),
    setNow(nowNs) {
      model.nowNs = Number(nowNs) || 0
    },
    setData(patch = {}) {
      if (!patch || typeof patch !== 'object') return
      if (Object.hasOwn(patch, 'temperatureC') && Number.isFinite(Number(patch.temperatureC))) {
        model.data.temperatureC = clamp(Number(patch.temperatureC), -40, 85)
      }
      if (Object.hasOwn(patch, 'humidityRh') && Number.isFinite(Number(patch.humidityRh))) {
        model.data.humidityRh = clamp(Number(patch.humidityRh), 0, 100)
      }
      if (Object.hasOwn(patch, 'vocIndex') && Number.isFinite(Number(patch.vocIndex))) {
        model.data.vocIndex = clamp(Number(patch.vocIndex), 0, 500)
      }
      if (Object.hasOwn(patch, 'noxIndex') && Number.isFinite(Number(patch.noxIndex))) {
        model.data.noxIndex = clamp(Number(patch.noxIndex), 0, 500)
      }
      if (Object.hasOwn(patch, 'instantWarmup')) {
        model.instantWarmup = Boolean(patch.instantWarmup)
      }
    },
    powerCycle() {
      model.powerOnNs = model.nowNs
      model.measurementStarted = false
      model.measurementStartedAtNs = model.nowNs
      model.pendingI2cRead = null
      model.uartBuffer = new Uint8Array()
    },
    i2c(request) {
      if (model.protocol !== SVM41_PROTOCOLS.I2C || request.address !== SVM41_I2C_ADDRESS) return { ack: false, data: new Uint8Array() }
      model.setNow(request.simTimeNs)
      if (request.continues) {
        const data = model.pendingI2cRead || new Uint8Array()
        const reply = data.slice(0, request.readLength)
        model.pendingI2cRead = data.slice(request.readLength)
        return { ack: true, data: reply }
      }
      if (request.write.length) {
        const decodedPayload = request.write.length > 2 ? decodeI2cWords(request.write.slice(2)) : new Uint8Array()
        if (request.write.length < 2 || (request.write.length > 2 && !decodedPayload)) return { ack: false, data: new Uint8Array() }
        const command = (request.write[0] << 8) | request.write[1]
        const accepted = applyI2cCommand(model, command, decodedPayload || new Uint8Array())
        model.pendingI2cRead = i2cResponseForCommand(model, command, decodedPayload || new Uint8Array())
        if (!accepted && request.readLength === 0) return { ack: true, data: new Uint8Array() }
      }
      if (!request.readLength) return { ack: true, data: new Uint8Array() }
      const data = model.pendingI2cRead || new Uint8Array()
      const reply = data.slice(0, request.readLength)
      model.pendingI2cRead = data.slice(request.readLength)
      return { ack: true, data: reply }
    },
    uart(data, simTimeNs) {
      if (model.protocol !== SVM41_PROTOCOLS.UART) return new Uint8Array()
      model.setNow(simTimeNs)
      model.uartBuffer = concatBytes(model.uartBuffer, data)
      const decoded = decodeShdlcFrames(model.uartBuffer)
      model.uartBuffer = decoded.remainder
      const replies = []
      for (const request of decoded.frames) {
        if (request.address !== SVM41_SHDLC_ADDRESS) continue
        replies.push(handleUartCommand(model, request))
      }
      return concatBytes(...replies)
    },
    state() {
      return {
        protocol: model.protocol,
        temperatureC: String(model.data.temperatureC),
        humidityRh: String(model.data.humidityRh),
        vocIndex: String(model.data.vocIndex),
        noxIndex: String(model.data.noxIndex),
        measurementStarted: String(model.measurementStarted),
      }
    },
  }
  model.powerCycle()
  return model
}

function handleUartCommand(model, request) {
  const payload = request.data
  let response = new Uint8Array()
  let state = 0
  if (request.command === UART_COMMANDS.GET_PRODUCT) {
    const selector = payload[0]
    const value = selector === 0 ? model.identity.productType : selector === 1 ? model.identity.productName : selector === 3 ? model.identity.serialNumber : ''
    response = textEncoder.encode(value)
  } else if (request.command === UART_COMMANDS.GET_VERSION) {
    response = Uint8Array.from([
      model.identity.firmwareMajor,
      model.identity.firmwareMinor,
      model.identity.firmwareDebug ? 1 : 0,
      model.identity.hardwareMajor,
      model.identity.hardwareMinor,
      model.identity.protocolMajor,
      model.identity.protocolMinor,
    ])
  } else if (request.command === UART_COMMANDS.DEVICE_RESET) {
    model.powerCycle()
  } else if (request.command === UART_COMMANDS.GET_UPTIME) {
    response = writeUint32(Math.floor(Math.max(0, model.nowNs - model.powerOnNs) / 1_000_000_000))
  } else if (request.command === UART_COMMANDS.START_MEASUREMENT) {
    if (payload[0] !== 0) state = 1
    else {
      model.measurementStarted = true
      model.measurementStartedAtNs = model.nowNs
    }
  } else if (request.command === UART_COMMANDS.STOP_MEASUREMENT) {
    model.measurementStarted = false
  } else if (request.command === UART_COMMANDS.READ_MEASURED_VALUES && payload[0] === 16) {
    response = concatBytes(...buildMeasurementWords(model).map(writeInt16))
  } else if (request.command === UART_COMMANDS.READ_MEASURED_VALUES && payload[0] === 13) {
    const [humidity, temperature, voc, nox] = buildMeasurementWords(model, true)
    response = concatBytes(writeInt16(humidity), writeInt16(temperature), writeUint16(voc), writeUint16(nox))
  } else if (request.command === UART_COMMANDS.SET_TEMPERATURE_OFFSET && payload[0] === 1) {
    response = writeInt16(model.temperatureOffsetTicks)
  } else if (request.command === UART_COMMANDS.SET_TEMPERATURE_OFFSET && payload.length >= 3 && payload[0] === 129) {
    model.temperatureOffsetTicks = readInt16(payload, 1)
  } else if (request.command === UART_COMMANDS.SET_VOC_PARAMETERS && payload[0] === 13) {
    response = concatBytes(...model.vocParameters.map(writeInt16))
  } else if (request.command === UART_COMMANDS.SET_NOX_PARAMETERS && payload[0] === 14) {
    response = concatBytes(...model.noxParameters.map(writeInt16))
  } else if (request.command === UART_COMMANDS.SET_VOC_PARAMETERS && payload[0] === 141) {
    model.vocParameters = Array.from({ length: 6 }, (_, index) => readInt16(payload, 1 + index * 2))
  } else if (request.command === UART_COMMANDS.SET_NOX_PARAMETERS && payload[0] === 142) {
    model.noxParameters = Array.from({ length: 6 }, (_, index) => readInt16(payload, 1 + index * 2))
  } else if (request.command === UART_COMMANDS.SET_VOC_PARAMETERS && payload[0] === 128) {
    // Store NV data. The browser model has no separate flash persistence.
  } else if (request.command === 0x61 && payload[0] === 8) {
    response = model.vocState
  } else if (request.command === 0x61 && payload[0] === 9) {
    response = model.noxState
  } else if (request.command === 0x61 && payload[0] === 136) {
    model.vocState = payload.slice(1)
  } else if (request.command === 0x61 && payload[0] === 137) {
    model.noxState = payload.slice(1)
  } else {
    state = 1
  }
  return encodeShdlcFrame({ command: request.command, state, data: response })
}

export function createSvm41VirtualPart(options = {}) {
  return createModel(options)
}

export function parseCosimFrame(frame) {
  return decodeCosimFrame(frame)
}

export function parseCosimMessage(payload) {
  const envelope = decodeProto(payload)
  const registerAckBytes = envelope.get(5)
  return {
    simTimeNs: Number(envelope.get(1) || 0),
    registerAck: registerAckBytes ? Boolean(decodeProto(registerAckBytes).get(1)) : null,
    i2c: decodeI2cRequest(payload),
    uart: decodeUartRequest(payload),
    isReset: envelope.has(9),
  }
}

export function makeI2cReply(correlationId, data, ack = true) {
  return encodeI2cReply(correlationId, data, ack)
}

export function makeUartReply(data, simTimeNs = 0) {
  return encodeUartReply(data, simTimeNs)
}

export function encodeSvm41UartRequest({ address = SVM41_SHDLC_ADDRESS, command, data = [] } = {}) {
  return encodeShdlcRequest({ address, command, data })
}

export function createSvm41Registration({ peerName = 'svm41', protocol = SVM41_PROTOCOLS.I2C, pins = {} } = {}) {
  const sda = gpioNumber(pins.SDA)
  const scl = gpioNumber(pins.SCL)
  const tx = gpioNumber(pins.TX || pins.SDA)
  const rx = gpioNumber(pins.RX || pins.SCL)
  if (protocol === SVM41_PROTOCOLS.UART) return encodeCosimRegister(peerName, [encodeClaimUart(tx, rx)])
  return encodeCosimRegister(peerName, [encodeClaimI2c(SVM41_I2C_ADDRESS, scl, sda)])
}

export function validateSvm41Pins({ protocol = SVM41_PROTOCOLS.I2C, pins = {} } = {}) {
  const vcc = pins.VCC
  const gnd = pins.GND
  const signalA = gpioNumber(pins.SDA)
  const signalB = gpioNumber(pins.SCL)
  return Boolean(vcc && gnd && signalA !== null && signalB !== null && signalA !== signalB && (protocol === SVM41_PROTOCOLS.I2C || protocol === SVM41_PROTOCOLS.UART))
}

export const svm41ProtocolCommands = Object.freeze({ i2c: I2C_COMMANDS, uart: UART_COMMANDS })
