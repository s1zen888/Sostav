import { expect, test, type Page } from '@playwright/test'

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/?${query}`)
  await page.waitForSelector('html[data-ready][data-fine]', { timeout: 25_000, state: 'attached' })
}

interface Live { rig: { country: number; object: { matrix: object }; items: { raised: { x: number; y: number; z: number } }[]; turnover: { to: Uint8Array } }; leaving: boolean }
declare const window: Window & { sostav: { world: { live: Live[]; pilot: { resting: boolean } } } }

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
  expect(param(page, 'y')).toBe('1996')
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
