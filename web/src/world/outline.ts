import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, ShapeUtils, Vector2, Vector3 } from 'three/webgpu'
import { BORDER, CELL_SIDE, COAST, DISPUTED_BORDER, type Land } from '../data/load'
import { KM, R } from './globe'

/** The cut hexagons in the form the graphics card wants: `x` and `z` of a corner are its way east and north from the centre of its cell. */
export interface Outline {
  /** tops of the cut hexagons */
  caps: BufferGeometry
  /** edges with a line: coasts and borders, each once */
  lines: InstancedBufferGeometry
  /** edges between two cells of one country; they are only seen where a cell is missing */
  sides: InstancedBufferGeometry
}

const hasLine = (kind: number) => kind === COAST || kind === BORDER || kind === DISPUTED_BORDER

/** For every cell, 0…1: 1 = a plain coast or border crosses it, less = so many lines wind through it that from afar they would merge. */
export function roomFor({ cell, first, x, y, kind }: Land, radii: Float32Array): Float32Array {
  const length = new Float32Array(radii.length)
  for (let r = 0; r < cell.length; r++)
    for (let k = first[r]!; k < first[r + 1]!; k++) {
      if (!hasLine(kind[k]!)) continue
      const next = k + 1 < first[r + 1]! ? k + 1 : first[r]!
      length[cell[r]!]! += Math.hypot(x[next]! - x[k]!, y[next]! - y[k]!) * KM
    }
  // A line that crosses a hexagon from side to side is about two radii long.
  return length.map((l, n) => Math.min(1, (3 * radii[n]!) / Math.max(l, 1e-6)))
}

/** A quad for every edge: `aEnds` holds both corners, `aEdge` the cell, the cell behind (or -1), the kind and how much of a line there is room for. */
function quads(count: number, ends: Float32Array, edge: Float32Array): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('aEnds', new InstancedBufferAttribute(ends, 4))
  g.setAttribute('aEdge', new InstancedBufferAttribute(edge, 4))
  g.instanceCount = count
  return g
}

/** `radii` are the sizes of the hexagons in scene units. */
export function outline(land: Land, radii: Float32Array): Outline {
  const { cell, first, x, y, kind, other } = land
  const total = x.length
  const at = new Float32Array(total * 3)
  const cells = new Float32Array(total)
  const index: number[] = []
  const room = roomFor(land, radii)
  const [lines, sides] = [{ ends: [] as number[], edge: [] as number[] }, { ends: [] as number[], edge: [] as number[] }]
  for (let r = 0; r < cell.length; r++) {
    const [from, to] = [first[r]!, first[r + 1]!]
    const ring: Vector2[] = []
    for (let k = from; k < to; k++) {
      at[k * 3] = x[k]! * KM
      at[k * 3 + 2] = y[k]! * KM
      cells[k] = cell[r]!
      ring.push(new Vector2(x[k]!, y[k]!))
      const next = k + 1 < to ? k + 1 : from
      const list = hasLine(kind[k]!) ? lines : kind[k] === CELL_SIDE ? sides : null
      list?.ends.push(x[k]! * KM, y[k]! * KM, x[next]! * KM, y[next]! * KM)
      list?.edge.push(cell[r]!, other[k]!, kind[k]!, room[cell[r]!]!)
    }
    for (const [a, b, c] of ShapeUtils.triangulateShape(ring, []) as [number, number, number][]) index.push(from + a, from + b, from + c)
  }
  const caps = new BufferGeometry()
  caps.setAttribute('position', new BufferAttribute(at, 3))
  caps.setAttribute('aCell', new BufferAttribute(cells, 1))
  caps.setIndex(new BufferAttribute(new Uint32Array(index), 1))
  const pack = (l: typeof lines) => quads(l.edge.length / 4, new Float32Array(l.ends), new Float32Array(l.edge))
  return { caps, lines: pack(lines), sides: pack(sides) }
}

/** Where every edge is on the planet: unit vectors, three numbers each. `dirs` are the centres of the cells. */
export function middles(shape: InstancedBufferGeometry, dirs: readonly Vector3[]): Float32Array {
  const [ends, edge] = ['aEnds', 'aEdge'].map((n) => shape.getAttribute(n).array)
  const out = new Float32Array((edge!.length / 4) * 3)
  const [pole, east, north, at] = [new Vector3(0, 0, 1), new Vector3(), new Vector3(), new Vector3()]
  for (let e = 0; e < edge!.length / 4; e++) {
    const dir = dirs[edge![e * 4]!]!
    east.crossVectors(pole, dir).normalize()
    north.crossVectors(dir, east)
    const [x, y] = [ends![e * 4]! + ends![e * 4 + 2]!, ends![e * 4 + 1]! + ends![e * 4 + 3]!]
    at.copy(dir).addScaledVector(east, x / 2 / R).addScaledVector(north, y / 2 / R).normalize().toArray(out, e * 3)
  }
  return out
}
