// Times the opening flight, with "map" a tour of the map, with "story" the whole story there and back.
// Usage: node scripts/bench.mjs <strong|weak> <webgpu|webgl> [seconds|map|story]
import { chromium } from '@playwright/test'

const [card, engine] = process.argv.slice(2)
const pick = card === 'weak' ? ['--use-webgpu-power-preference=force-low-power', '--force_low_power_gpu'] : ['--use-webgpu-power-preference=force-high-performance', '--force_high_performance_gpu']
const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', ...pick],
})
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
page.on('pageerror', (e) => { console.log('pageerror', e.stack?.slice(0, 900)); process.exit(1) })
await page.goto(`http://127.0.0.1:5190/?bench=${process.argv[4] === 'map' ? 'map&y=2024' : process.argv[4] === 'story' ? 'story' : `1&secs=${process.argv[4] ?? 20}`}${engine === 'webgl' ? '&gl=webgl' : ''}`)
await page.waitForSelector('html[data-bench]', { timeout: 150000, state: 'attached' })
console.log(await page.locator('html').getAttribute('data-bench'))
await browser.close()
