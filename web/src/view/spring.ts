/** ωt at which a critically damped spring released from rest has covered 99% of its way: (1 + x)·e^−x = 0.01. */
const NEARLY = 6.638352067993813

/**
 * Pulls a value to its target without overshooting. The exact solution is used instead of small steps, so
 * the way does not depend on the frame rate, and a new target may be given at any moment without a jump.
 */
export class Spring {
  velocity = 0
  target: number
  private rate = NEARLY

  constructor(public value: number) {
    this.target = value
  }

  /** `seconds` is the time in which 99% of the way is covered from rest. */
  to(target: number, seconds: number): void {
    this.target = target
    this.rate = NEARLY / seconds
  }

  /** Puts the value somewhere at once. */
  set(value: number): void {
    this.value = this.target = value
    this.velocity = 0
  }

  /** Lets a moving value roll on and slow down; it stops where its speed carries it. */
  coast(seconds: number): void {
    this.rate = NEARLY / seconds
    this.target = this.value + this.velocity / this.rate
  }

  step(dt: number): void {
    if (this.resting) return
    const w = this.rate
    const a = this.value - this.target
    const b = this.velocity + w * a
    const fade = Math.exp(-w * dt)
    this.value = this.target + (a + b * dt) * fade
    this.velocity = (b - w * (a + b * dt)) * fade
    if (Math.abs(this.value - this.target) < 1e-5 && Math.abs(this.velocity) < 1e-4) this.set(this.target)
  }

  get resting(): boolean {
    return this.value === this.target && this.velocity === 0
  }
}
