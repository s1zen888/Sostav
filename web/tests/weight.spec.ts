import { gzipSync } from 'node:zlib'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { build, preview, type PreviewServer } from 'vite'

const MB = 1e6
const PORT = 5191

/** What a file of the built site costs on the way: the host packs text by itself and sends everything else as it is. */
const cost = (path: string): number => (/\.(html|js|css|json|svg)$/.test(path) ? gzipSync(readFileSync(`dist${path}`)).length : statSync(`dist${path}`).size)
const every = (dir: string): string[] => readdirSync(`dist${dir}`, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? every(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
const sum = (files: Iterable<string>) => [...files].reduce((n, f) => n + cost(f), 0)

/** Files a page has asked for, each once. */
function listen(page: Page): Set<string> {
  const seen = new Set<string>()
  page.on('request', (r) => {
    const { protocol, pathname } = new URL(r.url())
    if (protocol === 'http:') seen.add(pathname === '/' ? '/index.html' : pathname)
  })
  return seen
}
const fine = (page: Page) => page.waitForSelector('html[data-ready][data-fine]', { state: 'attached', timeout: 25_000 })

let server: PreviewServer
test.beforeAll(async () => {
  test.setTimeout(180_000) // a busy computer builds the site slowly
  await build({ logLevel: 'silent' })
  server = await preview({ logLevel: 'silent', preview: { port: PORT, strictPort: true, host: '127.0.0.1' } })
})
test.afterAll(() => server.close())

for (const { device, limits, quality, viewport, unused } of [
  { device: 'a desk', quality: 3, limits: { first: 2.5, country: 1.5, all: 12 }, viewport: { width: 1280, height: 720 }, unused: /-3\.bin$/ },
  { device: 'a phone', quality: 1, limits: { first: 1.8, country: 1, all: 7 }, viewport: { width: 390, height: 844 }, unused: /-4\.bin$/ },
])
  test(`the built site on ${device} works and stays within its weight`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.setViewportSize(viewport)
    const story = listen(page)
    await page.goto(`http://127.0.0.1:${PORT}/?q=${quality}`)
    await fine(page)
    // The first scenes together with all their close-ups; what the later ones need is asked for after that, Vietnam first.
    await page.waitForSelector('html[data-supplied]', { state: 'attached', timeout: 25_000 })
    const asks = [...story]
    const first = sum(asks.slice(0, asks.indexOf('/data/slots/VNM.bin')))

    // The whole story, to its last scene.
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await expect.poll(async () => Number(await page.locator('html').getAttribute('data-p')), { timeout: 15_000 }).toBe(16)
    await page.waitForTimeout(1500)
    const told = sum(story)

    page.removeAllListeners('request')
    const map = listen(page)
    await page.goto(`http://127.0.0.1:${PORT}/?q=${quality}&y=2024`)
    await fine(page)
    const opened = sum(map)
    await page.evaluate(() => (window as unknown as { sostav: { store: { set(patch: object): void } } }).sostav.store.set({ country: 'DEU' }))
    await page.waitForTimeout(6000) // the other years come during this time as well
    const country = sum(map) - opened

    // The largest question a reader can ask: what everyone buys and what China sells, reckoned by the thread of the built site.
    const before = sum(map)
    await page.goto(`http://127.0.0.1:${PORT}/?q=${quality}&x=CHN`)
    await fine(page)
    await expect(page.locator('.asked li')).not.toHaveCount(0)
    const asked = [...map].filter((f) => f.startsWith('/data/what/'))
    const question = sum(map) - before

    // A reader takes the files of "what if" one by one, so they have a limit of their own.
    const [what, rest] = [every('/data/what'), every('').filter((f) => !unused.test(f) && !f.startsWith('/data/what/'))]
    const all = sum(rest)
    const largest = Math.max(...what.filter((f) => !f.endsWith('/totals.bin')).map(cost)) + cost('/data/what/totals.bin')
    console.log(device, JSON.stringify({ first, told, country, question, largest, all, what: sum(what) }))
    expect(errors).toEqual([])
    expect(map.size).toBeGreaterThan(40)
    expect(first / MB).toBeLessThanOrEqual(limits.first)
    expect(told / MB).toBeLessThanOrEqual(limits.all)
    expect(country / MB).toBeLessThanOrEqual(limits.country)
    expect(asked.sort()).toEqual(['/data/what/CHN.bin', '/data/what/totals.bin'])
    expect(Math.max(question, largest) / MB).toBeLessThanOrEqual(limits.country)
    expect(all / MB).toBeLessThanOrEqual(limits.all)
  })
