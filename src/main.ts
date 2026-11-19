import { createApp } from 'vue';
import App from './App.vue';
import { loadPublishedContent } from '@district17/survival-engine/startup';
import { gameApi } from './game/api';

void loadPublishedContent(async () => (await gameApi.get('content', {timeout: 1800})).data)
  .finally(() => createApp(App).mount('#app'));
