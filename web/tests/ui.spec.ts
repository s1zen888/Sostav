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

// ---- "what if"

const signal = 'rgb(255, 210, 63)'
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })

test('from the keyboard alone to a question about one kind of goods', async ({ page }) => {
  await open(page, 'y=2010')
  await page.getByRole('button', { name: 'Что если…' }).press('Enter')
  await expect(page.getByRole('combobox')).toBeFocused()
  await expect(page.getByRole('option')).toHaveCount(8)
  await page.keyboard.type('кит')
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Минус Китай')).toBeVisible()
  await expect(about(page).getByRole('listitem')).toHaveCount(10)
  await page.getByRole('group', { name: 'Условие' }).getByRole('button', { name: 'любой' }).press('Enter')
  await page.keyboard.type('элек')
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Минус Китай: электроника')).toBeVisible()
  expect(param(page, 'x')).toBe('CHN.electronics')
  // A partner takes the place of the goods.
  await page.getByRole('group', { name: 'Условие' }).getByRole('button', { name: 'со всеми' }).click()
  await page.keyboard.type('сша')
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Минус торговля Китай — США')).toBeVisible()
  await expect(about(page).getByRole('listitem')).toHaveCount(2)
  await page.getByRole('button', { name: 'Закрыть' }).click()
  await expect(heading(page, 'Что покупают страны')).toBeVisible()
  expect(param(page, 'x')).toBeNull()
})

test('a chosen country is the one the question is about', async ({ page }) => {
  await open(page, 'c=DEU')
  await page.getByRole('button', { name: 'Что если…' }).click()
  await expect(heading(page, 'Минус Германия')).toBeVisible()
  expect(param(page, 'c')).toBeNull()
})

test('the slider changes the numbers, the link and the caution', async ({ page }) => {
  await open(page, 'x=CHN')
  const first = about(page).getByRole('listitem').first()
  await expect(first).toContainText('КНДР')
  const slider = page.getByRole('slider', { name: /Замена от других/ })
  const lead = page.locator('.about .lead')
  const before = await lead.textContent()
  await expect(about(page)).toContainText(/Замена в\s10% — допущение/)
  await slider.press('End')
  await expect(about(page)).toContainText(/Замена в\s50% — допущение/)
  await expect.poll(() => lead.textContent()).not.toBe(before)
  await expect.poll(() => param(page, 'r')).toBe('50')
  await expect(about(page)).toContainText('Это первый удар, а не прогноз')
})

test('a name in the list leads to that country, and the caution stays', async ({ page }) => {
  await open(page, 'x=CHN')
  await page.getByRole('button', { name: 'Кто потеряет покупателя' }).click()
  await about(page).getByRole('listitem').getByRole('button', { name: 'Монголия' }).click()
  await expect(heading(page, 'Монголия')).toBeVisible()
  await expect(about(page)).toContainText(/Не доедет \d+(,\d)?% покупок, нечем заменить \d+(,\d)?%/)
  await expect(about(page)).toContainText('Потеряет покупателя, который брал 92')
  await expect(about(page)).toContainText('Это первый удар, а не прогноз')
  await page.waitForTimeout(3000)
  await page.mouse.move(1280 * 0.7, 330)
  await expect(about(page)).toContainText(/из 1000 предметов/)
})

test('a slice that did not load leaves the map as it was', async ({ page }) => {
  await open(page, 'y=2024&d=buys')
  await page.route('**/data/what/CHN.bin', (r) => r.abort())
  const before = await page.evaluate(() => (window.sostav.world as unknown as { planet: { turnover: { to: Uint8Array } } }).planet.turnover.to.join())
  await page.evaluate(() => window.sostav.store.set({ what: { who: 'CHN' } }))
  await expect(about(page)).toContainText('Данные не загрузились')
  await expect(heading(page, 'Что покупают страны')).toBeVisible()
  expect(await page.evaluate(() => (window.sostav.world as unknown as { planet: { turnover: { to: Uint8Array } } }).planet.turnover.to.join())).toBe(before)
  await page.unroute('**/data/what/CHN.bin')
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(heading(page, 'Минус Китай')).toBeVisible()
  await expect(about(page)).not.toContainText('Данные не загрузились')
})

test('the colour of a loss is nowhere else', async ({ page }) => {
  const coloured = () => page.evaluate((c) => [...document.querySelectorAll('#ui *')].filter((e) => getComputedStyle(e).color === c && e.textContent).map((e) => e.textContent!), signal)
  await open(page, 'c=UZB')
  expect(await coloured()).toEqual([])
  await page.evaluate(() => window.sostav.store.set({ what: { who: 'CHN' } }))
  await expect(page.locator('.about b').first()).toBeVisible()
  await page.getByRole('button', { name: 'Вся планета' }).click()
  await expect(page.locator('.marks b').first()).toBeVisible({ timeout: 9000 })
  const texts = await coloured()
  expect(texts.length).toBeGreaterThan(12)
  for (const t of texts) expect(t).toMatch(/\d.*(%|\$)$/) // figures only
})

for (const [width, height] of [[1280, 720], [1920, 1080], [1366, 620], [960, 540], [844, 390], [390, 844]] as const)
  test(`the answer has room on ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    for (const query of ['x=CHN', 'x=ARE-COD', 'x=PNG.chemicals', 'x=CHN&c=KAZ']) {
      await open(page, query)
      await expect(page.locator('.caution')).toBeVisible()
      const [name, words, row] = await Promise.all(['.about h2', '.about', '.ui footer'].map(async (s) => (await page.locator(s).boundingBox())!))
      const header = (await page.locator('.ui header').boundingBox())!
      expect(words!.y + words!.height, `${query}: the words end above the row`).toBeLessThanOrEqual(row!.y)
      expect(name!.y, `${query}: the headline begins below the header`).toBeGreaterThanOrEqual(header.y + header.height - 2)
      expect(row!.y + row!.height, `${query}: the row is on the screen`).toBeLessThanOrEqual(height)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      const more = page.getByRole('button', { name: 'Все 10' })
      if (!(await more.isVisible())) continue
      await more.click()
      await expect(page.locator('.about li')).toHaveCount(10)
      const open10 = (await page.locator('.about').boundingBox())!
      expect(open10.y + open10.height, `${query}: the whole list ends above the row`).toBeLessThanOrEqual(row!.y)
    }
  })

test('white and yellow can be read on the water', async ({ page }) => {
  for (const [width, height] of [[1280, 720], [960, 540], [390, 844]] as const) {
    await page.setViewportSize({ width, height })
    await open(page, 'x=CHN')
    await expect(page.locator('.marks b').first()).toBeVisible({ timeout: 9000 })
    await page.waitForTimeout(1500) // the stage has come in and the first headline has gone
    const boxes = await page.evaluate(() => [...document.querySelectorAll('.about b, .about .caution, .about li button, .ask span')].flatMap((e) => {
      const { x, y, width, height } = e.getBoundingClientRect()
      return width ? [{ x, y, width, height, color: getComputedStyle(e).color, text: e.textContent! }] : []
    }))
    await page.addStyleTag({ content: '.ui * { color: transparent !important }' })
    const picture = (await page.screenshot()).toString('base64')
    const worst = await page.evaluate(async ([picture, boxes]) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob())
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!
      pen.drawImage(image, 0, 0)
      const light = (rgb: ArrayLike<number>) => [0.2126, 0.7152, 0.0722].reduce((sum, w, k) => {
        const c = rgb[k]! / 255
        return sum + w * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
      }, 0)
      return boxes.map(({ x, y, width, height, color, text }) => {
        const { data } = pen.getImageData(x, y, width, height)
        const words = light(color.match(/\d+/g)!.map(Number))
        const behind = Array.from({ length: data.length / 4 }, (_, n) => light(data.subarray(n * 4))).sort((a, b) => a - b)
        const at = behind[Math.floor(behind.length * 0.95)]!
        return { text, ratio: (Math.max(words, at) + 0.05) / (Math.min(words, at) + 0.05) }
      })
    }, [picture, boxes] as const)
    expect(worst.length).toBeGreaterThan(8)
    for (const { text, ratio } of worst) expect(ratio, `${width}: ${text}`).toBeGreaterThanOrEqual(4.5)
  }
})

test('the words of an answer leave where they stood', async ({ page }) => {
  await open(page, 'x=CHN')
  await expect(page.locator('.about li')).toHaveCount(10)
  await page.waitForTimeout(900)
  const seen = await page.evaluate(async () => {
    const list = document.querySelector('.about ol')!
    const name = document.querySelector('.about h2 .name')!
    const ask = document.querySelector('.ask')!
    const at = () => [list, name, ask].map((e) => (e.isConnected ? `${Math.round(e.getBoundingClientRect().top)} ${getComputedStyle(e).fontSize}` : null))
    const [before, all] = [at(), [new Set<string>(), new Set<string>(), new Set<string>()]]
    ;(list.querySelector('li:nth-child(2) button') as HTMLElement).click()
    for (const end = performance.now() + 215; performance.now() < end; ) { // the name is behind its edge then
      await new Promise(requestAnimationFrame)
      at().forEach((v, k) => v && all[k]!.add(v))
    }
    return { before, all: all.map((s) => [...s]) }
  })
  seen.all.forEach((v, k) => expect(v).toEqual([seen.before[k]]))
})

test('the list keeps its place while the slider moves', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await open(page, 'x=CHN')
  const tops = new Set<number>()
  for (let spare = 0; spare <= 50; spare += 5) {
    await page.evaluate((spare) => window.sostav.store.set({ spare }), spare)
    await expect(page.locator('.caution')).toContainText(`Замена в ${spare}%`)
    await page.waitForTimeout(60)
    tops.add(Math.round((await page.locator('.about ol').boundingBox())!.y))
  }
  expect(tops.size).toBe(1)
})

test('the row of questions and the row of years take turns softly', async ({ page }) => {
  await open(page, 'c=VNM')
  const both = await page.evaluate(async () => {
    window.sostav.store.set({ what: { who: 'CHN' } })
    let most = 0
    for (const end = performance.now() + 400; performance.now() < end; ) {
      await new Promise(requestAnimationFrame)
      most = Math.max(most, document.querySelectorAll('footer > *').length)
    }
    return { most, height: document.querySelector('footer')!.getBoundingClientRect().height, left: document.querySelectorAll('footer > *').length }
  })
  expect(both.most).toBe(2) // the old one fades out over the new one
  expect(both.left).toBe(1)
})

test('without the slice the words are about the map that is shown', async ({ page }) => {
  await open(page, 'y=1995')
  await page.route('**/data/what/CHN.bin', (r) => r.abort())
  await page.evaluate(() => window.sostav.store.set({ what: { who: 'CHN' } }))
  await expect(about(page)).toContainText('Данные не загрузились')
  await expect(heading(page, 'Что покупают страны')).toBeVisible()
  await expect.poll(() => page.evaluate(() => { const { direction, year, loss } = (window.sostav.world as unknown as { trade: { direction: string; year: number; loss: unknown } }).trade; return { direction, year, loss } })).toEqual({ direction: 'buys', year: 2024, loss: null })
})

test('a link whose slice does not load still opens the planet, and it can be asked for again', async ({ page }) => {
  await page.route('**/data/what/CHN.bin', (r) => r.abort())
  await open(page, 'x=CHN')
  await expect(about(page)).toContainText('Данные не загрузились')
  await page.unroute('**/data/what/CHN.bin')
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(heading(page, 'Минус Китай')).toBeVisible()
  await expect.poll(() => page.evaluate(() => !!(window.sostav.world as unknown as { trade: { loss: unknown } }).trade.loss)).toBe(true)
})

test('the opened list stays open while the slider moves, and closes with the next question', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 620 })
  await open(page, 'x=CHN')
  await page.getByRole('button', { name: 'Все 10' }).click()
  await page.evaluate(() => window.sostav.store.set({ spare: 30 }))
  await expect(page.locator('.caution')).toContainText('Замена в 30%')
  await expect(page.locator('.about li').nth(9)).toBeVisible()
  await page.evaluate(() => window.sostav.store.set({ what: { who: 'USA' } }))
  await expect(heading(page, 'Минус США')).toBeVisible()
  await expect(page.locator('.about li').nth(9)).toBeHidden()
})

test('a finger on the empty land hides the answer only until it touches the sea or asks something else', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await open(page, 'x=CHN')
  await page.waitForTimeout(1200)
  const find = (kind: string | null) => page.evaluate((kind) => {
    const { world } = window.sostav as unknown as { world: { hit(x: number, y: number): { kind: string } | null } }
    for (let y = 440; y < 620; y += 5) for (let x = 20; x < 370; x += 5) if ((world.hit(x, y)?.kind ?? null) === kind && [[-6, 0], [6, 0], [0, 6], [0, -6]].every(([a, b]) => (world.hit(x + a!, y + b!)?.kind ?? null) === kind)) return [x, y] as const
    return null
  }, kind)
  const [land, sea] = [(await find('gone'))!, (await find(null))!]
  await page.touchscreen.tap(...land)
  await expect(heading(page, 'Китай')).toBeVisible()
  await page.touchscreen.tap(...sea)
  await expect(heading(page, 'Минус Китай')).toBeVisible()
  await page.waitForTimeout(600)
  await page.touchscreen.tap(...land)
  await expect(heading(page, 'Китай')).toBeVisible()
  await page.evaluate(() => window.sostav.store.set({ what: { who: 'USA' } }))
  await expect(heading(page, 'Минус США')).toBeVisible()
  await page.waitForTimeout(2500)
  await expect(heading(page, 'Минус США')).toBeVisible()
  await context.close()
})

test('the headline of an answer follows the turning of a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'x=CHN')
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForTimeout(900)
  const [name, header] = await Promise.all(['.about h2 .name', '.ui header'].map(async (s) => (await page.locator(s).boundingBox())!))
  expect(name!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 6)
})

test('on a phone the words of an answer do not lie on a tall country', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const query of ['x=CHN&c=VNM', 'x=CHN&c=CHL']) {
    await open(page, query)
    await page.waitForTimeout(1500)
    const covered = await page.evaluate(() => {
      const { world } = window.sostav as unknown as { world: { hit(x: number, y: number): object | null } }
      let covered = 0
      for (const p of document.querySelectorAll('.about p')) {
        const { left, right, top, bottom } = p.getBoundingClientRect()
        for (let x = left; x < right; x += 5) for (let y = top; y < bottom; y += 5) if (world.hit(x, y)) covered++
      }
      return covered
    })
    expect(covered, query).toBe(0)
    const [words, row] = await Promise.all(['.caution', '.ui footer'].map(async (s) => (await page.locator(s).boundingBox())!))
    expect(words!.y + words!.height, query).toBeLessThanOrEqual(row!.y)
  }
})

test('a page that opens on the map never shows two titles at once', async ({ page }) => {
  await page.addInitScript(() => {
    const seen: number[] = ((window as unknown as { both: number[] }).both = [])
    const look = () => {
      const about = document.querySelector('.about')
      const cover = document.querySelector('#cover .title .line > span')
      if (about && cover) {
        const { height } = cover.getBoundingClientRect()
        const gone = cover.getBoundingClientRect().top - cover.parentElement!.getBoundingClientRect().top
        const there = getComputedStyle(document.querySelector('#cover')!).visibility === 'hidden' ? 0 : Math.max(0, 1 - gone / height)
        seen.push(Math.min(there, Number(getComputedStyle(about).opacity)))
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await page.goto('/?y=2024')
  await page.waitForSelector('html[data-ready]', { timeout: 25_000, state: 'attached' })
  await expect.poll(() => page.locator('.about').evaluate((e) => Number(getComputedStyle(e).opacity))).toBe(1)
  expect(Math.max(...(await page.evaluate(() => (window as unknown as { both: number[] }).both)))).toBeLessThan(0.15)
})
