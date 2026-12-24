import { color, float, fog, mix, positionView, screenUV, smoothstep, uniform, vec2 } from 'three/tsl'
import { Group, Raycaster, Vector2, Vector3, type PerspectiveCamera, type WebGPURenderer } from 'three/webgpu'
import type { Library } from '../data/library'
import { loadOrder, loadPop, NO_COUNTRY, rowOf, type Composition, type Direction, type Meta } from '../data/load'
import { createLens, type Lens } from '../engine/lens'
import { LOOKS, TOP, type Look } from '../engine/quality'
import type { Stage } from '../engine/stage'
import { cameraAt, closeUp } from '../shot/camera'
import { START, type State } from '../state/state'
import { itemAt, Picker } from '../view/pick'
import { Spring } from '../view/spring'
import { apart, Pilot } from '../view/view'
import { Country, createPaints, lay, type Goods } from './country'
import { Flows, routes, type Busy } from './flows'
import { direction as placeOf, globeTurn, R, RAISED_ALTITUDE, wave } from './globe'
import { Ground, type Orders, type People } from './ground'
import { loadDetail, loadShapes, type Shapes } from './models'
import { deepest } from './places'
import { Planet } from './planet'
import { prism } from './prism'
import { LONGEST_DELAY } from './turnover'

/** The country of the opening shot. */
export const HOME = 'AGO'
/** Moments of the flight at which a country is up on its plate, and at which it has just landed. */
const [UP, LANDED] = [0.5, 0.74]
/** While the years play, the wave has to be shorter than a year. */
const HURRIED = 0.3
/** How far a raised country can be dragged aside, degrees. */
const REACH = 13

interface Kit {
  meta: Meta
  library: Library
  orders: Orders
  people: People
  shapes: Shapes
}

/** Goods of the whole planet in one year and direction. */
interface Trade {
  direction: Direction
  year: number
  comp: Composition
  groups: Uint8Array
  lifts: Float32Array
}

/** A country drawn on its own. `rise` runs along the same line as the flight: 0.5 = up, 0.74 = landed. */
interface Live { rig: Country; rise: Spring; leaving: boolean; xy: Float32Array }

export type Hit = { kind: 'item'; country: number; group: number } | { kind: 'land'; country: number | null; status: number }

/** Where a route ends on the screen, in pixels, and which way it leads there. */
export interface End { who: number; share: number; x: number; y: number; out: [number, number] }

/** Ends of all routes, and the places on the screen that the goods take up; `radius` of one item, pixels. */
export interface Ends { list: End[]; busy: Busy; radius: number }

const nextFrame = () => new Promise((r) => requestAnimationFrame(r))

export class World {
  readonly pilot: Pilot
  readonly lens: Lens
  readonly home: number
  /** groups of goods in the opening country, of a thousand */
  opening = 0
  private readonly paints = createPaints()
  private readonly rigs: Country[]
  private readonly flows: Flows
  /** ends of the routes while the view is at rest, otherwise null; a new object whenever they have changed */
  ends: Ends | null = null
  /** width and height of the stage, pixels */
  size: [number, number] = [innerWidth, innerHeight]
  private live: Live[] = []
  private readonly globe = new Group()
  private readonly tile = prism(-1, 0, '#b9b3a4', 0, 0.85)
  private readonly fogRange = uniform(new Vector2(1e4, 2e4))
  private readonly hero = new Vector3(0, R, 0)
  private look: Look = LOOKS[TOP]!
  private planet!: Planet
  private picker!: Picker
  private waiting: Ground | null = null
  /** While the page loads, everything throws a shadow, so that the card meets every program of the flight before it starts. */
  rehearsing = false
  private target: number | null = null
  private telling = true
  /** 1 on the map, where a raised country leaves room for the words */
  private readonly lifted = new Spring(0)
  private seconds = 1
  private ticket = 0
  private now = 0
  private dirty = true
  private readonly asked = new Set<number>()

  private constructor(renderer: WebGPURenderer, private readonly stage: Stage, private readonly camera: PerspectiveCamera, private readonly kit: Kit, private ground: Ground, private trade: Trade, start: State) {
    this.lens = createLens(renderer, stage.scene, camera)
    this.home = this.index(HOME)!
    const at = kit.meta.countries[this.index(start.country) ?? this.home]!.slot!
    this.pilot = new Pilot({ lon: at.lon, lat: at.lat, u: 1, zoom: 1 })
    this.rigs = [0, 1].map(() => new Country(kit.shapes.country, this.tile, this.paints))
    this.globe.matrixAutoUpdate = false
    this.flows = new Flows(kit.shapes.country, matchMedia('(prefers-reduced-motion: reduce)').matches)
    this.globe.add(...this.rigs.map((r) => r.object), this.flows.object)
    this.settlePlanet()
    stage.scene.add(this.globe)
    this.atmosphere()
  }

  static async load(renderer: WebGPURenderer, stage: Stage, camera: PerspectiveCamera, meta: Meta, library: Library, start: State, grid: 3 | 4): Promise<World> {
    const [orders, people, shapes, ground, comp] = await Promise.all([
      loadOrder(meta), loadPop(meta), loadShapes(meta.groups.map((g) => g.id)), Ground.load(grid, meta), library.comp(start.direction, start.year),
    ])
    const kit = { meta, library, orders, people, shapes }
    const world = new World(renderer, stage, camera, kit, ground, trade(kit, ground, comp, start.direction, start.year), start)
    if (start.mode === 'story') await world.openStory()
    else await world.show(start, true)
    return world
  }

  // ---- what the reader has chosen

  /** Flies to a view. With `atOnce` everything is in place in the first frame. */
  async show(state: State, atOnce = false, hurried = false): Promise<void> {
    const ticket = ++this.ticket
    const target = this.index(state.country)
    const { library } = this.kit
    this.swapGrid()
    if (atOnce) this.steer(target, true)
    else if (target !== this.target || this.telling) this.steer(target, false)
    this.telling = false
    if (atOnce) this.lifted.set(1)
    else this.lifted.to(1, 1.2)
    this.flows.show(null)
    // Without its partners a country is still worth seeing, without its goods or its shape it is not.
    const [comp, xy, partners] = await Promise.all([
      library.comp(state.direction, state.year), target === null ? null : library.slots(state.country!), target === null ? null : library.partners(state.country!).catch(() => null),
    ]).catch((err: unknown) => {
      if (ticket === this.ticket && target !== null && !this.live.some((l) => l.rig.country === target && !l.leaving)) {
        this.steer(null, false) // nothing would come up under the camera
        this.choose(null, null, false)
      }
      throw err
    })
    if (ticket !== this.ticket) return
    if (state.direction !== this.trade.direction || state.year !== this.trade.year) {
      const next = trade(this.kit, this.ground, comp, state.direction, state.year)
      if (!atOnce) await nextFrame() // sorting the goods and sending them to the card do not fit into one frame
      if (ticket !== this.ticket) return
      this.trade = next
      this.picker.lifts = next.lifts
      const { lon, lat } = this.pilot.view
      this.planet.show(next.groups, next.lifts, placeOf(lon, lat), this.now, hurried ? HURRIED : LONGEST_DELAY)
      for (const l of this.live) l.rig.change(this.goods(l.rig.country, l.xy), this.now, hurried ? HURRIED : LONGEST_DELAY)
    }
    this.choose(target, xy, atOnce)
    const mine = this.live.find((l) => l.rig.country === target)
    if (mine && partners) {
      const { meta } = this.kit
      const slot = meta.countries[target!]!.slot!
      const all = routes(partners.of(state.direction, state.year), meta)
      this.flows.show({ country: mine.rig, box: slot.box, at: slot, all, direction: state.direction, tall: this.camera.aspect < 1 })
    }
    this.dirty = true
  }

  /** Puts the opening country in its place, ready for `story`. */
  async openStory(): Promise<void> {
    const ticket = ++this.ticket
    const { library, meta } = this.kit
    const [comp, xy] = await Promise.all([library.comp(START.direction, START.year), library.slots(HOME)])
    if (ticket !== this.ticket) return
    if (this.trade.direction !== START.direction || this.trade.year !== START.year) {
      this.trade = trade(this.kit, this.ground, comp, START.direction, START.year)
      this.settlePlanet()
    }
    const values = comp.of(this.home)
    const top = values.indexOf(Math.max(...values))
    const shape = await loadDetail(meta.groups[top]!.id) // the shot opens on this one
    if (ticket !== this.ticket) return
    const rig = this.rigs[0]!
    this.flows.show(null)
    this.live = [{ rig, xy, rise: new Spring(1), leaving: false }]
    rig.take({ country: this.home, slot: meta.countries[this.home]!.slot!, xy }, this.goods(this.home, xy))
    rig.refine(top, shape)
    this.target = null
    this.telling = true
    this.lifted.set(0)
    this.pilot.hold(null)
    const shown = rig.items.map((_, n) => rig.turnover.to[n] === top)
    // Open deep inside the largest patch, where nothing but this product is in sight.
    this.hero.copy(rig.items[deepest(rig.items.map((i) => i.raised), shown)]!.raised)
    this.opening = shown.filter(Boolean).length
    this.dirty = true
  }

  /** Moment `u` of the opening flight. */
  story(u: number): void {
    const { lon, lat } = this.kit.meta.countries[this.home]!.slot!
    this.pilot.set({ lon, lat, u, zoom: 1 })
    this.live[0]?.rise.set(u)
    this.dirty = true
  }

  /** The window has changed its shape. */
  resized(): void {
    this.dirty = true
    this.ends = null
    if (this.target !== null && !this.telling && this.pilot.resting) this.pilot.set({ zoom: this.closeness(this.target) })
  }

  /** Asks for the next frame although nothing moves. */
  touch(): void {
    this.dirty = true
  }

  // ---- time

  /** Moves everything on; true when the picture has changed and has to be drawn. */
  step(now: number, dt: number): boolean {
    this.now = now
    let moving = !this.pilot.resting || !this.lifted.resting
    this.lifted.step(dt)
    this.pilot.step(dt)
    for (const l of this.live) {
      if (!l.rise.resting) moving = true
      l.rise.step(dt)
      if (l.rig.busy(now)) moving = true
    }
    const before = this.live.length
    this.live = this.live.filter((l) => !l.leaving || l.rise.value < LANDED)
    if (this.live.length < before) moving = true
    if (this.planet.step(now)) moving = true
    const up = this.live.find((l) => l.rig.country === this.target)
    if (this.flows.step(dt, !!up && up.rise.value < UP + 0.01 && !up.rig.busy(now))) moving = true
    if (!moving && !this.dirty) return false
    this.dirty = false
    this.place(dt)
    if (!this.flows.open || !this.pilot.arrived || !this.lifted.resting) this.ends = null
    else this.ends ??= this.project()
    return true
  }

  /** The reader is here: what has stopped to save the battery goes on. */
  wake(): void {
    this.flows.wake()
  }

  /** Pixels of a drag turn into degrees, so the ground stays under the finger. */
  drag(dx: number, dy: number): void {
    const [lon, lat] = this.degrees(dx, dy)
    this.pilot.drag(-lon, -lat)
  }

  /** Comes closer to a point of the window. */
  zoom(factor: number, x: number, y: number): void {
    const [right, down] = this.shot().shift
    this.pilot.closer(factor, this.degrees(x - this.size[0] * (0.5 + right), y - this.size[1] * (0.5 + down)))
  }

  /** Pixels to the right and down as degrees to the east and to the north. */
  private degrees(dx: number, dy: number): [number, number] {
    const s = this.shot()
    const depth = this.target !== null ? s.focus : s.position.length() - R
    const each = ((2 * Math.tan((s.fov * Math.PI) / 360) * depth) / this.size[1] / R) * (180 / Math.PI)
    return [(dx * each) / Math.max(0.35, Math.cos((this.pilot.view.lat * Math.PI) / 180)), -dy * each]
  }

  /** True when nothing is on its way: the camera has arrived and the chosen country has come up. */
  get still(): boolean {
    return this.pilot.arrived && (this.target === null || this.live.some((l) => l.rig.country === this.target && !l.leaving && l.rise.value < 0.6))
  }

  /** What lies under a point of the window. */
  hit(x: number, y: number): Hit | null {
    this.camera.updateMatrixWorld()
    const caster = new Raycaster()
    caster.setFromCamera(new Vector2((x / this.size[0]) * 2 - 1, 1 - (y / this.size[1]) * 2), this.camera)
    const ray = caster.ray.applyMatrix4(this.globe.matrix.clone().transpose())
    const up = this.live.find((l) => !l.leaving && l.rise.value < 0.6)
    if (up) {
      const inside = ray.clone().applyMatrix4(up.rig.object.matrix.clone().transpose())
      const n = itemAt(inside, { items: up.rig.items, itemRadius: up.rig.itemRadius, height: R + RAISED_ALTITUDE })
      return n === null ? null : { kind: 'item', country: up.rig.country, group: up.rig.turnover.groupAt(n, this.now) }
    }
    if (this.pilot.view.u < 0.75) return null
    const cell = this.picker.cell(ray)
    if (cell === null) return null
    const country = this.ground.cells.country[cell]!
    return { kind: 'land', country: country === NO_COUNTRY ? null : country, status: this.ground.cells.status[cell]! }
  }

  /** How much of the land lies under the words on the left: 0 = none, 1 = the picture is full. */
  get crowded(): number {
    const { lon, lat, u, zoom } = this.pilot.view
    if (this.telling) return 0
    const slot = this.target === null ? null : this.kit.meta.countries[this.target]!.slot!
    const closer = slot && u < 0.75 ? zoom / this.closeness(this.target!) - 1 : zoom - 1
    const aside = slot && u < 0.75 ? apart({ lon, lat }, slot) / REACH : 0
    return Math.min(1, Math.max(0, closer / 0.5, aside))
  }

  /** Lifts all items of one group of the raised country. */
  focus(group: number | null): void {
    for (const l of this.live) l.rig.focus = l.leaving ? null : group
  }

  // ---- quality

  setLook(look: Look): void {
    this.look = look
    this.lens.enabled = look.lens
    this.stage.setShadow(look.shadow)
    this.dirty = true
  }

  /** Rebuilds the planet on a coarser or finer grid. */
  async regrid(grid: 3 | 4): Promise<void> {
    await this.fetchGrid(grid)
    this.swapGrid()
  }

  /** Fetches another grid; the planet changes to it with the next choice of the reader, when everything moves anyway. */
  async fetchGrid(grid: 3 | 4): Promise<void> {
    if (grid === (this.waiting ?? this.ground).grid) return
    const ground = await Ground.load(grid, this.kit.meta)
    this.waiting = ground.grid === this.ground.grid ? null : ground
  }

  private swapGrid(): void {
    if (!this.waiting) return
    this.ground = this.waiting
    this.waiting = null
    this.trade = trade(this.kit, this.ground, this.trade.comp, this.trade.direction, this.trade.year)
    this.settlePlanet()
    for (const l of this.live) l.rig.take({ country: l.rig.country, slot: this.kit.meta.countries[l.rig.country]!.slot!, xy: l.xy }, this.goods(l.rig.country, l.xy))
    this.dirty = true
  }

  /** Fetches the close-ups of everything the raised countries show; resolves when all of them are in place. */
  async refine(): Promise<void> {
    const groups = new Set(this.live.flatMap((l) => [...l.rig.turnover.to]))
    await Promise.all([...groups].filter((g) => this.kit.meta.groups[g]).map((g) => this.detail(g)))
  }

  dispose(): void {
    this.stage.scene.remove(this.globe)
    this.planet.dispose()
    this.rigs.forEach((r) => r.dispose())
    this.flows.dispose()
    this.paints.coarse.dispose()
    this.paints.fine.dispose()
  }

  // ---- inside

  private project(): Ends {
    const { matrixWorld } = this.flows.object
    const onScreen = (p: Vector3) => {
      const v = p.clone().applyMatrix4(matrixWorld).project(this.camera)
      return [((v.x + 1) / 2) * this.size[0], ((1 - v.y) / 2) * this.size[1]] as const
    }
    this.camera.updateMatrixWorld()
    const [cx, cy] = onScreen(new Vector3(0, R + RAISED_ALTITUDE, 0))
    const rig = this.live.find((l) => l.rig.country === this.target)?.rig
    const land = (rig?.items ?? []).map((it) => it.raised.clone().setY(R + RAISED_ALTITUDE))
    const [ax] = onScreen(new Vector3(rig?.itemRadius ?? 0, R + RAISED_ALTITUDE, 0))
    const list = this.flows.ends.map(({ who, share, place }) => {
      const [x, y] = onScreen(place)
      const far = Math.hypot(x - cx, y - cy) || 1
      return { who, share, x, y, out: [(x - cx) / far, (y - cy) / far] as [number, number] }
    })
    const flat = (points: Vector3[]) => Float32Array.from(points.flatMap((p) => [...onScreen(p)]))
    return { list, busy: { land: flat(land), threads: flat(this.flows.threads) }, radius: Math.abs(ax - cx) }
  }

  private closeness(country: number): number {
    return closeUp(this.kit.meta.countries[country]!.slot!.box, this.camera.aspect)
  }

  private index(iso3: string | null): number | null {
    if (!iso3) return null
    const n = this.kit.meta.countries.findIndex((c) => c.iso3 === iso3 && c.slot)
    return n < 0 ? null : n
  }

  private goods(country: number, xy: Float32Array): Goods {
    const { comp, direction, year, groups, lifts } = this.trade
    const { meta, orders } = this.kit
    return { items: lay(comp.of(rowOf(meta, country, year)), xy, orders.of(direction, country)), ...this.ground.homes(country, groups, lifts) }
  }

  private settlePlanet(): void {
    if (this.planet) {
      this.globe.remove(this.planet.object)
      this.planet.dispose()
    }
    this.planet = new Planet(this.kit.shapes.planet, this.tile, this.ground, this.trade.groups, this.trade.lifts)
    this.planet.step(this.now)
    this.picker = new Picker(this.ground.cells, this.trade.lifts, this.ground.radii)
    this.globe.add(this.planet.object)
  }

  private steer(target: number | null, atOnce: boolean): void {
    this.target = target
    const slot = target === null ? null : this.kit.meta.countries[target]!.slot!
    const to = slot ? { lon: slot.lon, lat: slot.lat, u: UP, zoom: this.closeness(target!) } : { u: 1, zoom: 1 }
    if (atOnce) this.pilot.set(to)
    else this.seconds = this.pilot.fly(to)
    if (slot) this.pilot.hold({ lon: slot.lon, lat: slot.lat, reach: REACH })
    else this.pilot.hold(null)
    this.dirty = true
  }

  /** Lets the country before go down while the new one comes up; there are never more than two. */
  private choose(target: number | null, xy: Float32Array | null, atOnce: boolean): void {
    if (atOnce) this.live = this.live.filter((l) => l.rig.country === target)
    for (const l of this.live)
      if (l.rig.country !== target && !l.leaving) {
        l.leaving = true
        l.rig.focus = null
        l.rise.to(LANDED + 0.02, this.seconds * 0.8)
      }
    if (target === null || !xy) return
    let mine = this.live.find((l) => l.rig.country === target)
    if (!mine) {
      if (this.live.length > 1) {
        const lowest = this.live.reduce((a, b) => (b.rise.value > a.rise.value ? b : a))
        this.live = this.live.filter((l) => l !== lowest)
      }
      const rig = this.rigs.find((r) => !this.live.some((l) => l.rig === r))!
      rig.take({ country: target, slot: this.kit.meta.countries[target]!.slot!, xy }, this.goods(target, xy))
      mine = { rig, xy, rise: new Spring(atOnce ? UP : LANDED), leaving: false }
      this.live.push(mine)
    }
    mine.leaving = false
    mine.rise.to(UP, this.seconds)
  }

  private async detail(group: number): Promise<void> {
    this.asked.add(group)
    try {
      const shape = await loadDetail(this.kit.meta.groups[group]!.id)
      this.rigs.forEach((r) => r.refine(group, shape))
      this.dirty = true
    } catch {
      this.asked.delete(group) // the middle model stays, the next look from near asks again
    }
  }

  /** Far things sink into the colour of the water, so the near side of the planet reads first. */
  private atmosphere(): void {
    const water = color('#0e5a5e')
    const range = this.fogRange
    const depth = positionView.length()
    this.stage.scene.fogNode = fog(water, smoothstep(range.x, range.y, depth).mul(0.93))
    const lit = smoothstep(float(1.05), float(0), screenUV.sub(vec2(0.3, 0.12)).length())
    this.stage.scene.backgroundNode = mix(water.mul(0.8), water.mul(1.28), lit)
  }

  private shot() {
    const { u, zoom } = this.pilot.view
    const s = cameraAt(u, this.camera.aspect, { hero: this.hero }, zoom)
    // Beside a raised country stand its name and numbers, below it the years.
    const room = this.lifted.value * (1 - Math.min(1, Math.max(0, (u - 0.5) / 0.35)))
    if (this.camera.aspect > 1) {
      s.shift[0] += 0.055 * room
      s.shift[1] -= 0.035 * room
    }
    return s
  }

  /** Arranges the camera, the light and the goods for the present view. */
  private place(dt: number): void {
    const { camera, stage } = this
    const { lon, lat, u } = this.pilot.view
    this.globe.matrix.copy(globeTurn(lon, lat))
    this.globe.updateMatrixWorld(true)
    const s = this.shot()
    camera.position.copy(s.position)
    camera.up.copy(s.up)
    camera.lookAt(s.target)
    camera.fov = s.fov
    const reach = s.position.length()
    camera.near = Math.max(0.12, s.focus * 0.04)
    camera.far = reach + R * 1.6
    const [w, h] = [1000 * camera.aspect, 1000]
    if (s.shift[0] || s.shift[1]) camera.setViewOffset(w, h, -s.shift[0] * w, -s.shift[1] * h, w, h)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()

    const centre = placeOf(lon, lat)
    const viewer = s.position.clone().applyMatrix4(this.globe.matrix.clone().transpose())
    this.planet.setWave(wave(u), centre)
    this.planet.setApart(this.live.map((l) => ({ country: l.rig.country, left: l.rig.left(l.rise.value) })))
    this.rigs.forEach((rig) => (rig.object.visible = this.live.some((l) => l.rig === rig)))
    for (const l of this.live) {
      l.rig.update(l.rise.value, viewer, this.look.near, this.now, dt, this.telling ? undefined : { wave: wave(u), centre })
      for (const g of l.rig.wanted) if (!this.asked.has(g)) void this.detail(g)
    }
    // A macro lens at the start; the focus deepens as the camera backs away.
    const macro = 1 - Math.min(1, Math.max(0, (u - 0.1) / 0.16))
    this.lens.set(s.focus * 0.97, s.focus * 0.75 + (1 - macro) * 40, 3 * macro * macro)

    // On the planet the light comes over the viewer's left shoulder; on the plate it rakes across the goods.
    const late = Math.min(1, Math.max(0, (u - 0.5) / 0.35))
    const size = Math.min(118, Math.max(7, s.focus * 0.62))
    const dir = new Vector3(-0.75, 0.78, 0.42).lerp(new Vector3(-0.86, 0.46, -0.34), late).normalize()
    const { sun } = stage
    // Taking the shadow away from the sun would compile every material anew, so from afar it is only faded out and not redrawn.
    const shaded = this.look.planetShadow || u < 0.62 || this.rehearsing
    sun.shadow.intensity = shaded ? 1 : 0
    sun.shadow.autoUpdate = shaded
    sun.target.position.copy(s.target)
    sun.position.copy(s.target).addScaledVector(dir, 260)
    sun.target.updateMatrixWorld()
    stage.scene.environmentIntensity = 0.85 - 0.3 * late
    sun.intensity = 2.7 + 0.9 * late
    const cam = sun.shadow.camera
    cam.left = cam.bottom = -size
    cam.right = cam.top = size
    cam.near = 20
    cam.far = 460
    cam.updateProjectionMatrix()

    const end = Math.min(1, Math.max(0, (u - 0.55) / 0.3))
    this.fogRange.value.set(reach - R * 0.62 + (1 - end) * 900, reach + R * 0.95 + (1 - end) * 900)
  }
}

function trade(kit: Kit, ground: Ground, comp: Composition, direction: Direction, year: number): Trade {
  return { direction, year, comp, groups: ground.groups(comp, kit.orders, direction, year), lifts: ground.lifts(comp, kit.people, year) }
}
