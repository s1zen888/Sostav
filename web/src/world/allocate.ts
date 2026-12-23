export const EMPTY = 255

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

/**
 * Group of every place. Goods lie in layers, like rock: the largest in the north, the smallest in the south,
 * so a country reads as a stacked bar cut to its outline.
 */
export function strata(values: readonly number[], north: ArrayLike<number>): Uint8Array {
  const n = north.length
  const counts = allocate(values, n)
  const places = Array.from({ length: n }, (_, k) => k).sort((a, b) => north[b]! - north[a]! || a - b)
  const out = new Uint8Array(n).fill(EMPTY)
  let at = 0
  for (const g of counts.map((_, k) => k).sort((a, b) => counts[b]! - counts[a]! || a - b))
    for (const end = at + counts[g]!; at < end; at++) out[places[at]!] = g
  return out
}

/** Slow waves, -1…1, that keep the borders between layers from being ruler-straight. */
export const bend = (x: number, y: number): number =>
  (Math.sin(x * 1.7 + 0.6 * y) + 0.6 * Math.sin(x * 3.9 - 1.3 * y + 2) + 0.3 * Math.sin(x * 8.3 + 2.1 * y + 4)) / 1.9
