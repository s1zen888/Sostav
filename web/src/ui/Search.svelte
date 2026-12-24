<script lang="ts">
  import type { Composition, Meta } from '../data/load'
  import type { Store } from '../state/state'
  import Picker from './Picker.svelte'
  import { countryOptions, NO_SUCH } from './words'

  let { meta, store, biggest }: { meta: Meta; store: Store; biggest: Composition | null } = $props()

  let open = $state(false)
</script>

<button class="open" aria-label="Поиск страны" onclick={() => (open = true)}>Поиск<span class="more">&nbsp;страны</span></button>

{#if open}
  <Picker
    title="Поиск страны" placeholder="Страна" empty={NO_SUCH} options={(query) => countryOptions(query, meta, biggest)}
    choose={(country) => store.set({ mode: 'map', country, versus: null })} close={() => (open = false)}
  />
{/if}

<style>
  .open { margin-left: auto; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.25em; }
  @media (max-aspect-ratio: 1) { .more { display: none; } }
</style>
