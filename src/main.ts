import './styles/game-fonts.css';
import { createApp } from 'vue';
import App from './App.vue';
import { loadPublishedContent, readLocale, term } from '@district17/survival-engine/startup';
import { gameApi } from './game/api';

document.title = term('game.title', readLocale(window));

void loadPublishedContent(async () => (await gameApi.get('content', {timeout: 1800})).data)
  .finally(() => createApp(App).mount('#app'));
