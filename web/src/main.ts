import { PerspectiveCamera } from 'three/webgpu'
import { mount } from 'svelte'
import { writable } from 'svelte/store'
import { createRenderer, finisher, NoGraphicsError } from './engine/renderer'
import { DESK, firstLevel, Governor, LOOKS, PHONE, TOP, type Level } from './engine/quality'
import { createStage } from './engine/stage'
import { fly, tour } from './bench'
import { Library } from './data/library'
import { loadMeta, type Meta } from './data/load'
import { follow, fromQuery, START, Store, type State } from './state/state'
import { gestures } from './view/gestures'
import { Reckoner } from './what/reckoner'
import { EMPTY } from './world/allocate'
import { damp, ease } from './world/motion'
import App from './ui/App.svelte'
import { HOME, World, type Ends, type Hit, type Marks } from './world/world'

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

function writeStory(world: World, meta: Meta, onward: () => void): (u: number) => void {
  const line = (...rows: string[]) => rows.map((r) => `<span class="line"><span>${r}</span></span>`).join('')
  const country = meta.countries[world.home]!
  const { opening: count } = world
  const { year } = START
  story.innerHTML = `<div class="scene">
    <p class="caption">${line(`${country.ru} продаёт миру`, `одну нефть. Почти: ${count} из 1000.`)}
      <small class="line"><span>Одна сота — тысячная часть экспорта, ${year} год</span></small></p>
    <p class="title">${line('Из чего', 'сделаны', 'страны')}</p>
    <p class="onward line"><span><button>Поверните планету или выберите страну</button></span></p>
    <p class="sources">Данные: <a href="https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37">CEPII, BACI</a>, редакция HS92, ${year} год (<a href="https://github.com/etalab/licence-ouverte/blob/master/open-licence.md">Etalab 2.0</a>). Население: ООН, <a href="https://population.un.org/wpp/">World Population Prospects 2024</a> (<a href="https://creativecommons.org/licenses/by/3.0/igo/">CC BY 3.0 IGO</a>). Границы: Natural Earth.</p>
  </div>`
  const caption = [...story.querySelectorAll<HTMLElement>('.caption .line > span')]
  const title = [...story.querySelectorAll<HTMLElement>('.title .line > span')]
  const sources = story.querySelector<HTMLElement>('.sources')!
  const way = story.querySelector<HTMLElement>('.onward')!
  way.querySelector('button')!.addEventListener('click', onward)
  return (u) => {
    const shown = part(u, 0.93, 0.99)
    sources.style.opacity = String(shown)
    sources.inert = way.inert = shown < 1
    way.style.setProperty('--in', String(part(u, 0.92, 0.985)))
    root.toggleAttribute('data-end', shown === 1)
    root.style.setProperty('--dusk', String(1 - part(u, 0.36, 0.5)))
    caption.forEach((el, k) => {
      el.style.setProperty('--in', String(part(u, 0.4 + k * 0.012, 0.46 + k * 0.012)))
      el.style.setProperty('--out', String(part(u, 0.53 + k * 0.01, 0.58 + k * 0.01)))
    })
    title.forEach((el, k) => el.style.setProperty('--in', String(part(u, 0.8 + k * 0.025, 0.93 + k * 0.025))))
  }
}

let losses = 0
/** What the reader has chosen; it outlives a lost graphics card. */
let known: Promise<Known> | null = null
interface Known { meta: Meta; store: Store; library: Library; reckoner: Reckoner }
/** Milliseconds a pointer has to stay on something. */
const STAY = 110
/** What lies under the pointer, and how much of the land lies under the words. */
const hit = writable<Hit | null>(null)
const crowded = writable(0)
/** Something the reader has asked for did not load. */
const trouble = writable(false)
/** Where the partners of the raised country get their names. */
const ends = writable<Ends | null>(null)
/** Where the numbers of the countries hurt by a loss stand. */
const marks = writable<Marks | null>(null)

async function choice(): Promise<Known> {
  const meta = await loadMeta()
  const store = new Store(fromQuery(location.search, meta), meta)
  follow(store, meta, window)
  const library = new Library(meta)
  const reckoner = new Reckoner(meta)
  mount(App, { target: document.querySelector('#ui')!, props: { meta, store, library, reckoner, hit, crowded, ends, marks, trouble } })
  return { meta, store, library, reckoner }
}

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
  known ??= choice()
  known.catch(() => (known = null))
  const { meta, store, library, reckoner } = await known
  alive()
  camera.aspect = holder.offsetWidth / holder.offsetHeight
  const first = store.get()
  const world = await World.load(renderer, stage, camera, meta, library, reckoner, first, LOOKS[governor.level]!.grid)
  alive()
  let { mode } = first
  root.dataset.mode = mode
  const onward = () => store.set({ mode: 'map' })
  let write = mode === 'story' ? writeStory(world, meta, onward) : null

  let stale = true
  const fit = () => {
    stale = true
    renderer.setPixelRatio(Math.min(devicePixelRatio, LOOKS[governor.level]!.pixels))
    world.size = [holder.offsetWidth, holder.offsetHeight]
    renderer.setSize(...world.size, false)
    camera.aspect = world.size[0] / world.size[1]
  }
  // The length of the page changes with the window, so the place in the story is kept as a share of it.
  const read = () => Math.min(1, scrollY / Math.max(1, story.offsetHeight - holder.offsetHeight))
  let goal = still ?? read()
  let u = goal
  fit()
  addEventListener('scroll', () => { if (still === null) goal = read() }, { passive: true, signal: life.signal })
  addEventListener('resize', () => {
    // The bar of a phone browser changes the visible height, but not the size of the stage.
    if (holder.offsetWidth === world.size[0] && holder.offsetHeight === world.size[1]) return
    const at = goal
    fit()
    world.resized()
    if (still === null && mode === 'story') scrollTo(0, at * (story.offsetHeight - holder.offsetHeight))
    goal = at
  }, { signal: life.signal })

  let clock = 0
  const show = (at: number) => {
    world.story(at)
    write?.(at)
    root.dataset.u = at.toFixed(5)
  }
  /** Puts a moment of the opening flight on the stage; the map is always there already. */
  const place = (at: number) => {
    if (mode === 'story') show(at)
    world.touch()
    world.step(clock, 0)
  }
  // Everything the flight will need is compiled now, so nothing stutters on the way.
  const finish = finisher(renderer, backend)
  const warmUp = async () => {
    const draw = async (at: number) => {
      place(at)
      await renderer.compileAsync(stage.scene, camera)
      alive()
      world.lens.render()
      await finish()
      alive()
    }
    if (mode === 'story') {
      for (const at of [1, 0.6, 0.3, 0, u]) await draw(at)
      return
    }
    world.rehearsing = true
    const wanted = store.get()
    if (wanted.country === null) {
      // On the bare planet no country has been drawn yet, and the first one would stop the picture for a moment.
      await world.show({ ...START, mode: 'map', country: HOME }, true)
      await draw(0)
      await world.show(wanted, true)
    }
    await draw(0)
    world.rehearsing = false
  }
  const time = async (at: number) => {
    const runs: number[] = []
    for (let k = 0; k < 4; k++) {
      const from = performance.now()
      place(at)
      world.lens.render()
      await finish()
      alive()
      runs.push(performance.now() - from)
    }
    return Math.min(...runs)
  }
  const settle = (level: Level) => {
    governor.level = level
    world.setLook(LOOKS[level]!)
    fit()
  }
  settle(governor.level)
  await warmUp()
  if (asked === null) {
    const level = Math.min(governor.level, firstLevel(Math.max(await time(0), await time(0.3), await time(1)))) as Level
    if (level !== governor.level) {
      await world.regrid(LOOKS[level]!.grid)
      alive()
      settle(level)
      await warmUp()
    }
    governor.onChange = (level) => {
      settle(level)
      void world.fetchGrid(LOOKS[level]!.grid).catch(() => {}) // the old grid stays
    }
  }
  root.dataset.level = String(governor.level)
  Object.assign(window, { sostav: { show: place, render: () => world.lens.render(), renderer, world, store, governor } })

  if (query.has('bench')) {
    const seconds = Number(query.get('secs')) || 20
    const result = query.get('bench') === 'map'
      ? await tour(renderer, backend, world, library, meta, reckoner)
      : await fly(renderer, backend, (at) => { place(at); world.lens.render() }, seconds)
    root.dataset.bench = JSON.stringify({ level: governor.level, ...result })
    root.dataset.ready = 'true'
    return
  }

  place(u) // the warm-up ended at another moment

  // The other close-ups arrive while the reader looks at the first one, and are compiled before they are shown.
  let changed = -Infinity
  let pointer: [number, number] | null = null
  /** the pointer is a place a finger has tapped, not a mouse */
  let tapped = false
  let chose = { x: 0, y: 0, when: -Infinity }
  let turns = 0
  const turn = async (was: State) => {
    const mine = ++turns
    const now = store.get()
    trouble.set(false)
    if ((now.country !== was.country || now.what !== was.what) && tapped) pointer = null // what the finger was on is not there any more
    // Years that follow one another quickly have no time for a long wave.
    const hurried = (now.year !== was.year && performance.now() - changed < 900) || now.spare !== was.spare
    if (now.year !== was.year) changed = performance.now()
    if (now.mode === 'map') {
      mode = 'map'
      root.dataset.mode = mode
      try {
        await world.show(now, false, hurried)
      } catch (err) {
        if (mine === turns) trouble.set(true)
        throw err
      }
      return
    }
    // Between the map and the first picture of the story lies half a planet, so this is a cut through the colour of the water.
    root.dataset.cut = ''
    await new Promise((r) => setTimeout(r, 260))
    const back = () => life.signal.aborted || store.get().mode === 'map'
    try {
      if (!back()) await world.openStory()
    } catch {
      // The story needs files that did not come: the reader stays where they were.
      if (!back()) {
        store.set({ ...was, mode: 'map' })
        trouble.set(true)
      }
    } finally {
      delete root.dataset.cut
    }
    if (back()) return
    mode = 'story'
    root.dataset.mode = mode
    write ??= writeStory(world, meta, onward)
    scrollTo(0, 0)
    goal = u = read()
    show(u)
  }
  life.signal.addEventListener('abort', store.subscribe((_, was) => void turn(was).catch(() => {})))
  for (const sign of ['pointermove', 'pointerdown', 'wheel', 'keydown'] as const) addEventListener(sign, () => world.wake(), { passive: true, signal: life.signal })
  if (store.get() !== first) void turn(first).catch(() => {}) // the reader did not wait for the scene
  let under = ''
  let settling: ReturnType<typeof setTimeout> | undefined
  life.signal.addEventListener('abort', () => clearTimeout(settling))
  /** Tells the words and the goods what the pointer is on. One on its way to somewhere else says nothing, only what it stays on counts. */
  const point = () => {
    const at = mode === 'map' && pointer ? world.hit(...pointer) : null
    const now = at?.kind === 'item' && at.group === EMPTY ? null : at // bare land has nothing to tell
    const key = JSON.stringify(now)
    if (key === under) return
    world.light(now?.kind === 'land' || now?.kind === 'gone' ? now.country : null)
    under = key
    clearTimeout(settling)
    settling = setTimeout(() => {
      world.focus(now?.kind === 'item' ? now.group : null)
      world.touch()
      hit.set(now)
    }, STAY)
  }
  gestures(holder, {
    drag: (dx, dy) => {
      if (mode === 'story' && Math.abs(dx) > Math.abs(dy)) onward() // up and down belongs to the page
      if (mode === 'map') world.drag(dx, dy)
    },
    release: () => world.pilot.release(),
    zoom: (factor, x, y) => world.zoom(factor, x, y),
    tap: (x, y) => {
      // The second press of a double click means the same as the first, though the planet has already turned.
      if (performance.now() - chose.when < 500 && Math.hypot(x - chose.x, y - chose.y) < 24) return
      const at = world.hit(x, y)
      const country = at?.kind === 'land' && at.country !== null ? meta.countries[at.country]! : null
      if (country?.slot) {
        chose = { x, y, when: performance.now() }
        store.set({ mode: 'map', country: country.iso3 })
      } else if (at) {
        pointer = [x, y] // a finger has no hover
        tapped = true
      } else {
        if (tapped) pointer = null
        if (mode === 'map' && world.still) store.set(store.get().versus ? { versus: null } : { country: null })
      }
      stale = true
    },
    hover: (x: number | null, y?: number) => {
      pointer = x === null ? null : [x, y!]
      tapped = false
      stale = true
    },
    ready: (kind) => mode === 'map' || (kind === 'press' && u > 0.985),
  }, life.signal)

  world.refine().then(async () => {
    alive()
    await renderer.compileAsync(stage.scene, camera)
    stale = true
    root.dataset.fine = 'true'
  }).catch(() => {})

  let last = performance.now()
  let frames = 0
  let moving = 0
  renderer.setAnimationLoop((now: number) => {
    const from = performance.now()
    const gap = now - last
    last = now
    let moved = false
    if (query.get('hold') !== '1') {
      const dt = Math.min(0.05, Math.max(0, gap / 1000))
      if (mode === 'story' && u !== goal) {
        u = damp(u, goal, 5, dt)
        if (Math.abs(goal - u) < 1e-5) u = goal
        show(u)
      }
      // Nothing moves unless the reader does, so a still picture costs nothing.
      moved = world.step((clock += dt), dt)
      if (!moved && !stale) return
      point()
      crowded.set(world.crowded)
      ends.set(world.ends)
      marks.set(world.marks)
    }
    const measured = moved && ++moving % 6 === 0
    stale = false
    world.lens.render()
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
