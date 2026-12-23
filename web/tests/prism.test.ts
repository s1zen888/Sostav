import { Vector3 } from 'three'
import { expect, test } from 'vitest'
import { prism } from '../src/world/prism'
import { begun } from '../src/world/globe'

test.each([[true, 36, 20], [false, 30, 16]])('prism with bottom=%s has %i corners and %i triangles', (bottom, corners, triangles) => {
  const g = prism(-1, 0.5, '#808080', 0, 0.5, 1, bottom)
  expect(g.getAttribute('position').count).toBe(corners)
  expect(g.index!.count).toBe(triangles * 3)
})

test('every face looks outwards and is lit as a flat one', () => {
  const g = prism(0, 1, '#808080', 0, 0.5)
  const [p, n, i] = [g.getAttribute('position'), g.getAttribute('normal'), g.index!]
  const at = (k: number) => new Vector3().fromBufferAttribute(p, i.getX(k))
  for (let k = 0; k < i.count; k += 3) {
    const [a, b, c] = [at(k), at(k + 1), at(k + 2)]
    const face = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    const middle = a.clone().add(b).add(c).divideScalar(3).sub(new Vector3(0, 0.5, 0))
    expect(face.dot(middle)).toBeGreaterThan(0)
    for (let j = 0; j < 3; j++) expect(new Vector3().fromBufferAttribute(n, i.getX(k + j)).dot(face)).toBeCloseTo(1, 5)
  }
})

test('a corner points along +x, as the data expects', () => {
  const p = prism(0, 1, '#808080', 0, 0.5).getAttribute('position')
  expect(Math.max(...Array.from({ length: p.count }, (_, k) => p.getX(k)))).toBeCloseTo(1, 5)
})

test('only cells the wave has reached are drawn', () => {
  const far = [0, 0.1, 0.2, 0.5, 1]
  expect(begun(far, 0, 0.13)).toBe(0)
  expect(begun(far, 0.13, 0.13)).toBe(2)
  expect(begun(far, 1, 0.13)).toBe(5)
})
