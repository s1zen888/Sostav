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

/** Drawn and faded in: a picture taken during the fade is almost empty. */
async function ready(page: Page): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.locator('#stage')).toHaveCSS('opacity', '1')
}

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

test('a reset while the page is still loading leaves one working scene', async ({ page }) => {
  await page.addInitScript(() => {
    const signals: (AbortSignal | undefined)[] = []
    const add = window.addEventListener.bind(window)
    window.addEventListener = ((type: string, f: EventListener, o?: AddEventListenerOptions) => {
      if (type === 'scroll') signals.push(o?.signal)
      add(type, f, o)
    }) as typeof window.addEventListener
    Object.assign(window, { liveScrolls: () => signals.filter((s) => !s?.aborted).length })
  })
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/models/*.glb', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/?gl=webgl')
  await page.waitForRequest('**/models/planet.glb')
  await page.evaluate(() => document.querySelector('canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
  await page.waitForTimeout(600)
  release()
  await ready(page)
  await page.waitForTimeout(1500)
  expect(await page.evaluate(() => (window as unknown as { liveScrolls(): number }).liveScrolls())).toBe(1)
  await expect(page.locator('#notice')).toBeHidden()
  expect(await colours(page)).toBeGreaterThan(50)
})

test('a browser that caps the page at 30 frames does not lose quality', async ({ page }) => {
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (cb) => {
      const from = performance.now()
      const wait = (t: number): number => raf(performance.now() - from < 30 ? wait : () => cb(t))
      return raf(wait)
    }
  })
  await page.goto('/')
  await ready(page)
  const width = () => page.locator('canvas').evaluate((c) => (c as HTMLCanvasElement).width)
  const before = await width()
  await page.evaluate(async () => {
    const end = document.querySelector<HTMLElement>('#story')!.offsetHeight - innerHeight
    for (let k = 0; k <= 60; k++) {
      scrollTo(0, (end * k) / 60)
      await new Promise((r) => setTimeout(r, 100))
    }
  })
  expect(await width()).toBe(before)
})

test('the last scene names the data sources, and only the last one', async ({ page }) => {
  await page.goto('/?u=1')
  await ready(page)
  const sources = page.locator('.sources')
  await expect(sources).toContainText('BACI')
  await expect(sources).toContainText('HS92')
  await expect(sources).toContainText('World Population Prospects 2024')
  await expect(sources).toHaveCSS('opacity', '1')
  await expect(sources).toBeInViewport({ ratio: 1 })
  await expect(sources.getByRole('link')).toHaveCount(4)
  await page.goto('/?u=0.5')
  await ready(page)
  await expect(sources).toHaveCSS('opacity', '0')
})
