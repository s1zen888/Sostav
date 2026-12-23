import type { Vector3 } from 'three'

/** For every hexagon: how many hexagons the piece of land it belongs to has. */
export function landSizes(centres: readonly Vector3[], radius: readonly number[]): Uint32Array {
  // Neighbours stand √3 radii apart, the next ring starts at 3 radii.
  const near = 1.35 * Math.sqrt(3)
  const step = near * radius.reduce((a, b) => Math.max(a, b), 0)
  const key = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512)
  const at = (p: Vector3) => [Math.floor(p.x / step), Math.floor(p.y / step), Math.floor(p.z / step)] as const
  const boxes = new Map<number, number[]>()
  centres.forEach((p, n) => {
    const k = key(...at(p))
    const box = boxes.get(k)
    if (box) box.push(n)
    else boxes.set(k, [n])
  })
  const root = Uint32Array.from(centres, (_, n) => n)
  const find = (n: number) => {
    while (root[n] !== n) n = root[n] = root[root[n]!]!
    return n
  }
  centres.forEach((p, n) => {
    const [x, y, z] = at(p)
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++)
          for (const m of boxes.get(key(x + a, y + b, z + c)) ?? [])
            if (m > n && p.distanceTo(centres[m]!) < near * Math.max(radius[n]!, radius[m]!)) root[find(m)] = find(n)
  })
  const size = new Uint32Array(centres.length)
  centres.forEach((_, n) => size[find(n)]!++)
  return size.map((_, n) => size[find(n)]!)
}

/** Index of the marked point that is furthest from unmarked ones and from the edge of the field. */
export function deepest(points: readonly Vector3[], marked: readonly boolean[]): number {
  const mine = points.map((p, n) => ({ p, n })).filter(({ n }) => marked[n])
  // Away from every border the most neighbours fit into a circle; grow it until one point stands out.
  let best = mine.map(({ n }) => n)
  const width = Math.max(...points.map((p) => p.length()))
  for (let reach = width / 12; reach < width && best.length > 1; reach *= 1.15) {
    const count = best.map((n) => mine.reduce((a, o) => a + (o.p.distanceTo(points[n]!) < reach ? 1 : 0), 0))
    const most = Math.max(...count)
    best = best.filter((_, k) => count[k]! >= most * 0.97)
  }
  return best[0]!
}
