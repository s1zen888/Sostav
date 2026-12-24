import { expect, test } from 'vitest'
import { firstLevel, Governor, TOP } from '../src/engine/quality'

const run = (g: Governor, ms: number, frames: number) => {
  for (let k = 0; k < frames; k++) g.frame(ms)
}

test('a fast card keeps the best picture', () => {
  const g = new Governor(TOP)
  run(g, 8, 2000)
  expect(g.level).toBe(TOP)
})

test('a slow card steps down one level at a time until it copes', () => {
  const g = new Governor(TOP)
  const seen = [g.level]
  g.onChange = (l) => seen.push(l)
  for (let k = 0; k < 600; k++) g.frame(g.level > 1 ? 45 : 15)
  expect(seen).toEqual([3, 2, 1])
})

test('one long hitch changes nothing', () => {
  const g = new Governor(TOP)
  run(g, 10, 200)
  g.frame(900)
  run(g, 10, 200)
  expect(g.level).toBe(TOP)
})

test('the picture never goes back up on its own, so it does not flicker between levels', () => {
  const g = new Governor(TOP)
  run(g, 60, 60)
  const low = g.level
  run(g, 4, 5000)
  expect(g.level).toBeLessThanOrEqual(low)
})

test('the first level leaves room for what costs more in motion', () => {
  expect([10, 18, 23, 40, 60].map(firstLevel)).toEqual([3, 2, 1, 1, 0])
})
