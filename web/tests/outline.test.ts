import { readFileSync } from 'node:fs'
import { beforeAll, expect, test, vi } from 'vitest'
import { BORDER, COAST, loadMeta, type Land } from '../src/data/load'
import { KM } from '../src/world/globe'
import { Ground } from '../src/world/ground'
import { outline, roomFor } from '../src/world/outline'

let ground: Ground
beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(`public/${url.slice(2)}`)))
  ground = await Ground.load(3, await loadMeta())
})

const area = ({ first, x, y }: Land) => {
  let sum = 0
  for (let r = 0; r + 1 < first.length; r++)
    for (let k = first[r]!, j = first[r + 1]! - 1; k < first[r + 1]!; j = k++) sum += (x[j]! * y[k]! - x[k]! * y[j]!) / 2
  return sum * KM * KM
}

test('the triangles cover exactly the pieces of the land, none twice', () => {
  const { caps } = outline(ground.land, ground.radii)
  const at = caps.getAttribute('position').array
  const index = caps.getIndex()!.array
  let sum = 0
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3]
    const one = ((at[b]! - at[a]!) * (at[c + 2]! - at[a + 2]!) - (at[c]! - at[a]!) * (at[b + 2]! - at[a + 2]!)) / 2
    expect(one).toBeGreaterThan(-1e-6) // all face up
    sum += one
  }
  expect(sum / area(ground.land)).toBeCloseTo(1, 3)
})

test('every coast and border is one line, and a border knows the cell behind it', () => {
  const { lines } = outline(ground.land, ground.radii)
  const edges = lines.getAttribute('aEdge').array
  const kinds = ground.land.kind.reduce((n, k) => n + (k === COAST || k === BORDER || k === 5 ? 1 : 0), 0)
  expect(edges.length / 4).toBe(kinds)
  for (let e = 0; e < edges.length; e += 4) expect(edges[e + 1]! >= 0).toBe(edges[e + 2] !== COAST)
})

test('lines stay full where a plain border runs and get thinner among fjords', () => {
  const room = roomFor(ground.land, ground.radii)
  const near = (lon: number, lat: number) => {
    let [best, least] = [0, Infinity]
    for (let n = 0; n < ground.count; n++) {
      const d = Math.hypot((ground.cells.lon[n]! - lon) * Math.cos((lat * Math.PI) / 180), ground.cells.lat[n]! - lat)
      if (d < least) [best, least] = [n, d]
    }
    return room[best]!
  }
  expect(near(-105, 49)).toBe(1)
  expect(Math.min(...room)).toBeLessThan(0.45)
  expect(near(-74, -50)).toBeLessThan(0.8)
})
