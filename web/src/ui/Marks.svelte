<script lang="ts">
  // Numbers beside the countries that miss most. A country too small for a hole of its own has at least this.
  import type { Readable } from 'svelte/store'
  import { fade } from 'svelte/transition'
  import type { Meta } from '../data/load'
  import { labels } from '../world/flows'
  import type { Marks } from '../world/world'
  import { nameOf, share } from './words'

  /** `choose` is missing in the story, where the names only tell; `words` are what they have to leave clear. */
  let { meta, marks, choose, words: about = ['.ui .about h2', '.ui .about'] }: { meta: Meta; marks: Readable<Marks | null>; choose?: (iso3: string) => void; words?: string[] } = $props()

  let place = $state<HTMLElement>()
  const pen = new OffscreenCanvas(1, 1).getContext('2d')
  const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect()

  const shown = $derived.by(() => {
    if (!$marks || !pen || !place) return []
    const { fontSize, fontFamily } = getComputedStyle(place)
    const em = parseFloat(fontSize)
    pen.font = `600 ${fontSize} ${fontFamily}`
    const [header, footer] = [box('.ui header'), box('.ui footer')]
    const free = { left: em, right: innerWidth - em, top: (header?.bottom ?? 0) + em * 0.5, bottom: (footer?.top ?? innerHeight) - em * 0.5 }
    const texts = $marks.list.map((m) => ({ iso3: meta.countries[m.who]!.iso3, name: nameOf(meta.countries[m.who]!), part: share(m.short) }))
    const wanted = $marks.list.map((m, k) => ({ ...m, width: pen.measureText(`${texts[k]!.name} ${texts[k]!.part}`).width + em * 0.4 }))
    const words = about.flatMap((a) => [...document.querySelectorAll(a)]).map((e) => e.getBoundingClientRect())
      .map((b) => ({ left: b.left, top: b.top - em, right: b.right + em, bottom: b.bottom + em }))
    return labels(wanted, em * 1.35, free, words, { land: $marks.land, threads: [] }, $marks.cell, 14).flatMap((p, k) => {
      if (!p) return []
      const { x, y, width } = wanted[k]!
      // The line leaves from the side of the words that looks at the country.
      const from = [Math.min(p.x + width, Math.max(p.x, x)), y < p.y ? p.y : Math.min(p.y + em * 1.35, y)] as const
      return [{ ...p, ...texts[k]!, line: `M${from[0]} ${from[1]}L${x} ${y}` }]
    })
  })
</script>

<div class="marks" bind:this={place}>
  {#each shown as l (l.iso3)}
    <svg in:fade={{ duration: 400 }} out:fade={{ duration: 160 }} aria-hidden="true"><path d={l.line} /></svg>
    {#if choose}
      <button in:fade={{ duration: 400 }} out:fade={{ duration: 160 }} style:translate="{l.x}px {l.y}px" onclick={() => choose(l.iso3)}>{l.name} <b>{l.part}</b></button>
    {:else}
      <span in:fade={{ duration: 400 }} out:fade={{ duration: 160 }} style:translate="{l.x}px {l.y}px">{l.name} <b>{l.part}</b></span>
    {/if}
  {/each}
</div>

<style>
  .marks { position: absolute; inset: 0; font: 600 1.05em / 1.35 'Sofia Sans', sans-serif; }
  button, span { position: absolute; left: 0; top: 0; font: inherit; white-space: nowrap; }
  button:hover { text-decoration: underline; text-underline-offset: 0.2em; }
  b { color: var(--signal); font-weight: 600; }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke: #fff; stroke-width: 1; }
</style>
