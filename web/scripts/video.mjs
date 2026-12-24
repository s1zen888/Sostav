// Films a visit to the map: the world without China, how much the other suppliers can deliver, Vietnam without China, then
// Uzbekistan beside Kazakhstan, 1995–2024. Every frame is drawn in its own time, however long it takes, so the film runs at
// an even 60 fps on any card. The pointer is drawn for the film only.
// Usage: node scripts/video.mjs <out.mp4> [WxH] [one frame of how many, for a quick look]
import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'

const [out, size = '1920x1080', every = '1'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const STEP = 16 // ms, the length of a frame for the page
const SECONDS = 40
const film = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(60 / every), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '21', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] })
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width, height } })
page.on('pageerror', (e) => { console.log('pageerror', e.stack?.slice(0, 900)); process.exit(1) })
await page.clock.install()
await page.goto('http://127.0.0.1:5190/?q=3&y=2024')
await page.waitForSelector('html[data-ready][data-fine]', { timeout: 25000, state: 'attached' })
await page.waitForTimeout(1500)
await page.clock.pauseAt(new Date(Date.now() + 1000))
await page.evaluate(() => {
  const arrow = document.createElement('div')
  arrow.id = 'arrow'
  arrow.innerHTML = '<svg width="26" height="26" viewBox="0 0 26 26"><path d="M4 2v19l5-4.6 3.2 7.2 3.4-1.5-3.2-7H19z" fill="#fff" stroke="#000" stroke-width="1.5"/></svg>'
  arrow.style.cssText = 'position:fixed;left:-4px;top:-2px;z-index:99;pointer-events:none;translate:-99px 0'
  document.body.append(arrow)
  // Style animations live on the browser's own clock, so they are led by hand as well.
  const led = new Map()
  window.lead = (ms) => {
    for (const a of document.getAnimations()) {
      if (!led.has(a)) { a.pause(); led.set(a, 0) }
      const t = led.get(a) + ms
      led.set(a, t)
      if (t >= a.effect.getComputedTiming().endTime) a.finish()
      else a.currentTime = t
    }
  }
})

const soft = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t) }
let at = [width * 0.62, height * 0.9]
let clock = 0
const mouse = async (x, y) => {
  at = [x, y]
  await page.mouse.move(x, y)
  await page.evaluate(([x, y]) => (document.getElementById('arrow').style.translate = `${x}px ${y}px`), at)
}
let drawn = 0
async function frame() {
  await page.clock.runFor(STEP)
  await page.evaluate((ms) => window.lead(ms), STEP)
  clock += STEP / 1000
  if (drawn++ % every) return
  const shot = await page.screenshot({ type: 'jpeg', quality: 94 })
  if (!film.stdin.write(shot)) await new Promise((r) => film.stdin.once('drain', r))
}
/** Plays until the given second; `during` gets the part of the time that has passed. */
async function until(end, during) {
  const start = clock
  while (clock < end) {
    await during?.((clock - start) / (end - start))
    await frame()
  }
}
const glide = (end, [x, y]) => { const [a, b] = at; return until(end, (t) => mouse(a + (x - a) * soft(t), b + (y - b) * soft(t))) }
const press = async () => { await page.mouse.down(); await frame(); await page.mouse.up() }
const middle = async (locator) => { const b = await locator.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
/** A place on the screen well inside a country. */
const land = (iso3) => page.evaluate((iso3) => {
  const { world } = window.sostav
  const found = []
  for (let y = 0; y < innerHeight; y += 8) for (let x = 0; x < innerWidth; x += 8) {
    const hit = world.hit(x, y)
    if (hit?.kind === 'land' && hit.country === world.index(iso3)) found.push([x, y])
  }
  if (!found.length) return null
  const mean = [0, 1].map((k) => found.reduce((s, p) => s + p[k], 0) / found.length)
  return found.sort((a, b) => Math.hypot(a[0] - mean[0], a[1] - mean[1]) - Math.hypot(b[0] - mean[0], b[1] - mean[1]))[0]
}, iso3)
async function drag(end, dx, dy) {
  const [a, b] = at
  await page.mouse.down()
  await until(end, (t) => mouse(a + dx * soft(t), b + dy * soft(t)))
  await page.mouse.up()
}
async function choose(end, iso3) {
  const spot = await land(iso3)
  if (!spot) throw new Error(`${iso3} is not in sight`)
  await glide(end, spot)
  await press()
}

const button = (name) => page.getByRole('button', { name, exact: true })
/** Types a name into the open list, letter by letter, and takes the first country. */
async function type(end, text) {
  for (const letter of text) {
    await page.keyboard.type(letter)
    await until(clock + 0.14)
  }
  await until(end)
  await page.keyboard.press('Enter')
}
/** Frames go by while the other thread reckons, so its answers are waited for in real time. */
const answered = async () => {
  for (let k = 0; k < 12; k++) {
    await page.waitForTimeout(35)
    await frame()
  }
}

await until(1.4)
await glide(2, await middle(button('Что если…')))
await press()
await until(2.6)
await type(4, 'кита')
await answered()
await until(9)
const spare = await page.getByRole('slider', { name: "Замена от других" }).boundingBox()
const [left, wide, level] = [spare.x + 7, spare.width - 14, spare.y + spare.height / 2]
await glide(9.8, [left + wide * 0.2, level])
await page.mouse.down()
await until(12.2, (t) => mouse(left + wide * (0.2 + 0.8 * soft(t)), level))
await until(13)
await until(14.6, (t) => mouse(left + wide * (1 - 0.8 * soft(t)), level))
await page.mouse.up()
await answered()
await until(15.4)
await choose(16.1, 'VNM')
await until(20.5)
await glide(21.1, await middle(button('Закрыть')))
await press()
await until(22)
await glide(22.5, await middle(button('Вся планета')))
await press()
await until(24)
await choose(24.6, 'UZB')
await until(27)
await glide(27.5, await middle(button('Сравнить с…')))
await press()
await until(28)
await type(29.2, 'каза')
await until(30.8)
await glide(31.3, await middle(button('Продаёт')))
await press()
await until(33)
const years = await page.getByRole('slider').boundingBox()
await glide(33.5, [years.x + years.width - 12, years.y + years.height / 2])
await page.mouse.down()
await until(34.7, (t) => mouse(years.x + years.width - 12 - (years.width - 24) * soft(t), years.y + years.height / 2))
await until(35)
await until(39.4, (t) => mouse(years.x + 12 + (years.width - 24) * t, years.y + years.height / 2))
await page.mouse.up()
await until(SECONDS)
film.stdin.end()
await new Promise((r) => film.once('close', r))
await browser.close()
