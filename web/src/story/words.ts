import type { Composition, Meta, Partners } from '../data/load'
import { START } from '../state/state'
import { lower, mainGood, share } from '../ui/words'
import { GROUPS, type Outcome } from '../what/reckon'
import { LARGE } from '../what/results'

/** Purchases that cannot be replaced count from this share on. */
const FELT = 0.05

/** Every number the story names; none of them is written by hand. */
export interface Facts {
  vietnam(year: number): { good: string; part: string }
  /** places of a thousand that goods from Vietnam take up in Japan */
  places: number
  /** countries that miss more than a twentieth of what they buy when China is gone, and how many countries were asked */
  hurt: number
  of: number
}

const row = (meta: Meta, iso3: string) => meta.countries.findIndex((c) => c.iso3 === iso3 && c.slot)

export function factsOf(meta: Meta, sells: (year: number) => Composition, japan: Partners, outcome: Outcome): Facts {
  const [vietnam, china] = [row(meta, 'VNM'), row(meta, 'CHN')]
  // A country of the past has no place on the map: it is not asked.
  const asked = meta.countries.slice(0, meta.traders).flatMap((c, n) => (n !== china && c.slot && (c.pop ?? 0) >= LARGE ? [n] : []))
  return {
    vietnam: (year) => {
      const { group, part } = mainGood(sells(year).of(vietnam), meta)!
      return { good: lower(meta.groups[group]!.ru), part: share(part) }
    },
    places: placesOf(japan.of('buys', START.year).find((p) => p.who === vietnam)?.share ?? 0),
    hurt: asked.filter((n) => outcome.shortBy.subarray(n * GROUPS, (n + 1) * GROUPS).reduce((a, b) => a + b, 0) > FELT).length,
    of: asked.length,
  }
}

/** Items of a raised country that stand for a part of its trade. */
export const placesOf = (part: number): number => Math.round(part * 1000)
