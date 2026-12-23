import { expect, test, type Page } from '@playwright/test'

async function colours(page: Page): Promise<number> {
  const png = (await page.screenshot()).toString('base64')
  return page.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!
    c.drawImage(img, 0, 0)
    const px = new Uint32Array(c.getImageData(0, 0, img.width, img.height).data.buffer)
    return new Set(px.filter((_, n) => n % 7 === 0)).size
  }, png)
}

const ready = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })

for (const [query, backend] of [['', 'webgpu'], ['?gl=webgl', 'webgl2']] as const) {
  test(`draws a scene on ${backend}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.goto(`/${query}`)
    await ready(page)
    await expect(page.locator('html')).toHaveAttribute('data-backend', backend)
    expect(await colours(page)).toBeGreaterThan(50)
    expect(errors).toEqual([])
  })
}

test('says so when the browser has no 3D at all', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined })
    const none = () => null
    HTMLCanvasElement.prototype.getContext = none as never
    OffscreenCanvas.prototype.getContext = none as never
  })
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Этому браузеру не хватает 3D')
})

test('comes back after the graphics card resets', async ({ page }) => {
  await page.goto('/?gl=webgl')
  await ready(page)
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-ready')
    document.querySelector('canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext()
  })
  await ready(page)
  expect(await colours(page)).toBeGreaterThan(50)
})
