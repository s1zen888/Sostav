import { InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { Crop } from '../src/world/crop'
import { R } from '../src/world/globe'

const COUNT = 20_000
const places = new Float32Array(COUNT * 3)
for (let n = 0; n < COUNT; n++) {
  const z = 1 - (2 * (n + 0.5)) / COUNT
  const a = n * 2.399963
  places.set([Math.sqrt(1 - z * z) * Math.cos(a), Math.sqrt(1 - z * z) * Math.sin(a), z], n * 3)
}
const make = () => {
  const shape = new InstancedBufferGeometry()
  shape.setAttribute('id', new InstancedBufferAttribute(Float32Array.from({ length: COUNT }, (_, n) => n), 1))
  const crop = new Crop(shape, places, ['id'])
  const listed = () => new Set((shape.getAttribute('id').array as Float32Array).slice(0, shape.instanceCount))
  return { shape, crop, listed }
}
const from = (eye: Vector3, target = new Vector3()) => {
  const camera = new PerspectiveCamera(30, 16 / 9, 1, 900)
  camera.up.set(0, 0, 1)
  camera.position.copy(eye)
  camera.lookAt(target)
  camera.setViewOffset(1600, 900, -300, 0, 1600, 900)
  camera.updateMatrixWorld()
  return new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
}
const seen = (eye: Vector3, lens: Matrix4) => {
  const out: number[] = []
  for (let n = 0; n < COUNT; n++) {
    const d = new Vector3().fromArray(places, n * 3)
    if (d.dot(eye) < R) continue
    const p = d.multiplyScalar(R).applyMatrix4(lens)
    if (Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1) out.push(n)
  }
  return out
}

test('nothing that is seen is left out, also between two makings of the list', () => {
  const { crop, listed, shape } = make()
  for (const far of [480, 230, 163])
    for (let k = 0; k < 60; k++) {
      const a = k * 0.021
      const eye = new Vector3(Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0.6).multiplyScalar(far)
      const lens = from(eye)
      crop.look(eye, lens)
      const has = listed()
      expect(seen(eye, lens).filter((n) => !has.has(n))).toEqual([])
      expect(shape.instanceCount).toBeLessThan(COUNT * (far === 480 ? 0.66 : far === 230 ? 0.5 : 0.35))
    }
})

test('standing still makes no work', () => {
  const { crop, shape } = make()
  const eye = new Vector3(300, 0, 100)
  crop.look(eye, from(eye))
  const { version } = shape.getAttribute('id') as InstancedBufferAttribute
  crop.look(eye.clone().add(new Vector3(0, 0.5, 0)), from(eye))
  expect((shape.getAttribute('id') as InstancedBufferAttribute).version).toBe(version)
})
