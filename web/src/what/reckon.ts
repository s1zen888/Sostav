import type { Slice, Totals } from './slices'

/** Goods of one seller that nobody gets any more. */
export interface Cut {
  seller: Slice
  /** the only buyer that loses them; null = everybody */
  to: number | null
  /** the only group of goods; null = everything */
  group: number | null
}

/** The first blow. Shares are parts of everything the country bought. */
export interface Outcome {
  /** what does not arrive, and what of it nobody can replace */
  lost: Float32Array
  short: Float32Array
  /** the same by group of goods, [country × group] */
  lostBy: Float32Array
  shortBy: Float32Array
  /** share of the exports of every country that has lost its buyer */
  market: Float32Array
  /** billions of dollars */
  world: { lost: number; short: number }
}

export const GROUPS = 22

/**
 * The other suppliers a buyer already has deliver more of the same heading, at most by the share `spare`; the rest is
 * missing. `gone` is the country that is switched off: it is not one of those that are hurt.
 */
export function reckon(totals: Totals, cuts: readonly Cut[], gone: number | null, spare: number): Outcome {
  const countries = cuts[0]!.seller.bought.length
  const out: Outcome = {
    lost: new Float32Array(countries), short: new Float32Array(countries),
    lostBy: new Float32Array(countries * GROUPS), shortBy: new Float32Array(countries * GROUPS),
    market: new Float32Array(countries), world: { lost: 0, short: 0 },
  }
  const loss = new Float64Array(totals.width)
  for (let j = 0; j < countries; j++) {
    const all = totals.sum(j)
    if (j === gone) continue
    const touched: number[] = []
    for (const { seller, to, group } of cuts) {
      if (to !== null && to !== j) continue
      if (group === null) out.market[j] = seller.bought[j]!
      const { k, v } = seller.of(j)
      for (let n = 0; n < k.length; n++) {
        const heading = k[n]!
        if (group !== null && totals.groups[heading] !== group) continue
        if (!loss[heading]) touched.push(heading)
        loss[heading]! += v[n]!
      }
    }
    if (!all) continue
    let [lost, short] = [0, 0]
    for (const heading of touched) {
      const l = loss[heading]!
      loss[heading] = 0
      // The amounts are rounded, so a seller may seem to have sold a little more than everybody together.
      const others = Math.max(0, totals.of(j, heading) - l)
      const missing = Math.max(0, l - spare * others)
      const at = j * GROUPS + totals.groups[heading]!
      out.lostBy[at]! += l / all
      out.shortBy[at]! += missing / all
      lost += l
      short += missing
    }
    out.lost[j] = lost / all
    out.short[j] = short / all
    out.world.lost += lost / 1e6
    out.world.short += short / 1e6
  }
  return out
}
