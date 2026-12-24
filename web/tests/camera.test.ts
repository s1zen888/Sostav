import { Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import { cameraAt, closeUp, type Subject } from '../src/shot/camera'
import { R, raise } from '../src/world/globe'

const subject: Subject = { hero: new Vector3(-3, R + 9, 12) }
const steps = 2000

describe.each([['wide', 16 / 9], ['phone', 9 / 19]])('%s screen', (_, aspect) => {
  const shots = Array.from({ length: steps + 1 }, (_, n) => cameraAt(n / steps, aspect, subject))
  const dir = (n: number) => shots[n]!.target.clone().sub(shots[n]!.position).normalize()

  test('every number is finite', () => {
    for (const s of shots)
      for (const v of [...s.position.toArray(), ...s.target.toArray(), ...s.up.toArray(), s.fov, s.focus, ...s.shift])
        expect(Number.isFinite(v)).toBe(true)
  })

  test('the horizon stays level', () => {
    shots.forEach((s, n) => {
      const right = dir(n).cross(s.up).normalize()
      expect(Math.abs(Math.asin(right.y)) * (180 / Math.PI)).toBeLessThan(0.01)
    })
  })

  test('the camera only pulls back once the first item has been seen', () => {
    const far = shots.map((s) => s.position.distanceTo(s.target))
    for (let n = Math.ceil(0.15 * steps); n < steps; n++) expect(far[n + 1]!).toBeGreaterThanOrEqual(far[n]! - 1e-6)
  })

  test('no jerks in direction', () => {
    for (let n = 0; n < steps; n++) expect(dir(n).angleTo(dir(n + 1)) * (180 / Math.PI)).toBeLessThan(0.5)
  })

  test('the camera stays above the goods', () => {
    shots.forEach((s, n) => {
      const ground = raise(n / steps).altitude
      if (n / steps < 0.7) expect(s.position.y).toBeGreaterThan(R + ground + 1.2)
      else expect(s.position.length()).toBeGreaterThan(R + 10)
    })
  })
})

test('every raised country fills its part of the screen and stays clear of the edges', () => {
  const wide = [1, 0.5] as const
  const tall = [0.2, 1] as const
  expect(closeUp(wide, 16 / 9)).toBeGreaterThan(1)
  expect(closeUp(tall, 16 / 9)).toBeLessThan(0.95)
  for (const box of [wide, tall, [1, 1] as const]) expect(closeUp(box, 0.5)).toBe(1) // on a phone the width already decides
})

test('coming closer to the planet never goes under the ground', () => {
  const at = (zoom: number) => cameraAt(1, 16 / 9, { hero: new Vector3(0, R, 0) }, zoom).position.length()
  expect(at(1)).toBeCloseTo(480, 0)
  expect(at(6)).toBeGreaterThan(R + 40)
  expect(at(6)).toBeLessThan(at(3))
})

test('a lower camera stays well above the ground, with its head up', () => {
  for (const aspect of [16 / 9, 9 / 19])
    for (let low = 0; low <= 30; low += 5) {
      const s = cameraAt(0.5, aspect, subject, 1, low)
      expect(s.position.length()).toBeGreaterThan(R + 40)
      const ahead = s.target.clone().sub(s.position).normalize()
      expect(Math.abs(ahead.dot(s.up))).toBeLessThan(1e-6)
      expect(s.up.y).toBeGreaterThan(0)
      expect(s.position.distanceTo(s.target)).toBeCloseTo(cameraAt(0.5, aspect, subject).position.distanceTo(cameraAt(0.5, aspect, subject).target), 6)
    }
  expect(cameraAt(0.5, 1.6, subject, 1, 20).position.y).toBeLessThan(cameraAt(0.5, 1.6, subject).position.y)
})
