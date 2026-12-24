<script lang="ts">
  import { untrack } from 'svelte'
  import type { Readable } from 'svelte/store'
  import { fade } from 'svelte/transition'
  import type { Library } from '../data/library'
  import { DISPUTED, ICE, NO_DATA, rowOf, type Composition, type Meta, type Partner } from '../data/load'
  import { START, type State, type Store, type What as Question } from '../state/state'
  import { GROUPS, type Outcome } from '../what/reckon'
  import type { Reckoner } from '../what/reckoner'
  import type { Ends, Hit, Marks as Places } from '../world/world'
  import Ask from './Ask.svelte'
  import Compare from './Compare.svelte'
  import Controls from './Controls.svelte'
  import Hover from './Hover.svelte'
  import Marks from './Marks.svelte'
  import Name from './Name.svelte'
  import Picker from './Picker.svelte'
  import Routes from './Routes.svelte'
  import Search from './Search.svelte'
  import What from './What.svelte'
  import Years from './Years.svelte'
  import { caution, countryOptions, facts, lossOf, mainGood, money, nameOf, NO_SUCH, share, titleOf, type Facts } from './words'

  let { meta, store, library, reckoner, hit, crowded, ends, marks, trouble, ended }: { /** the story has come to its end, where it already is the map */ ended: Readable<boolean>; meta: Meta; store: Store; library: Library; reckoner: Reckoner; marks: Readable<Places | null>; hit: Readable<Hit | null>; crowded: Readable<number>; ends: Readable<Ends | null>; trouble: Readable<boolean> } = $props()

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

  /** The last question that has been answered. Until the next answer comes, words and planet stay with the one before. */
  let answered: { what: Question; spare: number; outcome: Outcome } | null = $state.raw(null)
  let unanswered = $state(false)
  $effect(() => {
    const { what, spare } = s
    void attempt
    unanswered = false
    if (!what) {
      answered = null
      return
    }
    let current = true
    reckoner.ask(what, spare / 100).then(
      (outcome) => current && outcome && (answered = { what, spare, outcome }),
      () => current && (unanswered = true),
    )
    return () => (current = false)
  })
  let size = $state.raw([innerWidth, innerHeight] as const)
  let asking = $state(false)
  function ask(): void {
    if (s.country) return store.set({ what: { who: s.country } })
    store.set({ mode: 'map' }) // at the end of the story the page would still scroll under the list
    asking = true
  }
  let comparing = $state(false)
  /** on a phone the list of an answer shows three countries, or all of them over the planet */
  let whole = $state(false)
  const question = $derived(s.what)
  $effect(() => {
    void question
    whole = false
  })
  const biggest = $derived.by(() => loaded?.comp ?? null)

  function again() {
    attempt++
    store.again()
  }

  const chosen = $derived.by(() => {
    const n = s.country ? meta.countries.findIndex((c) => c.iso3 === s.country && c.slot) : -1
    return n < 0 ? null : n
  })
  const second = $derived.by(() => {
    const n = s.versus ? meta.countries.findIndex((c) => c.iso3 === s.versus && c.slot) : -1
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

  const gone = $derived($hit?.kind === 'gone' && chosen === null ? $hit.country : null)
  const name = $derived.by(() => {
    if (gone !== null) return nameOf(meta.countries[gone]!)
    if (chosen !== null) return nameOf(meta.countries[chosen]!)
    if (under?.status === DISPUTED) return 'Спорная территория'
    if (under?.status === ICE) return 'Антарктида'
    if (under?.country != null) return nameOf(meta.countries[under.country]!)
    if (answered) return titleOf(answered.what, meta)
    return s.direction === 'sells' ? 'Что продают страны' : 'Что покупают страны'
  })

  const lines: Facts | null = $derived.by(() => {
    if (!loaded || !values) return null
    const { direction, year } = loaded.state
    const none = { goods: '', partners: '', note: '' }
    if (under?.status === DISPUTED) return { sum: 'Ни к одной стране не отнесена', ...none }
    if (under?.status === ICE) return { sum: 'Здесь никто не торгует', ...none }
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
  /** The country the words are about, if there is one, and what it loses. */
  const about = $derived(chosen ?? (under?.status === 0 ? under.country : null))
  const loss = $derived.by(() => answered && about !== null && about < meta.traders ? lossOf(answered.outcome, about, meta) : null)
  const pointed = $derived.by(() => $hit?.kind === 'item' && chosen !== null && values ? { good: meta.groups[$hit.group]!.ru, part: values[$hit.group]! / values.reduce((a, b) => a + b, 0), short: answered?.outcome.shortBy[chosen * GROUPS + $hit.group] ?? 0 } : null)
  /** An answer has its words higher up. They move there when the ones before have gone, and the new ones wait for that. */
  const place = $derived(answered ? (chosen === null ? 'asked' : 'hurt') : '')
  let stood = ''
  const wait = () => {
    const moves = place !== stood
    stood = place
    return moves ? '0.24s' : '0.11s'
  }
  /** Another subject comes in softly; the same one in another year only changes its numbers. */
  const topic = $derived.by(() => (pointed ? pointed.good : `${gone ?? ''} ${answered ? titleOf(answered.what, meta) : ''} ${chosen ?? under?.country ?? under?.status ?? ''} ${loaded?.state.direction ?? ''}`))
</script>

<svelte:window onresize={() => (size = [innerWidth, innerHeight])} />

{#snippet lost()}
  <p class="trouble">Данные не загрузились. Проверьте интернет. <button onclick={again}>Повторить</button></p>
{/snippet}

<div class={['ui', s.mode, place, whole && 'whole', second !== null && 'pair', s.mode === 'map' && chosen === null && 'space']} style:--crowded={$crowded}>
  <header>
    <button class="brand" onclick={() => (s.mode === 'story' ? scrollTo({ top: 0, behavior: 'smooth' }) : store.set({ ...START }))}>Состав</button>
    {#if s.mode === 'story'}
      <button class="quiet" onclick={() => store.set({ mode: 'map' })}>Сразу к карте</button>
    {/if}
    {#if chosen !== null}
      <button class="quiet" onclick={() => store.set({ country: null })}>Вся планета</button>
      {#if second !== null}
        <button class="quiet" aria-label="Закрыть сравнение" onclick={() => store.set({ versus: null })}>Закрыть</button>
      {:else if !s.what}
        <button class="quiet" aria-haspopup="dialog" onclick={() => (comparing = true)}>Сравнить с…</button>
      {/if}
    {/if}
    <Search {meta} {store} {biggest} />
  </header>

  {#if s.mode === 'story' && $trouble}<div class="halt">{@render lost()}</div>{/if}

  {#if s.mode === 'map'}
    {#if $crowded < 0.12}<Routes {meta} {ends} choose={(country) => store.set({ country })} />{/if}
    {#if answered && chosen === null && !whole && $crowded < 0.12}<Marks {meta} {marks} choose={(country) => store.set({ country })} />{/if}
    {#if chosen !== null && second !== null}
      {#if loaded}
        <Compare
          {meta} both={[chosen, second]} comp={loaded.comp} direction={loaded.state.direction} year={loaded.state.year} group={$hit?.kind === 'item' ? $hit.group : null}
          exchange={(which, iso3) => store.set(which ? { versus: iso3 } : { country: iso3 })}
        />
      {/if}
      {#if failed || $trouble}{@render lost()}{/if}
    {:else}
    <section class="about" aria-live="polite">
      <Name text={name} room={answered && size[0] > size[1] ? (chosen === null ? (size[1] <= 480 ? [0.13, 0.13] : [0.19, 0.15]) : size[1] <= 700 ? (size[1] <= 480 ? [0.2, 0.16] : [0.28, 0.18]) : null) : null} />
      <div class="facts">
        {#key topic}
          <div class="words" style:--wait={untrack(wait)} out:fade={{ duration: 130 }}>
            {#if pointed}
              <Hover {...pointed} />
            {:else if gone !== null}
              <p class="sum">В этом условии ни с кем не торгует</p>
            {:else if answered && loss}
              <p class="sum">Не доедет <b>{loss.lost}</b> покупок, нечем заменить <b>{loss.short}</b></p>
              {#if loss.goods}<p>{loss.goods}</p>{/if}
              {#if loss.market}<p>Потеряет покупателя, который брал <b>{loss.market}</b> экспорта</p>{/if}
            {:else if answered && !under}
              <What {meta} outcome={answered.outcome} named={!answered.what.group} bind:whole choose={(country) => store.set({ country })} />
            {:else if lines}
              <p class="sum">{lines.sum}</p>
              {#if lines.goods}<p>{lines.goods}</p>{/if}
              {#if lines.partners}<p>{lines.partners}</p>{/if}
              {#if lines.note}<p>{lines.note}</p>{/if}
              {#if !answered}<p class="source">BACI, редакция HS92, в ценах {loaded?.state.year ?? s.year} года</p>{/if}
            {/if}
          </div>
        {/key}
      </div>
      {#if answered}<p class="source caution" out:fade={{ duration: 130 }}>{caution(answered.spare)} BACI, редакция HS92, в ценах 2024 года</p>{/if}
      {#if failed || unanswered || $trouble}{@render lost()}{/if}
    </section>
    {/if}
    {#if comparing}
      <Picker
        title="С какой страной сравнить" placeholder="Сравнить с" empty={NO_SUCH} options={(query) => countryOptions(query, meta, biggest).filter((o) => o.id !== s.country)}
        choose={(versus) => store.set({ versus })} close={() => (comparing = false)}
      />
    {/if}
  {:else if $marks}
    <Marks {meta} {marks} words={['#story .without h2 .line', '#story .without']} />
  {/if}

  {#if s.mode === 'map' || $ended}
    <footer>
      {#if s.what}
        <div class="row" out:fade={{ duration: 130 }}><Ask {meta} {store} what={s.what} spare={s.spare} {biggest} /></div>
      {:else}
        <div class="row" out:fade={{ duration: 130 }}>
        <Controls direction={s.direction} choose={(direction) => store.set({ mode: 'map', direction })} />
        <Years {meta} {library} year={s.year} direction={s.direction} choose={(year) => store.set({ mode: 'map', year })} />
        <button class="whatif" onclick={ask}>Что если…</button>
        </div>
      {/if}
    </footer>
    {#if asking}
      <Picker
        title="Какую страну отключить" placeholder="Кого отключить" empty={NO_SUCH} options={(query) => countryOptions(query, meta, biggest)}
        choose={(who) => store.set({ mode: 'map', what: { who } })} close={() => (asking = false)}
      />
    {/if}
  {/if}
</div>

<style>
  .ui { position: fixed; inset: 0; pointer-events: none; --side: 3.4vw; font-size: clamp(1rem, min(1.2vw, 2.15vh), 1.5rem); line-height: 1.35; }
  /* Around the planet it is darker than around a raised country. */
  .space { --veil: 3 44 51; }
  .ui :global(:focus-visible) { outline: 2px solid #fff; outline-offset: 0.3em; }
  /* The land comes under the words when the reader moves closer; the colour of the water then rises behind them. */
  .map::before {
    content: ''; position: absolute; inset: 0; opacity: var(--crowded);
    background: linear-gradient(90deg, rgb(var(--veil) / 0.94) 0 30%, transparent 56%), linear-gradient(0deg, rgb(var(--veil) / 0.94) 0 9%, transparent 24%), linear-gradient(180deg, rgb(var(--veil) / 0.9) 0 5%, transparent 15%);
  }
  .pair::before { background: linear-gradient(0deg, rgb(var(--veil) / 0.94) 0 26%, transparent 40%), linear-gradient(180deg, rgb(var(--veil) / 0.94) 0 22%, transparent 34%); }
  /* Over the shine of the barrels the words at the top need a darker ground. */
  .story::before { content: ''; position: absolute; inset: 0 0 auto; height: 22vh; will-change: opacity; opacity: var(--dusk, 0); background: linear-gradient(180deg, rgb(3 12 13 / 0.86) 0 30%, transparent); }
  /* The words of the map wait until the camera has left the barrels. */
  .about, footer { animation: come 0.5s 0.35s both; }
  .facts { display: grid; }
  .words { grid-area: 1 / 1; animation: come 0.24s var(--wait) ease-in-out both; }
  .caution { animation: come 0.24s 0.24s ease-in-out both; }
  @keyframes come { from { opacity: 0; } }
  header { position: absolute; inset: 2.6vh var(--side) auto; display: flex; gap: 2em; align-items: baseline; }
  .brand { font: 800 1.9em / 1 'Sofia Sans Extra Condensed', sans-serif; }
  .quiet { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.25em; }
  /* The name stands on a line that never moves, whatever is written under it. */
  .about { position: absolute; left: var(--side); top: 48%; width: 34vw; transition: top 0s 0.235s; }
  .about > :global(h2) { position: absolute; inset: auto 0 100%; }
  .about p { margin: 0.3em 0 0; max-width: 30em; text-wrap: pretty; }
  .about .sum { margin-top: 0.55em; font: 600 1.9em / 1.05 'Sofia Sans Extra Condensed', sans-serif; }
  .about .trouble { margin-top: 0.9em; }
  .pair > .trouble { position: absolute; inset: 7.4vh var(--side) auto; margin: 0; }
  .halt { position: absolute; inset: auto var(--side) 3.2vh; }
  .halt .trouble { margin: 0; }
  .trouble button { text-decoration: underline; text-underline-offset: 0.2em; }
  .about .source { margin-top: 0.9em; font-size: 0.8em; }
  .about b { color: var(--signal); font-weight: 600; }
  /* The list of an answer needs more room, so its headline stands higher. */
  .asked .about { top: 27%; }
  .asked .about .source { margin-top: 0.4em; }
  .whatif { flex: none; font: 600 1.9em / 1.5 'Sofia Sans Extra Condensed', sans-serif; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.18em; }
  footer { position: absolute; inset: auto var(--side) 3.2vh; display: grid; align-items: end; }
  .row { grid-area: 1 / 1; position: relative; min-width: 0; display: flex; gap: 3.5vw; align-items: end; animation: come 0.24s 0.11s ease-in-out both; }
  /* A low window: the whole list lies over the planet in two columns. */
  @media (min-aspect-ratio: 1) and (max-height: 700px) {
    .asked .about { top: 25%; }
    .hurt .about { top: 40%; }
    .asked .about p, .hurt .about p { margin-top: 0.2em; }
    .asked.whole::before { opacity: 1; background: linear-gradient(90deg, rgb(var(--veil) / 0.94) 0 66%, transparent 84%); }
  }
  /* A phone on its side. */
  @media (min-aspect-ratio: 1) and (max-height: 480px) {
    .ui { font-size: 0.82rem; }
    .asked .about { width: 46vw; }
    .hurt .about { top: 33%; }
    .hurt .about .sum { font-size: 1.6em; }
    .about .caution { max-width: 44em; }
  }
  @media (max-aspect-ratio: 1) {
    .ui { --side: 5vw; font-size: clamp(1rem, 4.2vw, 1.6rem); }
    .map::before { opacity: 1; background: linear-gradient(180deg, rgb(var(--veil) / 0.94) 0 calc(16% + 20% * var(--crowded)), transparent calc(30% + 22% * var(--crowded))), linear-gradient(0deg, rgb(var(--veil) / 0.94) 0 14%, transparent 24%); }
    .map.pair::before { background: linear-gradient(180deg, rgb(var(--veil) / 0.94) 0 14%, transparent 22%), linear-gradient(0deg, rgb(var(--veil) / 0.94) 0 14%, transparent 20%); }
    header { gap: 0.9em; }
    .about, .asked .about { top: 8.5vh; width: auto; right: var(--side); }
    .asked.whole::before { opacity: 1; background: linear-gradient(180deg, rgb(var(--veil) / 0.94) 0 66%, transparent 76%), linear-gradient(0deg, rgb(var(--veil) / 0.94) 0 18%, transparent 24%); }
    .about > :global(h2) { position: static; }
    .about .sum { font-size: 1.6em; }
    /* A tall country reaches up to the words, so the caution stands below it. */
    .hurt .caution { position: fixed; inset: auto var(--side) calc(2.6vh + 8.6rem); }
    .whatif { position: absolute; right: 0; top: 0; }
    .row { flex-direction: column; align-items: stretch; gap: 1.2vh; }
  }
</style>
