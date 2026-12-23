// Checks every web/public/models/*.glb against the limits in the design. Usage: node scripts/check_models.mjs
import { readdirSync, statSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { getBounds } from '@gltf-transform/functions'
import { MeshoptDecoder } from 'meshoptimizer'

const LIMITS = { lod0: 15000, lod1: 800, lod2: 20 }
const dir = new URL('../public/models/', import.meta.url)
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })

let files = []
try { files = readdirSync(dir).filter((f) => f.endsWith('.glb')) } catch {}
const problems = []
if (files.length === 0) problems.push('no models found')
for (const file of files) {
  const url = new URL(file, dir)
  const bad = (text) => problems.push(`${file}: ${text}`)
  const kb = statSync(url).size / 1024
  if (kb > 600) bad(`${kb.toFixed(0)} KB, limit 600`)
  const root = (await io.read(decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:)/, '$1'))).getRoot()
  const report = []
  for (const [name, limit] of Object.entries(LIMITS)) {
    const node = root.listNodes().find((n) => n.getName() === name)
    if (!node?.getMesh()) { bad(`no mesh ${name}`); continue }
    const prims = node.getMesh().listPrimitives()
    const tris = prims.reduce((a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0)
    if (tris > limit) bad(`${name} has ${tris} triangles, limit ${limit}`)
    for (const p of prims) {
      if (!p.getAttribute('NORMAL')) bad(`${name} has no normals`)
      if (name !== 'lod2' && !p.getAttribute('TEXCOORD_0')) bad(`${name} has no UV`)
      if (name === 'lod2' && !p.getAttribute('COLOR_0')) bad('lod2 has no baked vertex colour')
    }
    const { min, max } = getBounds(node)
    const reach = Math.max(-min[0], max[0], -min[2], max[2])
    if (reach > 1.001) bad(`${name} reaches ${reach.toFixed(3)} from the centre, limit 1`)
    if (max[1] > 1.201 || min[1] < -0.01) bad(`${name} height ${min[1].toFixed(3)}…${max[1].toFixed(3)}, allowed 0…1.2`)
    report.push(`${name} ${tris} tris h=${max[1].toFixed(2)}`)
  }
  console.log(file, `${kb.toFixed(0)} KB |`, report.join(' | '))
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
console.log('all models are within limits')
