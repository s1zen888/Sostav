import { expect, test, type Page } from '@playwright/test'

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/?${query}`)
  await page.waitForSelector('html[data-ready][data-fine]', { timeout: 25_000, state: 'attached' })
}

interface Live { rig: { country: number; object: { matrix: object }; items: { raised: { x: number; y: number; z: number } }[]; turnover: { to: Uint8Array } }; leaving: boolean }
declare const window: Window & { sostav: { world: { live: Live[]; pilot: { resting: boolean } }; store: { set(patch: object): void } } }

const about = (page: Page) => page.locator('.about')
const items = (page: Page) => page.evaluate(() => window.sostav.world.live.find((l) => !l.leaving)!.rig.turnover.to.join())
const param = (page: Page, name: string) => new URL(page.url()).searchParams.get(name)

test('the search leads to a country from the keyboard alone', async ({ page }) => {
  await open(page, 'y=2024')
  await page.getByRole('button', { name: 'Поиск страны' }).press('Enter')
  await expect(page.getByRole('combobox')).toBeFocused()
  await page.keyboard.type('узб')
  await expect(page.getByRole('option').first()).toHaveText('Узбекистан')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Узбекистан' })).toBeVisible()
  expect(param(page, 'c')).toBe('UZB')
  await expect(about(page)).toContainText('Больше всего: золото и драгоценности')
  await expect(about(page)).toContainText('Главные покупатели:')
})

test('"buys" changes the sum and the goods', async ({ page }) => {
  await open(page, 'c=UZB')
  await expect(about(page)).toContainText('Продаёт на')
  const [text, was] = [await about(page).locator('.sum').textContent(), await items(page)]
  await page.getByRole('button', { name: 'Покупает' }).click()
  await expect(about(page)).toContainText('Покупает на')
  await expect(page.locator('.words')).toHaveCount(1) // the old words are gone
  expect(await about(page).locator('.sum').textContent()).not.toBe(text)
  await expect.poll(() => items(page)).not.toBe(was)
  await expect(about(page)).toContainText('Главные продавцы:')
  expect(param(page, 'd')).toBe('buys')
})

test('in 1996 Belgium is shown together with Luxembourg, and it says so', async ({ page }) => {
  await open(page, 'c=BEL')
  await expect(about(page)).not.toContainText('данные общие')
  const track = (await page.getByRole('slider', { name: 'Год' }).boundingBox())!
  await page.mouse.move(track.x + track.width - 11, track.y + track.height / 2)
  await page.mouse.down()
  await page.mouse.move(track.x + 11 + (track.width - 22) / 29, track.y + track.height / 2, { steps: 12 })
  await page.mouse.up()
  await expect.poll(() => param(page, 'y')).toBe('1996')
  await expect(about(page)).toContainText(/В\s1996\sгоду данные общие: Бельгия и Люксембург/)
  await expect(about(page)).toContainText('в ценах 1996 года')
})

test('pointing at an item names its group, pointing at the planet names the country', async ({ page }) => {
  await open(page, 'c=AGO')
  await page.waitForTimeout(400)
  await page.mouse.move(1280 * 0.66, 300)
  await expect(about(page)).toContainText(/\d+ из 1000 предметов/)
  await expect(about(page)).toContainText(/Нефть и топливо, \d/)
  await page.mouse.move(10, 300)
  await expect(about(page)).toContainText('Продаёт на')
  await page.getByRole('button', { name: 'Вся планета' }).click()
  await page.waitForFunction(() => window.sostav.world.pilot.resting)
  await page.mouse.move(1280 * 0.715, 360)
  await expect(about(page)).toContainText('Больше всего:')
  await expect(page.getByRole('heading', { name: 'Что продают страны' })).toHaveCount(0)
})

test('"back" returns the country before', async ({ page }) => {
  await open(page, 'c=CHL')
  const search = async (text: string) => {
    await page.getByRole('button', { name: 'Поиск страны' }).click()
    await page.keyboard.type(text)
    await page.keyboard.press('Enter')
  }
  await search('перу')
  await expect(page.getByRole('heading', { name: 'Перу' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Чили' })).toBeVisible()
})

test('the years play to the end and stop', async ({ page }) => {
  await open(page, 'c=VNM&y=2020')
  await page.getByRole('button', { name: 'Показать все годы подряд' }).click()
  await expect.poll(() => param(page, 'y'), { timeout: 6000 }).toBe(null) // 2024 is the start value, it is not written down
  await expect(page.getByRole('button', { name: 'Показать все годы подряд' })).toBeVisible()
  await expect(about(page)).toContainText('в ценах 2024 года')
})

test('words are in the page before the scene is', async ({ request }) => {
  const html = await (await request.get('/')).text()
  expect(html).toMatch(/<h1[^>]*>[\s\S]*Из чего[\s\S]*сделаны[\s\S]*страны[\s\S]*<\/h1>/)
  expect(html).toContain('name="description"')
})

test('the partners of a country are named, and a name leads to that country', async ({ page }) => {
  await open(page, 'c=UZB')
  const russia = page.locator('.routes').getByRole('button', { name: /^Россия/ })
  await expect(russia).toHaveText(/^Россия \d+(,\d)?%$/)
  await russia.click()
  await expect(page.getByRole('heading', { name: 'Россия' })).toBeVisible()
  await expect(page.locator('.routes').getByRole('button', { name: /^Китай/ })).toBeVisible()
})

test('the goods on their way stop when nobody is there and go on at the first move', async ({ page }) => {
  await open(page, 'c=UZB')
  await expect(page.locator('.routes button').first()).toBeVisible()
  const drawn = () =>
    page.evaluate(async () => {
      const { info } = (window as unknown as { sostav: { renderer: { info: { render: { calls: number } } } } }).sostav.renderer
      const from = info.render.calls
      await new Promise((r) => setTimeout(r, 400))
      return info.render.calls - from
    })
  expect(await drawn()).toBeGreaterThan(5)
  await page.evaluate(() => ((window as unknown as { sostav: { world: { flows: { idle: number } } } }).sostav.world.flows.idle = 20))
  await page.waitForTimeout(3500)
  expect(await drawn()).toBe(0)
  await page.mouse.move(300, 300)
  await page.waitForTimeout(300)
  expect(await drawn()).toBeGreaterThan(5)
})

test('a pointer passing over the goods changes nothing, one that stays does, and the name keeps its place', async ({ page }) => {
  await open(page, 'c=UZB')
  await page.waitForFunction(() => window.sostav.world.pilot.resting)
  await page.waitForTimeout(900)
  const bottom = () => page.getByRole('heading', { name: 'Узбекистан' }).evaluate((h) => h.getBoundingClientRect().bottom)
  const before = await bottom()
  await page.evaluate(() => {
    const seen = ((window as unknown as { seen: string[] }).seen = [] as string[])
    new MutationObserver(() => seen.push(document.querySelector('.about')!.textContent!)).observe(document.querySelector('.about')!, { subtree: true, childList: true, characterData: true })
  })
  await page.mouse.move(700, 700)
  await page.evaluate(() => {
    const world = window.sostav.world as unknown as { focus(group: number | null): void }
    const focus = world.focus.bind(world)
    const raised = ((window as unknown as { raised: unknown[] }).raised = [] as unknown[])
    world.focus = (group) => {
      raised.push(group)
      focus(group)
    }
  })
  await page.mouse.move(980, 80, { steps: 4 })
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([])
  expect(await page.evaluate(() => (window as unknown as { raised: unknown[] }).raised.filter((g) => g !== null))).toEqual([])
  await page.mouse.move(800, 260)
  await expect(about(page)).toContainText(/\d+ из 1000 предметов/)
  expect(Math.abs((await bottom()) - before)).toBeLessThan(1)
})

test('the headline of the story leaves behind its edge, it is not cut off', async ({ page }) => {
  await open(page, 'u=1')
  const seen = await page.evaluate(async () => {
    const line = document.querySelector<HTMLElement>('#story .title .line > span')!
    const out: number[] = []
    window.sostav.store.set({ mode: 'map' })
    for (const from = performance.now(); performance.now() - from < 900; ) {
      await new Promise(requestAnimationFrame)
      const shown = line.getClientRects().length && getComputedStyle(line).visibility === 'visible'
      const edge = line.parentElement!.getBoundingClientRect()
      out.push(shown ? Math.max(0, line.getBoundingClientRect().bottom - edge.top) / edge.height : 0)
    }
    return out
  })
  expect(seen.filter((v) => v > 0.02 && v < 0.9).length).toBeGreaterThan(3)
  expect(seen.at(-1)).toBe(0)
})

/** Turns the planet at once. */
const look = (page: Page, view: object) => page.evaluate((v) => {
  const world = window.sostav.world as unknown as { pilot: { set(v: object): void }; touch(): void }
  world.pilot.set(v)
  world.touch()
}, view)

/** A point of the window well inside a country on the planet. */
const spot = (page: Page, iso3: string) => page.evaluate((code) => {
  const { world } = window.sostav as unknown as { world: { kit: { meta: { countries: { iso3: string }[] } }; hit(x: number, y: number): { kind: string; country: number } | null } }
  const wanted = world.kit.meta.countries.findIndex((c) => c.iso3 === code)
  const found: [number, number][] = []
  for (let y = 60; y < 640; y += 2) for (let x = 400; x < 1270; x += 2) {
    const at = world.hit(x, y)
    if (at?.kind === 'land' && at.country === wanted) found.push([x, y])
  }
  return found[found.length >> 1]!
}, iso3)

test('a click on land without data says so and breaks nothing', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await open(page, 'y=2024')
  await look(page, { lon: -66.4, lat: 18.2, zoom: 2 })
  await page.waitForTimeout(200)
  const at = await spot(page, 'PRI')
  await page.mouse.move(...at)
  await page.mouse.click(...at)
  await expect(about(page)).toContainText('Нет данных')
  expect(param(page, 'c')).toBeNull()
  await page.getByRole('button', { name: 'Покупает' }).click()
  await expect(page.getByRole('button', { name: 'Покупает' })).toHaveAttribute('aria-pressed', 'true')
  expect(errors).toEqual([])
})

for (const pause of [80, 200, 380])
  test(`a second click ${pause} ms after the first does not change the choice`, async ({ page }) => {
    await open(page, 'y=2024')
    await look(page, { lon: 40, lat: 20 })
    await page.waitForTimeout(200)
    const at = await spot(page, 'IND')
    await page.mouse.click(...at)
    await page.waitForTimeout(pause)
    await page.mouse.click(...at)
    await page.waitForTimeout(600)
    expect(param(page, 'c')).toBe('IND')
  })

test('while the data of a new country is on its way, nobody else\'s partners stand under its name; a failure can be repeated', async ({ page }) => {
  await open(page, 'c=UZB')
  await expect(about(page)).toContainText('Швейцария')
  await page.route('**/data/{slots,partners}/FRA.bin', (r) => r.abort())
  await page.evaluate(() => window.sostav.store.set({ country: 'FRA' }))
  await expect(page.getByRole('heading', { name: 'Франция' })).toBeVisible()
  await expect(about(page)).not.toContainText('Швейцария, Великобритания')
  await expect(about(page)).toContainText('Данные не загрузились')
  // Nothing has come up, so the camera goes back to the planet and does not hang over empty water.
  await expect.poll(() => page.evaluate(() => (window.sostav.world.pilot as unknown as { view: { u: number } }).view.u)).toBeGreaterThan(0.99)
  await page.unroute('**/data/{slots,partners}/FRA.bin')
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(about(page)).toContainText('Главные покупатели:')
  await expect(about(page)).not.toContainText('Данные не загрузились')
  await expect.poll(() => page.evaluate(() => window.sostav.world.live.filter((l) => !l.leaving).length)).toBe(1)
})

test('without partners the country still comes up', async ({ page }) => {
  await open(page, 'y=2024')
  await page.route('**/data/partners/FRA.bin', (r) => r.abort())
  await page.evaluate(() => window.sostav.store.set({ country: 'FRA' }))
  await expect(about(page)).toContainText('Данные не загрузились')
  await expect(about(page)).toContainText('Продаёт на')
  await expect.poll(() => page.evaluate(() => window.sostav.world.live.length)).toBe(1)
})

test('when the way back to the story fails, the map stays and can be seen', async ({ page }) => {
  await open(page, 'c=VNM&y=1995')
  await page.route(/oil\.glb|AGO\.bin/, (r) => r.abort())
  await page.route('**/data/comp/sells-2024.bin', (r) => r.abort())
  await page.getByRole('button', { name: 'Состав', exact: true }).click()
  await expect(about(page)).toContainText('Данные не загрузились')
  await expect(page.getByRole('heading', { name: 'Вьетнам' })).toBeVisible()
  await expect(page.locator('#stage')).toHaveCSS('opacity', '1')
})

test('leaving for the beginning and coming back at once keeps the interface', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await open(page, 'c=VNM')
  for (const gap of [120, 235, 245, 255]) {
    await page.evaluate(async (gap) => {
      const { store } = window.sostav
      store.set({ mode: 'story', country: null })
      await new Promise((r) => setTimeout(r, gap))
      store.set({ mode: 'map', country: 'VNM' })
      await new Promise((r) => setTimeout(r, 700))
    }, gap)
    await expect(page.getByRole('heading', { name: 'Вьетнам' })).toHaveCount(1)
  }
  expect(errors).toEqual([])
})

test('the names of the partners keep clear of the name of the country', async ({ page }) => {
  await open(page, 'c=RUS')
  await expect(page.locator('.routes button').first()).toBeVisible({ timeout: 10_000 })
  const over = await page.evaluate(() => {
    const name = document.querySelector('.about h2')!.getBoundingClientRect()
    return [...document.querySelectorAll('.routes button')].filter((b) => {
      const r = b.getBoundingClientRect()
      return r.left < name.right && r.right > name.left && r.top < name.bottom && r.bottom > name.top
    }).map((b) => b.textContent)
  })
  expect(over).toEqual([])
})

test('names that follow one another quickly never flash: each is seen only on its way in or out, and one stays', async ({ page }) => {
  await open(page, 'c=UZB')
  await page.waitForTimeout(1200)
  const most = await page.evaluate(async () => {
    const { store } = window.sostav
    let most = 0
    const begin = performance.now()
    const names = ['FRA', 'CHN', 'VNM', 'BRA']
    for (let t = 0; t < 900; t = performance.now() - begin) {
      if (names.length && t > (5 - names.length) * 90) store.set({ country: names.shift()! })
      await new Promise(requestAnimationFrame)
      // How many names stand in full at the same time.
      const full = [...document.querySelectorAll<HTMLElement>('.about .name')].filter((n) => {
        const line = n.querySelector<HTMLElement>('.edge > span')!
        const [a, b] = [line.getBoundingClientRect(), line.parentElement!.getBoundingClientRect()]
        return Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > b.height * 0.5
      })
      most = Math.max(most, full.length)
    }
    return most
  })
  expect(most).toBe(1)
  await expect(page.locator('.about .name')).toHaveCount(1)
  await expect(page.locator('.about .name')).toHaveText('Бразилия')
})

test('the words under the name give way softly, they do not vanish at once', async ({ page }) => {
  await open(page, 'c=UZB')
  await page.waitForTimeout(900)
  const seen = await page.evaluate(async () => {
    window.sostav.store.set({ direction: 'buys' })
    const seen: { old: number; fresh: number }[] = []
    const shown = (begin: string) => {
      const w = [...document.querySelectorAll('.words')].find((w) => w.textContent!.includes(begin))
      return w ? Number(getComputedStyle(w).opacity) : 0
    }
    for (const begin = performance.now(); performance.now() - begin < 900; ) {
      await new Promise(requestAnimationFrame)
      seen.push({ old: shown('Продаёт на'), fresh: shown('Покупает на') })
    }
    return seen
  })
  const between = (o: number) => o > 0.05 && o < 0.95
  expect(seen.some((s) => between(s.old))).toBe(true)
  expect(seen.filter((s) => between(s.fresh)).length).toBeGreaterThan(3)
  expect(seen.at(-1)).toEqual({ old: 0, fresh: 1 })
  await expect(page.locator('.words')).toHaveCount(1)
})
