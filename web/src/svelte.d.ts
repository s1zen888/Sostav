/** For plain tsc; the insides of these files are checked by svelte-check. */
declare module '*.svelte' {
  import type { Component } from 'svelte'
  const component: Component<Record<string, unknown>>
  export default component
}
