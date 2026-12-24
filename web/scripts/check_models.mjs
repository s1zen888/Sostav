// Checks web/public/models against the limits in the design. Usage: node scripts/check_models.mjs
import { existsSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { getBounds } from '@gltf-transform/functions'
import { MeshoptDecoder } from 'meshoptimizer'

const at = (path) => fileURLToPath(new URL(path, import.meta.url))
const ids = JSON.parse(readFileSync(at('../public/data/meta.json'), 'utf8')).groups.map((g) => g.id)
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const problems = []

async function check(file, names, limit, most) {
  const path = at(`../public/models/${file}.glb`)
  const bad = (text) => problems.push(`${file}: ${text}`)
  if (!existsSync(path)) return bad('no file')
  const kb = statSync(path).size / 1024
  if (kb > most) bad(`${kb.toFixed(0)} KB, limit ${most}`)
  const root = (await io.read(path)).getRoot()
  const report = []
  for (const name of names) {
    const node = root.listNodes().find((n) => n.getName() === name)
    if (!node?.getMesh()) { bad(`no mesh ${name}`); continue }
    const prims = node.getMesh().listPrimitives()
    const tris = prims.reduce((a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0)
    if (tris > limit) bad(`${name} has ${tris} triangles, limit ${limit}`)
    for (const p of prims) for (const need of ['NORMAL', 'COLOR_0', '_SURF', '_MASK']) if (!p.getAttribute(need)) bad(`${name} has no ${need}`)
    const { min, max } = getBounds(node)
    const reach = Math.max(-min[0], max[0], -min[2], max[2])
    if (reach > 1.001) bad(`${name} reaches ${reach.toFixed(3)} from the centre, limit 1`)
    if (max[1] > 1.201 || min[1] < -0.01) bad(`${name} height ${min[1].toFixed(3)}…${max[1].toFixed(3)}, allowed 0…1.2`)
    report.push(`${names.length > 1 ? `${name} ` : ''}${tris}`)
  }
  console.log(file, `${kb.toFixed(0)} KB | triangles:`, report.join(', '))
}

await check('planet', ids, 20, 200)
await check('country', ids, 800, 700)
for (const id of ids) await check(id, [id], 15000, 600)
if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
console.log('all models are within limits')
