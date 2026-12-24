import { expect, test, type Page } from '@playwright/test'

interface Hook { sostav: { show(u: number): void } }

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/?${query}`)
  await page.waitForSelector('html[data-ready]', { timeout: 25000 })
}

async function frame(page: Page, ...path: number[]): Promise<string> {
  await page.evaluate(async (steps) => {
    for (const u of steps) {
      ;(window as unknown as Hook).sostav.show(u)
      for (let k = 0; k < 3; k++) await new Promise(requestAnimationFrame)
    }
  }, path)
  return (await page.screenshot()).toString('base64')
}

/** Mean difference and mean brightness, 0…1. */
const compare = (page: Page, a: string, b: string) =>
  page.evaluate(async (shots) => {
    const [x, y] = await Promise.all(
      shots.map(async (s) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob())
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!
        c.drawImage(img, 0, 0)
        return c.getImageData(0, 0, img.width, img.height).data
      }),
    )
    let [apart, one, two] = [0, 0, 0]
    for (let k = 0; k < x!.length; k++) {
      if (k % 4 === 3) continue
      apart += Math.abs(x![k]! - y![k]!)
      one += x![k]!
      two += y![k]!
    }
    const n = x!.length * 0.75 * 255
    return { apart: apart / n, one: one / n, two: two / n }
  }, [a, b])

test('a frame does not depend on where the reader came from', async ({ page }) => {
  await open(page, 'hold=1')
  await page.addStyleTag({ content: '#stage{transition:none!important} #cover, #ui{display:none}' })
  const ahead = await frame(page, 0.1, 0.42)
  const back = await frame(page, 0.95, 0.42)
  expect((await compare(page, ahead, back)).apart).toBeLessThan(0.0005)
})

test('both engines draw the same picture', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()])
  await open(a, 'hold=1')
  await open(b, 'hold=1&gl=webgl')
  expect(await b.locator('html').getAttribute('data-backend')).toBe('webgl2')
  await Promise.all([a, b].map((p) => p.addStyleTag({ content: '#stage{transition:none!important} #cover, #ui{display:none}' })))
  for (const u of [0, 0.42, 0.62, 1]) {
    const r = await compare(a, await frame(a, u), await frame(b, u))
    expect(Math.abs(r.one - r.two), `brightness at ${u}`).toBeLessThan(0.03)
    expect(r.apart, `pixels at ${u}`).toBeLessThan(0.03)
  }
})

test('resizing the window keeps the place in the story', async ({ page }) => {
  await open(page)
  const u = async () => Number(await page.locator('html').getAttribute('data-u'))
  await page.evaluate(() => scrollTo(0, (document.querySelector<HTMLElement>('#story')!.offsetHeight - innerHeight) * 0.5))
  await expect.poll(u).toBeCloseTo(0.5, 2)
  await page.setViewportSize({ width: 700, height: 1000 })
  await page.waitForTimeout(600)
  expect(await u()).toBeCloseTo(0.5, 2)
})

test('a five-second pause does not make the camera jump', async ({ page }) => {
  await open(page)
  const moved = await page.evaluate(async () => {
    const u = () => Number(document.documentElement.dataset.u)
    scrollTo(0, (document.querySelector<HTMLElement>('#story')!.offsetHeight - innerHeight) * 0.08)
    await new Promise(requestAnimationFrame)
    const before = u()
    for (const t = performance.now(); performance.now() - t < 5000; );
    await new Promise(requestAnimationFrame)
    await new Promise((r) => setTimeout(r))
    return Math.abs(u() - before)
  })
  expect(moved).toBeGreaterThan(0)
  expect(moved).toBeLessThanOrEqual(0.02)
})
