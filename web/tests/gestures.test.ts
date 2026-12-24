import { expect, test, vi } from 'vitest'
import { gestures } from '../src/view/gestures'

function setup() {
  const place = new EventTarget() as unknown as HTMLElement
  const on = { drag: vi.fn(), release: vi.fn(), zoom: vi.fn(), tap: vi.fn(), hover: vi.fn(), ready: vi.fn<() => boolean>(() => true) }
  const life = new AbortController()
  gestures(place, on, life.signal)
  const send = (type: string, props: object) => {
    const e = Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 0, clientY: 0, ...props })
    place.dispatchEvent(e)
    return e
  }
  return { on, send, life }
}

test('a press that hardly moves is a tap, a longer one is a drag', () => {
  const { on, send } = setup()
  send('pointerdown', { clientX: 100, clientY: 100 })
  send('pointermove', { clientX: 103, clientY: 104 })
  send('pointerup', { clientX: 103, clientY: 104 })
  expect(on.tap).toHaveBeenCalledExactlyOnceWith(103, 104)
  expect(on.drag).not.toHaveBeenCalled()

  send('pointerdown', { clientX: 100, clientY: 100 })
  send('pointermove', { clientX: 110, clientY: 100 })
  send('pointermove', { clientX: 130, clientY: 95 })
  send('pointerup', { clientX: 130, clientY: 95 })
  expect(on.tap).toHaveBeenCalledOnce()
  expect(on.drag.mock.calls).toEqual([[4, 0], [20, -5]]) // the first six pixels decided that it is a drag, the planet does not leap over them
  expect(on.release).toHaveBeenCalledOnce()
})

test('while the page keeps the hands to itself, the wheel scrolls it', () => {
  const { on, send } = setup()
  on.ready.mockReturnValue(false)
  expect(send('wheel', { deltaY: 100, deltaMode: 0 }).defaultPrevented).toBe(false)
  send('pointerdown', { clientX: 100 })
  send('pointermove', { clientX: 200 })
  send('pointerup', { clientX: 200 })
  for (const f of [on.zoom, on.drag, on.tap]) expect(f).not.toHaveBeenCalled()
  on.ready.mockReturnValue(true)
  expect(send('wheel', { deltaY: 100, deltaMode: 0 }).defaultPrevented).toBe(true)
})

test('two fingers zoom and never tap', () => {
  const { on, send } = setup()
  const touch = { pointerType: 'touch' }
  send('pointerdown', { ...touch, pointerId: 1, clientX: 100 })
  send('pointerdown', { ...touch, pointerId: 2, clientX: 200 })
  send('pointermove', { ...touch, pointerId: 2, clientX: 300 })
  expect(on.zoom).toHaveBeenLastCalledWith(2, 200, 0)
  send('pointerup', { ...touch, pointerId: 2, clientX: 300 })
  send('pointerup', { ...touch, pointerId: 1, clientX: 100 })
  expect(on.tap).not.toHaveBeenCalled()
  expect(on.hover).not.toHaveBeenCalledWith(expect.any(Number), expect.any(Number))
})

test('the wheel zooms instead of scrolling the page', () => {
  const { on, send, life } = setup()
  const e = send('wheel', { deltaY: -100, deltaMode: 0, ctrlKey: false })
  expect(e.defaultPrevented).toBe(true)
  expect(on.zoom.mock.calls[0]![0]).toBeGreaterThan(1)
  life.abort()
  send('wheel', { deltaY: -100, deltaMode: 0 })
  expect(on.zoom).toHaveBeenCalledOnce()
})

test('a mouse that is not pressed hovers, and leaving clears it', () => {
  const { on, send } = setup()
  send('pointermove', { clientX: 5, clientY: 6 })
  expect(on.hover).toHaveBeenLastCalledWith(5, 6)
  send('pointerleave', {})
  expect(on.hover).toHaveBeenLastCalledWith(null)
})

test('a cancelled touch lets go and does not tap', () => {
  const { on, send } = setup()
  send('pointerdown', { pointerType: 'touch' })
  send('pointercancel', { pointerType: 'touch' })
  expect(on.tap).not.toHaveBeenCalled()
  send('pointermove', { clientX: 50 })
  expect(on.drag).not.toHaveBeenCalled()
})

test('a finger that has tapped leaves the page, and what it chose stays named', () => {
  const { on, send } = setup()
  const touch = { pointerType: 'touch', clientX: 50, clientY: 60 }
  send('pointerdown', touch)
  send('pointerup', touch)
  send('pointerleave', touch)
  expect(on.tap).toHaveBeenCalledExactlyOnceWith(50, 60)
  expect(on.hover).not.toHaveBeenCalled()
  send('pointerleave', {})
  expect(on.hover).toHaveBeenCalledExactlyOnceWith(null)
})
