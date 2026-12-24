import { Frustum, Matrix4, Sphere, Vector3, type InstancedBufferGeometry, type InterleavedBufferAttribute, type InstancedBufferAttribute } from 'three'
import { R } from './globe'

/** Patches of the planet are about this wide, degrees. */
const PATCH = 12
const rad = Math.PI / 180
/** The list is made for a slightly wider view and lasts until the camera leaves it: scene units and degrees. */
const SPARE = 7
const [MOVED, TURNED] = [0.04, Math.cos(1 * rad)]

interface Patch { from: number; to: number; middle: Vector3; reach: number }

/**
 * Keeps out of the drawing list what lies behind the horizon or outside the window. At most half of the planet is ever seen,
 * so at least half of the work on the lines is saved, and still everything is drawn in one go.
 */
export class Crop {
  private readonly patches: Patch[] = []
  private readonly lists: { attribute: InstancedBufferAttribute; all: Float32Array }[]
  private readonly eye = new Vector3(Infinity, 0, 0)
  private readonly ahead = new Vector3()
  private readonly lens = [0, 0, 0]

  /** `places` are unit vectors, three numbers for every instance; the instances are put into another order. */
  constructor(private readonly shape: InstancedBufferGeometry, places: Float32Array, names: readonly string[]) {
    const count = places.length / 3
    const box = new Uint32Array(count)
    for (let n = 0; n < count; n++) {
      const row = Math.floor((Math.asin(Math.max(-1, Math.min(1, places[n * 3 + 2]!))) / rad + 90) / PATCH)
      const wide = Math.max(1, Math.round((360 / PATCH) * Math.cos(((row + 0.5) * PATCH - 90) * rad)))
      box[n] = row * 64 + Math.min(wide - 1, Math.floor((Math.atan2(places[n * 3 + 1]!, places[n * 3]!) / (2 * Math.PI) + 0.5) * wide))
    }
    const order = Uint32Array.from({ length: count }, (_, n) => n).sort((a, b) => box[a]! - box[b]! || a - b)
    for (let from = 0, to = 0; from < count; from = to) {
      const middle = new Vector3()
      const at = new Vector3()
      while (to < count && box[order[to]!] === box[order[from]!]) middle.add(at.fromArray(places, order[to++]! * 3))
      middle.divideScalar(to - from).normalize()
      let reach = 0
      for (let k = from; k < to; k++) reach = Math.max(reach, middle.angleTo(at.fromArray(places, order[k]! * 3)))
      this.patches.push({ from, to, middle, reach })
    }
    this.lists = names.map((name) => {
      const attribute = shape.getAttribute(name) as Exclude<ReturnType<InstancedBufferGeometry['getAttribute']>, InterleavedBufferAttribute> as InstancedBufferAttribute
      const { itemSize, array } = attribute
      const all = new Float32Array(array.length)
      order.forEach((n, k) => all.set(array.subarray(n * itemSize, (n + 1) * itemSize) as Float32Array, k * itemSize))
      ;(array as Float32Array).set(all)
      return { attribute, all }
    })
  }

  /** `eye` is the camera, `lens` takes places on the planet to the window; both in the coordinates of the planet. */
  look(eye: Vector3, lens: Matrix4): void {
    const e = lens.elements
    const ahead = new Vector3(e[3], e[7], e[11]).normalize()
    // How much the lens magnifies and where its middle is: these change with the window.
    const shape = [Math.hypot(e[0]!, e[4]!, e[8]!), Math.hypot(e[1]!, e[5]!, e[9]!), e[0]! * ahead.x + e[4]! * ahead.y + e[8]! * ahead.z]
    if (eye.distanceTo(this.eye) < MOVED * (eye.length() - R) && ahead.dot(this.ahead) > TURNED && shape.every((v, k) => Math.abs(v - this.lens[k]!) < 0.01)) return
    this.eye.copy(eye)
    this.ahead.copy(ahead)
    shape.forEach((v, k) => (this.lens[k] = v))

    const window = new Frustum().setFromProjectionMatrix(lens)
    // Land stands a little above the ball, so it is seen from beyond the horizon.
    const horizon = Math.acos(Math.min(1, R / eye.length())) + 5 * rad
    const ball = new Sphere()
    let count = 0
    for (const { from, to, middle, reach } of this.patches) {
      if (middle.angleTo(eye) > horizon + reach) continue
      ball.center.copy(middle).multiplyScalar(R)
      ball.radius = R * reach + SPARE
      if (!window.intersectsSphere(ball)) continue
      for (const { attribute, all } of this.lists) (attribute.array as Float32Array).set(all.subarray(from * attribute.itemSize, to * attribute.itemSize), count * attribute.itemSize)
      count += to - from
    }
    this.shape.instanceCount = count
    for (const { attribute } of this.lists) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, count * attribute.itemSize)
      attribute.needsUpdate = true
    }
  }
}
