export const NO_COUNTRY = 0x3fff
export const HAS_DATA = 0
export const NO_DATA = 1
export const DISPUTED = 2

export interface Country {
  code: number | null
  iso3: string
  ru: string
  en: string
  pop: number | null
  status: number
  slot?: { spacing: number; km: number; lon: number; lat: number }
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

export interface Composition {
  /** 22 values, millions of current US dollars */
  of(direction: 'sells' | 'buys', year: number, country: number): number[]
}

async function get(path: string): Promise<Response> {
  const res = await fetch(`./data/${path}`)
  if (!res.ok) throw new Error(`Не загрузился файл ${path}: ${res.status}`)
  return res
}

const bytes = async (path: string) => (await get(path)).arrayBuffer()

export const loadMeta = async (): Promise<Meta> => (await get('meta.json')).json()

export async function loadComp(meta: Meta): Promise<Composition> {
  const all = new Float32Array(await bytes('comp.bin'))
  const width = meta.groups.length
  return {
    of(direction, year, country) {
      const y = meta.years.indexOf(year)
      if (y < 0) throw new RangeError(`Нет данных за ${year} год`)
      if (country >= meta.traders) return new Array<number>(width).fill(0)
      const start = (((direction === 'sells' ? 0 : meta.years.length) + y) * meta.traders + country) * width
      return Array.from(all.subarray(start, start + width))
    },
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
