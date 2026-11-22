<script setup lang="ts">
import { extraLanguages, startupMessage, term } from '@district17/survival-engine/startup';

const props = defineProps<{ locale: string; sound: boolean }>();
const emit = defineEmits<{
  start: [];
  'update:locale': [locale: string];
  'update:sound': [enabled: boolean];
}>();
const t = (id: Parameters<typeof startupMessage>[1]) => startupMessage(props.locale, id);
const changeLanguage = (event: Event) => emit('update:locale', (event.currentTarget as HTMLSelectElement).value);
</script>

<template>
  <main class="first-play" aria-labelledby="first-play-title" @keydown.stop @keyup.stop>
    <div class="first-play-art" aria-hidden="true">
      <div class="first-play-city"></div>
      <div class="first-play-mist"></div>
      <div class="first-play-rain"></div>
    </div>
    <section class="first-play-menu">
      <h1 id="first-play-title">{{ term('place.gaoyuanStation', locale) }}</h1>
      <button id="first-play-start" class="first-play-start" type="button" @click="emit('start')">
        {{ t('ui.startup.startGame') }}
        <span aria-hidden="true">→</span>
      </button>
      <div class="first-play-option">
        <label for="first-play-language">{{ t('ui.language.label') }}</label>
        <select id="first-play-language" :value="locale" @change="changeLanguage">
          <option value="zh-Hans" lang="zh-Hans">{{ t('ui.language.zhHans') }}</option>
          <option value="en" lang="en">{{ t('ui.language.en') }}</option>
          <option v-for="[code, name] in extraLanguages" :key="code" :value="code" :lang="code">{{ name }}</option>
        </select>
      </div>
      <div class="first-play-option">
        <span id="first-play-audio-label">{{ t('ui.startup.audio') }}</span>
        <button id="first-play-audio" class="first-play-audio" type="button" role="switch"
          aria-labelledby="first-play-audio-label" :aria-checked="sound" @click="emit('update:sound', !sound)">
          <span class="first-play-track" aria-hidden="true"></span>
          {{ t(sound ? 'ui.startup.audioOn' : 'ui.startup.audioOff') }}
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.first-play {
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
.first-play-art,
.first-play-art > div,
.first-play-art::after {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.first-play-art {
  z-index: -1;
  overflow: hidden;
}
.first-play-city {
  background: url('/survival/assets/backgrounds-v1/city-locked-core.jpg') 66% center / cover no-repeat;
  animation: first-play-drift 32s ease-in-out infinite alternate;
}
.first-play-mist {
  background: radial-gradient(ellipse at 76% 64%, #c8d6d04a 0%, transparent 52%);
  animation: first-play-mist 13s ease-in-out infinite alternate;
}
.first-play-rain {
  background:
    repeating-linear-gradient(103deg, transparent 0 41px, #c6ded41c 42px, transparent 43px 113px),
    repeating-linear-gradient(101deg, transparent 0 87px, #e0ecdf24 89px, transparent 90px 157px);
  mask-image: linear-gradient(180deg, #000b, transparent 91%);
  animation: first-play-rain 1.8s linear infinite;
}
.first-play-art::after {
  content: '';
  background:
    linear-gradient(90deg, #10191af5 0%, #10191ae8 20%, #10191aab 40%, transparent 75%),
    linear-gradient(0deg, #10191ac9, transparent 39%, #10191a40);
}
.first-play-menu {
  width: min(100%, 28rem);
}
.first-play-menu h1 {
  margin: 0 0 clamp(1.35rem, 4vw, 2.5rem);
  font: 750 clamp(2.5rem, 5.1vw, 5rem)/1.12 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif;
  letter-spacing: -.04em;
  text-wrap: balance;
  text-shadow: 0 2px 24px #080e0dcc;
}
.first-play button,
.first-play select {
  min-height: 2.75rem;
  box-sizing: border-box;
  border-radius: .25rem;
  font: inherit;
}
.first-play button { cursor: pointer; }
.first-play :is(button, select):focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 3px;
}
.first-play .first-play-start {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  width: 100%;
  min-height: 3.75rem;
  margin-bottom: .8rem;
  padding: .75rem 1rem;
  border: 1px solid #f1cda1;
  background: var(--accent);
  color: #21180f;
  font-weight: 750;
  text-align: start;
}
.first-play-start:hover { background: #f0cda0; }
.first-play-start span { font-size: 1.4rem; }
.first-play-option {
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
.first-play select,
.first-play-audio {
  padding: .45rem .65rem;
  border: 1px solid var(--outline);
  background: #1d2929;
  color: var(--ink);
  color-scheme: dark;
}
.first-play select { max-width: 100%; }
.first-play-audio {
  display: inline-flex;
  align-items: center;
  gap: .6rem;
}
.first-play-track {
  width: 1.9rem;
  padding: .15rem;
  border: 1px solid #88948f;
  border-radius: 1rem;
  box-sizing: border-box;
}
.first-play-track::before {
  content: '';
  display: block;
  width: .55rem;
  aspect-ratio: 1;
  border-radius: 50%;
  background: #a7b1ad;
}
.first-play-audio[aria-checked='true'] .first-play-track {
  border-color: var(--accent);
}
.first-play-audio[aria-checked='true'] .first-play-track::before {
  margin-inline-start: auto;
  background: var(--accent);
}

@keyframes first-play-drift {
  from { transform: scale(1.025); }
  to { transform: scale(1.08) translate(-.75%, .5%); }
}
@keyframes first-play-mist {
  from { transform: translateX(4%) scale(1.05); opacity: .2; }
  to { transform: translateX(-5%) scale(1.15); opacity: .75; }
}
@keyframes first-play-rain {
  from { background-position: 0 0, 0 0; }
  to { background-position: 0 502px, 0 823px; }
}
@media (max-width: 640px) {
  .first-play {
    align-items: safe end;
    padding: 1.25rem 1.25rem max(1.75rem, env(safe-area-inset-bottom));
  }
  .first-play-city { background-position: 60% center; }
  .first-play-art::after {
    background: linear-gradient(0deg, #10191a 0%, #10191ae8 30%, #10191a1a 77%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .first-play-art > div { animation: none; }
}
</style>
