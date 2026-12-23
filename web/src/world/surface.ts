import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, RepeatWrapping, RGBAFormat, UnsignedByteType, type Node } from 'three/webgpu'
import { abs, attribute, cameraViewMatrix, float, fract, mix, normalGeometry, normalView, positionGeometry, select, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl'

const SIZE = 256

function random(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One small repeating picture made on the spot: blotches, grain, scratches, speckle. */
function marks(): DataTexture {
  const rnd = random(20261223)
  const layer = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, rnd)
    return (x: number, y: number) => {
      const [fx, fy] = [(x / SIZE) * cells, (y / SIZE) * cells]
      const [ix, iy] = [Math.floor(fx), Math.floor(fy)]
      const s = (t: number) => t * t * (3 - 2 * t)
      const [tx, ty] = [s(fx - ix), s(fy - iy)]
      const at = (a: number, b: number) => g[((b % cells) * cells + (a % cells)) | 0]!
      return (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty
    }
  }
  const [a, b, c, d, e] = [layer(5), layer(11), layer(23), layer(64), layer(128)]
  const data = new Uint8Array(SIZE * SIZE * 4)
  const scratch = new Float32Array(SIZE * SIZE)
  for (let n = 0; n < 150; n++) {
    let [x, y] = [rnd() * SIZE, rnd() * SIZE]
    const turn = rnd() * Math.PI * 2
    const [length, power] = [20 + rnd() * 120, 0.25 + rnd() * 0.75]
    for (let k = 0; k < length; k++) {
      const i = (((y | 0) + SIZE) % SIZE) * SIZE + (((x | 0) + SIZE) % SIZE)
      scratch[i] = Math.max(scratch[i]!, power * Math.sin((Math.PI * k) / length))
      x += Math.cos(turn + k * 0.004)
      y += Math.sin(turn + k * 0.004)
    }
  }
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x
      data[i * 4] = 255 * (a(x, y) * 0.5 + b(x, y) * 0.3 + c(x, y) * 0.2)
      data[i * 4 + 1] = 255 * (d(x, y) * 0.45 + e(x, y) * 0.55)
      data[i * 4 + 2] = 255 * scratch[i]!
      data[i * 4 + 3] = 255 * (c(x, y) * 0.4 + d(x, y) * 0.35 + e(x, y) * 0.25)
    }
  const t = new DataTexture(data, SIZE, SIZE, RGBAFormat, UnsignedByteType)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

let shared: DataTexture | undefined

/** Container paints, picked per item. */
const PAINTS = ['#8a3b2c', '#c8c9c2', '#2f5668', '#b98a35'] as const

/**
 * Material of every item. `seed` (0…1) makes each copy a little different; `fine` adds grain,
 * scratches and chipped edges, which are invisible from afar and are left out there.
 */
export function goodsMaterial(seed: Node<'float'>, fine: boolean): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial()
  const paint = attribute<'vec4'>('paint', 'vec4')
  const surf = attribute<'vec4'>('surface', 'vec4')
  const s = seed.toVarying()

  const hex = (h: string) => {
    const v = [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return vec3(v[0]!, v[1]!, v[2]!)
  }
  const pick = fract(s.mul(7.31))
  const coat = select(pick.lessThan(0.3), hex(PAINTS[0]), select(pick.lessThan(0.55), hex(PAINTS[1]), select(pick.lessThan(0.82), hex(PAINTS[2]), hex(PAINTS[3]))))
  const own = paint.rgb.mul(paint.rgb)
  const tone = mix(float(0.86), float(1.12), fract(s.mul(3.17)))
  const base = mix(own, coat, paint.a).mul(tone)
  const light = surf.w

  if (!fine) {
    m.colorNode = vec4(base.mul(mix(float(0.55), float(1), light)), 1)
    m.metalnessNode = surf.x
    m.roughnessNode = surf.y.max(0.05)
    return m
  }

  shared ??= marks()
  const p = positionGeometry
  const n = abs(normalGeometry)
  // Two projections cross-faded around the corner, so round things show no seam.
  const offset = vec2(s.mul(13.7), s.mul(5.3))
  const flat = n.y.greaterThan(0.7)
  const first = select(flat, p.xz, p.xy).add(offset)
  const second = select(flat, p.xz, p.zy).add(offset)
  const turn = smoothstep(-0.25, 0.25, n.x.sub(n.z))
  const sample = (scale: number) => mix(texture(shared!, first.mul(scale)), texture(shared!, second.mul(scale)), turn)
  const broad = sample(0.42)
  const close = sample(1.9)

  const wet = surf.y.lessThan(0.08).select(float(1), float(0))
  const dry = wet.oneMinus()
  const painted = surf.x.oneMinus().mul(dry)
  const chipped = smoothstep(0.7, 0.8, surf.z.mul(0.6).add(close.a.mul(0.45))).mul(painted)
  const scuffed = close.b.mul(0.55).mul(dry)
  const dust = smoothstep(0.45, 0.8, broad.r).mul(dry)

  const steel = vec3(0.36, 0.355, 0.34)
  const dusty = mix(base, vec3(0.3, 0.26, 0.2), dust.mul(painted).mul(0.13))
  m.colorNode = vec4(mix(dusty, steel, chipped).mul(mix(float(0.62), float(1), light)), 1)
  m.metalnessNode = mix(surf.x, float(1), chipped)
  m.roughnessNode = surf.y
    .add(close.g.sub(0.5).mul(0.16).mul(dry))
    .add(dust.mul(0.16))
    .add(scuffed.mul(0.2))
    .add(chipped.mul(0.12))
    .clamp(0.03, 1)
  m.aoNode = light
  // Oil is never quite still: the surface leans a degree or so, and the lamps bend in it.
  const lean = vec2(sample(0.16).r, sample(0.21).r).sub(0.5).mul(wet).mul(0.07)
  m.normalNode = normalView.add(cameraViewMatrix.mul(vec4(lean.x, 0, lean.y, 0)).xyz).normalize()
  return m
}
