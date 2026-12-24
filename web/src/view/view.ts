import { Spring } from './spring'

export interface View {
  /** the place that faces the viewer, degrees */
  lon: number
  lat: number
  /** moment of the flight: 1 = the whole planet, 0.5 = a raised country */
  u: number
  /** 1 = as in the flight */
  zoom: number
}

export const NEAREST = 6
const STEEPEST = 80
const rad = Math.PI / 180
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

/** Degrees between two places. */
export function apart(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const dot = Math.sin(a.lat * rad) * Math.sin(b.lat * rad) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((a.lon - b.lon) * rad)
  return Math.acos(clamp(dot, -1, 1)) / rad
}

/** 0.9 … 1.6 s; coming down from the planet to a country counts as a part of the way. */
export function flightSeconds(from: View, to: View): number {
  return 0.9 + 0.7 * Math.min(1, (apart(from, to) + Math.abs(from.u - to.u) * 60) / 130)
}

/** Moves the view. Every part of it is a spring, so any flight can be cut short by another one or by a hand. */
export class Pilot {
  /** true from the start of a flight until it arrives or a hand takes over */
  flying = false
  private readonly lon: Spring
  private readonly lat: Spring
  private readonly u: Spring
  private readonly zoom: Spring // logarithm
  private held: { dx: number; dy: number } | null = null
  /** second half of a long jump: when the camera starts to come down again, and where to */
  private descent: { after: number; u: number; seconds: number } | null = null
  /** the furthest the camera may back away; a tall country is looked at from further than the flight does */
  private furthest = 1
  private leash: { lon: number; lat: number; reach: number } | null = null

  constructor(view: View) {
    this.lon = new Spring(view.lon)
    this.lat = new Spring(view.lat)
    this.u = new Spring(view.u)
    this.zoom = new Spring(Math.log(view.zoom))
  }

  get view(): View {
    return { lon: this.lon.value, lat: this.lat.value, u: this.u.value, zoom: Math.exp(this.zoom.value) }
  }

  get resting(): boolean {
    return !this.held && !this.descent && [this.lon, this.lat, this.u, this.zoom].every((s) => s.resting)
  }

  /** True as soon as what is left of the movement cannot be seen: the very end of a spring takes a second more. */
  get arrived(): boolean {
    const left: [Spring, number][] = [[this.lon, 0.015], [this.lat, 0.015], [this.u, 3e-4], [this.zoom, 1e-3]]
    return !this.held && !this.descent && left.every(([s, least]) => Math.abs(s.value - s.target) < least && Math.abs(s.velocity) < least * 8)
  }

  /** Places the view at once, for the story and for links. */
  set(to: Partial<View>): void {
    this.held = this.descent = null
    this.flying = false
    if (to.lon !== undefined) this.lon.set(to.lon)
    if (to.lat !== undefined) this.lat.set(to.lat)
    if (to.u !== undefined) this.u.set(to.u)
    if (to.zoom !== undefined) {
      this.furthest = Math.min(1, to.zoom)
      this.zoom.set(Math.log(to.zoom))
    }
  }

  /** Returns the seconds the flight will take. */
  fly(to: Partial<View>): number {
    const from = this.view
    const goal: View = { lon: this.lon.target, lat: this.lat.target, u: this.descent?.u ?? this.u.target, zoom: 1, ...to }
    goal.lon = from.lon + ((((goal.lon - from.lon + 180) % 360) + 360) % 360) - 180
    goal.lat = clamp(goal.lat, -STEEPEST, STEEPEST)
    const seconds = flightSeconds(from, goal)
    this.held = this.descent = this.leash = null
    this.flying = true
    this.lon.to(goal.lon, seconds)
    this.lat.to(goal.lat, seconds)
    this.furthest = Math.min(1, goal.zoom)
    this.zoom.to(Math.log(goal.zoom), seconds)
    // Close to the ground nothing between two far countries would be seen, so the camera backs away first.
    const top = Math.max(from.u, goal.u) + 0.36 * clamp((apart(from, goal) - 12) / 50, 0, 1)
    if (goal.u < 0.75 && from.u < 0.75 && top > Math.max(from.u, goal.u)) {
      this.u.to(Math.min(1, top), seconds * 0.8)
      this.descent = { after: seconds * 0.4, u: goal.u, seconds: seconds * 0.6 }
    } else this.u.to(goal.u, seconds)
    return seconds
  }

  /** The window has another shape: the camera stays on its way, but ends as close as that needs. */
  refit(zoom: number): void {
    this.furthest = Math.min(1, zoom)
    this.zoom.to(Math.log(zoom), 0.5)
  }

  /** Closeness the camera is on its way to. */
  get goal(): number {
    return Math.exp(this.zoom.target)
  }

  /** Keeps the view within `reach` degrees of a place; null lets it go. */
  hold(leash: { lon: number; lat: number; reach: number } | null): void {
    this.leash = leash
  }

  /** Degrees to the east and to the north. */
  drag(dx: number, dy: number): void {
    this.flying = false
    this.held ??= { dx: 0, dy: 0 }
    const [lon, lat] = this.bound(this.lon.value + dx, this.lat.value + dy, true)
    this.held.dx += lon - this.lon.value
    this.held.dy += lat - this.lat.value
    this.lon.value = this.lon.target = lon
    this.lat.value = this.lat.target = lat
  }

  /** the reader has asked for less motion: the planet does not roll on */
  calm = false

  release(): void {
    if (!this.held) return
    this.held = null
    if (this.calm) return [this.lon, this.lat].forEach((s) => s.set(s.value))
    this.lon.coast(1.6)
    this.lat.coast(1.6)
    const [lon, lat] = this.bound(this.lon.target, this.lat.target)
    this.lon.target = lon
    this.lat.target = lat
  }

  /**
   * Multiplies the closeness of the camera. `aim` is how far from the middle of the view the reader points, degrees
   * to the east and to the north at the present closeness: that place stays under the pointer.
   */
  closer(factor: number, aim: [number, number] = [0, 0]): void {
    this.zoom.to(clamp(this.zoom.target + Math.log(factor), Math.log(this.furthest), Math.log(NEAREST)), 0.5)
    // Measured from where the camera is now, so turns of the wheel in a row do not add up.
    const part = 1 - Math.exp(this.zoom.value - this.zoom.target)
    // A flight goes on to where it was sent, the wheel only brings it closer.
    if (Math.abs(part) < 1e-4 || this.held || this.flying || (!aim[0] && !aim[1])) return
    const [lon, lat] = this.bound(this.lon.value + aim[0] * part, this.lat.value + aim[1] * part)
    this.lon.to(lon, 0.5)
    this.lat.to(lat, 0.5)
  }

  step(dt: number): void {
    if (!(dt > 0)) return
    if (this.arrived) this.flying = false
    if (this.held) {
      // The speed of the hand, smoothed over a few frames, is what the planet keeps after the release.
      const mix = 1 - Math.exp(-dt / 0.04)
      this.lon.velocity += (this.held.dx / dt - this.lon.velocity) * mix
      this.lat.velocity += (this.held.dy / dt - this.lat.velocity) * mix
      this.held = { dx: 0, dy: 0 }
    } else {
      this.lon.step(dt)
      this.lat.step(dt)
    }
    this.zoom.step(dt)
    const d = this.descent
    if (d && d.after <= dt) {
      this.u.step(d.after)
      this.u.to(d.u, d.seconds)
      this.u.step(dt - d.after)
      this.descent = null
    } else {
      if (d) d.after -= dt
      this.u.step(dt)
    }
  }

  /** `caught`: a hand may have caught the camera far outside, on its way; then it may not go further out, but is not pulled in. */
  private bound(lon: number, lat: number, caught = false): [number, number] {
    const l = this.leash
    if (!l) return [lon, clamp(lat, -STEEPEST, STEEPEST)]
    const tall = Math.max(l.reach, caught ? Math.abs(this.lat.value - l.lat) : 0)
    const y = clamp(lat, Math.max(-STEEPEST, l.lat - tall), Math.min(STEEPEST, l.lat + tall))
    const away = Math.abs(((((l.lon - this.lon.value + 180) % 360) + 360) % 360) - 180)
    const wide = Math.max(l.reach / Math.cos(y * rad), caught ? away : 0)
    const centre = lon + ((((l.lon - lon + 180) % 360) + 360) % 360) - 180
    return [clamp(lon, centre - wide, centre + wide), y]
  }
}
