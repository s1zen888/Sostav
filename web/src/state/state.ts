import type { Direction, Meta } from '../data/load'

/** What the reader has taken out of the trade: a whole country, its trade with one other country, or one group of its goods. */
export interface What {
  who: string
  /** ISO code of the other country; never together with a group */
  with?: string
  group?: string
}

/** Everything the reader has chosen; the view is made from this and from nothing else. */
export interface State {
  mode: 'story' | 'map'
  /** ISO 3166 code of the raised country */
  country: string | null
  /** the country that stands beside it */
  versus: string | null
  year: number
  direction: Direction
  what: What | null
  /** percent by which the other suppliers can deliver more */
  spare: number
}

const SPARE = 10
const MOST_SPARE = 50
export const START: State = Object.freeze({ mode: 'story', country: null, versus: null, year: 2024, direction: 'sells', what: null, spare: SPARE })

const OURS = ['c', 'v', 'y', 'd', 'x', 'r']

const textOf = (w: What | null): string => (w ? w.who + (w.with ? `-${w.with}` : w.group ? `.${w.group}` : '') : '')

/** The country that takes no part in the trade at all. */
export const goneIn = (w: What | null): string | null => (w && !w.with && !w.group ? w.who : null)

/** Leaves of a choice only what makes sense together. */
export function tidy(s: State, meta: Meta): State {
  const placed = (code: string | null | undefined) => meta.countries.some((c) => c.slot && c.iso3 === code)
  let what: What | null = null
  if (s.mode === 'map' && s.what && placed(s.what.who)) {
    const { who, with: other, group } = s.what
    what = { who }
    if (other !== who && placed(other)) what.with = other!
    else if (meta.groups.some((g) => g.id === group)) what.group = group!
  }
  const country = s.country !== null && s.country === goneIn(what) ? null : s.country
  const versus = s.mode === 'map' && !what && country && s.versus !== country && placed(s.versus) ? s.versus : null
  const spare = what && s.spare >= 0 && s.spare <= MOST_SPARE ? Math.round(s.spare / 5) * 5 : SPARE
  return { ...s, country, versus, what, spare, ...(what && { year: START.year, direction: 'buys' }) }
}

/** The link of a view: empty for the story, otherwise only what differs from the start. */
export function toQuery(s: State): string {
  if (s.mode === 'story') return ''
  const parts: string[] = []
  if (s.country) parts.push(`c=${s.country}`)
  if (s.versus) parts.push(`v=${s.versus}`)
  if (s.what) {
    parts.push(`x=${textOf(s.what)}`)
    if (s.spare !== SPARE) parts.push(`r=${s.spare}`)
    return `?${parts.join('&')}`
  }
  if (s.year !== START.year || !s.country) parts.push(`y=${s.year}`)
  if (s.direction !== START.direction) parts.push(`d=${s.direction}`)
  return `?${parts.join('&')}`
}

/** Links come from strangers: whatever makes no sense is replaced by the start value. */
export function fromQuery(q: string, meta: Meta): State {
  const query = new URLSearchParams(q)
  if (!OURS.some((k) => k !== 'r' && query.has(k))) return START
  const code = query.get('c')?.toUpperCase()
  const year = Number(query.get('y') ?? START.year)
  const [, who = '', other, group] = /^(\w+)(?:-(\w+)|\.(\w+))?/.exec(query.get('x') ?? '') ?? []
  return tidy({
    mode: 'map',
    country: meta.countries.find((c) => c.slot && c.iso3 === code)?.iso3 ?? null,
    year: meta.years.includes(year) ? year : START.year,
    direction: query.get('d') === 'buys' ? 'buys' : 'sells',
    versus: query.get('v')?.toUpperCase() ?? null,
    what: { who: who.toUpperCase(), with: other?.toUpperCase(), group },
    spare: Number(query.get('r') || SPARE),
  }, meta)
}

type Listener = (now: State, was: State) => void

export class Store {
  private readonly listeners = new Set<Listener>()
  private readonly queue: [State, State][] = []
  private telling = false

  constructor(private state: State, private readonly meta: Meta) {}

  get(): State {
    return this.state
  }

  set(patch: Partial<State>): void {
    const was = this.state
    const now = tidy({ ...was, ...patch }, this.meta)
    if (textOf(now.what) === textOf(was.what)) now.what = was.what
    if ((Object.keys(now) as (keyof State)[]).every((k) => now[k] === was[k])) return
    this.state = now
    this.queue.push([now, was])
    if (this.telling) return // a listener made this change; it is told after the current one
    this.telling = true
    try {
      for (let next; (next = this.queue.shift()); ) for (const f of [...this.listeners]) f(...next)
    } finally {
      this.telling = false
      this.queue.length = 0
    }
  }

  /** Tells everybody the same choice once more: something did not load, and the reader wants to try again. */
  again(): void {
    for (const f of [...this.listeners]) f(this.state, this.state)
  }

  subscribe(f: Listener): () => void {
    this.listeners.add(f)
    return () => this.listeners.delete(f)
  }
}

export interface Page {
  readonly location: { readonly search: string; readonly pathname: string }
  readonly history: { replaceState(data: unknown, unused: string, url: string): void; pushState(data: unknown, unused: string, url: string): void }
  addEventListener(type: 'popstate', f: () => void): void
}

/** Browsers allow about a hundred changes of the address in ten seconds, a hand on the years makes more. */
const CALM = 250

/** Keeps the address in step with the state. Another country, another question and the way from the story to the map are steps in the history, everything else is not. */
export function follow(store: Store, meta: Meta, page: Page): void {
  let later: ReturnType<typeof setTimeout> | undefined
  const write = (now: State, how: 'pushState' | 'replaceState') => {
    clearTimeout(later)
    later = undefined
    const others = new URLSearchParams(page.location.search)
    OURS.forEach((k) => others.delete(k))
    const query = [toQuery(now).slice(1), others.toString()].filter(Boolean).join('&')
    const next = query && `?${query}`
    if (next === page.location.search) return // the reader pressed "back": the address is already right
    try {
      page.history[how](null, '', page.location.pathname + next)
    } catch {
      // The browser has had enough of new addresses; the site works without them.
    }
  }
  store.subscribe((now, was) => {
    if (now.country !== was.country || now.versus !== was.versus || now.what !== was.what || now.mode !== was.mode) {
      if (later !== undefined) write(was, 'replaceState') // the year the reader leaves belongs to the step before
      write(now, 'pushState')
    } else if (now.direction !== was.direction) write(now, 'replaceState')
    else {
      clearTimeout(later)
      later = setTimeout(() => write(store.get(), 'replaceState'), CALM)
    }
  })
  page.addEventListener('popstate', () => {
    clearTimeout(later)
    later = undefined
    store.set(fromQuery(page.location.search, meta))
  })
}
