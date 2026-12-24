// Still frames of the shot. Usage: node scripts/capture.mjs <out-dir> [--gl=webgl] [--size=1600x900] [--story] u1 u2 …
// With --story the numbers are places in the story, 0…16 screens, and the words of the page are in the picture.
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const args = process.argv.slice(2)
const flag = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback
const story = args.includes('--story')
const [out, ...at] = args.filter((a) => !a.startsWith('--'))
const [width, height] = flag('size', '1600x900').split('x').map(Number)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width, height } })
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 600)))
page.on('pageerror', (e) => {
  console.log('pageerror', e.stack?.slice(0, 900))
  process.exit(1)
})
await page.goto(`http://127.0.0.1:5190/?hold=1&${story ? 'p=16' : 'u=0'}${flag('gl') ? `&gl=${flag('gl')}` : ''}${flag('q') ? `&q=${flag('q')}` : ''}`)
await page.waitForSelector('html[data-ready][data-fine]', { timeout: 25000, state: 'attached' })
await page.waitForTimeout(1000)
await page.addStyleTag({ content: story ? '#stage { transition: none !important }' : '#ui { display: none }' }) // these are pictures of the scene
console.log('backend', await page.locator('html').getAttribute('data-backend'))
for (const u of at) {
  await page.evaluate(async ([x, story]) => {
    window.sostav[story ? 'tell' : 'show'](x)
    for (let k = 0; k < 3; k++) await new Promise(requestAnimationFrame)
  }, [Number(u), story])
  if (story) await page.waitForTimeout(1000) // the row at the end comes softly
  await page.screenshot({ path: `${out}/${story ? 'p' : 'u'}${Number(u).toFixed(3)}.png` })
}
await browser.close()
