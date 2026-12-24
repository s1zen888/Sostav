import { expect, test, type Page } from '@playwright/test'

interface Live { rig: { country: number; items: unknown[]; focus: number | null; turnover: { to: Uint8Array }; slab: { instanceMatrix: { array: Float32Array } }; object: { matrix: { elements: number[] } }; busy(now: number): boolean }; leaving: boolean; rise: { resting: boolean }; seat: { amount: { resting: boolean; value: number }; x: { resting: boolean } } }
interface Hook {
  sostav: {
    renderer: { info: { memory: { geometries: number; textures: number } } }
    store: { set(patch: object): void; get(): { country: string | null; versus: string | null; year: number } }
    world: { now: number; live: Live[]; pilot: { resting: boolean }; kit: { meta: { countries: { iso3: string }[]; groups: { id: string }[] } }; hit(x: number, y: number): { kind: string; country: number; group: number } | null }
  }
}
declare const window: Window & Hook

async function open(page: Page, query: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`/?${query}`)
  await page.waitForSelector('html[data-ready][data-fine]', { timeout: 25_000, state: 'attached' })
}
const set = (page: Page, patch: object) => page.evaluate((p) => window.sostav.store.set(p), patch)
const rest = (page: Page, countries: number) =>
  page.waitForFunction((n) => {
    const { world } = window.sostav
    return world.live.length === n && world.pilot.resting && world.live.every((l) => !l.leaving && l.rise.resting && l.seat.amount.resting && l.seat.x.resting && !l.rig.busy(world.now))
  }, countries, { timeout: 12_000 })
/** Codes of the raised countries and how many places each has. */
const raised = (page: Page) => page.evaluate(() => {
  const { live, kit } = window.sostav.world
  return Object.fromEntries(live.filter((l) => !l.leaving).map((l) => [kit.meta.countries[l.rig.country]!.iso3, l.rig.items.length]))
})
/** The goods of every raised country, one text each. */
const goods = (page: Page) => page.evaluate(() => window.sostav.world.live.map((l) => l.rig.turnover.to.join()))
const words = (page: Page) => page.locator('.compare')

for (const gl of ['', '&gl=webgl'])
  test(`two countries stand side by side, a thousand items each${gl && ' (WebGL)'}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await open(page, `c=UZB${gl}`)
    await page.getByRole('button', { name: 'Сравнить с…' }).click()
    await page.keyboard.type('каза')
    await page.keyboard.press('Enter')
    await rest(page, 2)
    expect(await raised(page)).toEqual({ UZB: 1000, KAZ: 1000 })
    expect(new URL(page.url()).searchParams.get('v')).toBe('KAZ')
    // One on each half of the screen.
    const halves = await page.evaluate(() => {
      const { world } = window.sostav
      const seen: Record<string, [number, number]> = {}
      for (let x = 10; x < innerWidth; x += 10) for (let y = 100; y < innerHeight - 100; y += 10) {
        const at = world.hit(x, y)
        if (at) {
          const iso3 = world.kit.meta.countries[at.country]!.iso3
          const [a, b] = seen[iso3] ?? [Infinity, -Infinity]
          seen[iso3] = [Math.min(a, x), Math.max(b, x)]
        }
      }
      return seen
    })
    expect(halves.UZB![1]).toBeLessThan(640)
    expect(halves.KAZ![0]).toBeGreaterThan(640)
    expect(halves.UZB![1] - halves.UZB![0]).toBeGreaterThan(250)
    for (const name of ['Узбекистан', 'Казахстан']) await expect(page.getByRole('heading', { name })).toBeVisible()
    await expect(words(page)).toContainText('Продаёт на')
    expect(errors).toEqual([])
  })

test('a link opens the finished comparison', async ({ page }) => {
  await open(page, 'c=CHL&v=VNM&y=2010')
  expect(await page.evaluate(() => window.sostav.world.live.every((l) => l.rise.resting && l.seat.amount.value === 1))).toBe(true)
  expect(await raised(page)).toEqual({ CHL: 1000, VNM: 1000 })
})

test('another second country in mid-flight: nothing jumps', async ({ page }) => {
  await open(page, 'c=UZB&v=KAZ')
  const jumps = await page.evaluate(async () => {
    const { store, world } = window.sostav
    /** Where items stand over the planet, for every raised country. */
    const places = () => new Map(world.live.map((l) => {
      const m = l.rig.object.matrix.elements
      const a = l.rig.slab.instanceMatrix.array
      return [l.rig.country, [0, 300, 600, 999].map((n) => {
        const [x, y, z] = [a[n * 16 + 12]!, a[n * 16 + 13]!, a[n * 16 + 14]!]
        return [0, 1, 2].map((r) => m[r]! * x + m[4 + r]! * y + m[8 + r]! * z)
      })]
    }))
    const wanted: [number, string][] = [[0, 'CHL'], [350, 'VNM'], [700, 'KAZ'], [800, 'RUS']]
    const from = performance.now()
    let before = places()
    let time = from
    /** speeds of every item, frame after frame, units per millisecond */
    const speeds = new Map<string, number[]>()
    while (performance.now() - from < 2600) {
      while (wanted[0] && performance.now() - from > wanted[0][0]) store.set({ versus: wanted.shift()![1] })
      await new Promise(requestAnimationFrame)
      const now = places()
      const dt = Math.max(8, performance.now() - time)
      time = performance.now()
      for (const [c, list] of now) list.forEach((p, k) => {
        const last = before.get(c)?.[k]
        const key = `${c} ${k}`
        if (!last) speeds.delete(key) // it has just come
        else speeds.set(key, [...(speeds.get(key) ?? []), Math.hypot(...p.map((v, r) => v - last[r]!)) / dt])
      })
      before = now
    }
    // A jump is one frame much faster than the frames before and after it.
    return [...speeds].flatMap(([key, v]) => v.flatMap((x, n) => (n && n < v.length - 1 && x > 0.15 + 2.5 * Math.max(v[n - 1]!, v[n + 1]!) ? [`${key}: ${v.slice(n - 1, n + 2).map((y) => y.toFixed(2))}`] : [])))
  })
  expect(jumps).toEqual([])
  await rest(page, 2)
  expect(await raised(page)).toEqual({ UZB: 1000, RUS: 1000 })
})

test('the year and the direction change both', async ({ page }) => {
  await open(page, 'c=UZB&v=KAZ')
  const before = await goods(page)
  await set(page, { year: 2000 })
  await expect.poll(async () => (await goods(page)).filter((g, k) => g !== before[k]).length).toBe(2)
  const then = await goods(page)
  await page.getByRole('button', { name: 'Покупает' }).click()
  await expect.poll(async () => (await goods(page)).filter((g, k) => g !== then[k]).length).toBe(2)
  await expect(words(page)).toContainText('Покупает на')
})

test('twenty other pairs take no more memory', async ({ page }) => {
  await open(page, 'c=UZB&v=KAZ')
  const memory = () => page.evaluate(() => ({ ...window.sostav.renderer.info.memory }))
  const codes = ['CHL', 'VNM', 'RUS', 'SGP', 'DEU', 'BRA', 'EGY', 'IND', 'NOR', 'PER']
  const round = async () => {
    for (const versus of codes) {
      await set(page, { versus })
      await page.waitForTimeout(200)
    }
    await rest(page, 2)
  }
  await round()
  const first = await memory()
  await round()
  const second = await memory()
  expect(second.geometries).toBe(first.geometries)
  expect(second.textures).toBe(first.textures)
})

test('"back" leads through the comparisons, "close" to the first country', async ({ page }) => {
  await open(page, 'c=UZB')
  await set(page, { versus: 'KAZ' })
  await set(page, { versus: 'CHL' })
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Казахстан' })).toBeVisible()
  await page.getByRole('button', { name: 'Закрыть сравнение' }).click()
  await rest(page, 1)
  expect(await raised(page)).toEqual({ UZB: 1000 })
  await expect(page.locator('.about')).toContainText('Главные покупатели')
})

test('the goods under the pointer rise in both, and both shares are named', async ({ page }) => {
  await open(page, 'c=UZB&v=KAZ')
  await rest(page, 2)
  const at = await page.evaluate(() => {
    const { world } = window.sostav
    const gold = world.kit.meta.groups.findIndex((g) => g.id === 'gold')
    for (let x = 60; x < 600; x += 6) for (let y = 150; y < 520; y += 6) {
      const hit = world.hit(x, y)
      if (hit?.kind === 'item' && hit.group === gold) return [x, y] as const
    }
    return null
  })
  expect(at).not.toBeNull()
  await page.mouse.move(...at!)
  await expect.poll(() => page.evaluate(() => new Set(window.sostav.world.live.map((l) => l.rig.focus)).size)).toBe(1)
  await expect(words(page).getByText(/^Золото/)).toHaveCount(2)
  await expect(words(page)).toContainText(/Золото и драгоценности, \d+(,\d)?%[\s\S]*Золото и драгоценности, /)
})

test('either country can be exchanged by its name; the search leaves the comparison', async ({ page }) => {
  await open(page, 'c=UZB&v=KAZ')
  await page.getByRole('button', { name: 'Другая страна вместо: Узбекистан' }).click()
  await page.keyboard.type('чили')
  await page.keyboard.press('Enter')
  await rest(page, 2)
  expect(await raised(page)).toEqual({ CHL: 1000, KAZ: 1000 })
  await page.getByRole('button', { name: 'Поиск страны' }).click()
  await page.keyboard.type('перу')
  await page.keyboard.press('Enter')
  await rest(page, 1)
  expect(await raised(page)).toEqual({ PER: 1000 })
})

test('a second country that did not load leaves the first one', async ({ page }) => {
  await open(page, 'c=UZB')
  await page.route('**/data/slots/FRA.bin', (r) => r.abort())
  await set(page, { versus: 'FRA' })
  await expect(page.locator('.ui')).toContainText('Данные не загрузились')
  await rest(page, 1)
  expect(await raised(page)).toEqual({ UZB: 1000 })
  await page.unroute('**/data/slots/FRA.bin')
  await page.getByRole('button', { name: 'Повторить' }).click()
  await rest(page, 2)
  expect(await raised(page)).toEqual({ UZB: 1000, FRA: 1000 })
})

for (const [width, height] of [[1280, 720], [1024, 768], [1366, 620], [960, 540], [844, 390], [390, 844]] as const)
  test(`names and numbers of two countries have room on ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    for (const query of ['c=UZB&v=KAZ', 'c=ARE&v=PNG', 'c=RUS&v=SGP']) {
      await open(page, query)
      const boxes = await page.evaluate(() => ['.ui header', '.compare .one:nth-child(1)', '.compare .one:nth-child(2)', '.ui footer'].map((s) => {
        const b = document.querySelector(s)!.getBoundingClientRect()
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }
      }))
      const inside = await page.evaluate(() => {
        const { world } = window.sostav
        return [...document.querySelectorAll('.compare h2, .compare p')].filter((e) => {
          const b = e.getBoundingClientRect()
          for (let x = b.left + 4; x < b.right; x += 8) for (let y = b.top + 4; y < b.bottom; y += 6) if (world.hit(x, y)) return true
          return false
        }).map((e) => e.textContent)
      })
      expect(inside, `${query}: words over the land`).toEqual([])
      expect(boxes[1]!.top).toBeGreaterThanOrEqual(boxes[0]!.bottom - 2)
      expect(boxes[2]!.bottom).toBeLessThanOrEqual(boxes[3]!.top)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
  })

test('nothing darkens the picture while a comparison opens', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 620 })
  await open(page, 'c=UZB')
  await rest(page, 1)
  const most = await page.evaluate(async () => {
    const { store, world } = window.sostav as unknown as { store: { set(p: object): void }; world: { crowded: number } }
    let most = 0
    store.set({ versus: 'KAZ' })
    for (const end = performance.now() + 1500; performance.now() < end; ) {
      await new Promise(requestAnimationFrame)
      most = Math.max(most, world.crowded)
    }
    return most
  })
  expect(most).toBeLessThan(0.1)
})

test('a window that turns while a comparison opens gets the closeness of its new shape', async ({ page }) => {
  await open(page, 'c=UZB')
  await rest(page, 1)
  await set(page, { versus: 'KAZ' })
  await page.waitForTimeout(400)
  await page.setViewportSize({ width: 390, height: 844 })
  await rest(page, 2)
  const { zoom, wanted } = await page.evaluate(() => {
    const world = window.sostav.world as unknown as { pilot: { view: { zoom: number } }; pair: { zoom: number } }
    return { zoom: world.pilot.view.zoom, wanted: world.pair.zoom }
  })
  expect(zoom).toBeCloseTo(wanted, 3)
})

test('pointing at the bare land of a country without data breaks nothing', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await open(page, 'c=ISR&v=PSE&y=1995')
  await rest(page, 2)
  const at = await page.evaluate(() => {
    const { world } = window.sostav
    for (let x = 700; x < 1250; x += 6) for (let y = 150; y < 560; y += 6) if (world.hit(x, y)?.group === 255) return [x, y] as const
    return null
  })
  expect(at).not.toBeNull()
  await page.mouse.move(...at!)
  await page.waitForTimeout(500)
  await expect(page.getByRole('heading', { name: 'Палестина' })).toBeVisible()
  await expect(words(page)).toContainText('Нет данных')
  expect(errors).toEqual([])
})
