import { expect, test } from 'vitest'
import { allocate, bend, EMPTY, strata } from '../src/world/allocate'

test('shares become whole items, largest remainder first', () => {
  expect(allocate([50, 30, 20], 10)).toEqual([5, 3, 2])
  expect(allocate([1, 1, 1], 10)).toEqual([4, 3, 3])
  expect(allocate([0, 0], 5)).toEqual([0, 0])
  expect(allocate([700, 299.6, 0.4], 1000)).toEqual([700, 300, 0])
})

test('goods lie in layers from north to south in the given order', () => {
  const north = [3, 9, 1, 7, 5, 8, 2, 6, 4, 0]
  const groups = strata([1, 5, 0, 4], north, Uint8Array.of(1, 3, 0, 2))
  const down = north.map((y, n) => ({ y, g: groups[n] })).sort((a, b) => b.y - a.y).map((p) => p.g)
  expect(down).toEqual([1, 1, 1, 1, 1, 3, 3, 3, 3, 0])
})

test('a country that sells nothing stays empty', () => {
  expect(Array.from(strata([0, 0], [1, 2, 3], Uint8Array.of(0, 1)))).toEqual([EMPTY, EMPTY, EMPTY])
})

test('layers bend by at most the given amount', () => {
  for (let n = 0; n < 500; n++) expect(Math.abs(bend(n * 0.37, n * 0.11))).toBeLessThanOrEqual(1)
})
