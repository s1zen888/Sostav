import { BufferAttribute, BufferGeometry, Color } from 'three'

const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255)

/** The upper face of a prism alone: the sides of tiles that stand shoulder to shoulder are never seen. */
export function lid(tile: BufferGeometry): BufferGeometry {
  const g = new BufferGeometry()
  for (const [name, list] of Object.entries(tile.attributes)) g.setAttribute(name, list)
  g.setIndex(new BufferAttribute((tile.getIndex()!.array as Uint16Array).slice(36, 48), 1)) // after the six sides
  return g
}

/** Hexagonal prism with a corner on +x, from y = low to y = high, with the four buffers every item has. */
export function prism(low: number, high: number, colour: string, metal: number, rough: number, radius = 1, bottom = true): BufferGeometry {
  const [pos, nor, index, light]: number[][] = [[], [], [], []] as never
  const at = (k: number) => [radius * Math.cos((k * Math.PI) / 3), -radius * Math.sin((k * Math.PI) / 3)] as const
  const put = (x: number, y: number, z: number, n: readonly [number, number, number], l: number) => {
    pos!.push(x, y, z)
    nor!.push(...n)
    light!.push(l)
    return pos!.length / 3 - 1
  }
  for (let k = 0; k < 6; k++) {
    const [[ax, az], [bx, bz]] = [at(k), at(k + 1)]
    const half = ((k + 0.5) * Math.PI) / 3
    const n = [Math.cos(half), 0, -Math.sin(half)] as const
    const [a, b, c, d] = [put(ax, low, az, n, 0.47), put(bx, low, bz, n, 0.47), put(bx, high, bz, n, 1), put(ax, high, az, n, 1)]
    index!.push(a, b, c, a, c, d)
  }
  for (const [y, up] of bottom ? ([[high, 1], [low, -1]] as const) : ([[high, 1]] as const)) {
    const first = pos!.length / 3
    for (let k = 0; k < 6; k++) put(at(k * up)[0], y, at(k * up)[1], [0, up, 0], up > 0 ? 1 : 0.47)
    for (let k = 1; k < 5; k++) index!.push(first, first + k, first + k + 1)
  }
  const c = new Color(colour)
  const count = light!.length
  const paint = new Uint8Array(count * 4)
  const surface = new Uint8Array(count * 4)
  for (let k = 0; k < count; k++) {
    paint.set([byte(Math.sqrt(c.r)), byte(Math.sqrt(c.g)), byte(Math.sqrt(c.b)), 0], k * 4)
    surface.set([byte(metal), byte(rough), 0, byte(light![k]!)], k * 4)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos!), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor!), 3))
  g.setAttribute('paint', new BufferAttribute(paint, 4, true))
  g.setAttribute('surface', new BufferAttribute(surface, 4, true))
  g.setIndex(new BufferAttribute(new Uint16Array(index!), 1))
  return g
}
