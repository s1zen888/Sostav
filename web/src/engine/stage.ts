import {
  BackSide, BoxGeometry, Color, DirectionalLight, Mesh, MeshBasicMaterial, PCFShadowMap, PMREMGenerator, Scene,
  type Texture, type WebGPURenderer,
} from 'three/webgpu'

export const WATER = new Color('#0e5a5e')

/** Soft boxes of a photo studio: reflections come from here, so nothing has to be downloaded. */
function studioLight(renderer: WebGPURenderer): Texture {
  const room = new Scene()
  const box = new BoxGeometry()
  const add = (colour: string, power: number, size: [number, number, number], at: [number, number, number]) => {
    const m = new Mesh(box, new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power) }))
    m.scale.set(...size)
    m.position.set(...at)
    m.lookAt(0, 0, 0)
    room.add(m)
  }
  const walls = new Mesh(box, new MeshBasicMaterial({ color: WATER.clone().multiplyScalar(0.55), side: BackSide }))
  walls.scale.setScalar(40)
  room.add(walls)
  add('#fff4e2', 9, [12, 9, 0.2], [-8, 14, 7]) // key, warm
  add('#dff3ff', 3.2, [16, 5, 0.2], [14, 7, -6]) // long cool rim
  add('#ffffff', 1.6, [5, 14, 0.2], [-15, 2, -8]) // tall strip for metal edges
  const pmrem = new PMREMGenerator(renderer)
  const texture = pmrem.fromScene(room, 0.02).texture
  pmrem.dispose()
  box.dispose()
  return texture
}

export type Quality = 0 | 1 | 2

export interface Stage {
  scene: Scene
  sun: DirectionalLight
  /** 2 = soft shadows, 1 = smaller shadow map, 0 = no shadows */
  setQuality(q: Quality): void
}

export function createStage(renderer: WebGPURenderer): Stage {
  const scene = new Scene()
  scene.background = WATER
  scene.environment = studioLight(renderer)
  scene.environmentIntensity = 0.85

  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const sun = new DirectionalLight('#fff1dc', 3.4)
  sun.castShadow = true
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)

  const stage: Stage = {
    scene,
    sun,
    setQuality(q) {
      sun.castShadow = q > 0
      const size = q === 2 ? 4096 : 2048
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size)
        sun.shadow.map?.dispose()
        sun.shadow.map = null
      }
    },
  }
  stage.setQuality(2)
  return stage
}
