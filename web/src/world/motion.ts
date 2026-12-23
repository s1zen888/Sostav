/** Exponents of the item easing; goods.ts repeats the same formula on the graphics card. */
export const EASE_IN = 1.5
export const EASE_OUT = 2.5

/** 0 … 1 with a short start and a long, soft stop. */
export const ease = (p: number): number => 1 - (1 - p ** EASE_IN) ** EASE_OUT

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))

export const itemProgress = (t: number, delay: number, duration: number): number => ease(clamp01((t - delay) / duration))

/** Items further from the point of action leave later, at most `spread` later. */
export const waveDelay = (distance: number, maxDistance: number, spread: number): number =>
  maxDistance > 0 ? (spread * distance) / maxDistance : 0

/** Moves towards a target at a pace that does not depend on the frame rate. */
export const damp = (from: number, to: number, rate: number, dt: number): number => to + (from - to) * Math.exp(-rate * dt)
