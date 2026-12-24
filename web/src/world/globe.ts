import { Matrix4, Vector3 } from 'three'
import { ease } from './motion'

/** Planet radius in scene units; one unit is 63.7 km. */
export const R = 100
export const KM = R / 6371

/** Half the longest side of the raised country, and how high it floats above its place. */
export const RAISED_HALF = 26
export const RAISED_ALTITUDE = 9

/** The planet is turned so that the chosen country sits on top: x east, y up, z south. */
export function globeTurn(lon: number, lat: number): Matrix4 {
  const [l, p] = [(lon * Math.PI) / 180, (lat * Math.PI) / 180]
  const up = new Vector3(Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p))
  const east = new Vector3(-Math.sin(l), Math.cos(l), 0)
  const south = new Vector3().crossVectors(east, up)
  return new Matrix4().makeBasis(east, up, south).transpose()
}

/** Place on the unturned planet: its axis is z, the prime meridian looks along x. */
export function direction(lon: number, lat: number, out = new Vector3()): Vector3 {
  const [l, p] = [(lon * Math.PI) / 180, (lat * Math.PI) / 180]
  return out.set(Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p))
}

const step = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)))

/** Where the raised country is at moment u: 1 = floating and enlarged, 0 = in its place on the planet. */
export function raise(u: number): { amount: number; altitude: number } {
  const amount = 1 - ease(step(0.5, 0.74, u))
  return { amount, altitude: RAISED_ALTITUDE * amount }
}

/** How far the wave that builds the rest of the planet has run; 0 = nothing yet, 1 = finished. */
export const wave = (u: number): number => step(0.56, 0.92, u)

/** Height of a country on the planet: the logarithm of what it sells abroad per inhabitant, in dollars. */
export function terrace(perHead: number): number {
  if (!(perHead > 0)) return 0
  return 0.5 + 6.5 * step(1.2, 5, Math.log10(perHead))
}


/** How many cells, sorted by distance, the wave has reached; `rise` is the share of its run one cell needs. */
export function begun(far: ArrayLike<number>, time: number, rise: number): number {
  if (time <= 0) return 0
  let [a, b] = [0, far.length]
  while (a < b) {
    const m = (a + b) >> 1
    if (far[m]! * (1 - rise) < time) a = m + 1
    else b = m
  }
  return a
}
