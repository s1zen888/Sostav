import { BufferGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Vector3, type MeshStandardNodeMaterial } from 'three/webgpu'
import { attribute, clamp, cos, cross, float, fract, instanceIndex, mix, normalize, positionGeometry, normalGeometry, sin, transformNormalToView, uniform, varying, vec3 } from 'three/tsl'
import { EASE_IN, EASE_OUT } from './motion'
import { begun, R } from './globe'
import { goodsMaterial } from './surface'

/** Lower face of the continents. */
export const KEEL = 2.4
/** Share of the wave's run that one item needs. */
const RISE = 0.13

export interface PlanetCell {
  dir: Vector3
  /** radians, counter-clockwise from east, to the first corner */
  turn: number
  radius: number
  lift: number
  /** height of the block of ground under the goods */
  thick: number
  /** 0…1, distance from where the wave starts */
  far: number
}

const uWave = uniform(0)

function place(m: MeshStandardNodeMaterial, axis: Vector3, tile: boolean): void {
  const place = attribute<'vec4'>('aPlace', 'vec4') // direction, thickness
  const dir = place.xyz
  const cell = attribute<'vec4'>('aCell', 'vec4') // turn, radius, lift, far
  const north = vec3(axis.x, axis.y, axis.z)
  const east = normalize(cross(north, dir))
  const south = cross(east, dir)

  // The same easing as itemProgress() in motion.ts.
  const t = clamp(uWave.sub(cell.w.mul(1 - RISE)).div(RISE), 0, 1)
  const up = float(1).sub(float(1).sub(t.pow(EASE_IN)).pow(EASE_OUT))

  const [c, s] = [cos(cell.x), sin(cell.x)]
  const turned = (v: typeof positionGeometry) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)))
  const p = turned(positionGeometry)
  const n = turned(normalGeometry as typeof positionGeometry)

  const size = cell.y.mul(up)
  const foot = mix(float(R - 9), cell.z.add(R), up)
  const y = tile ? p.y.mul(place.w).mul(up) : p.y.mul(size)
  m.positionNode = east.mul(p.x.mul(size)).add(south.mul(p.z.mul(size))).add(dir.mul(foot.add(y)))
  m.normalNode = varying(transformNormalToView(east.mul(n.x).add(dir.mul(n.y)).add(south.mul(n.z)))).normalize()
}

function field(shape: BufferGeometry, unsorted: readonly PlanetCell[], axis: Vector3, tile: boolean): Mesh {
  const cells = [...unsorted].sort((a, b) => a.far - b.far)
  const far = Float32Array.from(cells, (c) => c.far)
  const g = new InstancedBufferGeometry()
  for (const k of ['position', 'normal', 'paint', 'surface']) g.setAttribute(k, shape.getAttribute(k))
  g.setIndex(shape.index)
  g.instanceCount = cells.length
  const dir = new Float32Array(cells.length * 4)
  const cell = new Float32Array(cells.length * 4)
  cells.forEach((c, n) => {
    dir.set([c.dir.x, c.dir.y, c.dir.z, c.thick], n * 4)
    cell.set([c.turn, c.radius, c.lift, c.far], n * 4)
  })
  g.setAttribute('aPlace', new InstancedBufferAttribute(dir, 4))
  g.setAttribute('aCell', new InstancedBufferAttribute(cell, 4))
  const m = goodsMaterial(fract(float(instanceIndex).mul(0.61803)), false)
  place(m, axis, tile)
  const mesh = new Mesh(g, m)
  mesh.frustumCulled = false
  mesh.userData.reach = () => {
    g.instanceCount = begun(far, uWave.value, RISE)
    mesh.visible = g.instanceCount > 0
  }
  mesh.castShadow = !tile
  mesh.receiveShadow = true
  return mesh
}

/** Moves the wave and leaves out everything it has not reached yet. */
export function setWave(planet: Group, time: number): void {
  uWave.value = time
  planet.visible = time > 0
  planet.children.forEach((m) => (m.userData.reach as () => void)())
}

/** `byGroup[g]` are the cells that show goods of group g; `tiles` is every cell including the empty ones. */
export function createPlanet(shapes: readonly BufferGeometry[], tile: BufferGeometry, byGroup: readonly PlanetCell[][], tiles: PlanetCell[], axis: Vector3): Group {
  const planet = new Group()
  planet.add(field(tile, tiles, axis, true))
  byGroup.forEach((cells, g) => cells.length && planet.add(field(shapes[g]!, cells, axis, false)))
  return planet
}
