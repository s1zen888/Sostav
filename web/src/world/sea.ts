import { BackSide, Color, DataTexture, FrontSide, LinearFilter, Mesh, MeshBasicNodeMaterial, RedFormat, RepeatWrapping, SphereGeometry, UnsignedByteType, type Group } from 'three/webgpu'
import { asin, atan, cameraPosition, cross, exp, float, fract, length, mix, normalize, positionLocal, positionWorld, screenCoordinate, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl'
import type { Depths } from '../data/load'
import { R } from './globe'
import { STYLE } from './style'

const { sea } = STYLE
const rgb = (hex: string) => {
  const c = new Color(hex)
  return vec3(c.r, c.g, c.b)
}

/** Where the sun stands when the whole planet is seen; world.ts moves it there. */
export const SUN = [-0.86, 0.46, -0.34] as const

/** Less than one step of brightness, different in every pixel: without it a slow gradient falls into bands. */
export const grain = () => fract(fract(screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715))).mul(52.9829189)).sub(0.5).div(1000)

/** The water, with a shelf along the coasts, and the air around the planet. The water hides the far side. */
export class Sea {
  private readonly shown = uniform(0)
  private readonly water: Mesh
  private readonly air: Mesh
  private readonly map: DataTexture

  /** `turning` turns with the planet, `still` does not. */
  constructor(depths: Depths, private readonly turning: Group) {
    const map = (this.map = new DataTexture(depths.data as Uint8Array<ArrayBuffer>, depths.wide, depths.tall, RedFormat, UnsignedByteType))
    map.minFilter = map.magFilter = LinearFilter
    map.wrapS = RepeatWrapping
    map.needsUpdate = true

    const p = normalize(positionLocal)
    const far = texture(map, vec2(atan(p.y, p.x).div(Math.PI * 2).add(0.5), asin(p.z).div(Math.PI).add(0.5))).r
    const km = far.mul(far).mul(depths.km)
    const [first, second] = sea.steps
    const shelf = smoothstep(first * 1.25, first * 0.75, km)
    const slope = smoothstep(second * 1.2, second * 0.8, km)
    const glow = exp(km.div(-first * 0.55))
    const bottom = mix(mix(rgb(sea.deep), rgb(sea.middle), slope.mul(0.75)), rgb(sea.shallow), shelf.mul(0.3).add(glow.mul(0.5)))
    const up = normalize(positionWorld)
    const view = normalize(cameraPosition.sub(positionWorld))
    const sun = normalize(vec3(...SUN))
    const edge = float(1).sub(up.dot(view).clamp(0, 1)).pow(3)
    const [strength, sharp] = sea.glint
    const glint = up.dot(normalize(sun.add(view))).max(0).pow(sharp * 4).mul(strength)
    // Lit by hand: the lamps of the studio would leave spots on it, and every item would throw a shadow as large as an island.
    const water = new MeshBasicNodeMaterial({ transparent: true, side: FrontSide, fog: false })
    water.colorNode = bottom.mul(up.dot(sun).mul(0.42).add(0.72).max(0.3)).add(rgb(sea.rim).mul(edge.mul(sea.rimOnWater).add(glint))).add(grain())
    water.opacityNode = this.shown
    this.water = new Mesh(new SphereGeometry(R - sea.depth, 160, 80), water)
    this.water.geometry.rotateX(Math.PI / 2)
    this.water.renderOrder = -2

    // How near a line of sight passes by the planet decides how much air it crosses.
    const sight = normalize(positionWorld.sub(cameraPosition))
    const miss = length(cross(cameraPosition, sight)).sub(R).max(0)
    const lit = up.dot(sun).mul(0.5).add(0.5)
    const air = new MeshBasicNodeMaterial({ transparent: true, side: BackSide, depthWrite: false, fog: false })
    air.colorNode = rgb(sea.rim)
    air.opacityNode = exp(miss.div(-sea.airHeight * 0.32)).mul(smoothstep(sea.airHeight * 1.9, 0, miss)).mul(mix(0.25, 1, lit)).mul(sea.air).mul(this.shown)
    this.air = new Mesh(new SphereGeometry(R + sea.airHeight * 2, 96, 48), air)
    this.air.renderOrder = -3
    turning.add(this.water, this.air)
    this.show(0)
  }

  /** 0 = there is no planet yet, 1 = the water covers everything behind it. */
  show(amount: number): void {
    this.shown.value = amount
    this.water.visible = this.air.visible = amount > 0
  }

  dispose(): void {
    this.turning.remove(this.water, this.air)
    for (const m of [this.water, this.air]) {
      m.geometry.dispose()
      ;(m.material as MeshBasicNodeMaterial).dispose()
    }
    this.map.dispose()
  }
}
