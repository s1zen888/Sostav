import type { Library } from '../data/library'
import type { Composition, Meta, Partners } from '../data/load'
import { START } from '../state/state'
import type { Outcome } from '../what/reckon'
import type { Reckoner } from '../what/reckoner'
import { FIRST_YEAR } from './score'

/** Everything the story needs after the first three scenes. */
export interface Supply {
  sells: Map<number, Composition>
  buys: Composition
  slots: Record<'VNM' | 'JPN', Float32Array>
  japan: Partners
  /** the world without China */
  outcome: Outcome
}

/** Asks for the files in the order in which the reader comes to them. What has arrived is not asked for again after a failure. */
export async function supply(library: Library, reckoner: Reckoner, meta: Meta): Promise<Supply> {
  const vietnam = library.slots('VNM')
  const years = meta.years.filter((y) => y >= FIRST_YEAR).map(async (y) => [y, await library.comp('sells', y)] as const)
  const [slots, sells] = [library.slots('JPN'), Promise.all(years)]
  const [buys, japan] = [library.comp('buys', START.year), library.partners('JPN')]
  const answer = reckoner.ask({ who: 'CHN' }, START.spare / 100)
  const [VNM, all, JPN, bought, partners, outcome] = await Promise.all([vietnam, sells, slots, buys, japan, answer])
  if (!outcome) throw new Error('Расчёт прервался')
  return { sells: new Map(all), buys: bought, slots: { VNM, JPN }, japan: partners, outcome }
}
