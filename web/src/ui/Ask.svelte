<script lang="ts">
  // The bottom row while a question is open: what is taken away, and how much the others can add.
  import type { Composition, Meta } from '../data/load'
  import type { Store, What } from '../state/state'
  import Picker, { type Option } from './Picker.svelte'
  import { countryOptions, groupOptions, lower, nameOf, NO_SUCH } from './words'

  let { meta, store, what, spare, biggest }: { meta: Meta; store: Store; what: What; spare: number; biggest: Composition | null } = $props()

  const ALL = '*'
  let open: 'who' | 'with' | 'group' | null = $state(null)
  const named = (iso3: string) => nameOf(meta.countries.find((c) => c.iso3 === iso3 && c.slot)!)
  const all = (label: string, query: string, rest: Option[]) => (query ? rest : [{ id: ALL, label }, ...rest])
  const fields = $derived([
    { id: 'who', label: what.with || what.group ? 'Страна' : 'Отключить', value: named(what.who) },
    { id: 'with', label: 'Торговля', value: what.with ? `с одной страной: ${named(what.with)}` : 'со всеми' },
    { id: 'group', label: 'Товар', value: what.group ? lower(meta.groups.find((g) => g.id === what.group)!.ru) : 'любой' },
  ] as const)
</script>

<div class="ask" role="group" aria-label="Условие">
  {#each fields as f (f.id)}
    <p>{f.label} <button aria-haspopup="dialog" onclick={() => (open = f.id)}>{f.value}</button></p>
  {/each}
  <label>
    <span>Замена от других <b>{spare}%</b></span>
    <input type="range" aria-label="Замена от других" aria-valuetext="{spare}%" min="0" max="50" step="5" value={spare} style:--at={spare / 50} oninput={(e) => store.set({ spare: Number(e.currentTarget.value) })} />
  </label>
  <button class="close" onclick={() => store.set({ what: null })}>Закрыть</button>
</div>

{#if open === 'who'}
  <Picker
    title="Какую страну отключить" placeholder="Кого отключить" empty={NO_SUCH} options={(q) => countryOptions(q, meta, biggest)}
    choose={(who) => store.set({ what: { ...what, who } })} close={() => (open = null)}
  />
{:else if open === 'with'}
  <Picker
    title="С кем прекратить торговлю" placeholder="С кем" empty={NO_SUCH}
    options={(q) => all('Со всеми', q, countryOptions(q, meta, biggest).filter((o) => o.id !== what.who))}
    choose={(id) => store.set({ what: { who: what.who, ...(id !== ALL && { with: id }) } })} close={() => (open = null)}
  />
{:else if open === 'group'}
  <Picker
    title="Какой товар убрать" placeholder="Товар" empty="Такого товара нет. Проверьте название."
    options={(q) => all('Любой', q, groupOptions(q, meta))}
    choose={(id) => store.set({ what: { who: what.who, ...(id !== ALL && { group: id }) } })} close={() => (open = null)}
  />
{/if}

<style>
  .ask { flex: 1; display: flex; flex-wrap: wrap; gap: 0.4em 2.2em; align-items: end; }
  p { margin: 0; }
  p button { display: block; font: 600 1.6em / 1.15 'Sofia Sans Extra Condensed', sans-serif; text-align: left; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.18em; }
  label { flex: 0 1 15em; display: grid; cursor: pointer; }
  b { font-weight: inherit; font-variant-numeric: tabular-nums; }
  input { --knob: 14px; appearance: none; width: 100%; height: 1.84em; margin: 0; background: linear-gradient(rgb(255 255 255 / 0.6)) center / 100% 2px no-repeat; }
  input::-webkit-slider-thumb { appearance: none; width: var(--knob); height: var(--knob); border-radius: 50%; background: #fff; }
  input::-moz-range-thumb { width: var(--knob); height: var(--knob); border: 0; border-radius: 50%; background: #fff; }
  .close { margin-left: auto; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.25em; }
  @media (max-aspect-ratio: 1) {
    .ask { gap: 0.5em 1.4em; }
    p button { font-size: 1.35em; }
    label { flex: 1 1 8em; }
  }
</style>
