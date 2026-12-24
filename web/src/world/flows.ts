import { DynamicDrawUsage, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, Vector3, type BufferGeometry, type MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import { attribute, cos, float, fract, normalGeometry, positionGeometry, sin, smoothstep, transformNormalToView, uniform, varying, vec3 } from 'three/tsl'
import type { Direction, Meta, Partner } from '../data/load'
import { Spring } from '../view/spring'
import { allocate } from './allocate'
import type { Country } from './country'
import { R, RAISED_ALTITUDE, RAISED_HALF } from './globe'
import type { Passage } from './stream'
import { goodsMaterial } from './surface'

/** Items on their way at the same time. */
export const FLOW = 240
/** Seconds one item is on its way. */
const JOURNEY = 9
/** Seconds without a reader's action after which the flows stop, so as not to drain a battery. */
const PATIENCE = 20
const FLOOR = R + RAISED_ALTITUDE

export interface Route extends Partner { lon: number; lat: number }

/** Partners that have a place on the map. */
export function routes(partners: readonly Partner[], meta: Meta): Route[] {
  return partners.flatMap((p) => {
    const slot = meta.countries[p.who]?.slot
    return slot ? [{ ...p, lon: slot.lon, lat: slot.lat }] : []
  })
}

/** Groups of the items that fly along every route, `FLOW` in all. */
export function itemsOf(all: readonly Route[]): Uint8Array[] {
  const counts = allocate(all.map((r) => r.share), FLOW)
  return all.map((r, k) => Uint8Array.from(allocate([...r.mix], counts[k]!).flatMap((n, g) => new Array<number>(n).fill(g))))
}

/** Direction to a place along the shortest way, degrees counter-clockwise from east. */
export function bearing(from: { lon: number; lat: number }, to: { lon: number; lat: number }): number {
  const [a, b, d] = [from.lat, to.lat, to.lon - from.lon].map((v) => (v * Math.PI) / 180) as [number, number, number]
  const north = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d)
  return ((Math.atan2(north, Math.sin(d) * Math.cos(b)) * 180) / Math.PI + 360) % 360
}

const turn = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180

/**
 * Moves angles apart to `gap` degrees and out of the closed sectors, keeping their order around the circle.
 * Where there is no room for so much, the gap shrinks.
 */
export function spread(angles: readonly number[], gap: number, closed: readonly { at: number; half: number }[]): number[] {
  const out = angles.map((v, k) => ({ v: ((v % 360) + 360) % 360, k })).sort((a, b) => a.v - b.v || a.k - b.k)
  const n = out.length
  for (let round = 0; round < 1500; round++) {
    if (round % 150 === 149) gap *= 0.85
    let calm = true
    for (let k = 0; k < n && n > 1; k++) {
      const [a, b] = [out[k]!, out[(k + 1) % n]!]
      const between = turn(b.v - a.v)
      const lack = gap - between
      if (lack <= 0.01 || between < -gap) continue // the last means more than half a circle apart
      a.v -= lack / 2
      b.v += lack / 2
      calm = false
    }
    for (const c of closed)
      for (const a of out) {
        const off = turn(a.v - c.at)
        if (Math.abs(off) >= c.half) continue
        a.v = c.at + (off < 0 ? -c.half : c.half)
        calm = false
      }
    if (calm) break
  }
  const back = new Array<number>(n)
  for (const { v, k } of out) back[k] = ((v % 360) + 360) % 360
  return back
}

/**
 * A smooth curve from an item on the plate to a place beside the country; y is up, x east, z south. The ways of one
 * partner run together into one thread before they leave the land.
 */
export type Way = readonly [Vector3, Vector3, Vector3, Vector3]

export function path(from: Vector3, angle: number, [wide, tall]: readonly [number, number], direction: Direction): Way {
  const a = (angle * Math.PI) / 180
  const to = new Vector3(Math.cos(a) * (wide * RAISED_HALF + 5), FLOOR, -Math.sin(a) * (tall * RAISED_HALF + 5))
  const high = 4 + Math.hypot(to.x, to.z) * 0.32
  const way = [from, from.clone().multiplyScalar(0.8).setY(FLOOR + high), to.clone().multiplyScalar(0.72).setY(FLOOR + high), to] as const
  return direction === 'sells' ? way : [way[3], way[2], way[1], way[0]]
}

export function along([a, b, c, d]: Way, t: number): Vector3 {
  const s = 1 - t
  return new Vector3().addScaledVector(a, s * s * s).addScaledVector(b, 3 * s * s * t).addScaledVector(c, 3 * s * t * t).addScaledVector(d, t * t * t)
}

/** Shifts a label tries, the smallest first: lines outwards, and shares of its own width to the side. */
const slides = (steps: number) =>
  Array.from({ length: steps }, (_, k) => 0.4 + k * 0.4)
    .flatMap((away) => [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9].map((aside) => ({ away, aside, over: false })))
    .sort((a, b) => a.away + Math.abs(a.aside) * 2.5 - (b.away + Math.abs(b.aside) * 2.5))
const NEAR = slides(11)

/** Points x, y, x, y, … on the screen that the goods take up: those of the country, and those on their way. */
export interface Busy { land: ArrayLike<number>; threads: ArrayLike<number> }

interface Box { left: number; top: number; right: number; bottom: number }

/**
 * Finds a place for every label, the first ones choose first. A label starts beside the end of its route and may slide
 * further out until it covers nothing: neither other labels, nor the `taken` boxes, nor the `busy` points with `clear`
 * pixels around them. The three main partners may stand over a thread of flying goods if there is no other place; a label
 * that finds none is left out. `reach` is how many steps out it may go.
 */
export function labels(
  wanted: readonly { x: number; y: number; width: number; out: readonly [number, number] }[],
  line: number, free: Box, taken: readonly Box[], busy: Busy, clear: number, reach?: number,
): ({ x: number; y: number } | null)[] {
  const boxes = [...taken]
  const SLIDES = reach ? slides(reach) : NEAR
  const covers = (b: Box, points: ArrayLike<number>) => {
    for (let n = 0; n < points.length; n += 2)
      if (points[n]! > b.left - clear && points[n]! < b.right + clear && points[n + 1]! > b.top - clear && points[n + 1]! < b.bottom + clear) return true
    return false
  }
  return wanted.map(({ x, y, width, out }, k) => {
    for (const { away, aside, over } of k < 3 ? [...SLIDES, ...SLIDES.map((s) => ({ ...s, over: true }))] : SLIDES) {
      const [cx, cy] = [x + out[0] * (width / 2 + away * line) + aside * width, y + out[1] * (0.5 + away) * line]
      const left = Math.min(free.right - width, Math.max(free.left, cx - width / 2))
      const box = { left, top: cy - line / 2, right: left + width, bottom: cy + line / 2 }
      if (left < free.left || box.top < free.top || box.bottom > free.bottom) continue
      if (boxes.some((b) => box.left < b.right && b.left < box.right && box.top < b.bottom && b.top < box.bottom) || covers(box, busy.land) || (!over && covers(box, busy.threads))) continue
      boxes.push(box)
      return { x: left, y: box.top }
    }
    return null
  })
}

/** What is to be shown: the routes of a country that stands on its plate. */
export interface Load { country: Country; box: readonly [number, number]; at: { lon: number; lat: number }; all: Route[]; direction: Direction; tall: boolean }

/** Goods on their way from one raised country to another; `size` of one item. */
export interface Carry extends Passage { size: number }

/** Numbers of one item: four points of its way, the moment it starts at, its own tint. */
const STRIDE = 14

/** Goods on their way from the raised country to its buyers, or to it from its sellers. */
export class Flows {
  readonly object = new Group()
  /** where the routes end beside the country, for the labels; the largest partner first */
  ends: { who: number; share: number; place: Vector3 }[] = []
  /** places along the threads, which the labels have to leave clear */
  threads: Vector3[] = []
  private readonly level = new Spring(0)
  private readonly pace: Spring
  private readonly meshes: Mesh<InstancedBufferGeometry>[]
  private readonly numbers: InstancedInterleavedBuffer[]
  private readonly material: MeshStandardNodeMaterial
  private readonly uTime = uniform(0)
  private readonly uLevel = uniform(0)
  private readonly uSize = uniform(1)
  /** the first part of every way that stays empty, once the country the goods come from is out of sight */
  readonly cut = new Spring(0)
  private readonly uCut = uniform(0)
  /** until time starts to run, every model is on the stage with one item of no size: the card takes all of them in at once */
  private fresh = true
  private idle = 0
  /** seconds since the last change of the choice */
  private calm = 0
  private next: Load | Carry | null = null

  /** `still` = the reader has asked the system for less motion: the goods stand along their ways. */
  constructor(shapes: readonly BufferGeometry[], private readonly still = false) {
    this.pace = new Spring(still ? 0 : 1)
    this.object.matrixAutoUpdate = false
    this.material = goodsMaterial(attribute<'vec2'>('aWay', 'vec2').y as unknown as Node<'float'>, false)
    this.move(this.material)
    this.numbers = shapes.map(() => new InstancedInterleavedBuffer(new Float32Array(FLOW * STRIDE), STRIDE).setUsage(DynamicDrawUsage) as InstancedInterleavedBuffer)
    this.meshes = shapes.map((shape, n) => {
      const g = new InstancedBufferGeometry()
      for (const k of OWN) g.setAttribute(k, shape.getAttribute(k))
      g.setIndex(shape.index)
      for (let k = 0; k < 4; k++) g.setAttribute(`aPoint${k}`, new InterleavedBufferAttribute(this.numbers[n]!, 3, k * 3))
      g.setAttribute('aWay', new InterleavedBufferAttribute(this.numbers[n]!, 2, 12))
      g.instanceCount = 1
      const mesh = new Mesh(g, this.material)
      mesh.frustumCulled = false
      mesh.castShadow = true
      this.object.add(mesh)
      return mesh
    })
  }

  /** Shows other routes, or none; the ones before them fade first. */
  show(load: Load | Carry | null, atOnce = false): void {
    this.next = load
    this.calm = 0
    this.level.to(0, 0.35)
    this.wake()
    if (!atOnce) return
    this.level.set(load ? 1 : 0)
    this.uLevel.value = this.level.value
    this.fresh = false
    this.rest()
    if (load) this.load(load)
    this.next = null
  }

  /** The reader is here: the goods go on. */
  wake(): void {
    this.idle = 0
    if (!this.still) this.pace.to(1, 0.8)
  }

  /** True once the goods are on their way. */
  get open(): boolean {
    return this.level.target === 1
  }

  /** True while something moves. `ready` = the country has come up. */
  step(dt: number, ready: boolean): boolean {
    if (this.fresh && dt) {
      this.fresh = false
      this.rest()
    }
    this.idle += dt
    this.calm += dt
    if (this.idle > PATIENCE && this.pace.target) this.pace.to(0, 2)
    this.pace.step(dt)
    // While the years play, the choice changes twice a second; the goods wait for the last of them.
    if (this.next && ready && this.calm > 0.55 && this.level.value < 0.02) {
      this.load(this.next)
      this.next = null
      this.level.to(1, 1.1)
    }
    const changes = !this.level.resting || !this.cut.resting
    this.level.step(dt)
    this.cut.step(dt)
    this.uCut.value = this.cut.value
    this.uLevel.value = this.level.value
    if (changes && this.level.resting && !this.level.value) this.rest()
    if (!this.level.value) return changes || this.next !== null
    this.uTime.value = (this.uTime.value + (dt * this.pace.value) / JOURNEY) % 1000
    return changes || this.pace.value > 0.001
  }

  dispose(): void {
    for (const { geometry: g } of this.meshes) {
      for (const k of OWN) g.deleteAttribute(k) // the models belong to everybody
      g.setIndex(null)
      g.dispose()
    }
    this.material.dispose()
  }

  /** Nothing is on its way. One item of no size stays, so that the card has the material ready from the start. */
  private rest(): void {
    this.ends = []
    this.threads = []
    this.meshes.forEach((mesh, g) => {
      mesh.geometry.instanceCount = g ? 0 : 1
      mesh.visible = !g
    })
  }

  private load(load: Load | Carry): void {
    if ('ways' in load) return this.carry(load)
    this.cut.set(0)
    this.lead(load)
  }

  private carry({ ways, frame, size }: Carry): void {
    this.ends = []
    this.threads = []
    this.object.matrix.copy(frame)
    this.object.updateMatrixWorld(true)
    this.uSize.value = size
    const counts = new Uint16Array(this.meshes.length)
    ways.forEach(({ group, way }, n) => this.put(counts, group, way, (n * 0.61803) % 1, (n * 0.41421) % 1))
    this.send(counts)
  }

  private put(counts: Uint16Array, group: number, way: Way, start: number, tint: number): void {
    const { array } = this.numbers[group]!
    const row = counts[group]!++ * STRIDE
    way.forEach((p, i) => p.toArray(array, row + i * 3))
    array[row + 12] = start
    array[row + 13] = tint
  }

  private send(counts: Uint16Array): void {
    this.meshes.forEach((mesh, g) => {
      mesh.geometry.instanceCount = counts[g]!
      mesh.visible = counts[g]! > 0
      if (counts[g]) this.numbers[g]!.needsUpdate = true
    })
  }

  private lead({ country, box, at, all, direction, tall }: Load): void {
    this.object.matrix.copy(country.object.matrix)
    this.object.updateMatrixWorld(true)
    this.uSize.value = Math.max(0.5, country.itemRadius * 0.95)
    // No route ends where the words stand: to the left on a wide screen, at both sides of a tall one.
    const closed = tall ? [{ at: 180, half: 40 }, { at: 0, half: 40 }] : [{ at: 180, half: 38 }, ...(box[0] > 0.8 && box[1] < 0.85 ? [{ at: 0, half: 24 }] : [])]
    const angles = spread(all.map((r) => bearing(at, r)), 15, closed)
    const middle = new Vector3(0, FLOOR, 0)
    // Around a narrow country there is water enough for long ways.
    const reach: [number, number] = tall ? [Math.max(0.45, box[0]), Math.max(0.7, box[1])] : [Math.max(0.7, box[0]), Math.max(0.45, box[1])]
    const ways = angles.map((a) => path(middle, a, reach, 'sells'))
    this.ends = all.map((r, k) => ({ who: r.who, share: r.share, place: ways[k]![3] }))
    this.threads = ways.flatMap((way) => Array.from({ length: 20 }, (_, k) => along(way, 0.4 + k * 0.03)))

    const places = new Map<number, Vector3[]>()
    country.items.forEach((it, n) => {
      const g = country.turnover.to[n]!
      places.set(g, [...(places.get(g) ?? []), it.raised.clone().setY(FLOOR)])
    })
    const counts = new Uint16Array(this.meshes.length)
    itemsOf(all).forEach((groups, k) => {
      const end = this.ends[k]!.place
      const nearest = new Map<number, Vector3[]>()
      groups.forEach((g, n) => {
        if (!this.numbers[g]) return
        // It leaves from the nearest goods of its kind, so the way over the rest of the country is short.
        let near = nearest.get(g)
        if (!near) nearest.set(g, (near = (places.get(g) ?? [middle]).toSorted((a, b) => a.distanceToSquared(end) - b.distanceToSquared(end)).slice(0, 40)))
        const from = near[(n * 3) % near.length]!
        this.put(counts, g, path(from, angles[k]!, reach, direction), (n + 0.5) / groups.length + k * 0.137, (n * 0.61803 + k * 0.31) % 1)
      })
    })
    this.send(counts)
  }

  /** The same curve as along(), computed on the graphics card from the time. */
  private move(m: MeshStandardNodeMaterial): void {
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => attribute<'vec3'>(`aPoint${k}`, 'vec3') as Node<'vec3'>) as [Node<'vec3'>, Node<'vec3'>, Node<'vec3'>, Node<'vec3'>]
    const way = attribute<'vec2'>('aWay', 'vec2')
    const t = fract(this.uTime.add(way.x))
    const s = float(1).sub(t)
    const place = a.mul(s.mul(s).mul(s)).add(b.mul(s.mul(s).mul(t).mul(3))).add(c.mul(s.mul(t).mul(t).mul(3))).add(d.mul(t.mul(t).mul(t)))
    const size = smoothstep(this.uCut, this.uCut.add(0.07), t).mul(smoothstep(0, 0.1, s)).mul(this.uLevel).mul(this.uSize)
    const spin = t.mul(5).add(way.y.mul(6.283))
    const lean = sin(t.mul(Math.PI)).mul(0.55)
    const turned = (v: Node<'vec3'>) => {
      const [y, z] = [v.y.mul(cos(lean)).sub(v.z.mul(sin(lean))), v.y.mul(sin(lean)).add(v.z.mul(cos(lean)))]
      return vec3(v.x.mul(cos(spin)).add(z.mul(sin(spin))), y, z.mul(cos(spin)).sub(v.x.mul(sin(spin))))
    }
    m.positionNode = place.add(turned(positionGeometry).mul(size))
    m.normalNode = varying(transformNormalToView(turned(normalGeometry))).normalize()
  }
}

const OWN = ['position', 'normal', 'paint', 'surface'] as const
