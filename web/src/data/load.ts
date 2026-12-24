import { bytes as read, get } from './fetch'

export const NO_COUNTRY = 0x3fff
export const HAS_DATA = 0
export const NO_DATA = 1
export const DISPUTED = 2
/** Antarctica: land, but nobody's trade */
export const ICE = 3

/** What lies behind an edge of a cut hexagon; `pipeline/land.py` writes them. */
export const [INSIDE, COAST, BORDER, DRAWN, CELL_SIDE, DISPUTED_BORDER] = [0, 1, 2, 3, 4, 5] as const

/** Hexagons that are not whole, cut along the true outlines of the countries. */
export interface Land {
  /** the cell every ring belongs to */
  cell: Uint32Array
  /** where the corners of a ring begin; one number more than there are rings */
  first: Uint32Array
  /** kilometres east and north of the centre of the cell */
  x: Float32Array
  y: Float32Array
  /** what is behind the edge that starts at a corner */
  kind: Uint8Array
  /** the cell behind a border, -1 elsewhere */
  other: Int32Array
  /** cut cells: where the goods stand in them, kilometres, and how large they are, 1 = as in a whole cell */
  seats: { cell: Uint32Array; x: Float32Array; y: Float32Array; size: Float32Array }
}

/** Distance of the sea from land: rows from south to north, the root of the share of `km`. */
export interface Depths { wide: number; tall: number; km: number; data: Uint8Array }

export interface Country {
  code: number | null
  iso3: string
  ru: string
  en: string
  pop: number | null
  status: number
  /** until this year the country is counted together with others, in another row */
  shared?: { code_row: number; until: number; with: string[] }
  /** `box`: half the width and half the height of the raised country, the longer one is 1 */
  slot?: { spacing: number; km: number; lon: number; lat: number; box: [number, number] }
}

export interface Meta {
  source: string
  years: number[]
  /** countries[0 … traders-1] are the rows of comp.bin; the rest only appear on the map */
  traders: number
  groups: { id: string; ru: string; en: string }[]
  countries: Country[]
}

export interface Cells {
  count: number
  lat: Float32Array
  lon: Float32Array
  country: Uint16Array
  status: Uint8Array
}

export type Direction = 'sells' | 'buys'

/** What every country sold or bought in one year. */
export interface Composition {
  /** 22 values, millions of current US dollars */
  of(country: number): number[]
}

const bytes = (path: string) => read(`data/${path}`)

export const loadMeta = async (): Promise<Meta> => (await get('data/meta.json')).json()

export async function loadComp(meta: Meta, direction: Direction, year: number): Promise<Composition> {
  if (!meta.years.includes(year)) throw new RangeError(`Нет данных за ${year} год`)
  const all = new Float32Array(await bytes(`comp/${direction}-${year}.bin`))
  const width = meta.groups.length
  return {
    of: (country) => (country < meta.traders ? Array.from(all.subarray(country * width, (country + 1) * width)) : new Array<number>(width).fill(0)),
  }
}

/** Six bytes per cell: int16 latitude, int16 longitude, uint16 country with the status in the top two bits. */
export async function loadCells(res: 3 | 4): Promise<Cells> {
  const raw = new Int16Array(await bytes(`cells-${res}.bin`))
  const count = raw.length / 3
  const cells: Cells = {
    count,
    lat: new Float32Array(count),
    lon: new Float32Array(count),
    country: new Uint16Array(count),
    status: new Uint8Array(count),
  }
  for (let n = 0; n < count; n++) {
    const tag = raw[n * 3 + 2]! & 0xffff
    cells.lat[n] = (raw[n * 3]! * 90) / 32767
    cells.lon[n] = (raw[n * 3 + 1]! * 180) / 32767
    cells.country[n] = tag & NO_COUNTRY
    cells.status[n] = tag >> 14
  }
  return cells
}

/** x east, y north for each of the 1000 places; the longest side spans -1 … 1. */
export async function loadSlots(iso3: string): Promise<Float32Array> {
  return Float32Array.from(new Int16Array(await bytes(`slots/${iso3}.bin`)), (v) => v / 32767)
}

/** Two bytes per cell: turn of the hexagon (0…256 = 0…60° counter-clockwise from east) and its size. */
export async function loadHex(resolution: 3 | 4): Promise<Uint8Array> {
  return new Uint8Array(await bytes(`hex-${resolution}.bin`))
}

/** Some files are packed with gzip; a host that unpacks them by itself does no harm. */
async function unpacked(raw: ArrayBuffer): Promise<ArrayBuffer> {
  const [a, b] = new Uint8Array(raw, 0, 2)
  if (a !== 0x1f || b !== 0x8b) return raw
  return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

export async function loadLand(resolution: 3 | 4): Promise<Land> {
  const raw = await unpacked(await bytes(`land-${resolution}.bin`))
  const unit = resolution === 4 ? 0.25 : 0.5
  const [rings, corners, others, cut] = new Uint32Array(raw, 0, 4) as unknown as [number, number, number, number]
  let at = 16
  const take = <T>(make: new (raw: ArrayBuffer, at: number, count: number) => T, count: number, size: number): T => {
    const out = new make(raw, at, count)
    at += count * size
    return out
  }
  const beyond = take(Int32Array, others, 4)
  const [cellSteps, sizes, starts] = [take(Uint16Array, rings, 2), take(Uint16Array, rings, 2), take(Int16Array, rings * 2, 2)]
  const [seatSteps, seatAt] = [take(Uint16Array, cut, 2), take(Int16Array, cut * 2, 2)]
  const steps = take(Int8Array, (corners - rings) * 2, 1)
  const [kind, seatSize] = [take(Uint8Array, corners, 1), take(Uint8Array, cut, 1)]

  const sum = (list: Uint16Array) => {
    let n = 0
    return Uint32Array.from(list, (step) => (n += step))
  }
  const cell = sum(cellSteps)
  const first = new Uint32Array(rings + 1)
  const [x, y, other] = [new Float32Array(corners), new Float32Array(corners), new Int32Array(corners).fill(-1)]
  let [step, link] = [0, 0]
  for (let r = 0, k = 0; r < rings; r++) {
    first[r] = k
    let [px, py] = [starts[r]!, starts[rings + r]!]
    for (let n = 0; n < sizes[r]!; n++, k++) {
      if (n) {
        px += steps[step]!
        py += steps[corners - rings + step]!
        step++
      }
      x[k] = px * unit
      y[k] = py * unit
      if (kind[k] === BORDER || kind[k] === DISPUTED_BORDER) other[k] = cell[r]! + beyond[link++]!
    }
    first[r + 1] = k
  }
  const km = (from: number) => Float32Array.from({ length: cut }, (_, n) => seatAt[from + n]! * unit)
  return { cell, first, x, y, kind, other, seats: { cell: sum(seatSteps), x: km(0), y: km(cut), size: Float32Array.from(seatSize, (v) => v / 255) } }
}

export const loadDepths = async (): Promise<Depths> => ({ wide: 1024, tall: 512, km: 900, data: new Uint8Array(await unpacked(await bytes('sea.bin'))) })

/** Row of comp.bin that holds the country in that year; several countries once reported together. */
export function rowOf(meta: Meta, country: number, year: number): number {
  const shared = meta.countries[country]?.shared
  return shared && year <= shared.until ? shared.code_row : country
}

export interface Partner {
  /** place in meta.countries */
  who: number
  /** part of everything the country sold or bought */
  share: number
  /** 22 groups of goods, 255 in all */
  mix: Uint8Array
}

export interface Partners {
  of(direction: Direction, year: number): Partner[]
}

const PLACES = 12
const RECORD = 28
const NOBODY = 0xffff
const FIRST_YEAR = 1995

export async function loadPartners(iso3: string): Promise<Partners> {
  const view = new DataView(await bytes(`partners/${iso3}.bin`))
  const years = view.byteLength / (2 * PLACES * RECORD)
  return {
    of(direction, year) {
      const first = ((direction === 'sells' ? 0 : years) + year - FIRST_YEAR) * PLACES * RECORD
      return Array.from({ length: PLACES }, (_, k) => first + k * RECORD)
        .map((at) => ({ who: view.getUint16(at, true), share: view.getFloat32(at + 2, true), mix: new Uint8Array(view.buffer, at + 6, 22) }))
        .filter((p) => p.who !== NOBODY)
    },
  }
}

/** Order of the layers of goods, largest over all the years first. */
export async function loadOrder(meta: Meta): Promise<{ of(direction: Direction, country: number): Uint8Array }> {
  const all = new Uint8Array(await bytes('order.bin'))
  const width = meta.groups.length
  return {
    of(direction, country) {
      const at = ((direction === 'sells' ? 0 : meta.traders) + country) * width
      return all.subarray(at, at + width)
    },
  }
}

/** People in every country by year, NaN when unknown. */
export async function loadPop(meta: Meta): Promise<{ of(country: number, year: number): number }> {
  const all = new Float32Array(await bytes('pop.bin'))
  return { of: (country, year) => all[country * meta.years.length + year - meta.years[0]!]! }
}
