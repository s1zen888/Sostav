import { Vector3 } from 'three'
import { expect, test } from 'vitest'
import { deepest, landSizes } from '../src/world/places'

const R3 = Math.sqrt(3)
const patch = (cx: number, n: number) =>
  Array.from({ length: n * n }, (_, k) => new Vector3(cx + (k % n) * R3 + (Math.floor(k / n) % 2) * (R3 / 2), 100, Math.floor(k / n) * 1.5))

test('cells of one piece of land share its size, a lone island stays alone', () => {
  const cells = [...patch(0, 6), ...patch(40, 3), new Vector3(90, 100, 0)]
  const sizes = Array.from(landSizes(cells, cells.map(() => 1)))
  expect(new Set(sizes.slice(0, 36))).toEqual(new Set([36]))
  expect(new Set(sizes.slice(36, 45))).toEqual(new Set([9]))
  expect(sizes[45]).toBe(1)
})

test('land joins across the edges of the search grid', () => {
  const row = Array.from({ length: 500 }, (_, k) => new Vector3(k * R3 - 400, 100, -0.01))
  expect(new Set(landSizes(row, row.map(() => 1)))).toEqual(new Set([500]))
})

test('the opening item is surrounded by its own kind on every side', () => {
  const field = patch(0, 15)
  const mine = field.map((p) => p.z > 4)
  const at = field[deepest(field, mine)]!
  const other = Math.min(...field.filter((_, k) => !mine[k]).map((p) => p.distanceTo(at)))
  const edge = Math.min(at.x, 14 * R3 - at.x, 21 - at.z)
  expect(Math.min(other, edge)).toBeGreaterThan(6)
})
