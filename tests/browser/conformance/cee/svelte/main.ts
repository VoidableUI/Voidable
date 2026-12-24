// SPDX-License-Identifier: MIT
import '@voidable/ui';
import { mount } from 'svelte';
import App from './App.svelte';

window.mountView = (view) => void mount(App, { target: document.getElementById('app')!, props: { view } });
