export const EMPTY = 255
/** Neither goods nor ground: something was here and nobody can bring it back. */
export const HOLE = 254

/** Split n items in proportion to values: largest remainder, a tie goes to the lower index (as in pipeline/composition.py). */
export function allocate(values: readonly number[], n: number): number[] {
  const total = values.reduce((a, b) => a + b, 0)
  if (total <= 0) return values.map(() => 0)
  const quotas = values.map((v) => (v * n) / total)
  const out = quotas.map(Math.floor)
  const rest = quotas.map((q, k) => ({ k, r: Math.round((q - out[k]!) * 1e9) })).sort((a, b) => b.r - a.r || a.k - b.k)
  const left = n - out.reduce((a, b) => a + b, 0)
  for (const { k } of rest.slice(0, left)) out[k]!++
  return out
}

/** Places from north to south. */
export function southward(north: ArrayLike<number>): Uint32Array {
  return Uint32Array.from({ length: north.length }, (_, k) => k).sort((a, b) => north[b]! - north[a]! || a - b)
}

/**
 * Lays goods in layers, like rock, so a country reads as a stacked bar cut to its outline. The order of the layers
 * belongs to the country and stays the same in every year, only the borders between them move.
 */
export function fill(values: readonly number[], places: ArrayLike<number>, order: ArrayLike<number>, out: Uint8Array): void {
  const counts = allocate(values, places.length)
  let at = 0
  for (let k = 0; k < order.length; k++) {
    const g = order[k]!
    for (const end = at + counts[g]!; at < end; at++) out[places[at]!] = g
  }
}

/** Group of every place, given how far north the places lie. */
export function strata(values: readonly number[], north: ArrayLike<number>, order: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(north.length).fill(EMPTY)
  fill(values, southward(north), order, out)
  return out
}

/** Slow waves, -1…1, that keep the borders between layers from being ruler-straight. */
export const bend = (x: number, y: number): number =>
  (Math.sin(x * 1.7 + 0.6 * y) + 0.6 * Math.sin(x * 3.9 - 1.3 * y + 2) + 0.3 * Math.sin(x * 8.3 + 2.1 * y + 4)) / 1.9
