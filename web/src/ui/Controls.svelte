<script lang="ts">
  import type { Direction } from '../data/load'

  let { direction, choose }: { direction: Direction; choose: (d: Direction) => void } = $props()
</script>

<div role="group" aria-label="Что показать">
  <button aria-pressed={direction === 'sells'} onclick={() => choose('sells')}>Продаёт</button>
  <button aria-pressed={direction === 'buys'} onclick={() => choose('buys')}>Покупает</button>
</div>

<style>
  div { display: flex; gap: 1em; font: 600 1.9em / 1 'Sofia Sans Extra Condensed', sans-serif; }
  button { padding-block: 0.25em; opacity: 0.74; background: linear-gradient(#fff, #fff) 0 100% / 0 2px no-repeat; transition: background-size 0.45s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.2s; }
  button:hover { opacity: 1; }
  button[aria-pressed='true'] { opacity: 1; background-size: 100% 2px; }
</style>
