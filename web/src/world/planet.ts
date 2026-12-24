import {
  Color, type Matrix4,  BufferGeometry, DataTexture, DynamicDrawUsage, FloatType, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NearestFilter, RGBAFormat,
  Vector2, Vector3, Vector4, type Material, type MeshStandardNodeMaterial, type Node,
} from 'three/webgpu'
import {
  abs, acos, attribute, clamp, cos, cross, float, fract, int, ivec2, mix, normalGeometry, normalize, positionGeometry, select, sin,
  smoothstep, textureLoad, transformNormalToView, uniform, varying, vec3, vec4,
} from 'three/tsl'
import { EASE_IN, EASE_OUT } from './motion'
import { Crop } from './crop'
import { capMaterial, lineMaterial, Pen, wallMaterial, type Standing } from './drawn'
import { R, RISE } from './globe'
import { HOLE } from './allocate'
import { ICE } from '../data/load'
import type { Ground } from './ground'
import { middles, outline } from './outline'
import { lid } from './prism'
import { STYLE } from './style'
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
  /** width of the lines, and what the pointer is on */
  readonly pen = new Pen()
  /** the land without the goods: whole hexagons, cut ones, the sides, the lines */
  private readonly land: Mesh[]
  private readonly crop: Crop
  private readonly missing: Mesh
  /** whole hexagons: with their sides while ground is missing or rising, otherwise only the tops */
  private readonly blocks: Mesh
  private readonly tops: Mesh
  private holes = false
  private readonly glow: Mesh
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
    const { count, dirs, turns, radii, stands, sizes, cells } = ground
    this.turnover = new Turnover(groups)
    const [where, what, spot] = [table(count), table(count), table(count)]
    this.change = table(count)
    this.goals = lifts.slice()
    for (let n = 0; n < count; n++) {
      where.data.set([dirs[n]!.x, dirs[n]!.y, dirs[n]!.z, turns[n]!], n * 4)
      what.data.set([radii[n]!, sizes[n]!, cells.country[n]!, cells.status[n] === ICE ? 1 : 0], n * 4)
      spot.data.set([stands[n]!.x, stands[n]!.y, stands[n]!.z, turns[n]!], n * 4)
      this.change.data.set([lifts[n]!, lifts[n]! + this.open(n), -1e6, -1e6], n * 4)
    }
    this.own = [where.texture, what.texture, this.change.texture, spot.texture]
    const whole = new InstancedBufferAttribute(Float32Array.from(ground.whole, (n) => n * 4), 1)
    const { caps, lines, sides } = outline(ground.land, ground.radii)
    const stand = (cell: Node<'int'>, dir?: Node<'vec3'>) => this.stand(cell, 0, dir)
    const drawn = (shape: BufferGeometry, material: Material, order = 0) => {
      const mesh = new Mesh(shape, material)
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      mesh.renderOrder = order
      this.object.add(mesh)
      return mesh
    }
    this.crop = new Crop(lines, middles(lines, dirs), ['aEnds', 'aEdge'])
    this.missing = drawn(sides, wallMaterial(stand, this.pen))
    this.glow = drawn(lines, lineMaterial(stand, this.pen, 'glow'), 1)
    this.blocks = this.field(tile, whole, ground.whole.length)
    this.tops = this.field(lid(tile), whole, ground.whole.length)
    this.land = [
      this.blocks, this.tops, drawn(caps, capMaterial(stand, this.pen)), drawn(lines, wallMaterial(stand, this.pen)),
      drawn(lines, lineMaterial(stand, this.pen, 'casing'), 2), drawn(lines, lineMaterial(stand, this.pen, 'line'), 3), this.missing, this.glow,
    ]
    shapes.forEach((shape, group) => {
      const list = new InstancedBufferAttribute(new Float32Array(count), 1)
      list.setUsage(DynamicDrawUsage)
      this.fields.push({ group, mesh: this.field(shape, list, 0, true), cells: list })
    })
    this.list()
  }

  /** Moves the wave that builds the planet; it runs from `centre`, a place in the coordinates of the planet. */
  setWave(time: number, centre: Vector3): void {
    this.uWave.value = time
    this.uCentre.value.copy(centre)
    this.object.visible = time > 0
    this.sides(time < 1)
  }

  /** Tells where the camera is; `lens` takes places on the planet to the window. */
  look(eye: Vector3, lens: Matrix4): void {
    this.crop.look(eye, lens)
  }

  private rising = true
  /** Shows the sides of the ground when they can be seen. */
  private sides(rising = this.rising): void {
    this.rising = rising
    this.blocks.visible = rising || this.holes
    this.tops.visible = !this.blocks.visible
    this.missing.visible = this.holes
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
    const { x: _, y: first, w: second } = this.pen.hot.value
    this.glow.visible = Math.max(first, second) > 0.005
    if (this.settled) return false
    if (now < Math.max(this.turnover.end, 0) + 0.1) return true
    this.turnover.settle(this.turnover.to)
    this.settled = true
    this.list()
    return false
  }

  dispose(): void {
    const own = this.land.slice(2)
    for (const mesh of [...this.fields.map((f) => f.mesh), ...this.land]) {
      // The models belong to everybody, only the lists are this planet's own.
      if (!own.includes(mesh)) {
        for (const k of ['position', 'normal', 'paint', 'surface']) mesh.geometry.deleteAttribute(k)
        mesh.geometry.setIndex(null)
      }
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
    let holes = false
    for (let n = 0; n < to.length; n++) {
      holes ||= from[n] === HOLE || to[n] === HOLE
      if (from[n] === to[n]) add(to[n]!, n, STANDS)
      else {
        add(from[n]!, n, LEAVES)
        add(to[n]!, n, COMES)
      }
    }
    this.holes = holes
    this.sides()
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

  private field(shape: BufferGeometry, list: InstancedBufferAttribute, count: number, goods = false): Mesh {
    const g = new InstancedBufferGeometry()
    for (const k of ['position', 'normal', 'paint', 'surface']) g.setAttribute(k, shape.getAttribute(k))
    g.setIndex(shape.index)
    g.instanceCount = count
    g.setAttribute('aCell', list)
    const code = attribute<'float'>('aCell', 'float')
    const cell = int(code.div(4).add(0.01).floor())
    const m = goodsMaterial(goods ? fract(float(cell).mul(0.61803)) : float(0.4), false)
    this.place(m, cell as unknown as Node<'int'>, goods ? (code.sub(float(cell).mul(4)) as unknown as Float) : null)
    const mesh = new Mesh(g, m)
    mesh.frustumCulled = false
    mesh.castShadow = goods
    mesh.receiveShadow = true
    this.object.add(mesh)
    return mesh
  }

  /** `at`: 0 = the centre of the cell, 1 = where its goods stand. */
  private stand(cell: Node<'int'>, at: 0 | 1, beside?: Node<'vec3'>): Standing & { what: Node<'vec4'>; turn: Float; phase: Float } {
    const texel = ivec2(cell.mod(WIDTH), cell.div(WIDTH))
    const [where, what, change] = [this.own[at ? 3 : 0]!, this.own[1]!, this.own[2]!].map((t) => textureLoad(t, texel)) as unknown as [Node<'vec4'>, Node<'vec4'>, Node<'vec4'>]
    const dir = beside ?? where.xyz
    const east = normalize(cross(vec3(0, 0, 1), dir))
    const south = cross(east, dir)

    // The same formula as waveUp() in globe.ts.
    const far = acos(clamp(dir.dot(this.uCentre), -1, 1)).div(Math.PI)
    const time = clamp(this.uWave.sub(far.mul(1 - RISE)).div(RISE), 0, 1)
    const up = float(1).sub(float(1).sub(time.pow(EASE_IN)).pow(EASE_OUT)) as Float
    const open = change.y.div(OPEN).floor()
    const lift = mix(change.x, change.y.sub(open.mul(OPEN)), smoothstep(0, 1, this.uNow.sub(change.z).div(LIFT)))
    // The same formulas as sizeAt() and groundAt() in turnover.ts.
    const phase = clamp(this.uNow.sub(change.w).div(CHANGE), 0, 1) as Float
    const hole = select(phase.lessThan(0.5), open.mod(2), open.div(2).floor())
    const gone = smoothstep(0, 1, abs(float(1).sub(phase.mul(2)))).mul(hole)
    const foot = mix(float(R - 9), lift.add(R).add(this.pen.heat(what.z as Float).mul(STYLE.hot.lift)), up).sub(gone.mul(gone).mul(FALL)) as Float
    const shown = mix(float(R - STYLE.sea.depth - 1.5), foot, this.pen.over(dir as never)) as Float
    return { dir, east, south, foot: shown, ice: what.w, whole: float(1).sub(gone) as Float, country: what.z as Float, what, turn: where.w as Float, up, phase } as never
  }

  private place(m: MeshStandardNodeMaterial, cell: Node<'int'>, role: Float | null): void {
    const { dir, east, south, foot, ice, whole, country, what, turn, up, phase } = this.stand(cell, role ? 1 : 0)
    const [c, s] = [cos(turn), sin(turn)]
    const turned = (v: typeof positionGeometry) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)))
    const p = turned(positionGeometry)
    const n = turned(normalGeometry as typeof positionGeometry)

    let [size, height, y] = [what.x.mul(up).mul(whole).mul(foot.div(R)) as Float, foot, p.y.mul(1.5).mul(up) as Float]
    if (role) {
      const apart = this.uApart
      const left = select(country.equal(apart.x), apart.y, float(1)).mul(select(country.equal(apart.z), apart.w, float(1))).mul(select(country.equal(this.uThird.x), this.uThird.y, float(1)))
      const seen = select(role.lessThan(0.5), float(1), select(role.lessThan(1.5), phase.lessThan(0.5).select(float(1), float(0)), phase.lessThan(0.5).select(float(0), float(1))))
      const there = smoothstep(0, 1, abs(float(1).sub(phase.mul(2)))).mul(seen)
      height = foot.sub(float(1).sub(there).mul(what.y).mul(0.8)) as Float
      size = what.y.mul(up).mul(left).mul(there) as Float
      y = p.y.mul(size) as Float
    }
    m.positionNode = east.mul(p.x.mul(size)).add(south.mul(p.z.mul(size))).add(dir.mul(height.add(y)))
    m.normalNode = varying(transformNormalToView(east.mul(n.x).add(dir.mul(n.y)).add(south.mul(n.z)))).normalize()
    const light = varying(this.pen.light(country))
    const ground = new Color(STYLE.ground.colour)
    const calm = this.pen.map.mul(float(1).sub(this.pen.near)).mul(role ? STYLE.ground.calm : 0)
    const own = m.colorNode as Node<'vec4'>
    const snow = new Color(STYLE.ground.ice)
    const bare = role ? own.xyz : mix(own.xyz, vec3(snow.r, snow.g, snow.b), varying(ice))
    // A mirror as large as a country would drown its colour, so on the map everything shines softly.
    m.roughnessNode = mix(m.roughnessNode as Float, (m.roughnessNode as Float).max(STYLE.ground.dull), this.pen.map)
    m.colorNode = vec4(mix(bare, vec3(ground.r, ground.g, ground.b), calm).mul(light), own.w)
  }
}
