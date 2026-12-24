import { HOLE } from './allocate'

/**
 * Takes goods away from one country: first the places nobody can fill again become holes, then the goods another
 * supplier brings are marked in `renewed`. Both are chosen in the layer of the goods that are missing, in the order
 * of `places`. `lostBy` and `shortBy` are shares of everything the country buys, by group.
 */
export function pierce(items: Uint8Array, places: ArrayLike<number>, lostBy: ArrayLike<number>, shortBy: ArrayLike<number>, renewed: Uint8Array): void {
  const have = new Uint32Array(lostBy.length)
  for (let n = 0; n < places.length; n++) {
    const g = items[places[n]!]!
    if (g < have.length) have[g]!++
  }
  const holes = share(shortBy, have, places.length)
  const swaps = share(Array.from(lostBy, (v, g) => Math.max(0, v - shortBy[g]!)), have.map((h, g) => h - holes[g]!), places.length)
  for (let n = 0; n < places.length; n++) {
    const at = places[n]!
    const g = items[at]!
    if (g >= have.length) continue
    if (holes[g]) {
      holes[g]!--
      items[at] = HOLE
    } else if (swaps[g]) {
      swaps[g]!--
      renewed[at] = 1
    }
  }
}

/** So many of `n` places as the parts make up together: whole ones first, then the largest remainders; no group gives more than it has. */
function share(parts: ArrayLike<number>, have: ArrayLike<number>, n: number): Uint32Array {
  const quotas = Array.from(parts, (v) => v * n)
  const out = Uint32Array.from(quotas, (q, g) => Math.min(have[g]!, Math.floor(q)))
  let left = Math.round(quotas.reduce((a, b) => a + b, 0)) - out.reduce((a, b) => a + b, 0)
  const next = quotas.map((q, g) => ({ g, rest: q - out[g]! })).filter(({ rest }) => rest > 1e-9).sort((a, b) => b.rest - a.rest || a.g - b.g)
  while (left > 0) {
    const open = next.filter(({ g }) => out[g]! < have[g]!)
    if (!open.length) break
    for (const { g } of open.slice(0, left)) out[g]!++
    left -= Math.min(left, open.length)
  }
  return out
}

/** Slow waves with ragged edges: neighbours have similar numbers, so what is taken in this order leaves patches, not a sieve. */
export function patches(x: number, y: number, z: number, n: number): number {
  const wave = (a: number, b: number, c: number, shift: number) => Math.sin(a * x + b * y + c * z + shift)
  return wave(1, 0.6, -0.7, 0.5) + wave(-0.8, 1.1, 0.5, 2) + 0.7 * wave(1.9, -1.3, 1.6, 4) + 0.5 * wave(-2.3, 2.9, 2.1, 1) + 0.5 * ((n * 0.61803) % 1)
}

/** Places in the order in which they are emptied. */
export function byRank(places: ArrayLike<number>, rank: (place: number) => number): Uint32Array {
  const ranks = Array.from(places, rank)
  return Uint32Array.from(Array.from(ranks.keys()).sort((a, b) => ranks[a]! - ranks[b]! || a - b), (k) => places[k]!)
}
