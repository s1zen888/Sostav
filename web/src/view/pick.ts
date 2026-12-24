import type { Ray, Vector3 } from 'three'
import type { Cells } from '../data/load'
import { direction, R } from '../world/globe'

const rad = Math.PI / 180
/** Goods stand on the ground, so the pointer meets them a little above it. */
const GOODS = 0.25
/** Shortest step along a ray, a fraction of a cell. */
const STEP = 0.15

/** Finds the cell under a ray given in the coordinates of the planet. */
export class Picker {
  private readonly dirs: Float32Array
  /** rows of equal latitude, each cut into boxes about `size` degrees wide */
  private readonly size: number
  private readonly rows: number
  private readonly first: Int32Array
  private readonly start: Int32Array
  private readonly list: Int32Array
  /** the highest ground in a box and around it */
  private readonly tops: Float32Array
  private readonly rowTops: Float32Array
  private highest = 0
  private heights!: Float32Array

  /** `radii` are the sizes of the cells in scene units. */
  constructor(cells: Cells, lifts: Float32Array, private readonly radii: Float32Array) {
    const widest = radii.reduce((a, b) => Math.max(a, b), 0) / R / rad
    this.size = Math.max(1, widest * 1.2)
    this.rows = Math.ceil(180 / this.size)
    this.first = new Int32Array(this.rows + 1)
    for (let r = 0; r < this.rows; r++) {
      const wide = Math.max(Math.cos((r * this.size - 90) * rad), Math.cos(((r + 1) * this.size - 90) * rad), 0)
      this.first[r + 1] = this.first[r]! + Math.max(1, Math.floor((360 * wide) / this.size))
    }
    const boxes = this.first[this.rows]!
    this.dirs = new Float32Array(cells.count * 3)
    const box = new Int32Array(cells.count)
    this.start = new Int32Array(boxes + 1)
    for (let n = 0; n < cells.count; n++) {
      direction(cells.lon[n]!, cells.lat[n]!).toArray(this.dirs, n * 3)
      const r = Math.min(this.rows - 1, Math.floor((cells.lat[n]! + 90) / this.size))
      box[n] = this.first[r]! + this.column(r, cells.lon[n]!)
      this.start[box[n]! + 1]!++
    }
    for (let b = 0; b < boxes; b++) this.start[b + 1]! += this.start[b]!
    const next = this.start.slice()
    this.list = new Int32Array(cells.count)
    for (let n = 0; n < cells.count; n++) this.list[next[box[n]!]!++] = n
    this.tops = new Float32Array(boxes)
    this.rowTops = new Float32Array(boxes)
    this.lifts = lifts
  }

  /** Heights change with the year. */
  set lifts(lifts: Float32Array) {
    this.heights = lifts
    this.highest = 0
    const own = this.rowTops.fill(-Infinity)
    for (let b = 0; b < own.length; b++)
      for (let k = this.start[b]!; k < this.start[b + 1]!; k++) own[b] = Math.max(own[b]!, lifts[this.list[k]!]!)
    for (let r = 0; r < this.rows; r++) {
      const count = this.first[r + 1]! - this.first[r]!
      for (let c = 0; c < count; c++) {
        let top = -Infinity
        this.around(r, ((c + 0.5) * 360) / count - 180, (b) => (top = Math.max(top, own[b]!)))
        this.tops[this.first[r]! + c] = top
        this.highest = Math.max(this.highest, top)
      }
    }
  }

  cell(ray: Ray): number | null {
    const { origin: o, direction: d } = ray
    const shell = R + this.highest + GOODS
    const along = -o.dot(d)
    const miss = o.lengthSq() - along * along
    if (miss >= shell * shell) return null
    const half = Math.sqrt(shell * shell - miss)
    // The far side of the planet is never picked, so the way ends where the ray leaves the ground level.
    const end = miss < R * R ? along - Math.sqrt(R * R - miss) + 0.5 : along + half
    let t = Math.max(0, along - half)
    while (t <= end) {
      const [x, y, z] = [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t]
      const far = Math.sqrt(x * x + y * y + z * z)
      const height = far - R - GOODS
      const lat = Math.asin(z / far) / rad
      const lon = Math.atan2(y, x) / rad
      const r = Math.min(this.rows - 1, Math.floor((lat + 90) / this.size))
      const above = height - this.tops[this.first[r]! + this.column(r, lon)]!
      if (above > 0) {
        // Nothing within one box reaches this high, and a ray cannot come down faster than it moves.
        t += Math.max(STEP, Math.min(above, this.size * rad * R * 0.9))
        continue
      }
      const n = this.nearest(r, lon, x / far, y / far, z / far)
      if (n >= 0 && height <= this.heights[n]!) return n
      t += STEP
    }
    return null
  }

  private nearest(row: number, lon: number, x: number, y: number, z: number): number {
    let [best, most] = [-1, -1]
    this.around(row, lon, (b) => {
      for (let k = this.start[b]!; k < this.start[b + 1]!; k++) {
        const n = this.list[k]!
        const dot = x * this.dirs[n * 3]! + y * this.dirs[n * 3 + 1]! + z * this.dirs[n * 3 + 2]!
        if (dot > most) [best, most] = [n, dot]
      }
    })
    // Beyond the corner of the hexagon there is water.
    return best >= 0 && Math.acos(Math.min(1, most)) * R <= this.radii[best]! * 1.05 ? best : -1
  }

  private column(row: number, lon: number): number {
    const count = this.first[row + 1]! - this.first[row]!
    return Math.min(count - 1, Math.max(0, Math.floor(((lon + 180) / 360) * count)))
  }

  /** The box of a place and the ones next to it, across the edge of the map too. */
  private around(row: number, lon: number, f: (box: number) => void): void {
    for (let r = Math.max(0, row - 1); r <= Math.min(this.rows - 1, row + 1); r++) {
      const count = this.first[r + 1]! - this.first[r]!
      const c = this.column(r, lon)
      if (count <= 3) for (let k = 0; k < count; k++) f(this.first[r]! + k)
      else for (let k = c - 1; k <= c + 1; k++) f(this.first[r]! + ((k + count) % count))
    }
  }
}

export interface Plate {
  items: readonly { raised: Vector3 }[]
  itemRadius: number
  /** distance of the plate from the centre of the planet */
  height: number
}

/** The item of a raised country under a ray; the ray is given with the country on top (y up). */
export function itemAt(ray: Ray, plate: Plate): number | null {
  const t = (plate.height + plate.itemRadius * 0.4 - ray.origin.y) / ray.direction.y
  if (!(t > 0) || !Number.isFinite(t)) return null
  const x = ray.origin.x + ray.direction.x * t
  const z = ray.origin.z + ray.direction.z * t
  let [best, least] = [-1, (plate.itemRadius * 1.05) ** 2]
  plate.items.forEach(({ raised }, n) => {
    const far = (raised.x - x) ** 2 + (raised.z - z) ** 2
    if (far < least) [best, least] = [n, far]
  })
  return best < 0 ? null : best
}
