import { fog, float, positionView, screenUV, smoothstep, uniform, color, mix, vec2 } from 'three/tsl'
import { Group, type PerspectiveCamera, Vector3, type WebGPURenderer } from 'three/webgpu'
import { loadComp, loadMeta, loadOrder, loadPop, loadSlots, type Composition, type Country as CountryInfo, type Meta } from '../data/load'
import { createLens, type Lens } from '../engine/lens'
import { LOOKS, TOP, type Look } from '../engine/quality'
import type { Stage } from '../engine/stage'
import { bend, strata } from '../world/allocate'
import { Country } from '../world/country'
import { R, direction, globeTurn, wave } from '../world/globe'
import { Ground, type Orders, type People } from '../world/ground'
import { loadDetail, loadShapes, type Shapes } from '../world/models'
import { prism } from '../world/prism'
import { KEEL, Planet } from '../world/planet'
import { deepest } from '../world/places'
import { cameraAt, type Subject } from './camera'

const YEAR = 2024

interface Kit {
  meta: Meta
  comp: Composition
  orders: Orders
  people: People
  shapes: Shapes
  home: number
  xy: Float32Array
}

/** Everything that depends on how fine the grid of the planet is. */
async function build({ meta, comp, orders, people, shapes, home, xy }: Kit, res: 3 | 4): Promise<{ planet: Planet; country: Country }> {
  const ground = await Ground.load(res, meta)
  const slot = meta.countries[home]!.slot!
  const groups = ground.groups(comp, orders, 'sells', YEAR)
  const lifts = ground.lifts(comp, people, YEAR)
  const mine = ground.owned.get(home)!
  const places = xy.length / 2
  const items = strata(comp.of(home), Array.from({ length: places }, (_, k) => xy[k * 2 + 1]! + bend(xy[k * 2]! * 1.6, xy[k * 2 + 1]! * 1.6) * 0.07), orders.of('sells', home))
  const homes = Array.from(mine, (n) => ({ dir: ground.dirs[n]!, turn: ground.turns[n]!, radius: ground.radii[n]!, lift: lifts[n]!, thick: Math.min(lifts[n]! + KEEL, ground.caps[n]!) }))
  const tile = prism(-1, 0, '#b9b3a4', 0, 0.85)
  const planet = new Planet(shapes.planet, tile, ground, groups, lifts)
  planet.setApart([{ country: home, left: 0 }])
  return { planet, country: new Country(shapes.country, tile, xy, slot.spacing, items, homes, Uint8Array.from(mine, (n) => groups[n]!), slot) }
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
    private planet: Planet,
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
    this.globe.add(planet.object, country.object)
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
    const [comp, orders, people, xy, shapes] = await Promise.all([loadComp(meta, 'sells', YEAR), loadOrder(meta), loadPop(meta), loadSlots(iso3), loadShapes(meta.groups.map((g) => g.id))])
    const kit = { meta, comp, orders, people, shapes, home, xy }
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
    this.globe.remove(this.planet.object, this.country.object)
    this.planet.dispose()
    this.country.dispose()
    this.grid = grid
    this.planet = next.planet
    this.country = next.country
    this.globe.add(this.planet.object, this.country.object)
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

    const { lon, lat } = this.info.country.slot!
    this.planet.setWave(wave(u), direction(lon, lat))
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
