import type { Page } from '@playwright/test'

/** Mean difference and mean brightness, 0…1. */
export const compare = (page: Page, a: string, b: string) =>
  page.evaluate(async (shots) => {
    const [x, y] = await Promise.all(
      shots.map(async (s) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob())
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!
        c.drawImage(img, 0, 0)
        return c.getImageData(0, 0, img.width, img.height).data
      }),
    )
    let [apart, one, two] = [0, 0, 0]
    for (let k = 0; k < x!.length; k++) {
      if (k % 4 === 3) continue
      apart += Math.abs(x![k]! - y![k]!)
      one += x![k]!
      two += y![k]!
    }
    const n = x!.length * 0.75 * 255
    return { apart: apart / n, one: one / n, two: two / n }
  }, [a, b])
