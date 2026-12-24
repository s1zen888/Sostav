import { BufferAttribute, BufferGeometry, type Mesh } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { bytes } from '../data/fetch'

const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255)

/** Packs a model into the five buffers the shaders read: position, normal, paint (√rgb, tint), surface (metal, rough, wear, light). */
function pack(src: BufferGeometry): BufferGeometry {
  const n = src.getAttribute('position').count
  const [pos, nor, col, surf, mask] = ['position', 'normal', 'color', '_surf', '_mask'].map((k) => src.getAttribute(k))
  const out = new BufferGeometry()
  const p = new Float32Array(n * 3)
  const q = new Float32Array(n * 3)
  const paint = new Uint8Array(n * 4)
  const surface = new Uint8Array(n * 4)
  for (let k = 0; k < n; k++) {
    p.set([pos!.getX(k), pos!.getY(k), pos!.getZ(k)], k * 3)
    q.set([nor!.getX(k), nor!.getY(k), nor!.getZ(k)], k * 3)
    paint.set([byte(Math.sqrt(col!.getX(k))), byte(Math.sqrt(col!.getY(k))), byte(Math.sqrt(col!.getZ(k))), byte(mask!.getY(k))], k * 4)
    surface.set([byte(surf!.getX(k)), byte(surf!.getY(k)), byte(surf!.getZ(k)), byte(mask!.getX(k))], k * 4)
  }
  out.setAttribute('position', new BufferAttribute(p, 3))
  out.setAttribute('normal', new BufferAttribute(q, 3))
  out.setAttribute('paint', new BufferAttribute(paint, 4, true))
  out.setAttribute('surface', new BufferAttribute(surface, 4, true))
  out.setIndex(src.index)
  return out
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

async function read(file: string): Promise<Map<string, BufferGeometry>> {
  const { scene } = await loader.parseAsync(await bytes(`models/${file}.glb`), '')
  scene.updateMatrixWorld(true)
  const out = new Map<string, BufferGeometry>()
  scene.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    const g = mesh.geometry
    // Meshopt stores positions as small integers; the node matrix turns them back into units.
    const pos = g.getAttribute('position')
    const f = new Float32Array(pos.count * 3)
    for (let n = 0; n < pos.count; n++) f.set([pos.getX(n), pos.getY(n), pos.getZ(n)], n * 3)
    g.setAttribute('position', new BufferAttribute(f, 3).applyMatrix4(mesh.matrixWorld))
    out.set(mesh.name, pack(g))
  })
  return out
}

export interface Shapes {
  /** up to 20 triangles, for the planet; by group number */
  planet: BufferGeometry[]
  /** up to 800 triangles, for a raised country */
  country: BufferGeometry[]
}

export async function loadShapes(ids: readonly string[]): Promise<Shapes> {
  const pick = async (file: string) => {
    const all = await read(file)
    return ids.map((id) => {
      const g = all.get(id)
      if (!g) throw new Error(`В файле ${file}.glb нет модели ${id}`)
      return g
    })
  }
  const [planet, country] = await Promise.all([pick('planet'), pick('country')])
  return { planet, country }
}

const details = new Map<string, Promise<BufferGeometry>>()

/** The close-up of one group; loaded once, when somebody first looks at it from near. */
export function loadDetail(id: string): Promise<BufferGeometry> {
  let g = details.get(id)
  if (!g) {
    g = read(id).then((all) => [...all.values()][0]!)
    details.set(id, g)
    g.catch(() => details.delete(id)) // a lost connection must not leave the group coarse for good
  }
  return g
}
