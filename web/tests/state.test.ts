import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import type { Meta } from '../src/data/load'
import { follow, fromQuery, START, Store, tidy, toQuery, type Page, type What } from '../src/state/state'

const meta = JSON.parse(readFileSync('public/data/meta.json', 'utf8')) as Meta
const known = meta.countries.filter((c) => c.slot)

test('a link brings back the same view', () => {
  let seed = 7
  const below = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  for (let k = 0; k < 200; k++) {
    const any = () => known[below(known.length)]!.iso3
    const group = meta.groups[below(22)]!.id
    const whats: (What | null)[] = [null, null, { who: any() }, { who: any(), with: any() }, { who: any(), group }]
    const s = tidy({
      mode: 'map',
      country: below(5) ? any() : null,
      versus: below(2) ? any() : null,
      what: whats[below(whats.length)]!,
      spare: below(11) * 5,
      year: 1995 + below(30),
      direction: below(2) ? 'sells' : 'buys',
    }, meta)
    expect(fromQuery(toQuery(s), meta)).toEqual(s)
  }
})

test('links are short, and the story has none', () => {
  expect(toQuery(START)).toBe('')
  expect(fromQuery('', meta)).toEqual(START)
  expect(toQuery({ ...START, mode: 'map', country: 'UZB', year: 2010, direction: 'buys' })).toBe('?c=UZB&y=2010&d=buys')
  expect(toQuery({ ...START, mode: 'map', country: 'UZB' })).toBe('?c=UZB')
  expect(toQuery({ ...START, mode: 'map', country: 'UZB', versus: 'KAZ', year: 2010 })).toBe('?c=UZB&v=KAZ&y=2010')
  const asked = (what: What, more = {}) => toQuery(tidy({ ...START, mode: 'map', what, ...more }, meta))
  expect(asked({ who: 'CHN' })).toBe('?x=CHN')
  expect(asked({ who: 'CHN', with: 'USA' }, { country: 'USA' })).toBe('?c=USA&x=CHN-USA')
  expect(asked({ who: 'CHN', group: 'electronics' }, { spare: 25 })).toBe('?x=CHN.electronics&r=25')
})

test('a broken link opens the planet, not an error', () => {
  const planet = { ...START, mode: 'map' }
  expect(fromQuery('?c=ZZZ&y=1800&d=x', meta)).toEqual(planet)
  expect(fromQuery('?y=2010.5', meta)).toEqual(planet)
  expect(fromQuery('?c=%E0%A4%A', meta)).toEqual(planet)
  expect(fromQuery('?c=uzb', meta).country).toBe('UZB')
  const unplaced = meta.countries.find((c) => !known.some((k) => k.iso3 === c.iso3))!
  expect(fromQuery(`?c=${unplaced.iso3}`, meta)).toEqual(planet)
  expect(fromQuery('?q=2&gl=webgl', meta)).toEqual(START)
})

test('the store tells about changes only', () => {
  const store = new Store(START, meta)
  const heard = vi.fn()
  const off = store.subscribe(heard)
  store.set({ year: 2024 })
  expect(heard).not.toHaveBeenCalled()
  store.set({ year: 2010, mode: 'map' })
  expect(heard).toHaveBeenCalledExactlyOnceWith({ ...START, mode: 'map', year: 2010 }, START)
  off()
  store.set({ year: 2011 })
  expect(heard).toHaveBeenCalledOnce()
  expect(store.get().year).toBe(2011)
})

test('a change made while listeners are being told reaches everybody in order', () => {
  const store = new Store(START, meta)
  const years: number[] = []
  store.subscribe((now) => now.year === 2010 && store.set({ year: 2011 }))
  store.subscribe((now, was) => years.push(was.year, now.year))
  store.set({ year: 2010 })
  expect(years).toEqual([2024, 2010, 2010, 2011])
})

/** The part of a browser window that holds the address. */
function fakePage(search: string): Page & { entries: string[]; back(): void } {
  const entries = [search]
  let at = 0
  let popped = () => {}
  return {
    entries,
    location: { get search() { return entries[at]! }, pathname: '/Sostav/' },
    history: {
      replaceState: (_: unknown, __: string, url: string) => { entries[at] = url.replace('/Sostav/', '') },
      pushState: (_: unknown, __: string, url: string) => { entries.splice(++at, Infinity, url.replace('/Sostav/', '')) },
    },
    addEventListener: (_: 'popstate', f: () => void) => { popped = f },
    back: () => { at--; popped() },
  }
}

test('back returns to the country before', () => {
  const page = fakePage('?c=UZB&gl=webgl')
  const store = new Store(fromQuery(page.location.search, meta), meta)
  follow(store, meta, page)
  store.set({ year: 2003 })
  store.set({ country: 'AGO' })
  store.set({ direction: 'buys' })
  expect(page.entries).toEqual(['?c=UZB&y=2003&gl=webgl', '?c=AGO&y=2003&d=buys&gl=webgl'])
  page.back()
  expect(store.get()).toEqual({ ...START, mode: 'map', country: 'UZB', year: 2003 })
  expect(page.entries).toHaveLength(2)
})

test('years that follow one another quickly are written into the address once', () => {
  vi.useFakeTimers()
  const page = fakePage('?c=UZB')
  const write = vi.spyOn(page.history, 'replaceState')
  const store = new Store(fromQuery(page.location.search, meta), meta)
  follow(store, meta, page)
  for (let y = 2023; y >= 1995; y--) store.set({ year: y })
  expect(write).not.toHaveBeenCalled()
  vi.advanceTimersByTime(400)
  expect(write).toHaveBeenCalledOnce()
  expect(page.entries).toEqual(['?c=UZB&y=1995'])
  vi.useRealTimers()
})

test('a browser that refuses to change the address does not stop the site', () => {
  const page = fakePage('?c=UZB')
  page.history.pushState = page.history.replaceState = () => { throw new Error('SecurityError') }
  const store = new Store(fromQuery(page.location.search, meta), meta)
  follow(store, meta, page)
  const heard = vi.fn()
  store.subscribe(heard)
  store.set({ country: 'AGO' })
  store.set({ direction: 'buys' })
  expect(heard).toHaveBeenCalledTimes(2)
})

test('"again" tells everybody the same choice once more', () => {
  const store = new Store(START, meta)
  const heard = vi.fn()
  store.subscribe(heard)
  store.again()
  expect(heard).toHaveBeenCalledExactlyOnceWith(START, START)
})

test('of a broken question the sound part stays', () => {
  const asked = { ...START, mode: 'map', year: 2024, direction: 'buys' }
  const planet = { ...START, mode: 'map' }
  expect(fromQuery('?x=ZZZ', meta)).toEqual(planet)
  expect(fromQuery('?x=', meta)).toEqual(planet)
  expect(fromQuery('?x=CHN-CHN', meta)).toEqual({ ...asked, what: { who: 'CHN' } })
  expect(fromQuery('?x=CHN-ZZZ', meta)).toEqual({ ...asked, what: { who: 'CHN' } })
  expect(fromQuery('?x=CHN.gold2&r=900', meta)).toEqual({ ...asked, what: { who: 'CHN' } })
  expect(fromQuery('?x=chn.gold&r=-5', meta)).toEqual({ ...asked, what: { who: 'CHN', group: 'gold' } })
  expect(fromQuery('?x=CHN&r=', meta).spare).toBe(10)
  expect(fromQuery('?x=CHN&r=0', meta).spare).toBe(0)
  expect(fromQuery('?x=CHN&r=23', meta).spare).toBe(25)
  expect(fromQuery('?c=UZB&v=UZB', meta)).toEqual({ ...planet, country: 'UZB' })
  expect(fromQuery('?v=UZB', meta)).toEqual(planet)
  expect(fromQuery('?r=25', meta)).toEqual(START) // it says nothing by itself
})

test('"what if" is about the purchases of the last year', () => {
  const store = new Store({ ...START, mode: 'map', country: 'UZB', versus: 'KAZ', year: 2003 }, meta)
  store.set({ what: { who: 'CHN' } })
  expect(store.get()).toMatchObject({ country: 'UZB', versus: null, year: 2024, direction: 'buys', spare: 10 })
  store.set({ spare: 30 })
  store.set({ what: null })
  expect(store.get()).toEqual({ ...START, mode: 'map', country: 'UZB', direction: 'buys' })
})

test('the empty land of a country that is gone cannot be chosen', () => {
  const store = new Store({ ...START, mode: 'map', country: 'CHN' }, meta)
  store.set({ what: { who: 'CHN' } })
  expect(store.get().country).toBeNull()
  store.set({ country: 'CHN' })
  expect(store.get().country).toBeNull()
  store.set({ what: { who: 'CHN', group: 'gold' }, country: 'CHN' }) // it still buys
  expect(store.get().country).toBe('CHN')
})

test('the same question asked again is not a change', () => {
  const store = new Store({ ...START, mode: 'map' }, meta)
  store.set({ what: { who: 'CHN', group: 'gold' } })
  const heard = vi.fn()
  store.subscribe(heard)
  store.set({ what: { who: 'CHN', group: 'gold' } })
  expect(heard).not.toHaveBeenCalled()
})

test('opening "what if" is a step in the history, the slider is not', () => {
  vi.useFakeTimers()
  const page = fakePage('?c=UZB')
  const store = new Store(fromQuery(page.location.search, meta), meta)
  follow(store, meta, page)
  store.set({ what: { who: 'CHN' } })
  store.set({ spare: 20 })
  store.set({ spare: 50 })
  vi.advanceTimersByTime(400)
  expect(page.entries).toEqual(['?c=UZB', '?c=UZB&x=CHN&r=50'])
  store.set({ what: { who: 'CHN', with: 'UZB' } })
  store.set({ what: null, versus: 'KAZ' })
  expect(page.entries.slice(2)).toEqual(['?c=UZB&x=CHN-UZB&r=50', '?c=UZB&v=KAZ&d=buys'])
  page.back()
  expect(store.get()).toMatchObject({ what: { who: 'CHN', with: 'UZB' }, spare: 50, versus: null })
  vi.useRealTimers()
})
