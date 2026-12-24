import type { Composition, Country, Direction, Meta, Partner } from '../data/load'
import type { What } from '../state/state'
import type { Outcome } from '../what/reckon'
import { missing } from '../what/results'

const NBSP = '\u00a0'
const number = (x: number, digits: number) => x.toLocaleString('ru-RU', { maximumFractionDigits: digits }).replace(/\s/g, NBSP)

/** A sum given in millions of dollars. */
export function money(millions: number): string {
  if (!(millions > 0)) return `0${NBSP}$`
  if (millions < 1) return `меньше 1${NBSP}млн${NBSP}$`
  const units = [[1, 'млн'], [1e3, 'млрд'], [1e6, 'трлн']] as const
  for (const [size, unit] of units) {
    const x = millions / size
    const shown = unit === 'млн' || x >= 100 ? Math.round(x) : Math.round(x * 10) / 10
    if (shown < 1000 || unit === 'трлн') return `${number(shown, 1)}${NBSP}${unit}${NBSP}$`
  }
  return ''
}

/** A part of the whole, 0 … 1. */
export function share(x: number): string {
  if (x <= 0) return '0%'
  return x < 0.001 ? 'меньше 0,1%' : `${number(Math.min(1, x) * 100, 1)}%`
}

/** Names people use instead of the official ones. */
const SHORT: Record<string, string> = {
  CHN: 'Китай', KOR: 'Южная Корея', COD: 'ДР Конго', COG: 'Республика Конго', ATF: 'Южные земли Франции', IOT: 'Британские острова в Индийском океане',
}
const ALSO: Record<string, string> = {
  USA: 'США Америка', GBR: 'Англия Британия Соединенное Королевство', ARE: 'ОАЭ Эмираты', CAF: 'ЦАР', COD: 'Заир Киншаса', COG: 'Браззавиль',
  KOR: 'Южная Корея', PRK: 'Северная Корея КНДР', MMR: 'Бирма', SWZ: 'Свазиленд', NLD: 'Голландия', BLR: 'Беларусь', MDA: 'Молдова',
  KGZ: 'Кыргызстан', TKM: 'Туркменистан', CIV: 'Берег Слоновой Кости', CZE: 'Чешская Республика', ZAF: 'ЮАР', CHN: 'КНР', TWN: 'Прочая Азия', CPV: 'Острова Зеленого Мыса',
}

export const nameOf = (c: Country): string => SHORT[c.iso3] ?? c.ru

const plain = (s: string) => s.toLowerCase().replaceAll('ё', 'е').normalize('NFD').replace(/(?<=[a-z])\p{M}+/gu, '').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Countries that can be raised, the best match first. */
export function find(query: string, countries: readonly Country[]): Country[] {
  const q = plain(query)
  if (!q) return []
  const rank = (c: Country): number => {
    const names = [nameOf(c), c.ru, c.en, c.iso3, ALSO[c.iso3] ?? ''].map(plain)
    if (names[0] === q) return 0
    if (names[0]!.startsWith(q)) return 1
    if (names.some((n) => n.startsWith(q))) return 2
    if (names.some((n) => n.includes(` ${q}`))) return 3
    return q.length > 2 && names.some((n) => n.includes(q)) ? 4 : Infinity
  }
  return countries
    .filter((c) => c.slot)
    .map((c) => ({ c, r: rank(c) }))
    .filter((x) => x.r < Infinity)
    .sort((a, b) => a.r - b.r || nameOf(a.c).localeCompare(nameOf(b.c), 'ru'))
    .map((x) => x.c)
}

export const NO_SUCH = 'Такой страны нет. Проверьте название.'
const ROOM = 8

/** Countries for a list to choose from; with nothing typed, the largest traders. */
export function countryOptions(query: string, meta: Meta, biggest: Composition | null): { id: string; label: string }[] {
  const sum = (n: number) => biggest?.of(n).reduce((a, b) => a + b, 0) ?? 0
  const found = query ? find(query, meta.countries) : biggest ? meta.countries.map((c, n) => ({ c, v: c.slot ? sum(n) : 0 })).sort((a, b) => b.v - a.v).map((x) => x.c) : []
  return found.slice(0, ROOM).map((c) => ({ id: c.iso3, label: nameOf(c) }))
}

export function groupOptions(query: string, meta: Meta): { id: string; label: string }[] {
  const q = plain(query)
  return meta.groups.filter((g) => [g.ru, g.en].some((n) => ` ${plain(n)}`.includes(` ${q}`))).map((g) => ({ id: g.id, label: g.ru }))
}

/** The question as a headline. The names stay as they are: 221 of them have no other form here. */
export function titleOf(what: What, meta: Meta): string {
  const name = (iso3: string) => nameOf(meta.countries.find((c) => c.iso3 === iso3 && c.slot)!)
  if (what.with) return `Минус торговля ${name(what.who)} — ${name(what.with)}`
  return what.group ? `Минус ${name(what.who)}: ${lower(meta.groups.find((g) => g.id === what.group)!.ru)}` : `Минус ${name(what.who)}`
}

/** What always stands beside an answer. */
export const caution = (spare: number): string =>
  `Это первый удар, а не прогноз. Цены, запасы, новые поставщики и политика не учтены. Замена в${NBSP}${spare}% — допущение.`

/** What one country feels: what does not arrive, what of it cannot be replaced, which goods these are, which buyers it loses. */
export function lossOf(outcome: Outcome, who: number, meta: Meta): { lost: string; short: string; goods: string; market: string } {
  const goods = missing(outcome, who, 3).map(({ group, part }) => `${lower(meta.groups[group]!.ru)}, ${share(part)}`)
  const market = outcome.market[who]!
  return {
    lost: share(outcome.lost[who]!), short: share(outcome.short[who]!),
    goods: goods.length ? `Не хватит: ${goods.join('; ')}` : '', market: market >= 0.0005 ? share(market) : '',
  }
}

export const list = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} и ${names.at(-1)}`)

/** The largest group of goods; "everything else" is named only when there is nothing besides it. */
export function mainGood(values: readonly number[], meta: Meta): { group: number; part: number } | null {
  const total = values.reduce((a, b) => a + b, 0)
  if (!(total > 0)) return null
  const rest = meta.groups.findIndex((g) => g.id === 'other')
  const named = values.reduce((best, v, k) => (k !== rest && v > (values[best] ?? 0) ? k : best), -1)
  const group = named < 0 ? rest : named
  return { group, part: values[group]! / total }
}

export interface Facts {
  sum: string
  goods: string
  partners: string
  /** what has to be said about these numbers */
  note: string
}

const VERB = { sells: 'Продаёт', buys: 'Покупает' } as const

/** Lines under the name of a country. */
export function facts(meta: Meta, country: Country, values: readonly number[], partners: readonly Partner[], direction: Direction, year: number): Facts {
  const main = mainGood(values, meta)
  const { shared } = country
  const note = [
    shared && year <= shared.until && `В${NBSP}${year}${NBSP}году данные общие: ${list(shared.with.map((iso) => nameOf(meta.countries.find((c) => c.iso3 === iso && c.slot) ?? country)))}`,
    country.iso3 === 'TWN' && 'По коду «Прочая Азия»',
  ].filter(Boolean).join('. ')
  if (!main) return { sum: `Нет данных за ${year}${NBSP}год`, goods: '', partners: '', note }
  const names = partners.slice(0, 3).map((p) => nameOf(meta.countries[p.who]!))
  return {
    sum: `${VERB[direction]} на${NBSP}${money(values.reduce((a, b) => a + b, 0))}`,
    goods: `Больше всего: ${lower(meta.groups[main.group]!.ru)}, ${share(main.part)}`,
    partners: names.length ? `Главные ${direction === 'sells' ? 'покупатели' : 'продавцы'}: ${list(names)}` : '',
    note,
  }
}

export const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)

/**
 * The largest size at which a name fits into a box in one or two lines.
 * `measure` gives the width of a text at size 1, `leading` is the height of a line at size 1.
 */
export function fitName(name: string, measure: (s: string) => number, box: { width: number; height: number; largest: number }, leading = 0.84): { lines: string[]; size: number } {
  const words = name.split(' ')
  const ways = [[name], ...words.slice(1).map((_, k) => [words.slice(0, k + 1).join(' '), words.slice(k + 1).join(' ')])]
  let best = { lines: [name], size: 0, longest: Infinity }
  for (const lines of ways) {
    const longest = Math.max(...lines.map(measure))
    const size = Math.min(box.largest, box.width / longest, box.height / (lines.length * leading))
    // Among equal sizes the more even pair of lines wins.
    if (size > best.size * 1.02 || (size >= best.size && lines.length === best.lines.length && longest < best.longest)) best = { lines, size, longest }
  }
  return { lines: best.lines, size: best.size }
}
