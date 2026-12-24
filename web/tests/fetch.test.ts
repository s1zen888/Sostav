import { gzipSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { unpack } from '../src/data/fetch'

const text = new TextEncoder().encode('товары '.repeat(50))

test('packed files are unpacked, and plain ones, left in a cache by the version before, are taken as they are', async () => {
  const packed = new Response(new Uint8Array(gzipSync(text)))
  expect(new Uint8Array(await unpack(await packed.arrayBuffer()))).toEqual(text)
  expect(new Uint8Array(await unpack(await new Response(text).arrayBuffer()))).toEqual(text)
})
