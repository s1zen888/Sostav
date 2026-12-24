import { readFileSync } from 'node:fs'
import { beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { Library } from '../src/data/library'
import { loadMeta, type Meta } from '../src/data/load'
import { supply } from '../src/story/supply'
import { Reckoner } from '../src/what/reckoner'
import { serve, type Message, type Port, type Reply } from '../src/what/worker'

const root = new URL('../public/', import.meta.url)
let meta: Meta
let asked: string[] = []
let broken = ''

/** The other thread, on this one. */
const desk = () => {
  const [here, there] = [{} as Port<Reply, Message>, {} as Port<Message, Reply>]
  here.postMessage = (data) => queueMicrotask(() => there.onmessage!({ data } as MessageEvent<Message>))
  there.postMessage = (data) => queueMicrotask(() => here.onmessage!({ data } as MessageEvent<Reply>))
  serve(there)
  return here
}

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    const path = url.replace(/^\.?\//, '')
    asked.push(path.replace('data/', ''))
    if (broken && path.includes(broken)) return new Response('', { status: 500 })
    return new Response(readFileSync(new URL(path, root)))
  })
  meta = await loadMeta()
})
beforeEach(() => {
  asked = []
  broken = ''
})

test('what is needed first is asked for first', async () => {
  const s = await supply(new Library(meta), new Reckoner(meta, undefined, desk), meta)
  expect(asked.slice(0, 2)).toEqual(['slots/VNM.bin', 'comp/sells-1995.bin'])
  const at = (name: string) => asked.findIndex((a) => a.startsWith(name))
  expect(at('slots/JPN')).toBeGreaterThan(at('comp/sells-2024'))
  expect(at('what/')).toBeGreaterThan(at('slots/JPN'))
  expect(s.sells.size).toBe(30)
  expect(s.slots.JPN).toHaveLength(2000)
  expect(s.outcome.short[meta.countries.findIndex((c) => c.iso3 === 'JPN')]).toBeCloseTo(0.191, 3)
})

test('after a failure only what is missing is asked for again', async () => {
  const [library, reckoner] = [new Library(meta), new Reckoner(meta, undefined, desk)]
  broken = 'partners/JPN'
  await expect(supply(library, reckoner, meta)).rejects.toThrow()
  await new Promise((r) => setTimeout(r, 200))
  broken = ''
  asked = []
  await supply(library, reckoner, meta)
  expect(new Set(asked)).toEqual(new Set(['partners/JPN.bin']))
})
