// Still pictures of the map. Usage: node scripts/map.mjs <out-dir> [--gl=webgl] [--size=1600x900] "c=RUS" "c=CHL&d=buys" "y=1995" …
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const args = process.argv.slice(2)
const flag = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback
const [out, ...views] = args.filter((a) => !a.startsWith('--'))
const [width, height] = flag('size', '1600x900').split('x').map(Number)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width, height } })
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('powerPreference') && console.log(m.type(), m.text().slice(0, 600)))
page.on('pageerror', (e) => console.log('pageerror', e.stack?.slice(0, 900)))
for (const view of views) {
  await page.goto(`http://127.0.0.1:5190/?${view}&q=3${flag('gl') ? `&gl=${flag('gl')}` : ''}`)
  await page.waitForSelector('html[data-ready][data-fine]', { timeout: 25000, state: 'attached' })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${out}/${view.replace(/\W/g, '_')}.png` })
}
await browser.close()
