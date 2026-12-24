/** What everybody bought in the last year, thousands of dollars. */
export interface Totals {
  /** number of headings */
  width: number
  /** group of goods of every heading */
  groups: Uint8Array
  /** purchases of heading `k` by the country `j` */
  of(j: number, k: number): number
  /** all purchases of the country `j` */
  sum(j: number): number
}

/** What one country sold, by buyer. */
export interface Slice {
  of(j: number): { k: Uint16Array; v: Float32Array }
  /** for every country, the share of its exports that went to this one */
  bought: Float32Array
}

let table: Float32Array | undefined
/** Amounts are kept as logarithms in two bytes, see pipeline/whatif.py. */
function plain(codes: Uint16Array): Float32Array {
  table ??= Float32Array.from({ length: 65536 }, (_, c) => (c ? 2 ** ((c - 10000) / 1000) : 0))
  const out = new Float32Array(codes.length)
  for (let n = 0; n < codes.length; n++) out[n] = table[codes[n]!]!
  return out
}

export function parseTotals(raw: ArrayBuffer, countries: number): Totals {
  const width = new Uint16Array(raw, 0, 1)[0]!
  const groups = new Uint8Array(raw, 2, width)
  const cells = countries * width
  const from = 2 + width + (width % 2)
  const bits = new Uint8Array(raw, from, Math.ceil(cells / 8))
  const values = plain(new Uint16Array(raw, from + bits.length + (bits.length % 2)))
  const all = new Float32Array(cells)
  const sums = new Float64Array(countries)
  for (let n = 0, next = 0; n < cells; n++) {
    if (!(bits[n >> 3]! & (128 >> (n & 7)))) continue
    all[n] = values[next++]!
    sums[Math.floor(n / width)]! += all[n]!
  }
  return { width, groups, of: (j, k) => all[j * width + k]!, sum: (j) => sums[j]! }
}

export function parseSlice(raw: ArrayBuffer, countries: number): Slice {
  const counts = new Uint16Array(raw, 0, countries)
  const ends = new Uint32Array(countries)
  let n = 0
  for (let j = 0; j < countries; j++) ends[j] = n += counts[j]!
  const headings = new Uint16Array(raw, countries * 2, n).slice() // steps from one heading of a buyer to the next
  for (let j = 0, at = 0; j < countries; j++) for (let k = 0; at < ends[j]!; at++) headings[at] = k += headings[at]!
  const values = plain(new Uint16Array(raw, (countries + n) * 2, n))
  return {
    of: (j) => ({ k: headings.subarray(ends[j]! - counts[j]!, ends[j]), v: values.subarray(ends[j]! - counts[j]!, ends[j]) }),
    bought: new Float32Array(raw, raw.byteLength - countries * 4),
  }
}
