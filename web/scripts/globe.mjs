// Stills of the planet from given places, for looking at borders. Usage:
// node scripts/globe.mjs <out-dir> [--gl=webgl] [--size=1600x900] [--dpr=1] [--port=5190] [--query=y=2024] [--only=europe-near,…]
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

/** name: longitude, latitude, closeness of the camera (1 = the whole planet, 6 = the nearest) */
const PLACES = {
  'atlantic-far': [-30, 20, 1], 'asia-far': [90, 25, 1], 'pacific-far': [180, 10, 1],
  'europe-mid': [14, 48, 2.2], 'africa-mid': [20, 3, 2], 'seasia-mid': [115, 5, 2.4], 'india-mid': [80, 22, 2.4], 'brazil-mid': [-55, -14, 2.2], 'japan-mid': [137, 37, 3],
  'europe-near': [10, 49, 4.5], 'balkans-near': [20, 43, 5], 'italy-near': [12.5, 42, 5], 'seasia-near': [105, 12, 4.5], 'caribbean-near': [-70, 18, 5], 'westafrica-near': [0, 9, 4.5],
  'antimeridian-near': [180, 67, 4], 'fiji-near': [179, -17, 5], 'north-pole': [0, 80, 1.6], 'south-pole': [-60, -67, 1.6],
}
const args = process.argv.slice(2)
const flag = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const out = args.find((a) => !a.startsWith('--'))
const [width, height] = flag('size', '1600x900').split('x').map(Number)
const only = flag('only', '').split(',').filter(Boolean)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(flag('dpr', '1')), reducedMotion: 'reduce' })
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('powerPreference') && console.log(m.type(), m.text().slice(0, 900)))
page.on('pageerror', (e) => console.log('pageerror', e.stack?.slice(0, 900)))
await page.goto(`http://127.0.0.1:${flag('port', '5190')}/?q=3&${flag('query', 'y=2024')}${flag('gl', '') && `&gl=${flag('gl', '')}`}`)
await page.waitForSelector('html[data-ready][data-fine]', { timeout: 40000, state: 'attached' })
await page.waitForTimeout(1500)
if (!args.includes('--ui')) await page.addStyleTag({ content: '.ui, #ui { visibility: hidden !important }' })
for (const [name, [lon, lat, zoom]] of Object.entries(PLACES)) {
  if (only.length && !only.some((o) => name.startsWith(o))) continue
  // The camera looks at the planet from 13 degrees north of the place it is given.
  await page.evaluate(([lon, lat, zoom]) => { const { world } = window.sostav; world.pilot.set({ lon, lat, u: 1, zoom }); world.touch() }, [lon, lat - 13, zoom])
  await page.waitForTimeout(450)
  await page.screenshot({ path: `${out}/${name}.png` })
}
await browser.close()
