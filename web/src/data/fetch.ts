/** The build gzips .bin and .glb (scripts/pack.ts); while developing they are plain. */
const PACKED = import.meta.env.PROD

/** Fetches one of the site's own files, or says in the reader's language which one is missing. */
export async function get(path: string): Promise<Response> {
  const res = await fetch(`./${path}`)
  if (!res.ok) throw new Error(`Не загрузился файл ${path}: ${res.status}`)
  return res
}

export async function bytes(path: string): Promise<ArrayBuffer> {
  const raw = await (await get(path)).arrayBuffer()
  return PACKED ? unpack(raw) : raw
}

/** A cache may still hold the plain file of the version before; packed ones begin with 1f 8b. */
export async function unpack(raw: ArrayBuffer): Promise<ArrayBuffer> {
  const [a, b] = new Uint8Array(raw)
  if (a !== 0x1f || b !== 0x8b) return raw
  return new Response(new Response(raw).body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
