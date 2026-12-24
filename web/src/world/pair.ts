import { PerspectiveCamera, Vector3 } from 'three'
import { cameraAt } from '../shot/camera'
import { R, RAISED_ALTITUDE, RAISED_HALF } from './globe'

/** Half sizes of a raised country; the longest side of the land is 1. */
export type Box = readonly [wide: number, tall: number]

/** Two countries on one plate, in units of the scene: x to the right, z towards the reader. */
export interface Seats {
  first: { x: number; z: number }
  second: { x: number; z: number }
  /** closeness of the camera at which both are seen whole */
  zoom: number
  /** lens shift as a share of the screen: right, down */
  shift: [number, number]
  /** on a tall screen: where the band between the two begins and ends, shares of the height */
  band: [number, number]
}

/** The least distance between the two. */
const APART = 4
/** Room for the land, shares of the screen; names stand above it and numbers below. */
const WIDE = { side: 0.03, middle: 0.012, top: 0.285, bottom: 0.69 }
/** On a tall screen the words about the second country stand between the two. */
const TALL = { side: 0.06, top: 0.215, bottom: 0.8, words: 0.125 }
const [NEAREST, FURTHEST] = [1.35, 0.15]

interface Look {
  /** where a place of the plate is seen, shares of the screen */
  screen(x: number, z: number): [number, number]
  /** the place of the plate that is seen there */
  plate(right: number, down: number): { x: number; z: number }
}

/** The plate as the camera of the map sees it, before any shift of the lens. */
export function look(aspect: number, zoom: number): Look {
  const shot = cameraAt(0.5, aspect, { hero: new Vector3() }, zoom)
  const camera = new PerspectiveCamera(shot.fov, aspect, 0.1, 1e4)
  camera.position.copy(shot.position)
  camera.up.copy(shot.up)
  camera.lookAt(shot.target)
  camera.updateMatrixWorld()
  const height = R + RAISED_ALTITUDE
  return {
    screen(x, z) {
      const p = new Vector3(x, height, z).project(camera)
      return [(p.x + 1) / 2, (1 - p.y) / 2]
    },
    plate(right, down) {
      const ray = new Vector3(right * 2 - 1, 1 - down * 2, 0.5).unproject(camera).sub(camera.position)
      const p = camera.position.clone().addScaledVector(ray, (height - camera.position.y) / ray.y)
      return { x: p.x, z: p.z }
    },
  }
}

/** Seats two countries side by side, on a tall screen one above the other, as large as both fit. Both keep one scale. */
export function seats(a: Box, b: Box, aspect: number): Seats {
  const [aw, at, bw, bt] = [a[0], a[1], b[0], b[1]].map((v) => v * RAISED_HALF) as [number, number, number, number]
  const arrange = (zoom: number): { seats: Seats; fits: boolean } => {
    const { screen, plate } = look(aspect, zoom)
    const [mx, my] = screen(0, 0)
    const corners = (s: { x: number; z: number }, w: number, t: number) => {
      const all = [[-w, -t], [w, -t], [-w, t], [w, t]].map(([x, z]) => screen(s.x + x!, s.z + z!))
      const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])]
      return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
    }
    if (aspect >= 1) {
      const half = (1 - WIDE.middle) / 2 - WIDE.side
      const far = 0.5 - WIDE.side - half / 2 // the middle of each half of the screen
      const [first, second] = [plate(mx - far, my), plate(mx + far, my)]
      const [p, q] = [corners(first, aw, at), corners(second, bw, bt)]
      const [top, bottom] = [Math.min(p.top, q.top), Math.max(p.bottom, q.bottom)]
      return {
        seats: { first, second, zoom, shift: [0.5 - mx, (WIDE.top + WIDE.bottom - top - bottom) / 2], band: [0, 0] },
        fits: second.x - first.x - aw - bw >= APART && p.left >= WIDE.side && q.right <= 1 - WIDE.side && p.right <= 0.5 - WIDE.middle / 2 && q.left >= 0.5 + WIDE.middle / 2 && bottom - top <= WIDE.bottom - WIDE.top,
      }
    }
    // The nearer land looks larger, so the two do not stand at equal distances from the middle.
    // The camera looks a little from the side: what is one above the other on the screen is aslant on the plate.
    const aside = plate(mx, my + 0.1)
    const over = (z: number) => ({ x: (z * aside.x) / aside.z, z })
    const place = (gap: number) => {
      const shift = (at - bt) / 2
      return { first: over(-at - gap / 2 + shift), second: over(bt + gap / 2 + shift) }
    }
    let gap = APART
    let two = place(gap)
    for (let k = 0; k < 6; k++) {
      const between = corners(two.second, bw, bt).top - corners(two.first, aw, at).bottom
      if (between >= TALL.words) break
      gap += (TALL.words * 1.01 - between) / (screen(0, 1)[1] - my)
      two = place(gap)
    }
    const [p, q] = [corners(two.first, aw, at), corners(two.second, bw, bt)]
    const down = (TALL.top + TALL.bottom - p.top - q.bottom) / 2
    return {
      seats: { ...two, zoom, shift: [0.5 - mx, down], band: [p.bottom + down, q.top + down] },
      fits: Math.min(p.left, q.left) >= TALL.side && Math.max(p.right, q.right) <= 1 - TALL.side && q.bottom - p.top <= TALL.bottom - TALL.top && q.top - p.bottom > TALL.words * 0.99,
    }
  }
  let [lo, hi] = [FURTHEST, NEAREST]
  if (arrange(hi).fits) return arrange(hi).seats
  for (let k = 0; k < 18; k++) {
    const mid = (lo + hi) / 2
    if (arrange(mid).fits) lo = mid
    else hi = mid
  }
  return arrange(lo).seats
}
