import { NeutralToneMapping, SRGBColorSpace, WebGPURenderer } from 'three/webgpu'

export type Backend = 'webgpu' | 'webgl2'

export class NoGraphicsError extends Error {
  override name = 'NoGraphicsError'
}

async function hasWebGPU(): Promise<boolean> {
  try {
    return !!(await navigator.gpu?.requestAdapter())
  } catch {
    return false
  }
}

function hasWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext() // browsers allow only a few live contexts
    return !!gl
  } catch {
    return false
  }
}

export async function createRenderer(
  canvas: HTMLCanvasElement,
  opts: { forceWebGL?: boolean; onLost?: () => void } = {},
): Promise<{ renderer: WebGPURenderer; backend: Backend }> {
  const webgpu = !opts.forceWebGL && (await hasWebGPU())
  if (!webgpu && !hasWebGL2()) throw new NoGraphicsError()
  const renderer = new WebGPURenderer({
    canvas,
    antialias: true,
    forceWebGL: !webgpu,
    powerPreference: 'high-performance',
  })
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NeutralToneMapping
  renderer.onDeviceLost = () => opts.onLost?.()
  await renderer.init()
  const backend = 'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2'
  return { renderer, backend }
}
