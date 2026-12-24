/** Smooth curve through key points that never overshoots them (monotone cubic, Fritsch–Carlson). */
export function track(keys: readonly (readonly [number, number])[]): (x: number) => number {
  const n = keys.length
  const xs = keys.map((k) => k[0])
  const ys = keys.map((k) => k[1])
  const d = Array.from({ length: n - 1 }, (_, k) => (ys[k + 1]! - ys[k]!) / (xs[k + 1]! - xs[k]!))
  const m = ys.map((_, k) => {
    if (k === 0 || k === n - 1) return 0 // the shot starts and ends at rest
    const [a, b] = [d[k - 1]!, d[k]!]
    if (a * b <= 0) return 0
    const [h0, h1] = [xs[k]! - xs[k - 1]!, xs[k + 1]! - xs[k]!]
    const [w0, w1] = [2 * h1 + h0, h1 + 2 * h0]
    return (w0 + w1) / (w0 / a + w1 / b)
  })
  return (x) => {
    if (x <= xs[0]!) return ys[0]!
    if (x >= xs[n - 1]!) return ys[n - 1]!
    let k = 0
    while (x > xs[k + 1]!) k++
    if (ys[k] === ys[k + 1]) return ys[k]! // exactly, so that rest is rest
    const h = xs[k + 1]! - xs[k]!
    const t = (x - xs[k]!) / h
    const s = 1 - t
    return ys[k]! * s * s * (1 + 2 * t) + m[k]! * h * t * s * s + ys[k + 1]! * t * t * (3 - 2 * t) - m[k + 1]! * h * t * t * s
  }
}
