import { fog, float, positionView, screenUV, smoothstep, uniform, color, mix, vec2 } from 'three/tsl'
import { Group, type Material, type Mesh, type PerspectiveCamera, Vector3, type WebGPURenderer } from 'three/webgpu'
import { loadCells, loadComp, loadHex, loadMeta, loadSlots, HAS_DATA, NO_DATA, type Composition, type Country as CountryInfo, type Meta } from '../data/load'
import { createLens, type Lens } from '../engine/lens'
import { LOOKS, TOP, type Look } from '../engine/quality'
import type { Stage } from '../engine/stage'
import { bend, EMPTY, strata } from '../world/allocate'
import { Country } from '../world/country'
import { KM, R, direction, globeTurn, terrace, wave } from '../world/globe'
import { loadDetail, loadShapes, type Shapes } from '../world/models'
import { prism } from '../world/prism'
import { createPlanet, KEEL, setWave, type PlanetCell } from '../world/planet'
import { deepest, landSizes } from '../world/places'
import { cameraAt, type Subject } from './camera'

const HEX_KM = { 3: 100, 4: 40 } as const
const YEAR = 2024

interface Kit {
  meta: Meta
  comp: Composition
  shapes: Shapes
  home: number
  xy: Float32Array
}

/** Everything that depends on how fine the grid of the planet is. */
async function build({ meta, comp, shapes, home, xy }: Kit, res: 3 | 4): Promise<{ planet: Group; country: Country }> {
  const [cells, hex] = await Promise.all([loadCells(res), loadHex(res)])
  const slot = meta.countries[home]!.slot!
  const centre = direction(slot.lon, slot.lat)
  const sells = (c: number) => comp.of(c)

  const all: PlanetCell[] = []
  const owned = new Map<number, number[]>()
  const lift = new Map<number, number>()
  for (let n = 0; n < cells.count; n++) {
    const c = cells.country[n]!
    const live = cells.status[n] === HAS_DATA && !!meta.countries[c]
    if (live && !lift.has(c)) {
      const pop = meta.countries[c]!.pop
      lift.set(c, pop ? terrace((sells(c).reduce((a, b) => a + b, 0) * 1e6) / pop) : 0.2)
    }
    const dir = direction(cells.lon[n]!, cells.lat[n]!)
    all.push({
      dir,
      turn: (hex[n * 2]! / 256) * (Math.PI / 3),
      radius: (hex[n * 2 + 1]! / 255) * HEX_KM[res] * KM * 1.01,
      lift: live ? lift.get(c)! : cells.status[n] === NO_DATA ? 0.2 : 0.1,
      thick: 0,
      far: Math.acos(Math.min(1, Math.max(-1, dir.dot(centre)))) / Math.PI,
    })
    if (live) {
      const list = owned.get(c)
      if (list) list.push(n)
      else owned.set(c, [n])
    }
  }
  // A small island as deep as a continent would look like a stick, so its depth follows its size.
  const land = landSizes(all.map((c) => c.dir.clone().multiplyScalar(R)), all.map((c) => c.radius))
  all.forEach((c, n) => (c.thick = Math.min(c.lift + KEEL, c.radius * (0.5 + 0.55 * Math.sqrt(land[n]!)))))

  const layers = (c: number, list: number[]) => {
    const lat = list.map((n) => cells.lat[n]!)
    const [low, high] = minmax(lat)
    return strata(sells(c), list.map((n, k) => lat[k]! + bend(cells.lon[n]! / 4, lat[k]! / 4) * (high - low) * 0.045))
  }
  const byGroup: PlanetCell[][] = meta.groups.map(() => [])
  for (const [c, list] of owned)
    if (c !== home) layers(c, list).forEach((g, k) => g !== EMPTY && byGroup[g]!.push(all[list[k]!]!))

  const mine = owned.get(home)!
  const inHome = new Set(mine)
  const places = xy.length / 2
  const groups = strata(sells(home), Array.from({ length: places }, (_, k) => xy[k * 2 + 1]! + bend(xy[k * 2]! * 1.6, xy[k * 2 + 1]! * 1.6) * 0.07))
  const tile = prism(-1, 0, '#b9b3a4', 0, 0.85)
  return {
    planet: createPlanet(shapes.planet, tile, byGroup, all.filter((_, n) => !inHome.has(n))),
    country: new Country(shapes.country, tile, xy, slot.spacing, groups, mine.map((n) => all[n]!), layers(home, mine), slot),
  }
}

export class Shot {
  readonly info: { country: CountryInfo; count: number; year: number }
  readonly lens: Lens
  private readonly subject: Subject
  private readonly fogRange = uniform(vec2(1e4, 2e4) as never) as unknown as { value: { x: number; y: number } }
  private look: Look = LOOKS[TOP]!
  /** planet and countries in geographic coordinates; its turn decides which place faces the viewer */
  private readonly globe = new Group()

  private constructor(
    renderer: WebGPURenderer,
    private readonly stage: Stage,
    private readonly camera: PerspectiveCamera,
    private readonly kit: Kit,
    private grid: 3 | 4,
    private planet: Group,
    private country: Country,
  ) {
    this.lens = createLens(renderer, stage.scene, camera)
    const values = kit.comp.of(kit.home)
    const top = values.indexOf(Math.max(...values))
    const shown = country.items.map((i) => i.group === top)
    // Open deep inside the largest patch, where nothing but this product is in sight.
    const spots = country.items.map((i) => i.raised)
    this.subject = { hero: spots[deepest(spots, shown)]!.clone() }
    this.info = { country: kit.meta.countries[kit.home]!, count: shown.filter(Boolean).length, year: YEAR }
    this.globe.matrixAutoUpdate = false
    this.globe.add(planet, country.object)
    stage.scene.add(this.globe)
    const { lon, lat } = this.info.country.slot!
    this.turnTo(lon, lat)
    this.atmosphere()
  }

  turnTo(lon: number, lat: number): void {
    this.globe.matrix.copy(globeTurn(lon, lat))
    this.globe.updateMatrixWorld(true)
  }

  /** Fetches the close-ups the opening does not need; resolves when all of them are in place. */
  async refine(): Promise<void> {
    const { country, kit } = this
    await Promise.all(country.coarse.map(async (g) => country.refine(g, await loadDetail(kit.meta.groups[g]!.id))))
  }

  static async load(renderer: WebGPURenderer, stage: Stage, camera: PerspectiveCamera, iso3: string, grid: 3 | 4): Promise<Shot> {
    const meta = await loadMeta()
    const home = meta.countries.findIndex((c) => c.iso3 === iso3 && c.slot)
    const [comp, xy, shapes] = await Promise.all([loadComp(meta, 'sells', YEAR), loadSlots(iso3), loadShapes(meta.groups.map((g) => g.id))])
    const kit = { meta, comp, shapes, home, xy }
    const { planet, country } = await build(kit, grid)
    const values = comp.of(home)
    const top = values.indexOf(Math.max(...values))
    country.refine(top, await loadDetail(meta.groups[top]!.id)) // the shot opens on this one
    return new Shot(renderer, stage, camera, kit, grid, planet, country)
  }

  /** Rebuilds the planet on a coarser or finer grid. */
  async regrid(grid: 3 | 4): Promise<void> {
    if (grid === this.grid) return
    const next = await build(this.kit, grid)
    const missing = new Set(this.country.coarse)
    await Promise.all(next.country.coarse.filter((g) => !missing.has(g)).map(async (g) => next.country.refine(g, await loadDetail(this.kit.meta.groups[g]!.id))))
    this.globe.remove(this.planet, this.country.object)
    this.planet.children.forEach((m) => {
      ;(m as Mesh).geometry.dispose()
      ;((m as Mesh).material as Material).dispose()
    })
    this.country.dispose()
    this.grid = grid
    this.planet = next.planet
    this.country = next.country
    this.globe.add(this.planet, this.country.object)
    this.globe.updateMatrixWorld(true)
  }

  /** Far things sink into the colour of the water, so the near side of the planet reads first. */
  private atmosphere(): void {
    const water = color('#0e5a5e')
    const range = this.fogRange as never as ReturnType<typeof vec2>
    const depth = positionView.length()
    this.stage.scene.fogNode = fog(water, smoothstep(range.x, range.y, depth).mul(0.93))
    const lit = smoothstep(float(1.05), float(0), screenUV.sub(vec2(0.3, 0.12)).length())
    this.stage.scene.backgroundNode = mix(water.mul(0.8), water.mul(1.28), lit)
  }

  setLook(look: Look): void {
    this.look = look
    this.lens.enabled = look.lens
    this.stage.setShadow(look.shadow)
  }

  seek(u: number): void {
    const { camera, stage } = this
    const s = cameraAt(u, camera.aspect, this.subject)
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

    setWave(this.planet, wave(u))
    this.country.update(u, camera.position.clone().applyMatrix4(this.globe.matrix.clone().transpose()), this.look.near)
    // A macro lens at the start; the focus deepens as the camera backs away.
    const macro = 1 - Math.min(1, Math.max(0, (u - 0.1) / 0.16))
    this.lens.set(s.focus * 0.97, s.focus * 0.75 + (1 - macro) * 40, 3 * macro * macro)

    // On the planet the light comes over the viewer's left shoulder; on the plate it rakes across the goods.
    const late = Math.min(1, Math.max(0, (u - 0.5) / 0.35))
    const size = Math.min(118, Math.max(7, s.focus * 0.62))
    const centre = s.target
    const dir = new Vector3(-0.75, 0.78, 0.42).lerp(new Vector3(-0.86, 0.46, -0.34), late).normalize()
    const { sun } = stage
    sun.castShadow = this.look.shadow > 0 && (this.look.planetShadow || u < 0.62)
    sun.target.position.copy(centre)
    sun.position.copy(centre).addScaledVector(dir, 260)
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
    this.fogRange.value.x = reach - R * 0.62 + (1 - end) * 900
    this.fogRange.value.y = reach + R * 0.95 + (1 - end) * 900
  }
}

function minmax(v: readonly number[]): [number, number] {
  let [a, b] = [Infinity, -Infinity]
  for (const x of v) {
    if (x < a) a = x
    if (x > b) b = x
  }
  return [a, b]
}
