import {
  BackSide, Color, DirectionalLight, Mesh, MeshBasicNodeMaterial, PCFShadowMap, PMREMGenerator, Scene, SphereGeometry, Vector3,
  type Texture, type WebGPURenderer,
} from 'three/webgpu'
import { mix, normalize, positionLocal, smoothstep, step, vec3 } from 'three/tsl'
import { STYLE } from '../world/style'

export const WATER = new Color(STYLE.water)

/**
 * A photo studio painted on a dome: reflections come from here, so nothing has to be downloaded.
 * Walls are neutral, otherwise gold and copper would turn green from the water.
 */
function studioLight(renderer: WebGPURenderer): Texture {
  const room = new Scene()
  const d = normalize(positionLocal)
  /** Soft-edged lamp: direction, half-width across and along, softness of the edge. */
  const lamp = (x: number, y: number, z: number, wide: number, tall: number, edge: number) => {
    const at = new Vector3(x, y, z).normalize()
    const right = new Vector3(0, 1, 0).cross(at).normalize()
    const up = at.clone().cross(right)
    const a = d.dot(vec3(right.x, right.y, right.z)).abs()
    const b = d.dot(vec3(up.x, up.y, up.z)).abs()
    const front = step(0, d.dot(vec3(at.x, at.y, at.z)))
    return smoothstep(wide + edge, wide, a).mul(smoothstep(tall + edge, tall, b)).mul(front)
  }
  const walls = mix(vec3(0.05, 0.062, 0.064), vec3(0.3, 0.31, 0.31), smoothstep(-0.35, 0.9, d.y))
  const glow = walls
    .add(vec3(1, 0.93, 0.82).mul(lamp(-0.62, 0.7, 0.5, 0.34, 0.24, 0.1).mul(7)))
    // a wall of tall windows in the north: this is what the oil mirrors
    .add(vec3(0.86, 0.95, 1).mul(lamp(0.12, 0.74, -0.68, 0.72, 0.2, 0.2).mul(smoothstep(0.5, 0.68, d.x.mul(16).sin().abs())).mul(4.2)))
    .add(vec3(1, 1, 1).mul(lamp(0.95, 0.25, 0.1, 0.1, 0.42, 0.08).mul(2.2)))
    .add(vec3(1, 0.97, 0.92).mul(lamp(-0.95, 0.12, -0.35, 0.07, 0.5, 0.06).mul(2)))
  const m = new MeshBasicNodeMaterial({ side: BackSide })
  m.colorNode = glow
  room.add(new Mesh(new SphereGeometry(20, 64, 32), m))
  const pmrem = new PMREMGenerator(renderer)
  const texture = pmrem.fromScene(room, 0, 0.1, 100).texture
  pmrem.dispose()
  return texture
}

export interface Stage {
  scene: Scene
  sun: DirectionalLight
  /** side of the shadow map, 0 = no shadows */
  setShadow(size: number): void
}

export function createStage(renderer: WebGPURenderer): Stage {
  const scene = new Scene()
  scene.background = WATER
  scene.environment = studioLight(renderer)
  scene.environmentIntensity = 0.85

  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const sun = new DirectionalLight('#fff1dc', 2.7)
  sun.castShadow = true
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)

  const stage: Stage = {
    scene,
    sun,
    setShadow(size) {
      sun.castShadow = size > 0
      if (size && sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size)
        sun.shadow.map?.dispose()
        sun.shadow.map = null
      }
    },
  }
  stage.setShadow(4096)
  return stage
}
