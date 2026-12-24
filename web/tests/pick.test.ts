import { readFileSync } from 'node:fs'
import { Ray, Vector3 } from 'three'
import { beforeAll, expect, test, vi } from 'vitest'
import { loadCells, loadHex, type Cells } from '../src/data/load'
import { itemAt, Picker } from '../src/view/pick'
import { direction, KM, R } from '../src/world/globe'

let cells: Cells
let radii: Float32Array
beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(`public/${url.slice(2)}`)))
  cells = await loadCells(4)
  const hex = await loadHex(4)
  radii = Float32Array.from({ length: cells.count }, (_, n) => (hex[n * 2 + 1]! / 255) * 40 * KM)
})

const at = (n: number) => direction(cells.lon[n]!, cells.lat[n]!)
const above = (n: number, height = 300) => {
  const d = at(n)
  return new Ray(d.clone().multiplyScalar(R + height), d.clone().negate())
}

test('a ray into the middle of a cell finds that very cell', () => {
  const picker = new Picker(cells, new Float32Array(cells.count).fill(2), radii)
  for (let k = 0; k < 500; k++) {
    const n = (k * 7919) % cells.count
    expect(picker.cell(above(n))).toBe(n)
  }
})

test('cells near the poles and at the edge of the map are found', () => {
  const picker = new Picker(cells, new Float32Array(cells.count), radii)
  const all = Array.from({ length: cells.count }, (_, n) => n)
  const north = [...all].sort((a, b) => cells.lat[b]! - cells.lat[a]!).slice(0, 20)
  const edge = [...all].sort((a, b) => Math.abs(cells.lon[b]!) - Math.abs(cells.lon[a]!)).slice(0, 40)
  for (const n of [...north, ...edge]) expect(picker.cell(above(n))).toBe(n)
})

test('a ray past the planet or into the sea finds nothing', () => {
  const picker = new Picker(cells, new Float32Array(cells.count).fill(2), radii)
  expect(picker.cell(new Ray(new Vector3(0, 0, 400), new Vector3(1, 0, 0)))).toBeNull()
  expect(picker.cell(new Ray(new Vector3(300, 0, 0), new Vector3(1, 0, 0)))).toBeNull()
  const pacific = direction(-140, -30)
  expect(picker.cell(new Ray(pacific.clone().multiplyScalar(300), pacific.clone().negate()))).toBeNull()
})

test('a slanting ray stops at a high terrace, not at the ground behind it', () => {
  // A wall of high land around 10° E stands before the low land further east.
  const lifts = Float32Array.from({ length: cells.count }, (_, n) => (Math.abs(cells.lon[n]! - 10) < 1 && Math.abs(cells.lat[n]! - 15) < 6 ? 7 : 0.2))
  const picker = new Picker(cells, lifts, radii)
  const goal = direction(12.5, 15).multiplyScalar(R + 0.2)
  const eye = direction(-8, 15).multiplyScalar(R + 13)
  const ray = new Ray(eye, goal.clone().sub(eye).normalize())
  const hit = picker.cell(ray)!
  expect(lifts[hit]).toBe(7)
  picker.lifts = new Float32Array(cells.count).fill(0.2)
  const low = picker.cell(ray)!
  expect(Math.abs(cells.lon[low]! - 12.5)).toBeLessThan(1) // the goods stand above the ground, so the hit is a little nearer
})

test('a thousand questions take less than 20 ms', () => {
  const picker = new Picker(cells, Float32Array.from({ length: cells.count }, (_, n) => (n * 0.37) % 7), radii)
  const rays = Array.from({ length: 1000 }, (_, k) => {
    const eye = new Vector3(0, 0, 480)
    return new Ray(eye, new Vector3(Math.cos(k) * 0.21 * Math.sqrt(k / 1000), Math.sin(k) * 0.21 * Math.sqrt(k / 1000), -1).normalize())
  })
  const once = () => {
    const from = performance.now()
    for (const r of rays) picker.cell(r)
    return performance.now() - from
  }
  expect(Math.min(once(), once(), once(), once())).toBeLessThan(20)
})

test('the item under the pointer', () => {
  const items = Array.from({ length: 100 }, (_, n) => ({ raised: new Vector3((n % 10) * 1.7, 0, Math.floor(n / 10) * 1.7) }))
  const plate = { items, itemRadius: 1, height: 109 }
  const down = (x: number, z: number) => new Ray(new Vector3(x, 200, z), new Vector3(0, -1, 0))
  expect(itemAt(down(1.8, 3.3), plate)).toBe(21)
  expect(itemAt(down(-4, 0), plate)).toBeNull()
  expect(itemAt(new Ray(new Vector3(0, 200, 0), new Vector3(0, 1, 0)), plate)).toBeNull()
})
