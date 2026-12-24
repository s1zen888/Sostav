import { PerspectiveCamera } from 'three/webgpu'
import { createRenderer, finisher, NoGraphicsError } from './engine/renderer'
import { DESK, firstLevel, Governor, LOOKS, PHONE, TOP, type Level } from './engine/quality'
import { createStage } from './engine/stage'
import { fly } from './bench'
import { Shot } from './shot/shot'
import { damp, ease } from './world/motion'

const root = document.documentElement
const holder = document.querySelector<HTMLElement>('#stage')!
const story = document.querySelector<HTMLElement>('#story')!
const notice = document.querySelector<HTMLElement>('#notice')!
const query = new URLSearchParams(location.search)
const still = query.has('u') ? Math.min(1, Math.max(0, Number(query.get('u')) || 0)) : query.get('view') === 'country' ? 0.42 : null

function say(text: string): void {
  notice.textContent = text
  notice.hidden = false
}

const part = (u: number, from: number, to: number) => ease(Math.min(1, Math.max(0, (u - from) / (to - from))))

function writeStory(shot: Shot): (u: number) => void {
  const line = (...rows: string[]) => rows.map((r) => `<span class="line"><span>${r}</span></span>`).join('')
  const { country, count, year } = shot.info
  story.innerHTML = `<div class="scene">
    <p class="caption">${line(`${country.ru} продаёт миру`, `одну нефть. Почти: ${count} из 1000.`)}
      <small class="line"><span>Одна сота — тысячная часть экспорта, ${year} год</span></small></p>
    <h1 class="title">${line('Из чего', 'сделаны', 'страны')}</h1>
    <p class="sources">Данные: <a href="https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37">CEPII, BACI</a>, редакция HS92, ${year} год (<a href="https://github.com/etalab/licence-ouverte/blob/master/open-licence.md">Etalab 2.0</a>). Население: ООН, <a href="https://population.un.org/wpp/">World Population Prospects 2024</a> (<a href="https://creativecommons.org/licenses/by/3.0/igo/">CC BY 3.0 IGO</a>). Границы: Natural Earth.</p>
  </div>`
  const caption = [...story.querySelectorAll<HTMLElement>('.caption .line > span')]
  const title = [...story.querySelectorAll<HTMLElement>('.title .line > span')]
  const sources = story.querySelector<HTMLElement>('.sources')!
  return (u) => {
    const shown = part(u, 0.93, 0.99)
    sources.style.opacity = String(shown)
    sources.inert = shown < 1
    caption.forEach((el, k) => {
      el.style.setProperty('--in', String(part(u, 0.4 + k * 0.012, 0.46 + k * 0.012)))
      el.style.setProperty('--out', String(part(u, 0.53 + k * 0.01, 0.58 + k * 0.01)))
    })
    title.forEach((el, k) => el.style.setProperty('--in', String(part(u, 0.8 + k * 0.025, 0.93 + k * 0.025))))
  }
}

let losses = 0

/** One life of the scene, from an empty canvas until the graphics card is lost. */
async function boot(life: AbortController): Promise<void> {
  const canvas = document.createElement('canvas')
  holder.replaceChildren(canvas)
  const { renderer, backend } = await createRenderer(canvas, {
    forceWebGL: query.get('gl') === 'webgl' || losses > 1,
    onLost: () => {
      if (life.signal.aborted) return
      life.abort()
      renderer.setAnimationLoop(null)
      if (++losses > 4) say('Видеокарта перестала отвечать. Обновите страницу.')
      else setTimeout(start, 300)
    },
  })
  // Whatever was being waited for, a scene whose card is gone must not go on.
  const alive = () => life.signal.throwIfAborted()
  alive()
  const stage = createStage(renderer)
  const camera = new PerspectiveCamera(30, 1, 0.1, 1000)
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600
  const asked = query.has('q') ? (Math.min(TOP, Math.max(0, Math.trunc(Number(query.get('q'))) || 0)) as Level) : null
  const governor = new Governor(asked ?? (phone ? 1 : TOP), phone ? PHONE : DESK)
  const shot = await Shot.load(renderer, stage, camera, 'AGO', LOOKS[governor.level]!.grid)
  alive()
  const write = writeStory(shot)

  let stale = true
  const fit = () => {
    stale = true
    renderer.setPixelRatio(Math.min(devicePixelRatio, LOOKS[governor.level]!.pixels))
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
  }
  // The length of the page changes with the window, so the place in the story is kept as a share of it.
  const read = () => scrollY / Math.max(1, story.offsetHeight - innerHeight)
  let goal = still ?? read()
  let u = goal
  fit()
  addEventListener('scroll', () => { if (still === null) goal = read() }, { passive: true, signal: life.signal })
  addEventListener('resize', () => {
    const at = goal
    fit()
    if (still === null) scrollTo(0, at * (story.offsetHeight - innerHeight))
    goal = at
  }, { signal: life.signal })

  const show = (at: number) => {
    shot.seek(at)
    write(at)
    root.dataset.u = at.toFixed(5)
  }
  // Everything the flight will need is compiled now, so nothing stutters on the way.
  const finish = finisher(renderer, backend)
  const warmUp = async () => {
    for (const at of [1, 0.6, 0.3, 0, u]) {
      show(at)
      await renderer.compileAsync(stage.scene, camera)
      alive()
      shot.lens.render()
      await finish()
      alive()
    }
  }
  const time = async (at: number) => {
    const runs: number[] = []
    for (let k = 0; k < 4; k++) {
      const from = performance.now()
      show(at)
      shot.lens.render()
      await finish()
      alive()
      runs.push(performance.now() - from)
    }
    return Math.min(...runs)
  }
  const settle = (level: Level) => {
    governor.level = level
    shot.setLook(LOOKS[level]!)
    fit()
  }
  settle(governor.level)
  await warmUp()
  if (asked === null) {
    const level = Math.min(governor.level, firstLevel(Math.max(await time(0), await time(0.3), await time(1)))) as Level
    if (level !== governor.level) {
      await shot.regrid(LOOKS[level]!.grid)
      alive()
      settle(level)
      await warmUp()
    }
    governor.onChange = settle
  }
  root.dataset.level = String(governor.level)
  Object.assign(window, { sostav: { show, render: () => shot.lens.render(), renderer, shot } })

  if (query.get('bench') === '1') {
    root.dataset.bench = JSON.stringify({ level: governor.level, ...(await fly(renderer, backend, (at) => { show(at); shot.lens.render() }, Number(query.get('secs')) || 20)) })
    root.dataset.ready = 'true'
    return
  }

  // The other close-ups arrive while the reader looks at the first one, and are compiled before they are shown.
  shot.refine().then(async () => {
    alive()
    await renderer.compileAsync(stage.scene, camera)
    stale = true
    root.dataset.fine = 'true'
  }).catch(() => {})

  let last = performance.now()
  let frames = 0
  let moving = 0
  let drawn = NaN
  renderer.setAnimationLoop((now: number) => {
    const from = performance.now()
    const gap = now - last
    last = now
    u = damp(u, goal, 5, Math.min(0.05, Math.max(0, gap / 1000)))
    if (Math.abs(goal - u) < 1e-5) u = goal
    // Nothing moves unless the reader does, so a still picture costs nothing.
    if (u === drawn && !stale && query.get('hold') !== '1') return
    if (query.get('hold') !== '1') show(u)
    const measured = drawn !== u && ++moving % 6 === 0
    drawn = u
    stale = false
    shot.lens.render()
    if (measured) void finish().then(() => life.signal.aborted || governor.frame(performance.now() - from), () => {})
    if (++frames === 3) {
      root.dataset.backend = backend
      root.dataset.ready = 'true'
    } else if (frames < 3) stale = true
  })
}

function start(): void {
  const life = new AbortController()
  notice.hidden = true
  boot(life).catch((err: unknown) => {
    if (life.signal.aborted) return // the next scene is already on its way
    if (err instanceof NoGraphicsError) say('Этому браузеру не хватает 3D. Откройте сайт в свежем Chrome, Edge, Firefox или Safari.')
    else {
      say('Не получилось загрузить сцену. Проверьте интернет и обновите страницу.')
      throw err
    }
  })
}

start()
