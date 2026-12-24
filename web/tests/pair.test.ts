import { expect, test } from 'vitest'
import { Vector3 } from 'three'
import { arc, RAISED_HALF } from '../src/world/globe'
import { look, seats, type Box } from '../src/world/pair'

/** Always the same row of numbers between 0 and 1. */
function dice(seed: number): () => number {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}

const roll = dice(7)
const box = (): Box => (roll() < 0.5 ? [1, 0.15 + roll() * 0.85] : [0.15 + roll() * 0.85, 1])
const pairs = Array.from({ length: 200 }, () => [box(), box()] as const)

for (const [name, aspect] of [['16:9', 16 / 9], ['4:3', 4 / 3], ['21:9', 21 / 9], ['9:19', 9 / 19], ['3:4', 3 / 4]] as const)
  test(`any two countries fit on a ${name} screen and do not touch`, () => {
    for (const [a, b] of pairs) {
      const s = seats(a, b, aspect)
      const { screen } = look(aspect, s.zoom)
      const frame = (at: { x: number; z: number }, [w, t]: Box) => {
        const all = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => screen(at.x + x! * w * RAISED_HALF, at.z + z! * t * RAISED_HALF))
        return { left: Math.min(...all.map((p) => p[0])) + s.shift[0], right: Math.max(...all.map((p) => p[0])) + s.shift[0], top: Math.min(...all.map((p) => p[1])) + s.shift[1], bottom: Math.max(...all.map((p) => p[1])) + s.shift[1] }
      }
      const [p, q] = [frame(s.first, a), frame(s.second, b)]
      // Their middles stand level, or right under each other.
      const [m, n] = [screen(s.first.x, s.first.z), screen(s.second.x, s.second.z)]
      expect(Math.abs(aspect > 1 ? m[1] - n[1] : m[0] - n[0])).toBeLessThan(1e-6)
      for (const f of [p, q]) {
        expect(f.left).toBeGreaterThan(0.02)
        expect(f.right).toBeLessThan(0.98)
        expect(f.top).toBeGreaterThan(0.2)
        expect(f.bottom).toBeLessThan(0.81)
      }
      if (aspect > 1) {
        expect(q.left - p.right).toBeGreaterThan(0)
        expect(s.second.x - s.first.x - (a[0] + b[0]) * RAISED_HALF).toBeGreaterThanOrEqual(4)
        expect(p.right).toBeLessThan(0.5)
        expect(q.left).toBeGreaterThan(0.5)
      } else {
        expect(q.top - p.bottom).toBeGreaterThan(0.12) // the words about the second country stand there
        expect(s.second.z - s.first.z - (a[1] + b[1]) * RAISED_HALF).toBeGreaterThanOrEqual(4)
        expect(s.band[0]).toBeCloseTo(p.bottom, 5)
        expect(s.band[1]).toBeCloseTo(q.top, 5)
      }
      // As large as they fit: neither is lost in the emptiness.
      expect(Math.max(p.right - p.left, q.right - q.left, p.bottom - p.top, q.bottom - q.top)).toBeGreaterThan(0.17)
    }
  })

test('the way from one place to another goes around the planet, not through it', () => {
  const [a, b] = [new Vector3(0, 109, 0), new Vector3(-101, 0, 0)]
  const at = (t: number) => arc(a, b, t, new Vector3())
  expect(at(0).distanceTo(a)).toBeLessThan(1e-9)
  expect(at(1).distanceTo(b)).toBeLessThan(1e-9)
  expect(at(0.5).length()).toBeCloseTo(105, 6)
  expect(at(0.5).x).toBeCloseTo(-at(0.5).y, 6)
  // The result may be put into one of the ends.
  const c = a.clone()
  expect(arc(c, b, 0.3, c).distanceTo(at(0.3))).toBeLessThan(1e-9)
})
