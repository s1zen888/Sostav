<script lang="ts">
  import { cubicIn, cubicOut } from 'svelte/easing'
  import { fitName } from './words'

  let { text }: { text: string } = $props()
  let width = $state(0)
  let height = $state(innerHeight)
  let font = $state(false)
  const FACE = '800 100px "Sofia Sans Extra Condensed"'
  document.fonts.load(FACE, 'Яя').then(() => (font = true), () => (font = true))

  const pen = new OffscreenCanvas(1, 1).getContext('2d')
  const measure = (s: string) => {
    if (!pen) return s.length * 0.4
    pen.font = FACE
    return pen.measureText(s).width / 100
  }
  const tall = $derived(width > 0 && height > innerWidth)
  const fitted = $derived.by(() => {
    void font
    return fitName(text, measure, { width: Math.max(1, width) * 0.98, height: height * (tall ? 0.13 : 0.34), largest: height * (tall ? 0.1 : 0.21) })
  })
  // Words slide behind an edge, as the headline of the story does.
  const rise = (_: Element, { delay = 0 }) => ({ delay, duration: 620, easing: cubicOut, css: (t: number) => `translate: 0 ${(1 - t) * 112}%` })
  const fall = (_: Element) => ({ duration: 260, easing: cubicIn, css: (t: number) => `translate: 0 ${(t - 1) * 112}%` })
</script>

<svelte:window onresize={() => (height = innerHeight)} />

<h2 bind:clientWidth={width} aria-label={text}>
  {#key text}
    <span class="name" aria-hidden="true" style:font-size="{fitted.size}px">
      {#each fitted.lines as line, k (k)}
        <span class="edge"><span in:rise|global={{ delay: 210 + k * 70 }} out:fall|global>{line}</span></span>
      {/each}
    </span>
  {/key}
</h2>

<style>
  h2 { display: grid; margin: 0; font: 800 1em / 0.84 'Sofia Sans Extra Condensed', sans-serif; letter-spacing: -0.008em; white-space: nowrap; }
  .name { grid-area: 1 / 1; align-self: end; display: flex; flex-direction: column; } /* a column, because margins of blocks would merge */
  .edge { display: block; overflow: clip; padding: 0.12em 0.05em 0.1em 0; margin-block: -0.11em; }
  .edge > span { display: block; }
</style>
