import { expect, test } from 'vitest'
import { fill, HOLE, southward } from '../src/world/allocate'
import { byRank, patches, pierce } from '../src/world/holes'

const N = 1000
let seed = 5
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const order = Uint8Array.from({ length: 22 }, (_, g) => g)
const north = Array.from({ length: N }, random)
const places = byRank(north.map((_, n) => n), (n) => patches((n % 32) / 3, Math.floor(n / 32) / 3, 0, n))

/** A country that has bought by random shares, and what it does not get. */
function country() {
  const raw = Array.from({ length: 22 }, () => (random() < 0.3 ? 0 : random() ** 3))
  const sum = raw.reduce((a, b) => a + b, 0)
  const bought = raw.map((v) => v / sum)
  const lost = bought.map((v) => v * (random() < 0.3 ? 0 : random()))
  const items = new Uint8Array(N)
  fill(bought, southward(north), order, items)
  return { items, lost }
}
const total = (list: ArrayLike<number>) => Array.from(list).reduce((a, b) => a + b, 0)
const count = (list: Uint8Array, g: number) => list.filter((v) => v === g).length

test('goods and holes make a thousand', () => {
  for (let k = 0; k < 30; k++) {
    const { items, lost } = country()
    const short = lost.map((v) => v * random())
    const [after, renewed] = [items.slice(), new Uint8Array(N)]
    pierce(after, places, lost, short, renewed)
    expect(after.filter((g) => g === HOLE || g < 22)).toHaveLength(N)
    expect(Math.abs(count(after, HOLE) - N * total(short))).toBeLessThanOrEqual(0.5 + 1e-9)
    expect(Math.abs(total(renewed) - N * (total(lost) - total(short)))).toBeLessThanOrEqual(0.5 + 1e-9)
    expect([...after].filter((g, n) => g !== items[n] && g !== HOLE)).toEqual([])
    expect([...renewed].filter((r, n) => r && after[n] === HOLE)).toEqual([])
  }
})

test('a hole opens only in the layer of what is missing', () => {
  const { items } = country()
  const lost = order.length && Array.from({ length: 22 }, (_, g) => (g === items[500] ? 0.01 : 0))
  const [after, renewed] = [items.slice(), new Uint8Array(N)]
  pierce(after, places, lost as number[], lost as number[], renewed)
  expect(count(after, HOLE)).toBe(10)
  after.forEach((g, n) => g === HOLE && expect(items[n]).toBe(items[500]))
  expect(total(renewed)).toBe(0)
})

test('more spare supply closes holes', () => {
  for (let k = 0; k < 30; k++) {
    const { items, lost } = country()
    const [few, many] = [0.9, 0.4].map((left) => {
      const after = items.slice()
      pierce(after, places, lost, lost.map((v) => v * left), new Uint8Array(N))
      return after
    }) as [Uint8Array, Uint8Array]
    // Whole items are shared out anew, so one or two of a group may go the other way.
    expect(many.filter((g, n) => g === HOLE && few[n] !== HOLE).length).toBeLessThanOrEqual(3)
    expect(count(many, HOLE)).toBeLessThan(count(few, HOLE))
  }
})

test('everything that is lost leaves nothing', () => {
  const { items } = country()
  const all = Array.from({ length: 22 }, (_, g) => count(items, g) / N)
  pierce(items, places, all, all, new Uint8Array(N))
  expect(count(items, HOLE)).toBe(N)
})

test('holes lie in patches', () => {
  const items = new Uint8Array(1024)
  const at = byRank([...items.keys()], (n) => patches((n % 32) / 3, Math.floor(n / 32) / 3, 0, n))
  pierce(items, at, [0.3], [0.3], new Uint8Array(1024))
  const pairs = [...items.keys()].filter((n) => n % 32 < 31 && items[n] === HOLE)
  const beside = pairs.filter((n) => items[n + 1] === HOLE).length / pairs.length
  expect(beside).toBeGreaterThan(0.65) // scattered at random it would be 0.3
})
