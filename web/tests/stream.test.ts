import { readFileSync } from 'node:fs'
import { beforeAll, expect, test, vi } from 'vitest'
import { loadComp, loadMeta, loadOrder, loadPartners, loadSlots, type Meta, type Partner } from '../src/data/load'
import { allocate } from '../src/world/allocate'
import { lay } from '../src/world/country'
import { along } from '../src/world/flows'
import { R, RAISED_ALTITUDE } from '../src/world/globe'
import { passage, STREAM, visitors, type Plate } from '../src/world/stream'

let meta: Meta
let [from, to]: Plate[] = []
let seller: Partner
const FLOOR = R + RAISED_ALTITUDE

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(`public/${url.replace(/^\.?\//, '')}`)))
  meta = await loadMeta()
  const orders = await loadOrder(meta)
  const plate = async (iso3: string, direction: 'sells' | 'buys'): Promise<Plate> => {
    const country = meta.countries.findIndex((c) => c.iso3 === iso3 && c.slot)
    const [comp, xy] = await Promise.all([loadComp(meta, direction, 2024), loadSlots(iso3)])
    return { items: lay(comp.of(country), xy, orders.of(direction, country)), xy, slot: meta.countries[country]!.slot! }
  }
  ;[from, to] = await Promise.all([plate('VNM', 'sells'), plate('JPN', 'buys')])
  const vietnam = meta.countries.findIndex((c) => c.iso3 === 'VNM' && c.slot)
  seller = (await loadPartners('JPN')).of('buys', 2024).find((p) => p.who === vietnam)!
})

const count = (list: ArrayLike<number>) => {
  const out = new Array<number>(22).fill(0)
  Array.from(list, (g) => out[g]!++)
  return out
}

test('goods from Vietnam take up 37 places in Japan, each among goods of its own kind', () => {
  const seats = visitors(to!, seller)
  const taken = Array.from(seats.keys()).filter((n) => seats[n])
  expect(taken).toHaveLength(37)
  expect(count(taken.map((n) => to!.items[n]!))).toEqual(allocate([...seller.mix], 37))
})

test('what flies is what Vietnam sells to Japan', () => {
  const { ways } = passage(from!, to!, visitors(to!, seller), seller.mix)
  expect(ways).toHaveLength(STREAM)
  expect(count(ways.map((w) => w.group))).toEqual(allocate([...seller.mix], STREAM))
})

test('no way leads through a plate or far out into space', () => {
  for (const { way } of passage(from!, to!, visitors(to!, seller), seller.mix).ways)
    for (let t = 0; t <= 1; t += 0.02) {
      const high = along(way, t).length()
      expect(high).toBeGreaterThan(FLOOR - 0.01)
      expect(high).toBeLessThan(FLOOR + 45)
    }
})
