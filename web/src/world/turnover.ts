import { HOLE } from './allocate'

/** Seconds in which one item leaves and the next one comes; with the longest delay a change takes twice as long. */
export const CHANGE = 0.9
export const LONGEST_DELAY = 0.9

const RESTING = -1e6

/** How much of an item is left at a moment of its change, 0…1: it goes until the middle, then the next one comes. */
export function sizeAt(phase: number): number {
  const x = Math.abs(1 - 2 * Math.min(1, Math.max(0, phase)))
  return x * x * (3 - 2 * x)
}

/**
 * Which item every cell shows while the goods are being replaced. A change can be interrupted at any moment:
 * the item in sight stays the same and keeps its size. The planet repeats the formula on the graphics card.
 */
export class Turnover {
  /** the item that leaves, the one that comes, and the second in which the change starts */
  readonly from: Uint8Array
  readonly to: Uint8Array
  readonly start: Float64Array
  /** when the last cell comes to rest */
  end = RESTING

  constructor(groups: Uint8Array) {
    this.from = groups.slice()
    this.to = groups.slice()
    this.start = new Float64Array(groups.length).fill(RESTING)
  }

  phase(cell: number, now: number): number {
    return (now - this.start[cell]!) / CHANGE
  }

  /** A place at rest marked in `renewed` changes its item although the next one is the same. */
  retarget(next: Uint8Array, delay: Float32Array, now: number, renewed?: Uint8Array): void {
    const { from, to, start } = this
    for (let n = 0; n < next.length; n++) {
      const goal = next[n]!
      const phase = (now - start[n]!) / CHANGE
      if (phase >= 1) {
        from[n] = to[n]!
        if (goal === to[n] && !(renewed?.[n] && goal !== HOLE)) {
          start[n] = RESTING
          continue
        }
        to[n] = goal
        start[n] = now + delay[n]!
      } else if (phase >= 0.5) {
        if (goal === to[n]) continue
        // The new item is already in sight: it goes back the way it came, and the next one follows.
        from[n] = to[n]!
        to[n] = goal
        start[n] = now - (1 - phase) * CHANGE
      } else if (goal === from[n]) {
        to[n] = goal
        start[n] = phase <= 0 ? RESTING : now - (1 - phase) * CHANGE
      } else {
        to[n] = goal
        if (phase < 0) start[n] = Math.min(start[n]!, now + delay[n]!)
      }
      this.end = Math.max(this.end, start[n]! + CHANGE)
    }
  }

  groupAt(cell: number, now: number): number {
    return this.phase(cell, now) < 0.5 ? this.from[cell]! : this.to[cell]!
  }

  sizeAt(cell: number, now: number): number {
    return this.from[cell] === this.to[cell] && this.start[cell] === RESTING ? 1 : sizeAt(this.phase(cell, now))
  }

  /** How much of the ground of a cell is there, 0…1: a hole opens once the last item has gone. */
  groundAt(cell: number, now: number): number {
    return this.groupAt(cell, now) === HOLE ? 1 - this.sizeAt(cell, now) : 1
  }

  at(cell: number, now: number): { group: number; size: number } {
    return { group: this.groupAt(cell, now), size: this.sizeAt(cell, now) }
  }

  /** Shows the target at once. */
  settle(groups: Uint8Array): void {
    this.from.set(groups)
    this.to.set(groups)
    this.start.fill(RESTING)
    this.end = RESTING
  }
}
