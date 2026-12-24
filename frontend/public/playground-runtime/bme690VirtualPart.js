import { encodeCosimRegister, encodeI2cClaim } from './svm41VirtualPart.js'

export const BME690_I2C_ADDRESS_LOW = 0x76
export const BME690_I2C_ADDRESS_HIGH = 0x77
export const BME690_I2C_ADDRESSES = Object.freeze([BME690_I2C_ADDRESS_LOW, BME690_I2C_ADDRESS_HIGH])
export const BME690_CHIP_ID = 0x61
export const BME690_VARIANT_ID = 0x02

const REG = Object.freeze({
  COEFF3: 0x00,
  FIELD0: 0x1D,
  FIELD1: 0x2E,
  FIELD2: 0x3F,
  IDAC_HEAT0: 0x50,
  RES_HEAT0: 0x5A,
  GAS_WAIT0: 0x64,
  SHD_HEATR_DUR: 0x6E,
  CTRL_GAS_0: 0x70,
  CTRL_GAS_1: 0x71,
  CTRL_HUM: 0x72,
  STATUS: 0x73,
  CTRL_MEAS: 0x74,
  CONFIG: 0x75,
  UNIQUE_ID: 0x83,
  COEFF1: 0x8A,
  CHIP_ID: 0xD0,
  SOFT_RESET: 0xE0,
  COEFF2: 0xE1,
  VARIANT_ID: 0xF0,
})

const MODE = Object.freeze({
  SLEEP: 0x00,
  FORCED: 0x01,
  PARALLEL: 0x02,
  SEQUENTIAL: 0x03,
})

const FIELD_LENGTH = 17
const NEW_DATA_MSK = 0x80
const GASM_VALID_MSK = 0x20
const HEAT_STAB_MSK = 0x10
const HCTRL_MSK = 0x08
const RUN_GAS_MSK = 0x30
const NBCONV_MSK = 0x0F
const MODE_MSK = 0x03
const SOFT_RESET_CMD = 0xB6

const DEFAULT_DATA = Object.freeze({
  temperatureC: 24.5,
  humidityRh: 48.0,
  pressurePa: 101325.0,
  gasResistanceOhm: 52000.0,
})

// Factory calibration parameters matching Bosch BME690_SensorAPI (bme69x.c)
// for both floating-point and fixed-point compensation paths.
const CALIB = Object.freeze({
  par_t1: 26200,
  par_t2: 26400,
  par_t3: 3,
  par_p1: 3800,
  par_p2: 0,
  par_p3: 0,
  par_p4: 0,
  par_p5: 26870,
  par_p6: 16384,
  par_p7: 0,
  par_p8: 0,
  par_p9: 0,
  par_p10: 0,
  par_p11: 0,
  par_h1: 256,
  par_h2: 16,
  par_h3: 8,
  par_h4: 8,
  par_h5: 256,
  par_h6: 16,
  par_g1: -20,
  par_g2: -6000,
  par_g3: 25,
  res_heat_range: 1,
  res_heat_val: 45,
  range_sw_err: 0,
})

const NOMINAL_RES_HEAT_300C = 116

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const asUint8Array = value => value instanceof Uint8Array ? value : Uint8Array.from(value || [])

function gpioNumber(value) {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  const match = String(value || '').match(/^(?:GPIO)?(\d+)$/i)
  return match ? Number(match[1]) : null
}

export function normalizeBme690Address(address = BME690_I2C_ADDRESS_LOW) {
  if (address === 0x77 || address === '0x77' || address === 119) return BME690_I2C_ADDRESS_HIGH
  if (address === 0x76 || address === '0x76' || address === 118) return BME690_I2C_ADDRESS_LOW
  return null
}

function buildCalibrationCoeffBytes() {
  const coeff = new Uint8Array(42)
  const setU16 = (lsbIndex, msbIndex, value) => {
    const normalized = value & 0xFFFF
    coeff[lsbIndex] = normalized & 0xFF
    coeff[msbIndex] = (normalized >> 8) & 0xFF
  }

  // Temperature: par_t2 ([0..1]), par_t3 ([2]), par_t1 ([31..32])
  setU16(0, 1, CALIB.par_t2)
  coeff[2] = CALIB.par_t3 & 0xFF
  setU16(31, 32, CALIB.par_t1)

  // Pressure: par_p5 ([4..5]), par_p6 ([6..7]), par_p7 ([8]), par_p8 ([9]),
  // par_p1 ([10..11]), par_p2 ([12..13]), par_p3 ([14]), par_p4 ([15]),
  // par_p9 ([18..19]), par_p10 ([20]), par_p11 ([21])
  setU16(4, 5, CALIB.par_p5)
  setU16(6, 7, CALIB.par_p6)
  coeff[8] = CALIB.par_p7 & 0xFF
  coeff[9] = CALIB.par_p8 & 0xFF
  setU16(10, 11, CALIB.par_p1)
  setU16(12, 13, CALIB.par_p2)
  coeff[14] = CALIB.par_p3 & 0xFF
  coeff[15] = CALIB.par_p4 & 0xFF
  setU16(18, 19, CALIB.par_p9)
  coeff[20] = CALIB.par_p10 & 0xFF
  coeff[21] = CALIB.par_p11 & 0xFF

  // Humidity: par_h5 (12-bit signed in [23] << 4 | [24] >> 4),
  // par_h1 (12-bit signed in [25] << 4 | ([24] & 0x0F))
  const h5 = CALIB.par_h5 & 0x0FFF
  const h1 = CALIB.par_h1 & 0x0FFF
  coeff[23] = (h5 >> 4) & 0xFF
  coeff[24] = ((h5 & 0x0F) << 4) | (h1 & 0x0F)
  coeff[25] = (h1 >> 4) & 0xFF
  coeff[26] = CALIB.par_h2 & 0xFF
  coeff[27] = CALIB.par_h4 & 0xFF
  coeff[28] = CALIB.par_h3 & 0xFF
  coeff[29] = CALIB.par_h6 & 0xFF

  // Gas heater: par_g2 ([33..34]), par_g1 ([35]), par_g3 ([36]),
  // res_heat_val ([37]), res_heat_range ([39] bits 5:4), range_sw_err ([41] bits 7:4)
  setU16(33, 34, CALIB.par_g2)
  coeff[35] = CALIB.par_g1 & 0xFF
  coeff[36] = CALIB.par_g3 & 0xFF
  coeff[37] = CALIB.par_res_heat_val !== undefined ? CALIB.par_res_heat_val & 0xFF : CALIB.res_heat_val & 0xFF
  coeff[39] = (CALIB.res_heat_range & 0x03) << 4
  coeff[41] = (CALIB.range_sw_err & 0x0F) << 4

  return coeff
}

const COEFF_BYTES = buildCalibrationCoeffBytes()

function calcCompensatedTemperatureC(tempAdc) {
  const do1 = CALIB.par_t1 * 256
  const dtk1 = CALIB.par_t2 / 1073741824 // 2^30
  const dtk2 = CALIB.par_t3 / 281474976710656 // 2^48
  const cf = tempAdc - do1
  return cf * dtk1 + cf * cf * dtk2
}

function encodeTemperatureAdc(targetTempC) {
  const target = clamp(Number(targetTempC) || 0, -40, 85)
  let low = 0
  let high = 0xFFFFFF
  for (let iter = 0; iter < 28; iter += 1) {
    const mid = Math.floor((low + high) / 2)
    if (calcCompensatedTemperatureC(mid) < target) low = mid + 1
    else high = mid
  }
  return clamp(low, 0, 0xFFFFFF)
}

function encodePressureAdc(targetPressurePa) {
  const target = clamp(Number(targetPressurePa) || 101325, 30000, 110000)
  const offset = CALIB.par_p1 * 8
  const sensitivity = (CALIB.par_p5 - 16384) / 1048576
  return clamp(Math.round((target - offset) / sensitivity), 0, 0xFFFFFF)
}

function calcCompensatedHumidityRh(humAdc, compTemperatureC) {
  const tempComp = compTemperatureC * 5120 - 76800
  const oh = CALIB.par_h1 * 64
  const sh = CALIB.par_h5 / 65536
  const tk10h = CALIB.par_h2 / 16384
  const tk1sh = CALIB.par_h4 / 67108864
  const tk2sh = CALIB.par_h3 / 67108864
  const hlin2 = CALIB.par_h6 / 524288
  const hoff = humAdc - (oh + tk10h * tempComp)
  const hsens = hoff * sh * (1 + tk1sh * tempComp + tk1sh * tk2sh * tempComp * tempComp)
  return clamp(hsens * (1 - hlin2 * hsens), 0, 100)
}

function encodeHumidityAdc(targetHumidityRh, compTemperatureC) {
  const target = clamp(Number(targetHumidityRh) || 0, 0, 100)
  let low = 0
  let high = 0xFFFF
  for (let iter = 0; iter < 20; iter += 1) {
    const mid = Math.floor((low + high) / 2)
    if (calcCompensatedHumidityRh(mid, compTemperatureC) < target) low = mid + 1
    else high = mid
  }
  return clamp(low, 0, 0xFFFF)
}

function encodeGasAdcAndRange(targetResistanceOhm) {
  const target = clamp(Number(targetResistanceOhm) || 50000, 100, 100_000_000)
  let bestAdc = 512
  let bestRange = 0
  let bestError = Number.POSITIVE_INFINITY

  for (let range = 0; range < 16; range += 1) {
    const var1 = 262144 >>> range
    const desiredVar2 = (1_000_000 * var1) / target
    const adc = clamp(Math.round((desiredVar2 - 4096) / 3 + 512), 0, 1023)
    const var2 = 4096 + 3 * (adc - 512)
    const actual = (1_000_000 * var1) / var2
    const error = Math.abs(actual - target)
    if (error < bestError) {
      bestError = error
      bestAdc = adc
      bestRange = range
    }
  }
  return { adc: bestAdc, range: bestRange }
}

function effectiveGasResistance(baseResistanceOhm, resHeatCode) {
  const base = clamp(Number(baseResistanceOhm) || 50000, 100, 100_000_000)
  if (!resHeatCode) return base
  // Higher heater resistance target corresponds to a hotter MOX plate and lower
  // sensor resistance; at 300 C (code ~116) the factor is 1.0.
  const delta = clamp(NOMINAL_RES_HEAT_300C - resHeatCode, -60, 80)
  const factor = Math.pow(2, delta / 40)
  return clamp(base * factor, 100, 100_000_000)
}

function populateDefaultRegisters(regs) {
  regs.fill(0)
  regs.set(COEFF_BYTES.subarray(0, 23), REG.COEFF1)
  regs.set(COEFF_BYTES.subarray(23, 37), REG.COEFF2)
  regs.set(COEFF_BYTES.subarray(37, 42), REG.COEFF3)
  regs[REG.CHIP_ID] = BME690_CHIP_ID
  regs[REG.VARIANT_ID] = BME690_VARIANT_ID
  // Unique sensor ID (0x83..0x86)
  regs[REG.UNIQUE_ID] = 0x42
  regs[REG.UNIQUE_ID + 1] = 0x69
  regs[REG.UNIQUE_ID + 2] = 0x00
  regs[REG.UNIQUE_ID + 3] = 0x01
  // Non-zero, non-0xFF heater current DAC codes (checked by bme69x_selftest_check)
  for (let index = 0; index < 10; index += 1) {
    regs[REG.IDAC_HEAT0 + index] = 0x40 + index
  }
}

function writeFieldBytes(regs, fieldIndex, { measIndex, gasIndex, tempC, pressurePa, humidityRh, gasOhm, gasEnabled }) {
  const base = REG.FIELD0 + fieldIndex * FIELD_LENGTH
  const tempAdc = encodeTemperatureAdc(tempC)
  const compTempC = calcCompensatedTemperatureC(tempAdc)
  const presAdc = encodePressureAdc(pressurePa)
  const humAdc = encodeHumidityAdc(humidityRh, compTempC)
  const { adc: gasAdc, range: gasRange } = encodeGasAdcAndRange(gasOhm)

  regs[base] = NEW_DATA_MSK | (gasIndex & 0x0F)
  regs[base + 1] = measIndex & 0xFF
  regs[base + 2] = (presAdc >>> 16) & 0xFF
  regs[base + 3] = (presAdc >>> 8) & 0xFF
  regs[base + 4] = presAdc & 0xFF
  regs[base + 5] = (tempAdc >>> 16) & 0xFF
  regs[base + 6] = (tempAdc >>> 8) & 0xFF
  regs[base + 7] = tempAdc & 0xFF
  regs[base + 8] = (humAdc >>> 8) & 0xFF
  regs[base + 9] = humAdc & 0xFF
  regs[base + 10] = 0
  regs[base + 11] = 0
  regs[base + 12] = 0
  regs[base + 13] = 0
  regs[base + 14] = 0
  regs[base + 15] = (gasAdc >>> 2) & 0xFF
  const gasFlags = gasEnabled ? (GASM_VALID_MSK | HEAT_STAB_MSK) : 0
  regs[base + 16] = ((gasAdc & 0x03) << 6) | gasFlags | (gasRange & 0x0F)
}

function isReadOnlyRegister(addr) {
  return addr === REG.CHIP_ID
    || addr === REG.VARIANT_ID
    || (addr >= REG.COEFF3 && addr < REG.COEFF3 + 5)
    || (addr >= REG.FIELD0 && addr < REG.FIELD0 + FIELD_LENGTH * 3)
    || (addr >= REG.UNIQUE_ID && addr < REG.UNIQUE_ID + 4)
    || (addr >= REG.COEFF1 && addr < REG.COEFF1 + 23)
    || (addr >= REG.COEFF2 && addr < REG.COEFF2 + 14)
}

export function createBme690VirtualPart(options = {}) {
  const address = normalizeBme690Address(options.address) ?? BME690_I2C_ADDRESS_LOW
  const data = { ...DEFAULT_DATA, ...(options.data || {}) }
  const regs = new Uint8Array(256)

  const model = {
    address,
    pins: {
      sda: gpioNumber(options.pins?.SDA),
      scl: gpioNumber(options.pins?.SCL),
    },
    data,
    nowNs: 0,
    registerPointer: 0,
    measIndex: 0,
    lastOpMode: MODE.SLEEP,
    measurementCount: 0,
    lastParallelUpdateNs: 0,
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
      if (Object.hasOwn(patch, 'pressurePa') && Number.isFinite(Number(patch.pressurePa))) {
        model.data.pressurePa = clamp(Number(patch.pressurePa), 30000, 110000)
      }
      if (Object.hasOwn(patch, 'gasResistanceOhm') && Number.isFinite(Number(patch.gasResistanceOhm))) {
        model.data.gasResistanceOhm = clamp(Number(patch.gasResistanceOhm), 500, 2000000)
      }
    },
    powerCycle() {
      populateDefaultRegisters(regs)
      model.registerPointer = 0
      model.measIndex = 0
      model.lastOpMode = MODE.SLEEP
      model.measurementCount = 0
      model.lastParallelUpdateNs = model.nowNs
    },
    triggerMeasurement(opMode) {
      const heaterDisabled = Boolean(regs[REG.CTRL_GAS_0] & HCTRL_MSK)
      const runGas = Boolean(regs[REG.CTRL_GAS_1] & RUN_GAS_MSK)
      const gasEnabled = runGas && !heaterDisabled
      const nbConv = regs[REG.CTRL_GAS_1] & NBCONV_MSK

      if (opMode === MODE.FORCED) {
        const gasIndex = Math.min(nbConv, 9)
        const resHeat = regs[REG.RES_HEAT0 + gasIndex]
        writeFieldBytes(regs, 0, {
          measIndex: model.measIndex,
          gasIndex,
          tempC: model.data.temperatureC,
          pressurePa: model.data.pressurePa,
          humidityRh: model.data.humidityRh,
          gasOhm: effectiveGasResistance(model.data.gasResistanceOhm, resHeat),
          gasEnabled,
        })
        model.measIndex = (model.measIndex + 1) & 0xFF
        model.measurementCount += 1
        // Forced mode automatically returns CTRL_MEAS[1:0] to sleep once sampled.
        regs[REG.CTRL_MEAS] &= ~MODE_MSK
      } else if (opMode === MODE.PARALLEL || opMode === MODE.SEQUENTIAL) {
        const profileLen = clamp(nbConv || 1, 1, 10)
        for (let field = 0; field < 3; field += 1) {
          const stepIndex = (model.measIndex + field) % profileLen
          const resHeat = regs[REG.RES_HEAT0 + stepIndex]
          writeFieldBytes(regs, field, {
            measIndex: (model.measIndex + field) & 0xFF,
            gasIndex: stepIndex,
            tempC: model.data.temperatureC,
            pressurePa: model.data.pressurePa,
            humidityRh: model.data.humidityRh,
            gasOhm: effectiveGasResistance(model.data.gasResistanceOhm, resHeat),
            gasEnabled,
          })
        }
        model.measIndex = (model.measIndex + 3) & 0xFF
        model.measurementCount += 3
        model.lastParallelUpdateNs = model.nowNs
      }
    },
    writeRegister(regAddr, value) {
      const addr = regAddr & 0xFF
      const byte = value & 0xFF
      if (addr === REG.SOFT_RESET) {
        if (byte === SOFT_RESET_CMD) model.powerCycle()
        return
      }
      if (isReadOnlyRegister(addr)) return
      regs[addr] = byte
      if (addr === REG.CTRL_MEAS) {
        const opMode = byte & MODE_MSK
        model.lastOpMode = opMode
        if (opMode !== MODE.SLEEP) model.triggerMeasurement(opMode)
      }
    },
    i2c(request) {
      if (request.address !== model.address) return { ack: false, data: new Uint8Array() }
      model.setNow(request.simTimeNs)

      const write = asUint8Array(request.write)
      if (!request.continues && write.length > 0) {
        model.registerPointer = write[0] & 0xFF
        if (write.length >= 2) {
          if (write.length % 2 === 0) {
            // Bosch BME69x I2C writes interleave [reg0, data0, reg1, data1, ...].
            for (let offset = 0; offset < write.length; offset += 2) {
              model.writeRegister(write[offset], write[offset + 1])
            }
          } else {
            for (let offset = 1; offset < write.length; offset += 1) {
              model.writeRegister((write[0] + offset - 1) & 0xFF, write[offset])
            }
          }
        }
      }

      if (!request.readLength) return { ack: true, data: new Uint8Array() }

      // Refresh continuous modes when new time has elapsed and previous fields were consumed.
      const activeMode = regs[REG.CTRL_MEAS] & MODE_MSK
      if (
        (activeMode === MODE.PARALLEL || activeMode === MODE.SEQUENTIAL)
        && !(regs[REG.FIELD0] & NEW_DATA_MSK)
        && model.nowNs - model.lastParallelUpdateNs >= 100_000_000
      ) {
        model.triggerMeasurement(activeMode)
      }

      const reply = new Uint8Array(request.readLength)
      const clearedFields = new Set()
      for (let index = 0; index < request.readLength; index += 1) {
        const addr = (model.registerPointer + index) & 0xFF
        reply[index] = regs[addr]
        if (addr === REG.FIELD0 || addr === REG.FIELD1 || addr === REG.FIELD2) {
          clearedFields.add(addr)
        }
      }
      for (const fieldStatusAddr of clearedFields) {
        regs[fieldStatusAddr] &= ~NEW_DATA_MSK
      }
      if (request.continues) {
        model.registerPointer = (model.registerPointer + request.readLength) & 0xFF
      }
      return { ack: true, data: reply }
    },
    state() {
      return {
        address: `0x${model.address.toString(16)}`,
        temperatureC: String(model.data.temperatureC),
        humidityRh: String(model.data.humidityRh),
        pressurePa: String(model.data.pressurePa),
        gasResistanceOhm: String(model.data.gasResistanceOhm),
        opMode: String(model.lastOpMode),
        measurementCount: String(model.measurementCount),
      }
    },
  }

  model.powerCycle()
  return model
}

export function createBme690Registration({ peerName = 'bme690', address = BME690_I2C_ADDRESS_LOW, pins = {} } = {}) {
  const normalizedAddress = normalizeBme690Address(address) ?? BME690_I2C_ADDRESS_LOW
  const sda = gpioNumber(pins.SDA)
  const scl = gpioNumber(pins.SCL)
  return encodeCosimRegister(peerName, [encodeI2cClaim(normalizedAddress, scl, sda)])
}

export function validateBme690Pins({ address = BME690_I2C_ADDRESS_LOW, pins = {} } = {}) {
  const vcc = pins.VCC
  const gnd = pins.GND
  const sda = gpioNumber(pins.SDA)
  const scl = gpioNumber(pins.SCL)
  const normalizedAddress = normalizeBme690Address(address)
  const validSupply = Boolean(vcc && gnd && vcc !== gnd && gpioNumber(vcc) === null && gpioNumber(gnd) === null)
  return Boolean(validSupply && sda !== null && scl !== null && sda !== scl && normalizedAddress !== null)
}
