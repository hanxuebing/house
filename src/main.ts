import { createApp } from 'vue';
import App from './App.vue';
import { startAssetCache } from './game/asset-cache';

createApp(App, { assetCacheReady: import.meta.env.PROD ? startAssetCache() : undefined }).mount('#app');
