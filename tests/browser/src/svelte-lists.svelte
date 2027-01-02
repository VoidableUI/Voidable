<!-- SPDX-License-Identifier: MIT -->
<!-- Svelte 5 keyed each blocks. specs/framework-lists.spec.ts, mounted by scripts/build.mjs. -->
<script>
  let { view, initial } = $props();
  // svelte-ignore state_referenced_locally
  let items = $state.raw(initial);
  export const set = (next) => { items = next; };
</script>

{#snippet radios()}{#each items as t (t.id)}<void-radio value={t.id}>{t.id}</void-radio>{/each}{/snippet}
{#snippet rows()}{#each items as t (t.id)}<p data-id={t.id}>{t.id}</p>{/each}{/snippet}

{#if view === 'radio-group'}
  <void-radio-group id="host" name="pick" value="b" required>{#each items as t (t.id)}<void-radio value={t.id}>{t.id}</void-radio>{/each}</void-radio-group>
{:else if view === 'checkbox-group'}
  <void-checkbox-group id="host" name="pick">{#each items as t (t.id)}<void-checkbox value={t.id}>{t.id}</void-checkbox>{/each}</void-checkbox-group>
{:else if view === 'field'}
  <void-field id="host" label="Field">{@render rows()}</void-field>
{:else if view === 'scroll-area'}
  <void-scroll-area id="host">{@render rows()}</void-scroll-area>
{:else if view === 'radio-group-between'}
  <void-radio-group id="host" name="pick"><void-radio value="first">first</void-radio>{@render radios()}<void-radio value="last">last</void-radio></void-radio-group>
{:else if view === 'scroll-area-between'}
  <void-scroll-area id="host"><p data-id="first">first</p>{@render rows()}<p data-id="last">last</p></void-scroll-area>
{:else if view === 'field-show'}
  <void-field id="host" label="Field">{#if items.length}<p data-id="some">some</p>{:else}<p data-id="none">none</p>{/if}</void-field>
{:else if view === 'toasts'}
  <!-- Toasts, with siblings around their container; the one item 'z' takes the container away. specs/toast-modal.spec.ts. -->
  <div id="host"><void-dialog id="d"><void-dialog-title>Title</void-dialog-title></void-dialog><p>first</p>{#if items[0]?.id !== 'z'}<void-toast-container placement="top-left">{#each items as t (t.id)}<void-toast data-id={t.id} duration="0"><button type="button" onclick={() => document.dispatchEvent(new CustomEvent('pressed', { detail: t.id }))}>{t.id}</button></void-toast>{/each}</void-toast-container>{/if}<p>last</p></div>
{/if}
