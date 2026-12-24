<script lang="ts">
  import { fade } from 'svelte/transition'

  export interface Option { id: string; label: string }
  let { title, placeholder, options, empty, choose, close }: {
    title: string
    placeholder: string
    /** what fits the typed words; with nothing typed, a good place to begin */
    options: (query: string) => Option[]
    empty: string
    choose: (id: string) => void
    close: () => void
  } = $props()

  let query = $state('')
  let marked = $state(0)
  let field: HTMLInputElement | undefined = $state()
  const found = $derived(options(query.trim()))
  // Whoever opened this gets the focus back.
  const opener = document.activeElement as HTMLElement | null

  function leave() {
    close()
    opener?.focus()
  }
  function take(o: Option | undefined) {
    if (!o) return
    leave()
    choose(o.id)
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') marked = Math.min(found.length - 1, marked + 1)
    else if (e.key === 'ArrowUp') marked = Math.max(0, marked - 1)
    else if (e.key === 'Enter') take(found[marked])
    else if (e.key === 'Escape' || e.key === 'Tab') leave()
    else return
    e.preventDefault()
  }
  $effect(() => field?.focus())
  $effect(() => void document.querySelector(`#found-${marked}`)?.scrollIntoView({ block: 'nearest' }))
</script>

<div class="search" role="dialog" aria-modal="true" aria-label={title} transition:fade={{ duration: 180 }}>
  <button class="shade" tabindex="-1" aria-label="Закрыть" onclick={leave}></button>
  <div class="box">
    <input
      bind:this={field} bind:value={query} oninput={() => (marked = 0)} onkeydown={key} type="text" autocomplete="off" spellcheck="false"
      {placeholder} aria-label={title} role="combobox" aria-expanded="true" aria-controls="found" aria-activedescendant={found[marked] ? `found-${marked}` : undefined}
    />
    <ul id="found" role="listbox" aria-label="Что нашлось">
      {#each found as o, k (o.id)}
        <li id="found-{k}" role="option" aria-selected={k === marked}>
          <button tabindex="-1" onpointerenter={() => (marked = k)} onclick={() => take(o)}>{o.label}</button>
        </li>
      {/each}
    </ul>
    {#if query.trim() && !found.length}<p>{empty}</p>{/if}
  </div>
</div>

<style>
  .search { position: fixed; inset: 0; z-index: 2; pointer-events: auto; }
  .shade { position: absolute; inset: 0; width: 100%; height: 100%; background: rgb(var(--veil) / 0.97); cursor: default; outline: 0; }
  .box { position: absolute; inset: 9vh var(--side) 4vh; display: flex; flex-direction: column; font: 700 min(8.4vh, 7vw) / 1.02 'Sofia Sans Extra Condensed', sans-serif; pointer-events: none; }
  input { flex: none; width: 100%; border-bottom: 2px solid #fff; padding-bottom: 0.08em; outline: 0; cursor: text; caret-color: #fff; }
  .search .box input:focus-visible { outline: 0; } /* the cursor and the line under the word show the place */
  input::placeholder { color: rgb(255 255 255 / 0.6); }
  ul { margin: 0.35em 0 0; padding: 0; list-style: none; overflow-y: auto; scrollbar-width: none; pointer-events: auto; }
  li button { opacity: 0.72; transition: translate 0.25s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.15s; text-align: left; }
  li[aria-selected='true'] button { opacity: 1; translate: 0.35em 0; }
  p { margin: 0.4em 0; font: 400 clamp(1rem, 1.4vw, 1.6rem) / 1.3 'Sofia Sans', sans-serif; }
  @media (max-aspect-ratio: 1) { .box { font-size: 10.5vw; } }
</style>
