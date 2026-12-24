import { bytes } from '../data/fetch'
import { remember } from '../data/library'
import type { Meta } from '../data/load'
import type { What } from '../state/state'
import type { Outcome } from './reckon'
import type { Message, Port, Reply } from './worker'

type Desk = Port<Reply, Message> & { onerror?: ((e: ErrorEvent) => void) | null }
interface Waiting { resolve(o: Outcome | null): void; reject(err: Error): void }

const hire = (): Desk => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as Desk

/** Asks the other thread. Only the last question matters: every question before it is answered with null. */
export class Reckoner {
  private desk: Desk | null = null
  private last = 0
  private asked: { key: string; answer: Promise<Outcome | null> } | null = null
  private readonly waiting = new Map<number, Waiting>()
  private readonly file: (name: string) => Promise<void>

  constructor(private readonly meta: Meta, load: (path: string) => Promise<ArrayBuffer> = bytes, private readonly open: () => Desk = hire) {
    this.file = remember(async (name) => {
      const raw = await load(`data/what/${name}.bin`)
      const countries = meta.traders
      this.tell(name === 'totals' ? { kind: 'totals', raw, countries } : { kind: 'slice', name, raw, countries }, [raw])
    })
  }

  /** `spare`: how much more the other suppliers can deliver, 0…1. The scene and the words ask the same question and get one answer. */
  ask(what: What, spare: number): Promise<Outcome | null> {
    const key = JSON.stringify([what.who, what.with, what.group, spare])
    if (this.asked?.key === key) return this.asked.answer
    const asked = (this.asked = { key, answer: this.answer(what, spare) })
    asked.answer.catch(() => this.asked === asked && (this.asked = null))
    return asked.answer
  }

  private async answer(what: What, spare: number): Promise<Outcome | null> {
    const id = ++this.last
    const { cuts, gone } = this.cuts(what)
    try {
      await Promise.all(['totals', ...cuts.map((c) => c.name)].map(this.file))
    } catch (err) {
      if (id !== this.last) return null
      throw err
    }
    if (id !== this.last) return null
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject })
      this.tell({ kind: 'ask', id, cuts, gone, spare }, [])
    })
  }

  private cuts({ who, with: other, group }: What) {
    const row = (iso3: string) => this.meta.countries.findIndex((c) => c.iso3 === iso3 && c.slot)
    if (other) return { gone: null, cuts: [{ name: who, to: row(other), group: null }, { name: other, to: row(who), group: null }] }
    const goods = group ? this.meta.groups.findIndex((g) => g.id === group) : null
    return { gone: goods === null ? row(who) : null, cuts: [{ name: who, to: null, group: goods }] }
  }

  private tell(message: Message, transfer: Transferable[]): void {
    if (!this.desk) {
      this.desk = this.open()
      this.desk.onmessage = ({ data }) => {
        const w = this.waiting.get(data.id)
        this.waiting.delete(data.id)
        if (data.id !== this.last) w?.resolve(null)
        else if ('error' in data) w?.reject(new Error(data.error))
        else w?.resolve(data.outcome)
      }
      this.desk.onerror = (e) => {
        this.waiting.forEach((w) => w.reject(new Error(e.message || 'Расчёт не запустился')))
        this.waiting.clear()
      }
    }
    this.desk.postMessage(message, transfer)
  }
}
