import { readFileSync } from 'node:fs'
import { beforeAll, expect, test, vi } from 'vitest'
import { loadMeta, loadOrder, loadPartners, loadPop, rowOf, type Meta } from '../src/data/load'

const root = new URL('../public/', import.meta.url)
let meta: Meta
const at = (iso3: string) => meta.countries.findIndex((c) => c.iso3 === iso3 && c.slot)

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(new URL(url.replace(/^\.?\//, ''), root))))
  meta = await loadMeta()
})

test('Belgium in 1996 uses the shared row', () => {
  expect(meta.countries[rowOf(meta, at('BEL'), 1996)]!.code).toBe(58)
  expect(meta.countries[rowOf(meta, at('BEL'), 1998)]!.code).toBe(58)
  expect(meta.countries[rowOf(meta, at('BEL'), 2000)]!.code).toBe(56)
  expect(rowOf(meta, at('UZB'), 1996)).toBe(at('UZB'))
})

test('partners come largest first, without empty places', async () => {
  const p = await loadPartners('AGO')
  const buyers = p.of('sells', 2024)
  expect(buyers).toHaveLength(12)
  expect(meta.countries[buyers[0]!.who]!.iso3).toBe('CHN')
  buyers.slice(1).forEach((b, k) => expect(b.share).toBeLessThanOrEqual(buyers[k]!.share))
  expect(buyers[0]!.mix.reduce((a, b) => a + b, 0)).toBe(255)
  expect(p.of('buys', 2024)[0]!.who).not.toBe(0xffff)
  expect((await loadPartners('SSD')).of('sells', 1995).length).toBeGreaterThan(0) // together with Sudan
  expect((await loadPartners('ASM')).of('sells', 1995)).toEqual([])
})

test('layer order and population are addressed by country', async () => {
  const [order, pop] = await Promise.all([loadOrder(meta), loadPop(meta)])
  const oil = meta.groups.findIndex((g) => g.id === 'oil')
  expect(order.of('sells', at('AGO'))[0]).toBe(oil)
  expect(order.of('buys', at('AGO'))[0]).not.toBe(oil)
  expect(pop.of(at('CHN'), 2024)).toBeGreaterThan(1.3e9)
  expect(pop.of(at('CHN'), 1995)).toBeLessThan(1.3e9)
})
