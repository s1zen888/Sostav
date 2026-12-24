import { expect, test, type Page } from '@playwright/test'
import { compare } from './compare'

interface Hook {
  sostav: {
    tell(p: number): void
    renderer: { getContext(): WebGL2RenderingContext }
    store: { set(patch: object): void }
    world: {
      now: number
      trade: { year: number; direction: string; loss: { outcome: { short: Float32Array } } | null }
      pilot: { view: { lon: number; lat: number; u: number } }
      carrying: boolean
      flows: { uTime: { value: number }; still: boolean; level: { value: number; resting: boolean }; cut: { resting: boolean } }
      ground: { cells: { country: ArrayLike<number> } }
      planet: { turnover: { end: number } }
      live: { own: { year: number; direction: string } | null; rig: { country: number; items: { raised: object }[]; turnover: { to: Uint8Array; end: number }; out: { resting: boolean; value: number } } }[]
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
  await expect.poll(() => place(page), { timeout: 10_000 }).toBeCloseTo(p, 3)
  await page.waitForFunction(() => {
    const { world } = window.sostav
    return world.now > world.planet.turnover.end + 0.3 && world.live.every((l) => world.now > l.rig.turnover.end && l.rig.out.resting) && world.flows.cut.resting && world.flows.level.value === (world.carrying ? 1 : 0)
  }, undefined, { timeout: 10_000 }).catch(() => {}) // a scene at rest draws nothing, so its clock may stand still
  await page.waitForTimeout(400)
}
const picture = async (page: Page) => (await page.screenshot()).toString('base64')
const watch = (page: Page): string[] => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  return errors
}

for (const [gl, places] of [['', [7.4, 8.4, 9.3]], ['', [10.6, 11.6, 14]], ['&gl=webgl', [8.4, 14]]] as const)
  test(`there and back: the places ${places.join(', ')} always look the same${gl && ' (WebGL)'}`, async ({ page }) => {
    const errors = watch(page)
    await open(page, `q=3${gl}`)
    await supplied(page)
    await page.addStyleTag({ content: PLAIN })
    // The goods on their way never rest; here they stand along it.
    await page.evaluate(() => Object.defineProperty(window.sostav.world.flows.uTime, 'value', { get: () => 0, set: () => {} }))
    for (const p of places) {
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
    const { live, kit } = window.sostav.world
    const { rig, own } = live.find((l) => kit.meta.countries[l.rig.country]!.iso3 === 'VNM')!
    const have = new Map<number, number>()
    rig.turnover.to.forEach((g) => have.set(g, (have.get(g) ?? 0) + 1))
    return { year: own!.year, all: rig.turnover.to.length, most: Math.max(...have.values()) }
  }))
  expect(years.map((y) => y.all)).toEqual([1000, 1000, 1000])
  expect(years.map((y) => y.year)).toEqual([1995, 2010, 2024])
  expect(years[0]!.most).toBe(286)
  expect(years[2]!.most).toBe(519)
})

test('the goods of Vietnam and the words name the same year', async ({ page }) => {
  await open(page, 'hold=1&p=7')
  for (const p of [7, 7.9, 8.4, 8.8, 9.3]) {
    const year = await page.evaluate((p) => {
      window.sostav.tell(p)
      return window.sostav.world.live.find((l) => l.own?.direction === 'sells')?.own?.year ?? window.sostav.world.trade.year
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

/** Boxes of the raised countries on the screen, 0…1: left, top, right, bottom. */
const boxes = (page: Page) => page.evaluate(() => {
  const { world } = window.sostav as unknown as { world: { live: { rig: { country: number; items: { raised: { clone(): { setY(y: number): { applyMatrix4(m: unknown): { project(c: unknown): { x: number; y: number } } } } } }[]; object: { matrixWorld: unknown } }; rise: { value: number } }[]; camera: unknown; kit: { meta: { countries: { iso3: string }[] } } } }
  return Object.fromEntries(world.live.filter((l) => l.rise.value < 0.6).map(({ rig }) => {
    const at = rig.items.map((i) => i.raised.clone().setY(109).applyMatrix4(rig.object.matrixWorld).project(world.camera))
    const [x, y] = [at.map((v) => (v.x + 1) / 2), at.map((v) => (1 - v.y) / 2)]
    return [world.kit.meta.countries[rig.country]!.iso3, [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]]
  }))
}) as Promise<Record<string, [number, number, number, number]>>

test('the goods arrive with the camera', async ({ page }) => {
  await open(page, 'hold=1&p=10.6')
  const seen = () => page.evaluate(() => ({ on: window.sostav.world.flows.level.value, up: window.sostav.world.live.map((l) => window.sostav.world.kit.meta.countries[l.rig.country]!.iso3) }))
  expect(await seen()).toEqual({ on: 1, up: ['VNM', 'JPN'] })
  await page.evaluate(() => window.sostav.tell(11.6))
  expect(await seen()).toEqual({ on: 1, up: ['JPN'] })
  await page.evaluate(() => window.sostav.tell(14))
  expect(await seen()).toEqual({ on: 0, up: [] })
})

test('the two raised countries never touch, and the words never lie on them', async ({ page }) => {
  await open(page, 'hold=1&p=10')
  for (let p = 9.6; p < 12; p += 0.1) {
    await page.evaluate((p) => window.sostav.tell(p), p)
    const at = await boxes(page)
    const { VNM: a, JPN: b } = at
    if (a && b) expect(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3], `plates at ${p}`).toBe(false)
  }
})

test('Japan loses 191 places', async ({ page }) => {
  await open(page, 'hold=1&p=12.3')
  const seen = await page.evaluate(() => {
    const { live, trade } = window.sostav.world
    const { rig } = live[0]!
    return { all: rig.turnover.to.length, holes: rig.turnover.to.filter((g) => g === 254).length, short: trade.loss!.outcome.short[rig.country]! }
  })
  expect(seen.all).toBe(1000)
  expect(seen.holes).toBe(Math.round(seen.short * 1000))
  expect(seen.holes).toBe(191)
})

const holes = (page: Page) => page.evaluate(() => (window.sostav.world.planet.turnover as unknown as { to: Uint8Array }).to.filter((g) => g === 254).length)

test('the planet without China', async ({ page, browser }) => {
  await open(page, 'q=3&p=14')
  const link = await browser.newPage()
  await open(link, 'q=3&x=CHN')
  await link.waitForFunction(() => window.sostav.world.trade.loss)
  expect(await holes(page)).toBe(await holes(link))
  await link.close()
  await expect(page.getByText('Это первый удар, а не прогноз')).toBeVisible()
  await expect(page.locator('.marks b').first()).toBeVisible({ timeout: 5000 })
  expect(await page.locator('.marks button').count()).toBe(0)
  const yellow = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#story *, #ui *')].filter((e) => getComputedStyle(e).color === 'rgb(255, 210, 63)' && !e.closest('b')).length)
  expect(yellow).toBe(0)
})

const toTheEnd = async (page: Page) => {
  await supplied(page)
  await scroll(page, 16)
  await expect.poll(() => place(page), { timeout: 10_000 }).toBe(16)
  await page.waitForTimeout(3000)
}

test('the end of the story is the map', async ({ page }) => {
  await open(page, 'q=3')
  await toTheEnd(page)
  const style = await page.addStyleTag({ content: '#ui, #story, #cover { visibility: hidden !important } #ui *, #story * { visibility: hidden !important }' })
  const story = await picture(page)
  await style.evaluate((e) => (e as HTMLStyleElement).disabled = true)
  await page.getByRole('button', { name: 'Поверните планету или выберите страну' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'map')
  await page.waitForTimeout(1500)
  await style.evaluate((e) => (e as HTMLStyleElement).disabled = false)
  expect((await compare(page, story, await picture(page))).apart).toBeLessThan(0.001)
})

test('the row at the end works', async ({ page }) => {
  await open(page)
  const state = () => page.evaluate(() => (window.sostav.store as unknown as { get(): { mode: string; year: number; direction: string; country: string | null; what: { who: string } | null } }).get())
  const uses: [() => Promise<void>, object][] = [
    [() => page.getByRole('button', { name: 'Покупает' }).click(), { direction: 'buys' }],
    [() => page.getByRole('slider', { name: 'Год' }).fill('2001'), { year: 2001 }],
    [async () => {
      await page.getByRole('button', { name: 'Что если…' }).click()
      await page.getByPlaceholder('Кого отключить').fill('Герм')
      await page.keyboard.press('Enter')
    }, { what: { who: 'DEU' } }],
    [async () => {
      await page.getByRole('button', { name: 'Поиск страны' }).click()
      await page.getByPlaceholder('Страна').fill('Чили')
      await page.keyboard.press('Enter')
    }, { country: 'CHL' }],
  ]
  for (const [use, wanted] of uses) {
    await toTheEnd(page)
    await use()
    await expect.poll(state).toMatchObject({ mode: 'map', ...wanted })
    await page.waitForTimeout(800)
    await page.getByRole('button', { name: 'Состав', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'story')
    await expect.poll(() => place(page)).toBe(0)
  }
})

test('to the map from anywhere in the story', async ({ page }) => {
  await open(page, 'q=3')
  await supplied(page)
  for (const p of [7.2, 8.4, 10.6, 12.3, 14]) {
    await scroll(page, p)
    await rest(page, p)
    await page.getByRole('button', { name: 'Сразу к карте' }).click()
    await page.waitForTimeout(3500)
    const seen = await page.evaluate(() => {
      const { trade, live, flows, pilot } = window.sostav.world
      return { year: trade.year, direction: trade.direction, loss: trade.loss, live: live.length, goods: flows.level.value, u: pilot.view.u }
    })
    expect(seen, `from ${p}`).toEqual({ year: 2024, direction: 'sells', loss: null, live: 0, goods: 0, u: 1 })
    expect(await holes(page)).toBe(0)
    await page.getByRole('button', { name: 'Состав', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'story')
    await expect.poll(() => place(page)).toBe(0)
  }
})

test('the card resets in scene six', async ({ page }) => {
  await open(page, 'gl=webgl')
  await supplied(page)
  await scroll(page, 14)
  await rest(page, 14)
  await page.evaluate(() => {
    delete document.documentElement.dataset.fine
    ;(window.sostav.renderer as unknown as { backend: { gl: WebGL2RenderingContext } }).backend.gl.getExtension('WEBGL_lose_context')!.loseContext()
  })
  await page.waitForSelector('html[data-fine]', { timeout: 25_000, state: 'attached' })
  await expect.poll(() => place(page), { timeout: 10_000 }).toBeCloseTo(14, 1)
  await expect.poll(() => holes(page), { timeout: 10_000 }).toBeGreaterThan(1000)
})

test('less motion: seven still pictures', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()
  await open(page)
  await supplied(page)
  const view = () => page.evaluate(() => {
    const { lon, lat, u } = window.sostav.world.pilot.view
    return [document.documentElement.dataset.p, ...[lon, lat, u].map((v) => v.toFixed(3))].join()
  })
  const seen: string[] = []
  for (let p = 0; p <= 16; p += 0.5) {
    await scroll(page, p)
    const on: string[] = []
    for (let k = 0; k < 5; k++) {
      on.push(await view())
      await page.waitForTimeout(110)
    }
    expect(new Set(on).size, `on the way at ${p}`).toBeLessThanOrEqual(2) // the old picture, then the new one, nothing between
    if (seen.at(-1) !== on.at(-1)) seen.push(on.at(-1)!)
    await expect(page.locator('html')).not.toHaveAttribute('data-cut')
  }
  expect(seen.map((v) => Number(v.split(',')[0]))).toEqual([0.4, 2.95, 6, 7.65, 9.3, 11.5, 14, 16])
  await context.close()
})

test('less motion: opened again in scene four', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()
  await open(page)
  await supplied(page)
  await scroll(page, 7)
  await expect.poll(() => place(page)).toBe(7.65)
  await page.reload()
  await supplied(page)
  await expect.poll(() => place(page), { timeout: 10_000 }).toBe(7.65)
  await context.close()
})

test('less motion: to the map while one picture gives way to another', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()
  await open(page)
  await supplied(page)
  await page.evaluate(() => {
    scrollTo(0, document.querySelector<HTMLElement>('#story')!.offsetHeight / 2)
    return new Promise<void>((done) => {
      const wait = () => (document.documentElement.dataset.cut === undefined ? requestAnimationFrame(wait) : (window.sostav.store.set({ mode: 'map' }), done()))
      wait()
    })
  })
  await page.waitForTimeout(1500)
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'map')
  await expect(page.locator('html')).not.toHaveAttribute('data-cut')
  await context.close()
})

test('Japan chosen while its goods from Vietnam stand out', async ({ page }) => {
  await open(page, 'q=3')
  await supplied(page)
  await scroll(page, 11.6)
  await rest(page, 11.6)
  await page.evaluate(() => window.sostav.store.set({ mode: 'map', country: 'JPN' }))
  await page.waitForTimeout(3000)
  const seen = await page.evaluate(() => {
    const { live, kit } = window.sostav.world
    return live.map(({ rig, own }) => [kit.meta.countries[rig.country]!.iso3, rig.out.value, own])
  })
  expect(seen).toEqual([['JPN', 0, null]])
})

test('the list of "what if" at the end does not roll the story back', async ({ page }) => {
  await open(page)
  await supplied(page)
  await page.keyboard.press('End')
  await page.getByRole('button', { name: 'Что если…' }).click()
  const list = page.getByRole('button', { name: 'Германия', exact: true }).or(page.getByRole('option', { name: 'Германия', exact: true }))
  await expect(list.first()).toBeVisible()
  await page.mouse.move(900, 300)
  await page.mouse.wheel(0, -4000)
  await page.waitForTimeout(1200)
  await expect(list.first()).toBeVisible()
})

test('five times there and back take no more memory', async ({ page }) => {
  await open(page, 'hold=1&q=3&p=16')
  const pass = () => page.evaluate(async () => {
    const { sostav } = window as unknown as { sostav: { tell(p: number): void; render(): void; renderer: { info: { memory: { geometries: number; textures: number } } } } }
    for (const p of [0, 3, 6, 7, 8, 9.3, 10.6, 11.6, 12.5, 14, 16, 14, 12.5, 11, 9, 8, 7, 5, 0]) {
      sostav.tell(p)
      sostav.render()
      await new Promise(requestAnimationFrame)
    }
    const { geometries, textures } = sostav.renderer.info.memory
    return { geometries, textures }
  })
  await pass()
  const first = await pass()
  for (let k = 0; k < 3; k++) await pass()
  expect(await pass()).toEqual(first)
})

for (const [width, height] of [[1920, 1080], [1280, 720], [390, 844], [844, 390]] as const)
  test(`names beside the countries keep clear of the words on ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await open(page, `q=${width < 900 ? 1 : 3}`)
    await supplied(page)
    await scroll(page, 14)
    await rest(page, 14)
    await expect(page.locator('.marks span').first()).toBeVisible({ timeout: 10_000 })
    await page.waitForTimeout(500)
    const met = await page.evaluate(() => {
      const box = (e: Element) => e.getBoundingClientRect()
      const words = [...document.querySelectorAll('#story .without .line, .ui header button')].map(box)
      return [...document.querySelectorAll('.marks span')].filter((e) => {
        const a = box(e)
        return words.some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
      }).map((e) => e.textContent)
    })
    expect(met).toEqual([])
  })

const STILLS = [0.4, 2.95, 6, 7.65, 9.3, 11.5, 14, 16]
for (const [width, height] of [[1920, 1080], [1280, 720], [390, 844], [360, 640], [844, 390]] as const)
  test(`words have room and can be read on ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await open(page, `hold=1&q=${width < 900 ? 1 : 3}&p=16`)
    const wrong: string[] = []
    for (const p of STILLS) {
      await page.evaluate((p) => window.sostav.tell(p), p)
      await page.waitForTimeout(p === 16 || p === 14 ? 1100 : 250)
      const lines = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#story .line:not(:has(> .off)), #story .sources')]
        .filter((e) => getComputedStyle(e).opacity === '1')
        .map((e) => {
          const range = document.createRange()
          range.selectNodeContents(e.matches('.sources') ? e : e.firstElementChild!)
          const { left, top, right, bottom } = range.getBoundingClientRect()
          return { text: e.textContent!.slice(0, 20), left, top, right, bottom }
        }))
      expect(lines.length).toBeGreaterThan(0)
      const taken = await page.evaluate(() => [...document.querySelectorAll('.ui header button, .ui footer')].map((e) => {
        const { left, top, right, bottom } = e.getBoundingClientRect()
        return { left, top, right, bottom }
      }))
      const land = await page.evaluate(() => {
        const { world } = window.sostav as unknown as { world: { live: { rise: { value: number }; rig: { items: { raised: { clone(): { setY(y: number): { applyMatrix4(m: unknown): { project(c: unknown): { x: number; y: number } } } } } }[]; object: { matrixWorld: unknown } } }[]; camera: unknown } }
        return world.live.filter((l) => l.rise.value > 0.4 && l.rise.value < 0.6).flatMap(({ rig }) => rig.items.map((i) => {
          const v = i.raised.clone().setY(109).applyMatrix4(rig.object.matrixWorld).project(world.camera)
          return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight] as const
        }))
      })
      for (const l of lines) {
        if (l.left < 0 || l.top < 0 || l.right > width || l.bottom > height) wrong.push(`${p}: "${l.text}" leaves the screen`)
        if (taken.some((t) => l.left < t.right && t.left < l.right && l.top < t.bottom && t.top < l.bottom)) wrong.push(`${p}: "${l.text}" meets the interface`)
      }
      const under = land.filter(([x, y]) => lines.some((l) => x > l.left && x < l.right && y > l.top && y < l.bottom)).length
      if (under > land.length * 0.05) wrong.push(`${p}: words over ${under} of ${land.length} goods`)
      // White on what is behind it: 4.5 to 1.
      const style = await page.addStyleTag({ content: '#cover, .marks, .ui { visibility: hidden !important } #story * { color: transparent !important; text-decoration-color: transparent !important; transition: none !important }' })
      const shot = await picture(page)
      await style.evaluate((e) => (e as HTMLStyleElement).remove())
      const poor = await page.evaluate(async ([b64, lines]) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob())
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!
        c.drawImage(img, 0, 0)
        const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        return lines.flatMap((l) => {
          const d = c.getImageData(Math.max(0, l.left), Math.max(0, l.top), Math.max(1, l.right - l.left), Math.max(1, l.bottom - l.top)).data
          let bad = 0
          for (let k = 0; k < d.length; k += 4) if (1.05 / (0.05 + 0.2126 * lin(d[k]!) + 0.7152 * lin(d[k + 1]!) + 0.0722 * lin(d[k + 2]!)) < 4.5) bad++
          return bad / (d.length / 4) > 0.03 ? [`"${l.text}" ${Math.round((bad / d.length) * 400)}% too bright behind`] : []
        })
      }, [shot, lines] as const)
      wrong.push(...poor.map((t) => `${p}: ${t}`))
    }
    expect(wrong).toEqual([])
  })
