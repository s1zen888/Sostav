import {
  BufferGeometry, DataTexture, DynamicDrawUsage, FloatType, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NearestFilter, RGBAFormat,
  Vector2, Vector3, Vector4, type Material, type MeshStandardNodeMaterial, type Node,
} from 'three/webgpu'
import {
  abs, acos, attribute, clamp, cos, cross, float, fract, instanceIndex, int, ivec2, min, mix, normalGeometry, normalize, positionGeometry, select, sin,
  smoothstep, textureLoad, transformNormalToView, uniform, varying, vec3,
} from 'three/tsl'
import { EASE_IN, EASE_OUT } from './motion'
import { KEEL, R, RISE } from './globe'
import { HOLE } from './allocate'
import type { Ground } from './ground'
import { goodsMaterial } from './surface'
import { CHANGE, LONGEST_DELAY, Turnover } from './turnover'

/** Seconds in which the ground of a cell reaches its new height. */
const LIFT = 0.9
const WIDTH = 512
/** Added to the height a cell goes to: once if the item that leaves is a hole, twice if the one that comes is. */
const OPEN = 16
/** How deep the ground of a cell falls when it breaks away. */
const FALL = 7

/** What an item of a list does: stands in its cell, leaves it, or comes into it. */
const [STANDS, LEAVES, COMES] = [0, 1, 2]

type Float = Node<'float'>

/** Four numbers for every cell, read by the graphics card while it places the items. */
function table(count: number): { data: Float32Array; texture: DataTexture } {
  const height = Math.ceil(count / WIDTH)
  const data = new Float32Array(WIDTH * height * 4)
  const texture = new DataTexture(data, WIDTH, height, RGBAFormat, FloatType)
  texture.minFilter = texture.magFilter = NearestFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return { data, texture }
}

interface Field { group: number; mesh: Mesh; cells: InstancedBufferAttribute }

/** The whole land in small models, unturned, in geographic coordinates. */
export class Planet {
  readonly object = new Group()
  readonly turnover: Turnover
  private readonly fields: Field[] = []
  private readonly tiles: Mesh
  private readonly own: DataTexture[]
  private readonly change: { data: Float32Array; texture: DataTexture }
  /** heights the cells go to, without the marks of the holes */
  private readonly goals: Float32Array
  private readonly uWave = uniform(0)
  private readonly uCentre = uniform(new Vector3(0, 0, 1))
  private readonly uNow = uniform(0)
  /** countries that are drawn apart: number, share of the cells left on the planet, twice; the third one below */
  private readonly uApart = uniform(new Vector4(-1, 0, -1, 0))
  private readonly uThird = uniform(new Vector2(-1, 0))
  private settled = true

  constructor(shapes: readonly BufferGeometry[], tile: BufferGeometry, private readonly ground: Ground, groups: Uint8Array, lifts: Float32Array) {
    const { count, dirs, turns, radii, caps, cells } = ground
    this.turnover = new Turnover(groups)
    const [where, what] = [table(count), table(count)]
    this.change = table(count)
    this.goals = lifts.slice()
    for (let n = 0; n < count; n++) {
      where.data.set([dirs[n]!.x, dirs[n]!.y, dirs[n]!.z, turns[n]!], n * 4)
      what.data.set([radii[n]!, caps[n]!, cells.country[n]!, 0], n * 4)
      this.change.data.set([lifts[n]!, lifts[n]! + this.open(n), -1e6, -1e6], n * 4)
    }
    this.own = [where.texture, what.texture, this.change.texture]
    this.tiles = this.field(tile, null, count)
    shapes.forEach((shape, group) => {
      const list = new InstancedBufferAttribute(new Float32Array(count), 1)
      list.setUsage(DynamicDrawUsage)
      this.fields.push({ group, mesh: this.field(shape, list, 0), cells: list })
    })
    this.list()
  }

  /** Moves the wave that builds the planet; it runs from `centre`, a place in the coordinates of the planet. */
  setWave(time: number, centre: Vector3): void {
    this.uWave.value = time
    this.uCentre.value.copy(centre)
    this.object.visible = time > 0
  }

  /** Leaves out the cells of up to three countries that are drawn on their own; `left` is the share still seen. */
  setApart(countries: readonly { country: number; left: number }[]): void {
    const [a, b, c] = countries
    this.uApart.value.set(a?.country ?? -1, a?.left ?? 0, b?.country ?? -1, b?.left ?? 0)
    this.uThird.value.set(c?.country ?? -1, c?.left ?? 0)
  }

  /** Changes goods and heights, beginning at the place `from`; `spread` is the delay of the furthest cell in seconds. */
  show(groups: Uint8Array, lifts: Float32Array, from: Vector3, now: number, spread = LONGEST_DELAY, renewed?: Uint8Array): void {
    const { goals, ground: { dirs, count } } = this
    const delay = new Float32Array(count)
    for (let n = 0; n < count; n++) delay[n] = (spread * (1 - dirs[n]!.dot(from))) / 2
    this.turnover.retarget(groups, delay, now, renewed)
    const { data, texture } = this.change
    for (let n = 0; n < count; n++) {
      const at = n * 4
      const p = Math.min(1, Math.max(0, (now - data[at + 2]!) / LIFT))
      if (goals[n] !== lifts[n]) {
        const waits = now < data[at + 2]!
        data[at] = data[at]! + (goals[n]! - data[at]!) * p * p * (3 - 2 * p)
        goals[n] = lifts[n]!
        data[at + 2] = waits ? Math.min(data[at + 2]!, now + delay[n]!) : p < 1 ? now : now + delay[n]!
      }
      data[at + 1] = goals[n]! + this.open(n)
      data[at + 3] = this.turnover.start[n]!
    }
    texture.needsUpdate = true
    this.settled = false
    this.list()
  }

  /** True while something is still changing. */
  step(now: number): boolean {
    this.uNow.value = now
    if (this.settled) return false
    if (now < Math.max(this.turnover.end, 0) + 0.1) return true
    this.turnover.settle(this.turnover.to)
    this.settled = true
    this.list()
    return false
  }

  dispose(): void {
    for (const { mesh } of [...this.fields, { mesh: this.tiles }]) {
      // The models belong to everybody, only the lists are this planet's own.
      for (const k of ['position', 'normal', 'paint', 'surface']) mesh.geometry.deleteAttribute(k)
      mesh.geometry.setIndex(null)
      mesh.geometry.dispose()
      ;(mesh.material as Material).dispose()
    }
    this.own.forEach((t) => t.dispose())
  }

  /** Writes down which cells show which goods. During a change the item that leaves and the one that comes are both listed. */
  private list(): void {
    const { from, to } = this.turnover
    const filled = new Uint32Array(256)
    const lists = this.fields.map((f) => f.cells.array as Float32Array)
    const add = (group: number, cell: number, role: number) => {
      const list = lists[group]
      if (list) list[filled[group]!++] = cell * 4 + role
    }
    for (let n = 0; n < to.length; n++) {
      if (from[n] === to[n]) add(to[n]!, n, STANDS)
      else {
        add(from[n]!, n, LEAVES)
        add(to[n]!, n, COMES)
      }
    }
    for (const { group, mesh, cells } of this.fields) {
      const count = filled[group]!
      ;(mesh.geometry as InstancedBufferGeometry).instanceCount = count
      mesh.visible = count > 0
      cells.clearUpdateRanges()
      cells.addUpdateRange(0, count)
      if (count) cells.needsUpdate = true
    }
  }

  private open(cell: number): number {
    const { from, to } = this.turnover
    return OPEN * ((from[cell] === HOLE ? 1 : 0) + (to[cell] === HOLE ? 2 : 0))
  }

  private field(shape: BufferGeometry, list: InstancedBufferAttribute | null, count: number): Mesh {
    const g = new InstancedBufferGeometry()
    for (const k of ['position', 'normal', 'paint', 'surface']) g.setAttribute(k, shape.getAttribute(k))
    g.setIndex(shape.index)
    g.instanceCount = count
    if (list) g.setAttribute('aCell', list)
    const code = list ? attribute<'float'>('aCell', 'float') : float(instanceIndex).mul(4)
    const cell = int(code.div(4).add(0.01).floor())
    const m = goodsMaterial(fract(float(cell).mul(0.61803)), false)
    this.place(m, cell as unknown as Node<'int'>, list ? (code.sub(float(cell).mul(4)) as unknown as Float) : null)
    const mesh = new Mesh(g, m)
    mesh.frustumCulled = false
    mesh.castShadow = !!list
    mesh.receiveShadow = true
    this.object.add(mesh)
    return mesh
  }

  private place(m: MeshStandardNodeMaterial, cell: Node<'int'>, role: Float | null): void {
    const at = ivec2(cell.mod(WIDTH), cell.div(WIDTH))
    const [where, what, change] = this.own.map((t) => textureLoad(t, at)) as unknown as [Node<'vec4'>, Node<'vec4'>, Node<'vec4'>]
    const dir = where.xyz
    const east = normalize(cross(vec3(0, 0, 1), dir))
    const south = cross(east, dir)

    // The same formula as waveUp() in globe.ts.
    const far = acos(clamp(dir.dot(this.uCentre), -1, 1)).div(Math.PI)
    const t = clamp(this.uWave.sub(far.mul(1 - RISE)).div(RISE), 0, 1)
    const up = float(1).sub(float(1).sub(t.pow(EASE_IN)).pow(EASE_OUT))
    const open = change.y.div(OPEN).floor()
    const lift = mix(change.x, change.y.sub(open.mul(OPEN)), smoothstep(0, 1, this.uNow.sub(change.z).div(LIFT)))
    const apart = this.uApart
    const left = select(what.z.equal(apart.x), apart.y, float(1)).mul(select(what.z.equal(apart.z), apart.w, float(1))).mul(select(what.z.equal(this.uThird.x), this.uThird.y, float(1)))

    const [c, s] = [cos(where.w), sin(where.w)]
    const turned = (v: typeof positionGeometry) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)))
    const p = turned(positionGeometry)
    const n = turned(normalGeometry as typeof positionGeometry)

    let size = what.x.mul(up).mul(left) as Float
    let foot = mix(float(R - 9), lift.add(R), up) as Float
    let y = p.y.mul(min(lift.add(KEEL), what.y)).mul(up) as Float
    // The same formulas as sizeAt() and groundAt() in turnover.ts.
    const phase = clamp(this.uNow.sub(change.w).div(CHANGE), 0, 1)
    if (!role) {
      const hole = select(phase.lessThan(0.5), open.mod(2), open.div(2).floor())
      const gone = smoothstep(0, 1, abs(float(1).sub(phase.mul(2)))).mul(hole)
      size = size.mul(float(1).sub(gone)) as Float
      foot = foot.sub(gone.mul(gone).mul(FALL)) as Float
    } else {
      const seen = select(role.lessThan(0.5), float(1), select(role.lessThan(1.5), phase.lessThan(0.5).select(float(1), float(0)), phase.lessThan(0.5).select(float(0), float(1))))
      const whole = smoothstep(0, 1, abs(float(1).sub(phase.mul(2)))).mul(seen)
      foot = foot.sub(float(1).sub(whole).mul(what.x).mul(0.8)) as Float
      size = size.mul(whole) as Float
      y = p.y.mul(size) as Float
    }
    m.positionNode = east.mul(p.x.mul(size)).add(south.mul(p.z.mul(size))).add(dir.mul(foot.add(y)))
    m.normalNode = varying(transformNormalToView(east.mul(n.x).add(dir.mul(n.y)).add(south.mul(n.z)))).normalize()
  }
}
