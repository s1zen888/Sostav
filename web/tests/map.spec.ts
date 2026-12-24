import { expect, test, type Page } from '@playwright/test'
import { compare } from './compare'

interface Hook {
  sostav: {
    renderer: { info: { memory: { geometries: number; textures: number } } }
    store: { set(patch: object): void; get(): { country: string | null; year: number } }
    world: {
      pilot: { resting: boolean; view: { lon: number; lat: number; u: number; zoom: number } }
      live: { rig: { country: number; busy(now: number): boolean }; leaving: boolean; rise: { value: number; resting: boolean } }[]
      flows: { next: unknown; level: { resting: boolean } }
      camera: { position: { toArray(): number[] } }
      globe: { matrix: { elements: number[] } }
    }
  }
}
declare const window: Window & Hook

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/?${query}`)
  await page.waitForSelector('html[data-ready][data-fine]', { timeout: 25_000, state: 'attached' })
}

const rest = (page: Page) =>
  page.waitForFunction(() => {
    const { world } = window.sostav
    return world.pilot.resting && !world.flows.next && world.flows.level.resting && world.live.every((l) => l.rise.resting && !l.leaving)
  }, undefined, { timeout: 8000 })

test('forty countries later the memory is the same', async ({ page }) => {
  await open(page, 'c=AGO')
  const list = 'FRA BRA CHN USA AUS ZAF IND JPN CHL EGY DEU MEX KEN VNM PER TUR NGA IDN CAN ESP POL ARG SAU THA GHA SWE ITA COL MAR PAK NOR IRN PHL UKR ETH GBR MYS KAZ DZA RUS'.split(' ')
  const memory = async () => {
    await rest(page)
    return page.evaluate(() => ({ geometries: window.sostav.renderer.info.memory.geometries, textures: window.sostav.renderer.info.memory.textures }))
  }
  let early = { geometries: 0, textures: 0 }
  for (const [n, country] of list.entries()) {
    await page.evaluate((c) => window.sostav.store.set({ country: c }), country)
    // Every third choice cuts the flight before it short.
    await page.waitForTimeout(n % 3 ? 350 : 120)
    if (n === 4) early = await memory()
  }
  // A model reaches the card when it is first in sight, so a few may still come; a leak would leave one for every country.
  const late = await memory()
  expect(late.textures).toBe(early.textures)
  expect(late.geometries - early.geometries).toBeLessThanOrEqual(5)
  expect(await page.evaluate(() => window.sostav.world.live.length)).toBe(1)
})

test('choosing another country in flight does not jump', async ({ page }) => {
  await open(page, 'c=AGO')
  const steps = await page.evaluate(async () => {
    const { world, store } = window.sostav
    // Where the camera is as seen from the ground, in planet radii, so a turn of the planet counts too.
    const at = () => {
      const [x, y, z] = world.camera.position.toArray() as [number, number, number]
      const m = world.globe.matrix.elements as number[]
      return [0, 4, 8].map((k) => (m[k]! * x + m[k + 1]! * y + m[k + 2]! * z) / 100)
    }
    const way: { t: number; p: number[] }[] = []
    const begin = performance.now()
    store.set({ country: 'BRA' })
    let turned = false
    for (let t = 0; t < 2600; t = performance.now() - begin) {
      const now = await new Promise<number>(requestAnimationFrame)
      way.push({ t: now, p: at() })
      if (t > 450 && !turned) {
        turned = true
        store.set({ country: 'JPN' })
      }
    }
    // The speed between neighbouring frames, so an uneven frame rate does not count as a jump.
    return way.slice(1).map((s, k) => Math.hypot(...s.p.map((v, i) => v - way[k]!.p[i]!)) / Math.max(4, s.t - way[k]!.t))
  })
  const top = Math.max(...steps)
  expect(top).toBeGreaterThan(0)
  for (let k = 3; k < steps.length - 3; k++) {
    const around = [...steps.slice(k - 3, k), ...steps.slice(k + 1, k + 4)].reduce((a, b) => a + b, 0) / 6
    expect(steps[k], `frame ${k} of ${steps.length}`).toBeLessThan(3 * around + top * 0.05)
  }
})

test('years pulled back and forth end in the same picture', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }) // the goods on their way stand still
  await open(page, 'c=VNM')
  await page.addStyleTag({ content: '#ui{display:none}' }) // the picture is the scene, the words have tests of their own
  const still = async () => {
    await rest(page)
    await page.waitForTimeout(2300)
    return (await page.screenshot()).toString('base64')
  }
  const before = await still()
  for (const year of [2010, 1995, 2003, 2020, 1999, 2012, 2024]) {
    await page.evaluate((y) => window.sostav.store.set({ year: y }), year)
    await page.waitForTimeout(170)
  }
  expect((await still()) === before).toBe(true)
})

test('a broken link opens the planet of 2024', async ({ page }) => {
  await open(page, 'c=ZZZ&y=1800')
  const s = await page.evaluate(() => ({ ...window.sostav.store.get(), u: window.sostav.world.pilot.view.u }))
  expect(s).toMatchObject({ country: null, year: 2024, u: 1 })
})

test('a click on the land raises that country', async ({ page }) => {
  await open(page, 'y=2024')
  const planet = await page.evaluate(() => window.sostav.world.pilot.view)
  expect(planet.u).toBe(1)
  // The opening view looks at Angola, which stands in the middle of the shifted picture.
  await page.mouse.click(1280 * (0.5 + 0.215), 360)
  await rest(page)
  expect(await page.evaluate(() => window.sostav.store.get().country)).not.toBeNull()
  expect(await page.evaluate(() => window.sostav.world.pilot.view.u)).toBeCloseTo(0.5, 2)
  expect(new URL(page.url()).searchParams.get('c')).toMatch(/^[A-Z]{3}$/)
  await page.goBack()
  await rest(page)
  expect(await page.evaluate(() => window.sostav.world.pilot.view.u)).toBeCloseTo(1, 2)
})

const toTheEnd = async (page: Page) => {
  await page.waitForSelector('html[data-supplied]', { state: 'attached', timeout: 25_000 })
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  await expect.poll(async () => Number(await page.locator('html').getAttribute('data-p')), { timeout: 10_000 }).toBe(16)
  await page.waitForTimeout(2500) // the goods of the last scene settle
}
const mode = (page: Page) => page.locator('html').getAttribute('data-mode')

test('the map starts exactly where the story ends', async ({ page }) => {
  await open(page, 'q=3')
  await toTheEnd(page)
  await page.addStyleTag({ content: '#ui, #story, #cover { visibility: hidden !important }' })
  const picture = async () => (await page.screenshot()).toString('base64')
  const story = await picture()
  await page.evaluate(() => window.sostav.store.set({ mode: 'map' }))
  await page.evaluate(() => new Promise(requestAnimationFrame))
  const first = await picture()
  await page.waitForTimeout(1500)
  const later = await picture()
  expect(await mode(page)).toBe('map')
  expect((await compare(page, story, first)).apart).toBeLessThan(0.005)
  expect((await compare(page, story, later)).apart).toBeLessThan(0.005)
})

test('the map can be opened at once, even before the scene is there', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/models/*.glb', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Сразу к карте' }).click({ timeout: 3000 })
  release()
  await page.waitForSelector('html[data-ready]', { state: 'attached', timeout: 25_000 })
  await expect.poll(() => mode(page)).toBe('map')
  await rest(page)
  await expect(page.getByRole('heading', { name: 'Что продают страны' })).toBeVisible()
  expect(await page.evaluate(() => window.sostav.world.pilot.view.u)).toBe(1)
  expect(new URL(page.url()).search).toBe('?y=2024')
})

test('a link opens its country at once, and the name of the site leads back to the beginning', async ({ page }) => {
  await open(page, 'c=VNM&y=1995')
  await expect(page.getByRole('heading', { name: 'Вьетнам' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Год' })).toHaveValue('1995')
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: 'Состав' }).click()
  await expect.poll(() => mode(page)).toBe('story')
  await expect(page.locator('html')).toHaveAttribute('data-u', '0.00000')
  expect(new URL(page.url()).search).toBe('')
  await page.mouse.move(600, 400)
  await page.mouse.wheel(0, 600)
  await expect.poll(async () => Number(await page.locator('html').getAttribute('data-u'))).toBeGreaterThan(0.05)
})

test('at the end of the story a drag turns the planet, before the end it does nothing', async ({ page }) => {
  await open(page, '')
  const drag = async () => {
    await page.mouse.move(800, 380)
    await page.mouse.down()
    await page.mouse.move(700, 390, { steps: 8 })
    await page.mouse.up()
  }
  await drag()
  expect(await mode(page)).toBe('story')
  await toTheEnd(page)
  const before = await page.evaluate(() => window.sostav.world.pilot.view.lon)
  await drag()
  expect(await mode(page)).toBe('map')
  await rest(page)
  expect(await page.evaluate(() => window.sostav.world.pilot.view.lon)).toBeGreaterThan(before + 5)
})

test('the page is not scrolled by the script when the bar of a phone browser comes and goes', async ({ page }) => {
  await open(page, '')
  const calls = await page.evaluate(async () => {
    let n = 0
    window.scrollTo = () => void n++
    window.dispatchEvent(new Event('resize')) // the bar changes the visible height, not the size of the stage
    await new Promise(requestAnimationFrame)
    return n
  })
  expect(calls).toBe(0)
})

test('when the card slows down in the middle, the coarse grid comes with the next choice', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await open(page, 'c=UZB')
  const grid = () => page.evaluate(() => (window.sostav.world as unknown as { ground: { grid: number } }).ground.grid)
  test.skip((await grid()) === 3, 'this card starts with the coarse grid')
  await page.evaluate(() => (window.sostav as unknown as { governor: { onChange(level: number): void } }).governor.onChange(1))
  await page.waitForTimeout(700)
  expect(await grid()).toBe(4) // nothing is rebuilt before the reader's eyes
  await page.evaluate(() => window.sostav.store.set({ country: 'FRA' }))
  await rest(page)
  expect(await grid()).toBe(3)
  await page.evaluate(() => window.sostav.store.set({ country: null, year: 2001 }))
  await rest(page)
  await page.waitForTimeout(1900)
  const { cells, groups } = await page.evaluate(() => {
    const w = window.sostav.world as unknown as { ground: { count: number }; trade: { groups: Uint8Array } }
    return { cells: w.ground.count, groups: w.trade.groups.length }
  })
  expect(groups).toBe(cells)
  expect(errors).toEqual([])
})

for (const quality of [3, 1]) test(`at quality ${quality} nothing is left to compile when the first country is chosen on the map`, async ({ page }) => {
  await open(page, `y=2024&q=${quality}`)
  const programs = () => page.evaluate(() => (window.sostav as unknown as { renderer: { _pipelines: { caches: Map<string, unknown> } } }).renderer._pipelines.caches.size)
  const before = await programs()
  await page.evaluate(() => window.sostav.store.set({ country: 'DEU' }))
  await rest(page)
  await page.waitForTimeout(1500)
  expect(await programs()).toBe(before)
  await page.evaluate(() => window.sostav.store.set({ country: null }))
  await rest(page)
  expect(await programs()).toBe(before)
})

test('the country under the pointer lights up, and goes out when the pointer leaves', async ({ page }) => {
  await open(page, 'y=2024')
  const hot = () => page.evaluate(() => {
    const { world } = window.sostav as unknown as { world: { kit: { meta: { countries: { iso3: string }[] } }; hot: { country: number; heat: { value: number } }[] } }
    return world.hot.filter((h) => h.heat.value > 0.99).map((h) => world.kit.meta.countries[h.country]!.iso3)
  })
  await page.evaluate(() => (window.sostav.world.pilot as unknown as { set(v: object): void }).set({ lon: -52, lat: -23, u: 1, zoom: 2 }))
  const { width, height } = page.viewportSize()!
  // The planet stands to the right of the words, and its middle is what the camera looks at.
  await page.mouse.move(width * 0.72, height * 0.5)
  await expect.poll(hot).toEqual(['BRA'])
  await page.mouse.move(5, 5)
  await expect.poll(hot).toEqual([])
})
