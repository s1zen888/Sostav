// GitHub Pages packs text on the way but sends .bin and .glb as they are, so the build packs those itself.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import type { Plugin } from 'vite'

/** Vite plugin: gzips the data and the models of the finished build in place. The page unpacks them, see src/data/fetch.ts. */
export function pack(): Plugin {
  let out = ''
  return {
    name: 'pack-binaries',
    apply: 'build',
    configResolved(config) {
      out = join(config.root, config.build.outDir)
    },
    writeBundle() {
      for (const name of readdirSync(out, { recursive: true, encoding: 'utf8' })) {
        const path = join(out, name)
        if (/\.(bin|glb)$/.test(path)) writeFileSync(path, gzipSync(readFileSync(path), { level: 9 }))
      }
    },
  }
}
