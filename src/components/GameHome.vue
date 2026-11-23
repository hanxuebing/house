<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { extraLanguages, startupMessage, term } from '@district17/survival-engine/startup';

const props = defineProps<{ locale: string; sound: boolean; hasSave: boolean; confirming: boolean }>();
const emit = defineEmits<{
  continueGame: [];
  newGame: [];
  confirmNewGame: [];
  cancelNewGame: [];
  'update:locale': [locale: string];
  'update:sound': [enabled: boolean];
}>();
const t = (id: Parameters<typeof startupMessage>[1]) => startupMessage(props.locale, id);
const changeLanguage = (event: Event) => emit('update:locale', (event.currentTarget as HTMLSelectElement).value);
const continueButton = ref<HTMLButtonElement>();
const newGameButton = ref<HTMLButtonElement>();
const confirmButton = ref<HTMLButtonElement>();
const cancelButton = ref<HTMLButtonElement>();

onMounted(() => (props.hasSave ? continueButton : newGameButton).value?.focus());
watch(() => props.confirming, confirming => {
  (confirming ? cancelButton : newGameButton).value?.focus();
}, { flush: 'post' });
const confirmKeys = (event: KeyboardEvent) => {
  if (!props.confirming) return;
  if (event.key === 'Escape') emit('cancelNewGame');
  if (event.key === 'Tab') {
    event.preventDefault();
    (event.target === confirmButton.value ? cancelButton : confirmButton).value?.focus();
  }
};
</script>

<template>
  <main class="game-home" aria-labelledby="game-home-title" @keydown.stop="confirmKeys" @keyup.stop>
    <div class="game-home-art" aria-hidden="true">
      <div class="game-home-city"></div>
      <div class="game-home-mist"></div>
      <div class="game-home-rain"></div>
    </div>
    <section class="game-home-menu">
      <h1 id="game-home-title">{{ term('place.gaoyuanStation', locale) }}</h1>
      <div v-if="confirming" class="game-home-confirm" role="alertdialog" aria-modal="true"
        aria-labelledby="startup-confirm-title" aria-describedby="startup-confirm-warning">
        <h2 id="startup-confirm-title">{{ t('ui.startup.confirmNewGame') }}</h2>
        <p id="startup-confirm-warning">{{ t('ui.startup.abandonProgress') }}</p>
        <div class="game-home-actions">
          <button id="startup-confirm-new-game" ref="confirmButton" class="game-home-start" type="button"
            @click="emit('confirmNewGame')">{{ t('ui.startup.confirm') }}</button>
          <button id="startup-cancel-new-game" ref="cancelButton" class="game-home-start" type="button"
            @click="emit('cancelNewGame')">{{ t('ui.startup.cancel') }}</button>
        </div>
      </div>
      <template v-else>
        <div class="game-home-actions">
          <button id="startup-continue" ref="continueButton" class="game-home-start"
            :class="{ 'game-home-primary': hasSave }" type="button" :disabled="!hasSave" @click="emit('continueGame')">
            {{ t('ui.startup.continueGame') }}
            <span v-if="hasSave" aria-hidden="true">→</span>
          </button>
          <button id="startup-new-game" ref="newGameButton" class="game-home-start"
            :class="{ 'game-home-primary': !hasSave }" type="button" @click="emit('newGame')">
            {{ t('ui.startup.newGame') }}
            <span v-if="!hasSave" aria-hidden="true">→</span>
          </button>
        </div>
        <div class="game-home-option">
          <label for="game-home-language">{{ t('ui.language.label') }}</label>
          <select id="game-home-language" :value="locale" @change="changeLanguage">
            <option value="zh-Hans" lang="zh-Hans">{{ t('ui.language.zhHans') }}</option>
            <option value="en" lang="en">{{ t('ui.language.en') }}</option>
            <option v-for="[code, name] in extraLanguages" :key="code" :value="code" :lang="code">{{ name }}</option>
          </select>
        </div>
        <div class="game-home-option">
          <span id="game-home-audio-label">{{ t('ui.startup.audio') }}</span>
          <button id="game-home-audio" class="game-home-audio" type="button" role="switch"
            aria-labelledby="game-home-audio-label" :aria-checked="sound" @click="emit('update:sound', !sound)">
            <span class="game-home-track" aria-hidden="true"></span>
            {{ t(sound ? 'ui.startup.audioOn' : 'ui.startup.audioOff') }}
          </button>
        </div>
      </template>
    </section>
  </main>
</template>

<style scoped>
.game-home {
  --ink: #f1efe4;
  --muted: #c1c9c4;
  --accent: #dfb680;
  --outline: #879b9160;
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  align-items: safe center;
  overflow: auto;
  isolation: isolate;
  box-sizing: border-box;
  padding: clamp(1.25rem, 8vw, 8rem);
  background: #111c1e;
  color: var(--ink);
  font: 15px/1.5 'IBM Plex Mono', Consolas, 'Microsoft YaHei', monospace;
}
.game-home-art,
.game-home-art > div,
.game-home-art::after {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.game-home-art {
  z-index: -1;
  overflow: hidden;
}
.game-home-city {
  background: url('/survival/assets/backgrounds-v1/city-locked-core.jpg') 66% center / cover no-repeat;
  animation: game-home-drift 32s ease-in-out infinite alternate;
}
.game-home-mist {
  background: radial-gradient(ellipse at 76% 64%, #c8d6d04a 0%, transparent 52%);
  animation: game-home-mist 13s ease-in-out infinite alternate;
}
.game-home-rain {
  background:
    repeating-linear-gradient(103deg, transparent 0 41px, #c6ded41c 42px, transparent 43px 113px),
    repeating-linear-gradient(101deg, transparent 0 87px, #e0ecdf24 89px, transparent 90px 157px);
  mask-image: linear-gradient(180deg, #000b, transparent 91%);
  animation: game-home-rain 1.8s linear infinite;
}
.game-home-art::after {
  content: '';
  background:
    linear-gradient(90deg, #10191af5 0%, #10191ae8 20%, #10191aab 40%, transparent 75%),
    linear-gradient(0deg, #10191ac9, transparent 39%, #10191a40);
}
.game-home-menu {
  width: min(100%, 28rem);
}
.game-home-menu h1 {
  margin: 0 0 clamp(1.35rem, 4vw, 2.5rem);
  font: 750 clamp(2.5rem, 5.1vw, 5rem)/1.12 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif;
  letter-spacing: -.04em;
  text-wrap: balance;
  text-shadow: 0 2px 24px #080e0dcc;
}
.game-home button,
.game-home select {
  min-height: 2.75rem;
  box-sizing: border-box;
  border-radius: .25rem;
  font: inherit;
}
.game-home button { cursor: pointer; }
.game-home :is(button, select):focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 3px;
}
.game-home .game-home-start {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  width: 100%;
  min-height: 3.75rem;
  margin-bottom: .8rem;
  padding: .75rem 1rem;
  border: 1px solid var(--outline);
  background: #10191ae8;
  color: var(--ink);
  font-weight: 750;
  text-align: start;
}
.game-home-start:hover:not(:disabled) { background: #273435; }
.game-home-start:disabled { color: var(--muted); opacity: .65; cursor: default; }
.game-home .game-home-primary {
  border-color: #f1cda1;
  background: var(--accent);
  color: #21180f;
}
.game-home .game-home-primary:hover { background: #f0cda0; }
.game-home-confirm {
  padding: 1rem;
  border: 1px solid var(--outline);
  background: #10191ae8;
}
.game-home-confirm h2 { margin: 0; font-size: 1.15rem; }
.game-home-confirm p { margin: .5rem 0 1rem; color: var(--muted); }
.game-home-confirm .game-home-actions { display: flex; gap: .8rem; }
.game-home-confirm .game-home-start { margin-bottom: 0; }
.game-home-confirm #startup-confirm-new-game { border-color: #826c48; color: var(--accent); }
.game-home-start span { font-size: 1.4rem; }
.game-home-option {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: .4rem 1rem;
  min-height: 3.6rem;
  padding: .4rem .75rem;
  border-bottom: 1px solid var(--outline);
  background: #10191ae8;
  color: var(--muted);
}
.game-home select,
.game-home-audio {
  padding: .45rem .65rem;
  border: 1px solid var(--outline);
  background: #1d2929;
  color: var(--ink);
  color-scheme: dark;
}
.game-home select { max-width: 100%; }
.game-home-audio {
  display: inline-flex;
  align-items: center;
  gap: .6rem;
}
.game-home-track {
  width: 1.9rem;
  padding: .15rem;
  border: 1px solid #88948f;
  border-radius: 1rem;
  box-sizing: border-box;
}
.game-home-track::before {
  content: '';
  display: block;
  width: .55rem;
  aspect-ratio: 1;
  border-radius: 50%;
  background: #a7b1ad;
}
.game-home-audio[aria-checked='true'] .game-home-track {
  border-color: var(--accent);
}
.game-home-audio[aria-checked='true'] .game-home-track::before {
  margin-inline-start: auto;
  background: var(--accent);
}

@keyframes game-home-drift {
  from { transform: scale(1.025); }
  to { transform: scale(1.08) translate(-.75%, .5%); }
}
@keyframes game-home-mist {
  from { transform: translateX(4%) scale(1.05); opacity: .2; }
  to { transform: translateX(-5%) scale(1.15); opacity: .75; }
}
@keyframes game-home-rain {
  from { background-position: 0 0, 0 0; }
  to { background-position: 0 502px, 0 823px; }
}
@media (max-width: 640px) {
  .game-home {
    align-items: safe end;
    padding: 1.25rem 1.25rem max(1.75rem, env(safe-area-inset-bottom));
  }
  .game-home-city { background-position: 60% center; }
  .game-home-art::after {
    background: linear-gradient(0deg, #10191a 0%, #10191ae8 30%, #10191a1a 77%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .game-home-art > div { animation: none; }
}
</style>
