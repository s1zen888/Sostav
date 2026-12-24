import { Vector3 } from 'three'
import { expect, test } from 'vitest'
import { deepest } from '../src/world/places'

const R3 = Math.sqrt(3)
const patch = (cx: number, n: number) =>
  Array.from({ length: n * n }, (_, k) => new Vector3(cx + (k % n) * R3 + (Math.floor(k / n) % 2) * (R3 / 2), 100, Math.floor(k / n) * 1.5))

test('the opening item is surrounded by its own kind on every side', () => {
  const field = patch(0, 15)
  const mine = field.map((p) => p.z > 4)
  const at = field[deepest(field, mine)]!
  const other = Math.min(...field.filter((_, k) => !mine[k]).map((p) => p.distanceTo(at)))
  const edge = Math.min(at.x, 14 * R3 - at.x, 21 - at.z)
  expect(Math.min(other, edge)).toBeGreaterThan(6)
})
