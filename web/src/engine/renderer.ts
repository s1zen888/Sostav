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
  const own = renderer.onDeviceLost
  renderer.onDeviceLost = (info) => {
    own.call(renderer, info) // three stops drawing on a dead card only after its own handler has run
    opts.onLost?.()
  }
  await renderer.init()
  const backend = 'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2'
  return { renderer, backend }
}

/** Waits until the graphics card has really finished everything sent to it. */
export function finisher(renderer: WebGPURenderer, backend: Backend): () => Promise<unknown> {
  if (backend === 'webgpu') {
    const { device } = renderer.backend as unknown as { device: GPUDevice }
    return () => device.queue.onSubmittedWorkDone()
  }
  const { gl } = renderer.backend as unknown as { gl: WebGL2RenderingContext }
  const pixel = new Uint8Array(4)
  return async () => {
    const bound = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bound)
  }
}
