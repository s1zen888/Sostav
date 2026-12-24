import { Matrix4, Vector3 } from 'three'
import { ease } from './motion'
import { STYLE } from './style'

/** Planet radius in scene units; one unit is 63.7 km. */
export const R = 100
export const KM = R / 6371

/** Half the longest side of the raised country, and how high it floats above its place. */
export const RAISED_HALF = 26
export const RAISED_ALTITUDE = 9

/** Lower face of the continents. */
export const KEEL = 0.5

/** The planet is turned so that the chosen country sits on top: x east, y up, z south. */
export function globeTurn(lon: number, lat: number): Matrix4 {
  const [l, p] = [(lon * Math.PI) / 180, (lat * Math.PI) / 180]
  const up = new Vector3(Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p))
  const east = new Vector3(-Math.sin(l), Math.cos(l), 0)
  const south = new Vector3().crossVectors(east, up)
  return new Matrix4().makeBasis(east, up, south).transpose()
}

/** From one place over the planet to another: along the sphere, not through it. `t` = 0 … 1. */
export function arc(a: Vector3, b: Vector3, t: number, out: Vector3): Vector3 {
  const [la, lb] = [a.length(), b.length()]
  const angle = Math.acos(Math.min(1, Math.max(-1, a.dot(b) / (la * lb))))
  if (angle < 1e-3 || angle > Math.PI - 1e-3) return out.lerpVectors(a, b, t)
  const far = (la + (lb - la) * t) / Math.sin(angle)
  const [p, q] = [(Math.sin((1 - t) * angle) * far) / la, (Math.sin(t * angle) * far) / lb]
  return out.set(a.x * p + b.x * q, a.y * p + b.y * q, a.z * p + b.z * q)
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

/** Share of the wave's run that one item needs. */
export const RISE = 0.13

/** How far a cell has risen; `far` is its distance from where the wave starts, 0…1. The planet repeats this on the graphics card. */
export const waveUp = (time: number, far: number): number => ease(step(0, 1, (time - far * (1 - RISE)) / RISE))

/** Higher steps would show more of their sides than of their shape. */
const [LOWEST, HIGHEST] = STYLE.terrace

/** Height of a country on the planet: the logarithm of what it sells abroad per inhabitant, in dollars. */
export function terrace(perHead: number): number {
  if (!(perHead > 0)) return LOWEST
  return LOWEST + HIGHEST * step(1.2, 5, Math.log10(perHead))
}
