import type { WebGPURenderer } from 'three/webgpu'
import type { Library } from './data/library'
import type { Meta } from './data/load'
import { finisher, type Backend } from './engine/renderer'
import { START } from './state/state'
import { LENGTH, SCENES } from './story/score'
import type { Reckoner } from './what/reckoner'
import type { World } from './world/world'

export interface Result {
  gpu: string
  backend: Backend
  size: [number, number]
  /** median and 95th percentile of the time a frame takes, ms, for the whole way and by its parts (on the map and in the story also the longest, and the longest time from one frame to the next, with the work between them; in the story last the place where that was) */
  all: [number, number]
  parts: Record<string, number[]>
  /** "what if": the slowest answer once its files are here, ms */
  answer?: number
  frames: number
  triangles: number
}

async function gpuName(renderer: WebGPURenderer, backend: Backend): Promise<string> {
  if (backend === 'webgl2') {
    const gl = (renderer.backend as unknown as { gl: WebGL2RenderingContext }).gl
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  }
  const { info } = (renderer.backend as unknown as { device: GPUDevice & { adapterInfo: GPUAdapterInfo } }).device.adapterInfo
    ? { info: (renderer.backend as unknown as { device: { adapterInfo: GPUAdapterInfo } }).device.adapterInfo }
    : { info: (await navigator.gpu.requestAdapter())!.info }
  return [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' ')
}

const spread = (v: number[]): [number, number] => {
  const s = [...v].sort((a, b) => a - b)
  return [s[Math.floor(s.length * 0.5)] ?? 0, s[Math.floor(s.length * 0.95)] ?? 0].map((x) => Math.round(x * 100) / 100) as [number, number]
}

/**
 * Flies through the whole shot and times every frame from the first line of code to the last pixel.
 * Work is not overlapped the way a browser does it, so the numbers are slightly worse than in real use.
 */
export async function fly(renderer: WebGPURenderer, backend: Backend, draw: (u: number) => void, seconds = 20): Promise<Result> {
  const gaps: { u: number; ms: number }[] = []
  const finish = finisher(renderer, backend)
  let triangles = 0
  for (let k = 0; k < 20; k++) {
    draw(k / 19)
    await finish()
  }
  const start = performance.now()
  for (let u = 0; u < 1; ) {
    await new Promise(requestAnimationFrame)
    const from = performance.now()
    u = Math.min(1, (from - start) / (seconds * 1000))
    draw(u)
    await finish()
    gaps.push({ u, ms: performance.now() - from })
    triangles = Math.max(triangles, renderer.info.render.triangles)
  }
  const part = (a: number, b: number) => spread(gaps.filter((g) => g.u >= a && g.u < b).map((g) => g.ms))
  return {
    gpu: await gpuName(renderer, backend),
    backend,
    size: [renderer.domElement.width, renderer.domElement.height],
    all: spread(gaps.map((g) => g.ms)),
    parts: { 'предмет': part(0, 0.15), 'отъезд': part(0.15, 0.5), 'перелёт': part(0.5, 0.7), 'планета': part(0.7, 1.01) },
    frames: gaps.length,
    triangles,
  }
}

/** Goes through the whole story in a minute and back in a quarter of one, with everything changing in its own time. */
export async function ride(renderer: WebGPURenderer, backend: Backend, draw: (p: number, dt: number) => void): Promise<Result> {
  const finish = finisher(renderer, backend)
  const times: Record<string, number[]> = {}
  const pauses: Record<string, [number, number]> = {}
  let triangles = 0
  for (const [way, seconds] of [['', 60], [' назад', 15]] as const) {
    const start = performance.now()
    let last = start
    for (let part = 0; part < 1; ) {
      await new Promise(requestAnimationFrame)
      const from = performance.now()
      part = Math.min(1, (from - start) / (seconds * 1000))
      const p = (way ? 1 - part : part) * LENGTH
      const name = `сцена ${SCENES.findIndex((s) => p < s.to) + 1 || SCENES.length}${way}`
      if (from - last > (pauses[name]?.[0] ?? 0)) pauses[name] = [from - last, Math.round(p * 100) / 100]
      draw(p, Math.min(0.05, (from - last) / 1000))
      last = from
      await finish()
      ;(times[name] ??= []).push(performance.now() - from)
      triangles = Math.max(triangles, renderer.info.render.triangles)
    }
  }
  return {
    gpu: await gpuName(renderer, backend), backend, size: [renderer.domElement.width, renderer.domElement.height],
    all: spread(Object.values(times).flat()),
    parts: Object.fromEntries(Object.entries(times).map(([k, v]) => [k, [...spread(v), Math.round(Math.max(...v) * 10) / 10, Math.round((pauses[k]?.[0] ?? 0) * 10) / 10, pauses[k]?.[1] ?? 0]])),
    frames: Object.values(times).flat().length, triangles,
  }
}

/** Goes around the map the way a reader does: six countries, all the years, goods on their way, then "what if" and two countries side by side. */
export async function tour(renderer: WebGPURenderer, backend: Backend, world: World, library: Library, meta: Meta, reckoner: Reckoner): Promise<Result> {
  const finish = finisher(renderer, backend)
  await Promise.all(meta.years.map((y) => library.comp('sells', y))) // the network is not what is timed here
  const times: Record<string, number[]> = {}
  const pauses: Record<string, number> = {}
  let triangles = 0
  let clock = 0
  const run = async (name: string, seconds: number) => {
    let last = performance.now()
    for (const end = last + seconds * 1000; last < end; ) {
      await new Promise(requestAnimationFrame)
      const from = performance.now()
      const dt = Math.min(0.05, (from - last) / 1000)
      pauses[name] = Math.max(pauses[name] ?? 0, from - last)
      last = from
      world.step((clock += dt), dt)
      world.lens.render()
      await finish()
      ;(times[name] ??= []).push(performance.now() - from)
      triangles = Math.max(triangles, renderer.info.render.triangles)
    }
  }
  const map = { ...START, mode: 'map' as const }
  await world.show(map, true)
  await run('разогрев', 1)
  delete times['разогрев']
  for (const country of ['UZB', 'VNM', 'CHL', 'RUS', 'DEU', 'USA']) {
    void world.show({ ...map, country })
    await run('перелёты между странами', 1.7)
    await run('потоки', 1.6)
  }
  void world.show(map)
  await run('возврат к планете', 1.6)
  for (const year of meta.years) {
    void world.show({ ...map, year }, false, true)
    await run('годы на планете', 0.5)
  }
  void world.show(map)
  await run('возврат к планете', 1.2)
  const china = { ...map, what: { who: 'CHN' }, year: 2024, direction: 'buys' as const, spare: 10 }
  await reckoner.ask(china.what, china.spare / 100) // the network again
  void world.show(china)
  await run('дыры открываются', 2)
  for (const spare of [20, 30, 40, 50, 25, 0, 10]) {
    void world.show({ ...china, spare })
    await run('ползунок запаса', 0.35)
  }
  await run('ползунок запаса', 1)
  void world.show({ ...china, country: 'VNM' })
  await run('страна с дырами', 2.5)
  void world.show(map)
  await run('дыры закрываются', 2)
  for (const [country, versus] of [['UZB', 'KAZ'], ['UZB', 'CHL'], ['RUS', 'SGP']] as const) {
    void world.show({ ...map, country, versus })
    await run('две страны рядом', 2.2)
  }
  for (const year of [2010, 2000, 1995]) {
    void world.show({ ...map, country: 'RUS', versus: 'SGP', year }, false, true)
    await run('годы у двух стран', 0.6)
  }
  let answer = 0
  for (const spare of [15, 35, 45, 5]) {
    const from = performance.now()
    await reckoner.ask(china.what, spare / 100)
    answer = Math.max(answer, Math.round(performance.now() - from))
  }
  return {
    gpu: await gpuName(renderer, backend), backend, size: [renderer.domElement.width, renderer.domElement.height],
    all: spread(Object.values(times).flat()),
    parts: Object.fromEntries(Object.entries(times).map(([k, v]) => [k, [...spread(v), Math.round(Math.max(...v) * 10) / 10, Math.round(pauses[k]! * 10) / 10]])),
    frames: Object.values(times).flat().length, triangles, answer,
  }
}
