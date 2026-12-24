<script lang="ts">
  import type { Library } from '../data/library'
  import type { Direction, Meta } from '../data/load'

  let { meta, library, year, direction, choose }: { meta: Meta; library: Library; year: number; direction: Direction; choose: (y: number) => void } = $props()

  /** Seconds a year is shown while the years play. */
  const PACE = 0.5
  const [first, last] = $derived([meta.years[0]!, meta.years.at(-1)!])
  const at = $derived((year - first) / (last - first))
  let playing = $state(false)

  // The files of the other years arrive while the reader looks at the map, a few at a time.
  $effect(() => {
    const d = direction
    let wanted = true
    const wait = setTimeout(async () => {
      const queue = [...meta.years].reverse()
      const worker = async () => {
        for (let y; wanted && (y = queue.shift()); ) await library.comp(d, y).catch(() => {})
      }
      await Promise.all([worker(), worker(), worker()])
    }, 2500)
    return () => {
      wanted = false
      clearTimeout(wait)
    }
  })

  $effect(() => {
    if (!playing) return
    const now = year
    if (now >= last) {
      playing = false
      return
    }
    let current = true
    const pause = new Promise((r) => setTimeout(r, PACE * 1000))
    // A year that has not arrived yet is waited for, not shown empty.
    Promise.all([library.comp(direction, now + 1), pause]).then(() => current && choose(now + 1), () => current && (playing = false))
    return () => (current = false)
  })

  function play() {
    if (!playing && year >= last) choose(first)
    playing = !playing
  }
</script>

<div class="years" style:--at={at}>
  <button onclick={play} aria-label={playing ? 'Остановить' : 'Показать все годы подряд'}>
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d={playing ? 'M4 2h4v16H4zM12 2h4v16h-4z' : 'M4 1.5 18 10 4 18.5z'} fill="currentColor" /></svg>
  </button>
  <div class="track">
    <span class="line"></span>
    {#each meta.years as y (y)}
      <span class={['tick', y % 5 === 0 && 'five']} style:--k={(y - first) / (last - first)}></span>
    {/each}
    <span class="end" hidden={year === first}>{first}</span>
    <span class="end right" hidden={year === last}>{last}</span>
    <span class="dot"></span>
    <output class="now">{year}</output>
    <input
      type="range" min={first} max={last} step="1" value={year} aria-label="Год"
      onpointerdown={() => (playing = false)} onkeydown={() => (playing = false)}
      oninput={(e) => choose(Number(e.currentTarget.value))}
    />
  </div>
</div>

<style>
  .years { flex: 1; display: flex; gap: 1.6em; align-items: center; --thumb: 22px; }
  button { flex: none; width: 2.4em; height: 2.4em; display: grid; place-content: center; }
  svg { width: 1.25em; height: 1.25em; display: block; }
  .track { position: relative; flex: 1; height: 3.9em; --x: calc(var(--thumb) / 2 + (100% - var(--thumb)) * var(--at)); }
  .line { position: absolute; inset: auto calc(var(--thumb) / 2) 1.15em; height: 2px; background: rgb(255 255 255 / 0.6); }
  .tick { position: absolute; bottom: 1.15em; left: calc(var(--thumb) / 2 + (100% - var(--thumb)) * var(--k)); width: 1px; height: 0.4em; background: rgb(255 255 255 / 0.6); }
  .tick.five { height: 0.75em; }
  .now {
    position: absolute; left: var(--x); bottom: 0.85em; translate: calc(var(--at) * -100%) 0; pointer-events: none;
    font: 800 2.2em / 0.8 'Sofia Sans Extra Condensed', sans-serif; font-variant-numeric: tabular-nums; transition: left 0.18s ease-out, translate 0.18s ease-out;
  }
  .dot { position: absolute; left: var(--x); bottom: calc(1.15em + 1px); width: 12px; height: 12px; border-radius: 50%; background: #fff; translate: -50% 50%; transition: left 0.18s ease-out; }
  .end { position: absolute; left: 0; bottom: -0.35em; font-size: 0.85em; font-variant-numeric: tabular-nums; }
  .end.right { left: auto; right: 0; }
  input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; touch-action: none; }
  input::-webkit-slider-thumb { width: 22px; }
  .track:has(input:focus-visible) .dot { outline: 2px solid #fff; outline-offset: 4px; }
</style>
