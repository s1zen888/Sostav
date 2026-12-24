// data/work/models/*.glb -> web/public/models, Meshopt-compressed: planet.glb and country.glb hold the coarse
// and the middle model of every group, <id>.glb only the close-up. Usage: node scripts/pack_models.mjs
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Document, Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, meshopt, mergeDocuments, prune, unpartition, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const at = (path) => fileURLToPath(new URL(path, import.meta.url))
const [from, to] = [at('../../data/work/models/'), at('../public/models/')]
const ids = JSON.parse(readFileSync(at('../public/data/meta.json'), 'utf8')).groups.map((g) => g.id)
await MeshoptEncoder.ready
await MeshoptDecoder.ready
const quiet = new Logger(Logger.Verbosity.WARN)
const io = new NodeIO().setLogger(quiet).registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
mkdirSync(to, { recursive: true })

/** One level of one model, its mesh and node called `name`. */
async function level(id, lod, name) {
  const doc = await io.read(`${from}${id}.glb`)
  for (const node of doc.getRoot().listNodes()) if (node.getName() !== `lod${lod}`) node.dispose()
  for (const node of doc.getRoot().listNodes()) node.setName(name).getMesh().setName(name)
  await doc.transform(prune({ keepAttributes: true }))
  return doc
}

async function write(file, doc) {
  await doc.transform(dedup(), weld(), prune({ keepAttributes: true }), unpartition(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeColor: 12, quantizeGeneric: 8 }))
  await io.write(`${to}${file}.glb`, doc)
}

for (const [file, lod] of [['planet', 2], ['country', 1]]) {
  const all = new Document().setLogger(quiet)
  const scene = all.createScene()
  for (const id of ids) mergeDocuments(all, await level(id, lod, id))
  for (const other of all.getRoot().listScenes()) {
    if (other === scene) continue
    other.listChildren().forEach((n) => scene.addChild(n))
    other.dispose()
  }
  all.getRoot().setDefaultScene(scene)
  await write(file, all)
}
await Promise.all(ids.map(async (id) => write(id, await level(id, 0, id))))
