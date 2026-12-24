import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { beforeAll, expect, test, vi } from 'vitest'
import { loadComp, loadMeta, loadOrder, loadPop, loadSlots, rowOf, type Meta } from '../src/data/load'
import { EMPTY, HOLE } from '../src/world/allocate'
import { Country, ITEMS, lay } from '../src/world/country'
import { Ground, type Orders, type People } from '../src/world/ground'
import { prism } from '../src/world/prism'

let meta: Meta
let orders: Orders
let people: People
let ground: Ground
beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(`public/${url.slice(2)}`)))
  meta = await loadMeta()
  ;[orders, people, ground] = await Promise.all([loadOrder(meta), loadPop(meta), Ground.load(4, meta)])
})

const tile = prism(-1, 0, '#808080', 0, 0.8)
const rig = () => new Country(meta.groups.map(() => prism(0, 1, '#808080', 0, 0.5)), tile)
const drawn = (c: Country) => c.object.children.slice(0, 22).reduce((a, m) => a + (m as unknown as { count: number }).count, 0)

async function goods(iso3: string, direction: 'sells' | 'buys', year: number) {
  const country = meta.countries.findIndex((c) => c.iso3 === iso3 && c.slot)
  const [comp, xy] = await Promise.all([loadComp(meta, direction, year), loadSlots(iso3)])
  const groups = ground.groups(comp, orders, direction, year)
  const lifts = ground.lifts(comp, people, year)
  return {
    place: { country, slot: meta.countries[country]!.slot!, xy },
    goods: { items: lay(comp.of(rowOf(meta, country, year)), xy, orders.of(direction, country)), ...ground.homes(country, groups, lifts) },
  }
}

test('any country has exactly 1000 items', async () => {
  const places = meta.countries.map((c, n) => ({ c, n })).filter(({ c }) => c.slot)
  expect(places).toHaveLength(221)
  for (const direction of ['sells', 'buys'] as const)
    for (const year of [1995, 2024]) {
      const comp = await loadComp(meta, direction, year)
      for (const { c, n } of places) {
        const items = lay(comp.of(rowOf(meta, n, year)), await loadSlots(c.iso3), orders.of(direction, n))
        expect(items).toHaveLength(ITEMS)
        const trades = comp.of(rowOf(meta, n, year)).some((v) => v > 0)
        expect(items.filter((g) => g !== EMPTY)).toHaveLength(trades ? ITEMS : 0)
      }
    }
})

test('all of them are drawn, up on the plate, on the way and after a change of year', async () => {
  const c = rig()
  for (const iso3 of ['RUS', 'SGP', 'AGO']) {
    const now = await goods(iso3, 'sells', 2024)
    c.take(now.place, now.goods)
    for (const u of [0.5, 0.6, 0.7]) {
      c.update(u, new Vector3(0, 0, 400), 42, 0, 0.016)
      expect(drawn(c), `${iso3} at ${u}`).toBe(ITEMS)
    }
    c.change((await goods(iso3, 'buys', 1995)).goods, 10, 0.9)
    for (const t of [10, 10.4, 10.9, 12]) {
      c.update(0.5, new Vector3(0, 0, 400), 42, t, 0.016)
      expect(drawn(c), `${iso3} at ${t} s`).toBe(ITEMS)
    }
  }
})

test('a country without trade that year is a bare slab', async () => {
  const comp = await loadComp(meta, 'sells', 2024)
  const none = { of: () => comp.of(0).map(() => 0) }
  const xy = await loadSlots('AGO')
  const country = meta.countries.findIndex((c) => c.iso3 === 'AGO')
  const c = rig()
  const items = lay(none.of(), xy, orders.of('sells', country))
  c.take({ country, slot: meta.countries[country]!.slot!, xy }, { items, ...ground.homes(country, ground.groups(none, orders, 'sells', 2024), ground.lifts(none, people, 2024)) })
  c.update(0.5, new Vector3(0, 0, 400), 42, 0, 0.016)
  expect(drawn(c)).toBe(0)
  expect((c.object.children[22] as unknown as { count: number }).count).toBe(ITEMS)
})

test('landed items lie where the planet shows the same goods', async () => {
  const { place, goods: g } = await goods('AGO', 'sells', 2024)
  const c = rig()
  c.take(place, g)
  const groups = c.items.map((_, n) => c.turnover.groupAt(n, 0))
  const seen = new Set<string>()
  c.items.forEach((it, n) => {
    if (!it.first) return
    const at = g.homes.findIndex((h) => Math.abs(h.turn - it.home.turn) < 1e-9 && Math.abs(h.radius - it.home.radius) < 1e-9 && Math.abs(h.lift - it.home.lift) < 1e-9 && g.homeGroups[g.homes.indexOf(h)] === groups[n])
    expect(at).toBeGreaterThanOrEqual(0)
    seen.add(it.home.dir.toArray().map((v) => v.toFixed(6)).join())
  })
  expect(seen.size).toBe(c.items.filter((i) => i.first).length)
})

test('going from country to country creates nothing new', async () => {
  const c = rig()
  const before = c.object.children.length
  for (const iso3 of ['VNM', 'CHL', 'FJI', 'USA']) {
    const next = await goods(iso3, 'sells', 2010)
    c.take(next.place, next.goods)
    c.update(0.5, new Vector3(0, 0, 400), 42, 0, 0.016)
  }
  expect(c.object.children).toHaveLength(before)
})

test('the group under the pointer lifts off softly, not with a jerk', async () => {
  const c = rig()
  const now = await goods('RUS', 'sells', 2024)
  c.take(now.place, now.goods)
  const height = () => {
    c.update(0.5, new Vector3(0, 0, 400), 42, 0, 1 / 60)
    const m = (c.object.children[c.focus ?? 0] as unknown as { instanceMatrix: { array: Float32Array } }).instanceMatrix.array
    return Math.hypot(m[12]!, m[13]!, m[14]!)
  }
  const group = now.goods.items[0]!
  c.focus = group
  const at = Array.from({ length: 60 }, height)
  const steps = at.slice(1).map((v, k) => Math.abs(v - at[k]!))
  expect(Math.max(...steps)).toBeGreaterThan(0)
  expect(steps[0]).toBeLessThan(Math.max(...steps) * 0.8)
  expect(steps.at(-1)).toBeLessThan(1e-3)
  expect(c.busy(0)).toBe(false)
})

test('a hole has neither goods nor ground, up on the plate and on the planet', async () => {
  const c = rig()
  const { place, goods: g } = await goods('KAZ', 'buys', 2024)
  c.take(place, g)
  const items = g.items.map((v, n) => (n % 4 ? v : HOLE))
  c.change({ ...g, items, homeGroups: g.homeGroups.map((v, n) => (n % 4 ? v : HOLE)) }, 0, 0.9)
  const slab = c.object.children[22] as unknown as { instanceMatrix: { array: Float32Array } }
  const width = (n: number) => Math.hypot(...slab.instanceMatrix.array.slice(n * 16, n * 16 + 3))
  for (const u of [0.5, 0.74]) {
    c.update(u, new Vector3(0, 0, 400), 42, 5, 0.016)
    expect(drawn(c)).toBe(750)
    expect(c.items.filter((it, n) => (u === 0.5 || it.first) && width(n) > 1e-3 === (items[n] === HOLE))).toEqual([])
  }
})
