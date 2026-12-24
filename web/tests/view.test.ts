import { Vector3 } from 'three'
import { expect, test } from 'vitest'
import { cameraAt } from '../src/shot/camera'
import { flightSeconds, Pilot, type View } from '../src/view/view'
import { globeTurn, R } from '../src/world/globe'

const planet: View = { lon: 170, lat: 10, u: 1, zoom: 1 }

test('longitude goes the short way', () => {
  const p = new Pilot(planet)
  p.fly({ lon: -170 })
  let travelled = 0
  for (let k = 0; k < 300; k++) {
    const was = p.view.lon
    p.step(0.01)
    travelled += Math.abs(p.view.lon - was)
  }
  expect(travelled).toBeCloseTo(20, 3)
  expect(((p.view.lon % 360) + 360) % 360).toBeCloseTo(190, 6)
})

test('a flight takes 0.9 to 1.6 seconds, longer for further places', () => {
  const at = (lon: number, lat: number, u = 1) => flightSeconds(planet, { lon, lat, u, zoom: 1 })
  expect(at(170, 10)).toBeCloseTo(0.9)
  expect(at(175, 10)).toBeLessThan(at(-150, 10))
  expect(at(-10, -10, 0.5)).toBeCloseTo(1.6)
})

test('north stays up', () => {
  for (let lon = -180; lon <= 180; lon += 24)
    for (let lat = -80; lat <= 80; lat += 10) {
      const axis = new Vector3(0, 0, 1).applyMatrix4(globeTurn(lon, lat))
      for (const aspect of [16 / 9, 9 / 19]) {
        const s = cameraAt(1, aspect, { hero: new Vector3(0, R, 0) })
        const right = s.target.clone().sub(s.position).cross(s.up).normalize()
        expect(Math.abs(axis.dot(right))).toBeLessThan(1e-9)
      }
    }
})

test('interrupting a flight never makes the view jump', () => {
  for (let k = 0; k < 10; k++) {
    const p = new Pilot({ lon: 60, lat: 40, u: 0.5, zoom: 1 })
    p.fly({ lon: -100, lat: -20, u: 0.5 })
    p.step(0.05 + k * 0.13)
    const was = p.view
    p.step(1e-4)
    const pace = p.view.lon - was.lon
    const now = p.view
    p.fly({ lon: 15, lat: 60, u: 0.5 })
    expect(p.view).toEqual(now)
    p.step(1e-4)
    expect(Math.abs(p.view.lon - now.lon - pace)).toBeLessThan(1e-4)
  }
})

test('between two far countries the camera backs away and comes down again', () => {
  const heights = (lon: number) => {
    const p = new Pilot({ lon: 0, lat: 0, u: 0.5, zoom: 1 })
    p.fly({ lon, u: 0.5 })
    const us: number[] = []
    for (let t = 0; t < 1.8; t += 1 / 120) { p.step(1 / 120); us.push(p.view.u) }
    return us
  }
  expect(Math.max(...heights(120))).toBeGreaterThan(0.68)
  expect(Math.max(...heights(6))).toBeLessThan(0.53)
  for (const lon of [6, 120]) expect(heights(lon).at(-1)).toBeCloseTo(0.5, 1.8)
})

test('a drag follows the hand, rolls on and stops by itself', () => {
  const p = new Pilot(planet)
  for (let k = 0; k < 10; k++) { p.drag(-2, 1); p.step(1 / 60) }
  expect(p.view.lon).toBeCloseTo(150, 6)
  expect(p.view.lat).toBeCloseTo(20, 6)
  p.release()
  p.step(1 / 60)
  expect(p.view.lon).toBeLessThan(149.5)
  for (let k = 0; k < 300; k++) p.step(1 / 60)
  expect(p.resting).toBe(true)
  expect(p.view.lon).toBeGreaterThan(90)
  p.drag(0, 500)
  expect(p.view.lat).toBe(80)
})

test('a raised country can be moved about, but not lost', () => {
  const p = new Pilot({ lon: 60, lat: 40, u: 0.5, zoom: 1 })
  p.hold({ lon: 60, lat: 40, reach: 12 })
  p.drag(-90, 60)
  p.step(1 / 60)
  expect(p.view.lat).toBeLessThanOrEqual(52)
  expect(p.view.lon).toBeGreaterThanOrEqual(60 - 12 / Math.cos((52 * Math.PI) / 180) - 1e-9)
})

test('the place under the pointer stays there while the camera comes closer', () => {
  const p = new Pilot({ lon: 10, lat: 20, u: 1, zoom: 1 })
  const settle = () => { for (let k = 0; k < 240; k++) p.step(1 / 60) }
  p.closer(2, [8, -4])
  settle()
  // Twice closer: what was eight degrees away is four away, so the view goes half of the way.
  expect(p.view.zoom).toBeCloseTo(2, 3)
  expect(p.view.lon).toBeCloseTo(14, 3)
  expect(p.view.lat).toBeCloseTo(18, 3)
  p.closer(100)
  settle()
  p.closer(2, [8, 8])
  settle()
  expect(p.view.lon).toBeCloseTo(14, 3) // it cannot come any closer, so it does not slide aside either
})

test('several turns of the wheel in a row aim at the same place as one', () => {
  const p = new Pilot({ lon: 0, lat: 0, u: 1, zoom: 1 })
  const place = 8 // the pointer stands still on a place eight degrees to the east
  for (let k = 0; k < 4; k++) {
    // On the screen the pointer keeps its distance, in degrees that is less and less.
    p.closer(1.3, [place / p.view.zoom, 0])
    for (let n = 0; n < 4; n++) p.step(1 / 60)
  }
  for (let k = 0; k < 240; k++) p.step(1 / 60)
  expect(p.view.lon + place / p.view.zoom).toBeLessThan(place * 1.08)
  expect(p.view.lon + place / p.view.zoom).toBeGreaterThan(place * 0.92)
})

test('the camera counts as arrived soon after the flight, before its last invisible movement ends', () => {
  const pilot = new Pilot({ lon: 105, lat: 16, u: 1, zoom: 1 })
  pilot.fly({ lon: 64, lat: 41, u: 0.5, zoom: 1.3 })
  let [arrived, still] = [0, 0]
  for (let t = 0; t < 12 && !still; t += 1 / 60) {
    pilot.step(1 / 60)
    if (!arrived && pilot.arrived) {
      arrived = t
      expect(Math.abs(pilot.view.lon - 64)).toBeLessThan(0.02)
    }
    if (pilot.resting) still = t
  }
  expect(arrived).toBeGreaterThan(0)
  expect(still - arrived).toBeGreaterThan(0.4)
})

/** India from the planet, a quarter of a second after the click. */
function flying(): Pilot {
  const p = new Pilot({ lon: 18, lat: 0, u: 1, zoom: 1 })
  p.fly({ lon: 82.4, lat: 21.9, u: 0.5, zoom: 1.2 })
  p.hold({ lon: 82.4, lat: 21.9, reach: 13 })
  for (let t = 0; t < 0.25; t += 1 / 60) p.step(1 / 60)
  return p
}

test('a hand that catches the camera in flight does not make it jump, and it still comes home', () => {
  const p = flying()
  const before = p.view.lon
  p.drag(1, 0)
  expect(p.view.lon - before).toBeCloseTo(1, 3)
  p.step(1 / 60)
  p.release()
  let last = p.view.lon
  for (let k = 0; k < 480; k++) {
    p.step(1 / 60)
    expect(Math.abs(p.view.lon - last)).toBeLessThan(4)
    last = p.view.lon
    expect(last).toBeLessThan(82.4 + 15)
  }
  expect(Math.abs(p.view.lon - 82.4)).toBeLessThan(14.1)
})

test('the wheel in flight changes the closeness only', () => {
  const p = flying()
  for (let k = 0; k < 10; k++) {
    p.closer(1.02, [-9, 4])
    p.step(1 / 60)
  }
  for (let k = 0; k < 480; k++) p.step(1 / 60)
  expect(p.view.lon).toBeCloseTo(82.4, 2)
  expect(p.view.lat).toBeCloseTo(21.9, 2)
  expect(p.view.zoom).toBeGreaterThan(1.3)
})

test('when the window turns in the middle of a flight, the camera arrives as close as the new shape needs', () => {
  const p = new Pilot({ lon: 0, lat: 0, u: 1, zoom: 1 })
  p.fly({ lon: 60, lat: 40, u: 0.5, zoom: 0.93 })
  for (let k = 0; k < 20; k++) p.step(1 / 60)
  const { zoom, lon } = p.view
  p.refit(0.68)
  p.step(1 / 60)
  expect(Math.abs(p.view.zoom - zoom)).toBeLessThan(0.02)
  expect(p.view.lon).toBeGreaterThan(lon)
  for (let k = 0; k < 240; k++) p.step(1 / 60)
  expect(p.view.zoom).toBeCloseTo(0.68, 3)
  expect(p.view.lon).toBeCloseTo(60, 2)
  p.closer(0.1)
  for (let k = 0; k < 240; k++) p.step(1 / 60)
  expect(p.view.zoom).toBeCloseTo(0.68, 3)
})

test('with less motion the planet stops where the hand lets it go', () => {
  const p = new Pilot({ lon: 0, lat: 0, u: 1, zoom: 1 })
  p.calm = true
  for (let k = 0; k < 10; k++) {
    p.drag(2, 0)
    p.step(1 / 60)
  }
  p.release()
  const { lon } = p.view
  for (let k = 0; k < 60; k++) p.step(1 / 60)
  expect(p.view.lon).toBe(lon)
  expect(p.resting).toBe(true)
})
