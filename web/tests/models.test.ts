import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import type { Meta } from '../src/data/load'

const path = (file: string) => fileURLToPath(new URL(`../public/${file}`, import.meta.url))
const ids = (JSON.parse(readFileSync(path('data/meta.json'), 'utf8')) as Meta).groups.map((g) => g.id)

async function meshes(file: string): Promise<Map<string, number>> {
  await MeshoptDecoder.ready
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
  const nodes = (await io.read(path(file))).getRoot().listNodes().filter((n) => n.getMesh())
  return new Map(nodes.map((n) => [n.getName(), n.getMesh()!.listPrimitives().reduce((a, p) => a + p.getIndices()!.getCount() / 3, 0)]))
}

test.each([['planet', 20], ['country', 800]])('%s.glb has one mesh for every group of goods', async (file, limit) => {
  const found = await meshes(`models/${file}.glb`)
  expect([...found.keys()].sort()).toEqual([...ids].sort())
  for (const [id, triangles] of found) expect(triangles, id).toBeLessThanOrEqual(limit)
})

test('every group has a close-up of its own', async () => {
  expect(ids.filter((id) => !existsSync(path(`models/${id}.glb`)))).toEqual([])
  for (const id of ids) {
    const [triangles] = (await meshes(`models/${id}.glb`)).values()
    expect(triangles, id).toBeGreaterThan(800)
    expect(triangles, id).toBeLessThanOrEqual(15000)
  }
})
