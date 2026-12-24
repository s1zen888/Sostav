import { loadComp, loadPartners, loadSlots, type Composition, type Direction, type Meta, type Partners } from './load'

/** Keeps what has been loaded. A failed request is forgotten, so the next one tries again. */
export function remember<T>(load: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const kept = new Map<string, Promise<T>>()
  return (key) => {
    let p = kept.get(key)
    if (!p) {
      p = load(key)
      kept.set(key, p)
      p.catch(() => kept.delete(key))
    }
    return p
  }
}

/** Files that depend on the choice of the reader. */
export class Library {
  readonly slots = remember(loadSlots)
  readonly partners: (iso3: string) => Promise<Partners> = remember(loadPartners)
  private readonly comps

  constructor(meta: Meta) {
    this.comps = remember((key) => loadComp(meta, key.slice(4) as Direction, Number(key.slice(0, 4))))
  }

  comp(direction: Direction, year: number): Promise<Composition> {
    return this.comps(`${year}${direction}`)
  }
}
