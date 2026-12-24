import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { beforeAll, expect, test, vi } from 'vitest'
import { loadMeta, loadPartners, type Meta, type Partner } from '../src/data/load'
import { R, RAISED_ALTITUDE } from '../src/world/globe'
import { along, bearing, FLOW, itemsOf, labels, path, routes, spread } from '../src/world/flows'

let meta: Meta
beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(`public/${url.slice(2)}`)))
  meta = await loadMeta()
})
const index = (iso3: string) => meta.countries.findIndex((c) => c.iso3 === iso3 && c.slot)

test('240 items are dealt to the partners by their sums, and inside a partner by its goods', async () => {
  for (const iso3 of ['UZB', 'USA', 'FJI', 'AGO'])
    for (const direction of ['sells', 'buys'] as const) {
      const partners = (await loadPartners(iso3)).of(direction, 2024)
      const all = routes(partners, meta)
      const items = itemsOf(all)
      expect(items.reduce((a, b) => a + b.length, 0)).toBe(FLOW)
      const sum = all.reduce((a, b) => a + b.share, 0)
      items.forEach((list, k) => {
        expect(Math.abs(list.length - (all[k]!.share / sum) * FLOW)).toBeLessThan(1)
        const mix = all[k]!.mix
        const total = mix.reduce((a, b) => a + b, 0)
        for (let g = 0; g < 22; g++) expect(Math.abs(list.filter((x) => x === g).length - (mix[g]! / total) * list.length)).toBeLessThan(1)
      })
    }
})

test('a partner without a place on the map has no route', () => {
  const partner = (who: number, share: number): Partner => ({ who, share, mix: new Uint8Array(22).fill(1) })
  const nowhere = meta.countries.findIndex((c) => !c.slot)
  const all = routes([partner(index('CHN'), 0.4), partner(nowhere, 0.3), partner(index('RUS'), 0.1)], meta)
  expect(all.map((r) => meta.countries[r.who]!.iso3)).toEqual(['CHN', 'RUS'])
  expect(all[0]!.share).toBe(0.4) // of everything sold, not of what is drawn
  expect(itemsOf([])).toEqual([])
})

test('no route enters the planet', () => {
  for (const box of [[1, 0.4], [0.2, 1], [1, 1]] as const)
    for (let angle = 0; angle < 360; angle += 15) {
      for (const direction of ['sells', 'buys'] as const) {
        const way = path(new Vector3(-20, R + RAISED_ALTITUDE, 12), angle, box, direction)
        for (let t = 0; t <= 1; t += 0.02) expect(along(way, t).length()).toBeGreaterThanOrEqual(R + 7)
      }
    }
})

test('what is sold leaves the country, what is bought comes to it', () => {
  const item = new Vector3(3, R + RAISED_ALTITUDE, -4)
  const [out, back] = (['sells', 'buys'] as const).map((d) => path(item, 45, [1, 1], d))
  expect(along(out!, 0).distanceTo(item)).toBeLessThan(1e-9)
  expect(along(out!, 1).distanceTo(item)).toBeGreaterThan(20)
  expect(along(back!, 1).distanceTo(item)).toBeLessThan(1e-9)
  expect(along(back!, 0).distanceTo(along(out!, 1))).toBeLessThan(1e-9)
})

test('directions are the real ones', () => {
  const at = (iso3: string) => meta.countries[index(iso3)]!.slot!
  expect(bearing(at('AGO'), at('BRA'))).toBeGreaterThan(150) // west
  expect(bearing(at('AGO'), at('BRA'))).toBeLessThan(210)
  expect(bearing(at('ESP'), at('GBR'))).toBeGreaterThan(75) // north
  expect(bearing(at('ESP'), at('GBR'))).toBeLessThan(105)
  expect(bearing({ lon: 0, lat: 0 }, { lon: 90, lat: 0 })).toBeCloseTo(0)
})

test('ends are moved apart and out of the places where the words stand', () => {
  const europe = [100, 101, 102, 103, 104, 105, 180, 185, 190, 270, 0, 5]
  const out = spread(europe, 15, [{ at: 180, half: 38 }])
  expect(out).toHaveLength(12)
  const away = (a: number, b: number) => Math.abs(((((a - b + 180) % 360) + 360) % 360) - 180)
  out.forEach((a, k) => {
    expect(away(a, 180)).toBeGreaterThanOrEqual(37.9)
    out.forEach((b, n) => n > k && expect(away(a, b)).toBeGreaterThan(13))
  })
  expect(away(spread([30], 15, [])[0]!, 30)).toBeLessThan(1e-6)
  // Twelve neighbours in one narrow opening still end at twelve different places.
  const tight = spread(europe.map((_, k) => 60 + k), 15, [{ at: 180, half: 40 }, { at: 0, half: 40 }]).sort((a, b) => a - b)
  tight.slice(1).forEach((a, k) => expect(a - tight[k]!).toBeGreaterThan(6))
})

test('labels cover neither each other, nor the words, nor the goods; the smaller partner gives way', () => {
  const free = { left: 0, top: 50, right: 800, bottom: 500 }
  const words = { left: 0, top: 150, right: 300, bottom: 400 }
  const land = Array.from({ length: 400 }, (_, k) => [420 + (k % 20) * 6, 180 + Math.floor(k / 20) * 6]).flat()
  const wanted = Array.from({ length: 12 }, (_, k) => {
    const a = (k / 12) * Math.PI * 2
    return { x: 480 + Math.cos(a) * 75, y: 240 + Math.sin(a) * 75, width: 120, out: [Math.cos(a), Math.sin(a)] as [number, number] }
  })
  const placed = labels(wanted, 20, free, [words], { land, threads: [] }, 5)
  const shown = placed.flatMap((p) => (p ? [{ left: p.x, top: p.y, right: p.x + 120, bottom: p.y + 20 }] : []))
  expect(placed[0]).not.toBeNull()
  expect(shown.length).toBeGreaterThan(9)
  type Box = (typeof shown)[number]
  const hits = (a: Box, b: Box) => a.left < b.right - 0.1 && b.left < a.right - 0.1 && a.top < b.bottom - 0.1 && b.top < a.bottom - 0.1
  shown.forEach((a, k) => {
    expect(hits(a, words)).toBe(false)
    shown.forEach((b, n) => n > k && expect(hits(a, b)).toBe(false))
    for (let n = 0; n < land.length; n += 2) expect(hits(a, { left: land[n]! - 5, right: land[n]! + 5, top: land[n + 1]! - 5, bottom: land[n + 1]! + 5 })).toBe(false)
    expect(a.left).toBeGreaterThanOrEqual(0)
    expect(a.right).toBeLessThanOrEqual(800)
    expect(a.top).toBeGreaterThanOrEqual(50)
    expect(a.bottom).toBeLessThanOrEqual(500)
  })
})

test('the three main partners are named even over the goods that fly by, but never over the land', () => {
  const free = { left: 0, top: 0, right: 600, bottom: 400 }
  const everywhere = Array.from({ length: 60 * 40 }, (_, k) => [(k % 60) * 10, Math.floor(k / 60) * 10]).flat()
  const wanted = Array.from({ length: 5 }, (_, k) => ({ x: 100 + k * 90, y: 200, width: 60, out: [0, -1] as [number, number] }))
  expect(labels(wanted, 20, free, [], { land: [], threads: everywhere }, 5).map((p) => p !== null)).toEqual([true, true, true, false, false])
  expect(labels(wanted, 20, free, [], { land: everywhere, threads: [] }, 5).every((p) => p === null)).toBe(true)
})

test('a label may be allowed to go further out', () => {
  const end = [{ x: 500, y: 500, width: 80, out: [0, 1] as const }]
  const free = { left: 0, right: 1000, top: 0, bottom: 1000 }
  const land = Array.from({ length: 200 * 40 }, (_, n) => [400 + (n % 200), 400 + Math.floor(n / 200) * 5]).flat() // down to y = 600
  expect(labels(end, 20, free, [], { land, threads: [] }, 4)).toEqual([null])
  expect(labels(end, 20, free, [], { land, threads: [] }, 4, 20)[0]!.y).toBeGreaterThan(600)
})
