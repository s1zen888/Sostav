export type Level = 0 | 1 | 2 | 3
export const TOP: Level = 3

export interface Look {
  /** shallow focus of a macro lens */
  lens: boolean
  /** side of the shadow map, 0 = no shadows */
  shadow: number
  /** shadows on the planet, the most expensive ones */
  planetShadow: boolean
  /** how near an item must be, in its own radii, to get the detailed model */
  near: number
  /** most pixels per CSS pixel */
  pixels: number
  /** H3 resolution of the planet; chosen once, while the page loads */
  grid: 3 | 4
}

export const LOOKS: readonly Look[] = [
  { lens: false, shadow: 0, planetShadow: false, near: 6, pixels: 0.65, grid: 3 },
  { lens: false, shadow: 1024, planetShadow: false, near: 8, pixels: 0.75, grid: 3 },
  { lens: false, shadow: 2048, planetShadow: true, near: 12, pixels: 1.25, grid: 4 },
  { lens: true, shadow: 4096, planetShadow: true, near: 42, pixels: 2, grid: 4 },
]

/** Longest work on one frame that still feels smooth, ms: 45 frames per second, 30 on a phone. */
export const DESK = 22
export const PHONE = 33
const WINDOW = 8

/**
 * Lowers the quality when the graphics card cannot keep up. It is fed the time the work on a frame took,
 * not the gap between frames: a browser saving battery shows 30 frames a second on any card.
 */
export class Governor {
  onChange?: (level: Level) => void
  private times: number[] = []

  constructor(
    public level: Level,
    private readonly limit = DESK,
  ) {}

  frame(ms: number): void {
    this.times.push(ms)
    if (this.times.length < WINDOW) return
    const middle = this.times.sort((a, b) => a - b)[WINDOW >> 1]!
    this.times = []
    if (middle <= this.limit || this.level === 0) return
    this.level = (this.level - 1) as Level
    this.onChange?.(this.level)
  }
}

/** Level to start with, from the time one frame took at the best quality; the picture stood still then, and in motion it costs more. */
export const firstLevel = (ms: number): Level => (ms < 14 ? 3 : ms < 21 ? 2 : ms < 50 ? 1 : 0)
