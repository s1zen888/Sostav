<script lang="ts">
  // The answer for the whole planet: how much is missing, and who is hurt.
  import type { Meta } from '../data/load'
  import type { Outcome } from '../what/reckon'
  import { hurt, unsold } from '../what/results'
  import { lower, money, nameOf, share } from './words'

  let { meta, outcome, named, whole = $bindable(), choose }: { meta: Meta; outcome: Outcome; /** say which goods are missing */ named: boolean; whole: boolean; choose: (iso3: string) => void } = $props()

  const MANY = 10
  let sellers = $state(false)
  const short = $derived(hurt(outcome, meta, MANY).map((h) => ({ who: h.who, part: h.short, good: named ? lower(meta.groups[h.group]!.ru) : '' })))
  const market = $derived(unsold(outcome, meta, MANY).map((h) => ({ ...h, good: '' })))
  const list = $derived(sellers && market.length ? market : short)
</script>

{#if !outcome.world.lost}
<p class="lead">В данных 2024 года такой торговли нет</p>
{:else}
<p class="lead">Не доедет товаров на <b>{money(outcome.world.lost * 1000)}</b>, из них нечем заменить <b>{money(outcome.world.short * 1000)}</b></p>
{#if market.length}
  <p class="tabs" role="group" aria-label="Список">
    <button aria-pressed={!sellers} onclick={() => (sellers = false)}>Кому не хватит</button>
    <button aria-pressed={sellers} onclick={() => (sellers = true)}>Кто потеряет покупателя</button>
  </p>
{/if}
{#if list.length}
  <ol class={[whole && 'whole']}>
    {#each list as { who, part, good } (who)}
      <li>
        <b>{share(part)}</b>
        <button onclick={() => choose(meta.countries[who]!.iso3)}>{nameOf(meta.countries[who]!)}</button>
        {#if good}<span>{good}</span>{/if}
      </li>
    {/each}
  </ol>
  {#if list.length > 3}<button class="more" aria-expanded={whole} onclick={() => (whole = !whole)}>{whole ? 'Первые три' : `Все ${list.length}`}</button>{/if}
  <p class={['note', whole && 'whole']}>{sellers && market.length ? 'Доля экспорта, которая уходила в эту страну.' : `Доля импорта, которую нечем заменить${named ? ', и главный товар' : ''}.`} Страны от 1 млн жителей.</p>
{:else}
  <p>Ни одна большая страна не потеряет и тысячной доли покупок.</p>
{/if}
{/if}

<style>
  p { margin: 0.5em 0 0; }
  b { color: var(--signal); font-weight: 600; }
  .lead { font: 600 1.45em / 1.1 'Sofia Sans Extra Condensed', sans-serif; margin-top: 0.5em; min-height: 2.2em; } /* two lines, or the list would jump with the slider */
  .tabs { display: flex; gap: 1.2em; }
  .tabs button { opacity: 0.8; padding-bottom: 0.15em; background: linear-gradient(#fff, #fff) 0 100% / 0 1px no-repeat; transition: background-size 0.35s cubic-bezier(0.2, 0.8, 0.2, 1); }
  .tabs button[aria-pressed='true'] { opacity: 1; background-size: 100% 1px; }
  ol { margin: 0.45em 0 0; padding: 0; list-style: none; }
  li { display: grid; grid-template-columns: 3.4em auto 1fr; gap: 0.5em; align-items: baseline; line-height: 1.32; white-space: nowrap; }
  li b { text-align: right; font-variant-numeric: tabular-nums; }
  li button { text-align: left; }
  li button:hover { text-decoration: underline; text-underline-offset: 0.2em; }
  li span { overflow: hidden; text-overflow: ellipsis; font-size: 0.88em; }
  .more { display: none; }
  .note { font-size: 0.8em; }
  @media (max-aspect-ratio: 1) {
    p { margin-top: 0.3em; }
    .lead { font-size: 1.25em; }
  }
  @media (max-aspect-ratio: 1), (max-height: 700px) {
    ol:not(.whole) li:nth-child(n + 4), .note:not(.whole) { display: none; }
    .more { display: block; margin-top: 0.2em; text-decoration: underline; text-underline-offset: 0.2em; }
  }
  @media (min-aspect-ratio: 1) and (max-height: 700px) {
    .whole { width: 62vw; max-width: none; }
    ol.whole { columns: 2; column-gap: 1.5em; }
    .lead { font-size: 1.3em; }
  }
  @media (min-aspect-ratio: 1) and (max-height: 480px) {
    .lead { min-height: 0; }
  }
</style>
