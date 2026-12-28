// SPDX-License-Identifier: MIT
import '@voidable/ui';
import { createApp } from 'vue';
import App from './App.vue';

window.mountView = (view) => void createApp(App, { view }).mount('#app');
