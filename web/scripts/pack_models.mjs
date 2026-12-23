// data/work/models/*.glb -> web/public/models/*.glb, Meshopt-compressed. Usage: node scripts/pack_models.mjs
import { mkdirSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const from = fileURLToPath(new URL('../../data/work/models/', import.meta.url))
const to = fileURLToPath(new URL('../public/models/', import.meta.url))
await MeshoptEncoder.ready
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
mkdirSync(to, { recursive: true })
for (const file of readdirSync(from).filter((f) => f.endsWith('.glb'))) {
  const doc = await io.read(from + file)
  await doc.transform(dedup(), weld(), prune({ keepAttributes: true }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeColor: 12, quantizeGeneric: 8 }))
  await io.write(to + file, doc)
}
