import { Mesh, MeshStandardNodeMaterial, PerspectiveCamera, SphereGeometry } from 'three/webgpu'
import { createRenderer, NoGraphicsError } from './engine/renderer'
import { createStage } from './engine/stage'

const root = document.documentElement
const holder = document.querySelector<HTMLElement>('#stage')!
const notice = document.querySelector<HTMLElement>('#notice')!
const query = new URLSearchParams(location.search)

function say(text: string): void {
  notice.textContent = text
  notice.hidden = false
}

let losses = 0

async function boot(): Promise<void> {
  const canvas = document.createElement('canvas')
  holder.replaceChildren(canvas)
  let alive = true
  const { renderer, backend } = await createRenderer(canvas, {
    forceWebGL: query.get('gl') === 'webgl' || losses > 1,
    onLost: () => {
      if (!alive) return
      alive = false
      renderer.setAnimationLoop(null)
      if (++losses > 4) say('Видеокарта перестала отвечать. Обновите страницу.')
      else setTimeout(start, 300)
    },
  })
  const { scene, sun } = createStage(renderer)
  sun.position.set(-3, 5, 4)
  const ball = new Mesh(new SphereGeometry(1, 64, 32), new MeshStandardNodeMaterial({ color: '#b5562c', metalness: 1, roughness: 0.3 }))
  scene.add(ball)
  const camera = new PerspectiveCamera(35, 1, 0.1, 100)
  camera.position.set(0, 0, 5)

  const fit = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  }
  fit()
  addEventListener('resize', fit)
  let frames = 0
  renderer.setAnimationLoop(() => {
    renderer.render(scene, camera)
    if (++frames === 2) {
      root.dataset.backend = backend
      root.dataset.ready = 'true'
    }
  })
}

function start(): void {
  boot().catch((err: unknown) => {
    if (err instanceof NoGraphicsError) say('Этому браузеру не хватает 3D. Откройте сайт в свежем Chrome, Edge, Firefox или Safari.')
    else {
      say('Не получилось загрузить сцену. Проверьте интернет и обновите страницу.')
      throw err
    }
  })
}

start()
