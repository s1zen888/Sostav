import { pass, uniform } from 'three/tsl'
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js'
import { RenderPipeline, type PerspectiveCamera, type Scene, type WebGPURenderer } from 'three/webgpu'

export interface Lens {
  /** distance in focus, depth that stays sharp, size of the blur (0 turns the effect off) */
  set(focus: number, depth: number, blur: number): void
  enabled: boolean
  render(): void
}

/** Draws the scene, with the shallow focus of a macro lens when asked for. */
export function createLens(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera): Lens {
  const [focus, depth, blur] = [uniform(1), uniform(1), uniform(0)]
  const view = pass(scene, camera, { samples: 4 })
  const pipeline = new RenderPipeline(renderer)
  pipeline.outputNode = dof(view.getTextureNode(), view.getViewZNode(), focus, depth, blur)
  return {
    enabled: true,
    set(f, d, b) {
      focus.value = f
      depth.value = d
      blur.value = b
    },
    render() {
      if (this.enabled && blur.value > 0.01) pipeline.render()
      else renderer.render(scene, camera)
    },
  }
}
