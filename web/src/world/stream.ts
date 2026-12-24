import { Vector3, type Matrix4 } from 'three/webgpu'
import type { Partner } from '../data/load'
import { allocate } from './allocate'
import type { Way } from './flows'
import { arc, direction, globeTurn, R, RAISED_ALTITUDE, RAISED_HALF } from './globe'
import { byRank, patches, pierce } from './holes'

/** Items on their way from one raised country to another at the same time. */
export const STREAM = 200
const FLOOR = R + RAISED_ALTITUDE
/** How high the ways rise above both plates. */
const RISE = 26
const WAVES = 12

/** A raised country: what lies on its thousand places, where they are, and where it stands on the planet. */
export interface Plate { items: Uint8Array; xy: Float32Array; slot: { lon: number; lat: number } }

/** Places that the goods of one seller take up: in the layers of the same goods, side by side; 1 = taken. */
export function visitors({ items, xy }: Plate, { share, mix }: Partner): Uint8Array {
  const all = mix.reduce((a, b) => a + b, 0)
  const parts = Array.from(mix, (v) => (v / all) * (Math.round(share * items.length) / items.length))
  const seats = new Uint8Array(items.length)
  const order = byRank(Array.from(items.keys()), (n) => patches(xy[n * 2]! * WAVES, xy[n * 2 + 1]! * WAVES, 0, n))
  pierce(items.slice(), order, parts, new Array<number>(parts.length).fill(0), seats)
  return seats
}

/** Ways of the goods in coordinates whose y points up halfway between the two countries; `frame` leads from there to the planet. */
export interface Passage { ways: { group: number; way: Way }[]; frame: Matrix4 }

/** From the goods of one country to the places they take up in another. */
export function passage(from: Plate, to: Plate, seats: Uint8Array, mix: Uint8Array): Passage {
  const middle = direction(from.slot.lon, from.slot.lat).add(direction(to.slot.lon, to.slot.lat)).normalize()
  const degrees = 180 / Math.PI
  const inside = globeTurn(Math.atan2(middle.y, middle.x) * degrees, Math.asin(middle.z) * degrees)
  const places = ({ items, xy, slot }: Plate, use: (n: number) => boolean) => {
    const turn = globeTurn(slot.lon, slot.lat).transpose().premultiply(inside)
    const out = new Map<number, Vector3[]>()
    items.forEach((g, n) => {
      if (!use(n)) return
      const at = new Vector3(xy[n * 2]! * RAISED_HALF, FLOOR, -xy[n * 2 + 1]! * RAISED_HALF).applyMatrix4(turn)
      out.set(g, [...(out.get(g) ?? []), at])
    })
    return out
  }
  const [start, end] = [places(from, () => true), places(to, (n) => seats[n] === 1)]
  const [anywhere, anyseat] = [[...start.values()].flat(), [...end.values()].flat()]
  const ways = allocate([...mix], STREAM).flatMap((many, group) => {
    const [a, b] = [start.get(group) ?? anywhere, end.get(group) ?? anyseat]
    return Array.from({ length: many }, (_, n) => ({ group, way: bridge(a[Math.floor(((n * 0.61803) % 1) * a.length)]!, b[n % b.length]!) }))
  })
  return { ways, frame: inside.clone().transpose() }
}

/** A curve over the water: up from one plate, along the round of the planet, down to the other. */
function bridge(a: Vector3, b: Vector3): Way {
  const over = (t: number) => arc(a, b, t, new Vector3()).setLength(FLOOR + RISE)
  return [a, over(0.22), over(0.78), b]
}
