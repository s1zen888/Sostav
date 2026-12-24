import { BufferGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type MeshStandardNodeMaterial } from 'three/webgpu'
import { attribute } from 'three/tsl'
import { bend, EMPTY, strata } from './allocate'
import { arc, globeTurn, R, RAISED_ALTITUDE, RAISED_HALF, raise, waveUp } from './globe'
import { ease } from './motion'
import { goodsMaterial } from './surface'
import { Turnover } from './turnover'
import { Spring } from '../view/spring'

/** A country is always a thousand items, each one a thousandth of its trade. */
export const ITEMS = 1000
const SLAB = 1.15
/** How far the ground of an item falls when it breaks away, in sizes of an item. */
const FALL = 5
const Y = new Vector3(0, 1, 0)

/** The cell of the planet an item comes from. */
export interface Home {
  dir: Vector3
  /** radians, counter-clockwise from east, to the first corner */
  turn: number
  radius: number
  lift: number
  /** height of the block of ground under the goods */
  thick: number
}

/** A country in one year and one direction of trade. */
export interface Goods {
  /** group of every one of the thousand places */
  items: Uint8Array
  homes: readonly Home[]
  homeGroups: Uint8Array
  /** items that another supplier has brought instead of the same ones */
  renewed?: Uint8Array
}

export interface Place {
  country: number
  slot: { spacing: number; lon: number; lat: number }
  /** x east, y north for each of the thousand places */
  xy: Float32Array
}

/** Goods on the raised plate: the same layers as on the planet, in finer grain. */
export function lay(values: readonly number[], xy: Float32Array, order: ArrayLike<number>): Uint8Array {
  const north = Array.from({ length: xy.length / 2 }, (_, k) => xy[k * 2 + 1]! + bend(xy[k * 2]! * 1.6, xy[k * 2 + 1]! * 1.6) * 0.07)
  return strata(values, north, order)
}

/** Materials of the goods; shared by all countries, so they are compiled once. */
export interface Paints { coarse: MeshStandardNodeMaterial; fine: MeshStandardNodeMaterial }

export function createPaints(): Paints {
  const seed = attribute<'float'>('aSeed', 'float')
  return { coarse: goodsMaterial(seed, false), fine: goodsMaterial(seed, true) }
}

/** A place on the plate that two countries share; the plate stands wherever the reader looks. */
export interface Seat {
  x: number
  z: number
  /** 0 = over its own land, 1 = on the shared plate */
  amount: number
  /** from the plate to the planet */
  plate: Matrix4
}

interface Item {
  raised: Vector3
  raisedTurn: number
  delay: number
  seed: number
  home: Home
  /** several items can end up in one cell; only the first stays visible there */
  first: boolean
}

interface Field { near?: InstancedMesh; far: InstancedMesh }

const wrap = (a: number, step: number) => a - Math.round(a / step) * step
/** Hexagons look the same every 60°, so an item never has to turn further than 30°. */
const shortest = (a: number) => wrap(a, Math.PI / 3)

/**
 * The thousand items of one country, moving between the raised plate and the planet. Inside, the country lies on
 * top of the planet (y up); the object itself carries the turn that puts it in its geographic place. The buffers
 * belong to the object, not to the country, so going from country to country takes no memory on the graphics card.
 */
/** How high a picked place stands, in sizes of an item. */
const COLUMN = 8
/** Seconds in which the group under the pointer comes up. */
const LIFT = 0.45

export class Country {
  readonly object = new Group()
  readonly turnover = new Turnover(new Uint8Array(ITEMS).fill(EMPTY))
  items: Item[] = []
  itemRadius = 1
  country = -1
  /** groups whose close-up was needed in the last frame and has not been loaded */
  readonly wanted = new Set<number>()
  /** the group under the pointer rises a little above the others */
  focus: number | null = null
  /** null = over its own land */
  seat: Seat | null = null
  /** places that stand out while `out` is 1: the goods the words count */
  picked: Uint8Array | null = null
  readonly out = new Spring(0)

  private readonly fields: Field[]
  private readonly slab: InstancedMesh
  private readonly risen: Spring[]
  private readonly axis = new Vector3()
  /** cells per item where there are more cells than items, otherwise 1 */
  private cover = 1
  private later: Goods | null = null

  constructor(shapes: readonly BufferGeometry[], tile: BufferGeometry, private readonly paints: Paints = createPaints()) {
    this.object.matrixAutoUpdate = false
    this.fields = shapes.map((s) => ({ far: this.make(s, false, true) }))
    this.slab = this.make(tile, true, false)
    this.slab.count = ITEMS
    this.risen = shapes.map(() => new Spring(0))
  }

  /** Puts a country in place of the one before, without any movement. */
  take(place: Place, goods: Goods): void {
    const { slot, xy } = place
    this.country = place.country
    const turn = globeTurn(slot.lon, slot.lat)
    this.axis.set(0, 0, 1).applyMatrix4(turn)
    this.object.matrix.copy(turn).transpose()
    this.object.updateMatrixWorld(true)
    this.itemRadius = (slot.spacing * RAISED_HALF) / Math.sqrt(3)
    this.items = Array.from({ length: xy.length / 2 }, (_, n) => {
      const raised = new Vector3(xy[n * 2]! * RAISED_HALF, 0, -xy[n * 2 + 1]! * RAISED_HALF)
      const seed = (n * 0.61803398875) % 1
      return {
        raised, seed, first: false, home: goods.homes[0]!,
        raisedTurn: Math.PI / 6 + (Math.floor(seed * 6) * Math.PI) / 3,
        delay: (raised.length() / (RAISED_HALF * 1.3)) * 0.35,
      }
    })
    this.turnover.settle(goods.items)
    this.focus = null
    this.risen.forEach((r) => r.set(0))
    this.picked = null
    this.out.set(0)
    this.settleIn(goods)
  }

  /** Another year or direction: only the items that differ are replaced, `spread` is the delay of the furthest one. */
  change(goods: Goods, now: number, spread: number): void {
    const wide = RAISED_HALF * 1.45
    this.turnover.retarget(goods.items, Float32Array.from(this.items, (i) => (spread * Math.min(wide, i.raised.length())) / wide), now, goods.renewed)
    this.later = goods
  }

  /** Share of the country's own cells that the planet should draw at moment u, see `cover`. */
  left(u: number): number {
    return this.cover > 1 ? this.handover(1 - raise(u).amount) : 0
  }

  /** Hands over the close-up of a group once it has arrived; until then the middle model stands in. */
  refine(group: number, shape: BufferGeometry): void {
    const f = this.fields[group]
    if (f && !f.near) f.near = this.make(shape, true, true)
    this.wanted.delete(group)
  }

  hasDetail(group: number): boolean {
    return !!this.fields[group]?.near
  }

  /** True while the goods change or a group rises, that is while a still camera needs new frames. */
  busy(now: number): boolean {
    return now < this.turnover.end || !this.out.resting || this.risen.some((r, g) => !r.resting || r.target !== (g === this.focus ? 1 : 0))
  }

  /**
   * `viewer` is where the camera is, in the coordinates of the planet. Where the planet is not built, a landed country
   * is not seen either: `edge` holds the moment of the planet's wave and the place it runs from.
   */
  update(u: number, viewer: Vector3, nearLimit: number, now: number, dt: number, edge?: { wave: number; centre: Vector3 }): void {
    const inside = new Matrix4().copy(this.object.matrix).transpose()
    const eye = viewer.clone().applyMatrix4(inside)
    const from = edge?.centre.clone().applyMatrix4(inside)
    const { amount } = raise(u)
    const down = 1 - amount
    if (this.later && (amount === 1 || amount === 0)) this.settleIn(this.later)
    this.risen.forEach((r, g) => {
      r.to(g === this.focus ? 1 : 0, LIFT)
      r.step(dt)
    })
    this.out.step(dt)

    const [pos, foot, up, east, south, scale] = [0, 1, 2, 3, 4, 5].map(() => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3]
    const [m, basis, turn, spin, tilt] = [new Matrix4(), new Matrix4(), new Quaternion(), new Quaternion(), new Quaternion()]
    const near = new Uint16Array(this.fields.length)
    const far = new Uint16Array(this.fields.length)
    const merged = 1 + (Math.sqrt(this.cover) - 1) * (1 - this.handover(down))
    this.wanted.clear()
    const seat = this.seat && this.seat.amount > 0 ? this.seat : null
    const plate = seat && inside.clone().multiply(seat.plate)
    const top = plate ? arc(Y, new Vector3(0, 1, 0).applyMatrix4(plate), seat!.amount, new Vector3()).normalize() : Y
    const [own, round] = [new Vector3(), new Vector3()]

    this.items.forEach((it, n) => {
      const k = ease(Math.min(1, Math.max(0, (down - it.delay * 0.6) / (1 - 0.35 * 0.6))))
      foot.copy(it.raised).setY(R + RAISED_ALTITUDE)
      if (plate) {
        own.copy(foot)
        arc(own, foot.set(own.x + seat!.x, own.y, own.z + seat!.z).applyMatrix4(plate), seat!.amount, foot)
      }
      pos.copy(it.home.dir).multiplyScalar(R + it.home.lift)
      if (plate) arc(foot, pos, k, round)
      pos.lerpVectors(foot, pos, k)
      if (plate) pos.lerp(round, seat!.amount) // from the plate the way home may lead around half the planet
      up.lerpVectors(top, it.home.dir, k).normalize()
      east.crossVectors(this.axis, up).normalize()
      south.crossVectors(east, up)
      basis.makeBasis(east, up, south)
      let radius = (this.itemRadius + (it.home.radius * merged - this.itemRadius) * k) * (it.first ? 1 : 1 - k)
      if (from) radius *= 1 + (waveUp(edge!.wave, Math.acos(Math.min(1, Math.max(-1, it.home.dir.dot(from)))) / Math.PI) - 1) * k

      // A picked place stands on a column of its own.
      const column = (this.picked?.[n] ? this.out.value : 0) * this.itemRadius * COLUMN * (1 - k)
      pos.addScaledVector(up, column)
      const thick = SLAB + (it.home.thick - SLAB) * k ** 6 + column
      spin.setFromAxisAngle(Y, Math.PI / 6 + shortest(it.home.turn - Math.PI / 6) * k)
      turn.setFromRotationMatrix(basis).multiply(spin)
      const ground = this.turnover.groundAt(n, now)
      // At home it stands on the land that is drawn there anyway.
      const wide = Math.max(1e-4, radius * ground * (1 - k ** 8))
      foot.copy(pos).addScaledVector(up, -((1 - ground) ** 2) * FALL * radius)
      this.slab.setMatrixAt(n, m.compose(foot, turn, scale.set(wide, thick * Math.max(0.05, ground), wide)))

      const group = this.turnover.groupAt(n, now)
      const f = this.fields[group]
      if (!f) return
      const whole = this.turnover.sizeAt(n, now)
      spin.setFromAxisAngle(Y, it.raisedTurn + shortest(it.home.turn - it.raisedTurn) * k)
      turn.setFromRotationMatrix(basis).multiply(spin)
      let size = radius
      if (whole < 1) {
        // An item tips over and sinks into its block, the next one rises out of it.
        turn.multiply(tilt.setFromAxisAngle(tipping, (1 - whole) * 1.35))
        pos.addScaledVector(up, -(1 - whole) * radius)
        size = radius * (0.3 + 0.7 * whole) * Math.min(1, whole * 12)
      }
      pos.addScaledVector(up, this.risen[group]!.value * this.itemRadius * 1.5 * (1 - k))
      const close = pos.distanceTo(eye) < nearLimit * radius
      if (close && !f.near) this.wanted.add(group)
      const mesh = close && f.near ? f.near : f.far
      const at = mesh === f.near ? near[group]!++ : far[group]!++
      mesh.setMatrixAt(at, m.compose(pos, turn, scale.setScalar(Math.max(1e-4, size))))
      ;(mesh.geometry.getAttribute('aSeed') as InstancedBufferAttribute).setX(at, it.seed)
    })
    this.fields.forEach((f, g) => {
      send(f.far, far[g]!)
      if (f.near) send(f.near, near[g]!)
    })
    this.slab.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    for (const mesh of this.object.children as InstancedMesh[]) {
      // The models belong to everybody, only the numbers of the copies are this country's own.
      const g = mesh.geometry
      for (const k of Object.keys(g.attributes)) if (k !== 'aSeed') g.deleteAttribute(k)
      g.setIndex(null)
      g.dispose()
      mesh.dispose()
    }
  }

  private handover(down: number): number {
    const x = Math.min(1, Math.max(0, (down - 0.75) / 0.25))
    return x * x * (3 - 2 * x)
  }

  /** Gives every item a cell on the planet that shows the same goods. */
  private settleIn({ items, homes, homeGroups }: Goods): void {
    this.later = null
    this.cover = Math.max(1, homes.length / items.length)
    const rank = new Map<number, { cells: number[]; size: number; seen: number }>()
    items.forEach((g) => {
      const r = rank.get(g) ?? { cells: [], size: 0, seen: 0 }
      r.size++
      rank.set(g, r)
    })
    homeGroups.forEach((g, n) => rank.get(g)?.cells.push(n))
    const taken = new Set<number>()
    items.forEach((group, n) => {
      const r = rank.get(group)!
      const order = r.cells.length ? Math.floor((r.seen++ * r.cells.length) / r.size) : -1
      const at = order >= 0 ? r.cells[order]! : Math.floor((n * homes.length) / items.length)
      const it = this.items[n]!
      it.first = order >= 0 && !taken.has(at)
      if (it.first) taken.add(at)
      const home = homes[at]!
      it.home = { ...home, dir: home.dir.clone().applyMatrix4(new Matrix4().copy(this.object.matrix).transpose()) }
    })
  }

  private make(shape: BufferGeometry, fine: boolean, shadow: boolean): InstancedMesh {
    const g = new BufferGeometry()
    for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a)
    g.setIndex(shape.index)
    const seed = new InstancedBufferAttribute(new Float32Array(ITEMS), 1)
    seed.setUsage(DynamicDrawUsage)
    g.setAttribute('aSeed', seed)
    const mesh = new InstancedMesh(g, fine ? this.paints.fine : this.paints.coarse, ITEMS)
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    this.object.add(mesh)
    return mesh
  }
}

const tipping = new Vector3(0.8, 0, 0.6)

function send(mesh: InstancedMesh, count: number): void {
  mesh.count = count
  mesh.visible = count > 0
  if (!count) return
  mesh.instanceMatrix.needsUpdate = true
  mesh.geometry.getAttribute('aSeed').needsUpdate = true
}
