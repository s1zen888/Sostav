import { expect, test, type Page } from '@playwright/test'
import { compare } from './compare'

interface Hook {
  sostav: {
    tell(p: number): void
    store: { set(patch: object): void }
    world: {
      now: number
      trade: { year: number; direction: string; loss: unknown }
      planet: { turnover: { end: number } }
      live: { rig: { country: number; items: { raised: object }[]; turnover: { to: Uint8Array; end: number } } }[]
      kit: { meta: { countries: { iso3: string }[] } }
    }
  }
}
declare const window: Window & Hook

const PLAIN = '#stage{transition:none!important} #cover, #ui{display:none}'

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/?${query}`)
  await page.waitForSelector('html[data-ready][data-fine]', { timeout: 25_000, state: 'attached' })
}
/** The files of the later scenes are here. */
const supplied = (page: Page) => page.waitForSelector('html[data-supplied]', { timeout: 25_000, state: 'attached' })
const place = async (page: Page) => Number(await page.locator('html').getAttribute('data-p'))
const scroll = (page: Page, p: number) => page.evaluate((p) => scrollTo(0, ((document.querySelector<HTMLElement>('#story')!.offsetHeight - document.querySelector<HTMLElement>('#stage')!.offsetHeight) * p) / 16), p)
/** The page has come to a place and everything has settled. */
async function rest(page: Page, p: number): Promise<void> {
  await expect.poll(() => place(page), { timeout: 10_000 }).toBeCloseTo(p, 1)
  await page.waitForFunction(() => {
    const { world } = window.sostav
    return world.now > world.planet.turnover.end + 0.3 && world.live.every((l) => world.now > l.rig.turnover.end)

  }, undefined, { timeout: 10_000 }).catch(() => {}) // a scene at rest draws nothing, so its clock may stand still
  await page.waitForTimeout(400)
}
const picture = async (page: Page) => (await page.screenshot()).toString('base64')
const watch = (page: Page): string[] => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  return errors
}

for (const gl of ['', '&gl=webgl'])
  test(`there and back: a place in the story always looks the same${gl && ' (WebGL)'}`, async ({ page }) => {
    const errors = watch(page)
    await open(page, `q=3${gl}`)
    await supplied(page)
    await page.addStyleTag({ content: PLAIN })
    for (const p of [7.4, 8.4, 9.3]) {
      await scroll(page, p - 0.6)
      await rest(page, p - 0.6)
      await scroll(page, p)
      await rest(page, p)
      const ahead = await picture(page)
      await scroll(page, p + 0.6)
      await rest(page, p + 0.6)
      await scroll(page, p)
      await rest(page, p)
      expect((await compare(page, ahead, await picture(page))).apart, `at ${p}`).toBeLessThan(0.0005)
    }
    expect(errors).toEqual([])
  })

test('End, Home and a leap through three scenes', async ({ page, browser }) => {
  const errors = watch(page)
  await open(page, 'q=3')
  await supplied(page)
  await page.addStyleTag({ content: PLAIN })
  await page.keyboard.press('End')
  await expect.poll(() => place(page), { timeout: 10_000 }).toBe(16)
  await page.keyboard.press('Home')
  await expect.poll(() => place(page), { timeout: 10_000 }).toBe(0)
  const direct = await browser.newPage() // in a window of its own: a page in the background stands still
  for (const p of [9.3, 14, 2.9]) {
    await scroll(page, p)
    await rest(page, p)
    const at = await place(page)
    await open(direct, `q=3&p=${at}`)
    await direct.addStyleTag({ content: PLAIN })
    await direct.waitForTimeout(500)
    expect((await compare(page, await picture(page), await picture(direct))).apart, `at ${p}`).toBeLessThan(0.0005)
  }
  await direct.close()
  expect(errors).toEqual([])
})

test('Vietnam has a thousand goods in every year', async ({ page }) => {
  await open(page, 'hold=1&p=9.3')
  const years = await page.evaluate(() => [7.7, 8.42, 9.3].map((p) => {
    window.sostav.tell(p)
    const { live, trade, kit } = window.sostav.world
    const { rig } = live.find((l) => kit.meta.countries[l.rig.country]!.iso3 === 'VNM')!
    const have = new Map<number, number>()
    rig.turnover.to.forEach((g) => have.set(g, (have.get(g) ?? 0) + 1))
    return { year: trade.year, all: rig.turnover.to.length, most: Math.max(...have.values()) }
  }))
  expect(years.map((y) => y.all)).toEqual([1000, 1000, 1000])
  expect(years.map((y) => y.year)).toEqual([1995, 2010, 2024])
  expect(years[0]!.most).toBe(286)
  expect(years[2]!.most).toBe(519)
})

test('the planet and the words name the same year', async ({ page }) => {
  await open(page, 'hold=1&p=7')
  for (const p of [7, 7.9, 8.4, 8.8, 9.3]) {
    const year = await page.evaluate((p) => {
      window.sostav.tell(p)
      return window.sostav.world.trade.year
    }, p)
    await expect(page.locator('#story [data-fact="year"]')).toHaveText(String(year))
  }
})

test('turning a phone in the middle of a scene', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'q=1')
  await supplied(page)
  for (const p of [8.4, 11.5]) {
    await page.setViewportSize({ width: 390, height: 844 })
    await scroll(page, p)
    await rest(page, p)
    for (const [width, height] of [[844, 390], [390, 844]] as const) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(900)
      expect(Math.abs((await place(page)) - p), `${p} at ${width}`).toBeLessThan(0.03)
      const out = await page.evaluate(() => {
        const { world } = window.sostav as unknown as { world: { live: { rig: { items: { raised: { clone(): { setY(y: number): { applyMatrix4(m: unknown): { project(c: unknown): { x: number; y: number } } } } } }[]; object: { matrixWorld: unknown } } }[]; camera: unknown } }
        const at = world.live.at(-1)!.rig
        return at.items.filter((i) => {
          const v = i.raised.clone().setY(103).applyMatrix4(at.object.matrixWorld).project(world.camera)
          return Math.abs(v.x) > 1 || Math.abs(v.y) > 1
        }).length
      })
      expect(out, `${p} at ${width}`).toBe(0)
    }
  }
})

test('a slow network keeps the reader at the planet', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/data/slots/VNM.bin', async (route) => {
    await held
    await route.continue()
  })
  await open(page)
  await scroll(page, 16)
  await expect.poll(() => place(page), { timeout: 10_000 }).toBe(6)
  await page.waitForTimeout(500)
  expect(await place(page)).toBe(6)
  await expect(page.locator('#story .title .line > span').first()).toBeInViewport()
  release()
  await expect.poll(() => place(page), { timeout: 15_000 }).toBe(16)
})

test('a file that did not come can be asked for again', async ({ page }) => {
  await page.route('**/data/partners/JPN.bin', (r) => r.abort())
  await open(page)
  await scroll(page, 9)
  await expect(page.getByText('Данные не загрузились')).toBeVisible({ timeout: 15_000 })
  expect(await place(page)).toBeLessThanOrEqual(6)
  await page.unroute('**/data/partners/JPN.bin')
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect.poll(() => place(page), { timeout: 15_000 }).toBeCloseTo(9, 1)
  await expect(page.getByText('Данные не загрузились')).toHaveCount(0)
})

test('the page is opened again in the middle', async ({ page }) => {
  await open(page)
  await supplied(page)
  await scroll(page, 10)
  await rest(page, 10)
  const errors = watch(page)
  await page.reload()
  await supplied(page)
  await expect.poll(() => place(page), { timeout: 15_000 }).toBeCloseTo(10, 1)
  expect(errors).toEqual([])
})

test('from the middle of the story straight to the map', async ({ page }) => {
  const errors = watch(page)
  await open(page)
  await supplied(page)
  await scroll(page, 8)
  await rest(page, 8)
  await page.getByRole('button', { name: 'Сразу к карте' }).click()
  await page.waitForTimeout(3500)
  const { year, live } = await page.evaluate(() => ({ year: window.sostav.world.trade.year, live: window.sostav.world.live.length }))
  expect([year, live]).toEqual([2024, 0])
  await page.getByRole('button', { name: 'Состав', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'story')
  await scroll(page, 9.3)
  await rest(page, 9.3)
  expect(await page.evaluate(() => window.sostav.world.live.length)).toBe(1)
  expect(errors).toEqual([])
})
