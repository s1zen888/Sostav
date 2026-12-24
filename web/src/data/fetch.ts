/** The build gzips .bin and .glb (scripts/pack.ts); while developing they are plain. */
const PACKED = import.meta.env.PROD

/** Fetches one of the site's own files, or says in the reader's language which one is missing. */
export async function get(path: string): Promise<Response> {
  const res = await fetch(`./${path}`)
  if (!res.ok) throw new Error(`Не загрузился файл ${path}: ${res.status}`)
  return res
}

export async function bytes(path: string): Promise<ArrayBuffer> {
  const res = await get(path)
  return PACKED ? new Response(res.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : res.arrayBuffer()
}
