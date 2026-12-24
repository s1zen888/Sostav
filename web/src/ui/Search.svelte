<script lang="ts">
  import { fade } from 'svelte/transition'
  import type { Composition, Country, Meta } from '../data/load'
  import type { Store } from '../state/state'
  import { find, nameOf } from './words'

  let { meta, store, biggest }: { meta: Meta; store: Store; biggest: Composition | null } = $props()

  const ROOM = 8
  let open = $state(false)
  let query = $state('')
  let marked = $state(0)
  let field: HTMLInputElement | undefined = $state()
  let opener: HTMLButtonElement | undefined = $state()

  const found: Country[] = $derived.by(() => {
    if (query.trim()) return find(query, meta.countries).slice(0, ROOM)
    if (!biggest) return []
    // Nothing is typed yet: the largest traders are a good place to begin.
    const sum = (n: number) => biggest.of(n).reduce((a, b) => a + b, 0)
    return meta.countries.map((c, n) => ({ c, v: c.slot ? sum(n) : 0 })).sort((a, b) => b.v - a.v).slice(0, ROOM).map((x) => x.c)
  })

  function show() {
    query = ''
    marked = 0
    open = true
  }
  function close() {
    open = false
    opener?.focus()
  }
  function choose(c: Country | undefined) {
    if (!c) return
    store.set({ mode: 'map', country: c.iso3 })
    close()
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') marked = Math.min(found.length - 1, marked + 1)
    else if (e.key === 'ArrowUp') marked = Math.max(0, marked - 1)
    else if (e.key === 'Enter') choose(found[marked])
    else if (e.key === 'Escape' || e.key === 'Tab') close()
    else return
    e.preventDefault()
  }
  $effect(() => field?.focus())
</script>

<button class="open" bind:this={opener} onclick={show}>Поиск страны</button>

{#if open}
  <div class="search" role="dialog" aria-modal="true" aria-label="Поиск страны" transition:fade={{ duration: 180 }}>
    <button class="shade" tabindex="-1" aria-label="Закрыть поиск" onclick={close}></button>
    <div class="box">
      <input
        bind:this={field} bind:value={query} oninput={() => (marked = 0)} onkeydown={key} type="text" autocomplete="off" spellcheck="false"
        placeholder="Страна" aria-label="Название страны" role="combobox" aria-expanded="true" aria-controls="found" aria-activedescendant={found[marked] ? `found-${found[marked].iso3}` : undefined}
      />
      <ul id="found" role="listbox" aria-label="Найденные страны">
        {#each found as c, k (c.iso3)}
          <li id="found-{c.iso3}" role="option" aria-selected={k === marked}>
            <button tabindex="-1" onpointerenter={() => (marked = k)} onclick={() => choose(c)}>{nameOf(c)}</button>
          </li>
        {/each}
      </ul>
      {#if query.trim() && !found.length}<p>Такой страны нет. Проверьте название.</p>{/if}
    </div>
  </div>
{/if}

<style>
  .open { margin-left: auto; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.25em; }
  .search { position: fixed; inset: 0; z-index: 2; pointer-events: auto; }
  .shade { position: absolute; inset: 0; width: 100%; height: 100%; background: rgb(8 74 78 / 0.97); cursor: default; outline: 0; }
  .box { position: absolute; left: var(--side); top: 9vh; right: var(--side); font: 700 min(8.4vh, 7vw) / 1.02 'Sofia Sans Extra Condensed', sans-serif; pointer-events: none; }
  input { width: 100%; border-bottom: 2px solid #fff; padding-bottom: 0.08em; outline: 0; cursor: text; caret-color: #fff; }
  .search .box input:focus-visible { outline: 0; } /* the cursor and the line under the word show the place */
  input::placeholder { color: rgb(255 255 255 / 0.6); }
  ul { margin: 0.35em 0 0; padding: 0; list-style: none; }
  li button { opacity: 0.72; transition: translate 0.25s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.15s; text-align: left; }
  li[aria-selected='true'] button { opacity: 1; translate: 0.35em 0; }
  p { margin: 0.4em 0; font: 400 clamp(1rem, 1.4vw, 1.6rem) / 1.3 'Sofia Sans', sans-serif; }
  @media (max-aspect-ratio: 1) { .box { font-size: 10.5vw; } }
</style>
