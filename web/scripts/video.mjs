// Films the shot frame by frame at 60 fps. Usage: node scripts/video.mjs <out.mp4> [seconds] [WxH]
import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'

const [out, seconds = '12', size = '1920x1080'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const total = Number(seconds) * 60
const film = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '21', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] })
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width, height } })
page.on('pageerror', (e) => { console.log('pageerror', e.stack?.slice(0, 900)); process.exit(1) })
await page.goto('http://127.0.0.1:5190/?hold=1&u=0&q=3')
await page.waitForSelector('html[data-ready][data-fine]', { timeout: 25000, state: 'attached' })
await page.waitForTimeout(1200)
for (let k = 0; k < total; k++) {
  // The first and the last second hold still, the flight between them starts and stops softly.
  const t = Math.min(1, Math.max(0, (k / 60 - 0.6) / (Number(seconds) - 1.8)))
  const u = t + (t * t * (3 - 2 * t) - t) * 0.5
  await page.evaluate(async (x) => {
    window.sostav.show(x)
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
  }, u)
  const shot = await page.screenshot({ type: 'jpeg', quality: 94 })
  if (!film.stdin.write(shot)) await new Promise((r) => film.stdin.once('drain', r))
}
film.stdin.end()
await new Promise((r) => film.once('close', r))
await browser.close()
