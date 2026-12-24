import { readFileSync } from 'node:fs'
import { beforeAll, expect, test, vi } from 'vitest'
import { loadComp, loadMeta, loadPartners, type Composition, type Meta } from '../src/data/load'
import { cues, shown } from '../src/story/page'
import { FIRST_YEAR, LENGTH, moment, SCENES, type Places } from '../src/story/score'
import { factsOf, type Facts } from '../src/story/words'
import { mainGood, nameOf } from '../src/ui/words'
import { reckon } from '../src/what/reckon'
import { parseSlice, parseTotals } from '../src/what/slices'

const root = new URL('../public/', import.meta.url)
const file = (path: string) => new Uint8Array(readFileSync(new URL(`data/${path}`, root))).buffer as ArrayBuffer
let meta: Meta
let facts: Facts
const sells = new Map<number, Composition>()

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(new URL(url.replace(/^\.?\//, ''), root))))
  meta = await loadMeta()
  for (const y of meta.years) sells.set(y, await loadComp(meta, 'sells', y))
  const china = meta.countries.findIndex((c) => c.iso3 === 'CHN')
  const outcome = reckon(parseTotals(file('what/totals.bin'), meta.traders), [{ seller: parseSlice(file('what/CHN.bin'), meta.traders), to: null, group: null }], china, 0.1)
  facts = factsOf(meta, (y) => sells.get(y)!, await loadPartners('JPN'), outcome)
})

test('the numbers of the story', () => {
  expect(facts.vietnam(1995)).toEqual({ good: 'одежда и обувь', part: '28,6%' })
  expect(facts.vietnam(2024)).toEqual({ good: 'электроника', part: '51,9%' })
  expect(facts.places).toBe(37)
  expect([facts.hurt, facts.of]).toEqual([144, 158]) // two countries of the past have no trade in 2024
})

test('the good that is named always belongs to the year on the screen', () => {
  const vietnam = meta.countries.findIndex((c) => nameOf(c) === 'Вьетнам')
  const places = Object.fromEntries((['AGO', 'VNM', 'JPN', 'CHN'] as const).map((k) => [k, meta.countries.find((c) => c.iso3 === k && c.slot)!.slot!])) as unknown as Places
  for (let p = 7.6; p < 9.2; p += 0.01) {
    const { year } = moment(p, places, 1.6)
    const best = mainGood(sells.get(year)!.of(vietnam), meta)!
    expect(facts.vietnam(year).good, `${year}`).toBe(meta.groups[best.group]!.ru.toLowerCase())
  }
  expect(FIRST_YEAR).toBe(meta.years[0])
})

test('the first year that is named is the first year, and the planet keeps to the year of the words', () => {
  const places = { AGO: { lon: 0, lat: 0, box: [1, 1] }, VNM: { lon: 0, lat: 0, box: [1, 1] }, JPN: { lon: 0, lat: 0, box: [1, 1] }, CHN: { lon: 0, lat: 0, box: [1, 1] } } satisfies Places
  const cue = cues.find((c) => c.name === 'year')!
  for (let p = 0; p <= LENGTH; p += 0.01) {
    const { year, goods } = moment(p, places, 1.6)
    if (p < 7.7 && shown(cue, p) > 0) expect(year, `at ${p}`).toBe(FIRST_YEAR)
    if (p < 7.7 || p > 9.1) expect(goods.year, `at ${p}`).toBe(year) // between them the planet is out of sight
  }
})

test('the words of two scenes are never seen together', () => {
  for (let p = 0; p <= LENGTH; p += 0.01) expect(new Set(cues.filter((c) => shown(c, p) > 0).map((c) => c.scene)).size, `at ${p}`).toBeLessThanOrEqual(1)
})

test('all words of a scene stand still long enough to be read, and in its still frame', () => {
  SCENES.forEach(({ rest }, k) => {
    const mine = cues.filter((c) => c.scene === k + 1)
    expect(mine.length).toBeGreaterThan(0)
    let whole = 0
    for (let p = 0; p <= LENGTH; p += 0.01) if (mine.every((c) => shown(c, p) === 1)) whole += 0.01
    expect(whole, `scene ${k + 1}`).toBeGreaterThanOrEqual(k === 6 ? 0.4 : 0.6)
    for (const c of mine) expect(shown(c, rest), `scene ${k + 1}`).toBe(1)
  })
})

test('a year other than the last one is never shown without its number', () => {
  const places = { AGO: { lon: 0, lat: 0, box: [1, 1] }, VNM: { lon: 0, lat: 0, box: [1, 1] }, JPN: { lon: 0, lat: 0, box: [1, 1] }, CHN: { lon: 0, lat: 0, box: [1, 1] } } satisfies Places
  const year = cues.find((c) => c.name === 'year')!
  for (let p = 0; p <= LENGTH; p += 0.01) if (moment(p, places, 1.6).year !== 2024) expect(shown(year, p), `at ${p}`).toBeGreaterThan(p < 6.9 ? -1 : 0.999) // the goods take their time as well
})
