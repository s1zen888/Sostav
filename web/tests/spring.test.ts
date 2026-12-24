import { expect, test } from 'vitest'
import { Spring } from '../src/view/spring'

const run = (s: Spring, seconds: number, step: number) => {
  for (let k = Math.round(seconds / step); k > 0; k--) s.step(step)
}

test('spring reaches 99% in the given time', () => {
  for (const seconds of [0.9, 1.6]) {
    const s = new Spring(3)
    s.to(13, seconds)
    run(s, seconds, seconds / 100)
    expect(s.value).toBeCloseTo(12.9, 3)
  }
})

test('spring does not depend on the frame rate', () => {
  const [a, b] = [new Spring(0), new Spring(0)]
  for (const s of [a, b]) { s.to(1, 1); s.step(0.1); s.to(-2, 1.3) }
  a.step(0.5)
  run(b, 0.5, 0.01)
  expect(Math.abs(a.value - b.value)).toBeLessThan(1e-9)
  expect(Math.abs(a.velocity - b.velocity)).toBeLessThan(1e-9)
})

test('a new target keeps position and speed', () => {
  for (let k = 0; k < 10; k++) {
    const s = new Spring(0)
    s.to(40, 1.2)
    s.step(0.03 + k * 0.11)
    const { value, velocity } = s
    s.to(-90 + k * 20, 0.9)
    expect(s.value).toBe(value)
    expect(s.velocity).toBe(velocity)
    s.step(1e-9)
    expect(Math.abs(s.value - value)).toBeLessThan(1e-6)
    expect(Math.abs(s.velocity - velocity)).toBeLessThan(1e-4)
  }
})

test('starts faster than it stops', () => {
  const s = new Spring(0)
  s.to(1, 1)
  s.step(0.5)
  expect(s.value).toBeGreaterThan(0.5)
})

test('comes to rest exactly at the target', () => {
  const s = new Spring(0)
  expect(s.resting).toBe(true)
  s.to(5, 1)
  expect(s.resting).toBe(false)
  run(s, 4, 0.016)
  expect(s.resting).toBe(true)
  expect(s.value).toBe(5)
})
