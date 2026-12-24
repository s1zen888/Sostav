import { Vector3 } from 'three'
import { HAS_DATA, ICE, loadCells, loadHex, loadLand, NO_DATA, rowOf, type Cells, type Composition, type Direction, type Land, type Meta } from '../data/load'
import { GROUPS, type Outcome } from '../what/reckon'
import { bend, EMPTY, fill, HOLE, southward } from './allocate'
import type { Home } from './country'
import { direction, KEEL, KM, R, terrace } from './globe'
import { byRank, patches, pierce } from './holes'

const HEX_KM = { 3: 100, 4: 40 } as const
const BARE = 0.2
const DISPUTED = 0.1
const SNOW = 0.35

export interface Orders { of(direction: Direction, country: number): Uint8Array }
export interface People { of(country: number, year: number): number }

/** The land cut into hexagons: what never changes about them, and who owns which. */
export class Ground {
  readonly count: number
  readonly dirs: Vector3[]
  /** radians, counter-clockwise from east, to the first corner */
  readonly turns: Float32Array
  readonly radii: Float32Array
  /** where the goods of a cell stand and how large they are: in a cut cell they keep away from the edge of the country */
  readonly stands: Vector3[]
  readonly sizes: Float32Array
  /** cells that are drawn as whole hexagons */
  readonly whole: Uint32Array
  /** cells of every country that has data, in the order of the file */
  readonly owned = new Map<number, Uint32Array>()
  private readonly places = new Map<number, Uint32Array>()
  /** the same cells in the order in which they are emptied */
  private ranked: Map<number, Uint32Array> | null = null

  constructor(readonly cells: Cells, hex: Uint8Array, readonly land: Land, readonly grid: 3 | 4, private readonly meta: Meta) {
    const n = (this.count = cells.count)
    this.dirs = Array.from({ length: n }, (_, k) => direction(cells.lon[k]!, cells.lat[k]!))
    this.turns = Float32Array.from({ length: n }, (_, k) => (hex[k * 2]! / 256) * (Math.PI / 3))
    this.radii = Float32Array.from({ length: n }, (_, k) => (hex[k * 2 + 1]! / 255) * HEX_KM[grid] * KM * 1.01)
    this.stands = this.dirs.slice()
    this.sizes = this.radii.slice()
    const cut = new Uint8Array(n)
    const { seats } = land
    const pole = new Vector3(0, 0, 1)
    seats.cell.forEach((k, s) => {
      const dir = this.dirs[k]!
      const east = new Vector3().crossVectors(pole, dir).normalize()
      this.stands[k] = dir.clone().addScaledVector(east, seats.x[s]! / 6371).addScaledVector(new Vector3().crossVectors(dir, east), seats.y[s]! / 6371).normalize()
      this.sizes[k] = this.radii[k]! * seats.size[s]!
      cut[k] = 1
    })
    this.whole = Uint32Array.from({ length: n }, (_, k) => k).filter((k) => !cut[k])

    const lists = new Map<number, number[]>()
    for (let k = 0; k < n; k++) {
      const c = cells.country[k]!
      if (cells.status[k] !== HAS_DATA || !meta.countries[c]) continue
      const list = lists.get(c)
      if (list) list.push(k)
      else lists.set(c, [k])
    }
    for (const [c, list] of lists) {
      const lat = list.map((k) => cells.lat[k]!)
      const tall = lat.reduce((a, b) => Math.max(a, b), -90) - lat.reduce((a, b) => Math.min(a, b), 90)
      const north = list.map((k, i) => lat[i]! + bend(cells.lon[k]! / 4, lat[i]! / 4) * tall * 0.045)
      this.owned.set(c, Uint32Array.from(list))
      this.places.set(c, southward(north).map((i) => list[i]!))
    }
  }

  static async load(grid: 3 | 4, meta: Meta): Promise<Ground> {
    const [cells, hex, land] = await Promise.all([loadCells(grid), loadHex(grid), loadLand(grid)])
    return new Ground(cells, hex, land, grid, meta)
  }

  /** What lies in every cell in one year. */
  groups(comp: Composition, orders: Orders, direction: Direction, year: number): Uint8Array {
    const out = new Uint8Array(this.count).fill(EMPTY)
    for (const [c, places] of this.places) fill(comp.of(rowOf(this.meta, c, year)), places, orders.of(direction, c), out)
    return out
  }

  /** The same cells after a loss: `gone` has nothing left, the others miss what nobody brings; `renewed` marks what comes from somebody else. */
  pierced(groups: Uint8Array, { lostBy, shortBy }: Outcome, gone: number | null): { groups: Uint8Array; renewed: Uint8Array } {
    const out = { groups: groups.slice(), renewed: new Uint8Array(this.count) }
    for (const [c, places] of this.rank()) {
      if (c === gone) for (const n of places) out.groups[n] = HOLE
      else if ((c + 1) * GROUPS <= lostBy.length) pierce(out.groups, places, lostBy.subarray(c * GROUPS, (c + 1) * GROUPS), shortBy.subarray(c * GROUPS, (c + 1) * GROUPS), out.renewed)
    }
    return out
  }

  /** The order in which the cells of every country become holes. It takes a frame or two to find, so it can be asked for early. */
  rank(): Map<number, Uint32Array> {
    return (this.ranked ??= new Map(Array.from(this.owned, ([c, list]) => [c, byRank(list, (n) => patches(this.dirs[n]!.x * R, this.dirs[n]!.y * R, this.dirs[n]!.z * R, n))])))
  }

  /** The cells of one country and what lies in them. */
  homes(country: number, groups: Uint8Array, lifts: Float32Array): { homes: Home[]; homeGroups: Uint8Array } {
    const mine = this.owned.get(country)!
    return {
      homes: Array.from(mine, (n) => ({ dir: this.stands[n]!, turn: this.turns[n]!, radius: this.sizes[n]!, lift: lifts[n]!, thick: lifts[n]! + KEEL })),
      homeGroups: Uint8Array.from(mine, (n) => groups[n]!),
    }
  }

  /** How high every cell stands: exports or imports per inhabitant. */
  lifts(comp: Composition, people: People, year: number): Float32Array {
    const out = Float32Array.from(this.cells.status, (s) => (s === ICE ? SNOW : s === NO_DATA || s === HAS_DATA ? BARE : DISPUTED))
    for (const [c, list] of this.owned) {
      const row = rowOf(this.meta, c, year)
      const pop = people.of(row, year)
      const lift = pop > 0 ? terrace((comp.of(row).reduce((a, b) => a + b, 0) * 1e6) / pop) : BARE
      for (const k of list) out[k] = lift
    }
    return out
  }
}
