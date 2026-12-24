<!-- SPDX-License-Identifier: MIT. The Custom Elements Everywhere components on void-* tags, in Vue 3. -->
<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { arr, bool, camel, num, obj, str, type View } from '../data';

const props = defineProps<{ view: View }>();
const count = ref(1);
const show = ref(true);
const handled = ref(false);
const seen = reactive({ lowercase: false, kebab: false, camel: false, caps: false, pascal: false });
const button = ref<HTMLElement | null>(null);
onMounted(() => {
  if (props.view === 'imperative') button.value!.addEventListener('void-click', () => (handled.value = true));
});
</script>

<template>
  <void-divider v-if="view === 'no-children'" id="wc" />
  <template v-else-if="view === 'children'">
    <void-dialog id="wc"><void-dialog-title>Title</void-dialog-title></void-dialog>
    <void-switch id="light">Label</void-switch>
  </template>
  <template v-else-if="view === 'rerender'">
    <button id="bump" @click="count++">bump</button>
    <void-dialog id="wc"><void-dialog-title>{{ count }}</void-dialog-title></void-dialog>
    <void-switch id="light">{{ count }}</void-switch>
  </template>
  <template v-else-if="view === 'views'">
    <button id="toggle" @click="show = !show">toggle</button>
    <template v-if="show">
      <void-dialog id="wc"><void-dialog-title>Title</void-dialog-title></void-dialog>
      <void-switch id="light">Label</void-switch>
    </template>
    <div v-else id="dummy">Dummy view</div>
  </template>
  <template v-else-if="view === 'properties'">
    <void-switch id="bool" :checked="bool">Switch</void-switch>
    <void-progress id="num" aria-label="Progress" :value="num" />
    <void-input id="str" aria-label="Input" :value="str" />
    <void-tags-input id="arr" aria-label="Tags" :value="arr" />
    <void-bar-chart id="obj" aria-label="Chart" :data="obj" />
    <void-textarea id="camel" aria-label="Text" :maxRows="camel" />
  </template>
  <template v-else-if="view === 'imperative'">
    <div id="handled">{{ handled }}</div>
    <void-button id="wc" ref="button">Go</void-button>
  </template>
  <template v-else>
    <div v-for="(on, name) in seen" :id="name" :key="name">{{ on }}</div>
    <void-button
      id="wc"
      @lowercaseevent="seen.lowercase = true"
      @void-click="seen.kebab = true"
      @camelEvent="seen.camel = true"
      @CAPSevent="seen.caps = true"
      @PascalEvent="seen.pascal = true"
    >Go</void-button>
  </template>
</template>
