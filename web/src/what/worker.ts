import { reckon, type Outcome } from './reckon'
import { parseSlice, parseTotals, type Slice, type Totals } from './slices'

/** Files are sent once, every question after that is only a few words long. */
export type Message =
  | { kind: 'totals'; raw: ArrayBuffer; countries: number }
  | { kind: 'slice'; name: string; raw: ArrayBuffer; countries: number }
  | { kind: 'ask'; id: number; cuts: { name: string; to: number | null; group: number | null }[]; gone: number | null; spare: number }

export type Reply = { id: number; outcome: Outcome } | { id: number; error: string }

export interface Port<In, Out> {
  postMessage(message: Out, transfer: Transferable[]): void
  onmessage: ((e: MessageEvent<In>) => void) | null
}

export function serve(port: Port<Message, Reply>): void {
  let totals: Totals | undefined
  const slices = new Map<string, Slice>()
  port.onmessage = ({ data: m }) => {
    if (m.kind !== 'ask')
      try {
        if (m.kind === 'totals') totals = parseTotals(m.raw, m.countries)
        else slices.set(m.name, parseSlice(m.raw, m.countries))
      } catch {
        // Not one of our files. It stays missing, and the next question says so.
      }
    else
      try {
        const outcome = reckon(totals!, m.cuts.map(({ name, to, group }) => ({ seller: slices.get(name)!, to, group })), m.gone, m.spare)
        const { lost, short, lostBy, shortBy, market } = outcome
        port.postMessage({ id: m.id, outcome }, [lost, short, lostBy, shortBy, market].map((a) => a.buffer as ArrayBuffer))
      } catch (err) {
        port.postMessage({ id: m.id, error: String(err) }, [])
      }
  }
}

if (typeof document === 'undefined' && typeof postMessage === 'function') serve(self as unknown as Port<Message, Reply>)
