import { readFileSync } from 'node:fs'
import { beforeAll, expect, test, vi } from 'vitest'
import { loadCells, loadComp, loadMeta, loadSlots, NO_COUNTRY, type Meta } from '../src/data/load'

const root = new URL('../public/', import.meta.url)
let meta: Meta

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    const path = new URL(url.replace(/^\.?\//, ''), root)
    return new Response(readFileSync(path))
  })
  meta = await loadMeta()
})

test('meta has 30 years, 22 groups and named countries', () => {
  expect(meta.years).toHaveLength(30)
  expect(meta.groups).toHaveLength(22)
  expect(meta.countries.find((c) => c.iso3 === 'UZB')?.ru).toBe('Узбекистан')
})

test('composition is addressed by direction, year, country, group', async () => {
  const comp = await loadComp(meta)
  const uz = meta.countries.findIndex((c) => c.iso3 === 'UZB')
  const sells = comp.of('sells', 2024, uz)
  expect(sells).toHaveLength(22)
  expect(sells.reduce((a, b) => a + b, 0)).toBeGreaterThan(1000) // millions of dollars
  expect(comp.of('sells', 1995, uz)).not.toEqual(sells)
})

test.each([3, 4] as const)('cells at level %i lie on the globe and name real countries', async (res) => {
  const cells = await loadCells(res)
  expect(cells.count).toBeGreaterThan(res === 4 ? 70_000 : 9_000)
  for (let n = 0; n < cells.count; n++) {
    expect(Math.abs(cells.lat[n]!)).toBeLessThanOrEqual(90)
    expect(Math.abs(cells.lon[n]!)).toBeLessThanOrEqual(180)
    if (cells.country[n] !== NO_COUNTRY) expect(cells.country[n]).toBeLessThan(meta.countries.length)
  }
})

test('a country has 1000 places', async () => {
  const xy = await loadSlots('UZB')
  expect(xy).toHaveLength(2000)
  expect(Math.max(...xy)).toBeLessThanOrEqual(1)
})
