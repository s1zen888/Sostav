import { readFileSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import type { Meta } from '../src/data/load'
import { GROUPS, reckon, type Cut, type Outcome } from '../src/what/reckon'
import { Reckoner } from '../src/what/reckoner'
import { parseSlice, parseTotals, type Slice, type Totals } from '../src/what/slices'
import { serve, type Message, type Port, type Reply } from '../src/what/worker'

const meta = JSON.parse(readFileSync('public/data/meta.json', 'utf8')) as Meta
const file = (path: string) => new Uint8Array(readFileSync(`public/${path}`)).buffer as ArrayBuffer
const row = (iso3: string) => meta.countries.findIndex((c) => c.iso3 === iso3)
const group = (id: string) => meta.groups.findIndex((g) => g.id === id)

/** `bought[j][k]`: purchases of the country j. */
const everybody = (bought: number[][], groups: number[]): Totals => ({
  width: groups.length, groups: Uint8Array.from(groups), of: (j, k) => bought[j]![k]!, sum: (j) => bought[j]!.reduce((a, b) => a + b, 0),
})
const seller = (sold: number[][], bought = sold.map(() => 0)): Slice => ({
  of: (j) => ({ k: Uint16Array.from(sold[j]!.keys()), v: Float32Array.from(sold[j]!) }), bought: Float32Array.from(bought),
})
const all = (s: Slice): Cut => ({ seller: s, to: null, group: null })

test('grain: 100 bought, 60 of it from the country that is gone', () => {
  const totals = everybody([[0], [100]], [9])
  const cut = [all(seller([[0], [60]]))]
  expect(reckon(totals, cut, 0, 0.1).short[1]).toBeCloseTo(0.56)
  expect(reckon(totals, cut, 0, 0).short[1]).toBeCloseTo(0.6)
  expect(reckon(totals, cut, 0, 0.5).short[1]).toBeCloseTo(0.4)
  expect(reckon(totals, cut, 0, 0.1).lost[1]).toBeCloseTo(0.6)
  expect(reckon(totals, cut, 0, 0.1).shortBy[GROUPS + 9]).toBeCloseTo(0.56)
})

test('goods of another heading do not help', () => {
  const o = reckon(everybody([[0, 0], [60, 940]], [9, 9]), [all(seller([[0, 0], [60, 0]]))], 0, 0.5)
  expect(o.short[1]).toBeCloseTo(0.06)
})

test('the only seller cannot be replaced', () => {
  // Rounding can make a part a little larger than the whole.
  const o = reckon(everybody([[0], [100], [0]], [3]), [all(seller([[0], [100.03], [0]]))], 0, 0.5)
  expect(o.short[1]).toBe(o.lost[1])
  for (const list of [o.lost, o.short, o.lostBy, o.shortBy, o.market]) expect([...list].every(Number.isFinite)).toBe(true)
})

test('the country that is gone is not among the hurt', () => {
  const o = reckon(everybody([[50], [100]], [3]), [all(seller([[50], [100]], [0.4, 0.7]))], 0, 0.1)
  expect([o.lost[0], o.short[0], o.market[0]]).toEqual([0, 0, 0])
  expect(o.market[1]).toBeCloseTo(0.7)
})

test('a broken pair hurts only these two', () => {
  const totals = everybody([[10], [10], [10]], [3])
  const [a, b] = [seller([[0], [4], [4]], [0, 0.2, 0.9]), seller([[5], [0], [5]], [0.3, 0, 0.9])]
  const o = reckon(totals, [{ seller: a, to: 1, group: null }, { seller: b, to: 0, group: null }], null, 0)
  expect([...o.lost].map((v) => +v.toFixed(3))).toEqual([0.5, 0.4, 0])
  expect([...o.market].map((v) => +v.toFixed(3))).toEqual([0.3, 0.2, 0])
})

test('one group leaves the others alone', () => {
  const o = reckon(everybody([[0, 0], [10, 10]], [3, 5]), [{ seller: seller([[0, 0], [10, 10]], [0, 1]), to: null, group: 5 }], null, 0)
  expect(o.lostBy[GROUPS + 5]).toBeCloseTo(0.5)
  expect(o.lostBy[GROUPS + 3]).toBe(0)
  expect(o.market[1]).toBe(0) // the seller still buys
})

// ---- the real year 2024

let totals: Totals
let china: Slice
beforeAll(() => {
  totals = parseTotals(file('data/what/totals.bin'), meta.traders)
  china = parseSlice(file('data/what/CHN.bin'), meta.traders)
})

test('without China, as the prototype in Python has it', () => {
  const o = reckon(totals, [all(china)], row('CHN'), 0.1)
  for (const [iso3, lost, short] of [['VNM', 42.1, 37.5], ['KAZ', 25.4, 20.7], ['UZB', 28.9, 25.1], ['PRK', 94.3, 94.2]] as const) {
    expect(Math.abs(o.lost[row(iso3)]! * 100 - lost), iso3).toBeLessThan(0.2)
    expect(Math.abs(o.short[row(iso3)]! * 100 - short), iso3).toBeLessThan(0.2)
  }
  expect(Math.abs(o.world.lost / 3591 - 1)).toBeLessThan(0.002)
  expect(Math.abs(o.world.short / 2736 - 1)).toBeLessThan(0.002)
  expect(o.market[row('MNG')]).toBeCloseTo(0.92, 2)
})

test('never more than lost, never below zero', () => {
  for (const iso3 of ['CHN', 'DEU', 'ZAF']) {
    const slice = parseSlice(file(`data/what/${iso3}.bin`), meta.traders)
    let before: Outcome | null = null
    for (const spare of [0, 0.1, 0.5]) {
      const o: Outcome = reckon(totals, [all(slice)], row(iso3), spare)
      for (const [short, lost] of [[o.short, o.lost], [o.shortBy, o.lostBy]] as const)
        for (let n = 0; n < short.length; n++) if (!(short[n]! >= 0 && short[n]! <= lost[n]! + 1e-7 && lost[n]! <= 1.001)) throw new Error(`${iso3} ${spare} ${n}: ${short[n]} of ${lost[n]}`)
      if (!spare) expect(o.short).toEqual(o.lost)
      if (before) expect(o.short.every((v, j) => v <= before!.short[j]!)).toBe(true)
      before = o
    }
  }
})

test('fast enough', () => {
  const times = Array.from({ length: 5 }, () => {
    const from = performance.now()
    reckon(totals, [all(china)], row('CHN'), 0.1)
    return performance.now() - from
  })
  expect(Math.min(...times)).toBeLessThan(60)
})

// ---- questions and answers

/** The worker on the other end of a wire, without a thread of its own. */
function wire(): { open: () => Port<Reply, Message>; said: Message[] } {
  const said: Message[] = []
  const open = () => {
    const here: Port<Reply, Message> = { onmessage: null, postMessage: (m) => { said.push(m); queueMicrotask(() => there.onmessage!({ data: m } as MessageEvent<Message>)) } }
    const there: Port<Message, Reply> = { onmessage: null, postMessage: (m) => setTimeout(() => here.onmessage!({ data: m } as MessageEvent<Reply>)) }
    serve(there)
    return here
  }
  return { open, said }
}

test('the last question wins, and no file is sent twice', async () => {
  const { open, said } = wire()
  const reckoner = new Reckoner(meta, async (path) => file(path), open)
  const [first, second] = await Promise.all([reckoner.ask({ who: 'CHN' }, 0.1), reckoner.ask({ who: 'CHN' }, 0.5)])
  expect(first).toBeNull()
  expect(second!.short[row('KAZ')]).toBeLessThan(0.2)
  const [third, fourth] = await Promise.all([reckoner.ask({ who: 'CHN' }, 0.1), Promise.resolve().then(() => new Promise((r) => setTimeout(r))).then(() => reckoner.ask({ who: 'CHN' }, 0))])
  expect(third === null || Math.abs(third.short[row('KAZ')]! - 0.207) < 0.002).toBe(true)
  expect(fourth!.short[row('KAZ')]).toBeCloseTo(0.254, 2)
  expect(said.filter((m) => m.kind !== 'ask')).toHaveLength(2)
})

test('two countries, or one kind of goods', async () => {
  const reckoner = new Reckoner(meta, async (path) => file(path), wire().open)
  const pair = (await reckoner.ask({ who: 'CHN', with: 'USA' }, 0.1))!
  expect([...pair.lost.keys()].filter((j) => pair.lost[j]).toSorted()).toEqual([row('CHN'), row('USA')].toSorted())
  const goods = (await reckoner.ask({ who: 'TWN', group: 'electronics' }, 0.1))!
  const at = row('SGP') * GROUPS
  expect(goods.lostBy[at + group('electronics')]).toBeCloseTo(goods.lost[row('SGP')]!, 5)
  expect(goods.lost[row('SGP')]).toBeCloseTo(0.12, 1)
})

test('a file that did not load can be asked for again', async () => {
  let broken = true
  const reckoner = new Reckoner(meta, async (path) => { if (broken) throw new Error('нет сети'); return file(path) }, wire().open)
  await expect(reckoner.ask({ who: 'CHN' }, 0.1)).rejects.toThrow('нет сети')
  broken = false
  expect((await reckoner.ask({ who: 'CHN' }, 0.1))!.world.lost).toBeGreaterThan(3000)
})

/** The first thread dies, the next one works. `when`: at its first message, or as soon as it is there. */
function mortal(when: 'told' | 'born'): { open: () => Port<Reply, Message>; opened: () => number } {
  const alive = wire()
  let opened = 0
  const open = () => {
    if (opened++) return alive.open()
    const dead = { onmessage: null, onerror: null as ((e: ErrorEvent) => void) | null, postMessage: () => when === 'told' && die() }
    const die = () => setTimeout(() => dead.onerror?.({ message: '' } as ErrorEvent))
    if (when === 'born') die()
    return dead
  }
  return { open, opened: () => opened }
}

for (const when of ['told', 'born'] as const)
  test(`a thread that has died (${when}) says so, and the next question gets a new one`, async () => {
    const { open, opened } = mortal(when)
    const reckoner = new Reckoner(meta, async (path) => { if (path.includes('CHN')) await new Promise((r) => setTimeout(r, 30)); return file(path) }, open)
    let failures = 0
    for (let k = 0; k < 3; k++) {
      const answer = await reckoner.ask({ who: 'CHN' }, 0.1).catch(() => void failures++)
      if (answer) break
    }
    expect((await reckoner.ask({ who: 'CHN' }, 0.1))!.world.lost).toBeGreaterThan(3000)
    expect(failures).toBeLessThan(2)
    expect(opened()).toBe(2)
  }, 3000)

test('a file that came broken is fetched anew', async () => {
  let broken = true
  const reckoner = new Reckoner(meta, async (path) => (broken && path.includes('CHN') ? new TextEncoder().encode('<html>Войдите в сеть</html>').buffer as ArrayBuffer : file(path)), wire().open)
  await expect(reckoner.ask({ who: 'CHN' }, 0.1)).rejects.toThrow()
  broken = false
  expect((await reckoner.ask({ who: 'CHN' }, 0.1))!.world.lost).toBeGreaterThan(3000)
}, 3000)
