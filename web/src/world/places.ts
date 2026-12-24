import type { Vector3 } from 'three'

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
