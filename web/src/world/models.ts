import { BufferAttribute, BufferGeometry, type Mesh } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { prism } from './prism'

export type Lods = [BufferGeometry, BufferGeometry, BufferGeometry]

/** Groups that have a finished model; the others are shown as a plain prism of the right material. */
const READY = new Set(['oil', 'copper', 'gold', 'gas', 'transport', 'other'])

/** Material of a group while its model is not made yet: colour, metalness, roughness, height. */
const STAND_IN: Record<string, [string, number, number, number]> = {
  cotton: ['#ece6da', 0, 0.95, 0.75],
  clothing: ['#3d5a8c', 0, 0.9, 0.6],
  coal: ['#1e1e20', 0, 0.75, 0.6],
  steel: ['#8b4a35', 0.35, 0.65, 0.7],
  metals: ['#c3c8cb', 1, 0.36, 0.6],
  grain: ['#d9a850', 0, 0.85, 0.55],
  produce: ['#6f9a3a', 0, 0.55, 0.6],
  coffee: ['#5a3420', 0, 0.7, 0.55],
  meat: ['#d98d7c', 0, 0.45, 0.5],
  food: ['#c9743a', 0, 0.55, 0.65],
  wood: ['#b98a58', 0, 0.8, 0.65],
  chemicals: ['#e9e4c4', 0, 0.8, 0.6],
  medicine: ['#f4f5f3', 0, 0.35, 0.5],
  plastics: ['#c8d6e2', 0, 0.3, 0.6],
  machines: ['#7f8f8a', 0.5, 0.45, 0.8],
  electronics: ['#2f7a55', 0.2, 0.4, 0.45],
}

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

export async function loadModels(ids: readonly string[]): Promise<Lods[]> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  return Promise.all(
    ids.map(async (id): Promise<Lods> => {
      if (!READY.has(id)) {
        const [colour, metal, rough, height] = STAND_IN[id]!
        const g = prism(0, height, colour, metal, rough, 0.88, false)
        return [g, g, g]
      }
      const { scene } = await loader.loadAsync(`./models/${id}.glb`)
      scene.updateMatrixWorld(true)
      return [0, 1, 2].map((k) => {
        const mesh = scene.getObjectByName(`lod${k}`) as Mesh
        const g = mesh.geometry.clone()
        // Meshopt stores positions as small integers; the node matrix turns them back into units.
        const pos = g.getAttribute('position')
        const f = new Float32Array(pos.count * 3)
        for (let n = 0; n < pos.count; n++) f.set([pos.getX(n), pos.getY(n), pos.getZ(n)], n * 3)
        g.setAttribute('position', new BufferAttribute(f, 3).applyMatrix4(mesh.matrixWorld))
        return pack(g)
      }) as Lods
    }),
  )
}
