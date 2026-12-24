import { expect, test } from 'vitest'
import { closeUp } from '../src/shot/camera'
import { LENGTH, moment, stillAt, SCENES, type Moment, type Places } from '../src/story/score'
import { START } from '../src/state/state'
import { apart } from '../src/view/view'

const places: Places = {
  AGO: { lon: 18.029, lat: -11.2496, box: [0.885, 1] },
  VNM: { lon: 105.885, lat: 15.9585, box: [0.463, 1] },
  JPN: { lon: 133.6202, lat: 35.1333, box: [0.92, 1] },
  CHN: { lon: 102.4222, lat: 36.7165, box: [1, 0.837] },
}
const WIDE = 16 / 9
const at = (p: number) => moment(p, places, WIDE)
const STEP = 0.001
const all = (from = 0, to = LENGTH): [number, Moment][] => Array.from({ length: Math.round((to - from) / STEP) + 1 }, (_, n) => [from + n * STEP, at(from + n * STEP)])
const risen = (m: Moment, iso3: string) => m.up.find((c) => c.country === iso3)?.rise ?? 0.74

test('the first six screens are the flight as it was', () => {
  for (const [p, m] of all(0, 6)) {
    expect(m.view).toEqual({ lon: places.AGO.lon, lat: places.AGO.lat, u: p / 6, zoom: 1, low: 0 })
    expect(m.up).toEqual([{ country: 'AGO', rise: p / 6, own: null }])
    expect(m.goods).toEqual({ year: 2024, direction: 'sells', what: null })
  }
})

test('nothing jumps', () => {
  let [, was] = all(6, 6)[0]!
  for (const [p, m] of all(6)) {
    expect(apart(m.view, was.view), `place at ${p}`).toBeLessThan(0.3)
    expect(Math.abs(m.view.u - was.view.u), `u at ${p}`).toBeLessThan(0.002)
    expect(Math.abs(m.view.low - was.view.low), `low at ${p}`).toBeLessThan(0.1)
    expect(Math.abs(m.view.zoom - was.view.zoom), `zoom at ${p}`).toBeLessThan(0.002)
    for (const c of ['VNM', 'JPN']) expect(Math.abs(risen(m, c) - risen(was, c)), `${c} at ${p}`).toBeLessThan(0.002)
    was = m
  }
})

test('every year is shown once, in order', () => {
  const years = all(7.7, 9.1).map(([, m]) => m.goods.year)
  expect([...new Set(years)]).toEqual(Array.from({ length: 30 }, (_, k) => 1995 + k))
  years.slice(1).forEach((y, k) => expect(y).toBeGreaterThanOrEqual(years[k]!))
})

test('two countries at most, and each shows its own side of the trade', () => {
  for (const [p, m] of all(6.001)) {
    expect(m.up.length, `at ${p}`).toBeLessThanOrEqual(2)
    for (const { country, own } of m.up) expect(own?.direction).toBe(country === 'VNM' ? 'sells' : 'buys')
  }
  expect(at(10.7).up.map((c) => c.country)).toEqual(['VNM', 'JPN'])
})

test('a raised country stands as close as on the map', () => {
  expect(at(8.4).view).toMatchObject({ u: 0.5, lon: places.VNM.lon, zoom: closeUp(places.VNM.box, WIDE) })
  expect(at(11.7).view).toMatchObject({ u: 0.5, lon: places.JPN.lon, zoom: closeUp(places.JPN.box, WIDE), low: 0 })
})

test('China is gone only in the sixth scene', () => {
  for (const [p, m] of all()) expect(m.goods.what?.who ?? null, `at ${p}`).toBe(m.scene === 6 ? 'CHN' : null)
})

test('the last moment is the map', () => {
  const { view, up, goods, stream } = at(LENGTH)
  expect(view).toMatchObject({ u: 1, zoom: 1, low: 0 })
  expect(up).toEqual([])
  expect(goods).toEqual({ year: START.year, direction: START.direction, what: null })
  expect(stream).toBe(false)
})

test('the scenes follow one another, and a still frame lies inside its own', () => {
  expect(SCENES).toHaveLength(7)
  SCENES.forEach(({ from, to, rest }, n) => {
    expect(from).toBe(n ? SCENES[n - 1]!.to : 0)
    expect(rest).toBeGreaterThanOrEqual(from)
    expect(rest).toBeLessThanOrEqual(to)
    expect(at(rest).scene).toBe(n + 1)
    if (n < 3) return
    const [a, b] = [at(rest - 0.05), at(Math.min(LENGTH, rest + 0.05))]
    expect(b).toEqual(a)
  })
  expect(SCENES.at(-1)!.to).toBe(LENGTH)
})

test('with less motion every scene is a still picture; the last two are seen from the same place', () => {
  const seen = new Set<string>()
  for (let p = 0; p <= LENGTH; p += 0.05) seen.add(JSON.stringify(moment(stillAt(p), places, 1.6).view))
  expect(seen.size).toBe(6)
  expect([moment(stillAt(7), places, 1.6).goods.year, moment(stillAt(9), places, 1.6).goods.year]).toEqual([1995, 2024])
})
