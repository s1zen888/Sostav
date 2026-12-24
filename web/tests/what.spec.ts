import { expect, test, type Page } from '@playwright/test'

interface Hook {
  sostav: {
    store: { set(patch: object): void; get(): { country: string | null } }
    world: {
      now: number
      pilot: { resting: boolean; view: { lon: number; lat: number; u: number } }
      planet: { turnover: { to: Uint8Array; end: number } }
      ground: { cells: { status: Uint8Array; country: Uint16Array } }
      kit: { meta: { countries: { iso3: string; slot?: object }[] } }
      live: { rig: { country: number; items: unknown[]; turnover: { to: Uint8Array }; busy(now: number): boolean }; leaving: boolean; rise: { resting: boolean } }[]
      trade: { loss: { outcome: { short: Float32Array } } | null }
      marks: { list: { who: number; x: number; y: number }[] } | null
      hit(x: number, y: number): { kind: string; hole?: boolean } | null
    }
  }
}
declare const window: Window & Hook

const HOLE = 254

async function open(page: Page, query: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`/?${query}`)
  await page.waitForSelector('html[data-ready][data-fine]', { timeout: 25_000, state: 'attached' })
}
const set = (page: Page, patch: object) => page.evaluate((p) => window.sostav.store.set(p), patch)
/** Everything has arrived and all the goods have changed. */
const rest = (page: Page, loss: boolean) =>
  page.waitForFunction((loss) => {
    const { world } = window.sostav
    return !!world.trade.loss === loss && world.pilot.resting && world.now > world.planet.turnover.end && world.live.every((l) => l.rise.resting && !l.leaving && !l.rig.busy(world.now))
  }, loss, { timeout: 12_000 })
/** Shares of the holes: in the land of one country, and in that of all the others. */
const holes = (page: Page, iso3: string) =>
  page.evaluate(([iso3, HOLE]) => {
    const { ground, planet, kit } = window.sostav.world
    const who = kit.meta.countries.findIndex((c) => c.iso3 === iso3 && c.slot)
    const [own, others] = [[0, 0], [0, 0]]
    ground.cells.country.forEach((c, n) => {
      if (ground.cells.status[n]) return
      const at = c === who ? own : others
      at[0]!++
      if (planet.turnover.to[n] === HOLE) at[1]!++
    })
    return { own: own[1]! / own[0]!, others: others[1]! / others[0]! }
  }, [iso3, HOLE] as const)

for (const gl of ['', '&gl=webgl'])
  test(`the planet without China${gl && ' (WebGL)'}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await open(page, `y=2010${gl}`)
    await set(page, { what: { who: 'CHN' } })
    await rest(page, true)
    const seen = await holes(page, 'CHN')
    expect(seen.own).toBe(1)
    expect(seen.others).toBeGreaterThan(0.21)
    expect(seen.others).toBeLessThan(0.25)
    // The planet has turned to what it is about.
    const { lon, u } = await page.evaluate(() => window.sostav.world.pilot.view)
    expect(((lon % 360) + 360) % 360).toBeCloseTo(103, -1)
    expect(u).toBeCloseTo(1, 2)
    expect(await page.evaluate(() => window.sostav.world.marks!.list.length)).toBeGreaterThan(2)
    expect(errors).toEqual([])
  })

test('the empty land says so and cannot be raised', async ({ page }) => {
  await open(page, 'x=CHN')
  await rest(page, true)
  const at = await page.evaluate(() => {
    for (let y = 100; y < 640; y += 4) for (let x = 700; x < 1200; x += 4) if (window.sostav.world.hit(x, y)?.kind === 'gone' && window.sostav.world.hit(x + 30, y + 30)?.kind === 'gone') return [x + 15, y + 15] as const
    return null
  })
  expect(at).not.toBeNull()
  if (!at) return
  expect(await page.evaluate(([x, y]) => window.sostav.world.hit(x, y), at)).toMatchObject({ kind: 'gone' })
  await page.mouse.click(...at)
  await page.waitForTimeout(600)
  expect(await page.evaluate(() => window.sostav.store.get().country)).toBeNull()
})

test('the slider back and forth ends in the same picture', async ({ page }) => {
  await open(page, 'x=CHN&q=3') // on a busy computer the page would lower the quality in between
  await page.addStyleTag({ content: '#ui{display:none}' })
  /** The picture as soon as it does not change any more. */
  const still = async () => {
    await rest(page, true)
    for (let last = '', k = 0; k < 12; k++) {
      await page.waitForTimeout(400)
      const now = (await page.screenshot()).toString('base64')
      if (now === last) return now
      last = now
    }
    throw new Error('the picture never came to rest')
  }
  const before = await still()
  for (const spare of [50, 0, 30, 10]) {
    await set(page, { spare })
    await page.waitForTimeout(120)
  }
  await page.waitForTimeout(400) // the last answer is on its way
  expect((await still()) === before).toBe(true)
})

test('a link opens the finished picture', async ({ page }) => {
  await open(page, 'x=CHN&c=VNM')
  expect(await page.evaluate(() => {
    const { world } = window.sostav
    return { moving: world.now < world.planet.turnover.end || world.live.some((l) => l.rig.busy(world.now)), holes: world.planet.turnover.to.includes(254) }
  })).toEqual({ moving: false, holes: true })
})

test('Vietnam without China', async ({ page }) => {
  await open(page, 'c=VNM')
  await set(page, { what: { who: 'CHN' } })
  await rest(page, true)
  const seen = await page.evaluate((HOLE) => {
    const { live, trade } = window.sostav.world
    const { rig } = live[0]!
    return { places: rig.turnover.to.length, holes: rig.turnover.to.filter((g) => g === HOLE).length, short: trade.loss!.outcome.short[rig.country]! }
  }, HOLE)
  expect(seen.places).toBe(1000)
  expect(seen.holes).toBe(Math.round(seen.short * 1000))
  expect(seen.holes).toBeGreaterThan(300)
})

test('leaving brings the goods back', async ({ page }) => {
  await open(page, 'x=CHN')
  await rest(page, true)
  await set(page, { what: null })
  await rest(page, false)
  expect(await holes(page, 'CHN')).toEqual({ own: 0, others: 0 })
})

test('a question that comes before the last one has been answered wins', async ({ page }) => {
  await open(page, 'y=2024')
  await set(page, { what: { who: 'CHN' } })
  await set(page, { what: { who: 'DEU' } })
  await page.waitForTimeout(500)
  await set(page, { what: { who: 'TWN', group: 'electronics' } })
  await rest(page, true)
  const seen = await holes(page, 'TWN')
  expect(seen.own).toBeLessThan(0.05)
  expect(seen.others).toBeGreaterThan(0)
  expect(seen.others).toBeLessThan(0.02)
})
