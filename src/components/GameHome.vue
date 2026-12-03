<script setup lang="ts">
import { computed, onMounted, ref, useId, watch } from 'vue';
import { extraLanguages, startupMessage, term } from '@district17/survival-engine/startup';
import HomeCrashOverlay from './HomeCrashOverlay.vue';

const props = defineProps<{ preparing: boolean; homeModel?: ArrayBuffer; locale: string; sound: boolean; hasSave: boolean; confirming: boolean }>();
const emit = defineEmits<{
  graphicsSettled: [];
  continueGame: [];
  newGame: [];
  confirmNewGame: [];
  cancelNewGame: [];
  'update:locale': [locale: string];
  'update:sound': [enabled: boolean];
}>();
const t = (id: Parameters<typeof startupMessage>[1]) => startupMessage(props.locale, id);
const title = computed(() => term('game.title', 'zh-Hans'));
const mark = `${useId()}-home-wordmark`;
// The vector artwork is hand-lettered for this exact inscription; other text stays live.
const showWordmark = computed(() => title.value === '千钧一发');
const changeLanguage = (event: Event) => emit('update:locale', (event.currentTarget as HTMLSelectElement).value);
const continueButton = ref<HTMLButtonElement>();
const newGameButton = ref<HTMLButtonElement>();
const confirmButton = ref<HTMLButtonElement>();
const cancelButton = ref<HTMLButtonElement>();

const focusEntry = () => (props.hasSave ? continueButton : newGameButton).value?.focus();
onMounted(() => { if (!props.preparing) focusEntry(); });
watch(() => props.preparing, preparing => { if (!preparing) focusEntry(); }, { flush: 'post' });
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
  <main class="game-home" :class="{ 'game-home-preparing': preparing }" :inert="preparing" :aria-hidden="preparing || undefined" aria-labelledby="game-home-title" @keydown.stop="confirmKeys" @keyup.stop>
    <div class="game-home-art" aria-hidden="true">
      <div class="game-home-city"><HomeCrashOverlay :model-bytes="homeModel" :preparing="preparing" @settled="emit('graphicsSettled')" /></div>
      <div class="game-home-mist"></div>
      <div class="game-home-sky-light"></div>
      <div class="game-home-rain"></div>
    </div>
    <section v-if="!preparing" class="game-home-menu">
      <h1 id="game-home-title">
        <span :class="{ 'game-home-title-caption': showWordmark }">{{ title }}</span>
        <svg v-if="showWordmark" class="game-home-wordmark" viewBox="92 816 808 232" aria-hidden="true" focusable="false">
          <defs><path :id="mark" d="M173 876 331 825 340 843 275 862 282 870 264 900 336 901 320 921 254 920 215 989 173 1040 211 935 216 923 137 932 102 917 148 903 143 909 228 900 246 866 199 876 206 871Z
            M337 901 403 825 418 841 406 854 435 855 425 872 390 874 374 895 414 894 405 913 394 915 389 917 408 917 397 933 381 934 363 965 396 952 385 971 340 994 332 976 351 937 329 935 342 917 362 917 365 911 348 912 352 903Z
            M434 889 467 829 489 838 474 856 512 856 529 873 481 968Q474 986 462 989L420 991 413 969 446 970Q455 970 461 958L502 877 458 878 445 893Z
            M410 944 442 931 431 901Q445 890 457 899L466 911 462 919 450 923 465 922 455 939 404 959Z
            M526 907 538 904 700 900 667 921 531 930Z
            M711 888 747 845 769 846 748 873 763 873 794 833 820 837 795 873 880 873 868 890 783 892 771 903 837 903Q846 914 832 926L779 963 850 1000 893 1028 822 998 761 976 720 991 703 992 691 986 746 962 730 948 686 977 626 1002 682 958 734 911 750 892 712 893Z
            M751 920 744 929 763 946 802 920Z
            M827 849 846 839Q859 846 870 862L847 870Z" fill-rule="evenodd" /></defs>
          <use :href="`#${mark}`" />
          <use :href="`#${mark}`" class="game-home-signal game-home-signal-cyan" />
          <use :href="`#${mark}`" class="game-home-signal game-home-signal-red" />
        </svg>
        <span v-if="showWordmark" class="game-home-scan" aria-hidden="true"></span>
      </h1>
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
/* Keep a full-size GPU surface behind the loader without exposing the menu. */
.game-home-preparing { visibility: hidden; }
.game-home-preparing .game-home-art > div { animation-play-state: paused; }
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
  overscroll-behavior: none;
  touch-action: pan-x pan-y;
  isolation: isolate;
  box-sizing: border-box;
  padding: clamp(1.25rem, 8vw, 8rem);
  background: #111c1e;
  color: var(--ink);
  font: 15px/1.5 var(--game-ui-font);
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
.game-home-sky-light {
  background:
    radial-gradient(ellipse at 75% 17%, #84bde035, transparent 34%),
    radial-gradient(ellipse at 64% 86%, #c06c2530, transparent 32%);
  mix-blend-mode: screen;
  animation: game-home-sky-breathe 11s ease-in-out infinite alternate;
}
@keyframes game-home-sky-breathe {
  from { opacity: .35; }
  to { opacity: .72; }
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
  position: relative;
  color: #ffeb16;
  font: italic 900 clamp(2rem, 5.1vw, 4.5rem)/1.05 var(--game-ui-font);
  letter-spacing: -.04em;
  text-wrap: balance;
  text-shadow: .035em .04em #39d7e6, .06em .09em #102021, 0 4px 18px #080e0dcc;
}
.game-home-title-caption {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.game-home-wordmark {
  display: block;
  width: 100%;
  height: auto;
  fill: currentColor;
  filter: drop-shadow(1px 2px 0 #39d7e6) drop-shadow(2px 3px 0 #102021) drop-shadow(0 4px 7px #080e0dcc);
}
.game-home-signal { opacity: 0; }
.game-home-signal-cyan {
  fill: #5ce8f4;
  animation: game-home-signal 5.6s linear .48s 2;
}
.game-home-signal-red {
  fill: #fd5282;
  animation: game-home-signal 5.6s linear .53s 2 reverse;
}
@keyframes game-home-signal {
  0%, 14%, 23%, 100% { opacity: 0; }
  15%, 19% { opacity: .75; clip-path: inset(24% 0 63%); transform: translateX(1.8%); }
  17%, 21% { opacity: .66; clip-path: inset(59% 0 30%); transform: translateX(-2.2%); }
}
.game-home-scan {
  position: absolute;
  inset: 7% 0;
  pointer-events: none;
  background: repeating-linear-gradient(0deg, transparent 0 4px, #63d8e91a 5px, transparent 6px);
  mask-image: linear-gradient(90deg, transparent, black 21% 79%, transparent);
  animation: game-home-scan-pass 2.9s ease-out .60s 1 both;
}
@keyframes game-home-scan-pass {
  0%, 100% { opacity: 0; clip-path: inset(5% 0 89%); }
  8% { opacity: .84; }
  62% { opacity: .55; clip-path: inset(76% 0 10%); }
  77% { opacity: 0; clip-path: inset(95% 0 0); }
}
@media (forced-colors: active) {
  .game-home-menu h1 { color: CanvasText; text-shadow: none; }
  .game-home-wordmark { filter: none; }
  .game-home-signal, .game-home-scan { display: none; }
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
  .game-home-signal, .game-home-scan { display: none; }
}
</style>
