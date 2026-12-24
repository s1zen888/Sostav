import { readFileSync, statSync } from 'node:fs'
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
  const [now, then] = await Promise.all([loadComp(meta, 'sells', 2024), loadComp(meta, 'sells', 1995)])
  const uz = meta.countries.findIndex((c) => c.iso3 === 'UZB')
  expect(now.of(uz)).toHaveLength(22)
  expect(now.of(uz).reduce((a, b) => a + b, 0)).toBeGreaterThan(1000) // millions of dollars
  expect(then.of(uz)).not.toEqual(now.of(uz))
  await expect(loadComp(meta, 'sells', 1980)).rejects.toThrow('1980')
})

test('Angola sells 772 thousandths of oil in 2024', async () => {
  const values = (await loadComp(meta, 'sells', 2024)).of(meta.countries.findIndex((c) => c.iso3 === 'AGO'))
  const oil = values[meta.groups.findIndex((g) => g.id === 'oil')]!
  expect(Math.round((oil / values.reduce((a, b) => a + b, 0)) * 1000)).toBe(772)
})

test('everything the first scene needs fits the limits even without compression by the host', () => {
  const size = (path: string) => statSync(new URL(path, root)).size
  const common = ['meta.json', 'comp/sells-2024.bin', 'order.bin', 'pop.bin', 'slots/AGO.bin'].map((f) => size(`data/${f}`))
  const models = ['planet', 'country', 'oil'].map((f) => size(`models/${f}.glb`))
  const fonts = ['SofiaSans.woff2', 'SofiaSansExtraCondensed.woff2'].map((f) => size(`fonts/${f}`))
  const sum = [...common, ...models, ...fonts].reduce((a, b) => a + b, 0) + 280 * 1024 // code
  const land = (res: 3 | 4) => ['cells', 'hex', 'land'].reduce((a, f) => a + size(`data/${f}-${res}.bin`), size('data/sea.bin'))
  expect(sum + land(4)).toBeLessThan(2.5e6)
  expect(sum + land(3)).toBeLessThan(1.8e6)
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
