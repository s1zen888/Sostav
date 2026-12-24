import type { Direction, Meta } from '../data/load'

/** Everything the reader has chosen; the view is made from this and from nothing else. */
export interface State {
  mode: 'story' | 'map'
  /** ISO 3166 code of the raised country */
  country: string | null
  year: number
  direction: Direction
}

export const START: State = Object.freeze({ mode: 'story', country: null, year: 2024, direction: 'sells' })

const OURS = ['c', 'y', 'd']

/** The link of a view: empty for the story, otherwise only what differs from the start. */
export function toQuery(s: State): string {
  if (s.mode === 'story') return ''
  const parts: string[] = []
  if (s.country) parts.push(`c=${s.country}`)
  if (s.year !== START.year || !s.country) parts.push(`y=${s.year}`)
  if (s.direction !== START.direction) parts.push(`d=${s.direction}`)
  return `?${parts.join('&')}`
}

/** Links come from strangers: whatever makes no sense is replaced by the start value. */
export function fromQuery(q: string, meta: Meta): State {
  const query = new URLSearchParams(q)
  if (!OURS.some((k) => query.has(k))) return START
  const code = query.get('c')?.toUpperCase()
  const year = Number(query.get('y') ?? START.year)
  return {
    mode: 'map',
    country: meta.countries.find((c) => c.slot && c.iso3 === code)?.iso3 ?? null,
    year: meta.years.includes(year) ? year : START.year,
    direction: query.get('d') === 'buys' ? 'buys' : 'sells',
  }
}

type Listener = (now: State, was: State) => void

export class Store {
  private readonly listeners = new Set<Listener>()
  private readonly queue: [State, State][] = []
  private telling = false

  constructor(private state: State = START) {}

  get(): State {
    return this.state
  }

  set(patch: Partial<State>): void {
    const was = this.state
    const now = { ...was, ...patch }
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

/** Keeps the address in step with the state. A new country and the way from the story to the map are steps in the history, everything else is not. */
export function follow(store: Store, meta: Meta, page: Page): void {
  store.subscribe((now, was) => {
    const others = new URLSearchParams(page.location.search)
    OURS.forEach((k) => others.delete(k))
    const query = [toQuery(now).slice(1), others.toString()].filter(Boolean).join('&')
    const next = query && `?${query}`
    if (next === page.location.search) return // the reader pressed "back": the address is already right
    page.history[now.country !== was.country || now.mode !== was.mode ? 'pushState' : 'replaceState'](null, '', page.location.pathname + next)
  })
  page.addEventListener('popstate', () => store.set(fromQuery(page.location.search, meta)))
}
