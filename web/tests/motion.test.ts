import { expect, test } from 'vitest'
import { damp, itemProgress, waveDelay } from '../src/world/motion'

test('starts at zero and ends exactly at the target', () => {
  expect(itemProgress(0, 0, 1.2)).toBe(0)
  expect(itemProgress(1.8, 0.6, 1.2)).toBe(1)
  expect(itemProgress(99, 0.6, 1.2)).toBe(1)
})

test('never overshoots or reverses', () => {
  let last = 0
  for (let t = 0; t <= 2; t += 0.01) {
    const v = itemProgress(t, 0.3, 1.2)
    expect(v).toBeGreaterThanOrEqual(last)
    expect(v).toBeLessThanOrEqual(1)
    last = v
  }
})

test('speeds up faster than it slows down', () => {
  const steps = Array.from({ length: 100 }, (_, n) => itemProgress((n + 1) / 100, 0, 1) - itemProgress(n / 100, 0, 1))
  expect(steps.indexOf(Math.max(...steps))).toBeLessThan(45)
})

test('leaves and arrives softly', () => {
  expect(itemProgress(0.01, 0, 1)).toBeLessThan(0.01)
  expect(1 - itemProgress(0.99, 0, 1)).toBeLessThan(0.01)
})

test('the whole wave fits 1.8 seconds', () => {
  expect(waveDelay(1, 1, 0.6) + 1.2).toBeLessThanOrEqual(1.8)
  expect(waveDelay(0, 1, 0.6)).toBe(0)
  expect(waveDelay(0, 0, 0.6)).toBe(0)
})

test('damping gives the same result at any frame rate', () => {
  let a = 0
  let b = 0
  for (let n = 0; n < 60; n++) a = damp(a, 1, 6, 1 / 60)
  for (let n = 0; n < 144; n++) b = damp(b, 1, 6, 1 / 144)
  expect(a).toBeCloseTo(b, 6)
})
