/** A press that moves less than this many pixels chooses, a longer one turns the planet. */
const SLOP = 6

export interface Hands {
  /** false = not now: the page keeps the wheel and the finger for itself */
  ready?(kind: 'wheel' | 'press'): boolean
  /** pixels since the last call */
  drag(dx: number, dy: number): void
  release(): void
  /** how many times closer, and to which point of the window */
  zoom(factor: number, x: number, y: number): void
  tap(x: number, y: number): void
  hover(at: null): void
  hover(x: number, y: number): void
}

/** Turns what a mouse, a finger or two do on an element into the few things the map understands. */
export function gestures(place: HTMLElement, on: Hands, signal: AbortSignal): void {
  const down = new Map<number, { x: number; y: number }>()
  let start = { x: 0, y: 0 }
  let kind: 'none' | 'press' | 'drag' | 'pinch' = 'none'
  const span = () => {
    const [a, b] = [...down.values()] as [{ x: number; y: number }, { x: number; y: number }]
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  }
  const letGo = () => {
    if (kind === 'drag') on.release()
  }

  place.addEventListener('pointerdown', (e) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || on.ready?.('press') === false) return
    down.set(e.pointerId, { x: e.clientX, y: e.clientY })
    place.setPointerCapture?.(e.pointerId)
    if (down.size === 1) {
      start = { x: e.clientX, y: e.clientY }
      kind = 'press'
    } else {
      letGo()
      kind = 'pinch'
    }
  }, { signal })

  place.addEventListener('pointermove', (e) => {
    const was = down.get(e.pointerId)
    if (!was) {
      if (e.pointerType === 'mouse' && !down.size) on.hover(e.clientX, e.clientY)
      return
    }
    if (kind === 'pinch' && down.size === 2) {
      const before = span()
      down.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const [a, b] = [...down.values()]
      on.zoom(span() / before, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2)
      return
    }
    if (kind === 'press' && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= SLOP) {
      kind = 'drag'
      on.hover(null)
      // The pixels that decided it is a drag are left out, otherwise the planet would leap over all of them at once.
      const part = SLOP / Math.hypot(e.clientX - start.x, e.clientY - start.y)
      was.x = start.x + (e.clientX - start.x) * part
      was.y = start.y + (e.clientY - start.y) * part
    }
    if (kind === 'drag') {
      on.drag(e.clientX - was.x, e.clientY - was.y)
      down.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }
  }, { signal })

  const up = (e: PointerEvent, chosen: boolean) => {
    if (!down.delete(e.pointerId) || down.size) return // the last finger of a pinch neither taps nor drags
    letGo()
    if (kind === 'press' && chosen) on.tap(e.clientX, e.clientY)
    kind = 'none'
  }
  place.addEventListener('pointerup', (e) => up(e, true), { signal })
  place.addEventListener('pointercancel', (e) => up(e, false), { signal })
  // A finger leaves the page as soon as it is lifted; what it has tapped stays chosen.
  place.addEventListener('pointerleave', (e) => e.pointerType !== 'mouse' || down.size || on.hover(null), { signal })
  place.addEventListener('wheel', (e) => {
    if (on.ready?.('wheel') === false) return
    e.preventDefault()
    const lines = e.deltaMode === 1 ? 32 : 1
    // A pinch on a touchpad arrives as a wheel with Ctrl and much smaller numbers.
    on.zoom(Math.exp(-e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX, e.clientY)
  }, { signal, passive: false })
}
