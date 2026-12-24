import { color, float, fog, mix, positionView, screenSize, screenUV, smoothstep, uniform, vec2 } from 'three/tsl'
import { Group, MathUtils, Matrix4, Raycaster, Vector2, Vector3, type PerspectiveCamera, type WebGPURenderer } from 'three/webgpu'
import type { Library } from '../data/library'
import { loadDepths, loadOrder, loadPop, NO_COUNTRY, rowOf, type Composition, type Depths, type Direction, type Meta } from '../data/load'
import { createLens, type Lens } from '../engine/lens'
import { LOOKS, TOP, type Look } from '../engine/quality'
import type { Stage } from '../engine/stage'
import { cameraAt, closeUp } from '../shot/camera'
import type { Moment } from '../story/score'
import type { Supply } from '../story/supply'
import { goneIn, START, type State, type What } from '../state/state'
import { hurt } from '../what/results'
import { GROUPS, type Outcome } from '../what/reckon'
import type { Reckoner } from '../what/reckoner'
import { itemAt, Picker } from '../view/pick'
import { Spring } from '../view/spring'
import { apart, NEAREST, Pilot } from '../view/view'
import { HOLE } from './allocate'
import { damp } from './motion'
import { Country, createPaints, lay, type Goods } from './country'
import { seats, type Seats } from './pair'
import { Flows, routes, type Busy, type Carry } from './flows'
import { direction as placeOf, globeTurn, R, RAISED_ALTITUDE, RAISED_HALF, wave } from './globe'
import { Ground, type Orders, type People } from './ground'
import { byRank, patches, pierce } from './holes'
import { loadDetail, loadShapes, type Shapes } from './models'
import { deepest } from './places'
import { Planet } from './planet'
import { prism } from './prism'
import { grain, Sea, SUN } from './sea'
import { passage, visitors } from './stream'
import { STYLE } from './style'
import { CHANGE, LONGEST_DELAY } from './turnover'

/** The country of the opening shot. */
export const HOME = 'AGO'
/** Moments of the flight at which a country is up on its plate, and at which it has just landed. */
const [UP, LANDED] = [0.5, 0.74]
/** While the years play, the wave has to be shorter than a year. */
const HURRIED = 0.3
/** The furthest north or south the planet is turned to face a country: beyond it the reader would look at the pole. */
const FACING = 45
/** How far a raised country can be dragged aside, degrees. */
const REACH = 13

interface Kit {
  meta: Meta
  library: Library
  reckoner: Reckoner
  orders: Orders
  people: People
  shapes: Shapes
}

/** Goods of the whole planet in one year and direction. */
interface Trade {
  direction: Direction
  year: number
  comp: Composition
  /** what lies in every cell as long as nothing is taken away */
  whole: Uint8Array
  lifts: Float32Array
  groups: Uint8Array
  loss: Loss | null
}

/** The answer to "what if"; `renewed` marks the cells whose goods come from somebody else. */
interface Loss { what: What; outcome: Outcome; gone: number | null; renewed: Uint8Array }

/** One year and direction of the trade. */
type Year = Pick<Trade, 'direction' | 'year' | 'comp'>

/**
 * A country drawn on its own. `rise` runs along the same line as the flight: 0.5 = up, 0.74 = landed. `own` is what it
 * shows when it does not follow the planet, `key` names what lies on it now.
 */
interface Live { own: Year | null; key: string; rig: Country; rise: Spring; leaving: boolean; xy: Float32Array; whole: Uint8Array; renewed: Uint8Array | null; seat: { x: Spring; z: Spring; amount: Spring } }

/** `hole`: the goods are not there any more, `group` is what they were. `gone`: the empty land of the country that is switched off. */
export type Hit =
  | { kind: 'item'; country: number; group: number; hole: boolean }
  | { kind: 'land'; country: number | null; status: number }
  | { kind: 'gone'; country: number }

/** Where a route ends on the screen, in pixels, and which way it leads there. */
export interface End { who: number; share: number; x: number; y: number; out: [number, number] }

/** Ends of all routes, and the places on the screen that the goods take up; `radius` of one item, pixels. */
export interface Ends { list: End[]; busy: Busy; radius: number }

/** Where on the screen the countries lie that miss most, the first of them first. */
export interface Marks { list: { who: number; short: number; x: number; y: number; out: [number, number] }[]; land: Float32Array; cell: number }

/** Patches of holes across a raised country. */
const WAVES = 12
/** Countries that get a mark. */
const MARKED = 10
/** The planet first shows what the countries buy; so many seconds later, with a breath between, the ground opens. */
const BEFORE_HOLES = CHANGE + LONGEST_DELAY + 0.3

const pause = (seconds: number) => new Promise((r) => setTimeout(r, seconds * 1000))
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
  /** the same for the countries hurt by a loss, while the whole planet is at rest */
  marks: Marks | null = null
  /** width and height of the stage, pixels */
  size: [number, number] = [innerWidth, innerHeight]
  private live: Live[] = []
  private readonly globe = new Group()
  private readonly tile = prism(-1, 0, STYLE.ground.colour, 0, STYLE.ground.rough)
  private readonly sea: Sea
  /** how much of the background is the space around the planet, and where in the picture the planet is */
  private readonly uSpace = uniform(0)
  private readonly uMiddle = uniform(new Vector2(0.5, 0.5))
  /** the reader has asked for less motion */
  private readonly calm: boolean
  /** the country under the pointer, and the one before it */
  private readonly hot = [0, 1].map(() => ({ country: -1, heat: new Spring(0) }))
  private readonly fogRange = uniform(new Vector2(1e4, 2e4))
  private readonly hero = new Vector3(0, R, 0)
  private look: Look = LOOKS[TOP]!
  private planet!: Planet
  private picker!: Picker
  private waiting: Ground | null = null
  /** While the page loads, everything throws a shadow, so that the card meets every program of the flight before it starts. */
  rehearsing = false
  private target: number | null = null
  /** the country beside the chosen one */
  private versus: number | null = null
  private pair: Seats | null = null
  /** 1 while two countries are compared, and how far the lens is shifted down for them */
  private readonly paired = new Spring(0)
  private readonly sunk = new Spring(0)
  /** the place over the planet where the shared plate stands; it goes with the camera while that flies */
  private plate = { lon: 0, lat: 0 }
  private telling = true
  /** the moment of the story that is on the stage, and the files it is made from */
  private tale: { moment: Moment; supply: Supply | null } | null = null
  /** countries of the story; each keeps its place among the rigs, so the reader can go to and fro */
  private readonly cast = new Map<string, Live>()
  /** goods of the planet that are sorted already and go to the card with the next frame */
  private coming: Trade | null = null
  private turned = -Infinity
  /** the goods from Vietnam on their way to Japan, and the places they take up there */
  private cargo: { supply: Supply; load: Carry; seats: Uint8Array } | null = null
  private carrying = false
  /** degrees the camera stands lower than usual */
  private readonly low = new Spring(0)
  /** 1 on the map, where a raised country leaves room for the words */
  private readonly lifted = new Spring(0)
  private seconds = 1
  private ticket = 0
  private now = 0
  private dirty = true
  private readonly asked = new Set<number>()

  private constructor(private readonly renderer: WebGPURenderer, private readonly stage: Stage, private readonly camera: PerspectiveCamera, private readonly kit: Kit, private ground: Ground, private trade: Trade, start: State, depths: Depths) {
    this.lens = createLens(renderer, stage.scene, camera)
    this.home = this.index(HOME)!
    const at = kit.meta.countries[this.index(start.country) ?? this.home]!.slot!
    this.pilot = new Pilot({ lon: at.lon, lat: at.lat, u: 1, zoom: 1 })
    this.rigs = [0, 1, 2].map(() => new Country(kit.shapes.country, this.tile, this.paints))
    this.globe.matrixAutoUpdate = false
    this.calm = this.pilot.calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    this.flows = new Flows(kit.shapes.country, this.calm)
    this.globe.add(...this.rigs.map((r) => r.object), this.flows.object)
    this.sea = new Sea(depths, this.globe)
    this.settlePlanet()
    stage.scene.add(this.globe)
    this.atmosphere()
  }

  static async load(renderer: WebGPURenderer, stage: Stage, camera: PerspectiveCamera, meta: Meta, library: Library, reckoner: Reckoner, start: State, grid: 3 | 4): Promise<World> {
    const [orders, people, shapes, ground, comp, depths] = await Promise.all([
      loadOrder(meta), loadPop(meta), loadShapes(meta.groups.map((g) => g.id)), Ground.load(grid, meta), library.comp(start.direction, start.year), loadDepths(),
    ])
    const kit = { meta, library, reckoner, orders, people, shapes }
    const world = new World(renderer, stage, camera, kit, ground, trade(kit, ground, comp, start.direction, start.year, null), start, depths)
    if (start.mode === 'story') await world.openStory()
    else await world.show(start, true)
    return world
  }

  // ---- what the reader has chosen

  /** Flies to a view. With `atOnce` everything is in place in the first frame. */
  async show(state: State, atOnce = false, hurried = false): Promise<void> {
    const ticket = ++this.ticket
    const target = this.index(state.country)
    const versus = target === null ? null : this.index(state.versus)
    const { library, reckoner } = this.kit
    this.swapGrid()
    if (atOnce) this.steer(target, versus, true)
    else if (target !== this.target || versus !== this.versus || this.telling) this.steer(target, versus, false)
    this.telling = false
    this.tale = this.coming = null
    this.cast.clear()
    if (atOnce) {
      this.lifted.set(1)
      this.low.set(0)
    } else {
      this.lifted.to(1, 1.2)
      this.low.to(0, 1.2)
    }
    this.flows.show(null)
    this.carrying = false
    // Without its partners a country is still worth seeing, without its goods or its shape it is not.
    const { what } = state
    const asked = what && reckoner.ask(what, state.spare / 100).then((outcome) => outcome && { what, outcome, gone: this.index(goneIn(what)) })
    asked?.catch(() => {}) // it is waited for below
    const [comp, xy, other, partners, early] = await Promise.all([
      library.comp(state.direction, state.year), target === null ? null : library.slots(state.country!), versus === null ? null : library.slots(state.versus!),
      target === null || versus !== null || what ? null : library.partners(state.country!).catch(() => null), atOnce ? asked?.catch(() => null) : null, // the page itself says when there is no answer
    ]).catch((err: unknown) => {
      const up = (country: number) => this.live.some((l) => l.rig.country === country && !l.leaving)
      if (ticket === this.ticket && target !== null && !(up(target) && (versus === null || up(versus)))) {
        // Nothing would come up under the camera, or there would be an empty seat.
        const left = up(target) ? target : null
        this.steer(left, null, false)
        this.choose(left === null ? [] : [{ country: left, xy: null }], false)
      }
      throw err
    })
    if (ticket !== this.ticket) return
    const about = this.trade.loss?.what.who
    const same = state.direction === this.trade.direction && state.year === this.trade.year
    if (early && target === null && what!.who !== about) this.face(this.index(what!.who)!, true)
    if (!same) {
      const next = trade(this.kit, this.ground, comp, state.direction, state.year, early ?? null)
      if (!atOnce) await nextFrame() // sorting the goods and sending them to the card do not fit into one frame
      if (ticket !== this.ticket) return
      this.change(next, hurried, atOnce)
    } else if ((atOnce || !what) && (early?.outcome ?? null) !== (this.trade.loss?.outcome ?? null)) this.change(pierced(this.trade, this.ground, early ?? null), hurried, atOnce)
    const settled = performance.now() + (same ? 0 : BEFORE_HOLES * 1000)
    // A country of the story may still show a year of its own, or have goods that stand out.
    for (const l of this.live) {
      l.own = null
      if (atOnce) l.rig.out.set(0)
      else l.rig.out.to(0, 0.5)
    }
    this.renew(hurried, atOnce)
    this.choose([{ country: target, xy }, { country: versus, xy: other }], atOnce)
    const mine = this.live.find((l) => l.rig.country === target)
    if (mine && partners) {
      const { meta } = this.kit
      const slot = meta.countries[target!]!.slot!
      const all = routes(partners.of(state.direction, state.year), meta)
      this.flows.show({ country: mine.rig, box: slot.box, at: slot, all, direction: state.direction, tall: this.camera.aspect < 1 })
    }
    this.dirty = true
    if (!asked || atOnce) return
    // First everything the countries buy, for the words speak of that as long as there is no answer; then what is missing.
    const loss = await asked
    if (!loss || ticket !== this.ticket) return
    if (target === null && what!.who !== about) this.face(this.index(what!.who)!, false)
    if (!same) await pause((settled - performance.now()) / 1000)
    if (ticket === this.ticket && loss.outcome !== this.trade.loss?.outcome) this.change(pierced(this.trade, this.ground, loss), hurried)
  }

  /** Puts other goods on the planet and on the raised countries. A loss spreads from the country it is about, anything else from where the reader looks. */
  private change(next: Trade, hurried: boolean, atOnce = false): void {
    const was = this.trade
    const begin = atOnce ? this.now - 100 : this.now // long over
    this.trade = next
    if (next.lifts !== was.lifts) this.picker.lifts = next.lifts
    const about = next.loss !== was.loss ? (next.loss ?? was.loss)!.what.who : null
    const { lon, lat } = about ? this.kit.meta.countries[this.index(about)!]!.slot! : this.pilot.view
    const spread = hurried ? HURRIED : LONGEST_DELAY
    this.planet.show(next.groups, next.lifts, placeOf(lon, lat), begin, spread, fresh(next.loss?.renewed, was.loss?.renewed))
    this.live.forEach((l) => (l.key = ''))
    this.renew(hurried, atOnce)
    this.marks = null
    this.dirty = true
  }

  /** Puts other goods on the raised countries that show something else than they should. */
  private renew(hurried: boolean, atOnce: boolean): void {
    for (const l of this.live) {
      const key = this.key(l)
      if (l.key === key) continue
      l.key = key
      const before = l.renewed
      const goods = this.goods(l)
      l.rig.change({ ...goods, renewed: fresh(l.renewed, before) }, atOnce ? this.now - 100 : this.now, hurried ? HURRIED : LONGEST_DELAY)
      if (this.telling) this.turned = this.now // years that follow one another have no time for a long wave
      this.dirty = true
    }
  }

  private key({ own }: Live): string {
    const { direction, year } = own ?? this.trade
    return `${direction} ${year} ${this.lossOf(own ?? this.trade) ? 'pierced' : ''}`
  }

  /** The loss concerns what the countries buy now, not what one of them shows from another year. */
  private lossOf({ direction, year }: Year): Loss | null {
    const { trade } = this
    return trade.loss && direction === trade.direction && year === trade.year ? trade.loss : null
  }

  /** Turns the planet so that a country is in the middle. */
  private face(country: number, atOnce: boolean): void {
    const { lon, lat } = this.kit.meta.countries[country]!.slot!
    const to = { lon, lat: Math.max(-FACING, Math.min(FACING, lat)), u: 1, zoom: 1 }
    if (atOnce) this.pilot.set(to)
    else this.pilot.fly(to)
  }

  /** Puts the opening country in its place, ready for `story`. */
  async openStory(): Promise<void> {
    const ticket = ++this.ticket
    const { library, meta } = this.kit
    const [comp, xy] = await Promise.all([library.comp(START.direction, START.year), library.slots(HOME)])
    if (ticket !== this.ticket) return
    if (this.trade.direction !== START.direction || this.trade.year !== START.year || this.trade.loss) {
      this.trade = trade(this.kit, this.ground, comp, START.direction, START.year, null)
      this.settlePlanet()
    }
    const values = comp.of(this.home)
    const top = values.indexOf(Math.max(...values))
    const shape = await loadDetail(meta.groups[top]!.id) // the shot opens on this one
    if (ticket !== this.ticket) return
    const rig = this.rigs[0]!
    this.flows.show(null)
    this.carrying = false
    const home: Live = { own: null, key: '', rig, xy, rise: new Spring(1), leaving: false, whole: new Uint8Array(), renewed: null, seat: seated(null) }
    this.live = [home]
    this.cast.clear()
    this.cast.set(HOME, home)
    this.tale = this.coming = null
    rig.take({ country: this.home, slot: meta.countries[this.home]!.slot!, xy }, this.goods(home, this.home))
    home.key = this.key(home)
    rig.refine(top, shape)
    this.target = this.versus = this.pair = null
    this.paired.set(0)
    this.telling = true
    this.lifted.set(0)
    this.low.set(0)
    this.pilot.hold(null)
    const shown = rig.items.map((_, n) => rig.turnover.to[n] === top)
    // Open deep inside the largest patch, where nothing but this product is in sight.
    this.hero.copy(rig.items[deepest(rig.items.map((i) => i.raised), shown)]!.raised)
    this.opening = shown.filter(Boolean).length
    this.dirty = true
  }

  /**
   * Puts a moment of the story on the stage. The camera and the countries that rise follow the page at once; goods change
   * the way they do on the map, in their own time, so that at rest the picture depends on the moment alone.
   */
  tell(moment: Moment, supply: Supply | null, atOnce = false): void {
    const { view, up, scene } = moment
    const was = this.tale?.moment.view
    if (!was || (Object.keys(view) as (keyof typeof view)[]).some((k) => was[k] !== view[k])) this.marks = null
    this.tale = { moment, supply }
    this.pilot.set(view)
    this.low.set(view.low)
    this.lifted.set(scene > 3 ? 1 : 0)
    const before = this.live
    this.live = up.flatMap(({ country, rise, own }) => {
      const l = this.actor(country, supply)
      if (!l) return []
      l.own = own && supply ? { ...own, comp: own.direction === 'sells' ? supply.sells.get(own.year)! : supply.buys } : null
      l.rise.set(rise)
      return [l]
    })
    // One that comes back on the stage shows the right goods from its first frame.
    for (const l of this.live) if (!before.includes(l) && l.key !== this.key(l)) this.seat(l)
    this.carry(moment, supply, atOnce)
    this.follow(atOnce)
    this.dirty = true
  }

  /** Lets the goods from Vietnam fly while their scene lasts; those that have come stand out in Japan. */
  private carry({ stream, arrived }: Moment, supply: Supply | null, atOnce: boolean): void {
    if (supply && this.cargo?.supply !== supply) this.cargo = this.pack(supply)
    const { cargo } = this
    if (!cargo) return
    if (stream !== this.carrying) {
      this.carrying = stream
      this.flows.show(stream ? cargo.load : null, atOnce)
    }
    const { cut } = this.flows
    const empty = arrived ? 0.42 : 0 // where the words stand
    if (atOnce) cut.set(empty)
    else if (cut.target !== empty) cut.to(empty, 0.9)
    const japan = this.cast.get('JPN')
    if (!japan || !this.live.includes(japan)) return
    const { rig } = japan
    rig.picked = cargo.seats
    const out = stream && arrived ? 1 : 0
    if (atOnce) rig.out.set(out)
    else if (rig.out.target !== out) {
      rig.out.to(out, 0.9)
      if (out && japan.key === this.key(japan)) rig.change({ ...this.goods(japan), renewed: cargo.seats }, this.now, LONGEST_DELAY)
    }
  }

  private pack(supply: Supply): { supply: Supply; load: Carry; seats: Uint8Array } {
    const { meta, orders } = this.kit
    const plate = (iso3: 'VNM' | 'JPN', comp: Composition, direction: Direction) => {
      const country = this.index(iso3)!
      const xy = supply.slots[iso3]
      return { items: lay(comp.of(rowOf(meta, country, START.year)), xy, orders.of(direction, country)), xy, slot: meta.countries[country]!.slot! }
    }
    const [from, to] = [plate('VNM', supply.sells.get(START.year)!, 'sells'), plate('JPN', supply.buys, 'buys')]
    const seller = supply.japan.of('buys', START.year).find((p) => p.who === this.index('VNM'))!
    const seats = visitors(to, seller)
    return { supply, seats, load: { ...passage(from, to, seats, seller.mix), size: ((from.slot.spacing * RAISED_HALF) / Math.sqrt(3)) * 1.7 } }
  }

  /** A country of the story; those after the first one can come only when their files are here. */
  private actor(iso3: string, supply: Supply | null): Live | null {
    const known = this.cast.get(iso3)
    if (known || !supply) return known ?? null
    const rig = this.rigs.find((r) => ![...this.cast.values()].some((l) => l.rig === r))!
    const l: Live = { own: null, key: '', rig, xy: supply.slots[iso3 as 'VNM' | 'JPN'], rise: new Spring(LANDED), leaving: false, whole: new Uint8Array(), renewed: null, seat: seated(null) }
    this.cast.set(iso3, l)
    rig.country = this.index(iso3)!
    return l
  }

  /** Lays the goods of a country without any movement. */
  private seat(l: Live): void {
    const { country } = l.rig
    l.rig.take({ country, slot: this.kit.meta.countries[country]!.slot!, xy: l.xy }, this.goods(l))
    l.key = this.key(l)
  }

  /** Brings the goods to where the story is; true while there is something left to do. Sorting them and sending them to the card do not fit into one frame. */
  private follow(atOnce: boolean): boolean {
    const { moment: { goods }, supply } = this.tale!
    const { year, direction, what } = goods
    const outcome = what && supply ? supply.outcome : null
    const fits = (t: Trade | null) => t?.year === year && t.direction === direction && (t.loss?.outcome ?? null) === outcome
    const hurried = this.now - this.turned < 0.9
    if (!fits(this.trade)) {
      if (!fits(this.coming)) {
        const loss = outcome && { what: what!, outcome, gone: this.index(goneIn(what)) }
        const comp = direction === 'buys' ? supply!.buys : supply!.sells.get(year)!
        this.coming = this.trade.year === year && this.trade.direction === direction ? pierced(this.trade, this.ground, loss) : trade(this.kit, this.ground, comp, direction, year, loss)
        if (!atOnce) return true
      }
      this.change(this.coming!, hurried, atOnce)
      this.coming = null
      this.turned = this.now
    } else this.coming = null
    this.renew(hurried, atOnce)
    return false
  }

  /** The window has changed its shape. */
  resized(): void {
    this.dirty = true
    this.ends = null
    this.marks = null
    if (this.target === null || this.telling) return // the story is told anew
    this.sit(this.target, this.versus, 0)
    if (this.pilot.resting) this.pilot.set({ zoom: this.fitting })
    else this.pilot.refit(this.fitting)
  }

  /** Does early, a frame for each part, what the later scenes would stop the picture for. */
  async prepare(supply: Supply): Promise<void> {
    this.ground.rank()
    await new Promise(requestAnimationFrame)
    this.cargo = this.pack(supply)
  }

  /** Asks for the next frame although nothing moves. */
  touch(): void {
    this.dirty = true
  }

  // ---- time

  /** Moves everything on; true when the picture has changed and has to be drawn. */
  step(now: number, dt: number): boolean {
    this.now = now
    if (this.tale && this.follow(false)) this.dirty = true
    const seating = this.live.flatMap((l) => Object.values(l.seat))
    const springs = [this.low, this.lifted, this.paired, this.sunk, ...this.hot.map((h) => h.heat), ...seating]
    let moving = !this.pilot.resting || springs.some((s) => !s.resting)
    springs.forEach((s) => s.step(dt))
    this.pilot.step(dt)
    if (this.pilot.flying) this.plate = this.pilot.view
    const { crowd } = this
    if (Math.abs(crowd - this.crowded) < 0.002) this.crowded = crowd
    else {
      this.crowded = damp(this.crowded, crowd, 12, dt)
      moving = true
    }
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
    if (this.flows.step(dt, this.carrying || (!!up && up.rise.value < UP + 0.01 && !up.rig.busy(now)))) moving = true
    if (!moving && !this.dirty) return false
    this.dirty = false
    this.place(dt)
    if (this.telling || !this.flows.open || !this.pilot.arrived || !this.lifted.resting) this.ends = null
    else this.ends ??= this.project()
    if (!this.trade.loss || this.target !== null || !this.pilot.arrived || this.live.length || now < this.planet.turnover.end) this.marks = null
    else this.marks ??= this.mark(this.trade.loss.outcome)
    return true
  }

  /** The reader is here: what has stopped to save the battery goes on. */
  wake(): void {
    this.flows.wake()
  }

  /** Pixels of a drag turn into degrees, so the ground stays under the finger. */
  drag(dx: number, dy: number): void {
    if (this.pair) this.pilot.hold({ ...this.plate, reach: REACH }) // a hand may catch the camera on its way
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
    return this.pilot.arrived && (this.target === null || [this.target, this.versus].every((c) => c === null || this.live.some((l) => l.rig.country === c && !l.leaving && l.rise.value < 0.6)))
  }

  /** What lies under a point of the window. */
  hit(x: number, y: number): Hit | null {
    this.camera.updateMatrixWorld()
    const caster = new Raycaster()
    caster.setFromCamera(new Vector2((x / this.size[0]) * 2 - 1, 1 - (y / this.size[1]) * 2), this.camera)
    const ray = caster.ray.applyMatrix4(this.globe.matrix.clone().transpose())
    const all = this.live.filter((l) => !l.leaving && l.rise.value < 0.6)
    for (const up of all) {
      const { seat } = up
      const apart = seat.amount.value > 0.5
      const inside = ray.clone().applyMatrix4((apart ? this.plateTurn() : up.rig.object.matrix.clone()).transpose())
      if (apart) inside.origin.sub(new Vector3(seat.x.value, 0, seat.z.value))
      const n = itemAt(inside, { items: up.rig.items, itemRadius: up.rig.itemRadius, height: R + RAISED_ALTITUDE })
      if (n === null) continue
      const group = up.rig.turnover.groupAt(n, this.now)
      return { kind: 'item', country: up.rig.country, group: group === HOLE ? up.whole[n]! : group, hole: group === HOLE }
    }
    if (all.length || this.pilot.view.u < 0.75) return null
    const cell = this.picker.cell(ray)
    if (cell === null) return null
    const country = this.ground.cells.country[cell]!
    if (country === this.trade.loss?.gone) return { kind: 'gone', country }
    return { kind: 'land', country: country === NO_COUNTRY ? null : country, status: this.ground.cells.status[cell]! }
  }

  /** How much of the land lies under the words on the left: 0 = none, 1 = the picture is full. It follows the camera softly. */
  crowded = 0

  private get crowd(): number {
    const { lon, lat, u, zoom } = this.pilot.view
    if (this.telling) return 0
    // On its way the camera is still as close as the view before needed; only what the reader adds counts.
    if (this.pilot.flying) return Math.min(1, Math.max(0, this.pilot.goal / this.fitting - 1) / 0.5)
    const slot = this.target === null ? null : this.kit.meta.countries[this.target]!.slot!
    const closer = slot && u < 0.75 ? zoom / this.fitting - 1 : zoom - 1
    const aside = slot && u < 0.75 ? apart({ lon, lat }, this.pair ? this.plate : slot) / REACH : 0
    return Math.min(1, Math.max(0, closer / 0.5, aside))
  }

  /** Lights up the outline of a country on the planet; null = none. */
  light(country: number | null): void {
    const seconds = this.calm ? 1e-3 : STYLE.hot.seconds
    const mine = this.hot.find((h) => h.country === country)
    for (const h of this.hot) if (h !== mine) h.heat.to(0, seconds)
    if (country === null) return
    const h = mine ?? this.hot.reduce((a, b) => (b.heat.value < a.heat.value ? b : a))
    if (!mine) {
      h.country = country
      h.heat.set(0)
    }
    h.heat.to(1, seconds)
    this.dirty = true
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
    this.trade = trade(this.kit, this.ground, this.trade.comp, this.trade.direction, this.trade.year, this.trade.loss)
    this.settlePlanet()
    this.coming = null
    for (const l of this.cast.values()) l.key = ''
    for (const l of this.live) this.seat(l)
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
    this.sea.dispose()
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

  /** The countries that miss most, as far as they lie on the near side, and the land that is in the way of words. */
  private mark(outcome: Outcome): Marks {
    const { meta } = this.kit
    this.camera.updateMatrixWorld()
    const turn = this.globe.matrix
    const eye = this.camera.position
    const onScreen = (p: Vector3, least: number): [number, number] | null => {
      p.applyMatrix4(turn)
      if (p.dot(eye) < least * p.length() * eye.length()) return null
      p.project(this.camera)
      return [((p.x + 1) / 2) * this.size[0], ((1 - p.y) / 2) * this.size[1]]
    }
    const [cx, cy] = onScreen(eye.clone().applyMatrix4(turn.clone().transpose()).setLength(R), -1)!
    const list = hurt(outcome, meta, MARKED).flatMap(({ who, short }) => {
      const { lon, lat } = meta.countries[who]!.slot!
      const at = onScreen(placeOf(lon, lat).multiplyScalar(R), 0.45)
      if (!at) return []
      const far = Math.hypot(at[0] - cx, at[1] - cy) || 1
      return [{ who, short, x: at[0], y: at[1], out: [(at[0] - cx) / far, (at[1] - cy) / far] as [number, number] }]
    })
    const land: number[] = []
    const { dirs, radii } = this.ground
    const { to } = this.planet.turnover
    for (let n = 0; n < dirs.length; n++) if (to[n] !== HOLE) land.push(...(onScreen(dirs[n]!.clone().multiplyScalar(R + 1), 0.2) ?? []))
    const near = this.camera.position.length() - R
    const cell = ((radii[0]! / near / 2 / Math.tan((this.camera.fov * Math.PI) / 360)) * this.size[1]) | 0
    return { list, land: Float32Array.from(land), cell }
  }

  /** Closeness of the camera at which everything that is raised fills its part of the screen. */
  private get fitting(): number {
    return this.pair?.zoom ?? (this.target === null ? 1 : closeUp(this.kit.meta.countries[this.target]!.slot!.box, this.camera.aspect))
  }

  private index(iso3: string | null): number | null {
    if (!iso3) return null
    const n = this.kit.meta.countries.findIndex((c) => c.iso3 === iso3 && c.slot)
    return n < 0 ? null : n
  }

  /** Goods of a raised country; it remembers what it had before the loss and what others bring now. */
  private goods(live: Live, country = live.rig.country): Goods {
    const { groups, lifts } = this.trade
    const { comp, direction, year } = live.own ?? this.trade
    const loss = this.lossOf(live.own ?? this.trade)
    const { meta, orders } = this.kit
    const items = lay(comp.of(rowOf(meta, country, year)), live.xy, orders.of(direction, country))
    live.whole = items.slice()
    live.renewed = loss && new Uint8Array(items.length)
    if (loss?.gone === country) items.fill(HOLE)
    else if (loss) {
      const at = (list: Float32Array) => list.subarray(country * GROUPS, (country + 1) * GROUPS)
      const order = byRank(Array.from(items.keys()), (n) => patches(live.xy[n * 2]! * WAVES, live.xy[n * 2 + 1]! * WAVES, 0, n))
      pierce(items, order, at(loss.outcome.lostBy), at(loss.outcome.shortBy), live.renewed!)
    }
    return { items, ...this.ground.homes(country, groups, lifts) }
  }

  private settlePlanet(): void {
    if (this.planet) {
      this.globe.remove(this.planet.object)
      this.planet.dispose()
    }
    this.planet = new Planet(this.kit.shapes.planet, this.tile, this.ground, this.trade.groups, this.trade.lifts)
    this.planet.step(this.now)
    this.picker = new Picker(this.ground.cells, this.trade.lifts, this.ground.radii, this.ground.land)
    this.globe.add(this.planet.object)
  }

  private steer(target: number | null, versus: number | null, atOnce: boolean): void {
    this.target = target
    this.versus = versus
    this.sit(target, versus, atOnce ? 0 : 1.2)
    const slot = target === null ? null : this.kit.meta.countries[target]!.slot!
    const to = slot ? { lon: slot.lon, lat: slot.lat, u: UP, zoom: this.fitting } : { u: 1, zoom: 1 }
    if (atOnce) this.pilot.set(to)
    else this.seconds = this.pilot.fly(to)
    this.plate = this.pilot.view
    if (slot) this.pilot.hold({ lon: slot.lon, lat: slot.lat, reach: REACH })
    else this.pilot.hold(null)
    this.dirty = true
  }

  /** Gives the countries that stay their seats: beside each other, or each over its own land. */
  private sit(target: number | null, versus: number | null, seconds: number): void {
    const { countries } = this.kit.meta
    this.pair = target === null || versus === null ? null : seats(countries[target]!.slot!.box, countries[versus]!.slot!.box, this.camera.aspect)
    const to = (s: Spring, v: number, at = seconds) => (at ? s.to(v, at) : s.set(v))
    if (this.pair) to(this.sunk, this.pair.shift[1], this.paired.value ? seconds : 0)
    to(this.paired, this.pair ? 1 : 0)
    for (const { rig, leaving, seat } of this.live) {
      if (leaving) continue
      const goal = this.pair && (rig.country === target ? this.pair.first : rig.country === versus ? this.pair.second : null)
      if (goal) {
        to(seat.x, goal.x, seat.amount.value ? seconds : 0)
        to(seat.z, goal.z, seat.amount.value ? seconds : 0)
        to(seat.amount, 1)
      } else if (!this.pair && rig.country === target) to(seat.amount, 0)
    }
  }

  private plateTurn(): Matrix4 {
    return globeTurn(this.plate.lon, this.plate.lat).transpose()
  }

  /** Lets the countries before go down while the new ones come up; one that leaves makes room for one that comes. */
  private choose(wanted: readonly { country: number | null; xy: Float32Array | null }[], atOnce: boolean): void {
    const asked = (l: Live) => wanted.some((w) => w.country === l.rig.country)
    if (atOnce) this.live = this.live.filter(asked)
    for (const l of this.live)
      if (!asked(l) && !l.leaving) {
        l.leaving = true
        l.rig.focus = null
        l.rise.to(LANDED + 0.02, this.seconds * 0.8)
      }
    const most = this.pair ? 3 : 2
    for (const { country, xy } of wanted) {
      if (country === null) continue
      let mine = this.live.find((l) => l.rig.country === country)
      if (!mine && !xy) continue
      if (!mine) {
        const leaving = this.live.filter((l) => l.leaving)
        if (this.live.length >= most && leaving.length) {
          const lowest = leaving.reduce((a, b) => (b.rise.value > a.rise.value ? b : a))
          this.live = this.live.filter((l) => l !== lowest)
        }
        const rig = this.rigs.find((r) => !this.live.some((l) => l.rig === r))!
        const place = this.pair && (country === this.target ? this.pair.first : this.pair.second)
        mine = { own: null, key: '', rig, xy: xy!, rise: new Spring(atOnce ? UP : LANDED), leaving: false, whole: new Uint8Array(), renewed: null, seat: seated(place) }
        rig.take({ country, slot: this.kit.meta.countries[country]!.slot!, xy: xy! }, this.goods(mine, country))
        mine.key = this.key(mine)
        this.live.push(mine)
      }
      mine.leaving = false
      mine.rise.to(UP, this.seconds)
    }
    this.sit(this.target, this.versus, atOnce ? 0 : this.seconds)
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
    const water = color(STYLE.water)
    const range = this.fogRange
    const depth = positionView.length()
    this.stage.scene.fogNode = fog(water, smoothstep(range.x, range.y, depth).mul(0.93))
    const lit = smoothstep(float(1.05), float(0), screenUV.sub(vec2(0.3, 0.12)).length())
    // Around the planet it is darker, with some light behind it.
    const [edge, middle] = STYLE.space
    const wide = screenUV.sub(this.uMiddle).mul(vec2(screenSize.x.div(screenSize.y), 1)).length()
    const space = mix(color(middle), color(edge), smoothstep(0.2, 1.15, wide))
    this.stage.scene.backgroundNode = mix(mix(water.mul(0.8), water.mul(1.28), lit), space, this.uSpace).add(grain())
  }

  /** Pixels of the picture per CSS pixel. */
  private pixels(): number {
    return this.renderer.getPixelRatio()
  }

  private shot() {
    const { u, zoom } = this.pilot.view
    const s = cameraAt(u, this.camera.aspect, { hero: this.hero }, zoom, this.low.value)
    // Beside a raised country stand its name and numbers, below it the years.
    const room = this.lifted.value * (1 - Math.min(1, Math.max(0, (u - 0.5) / 0.35)))
    if (this.camera.aspect > 1) {
      s.shift[0] += 0.055 * room
      s.shift[1] -= 0.035 * room
    }
    // Two countries take up the whole width.
    const both = this.paired.value * (1 - Math.min(1, Math.max(0, (u - 0.5) / 0.35)))
    s.shift[0] *= 1 - both
    s.shift[1] += (this.sunk.value - s.shift[1]) * both
    return s
  }

  /** Arranges the camera, the light and the goods for the present view. */
  private place(dt: number): void {
    const { camera, stage } = this
    const { lon, lat, u, zoom } = this.pilot.view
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
    this.sea.show(Math.min(1, wave(u) / 0.4))
    const { pen } = this.planet
    pen.size.value.set(this.size[0], this.size[1]).multiplyScalar(this.pixels())
    // Lines belong to the size of the planet in the window: finer on a phone, a little bolder on a large screen.
    const whole = (this.size[1] / 2 / Math.tan((s.fov * Math.PI) / 360)) * (R / (R + (reach - R) * zoom))
    pen.pixel.value = this.pixels() * MathUtils.clamp(whole / STYLE.lines.planet, STYLE.lines.least, STYLE.lines.most)
    pen.map.value = this.uSpace.value = MathUtils.smoothstep(u, 0.72, 0.98)
    this.uMiddle.value.set(0.5 + s.shift[0], 0.5 + s.shift[1])
    pen.near.value = Math.log(Math.max(1, zoom)) / Math.log(NEAREST)
    pen.eye.value.copy(viewer)
    camera.updateMatrixWorld()
    this.planet.look(viewer, new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.globe.matrix))
    pen.hot.value.set(this.hot[0]!.country, this.hot[0]!.heat.value, this.hot[1]!.country, this.hot[1]!.heat.value)
    this.planet.setApart(this.live.map((l) => ({ country: l.rig.country, left: l.rig.left(l.rise.value) })))
    this.rigs.forEach((rig) => (rig.object.visible = this.live.some((l) => l.rig === rig)))
    const plate = this.plateTurn()
    for (const l of this.live) {
      l.rig.seat = { x: l.seat.x.value, z: l.seat.z.value, amount: l.seat.amount.value, plate }
      l.rig.update(l.rise.value, viewer, this.look.near, this.now, dt, this.telling && l.rig.country === this.home ? undefined : { wave: wave(u), centre })
      for (const g of l.rig.wanted) if (!this.asked.has(g)) void this.detail(g)
    }
    // A macro lens at the start; the focus deepens as the camera backs away.
    const macro = 1 - Math.min(1, Math.max(0, (u - 0.1) / 0.16))
    this.lens.set(s.focus * 0.97, s.focus * 0.75 + (1 - macro) * 40, 3 * macro * macro)

    // On the planet the light comes over the viewer's left shoulder; on the plate it rakes across the goods.
    const late = Math.min(1, Math.max(0, (u - 0.5) / 0.35))
    const size = Math.min(118, Math.max(7, s.focus * 0.62))
    const dir = new Vector3(-0.75, 0.78, 0.42).lerp(new Vector3(...SUN), late).normalize()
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

/** A country that has just come has its seat already; `null` = over its own land. */
const seated = (at: { x: number; z: number } | null): Live['seat'] => ({ x: new Spring(at?.x ?? 0), z: new Spring(at?.z ?? 0), amount: new Spring(at ? 1 : 0) })

function trade(kit: Kit, ground: Ground, comp: Composition, direction: Direction, year: number, loss: Omit<Loss, 'renewed'> | null): Trade {
  const whole = ground.groups(comp, kit.orders, direction, year)
  return pierced({ direction, year, comp, whole, groups: whole, lifts: ground.lifts(comp, kit.people, year), loss: null }, ground, loss)
}

/** The same year with other goods missing, or none. */
function pierced(t: Trade, ground: Ground, loss: Omit<Loss, 'renewed'> | null): Trade {
  if (!loss) return { ...t, groups: t.whole, loss: null }
  const { groups, renewed } = ground.pierced(t.whole, loss.outcome, loss.gone)
  return { ...t, groups, loss: { ...loss, renewed } }
}

/** Goods that came from somebody else before the change already do not come again. */
const fresh = (now: Uint8Array | null | undefined, before: Uint8Array | null | undefined): Uint8Array | undefined => (now && before ? now.map((r, n) => (before[n] ? 0 : r)) : now) ?? undefined
