import type { Meta } from '../data/load'
import { GROUPS, type Outcome } from './reckon'

/** Smaller countries are reckoned as well, but in a list of ten they would leave no room for the others. */
export const LARGE = 1e6

export interface Hurt {
  /** place in meta.countries */
  who: number
  /** what is missing, a part of everything the country bought */
  short: number
  /** the group most of it belongs to */
  group: number
}

const largest = (list: ArrayLike<number>, from: number): number => {
  let best = 0
  for (let g = 1; g < GROUPS; g++) if (list[from + g]! > list[from + best]!) best = g
  return best
}

/** Groups of which a country misses most, the largest first. */
export function missing(o: Outcome, who: number, many: number): { group: number; part: number }[] {
  return Array.from({ length: GROUPS }, (_, group) => ({ group, part: o.shortBy[who * GROUPS + group]! }))
    .filter(({ part }) => part >= 0.0005).sort((a, b) => b.part - a.part || a.group - b.group).slice(0, many)
}

const top = (values: Float32Array, meta: Meta, many: number): number[] =>
  Array.from({ length: values.length }, (_, n) => n)
    .filter((n) => meta.countries[n]!.slot && (meta.countries[n]!.pop ?? 0) >= LARGE && values[n]! >= 0.0005)
    .sort((a, b) => values[b]! - values[a]! || a - b)
    .slice(0, many)

/** Who misses most. */
export const hurt = (o: Outcome, meta: Meta, many: number): Hurt[] => top(o.short, meta, many).map((who) => ({ who, short: o.short[who]!, group: largest(o.shortBy, who * GROUPS) }))

/** Who has lost the largest part of its buyers. */
export const unsold = (o: Outcome, meta: Meta, many: number): { who: number; part: number }[] => top(o.market, meta, many).map((who) => ({ who, part: o.market[who]! }))
