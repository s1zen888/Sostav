<script lang="ts">
  import { untrack } from 'svelte'
  import { fitName } from './words'

  let { text, room = null }: { text: string; /** height of the name and of its largest letters, shares of the window */ room?: Room } = $props()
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
  type Room = readonly [number, number] | null
  const fit = (words: string, room: Room) => {
    void font
    const [high, largest] = room ?? (tall ? [0.13, 0.1] : [0.34, 0.21])
    return fitName(words, measure, { width: Math.max(1, width) * 0.98, height: height * high, largest: height * largest })
  }

  // Words slide behind an edge, as the headline of the story does. The one before leaves first, and a name that has
  // not come in yet when the next one is wanted is never seen.
  const WAIT = 220
  const LEAVING = 250
  interface One { id: number; text: string; born: number; leaving: boolean; /** what a leaving name had; it keeps its size */ room?: Room }
  // svelte-ignore state_referenced_locally
  let names: One[] = $state.raw([{ id: 0, text, born: performance.now(), leaving: false }])
  // svelte-ignore state_referenced_locally
  let had = room
  $effect.pre(() => {
    const [next, its] = [text, room]
    untrack(() => {
      const before = had
      had = its
      const last = names.at(-1)!
      if (last.text === next) return
      const now = performance.now()
      const id = last.id + 1
      names = [...names.filter((n) => n.leaving || now - n.born > WAIT).map((n) => ({ ...n, leaving: true, room: n.leaving ? n.room : before })), { id, text: next, born: now, leaving: false }]
      setTimeout(() => (names = names.filter((n) => !n.leaving || n.id >= id)), LEAVING)
    })
  })
</script>

<svelte:window onresize={() => (height = innerHeight)} />

<h2 bind:clientWidth={width} aria-label={text}>
  {#each names.map((n) => ({ ...n, ...fit(n.text, n.leaving ? n.room! : room) })) as n (n.id)}
    <span class={['name', n.leaving && 'leaving']} aria-hidden="true" style:font-size="{n.size}px" style:--wait="{WAIT}ms" style:--leaving="{LEAVING - 20}ms">
      {#each n.lines as line, k (k)}
        <span class="edge"><span style:--k={k}>{line}</span></span>
      {/each}
    </span>
  {/each}
</h2>

<style>
  h2 { display: grid; margin: 0; font: 800 1em / 0.84 'Sofia Sans Extra Condensed', sans-serif; letter-spacing: -0.008em; white-space: nowrap; }
  .name { grid-area: 1 / 1; align-self: end; display: flex; flex-direction: column; } /* a column, because margins of blocks would merge */
  .edge { display: block; overflow: clip; padding: 0.12em 0.05em 0.1em 0; margin-block: -0.11em; }
  .edge > span { display: block; transition: translate 0.62s cubic-bezier(0.3, 0.05, 0.1, 1) calc(var(--wait) + var(--k) * 70ms); }
  @starting-style { .edge > span { translate: 0 112%; } }
  .leaving .edge > span { translate: 0 -112%; transition: translate var(--leaving) cubic-bezier(0.5, 0, 0.9, 0.6); }
</style>
