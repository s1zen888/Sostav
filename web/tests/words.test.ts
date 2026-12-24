import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { Meta } from '../src/data/load'
import { facts, find, fitName, list, mainGood, money, nameOf, share } from '../src/ui/words'

const meta = JSON.parse(readFileSync('public/data/meta.json', 'utf8')) as Meta
const by = (iso3: string) => meta.countries.find((c) => c.iso3 === iso3 && c.slot)!
const names = (q: string) => find(q, meta.countries).map((c) => c.iso3)
const plain = (s: string) => s.replaceAll('\u00a0', ' ')

test('sums are written the way people say them', () => {
  const cases: [number, string][] = [
    [22_914, '22,9 млрд $'], [480.4, '480 млн $'], [0.4, 'меньше 1 млн $'], [0, '0 $'], [1, '1 млн $'], [999.4, '999 млн $'], [999.7, '1 млрд $'],
    [1000, '1 млрд $'], [152_300, '152 млрд $'], [999_600, '1 трлн $'], [3_576_000, '3,6 трлн $'],
  ]
  for (const [x, words] of cases) expect(plain(money(x))).toBe(words)
})

test('shares', () => {
  expect([0.431, 1, 0.9999, 0.001, 0.0004, 0, 0.05].map(share)).toEqual(['43,1%', '100%', '100%', '0,1%', 'меньше 0,1%', '0%', '5%'])
})

test('a country is found by any of its names', () => {
  expect(names('узб')[0]).toBe('UZB')
  expect(names('uzb')[0]).toBe('UZB')
  expect(names('кот')[0]).toBe('CIV')
  expect(names('Китай')[0]).toBe('CHN')
  expect(names('юар')[0]).toBe('ZAF')
  expect(names('сша')[0]).toBe('USA')
  expect(names('берег слоновой')[0]).toBe('CIV')
  expect(names('ivory')[0]).toBe('CIV')
  expect(names('ЁЁЁ')).toEqual([])
  expect(names('')).toEqual([])
  expect(names('   ')).toEqual([])
})

test('every country that can be raised is found by its own name', () => {
  for (const c of meta.countries.filter((x) => x.slot)) expect(names(nameOf(c))[0]).toBe(c.iso3)
})

test('the largest group is named, "everything else" is not', () => {
  const values = meta.groups.map(() => 1)
  values[21] = 50
  values[2] = 20
  expect(mainGood(values, meta)).toEqual({ group: 2, part: 20 / 90 })
  expect(mainGood(meta.groups.map(() => 0), meta)).toBeNull()
})

test('common records are explained, and an empty year is not hidden', () => {
  const values = meta.groups.map((_, k) => (k === 16 ? 900 : 10))
  const f = facts(meta, by('BEL'), values, [], 'sells', 1996)
  expect(plain(f.note)).toBe('В 1996 году данные общие: Бельгия и Люксембург')
  expect(plain(f.sum)).toBe('Продаёт на 1,1 млрд $')
  expect(facts(meta, by('BEL'), values, [], 'sells', 1999).note).toBe('')
  expect(plain(facts(meta, by('AGO'), meta.groups.map(() => 0), [], 'buys', 1996).sum)).toBe('Нет данных за 1996 год')
  expect(facts(meta, by('TWN'), values, [], 'buys', 2024).note).toBe('По коду «Прочая Азия»')
})

test('lists read like speech', () => {
  expect([list([]), list(['А']), list(['А', 'Б']), list(['А', 'Б', 'В'])]).toEqual(['', 'А', 'А и Б', 'А, Б и В'])
})

test('long names take two lines and never leave their box', () => {
  const measure = (s: string) => s.length * 0.36
  const box = { width: 600, height: 300, largest: 200 }
  for (const c of meta.countries.filter((x) => x.slot)) {
    const { lines, size } = fitName(nameOf(c), measure, box)
    expect(lines.length).toBeLessThanOrEqual(2)
    expect(lines.join(' ')).toBe(nameOf(c))
    expect(Math.max(...lines.map(measure)) * size).toBeLessThanOrEqual(600.001)
    expect(lines.length * 0.84 * size).toBeLessThanOrEqual(300.001)
  }
  expect(fitName('Что продают страны', measure, { width: 900, height: 300, largest: 200 }).lines).toEqual(['Что продают', 'страны'])
  expect(fitName('Чили', measure, box)).toEqual({ lines: ['Чили'], size: 200 })
  expect(fitName('Центральноафриканская Республика', measure, box).lines).toHaveLength(2)
})
