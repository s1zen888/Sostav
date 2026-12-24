import { expect, test } from 'vitest'
import { fill, HOLE, southward, strata } from '../src/world/allocate'
import { Turnover } from '../src/world/turnover'

const N = 1000
let seed = 11
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const groups = (kinds = 5) => Uint8Array.from({ length: N }, () => Math.floor(random() * kinds))
const delays = () => Float32Array.from({ length: N }, () => random() * 0.9)
const cells = Array.from({ length: N }, (_, n) => n)

test('every cell shows exactly one item at any moment, whatever interrupts the change', () => {
  const t = new Turnover(groups())
  let now = 0
  let last = groups()
  for (let k = 0; k < 200; k++) {
    const before = cells.map((n) => t.at(n, now))
    last = groups()
    t.retarget(last, delays(), now)
    // At the very turning point an item has no size, so there it may be replaced unseen.
    const jumped = cells.filter((n) => {
      const [was, is] = [before[n]!, t.at(n, now)]
      return (was.size > 1e-6 && is.group !== was.group) || Math.abs(is.size - was.size) > 1e-6
    })
    expect(jumped).toEqual([])
    now += random() * 0.7
    expect(cells.map((n) => t.at(n, now)).filter(({ group, size }) => !(group < 5 && size >= 0 && size <= 1))).toEqual([])
  }
  cells.forEach((n) => expect(t.at(n, now + 1.8)).toEqual({ group: last[n], size: 1 }))
})

test('size never jumps', () => {
  const t = new Turnover(groups())
  let was = cells.map(() => 1)
  for (let ms = 0; ms < 3000; ms++) {
    if (ms % 370 === 0) t.retarget(groups(), delays(), ms / 1000)
    const now = cells.map((n) => t.at(n, ms / 1000).size)
    now.forEach((s, n) => { if (Math.abs(s - was[n]!) >= 0.02) throw new Error(`cell ${n} jumped from ${was[n]} to ${s} at ${ms} ms`) })
    was = now
  }
})

test('after the longest change everything rests at the target', () => {
  const [from, to] = [groups(), groups()]
  const t = new Turnover(from)
  t.retarget(to, new Float32Array(N).fill(0.9), 10)
  expect(t.end).toBeCloseTo(11.8)
  cells.forEach((n) => expect(t.at(n, 11.8)).toEqual({ group: to[n], size: 1 }))
})

test('unchanged cells do not move', () => {
  const from = groups()
  const to = from.map((g, n) => (n % 3 ? g : (g + 1) % 5))
  const t = new Turnover(from)
  t.retarget(to, delays(), 0)
  for (let s = 0; s < 2; s += 0.05) expect(cells.filter((n) => n % 3 && (t.at(n, s).group !== from[n] || t.at(n, s).size !== 1))).toEqual([])
})

test('a change that is called off turns back instead of finishing', () => {
  const t = new Turnover(Uint8Array.of(1, 1))
  t.retarget(Uint8Array.of(2, 2), Float32Array.of(0, 0.9), 0)
  t.retarget(Uint8Array.of(1, 1), Float32Array.of(0, 0), 0.2)
  expect(t.at(0, 0.21).group).toBe(1)
  expect(t.at(0, 0.21).size).toBeGreaterThan(t.at(0, 0.2).size)
  expect(t.at(1, 0.95)).toEqual({ group: 1, size: 1 })
})

test('years that follow each other quickly do not hold back the far cells for ever', () => {
  const t = new Turnover(new Uint8Array(1))
  for (let k = 1; k <= 6; k++) t.retarget(Uint8Array.of(k), Float32Array.of(0.9), k * 0.5)
  expect(t.at(0, 3).group).not.toBe(0)
})

test('the same state looks the same however you got there', () => {
  const north = Float32Array.from({ length: N }, random)
  const order = Uint8Array.of(3, 0, 4, 1, 2)
  const year = (k: number) => strata([1 + k, 5, 2 * k, 4, 0.3], north, order)
  const reach = (...years: number[]) => {
    const t = new Turnover(year(years[0]!))
    years.slice(1).forEach((y, k) => t.retarget(year(y), delays(), k * 0.3))
    return cells.map((n) => t.at(n, 100).group)
  }
  expect(reach(1, 9)).toEqual(reach(5, 9))
  expect(reach(1, 9)).toEqual(reach(4, 9, 2, 7, 9))
})

test('layers follow the given order, and only their borders move', () => {
  const north = Array.from({ length: 100 }, (_, n) => 100 - n)
  const order = Uint8Array.of(2, 0, 1)
  expect(Array.from(strata([20, 30, 50], north, order))).toEqual([...Array(50).fill(2), ...Array(20).fill(0), ...Array(30).fill(1)])
  expect(Array.from(strata([60, 30, 10], north, order)).slice(0, 12)).toEqual([...Array(10).fill(2), 0, 0])
  const out = new Uint8Array(100)
  fill([20, 30, 50], southward(north), order, out)
  expect(out).toEqual(strata([20, 30, 50], north, order))
})

test('an item replaced by the same one leaves and comes back', () => {
  const t = new Turnover(Uint8Array.of(3, 3))
  t.retarget(Uint8Array.of(3, 3), Float32Array.of(0.2, 0.2), 0, Uint8Array.of(1, 0))
  expect(t.at(0, 0.1)).toEqual({ group: 3, size: 1 })
  expect(t.at(0, 0.65).size).toBeCloseTo(0)
  expect(t.at(1, 0.65)).toEqual({ group: 3, size: 1 })
  expect(t.at(0, 1.2)).toEqual({ group: 3, size: 1 })
  expect(t.end).toBeCloseTo(1.1)
})

test('the ground goes after the last item and comes before the next one, without a jump', () => {
  const t = new Turnover(new Uint8Array(N))
  const holes = () => groups().map((g) => (g < 2 ? HOLE : g))
  let was = cells.map(() => 1)
  for (let ms = 0; ms < 3000; ms++) {
    if (ms % 370 === 0) t.retarget(holes(), delays(), ms / 1000, groups(2))
    cells.forEach((n) => {
      const ground = t.groundAt(n, ms / 1000)
      if (Math.abs(ground - was[n]!) >= 0.02) throw new Error(`cell ${n} jumped from ${was[n]} to ${ground} at ${ms} ms`)
      if (t.groupAt(n, ms / 1000) !== HOLE && ground !== 1) throw new Error(`an item without ground in cell ${n} at ${ms} ms`)
      was[n] = ground
    })
  }
  cells.forEach((n) => expect(t.groundAt(n, 100)).toBe(t.to[n] === HOLE ? 0 : 1))
})
