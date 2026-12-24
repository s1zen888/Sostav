import { START } from '../state/state'
import { caution } from '../ui/words'
import { ease } from '../world/motion'
import { FLIGHT } from './score'
import type { Facts } from './words'

/** When a line rises from behind its edge and when it leaves, in screens. */
export interface Cue { scene: number; name: string; in: readonly [number, number] | null; out: readonly [number, number] | null }

const AFTER = 0.05
/** Lines of one text follow one another. */
const lines = (scene: number, name: string, count: number, come: readonly [number, number] | null, go: readonly [number, number] | null): Cue[] =>
  Array.from({ length: count }, (_, k) => {
    const late = (span: readonly [number, number] | null) => span && ([span[0] + k * AFTER, span[1] + k * AFTER] as const)
    return { scene, name, in: late(come), out: late(go) }
  })

/** All lines in the order of the page. */
export const cues: readonly Cue[] = [
  ...lines(1, 'one', 2, null, [0.75, 1]),
  ...lines(2, 'country', 3, [2.3, 2.6], [3.36, 3.6]),
  ...lines(3, 'title', 3, [4.7, 5.4], [6.2, 6.42]),
  ...lines(4, 'change', 3, [6.58, 6.75], [9.52, 9.75]),
  ...lines(4, 'year', 1, [6.6, 6.85], [9.6, 9.85]),
  ...lines(4, 'good', 1, [6.6, 6.88], [9.65, 9.9]),
  ...lines(5, 'others', 3, [10.72, 10.95], [11.82, 11.95]),
  ...lines(5, 'places', 1, [10.9, 11.15], [11.84, 12]),
  ...lines(6, 'without', 3, [12.05, 12.3], [14.3, 14.45]),
  ...lines(6, 'hurt', 1, [12.2, 12.45], [14.32, 14.5]),
  ...lines(6, 'caution', 1, [12.25, 12.5], [14.32, 14.5]),
  ...lines(7, 'yours', 3, [14.7, 15], null),
  ...lines(7, 'onward', 1, [15, 15.3], null),
]

const part = (p: number, [from, to]: readonly [number, number]) => ease(Math.min(1, Math.max(0, (p - from) / (to - from))))

/** 0 = behind its edge, 1 = there. */
export const shown = (c: Cue, p: number): number => (c.in ? part(p, c.in) : 1) - (c.out ? part(p, c.out) : 0)

const SOURCES = [15.1, 15.4] as const

/** The words of the seven scenes. They are on the page from the start, in their order, and only move. */
export class Page {
  private readonly rows: { cue: Cue; line: HTMLElement }[]
  private readonly sources: HTMLElement
  private readonly way: HTMLElement
  private facts: Facts | null = null
  private year = 0

  constructor(private readonly root: HTMLElement, country: string, count: number, onward: () => void) {
    const say = (name: string, ...rows: string[]) => rows.map((r) => `<span class="line" data-cue="${name}"><span>${r}</span></span>`).join('')
    root.innerHTML = `<div class="scene">
      <p class="caption first">${say('one', 'Это продаёт', 'одна страна')}</p>
      <p class="caption">${say('country', `${country} продаёт миру`, `одну нефть. Почти: ${count} из 1000.`)}
        <small>${say('country', `Одна сота — тысячная часть экспорта, ${START.year} год`)}</small></p>
      <p class="title">${say('title', 'Из чего', 'сделаны', 'страны')}</p>
      <div class="say"><h2>${say('change', 'Состав', 'можно', 'изменить')}</h2>
        <p class="sum">${say('year', 'Вьетнам, <span data-fact="year"></span>')}</p>
        <p>${say('good', 'Больше всего: <span data-fact="good"></span>')}</p></div>
      <div class="say"><h2>${say('others', 'Каждая страна', 'сложена', 'и из чужого')}</h2>
        <p class="sum">${say('places', 'Япония: <span data-fact="places"></span> мест из 1000 занимают товары из Вьетнама')}</p></div>
      <div class="say without"><h2>${say('without', 'Уберите одного,', 'и видно, кто', 'на нём держался')}</h2>
        <p class="sum">${say('hurt', 'Без Китая <b data-fact="hurt"></b> странам из <span data-fact="of"></span> нечем заменить больше 5% покупок')}</p>
        <p class="note">${say('caution', `Страны от 1 млн жителей. ${caution(START.spare)}`)}</p></div>
      <div class="say"><h2>${say('yours', 'Теперь', 'попробуйте', 'сами')}</h2>
        <p class="onward">${say('onward', '<button>Поверните планету или выберите страну</button>')}</p>
        <p class="sources">Данные: <a href="https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37">CEPII, BACI</a>, редакция HS92, 1995–${START.year} годы (<a href="https://github.com/etalab/licence-ouverte/blob/master/open-licence.md">Etalab 2.0</a>). Население: ООН, <a href="https://population.un.org/wpp/">World Population Prospects 2024</a> (<a href="https://creativecommons.org/licenses/by/3.0/igo/">CC BY 3.0 IGO</a>). Границы: Natural Earth.</p></div>
    </div>`
    const all = [...root.querySelectorAll<HTMLElement>('[data-cue]')]
    this.rows = all.map((el, k) => ({ cue: cues[k]!, line: el.firstElementChild as HTMLElement }))
    if (all.length !== cues.length || all.some((el, k) => el.dataset.cue !== cues[k]!.name)) throw new Error('Every line of the story needs its moment')
    this.sources = root.querySelector('.sources')!
    this.way = root.querySelector('.onward')!
    this.way.querySelector('button')!.addEventListener('click', onward)
  }

  private put(name: string, text: string | number): void {
    this.root.querySelector(`[data-fact="${name}"]`)!.textContent = String(text)
  }

  /** The numbers have come. */
  fill(facts: Facts): void {
    this.facts = facts
    this.year = 0
    for (const name of ['places', 'hurt', 'of'] as const) this.put(name, facts[name])
    this.date(START.year)
  }

  private date(year: number): void {
    if (!this.facts || year === this.year) return
    const { good, part } = this.facts.vietnam((this.year = year))
    this.put('year', year)
    this.put('good', `${good}, ${part}`)
  }

  /** Moves the words to their place; true at the end, where the story is the map already. */
  show(p: number, year: number): boolean {
    for (const { cue, line } of this.rows) {
      line.style.setProperty('--in', String(cue.in ? part(p, cue.in) : 1))
      line.style.setProperty('--out', String(cue.out ? part(p, cue.out) : 0))
      line.classList.toggle('off', shown(cue, p) <= 0)
    }
    this.date(year)
    const end = part(p, SOURCES)
    this.sources.style.opacity = String(end)
    this.sources.inert = this.way.inert = end < 1
    const html = document.documentElement
    html.toggleAttribute('data-end', end === 1)
    html.style.setProperty('--begun', String(part(p, [0.75, 1])))
    html.style.setProperty('--dusk', String(1 - part(p / FLIGHT, [0.36, 0.5])))
    return end === 1
  }
}
