// Frames of what happens after a choice on the map. Usage: node scripts/flight.mjs <out-prefix> <start query> <json patch> <seconds,…>
import { chromium } from '@playwright/test'

const [out, query, patch, times] = process.argv.slice(2)
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1200, height: 675 } })
page.on('pageerror', (e) => console.log('pageerror', e.stack?.slice(0, 900)))
await page.goto(`http://127.0.0.1:5190/?hold=1&q=3&${query}`)
await page.waitForSelector('html[data-ready][data-fine]', { timeout: 25000, state: 'attached' })
await page.waitForTimeout(1000)
await page.evaluate((p) => window.sostav.store.set(JSON.parse(p)), patch)
await page.waitForTimeout(400)
let clock = 0
for (const t of times.split(',').map(Number)) {
  await page.evaluate(async ([from, to]) => {
    for (let c = from; c < to - 1e-6; c += 1 / 60) window.sostav.world.step(1000 + c, 1 / 60)
    for (let k = 0; k < 2; k++) await new Promise(requestAnimationFrame)
  }, [clock, t])
  clock = t
  await page.screenshot({ path: `${out}-${t.toFixed(2)}.png` })
}
await browser.close()
