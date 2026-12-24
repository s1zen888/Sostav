<script lang="ts">
  // Two countries at once: each has its name above and its numbers below; on a phone both stand above the land.
  import { rowOf, type Composition, type Direction, type Meta } from '../data/load'
  import { seats } from '../world/pair'
  import Name from './Name.svelte'
  import Picker from './Picker.svelte'
  import { countryOptions, facts, nameOf, NO_SUCH, share } from './words'

  let { meta, both, comp, direction, year, group, exchange }: {
    meta: Meta
    /** places in meta.countries */
    both: readonly [number, number]
    comp: Composition
    direction: Direction
    year: number
    /** goods under the pointer */
    group: number | null
    /** the reader has chosen another first or second country */
    exchange: (which: 0 | 1, iso3: string) => void
  } = $props()

  let picking = $state(false)
  let which: 0 | 1 = 0
  let width = $state(innerWidth)
  let height = $state(innerHeight)
  const tall = $derived(height > width)
  /** On a tall screen the words about the second country begin where the land of the first one ends. */
  const band = $derived(tall ? seats(meta.countries[both[0]]!.slot!.box, meta.countries[both[1]]!.slot!.box, width / height).band[0] : 0)
  const list = $derived(
    both.map((who) => {
      const values = comp.of(rowOf(meta, who, year))
      const all = values.reduce((a, b) => a + b, 0)
      const part = group === null || !all ? null : values[group]! / all
      const about = facts(meta, meta.countries[who]!, values, [], direction, year)
      return part === null
        ? { who, first: about.sum, second: about.goods, note: about.note }
        : { who, first: `${meta.groups[group!]!.ru}, ${share(part)}`, second: `${Math.round(part * 1000) || (part ? 'Меньше одного' : 0)} из 1000 предметов`, note: '' }
    }),
  )
</script>

<svelte:window onresize={() => ([width, height] = [innerWidth, innerHeight])} />

<section class="compare" aria-live="polite">
  {#each list as { who, first, second, note }, k (k)}
    <div class="one" style:--from={k ? `${band * 100}%` : null}>
      <Name text={nameOf(meta.countries[who]!)} room={tall ? [0.058, 0.055] : [0.17, 0.125]} />
      <div class="words">
        <p class="sum">{first}</p>
        <p>{second}</p>
        {#if note}<p>{note}</p>{/if}
        <button aria-label="Другая страна вместо: {nameOf(meta.countries[who]!)}" aria-haspopup="dialog" onclick={() => { which = k as 0 | 1; picking = true }}>Другая страна</button>
        {#if k}<span class="source">BACI, редакция HS92, в ценах {year} года</span>{/if}
      </div>
    </div>
  {/each}
</section>

{#if picking}
  <Picker
    title="Какую страну поставить рядом" placeholder="Страна" empty={NO_SUCH}
    options={(query) => countryOptions(query, meta, comp).filter((o) => both.every((n) => meta.countries[n]!.iso3 !== o.id))}
    choose={(iso3) => exchange(which, iso3)} close={() => (picking = false)}
  />
{/if}

<style>
  .compare { position: absolute; inset: 0; animation: come 0.5s 0.35s both; }
  @keyframes come { from { opacity: 0; } }
  .one { position: absolute; inset: 9.5vh calc(50% + 1vw) 15.5vh var(--side); display: flex; flex-direction: column; justify-content: space-between; }
  .one + .one { inset-inline: calc(50% + 1vw) var(--side); }
  .words { position: relative; min-height: 10.5vh; }
  p { margin: 0.2em 0 0; }
  .sum { margin: 0; font: 600 1.7em / 1.05 'Sofia Sans Extra Condensed', sans-serif; }
  button { margin-top: 0.25em; font-size: 0.88em; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.25em; }
  .source { margin-left: 1.6em; font-size: 0.8em; }
  @media (min-aspect-ratio: 1) and (max-height: 480px) {
    .one { bottom: 17vh; }
  }
  @media (max-aspect-ratio: 1) {
    .one, .one + .one { inset: var(--from, 8.2%) var(--side) auto; display: block; }
    .words { min-height: 0; margin-top: 0.3em; line-height: 1.25; }
    .sum { font-size: 1.35em; }
    p { margin: 0; }
    .source { display: none; }
    button { position: absolute; right: 0; top: 0; margin: 0; }
  }
</style>
