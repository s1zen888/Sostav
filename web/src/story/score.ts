import type { Direction } from '../data/load'
import { closeUp } from '../shot/camera'
import { track } from '../shot/track'
import { START, type What } from '../state/state'
import type { View } from '../view/view'

/** Screens the reader scrolls from the first picture to the last. */
export const LENGTH = 16
/** The flight from one barrel to the whole planet takes the first of them. */
export const FLIGHT = 6
export const FIRST_YEAR = 1995

/** The seven scenes in screens; `rest` is the moment that stands for a scene when nothing may move. */
export const SCENES: readonly { from: number; to: number; rest: number }[] = [
  { from: 0, to: 0.9, rest: 0.4 },
  { from: 0.9, to: 3.6, rest: 2.95 },
  { from: 3.6, to: 6, rest: 6 },
  { from: 6, to: 9.5, rest: 9.3 },
  { from: 9.5, to: 12, rest: 11.5 },
  { from: 12, to: 14.5, rest: 14 },
  { from: 14.5, to: LENGTH, rest: LENGTH },
]

/** Where the story stands for a reader who has asked for less motion: one picture for every scene, and two years of Vietnam. */
export function stillAt(p: number): number {
  const scene = SCENES.findIndex((s) => p < s.to)
  if (scene < 0) return LENGTH
  return scene === 3 && p < 8.2 ? 7.65 : SCENES[scene]!.rest
}

export type Star = 'AGO' | 'VNM' | 'JPN' | 'CHN'
export interface Place { lon: number; lat: number; box: readonly [number, number] }
export type Places = Record<Star, Place>
/** What the planet shows, or a country that does not follow the planet. */
export interface Goods { year: number; direction: Direction; what: What | null }
/** `rise` runs along the line of the flight: 0.5 = up, 0.74 = landed. */
export interface Up { country: string; rise: number; own: { year: number; direction: Direction } | null }

/** One picture of the story: the same place in the page always gives the same one. */
export interface Moment {
  /** 1 … 7 */
  scene: number
  view: View & { /** degrees the camera stands lower than usual */ low: number }
  up: readonly Up[]
  goods: Goods
  /** the year the words name */
  year: number
  /** goods are on their way from Vietnam to Japan */
  stream: boolean
  /** they have reached Japan */
  arrived: boolean
}

const UP = 0.5
const LANDED = 0.74
/** China stands a little lower in the picture, so that the south is seen as well. */
const NORTHERNMOST = 30

const vietnam = track([[7, LANDED], [7.6, UP], [10.5, UP], [10.9, LANDED]])
const japan = track([[10.5, LANDED], [11.1, UP], [12.9, UP], [13.4, LANDED]])
const height = track([[6.5, 1], [7.6, UP], [12.4, UP], [13.4, 1]])
const low = track([[9.8, 0], [10.4, 20], [10.7, 20], [11.4, 0]])
const turnToVietnam = track([[FLIGHT, 0], [7.6, 1]])
const alongTheGoods = track([[9.9, 0], [11.2, 1]])
const backToChina = track([[12.4, 0], [13.4, 1]])

const now: Goods = { year: START.year, direction: START.direction, what: null }

/** Thirty years of Vietnam. */
const yearAt = (p: number): number => (p < 6.5 || p >= 9.1 ? START.year : FIRST_YEAR + Math.min(29, Math.max(0, Math.floor(((p - 7.7) / 1.4) * 30))))

/**
 * The planet is out of sight while the years of Vietnam go by, so it waits at the first of them.
 * It turns to that year at 6.5, between the words of two scenes: together with the new words it took 70 ms.
 */
function goodsAt(p: number): Goods {
  if (p < 6.5 || p >= SCENES[6]!.from) return now
  if (p < 9.1) return { ...now, year: FIRST_YEAR }
  if (p < 10.2) return now
  return { ...now, direction: 'buys', what: p < SCENES[5]!.from ? null : { who: 'CHN' } }
}

/** The picture at `p` screens from the top. */
export function moment(p: number, { AGO, VNM, JPN, CHN }: Places, aspect: number): Moment {
  const scene = SCENES.findIndex((s) => p < s.to) + 1 || SCENES.length
  const goods = goodsAt(p)
  const year = yearAt(p)
  if (p <= FLIGHT) {
    const u = p / FLIGHT
    return { scene: Math.min(3, scene), view: { lon: AGO.lon, lat: AGO.lat, u, zoom: 1, low: 0 }, up: [{ country: 'AGO', rise: u, own: null }], goods, year, stream: false, arrived: false }
  }
  const [a, b, c] = [turnToVietnam(p), alongTheGoods(p), backToChina(p)]
  const way = (of: (at: Place) => number, last: number) => of(AGO) + (of(VNM) - of(AGO)) * a + (of(JPN) - of(VNM)) * b + (last - of(JPN)) * c
  const [near, nearer] = [closeUp(VNM.box, aspect), closeUp(JPN.box, aspect)]
  const down = 2 * (1 - height(p)) // 0 = over the whole planet, 1 = over a country
  const up: Up[] = []
  if (vietnam(p) < LANDED) up.push({ country: 'VNM', rise: vietnam(p), own: { year, direction: 'sells' } })
  if (japan(p) < LANDED) up.push({ country: 'JPN', rise: japan(p), own: { year: START.year, direction: 'buys' } })
  return {
    scene,
    view: {
      lon: way((at) => at.lon, CHN.lon), lat: way((at) => at.lat, Math.min(NORTHERNMOST, CHN.lat)),
      u: height(p), zoom: 1 + (near + (nearer - near) * b - 1) * down, low: low(p),
    },
    up, goods, year, stream: p >= SCENES[4]!.from && p < SCENES[4]!.to, arrived: p >= 11.2,
  }
}
