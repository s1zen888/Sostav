<script lang="ts">
  import type { Readable } from 'svelte/store'
  import { fade } from 'svelte/transition'
  import type { Meta } from '../data/load'
  import { labels } from '../world/flows'
  import type { Ends } from '../world/world'
  import { nameOf, share } from './words'

  let { meta, ends, choose }: { meta: Meta; ends: Readable<Ends | null>; choose: (iso3: string) => void } = $props()

  let place = $state<HTMLElement>()
  const pen = new OffscreenCanvas(1, 1).getContext('2d')
  const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect()

  /** Every label gets a place of its own, the largest partners first; one that finds none is left out. */
  const shown = $derived.by(() => {
    if (!$ends || !pen || !place) return []
    const { fontSize, fontFamily } = getComputedStyle(place)
    const em = parseFloat(fontSize)
    pen.font = `600 ${fontSize} ${fontFamily}`
    const [header, footer] = [box('.ui header'), box('.ui footer')]
    const free = { left: em, right: innerWidth - em, top: (header?.bottom ?? 0) + em * 0.5, bottom: (footer?.top ?? innerHeight) - em * 0.5 }
    // An end a little outside is named at the edge, one far outside is not.
    const near = (v: number, from: number, to: number) => v > from - em * 6 && v < to + em * 6
    const seen = $ends.list
      .filter((e) => near(e.x, free.left, free.right) && near(e.y, free.top, free.bottom))
      .map((e) => ({ ...e, y: Math.min(free.bottom - em * 2, Math.max(free.top + em * 2, e.y)) }))
    const texts = seen.map((e) => ({ iso3: meta.countries[e.who]!.iso3, name: nameOf(meta.countries[e.who]!), part: share(e.share) }))
    const wanted = seen.map((e, k) => ({ ...e, width: pen.measureText(`${texts[k]!.name} ${texts[k]!.part}`).width + em * 0.4 }))
    const words = [box('.ui .about h2'), box('.ui .about')].flatMap((b) => (b ? [{ left: b.left, top: b.top - em, right: b.right, bottom: b.bottom + em }] : []))
    return labels(wanted, em * 1.35, free, words, $ends.busy, $ends.radius).flatMap((p, k) => (p ? [{ ...p, ...texts[k]! }] : []))
  })
</script>

<div class="routes" bind:this={place}>
  {#each shown as l (l.iso3)}
    <button in:fade={{ duration: 400 }} out:fade={{ duration: 160 }} style:translate="{l.x}px {l.y}px" onclick={() => choose(l.iso3)}>{l.name} <span>{l.part}</span></button>
  {/each}
</div>

<style>
  .routes { position: absolute; inset: 0; font: 600 1.05em / 1.35 'Sofia Sans', sans-serif; }
  button { position: absolute; left: 0; top: 0; font: inherit; white-space: nowrap; }
  button:hover { text-decoration: underline; text-underline-offset: 0.2em; }
</style>
