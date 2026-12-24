import { expect, test, type Page } from '@playwright/test'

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
  let early
  for (const [n, country] of list.entries()) {
    await page.evaluate((c) => window.sostav.store.set({ country: c }), country)
    // Every third choice cuts the flight before it short.
    await page.waitForTimeout(n % 3 ? 350 : 120)
    if (n === 4) early = await memory()
  }
  expect(await memory()).toEqual(early)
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
