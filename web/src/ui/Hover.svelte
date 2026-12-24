<script lang="ts">
  import { share } from './words'

  let { good, part, short = 0 }: { good: string; part: number; short?: number } = $props()
</script>

<p class="sum">{good}, {share(part)}</p>
<p>{Math.round(part * 1000) || 'Меньше одного'} из 1000 предметов</p>
{#if short}<p>Нечем заменить <b>{share(short)}</b></p>{/if}

<style>
  p { margin: 0.3em 0 0; }
  b { color: var(--signal); font-weight: 600; }
  .sum { margin-top: 0.55em; font: 600 1.9em / 1.05 'Sofia Sans Extra Condensed', sans-serif; }
</style>
