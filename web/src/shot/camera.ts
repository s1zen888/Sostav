import { Vector3 } from 'three'
import { R, raise } from '../world/globe'
import { track } from './track'

export interface Subject {
  /** foot of the item the shot opens on */
  hero: Vector3
}

export interface Shot {
  position: Vector3
  target: Vector3
  up: Vector3
  fov: number
  /** distance that is in focus */
  focus: number
  /** lens shift as a share of the screen: right, down */
  shift: [number, number]
}

const rad = Math.PI / 180
const FOV = 30

// Distances are for a wide screen; `fit` stretches the ones that must frame a whole object.
const logDistance = track([[0, Math.log(2.15)], [0.15, Math.log(2.9)], [0.43, Math.log(98)], [0.53, Math.log(112)], [0.7, Math.log(225)], [1, Math.log(480)]])
const elevation = track([[0, 31], [0.15, 33], [0.46, 52], [0.72, 70], [1, 103]])
const azimuth = track([[0, -40], [0.15, -30], [0.5, 10], [1, 0]])
const toCountry = track([[0.06, 0], [0.42, 1]])
const toPlanet = track([[0.5, 0], [0.92, 1]])
const aside = track([[0.28, 0], [0.43, 0.5], [0.55, 0.45], [1, 1]])
const wideShot = track([[0.12, 0], [0.5, 1]])

/** How much closer than in the flight the camera can stand to a raised country with these half sizes, so it fills its part of the screen. */
export function closeUp([wide, tall]: readonly [number, number], aspect: number): number {
  if (aspect < 1.2) return 1
  // Shares of a 16:9 screen that a country of full width and of full height takes at zoom 1.
  const [w, h] = [(0.52 * 16) / 9 / aspect, 0.86]
  return Math.min(1.35, Math.max(0.85, Math.min(0.53 / (w * wide), 0.66 / (h * tall))))
}

/** `zoom` brings the camera closer to the ground: 1 = as in the flight. `low` lets it look from so many degrees nearer to the horizon. */
export function cameraAt(u: number, aspect: number, subject: Subject, zoom = 1, low = 0): Shot {
  const e = (elevation(u) - low) * rad
  const a = azimuth(u) * rad
  const dir = new Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a))
  const up = new Vector3(-Math.sin(e) * Math.sin(a), Math.cos(e), -Math.sin(e) * Math.cos(a))

  const ground = R + raise(u).altitude
  const hero = subject.hero.clone().setY(ground + 0.8)
  const country = new Vector3(0, ground, 0)
  const target = hero.lerp(country, toCountry(u)).lerp(new Vector3(), toPlanet(u))

  // On a tall screen the width decides, so the camera stands further back.
  const narrow = Math.max(1, 1.25 / aspect)
  const fit = 1 + (narrow - 1) * (0.35 + 0.65 * wideShot(u))
  const side = aside(u)
  const closer = aspect < 1 ? 1 - 0.2 * side : 1 // the headline stands above the planet there, not beside it
  // Over the planet the way to the ground shrinks, not the way to its centre.
  const floor = R * toPlanet(u)
  const distance = floor + (Math.exp(logDistance(u)) * fit * closer - floor) / zoom
  const position = target.clone().addScaledVector(dir, distance)

  const shift: [number, number] = aspect > 1 ? [0.215 * side, 0] : [0, 0.14 * side]
  return { position, target, up, fov: FOV, focus: distance, shift }
}
