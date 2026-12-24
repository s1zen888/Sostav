import { type BufferGeometry, Group, InstancedBufferAttribute, InstancedMesh, type Material, Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import { attribute } from 'three/tsl'
import { EMPTY } from './allocate'
import { globeTurn, R, RAISED_ALTITUDE, RAISED_HALF, raise } from './globe'
import { ease } from './motion'
import { goodsMaterial } from './surface'

const SLAB = 1.15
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

interface Item {
  group: number
  raised: Vector3
  raisedTurn: number
  home: Home
  /** several items can end up in one cell; only the first stays visible there */
  first: boolean
  delay: number
  seed: number
}

/**
 * The thousand items of one country, moving between the raised plate and the planet. Inside, the country lies on
 * top of the planet (y up); the object itself carries the turn that puts it in its geographic place.
 */
export class Country {
  readonly object = new Group()
  readonly items: Item[]
  readonly itemRadius: number
  private readonly fields: { group: number; near?: InstancedMesh; far: InstancedMesh; count: number }[] = []
  private readonly slab: InstancedMesh

  constructor(shapes: readonly BufferGeometry[], tile: BufferGeometry, xy: Float32Array, spacing: number, groups: Uint8Array, cells: readonly Home[], cellGroups: Uint8Array, at: { lon: number; lat: number }) {
    const turn = globeTurn(at.lon, at.lat)
    this.axis = new Vector3(0, 0, 1).applyMatrix4(turn)
    this.object.matrixAutoUpdate = false
    this.object.matrix.copy(turn).transpose()
    this.itemRadius = (spacing * RAISED_HALF) / Math.sqrt(3)
    const rank = new Map<number, { cells: number[]; size: number; seen: number }>()
    groups.forEach((g) => {
      const r = rank.get(g) ?? { cells: [], size: 0, seen: 0 }
      r.size++
      rank.set(g, r)
    })
    cellGroups.forEach((g, n) => rank.get(g)?.cells.push(n))
    const taken = new Set<number>()
    this.items = Array.from(groups, (group, n) => {
      const raised = new Vector3(xy[n * 2]! * RAISED_HALF, 0, -xy[n * 2 + 1]! * RAISED_HALF)
      const r = rank.get(group)!
      const order = r.cells.length ? Math.floor((r.seen++ * r.cells.length) / r.size) : -1
      const at = order >= 0 ? r.cells[order]! : Math.floor((n * cells.length) / groups.length)
      const first = order >= 0 && !taken.has(at)
      if (first) taken.add(at)
      const seed = (n * 0.61803398875) % 1
      return {
        group, raised, home: { ...cells[at]!, dir: cells[at]!.dir.clone().applyMatrix4(turn) }, first, seed,
        raisedTurn: Math.PI / 6 + (Math.floor(seed * 6) * Math.PI) / 3,
        delay: (raised.length() / (RAISED_HALF * 1.3)) * 0.35,
      }
    })

    for (const [group, r] of rank)
      if (group !== EMPTY) this.fields.push({ group, far: this.make(shapes[group]!, r.size, false, true), count: r.size })
    this.slab = this.make(tile, groups.length, true, false)
  }

  /** Groups whose close-up is still missing. */
  get coarse(): number[] {
    return this.fields.filter((f) => !f.near).map((f) => f.group)
  }

  /** Hands over the close-up of a group once it has arrived; until then the middle model stands in. */
  refine(group: number, shape: BufferGeometry): void {
    const f = this.fields.find((f) => f.group === group)
    if (f && !f.near) f.near = this.make(shape, f.count, true, true)
  }

  private make(shape: BufferGeometry, count: number, fine: boolean, shadow: boolean): InstancedMesh {
    const g = shape.clone()
    g.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(count), 1))
    const mesh = new InstancedMesh(g, goodsMaterial(attribute<'float'>('aSeed', 'float'), fine), count)
    mesh.frustumCulled = false
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    this.object.add(mesh)
    return mesh
  }

  private readonly axis: Vector3

  private get toInside(): Matrix4 {
    return new Matrix4().copy(this.object.matrix).transpose()
  }

  dispose(): void {
    for (const mesh of this.object.children as InstancedMesh[]) {
      // Attributes of the models themselves stay: the next country shares them.
      ;(mesh.material as Material).dispose()
      mesh.dispose()
    }
  }

  /** `viewer` is where the camera is, in the coordinates of the planet. */
  update(u: number, viewer: Vector3, nearLimit: number): void {
    const eye = viewer.clone().applyMatrix4(this.toInside)
    const { amount } = raise(u)
    const down = 1 - amount
    const [pos, foot, up, east, south, scale] = [0, 1, 2, 3, 4, 5].map(() => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3]
    const [m, basis, turn] = [new Matrix4(), new Matrix4(), new Quaternion()]
    const spin = new Quaternion()
    const slot = new Map(this.fields.map((f) => [f.group, { f, near: 0, far: 0 }]))

    this.items.forEach((it, n) => {
      const k = ease(Math.min(1, Math.max(0, (down - it.delay * 0.6) / (1 - 0.35 * 0.6))))
      foot.copy(it.raised).setY(R + RAISED_ALTITUDE)
      pos.copy(it.home.dir).multiplyScalar(R + it.home.lift)
      pos.lerpVectors(foot, pos, k)
      up.lerpVectors(Y, it.home.dir, k).normalize()
      east.crossVectors(this.axis, up).normalize()
      south.crossVectors(east, up)
      basis.makeBasis(east, up, south)
      spin.setFromAxisAngle(Y, it.raisedTurn + shortest(it.home.turn - it.raisedTurn) * k)
      turn.setFromRotationMatrix(basis).multiply(spin)
      const radius = (this.itemRadius + (it.home.radius - this.itemRadius) * k) * (it.first ? 1 : 1 - k)

      const s = slot.get(it.group)
      if (s) {
        const near = !!s.f.near && pos.distanceTo(eye) < nearLimit * radius
        const mesh = near ? s.f.near! : s.f.far
        const at = near ? s.near++ : s.far++
        mesh.setMatrixAt(at, m.compose(pos, turn, scale.setScalar(Math.max(1e-4, radius))))
        ;(mesh.geometry.getAttribute('aSeed') as InstancedBufferAttribute).setX(at, it.seed)
      }
      const thick = SLAB + (it.home.thick - SLAB) * k ** 6
      spin.setFromAxisAngle(Y, Math.PI / 6 + shortest(it.home.turn - Math.PI / 6) * k)
      turn.setFromRotationMatrix(basis).multiply(spin)
      this.slab.setMatrixAt(n, m.compose(pos, turn, scale.set(Math.max(1e-4, radius), thick, Math.max(1e-4, radius))))
    })
    for (const { f, near, far } of slot.values())
      for (const [mesh, count] of [[f.near, near], [f.far, far]] as const) {
        if (!mesh) continue
        mesh.count = count
        mesh.visible = count > 0
        mesh.instanceMatrix.needsUpdate = true
        mesh.geometry.getAttribute('aSeed').needsUpdate = true
      }
    this.slab.instanceMatrix.needsUpdate = true
  }
}

/** Hexagons look the same every 60°, so an item never has to turn further than 30°. */
function shortest(a: number): number {
  const step = Math.PI / 3
  return a - Math.round(a / step) * step
}
