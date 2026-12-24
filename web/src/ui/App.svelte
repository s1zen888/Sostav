<script lang="ts">
  import type { Readable } from 'svelte/store'
  import { fade } from 'svelte/transition'
  import type { Library } from '../data/library'
  import { DISPUTED, NO_DATA, rowOf, type Composition, type Meta, type Partner } from '../data/load'
  import { START, type State, type Store } from '../state/state'
  import type { Ends, Hit } from '../world/world'
  import Controls from './Controls.svelte'
  import Hover from './Hover.svelte'
  import Name from './Name.svelte'
  import Routes from './Routes.svelte'
  import Search from './Search.svelte'
  import Years from './Years.svelte'
  import { facts, mainGood, money, nameOf, share, type Facts } from './words'

  let { meta, store, library, hit, crowded, ends, trouble }: { meta: Meta; store: Store; library: Library; hit: Readable<Hit | null>; crowded: Readable<number>; ends: Readable<Ends | null>; trouble: Readable<boolean> } = $props()

  // svelte-ignore state_referenced_locally
  let s: State = $state.raw(store.get())
  $effect(() => store.subscribe((now) => (s = now)))

  /** Numbers of the chosen year; the old ones stay until the new ones have arrived. */
  let loaded: { state: State; comp: Composition; partners: Partner[] } | null = $state.raw(null)
  let failed = $state(false)
  let attempt = $state(0)
  $effect(() => {
    const now = s
    void attempt
    let current = true
    let whole = true
    const partners = now.country ? library.partners(now.country).catch(() => ((whole = false), null)) : null
    Promise.all([library.comp(now.direction, now.year), partners]).then(
      ([comp, partners]) => {
        if (!current) return
        failed = !whole
        loaded = { state: now, comp, partners: partners?.of(now.direction, now.year) ?? [] }
      },
      () => current && (failed = true),
    )
    return () => (current = false)
  })

  function again() {
    attempt++
    store.again()
  }

  const chosen = $derived.by(() => {
    const n = s.country ? meta.countries.findIndex((c) => c.iso3 === s.country && c.slot) : -1
    return n < 0 ? null : n
  })
  const under = $derived($hit?.kind === 'land' && chosen === null ? $hit : null)
  const values = $derived.by(() => {
    if (!loaded) return null
    const { comp, state } = loaded
    const who = chosen ?? under?.country ?? null
    if (who !== null) return comp.of(rowOf(meta, who, state.year))
    return meta.groups.map((_, g) => meta.countries.slice(0, meta.traders).reduce((sum, _c, n) => sum + comp.of(n)[g]!, 0))
  })

  const name = $derived.by(() => {
    if (chosen !== null) return nameOf(meta.countries[chosen]!)
    if (under?.status === DISPUTED) return 'Спорная территория'
    if (under?.country != null) return nameOf(meta.countries[under.country]!)
    return s.direction === 'sells' ? 'Что продают страны' : 'Что покупают страны'
  })

  const lines: Facts | null = $derived.by(() => {
    if (!loaded || !values) return null
    const { direction, year } = loaded.state
    const none = { goods: '', partners: '', note: '' }
    if (under?.status === DISPUTED) return { sum: 'Ни к одной стране не отнесена', ...none }
    if (under?.country != null && under.status === NO_DATA) return { sum: 'Нет данных', ...none }
    const who = chosen ?? under?.country ?? null
    if (who !== null) return facts(meta, meta.countries[who]!, values, chosen === null || loaded.state.country !== s.country ? [] : loaded.partners, direction, year)
    const main = mainGood(values, meta)
    return {
      sum: `Весь мир: ${money(values.reduce((a, b) => a + b, 0))}`,
      goods: main ? `Больше всего: ${meta.groups[main.group]!.ru.toLowerCase()}, ${share(main.part)}` : '',
      partners: `Чем выше земля, тем больше ${direction === 'sells' ? 'экспорта' : 'импорта'} на человека`,
      note: '',
    }
  })
  const pointed = $derived($hit?.kind === 'item' && chosen !== null && values ? { good: meta.groups[$hit.group]!.ru, part: values[$hit.group]! / values.reduce((a, b) => a + b, 0) } : null)
  /** Another subject comes in softly; the same one in another year only changes its numbers. */
  const topic = $derived.by(() => (pointed ? pointed.good : `${chosen ?? under?.country ?? under?.status ?? ''} ${loaded?.state.direction ?? ''}`))
</script>

<div class={['ui', s.mode]} style:--crowded={$crowded}>
  <header>
    <button class="brand" onclick={() => (s.mode === 'story' ? scrollTo({ top: 0, behavior: 'smooth' }) : store.set({ ...START }))}>Состав</button>
    {#if s.mode === 'story'}
      <button class="quiet" onclick={() => store.set({ mode: 'map' })}>Сразу к карте</button>
    {/if}
    {#if chosen !== null}
      <button class="quiet" onclick={() => store.set({ country: null })}>Вся планета</button>
    {/if}
    <Search {meta} {store} biggest={loaded?.comp ?? null} />
  </header>

  {#if s.mode === 'map'}
    {#if $crowded < 0.12}<Routes {meta} {ends} choose={(country) => store.set({ country })} />{/if}
    <section class="about" aria-live="polite">
      <Name text={name} />
      <div class="facts">
        {#key topic}
          <div class="words" out:fade={{ duration: 130 }}>
            {#if pointed}
              <Hover {...pointed} />
            {:else if lines}
              <p class="sum">{lines.sum}</p>
              {#if lines.goods}<p>{lines.goods}</p>{/if}
              {#if lines.partners}<p>{lines.partners}</p>{/if}
              {#if lines.note}<p>{lines.note}</p>{/if}
              <p class="source">BACI, редакция HS92, в ценах {loaded?.state.year ?? s.year} года</p>
            {/if}
          </div>
        {/key}
      </div>
      {#if failed || $trouble}
        <p class="trouble">Данные не загрузились. Проверьте интернет. <button onclick={again}>Повторить</button></p>
      {/if}
    </section>
    <footer>
      <Controls direction={s.direction} choose={(direction) => store.set({ direction })} />
      <Years {meta} {library} year={s.year} direction={s.direction} choose={(year) => store.set({ year })} />
    </footer>
  {/if}
</div>

<style>
  .ui { position: fixed; inset: 0; pointer-events: none; --side: 3.4vw; font-size: clamp(1rem, 1.2vw, 1.5rem); line-height: 1.35; }
  .ui :global(:focus-visible) { outline: 2px solid #fff; outline-offset: 0.3em; }
  /* The land comes under the words when the reader moves closer; the colour of the water then rises behind them. */
  .map::before {
    content: ''; position: absolute; inset: 0; opacity: var(--crowded);
    background: linear-gradient(90deg, rgb(8 74 78 / 0.94) 0 30%, transparent 56%), linear-gradient(0deg, rgb(8 74 78 / 0.94) 0 9%, transparent 24%), linear-gradient(180deg, rgb(8 74 78 / 0.9) 0 5%, transparent 15%);
  }
  /* Over the shine of the barrels the words at the top need a darker ground. */
  .story::before { content: ''; position: absolute; inset: 0 0 auto; height: 22vh; opacity: var(--dusk, 0); background: linear-gradient(180deg, rgb(3 12 13 / 0.86) 0 30%, transparent); }
  /* The words of the map wait until the camera has left the barrels. */
  .about, footer { animation: come 0.5s 0.35s both; }
  .facts { display: grid; }
  .words { grid-area: 1 / 1; animation: come 0.24s 0.11s ease-in-out both; }
  @keyframes come { from { opacity: 0; } }
  header { position: absolute; inset: 2.6vh var(--side) auto; display: flex; gap: 2em; align-items: baseline; }
  .brand { font: 800 1.9em / 1 'Sofia Sans Extra Condensed', sans-serif; }
  .quiet { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.25em; }
  /* The name stands on a line that never moves, whatever is written under it. */
  .about { position: absolute; left: var(--side); top: 48%; width: 34vw; }
  .about > :global(h2) { position: absolute; inset: auto 0 100%; }
  .about p { margin: 0.3em 0 0; max-width: 30em; text-wrap: pretty; }
  .about .sum { margin-top: 0.55em; font: 600 1.9em / 1.05 'Sofia Sans Extra Condensed', sans-serif; }
  .about .trouble { margin-top: 0.9em; }
  .about .trouble button { text-decoration: underline; text-underline-offset: 0.2em; }
  .about .source { margin-top: 0.9em; font-size: 0.8em; }
  footer { position: absolute; inset: auto var(--side) 3.2vh; display: flex; gap: 3.5vw; align-items: end; }
  @media (max-aspect-ratio: 1) {
    .ui { --side: 5vw; font-size: clamp(1rem, 4.2vw, 1.6rem); }
    .map::before { opacity: 1; background: linear-gradient(180deg, rgb(8 74 78 / 0.94) 0 calc(16% + 20% * var(--crowded)), transparent calc(30% + 22% * var(--crowded))), linear-gradient(0deg, rgb(8 74 78 / 0.94) 0 14%, transparent 24%); }
    header { gap: 1.2em; }
    .about { top: 8.5vh; width: auto; right: var(--side); }
    .about > :global(h2) { position: static; }
    .about .sum { font-size: 1.6em; }
    footer { flex-direction: column; align-items: stretch; gap: 1.2vh; }
  }
</style>
