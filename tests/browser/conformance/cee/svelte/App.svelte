<!-- SPDX-License-Identifier: MIT. The Custom Elements Everywhere components on void-* tags, in Svelte 5. -->
<script lang="ts">
  import { arr, bool, camel, num, obj, str, type View } from '../data';

  let { view }: { view: View } = $props();
  let count = $state(1);
  let show = $state(true);
  let handled = $state(false);
  const seen = $state({ lowercase: false, kebab: false, camel: false, caps: false, pascal: false });
  // Names no void-* element dispatches, so the typings do not list them.
  const others = {
    onlowercaseevent: () => (seen.lowercase = true),
    oncamelEvent: () => (seen.camel = true),
    onCAPSevent: () => (seen.caps = true),
    onPascalEvent: () => (seen.pascal = true),
  };
  const listen = (el: HTMLElement) => el.addEventListener('void-click', () => (handled = true));
</script>

{#snippet children()}
  <void-dialog id="wc"><void-dialog-title>Title</void-dialog-title></void-dialog>
  <void-switch id="light">Label</void-switch>
{/snippet}

{#if view === 'no-children'}
  <void-divider id="wc"></void-divider>
{:else if view === 'children'}
  {@render children()}
{:else if view === 'rerender'}
  <button id="bump" onclick={() => count++}>bump</button>
  <void-dialog id="wc"><void-dialog-title>{count}</void-dialog-title></void-dialog>
  <void-switch id="light">{count}</void-switch>
{:else if view === 'views'}
  <button id="toggle" onclick={() => (show = !show)}>toggle</button>
  {#if show}
    {@render children()}
  {:else}
    <div id="dummy">Dummy view</div>
  {/if}
{:else if view === 'properties'}
  <void-switch id="bool" checked={bool}>Switch</void-switch>
  <void-progress id="num" aria-label="Progress" value={num}></void-progress>
  <void-input id="str" aria-label="Input" value={str}></void-input>
  <void-tags-input id="arr" aria-label="Tags" value={arr}></void-tags-input>
  <void-bar-chart id="obj" aria-label="Chart" data={obj}></void-bar-chart>
  <void-textarea id="camel" aria-label="Text" maxRows={camel}></void-textarea>
{:else if view === 'imperative'}
  <div id="handled">{handled}</div>
  <void-button id="wc" use:listen>Go</void-button>
{:else}
  {#each Object.entries(seen) as [name, on] (name)}
    <div id={name}>{on}</div>
  {/each}
  <void-button id="wc" onvoid-click={() => (seen.kebab = true)} {...others}>Go</void-button>
{/if}
