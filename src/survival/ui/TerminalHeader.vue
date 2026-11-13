<script setup lang="ts">
import { computed } from 'vue';
import { message, term } from '@district17/survival-engine';
import type { SurvivalUiController } from './types';
import StoryContext from './StoryContext.vue';
import SystemMenu from './SystemMenu.vue';
import EmergencyBroadcast from './EmergencyBroadcast.vue';
import LaunchTitleEffect from './LaunchTitleEffect.vue';
const props = defineProps<{ bridge: SurvivalUiController }>();
// The location plate retains its Chinese identity while archive and broadcast copy follow the UI locale.
const heading = computed(() => {
  if (props.bridge.state.workspaceModule === 'world') return {
    scene: 'city', title: message('zh-Hans', 'ui.workspace.title.world'), section: 'CITY / RECON', registration: 'FIELD—MAP', roman: 'CITY EXPLORATION',
  };
  if (props.bridge.state.workspaceModule === 'space') return {
    scene: 'space', title: message('zh-Hans', 'story.heading.flight'), section: message('en', 'story.heading.flight.section'),
    registration: 'FLIGHT—SYS', roman: message('en', 'story.heading.flight.roman'),
  };
  return {
    scene: 'camp', title: term('place.gaoyuanStation', 'zh-Hans'), section: 'METRO / LINE 12', registration: 'CN—012', roman: 'GAO+YUAN STATION',
  };
});
</script>

<template>
  <header class="port-top field-header min-w-0">
    <div class="terminal-heading" :data-scene="heading.scene" :data-motion="bridge.state.display.motion && !bridge.state.display.reduced">
      <svg v-if="heading.scene === 'camp'" class="station-circuit" viewBox="0 0 280 67" fill="none" stroke-width=".7" aria-hidden="true">
        <g class="circuit-traces">
          <path d="M0 17h6l8-8h43l6-6h46M0 21h9l8-8h34M0 46h8l9 9h38l8 8h48M0 50h5l9 9h32M280 13h-14l-12 12h-20M280 17h-11l-12 12h-9M280 42h-12l-10 10h-31l-8 8h-33M280 46h-8l-10 10h-27M134 0h19l6 6h40l6-6h31M144 67h23l6-6h12M72 18v27m4-21v15" />
          <path d="M91 24h9m-13 5h8m100 10h15l5-5h11M93 49h12m8 0h5m9 0h4m10 0h7m9 0h5" />
        </g>
        <g class="circuit-pads">
          <circle cx="109" cy="3" r="1.6" /><circle cx="51" cy="13" r="1.5" />
          <circle cx="111" cy="63" r="1.6" /><circle cx="46" cy="59" r="1.5" />
          <circle cx="234" cy="25" r="1.6" /><circle cx="248" cy="29" r="1.5" />
          <circle cx="186" cy="60" r="1.6" /><circle cx="235" cy="56" r="1.5" />
          <circle cx="226" cy="34" r="1.6" /><circle cx="185" cy="61" r="1.5" />
        </g>
        <path class="circuit-bus" d="M4 29h3m-3 4h3m-3 4h3m-3 4h3m269-7h-3m3 4h-3m3 4h-3" />
      </svg>
      <LaunchTitleEffect v-if="heading.scene === 'space'" :motion="bridge.state.display.motion && !bridge.state.display.reduced" />
      <div class="station-overline" aria-hidden="true">
        <span>{{ heading.section }}</span>
        <span class="station-registration">{{ heading.registration }} <i /></span>
      </div>
      <h1 class="port-title" lang="zh-Hans" :title="heading.title" :aria-label="heading.title">
        <span class="station-route" aria-hidden="true">
          <template v-if="heading.scene === 'camp'"><span class="station-number">12</span><span class="station-line">号线</span></template>
          <svg v-else-if="heading.scene === 'city'" class="station-emblem station-compass" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1">
            <path class="emblem-grid" d="M8 0v48M24 0v48M40 0v48M0 8h48M0 24h48M0 40h48" />
            <circle cx="24" cy="24" r="15" /><circle class="emblem-dim" cx="24" cy="24" r="10" />
            <path d="M24 4v8M24 36v8M4 24h8M36 24h8M15 33l6-12 12-6-6 12Z" />
            <path class="emblem-solid" d="m21 21 12-6-6 12Z" />
            <path d="M1 10V1h9M38 47h9v-9" />
          </svg>
          <svg v-else class="station-emblem station-orbit" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1">
            <circle cx="23" cy="27" r="13" />
            <ellipse class="emblem-dim" cx="23" cy="27" rx="6" ry="13" />
            <path class="emblem-dim" d="M10 27h26M12 20h22M12 34h22" />
            <ellipse cx="23" cy="27" rx="23" ry="7" transform="rotate(-32 23 27)" />
            <path d="m27 15 9-10m-7 1 7-1-1 7M41 2v6m-3-3h6" />
            <circle class="emblem-solid" cx="6" cy="37" r="2" />
          </svg>
        </span>
        <span class="station-destination">
          <span class="station-name"><template v-if="heading.scene === 'camp'"><span class="station-wordmark" data-text="高+园" aria-hidden="true">高<span class="station-plus">+</span>园</span>站</template><span v-else-if="heading.scene === 'city'" class="station-city-wordmark">{{ heading.title }}<svg class="station-claw-marks" viewBox="0 0 136 34" fill="none" aria-hidden="true"><g class="claw-cuts"><path d="m49 0-7 10-3 8-11 15 5-15 3-8Z" /><path d="m85 0-8 11-4 8-16 15 7-16 4-8Z" /><path d="m119 1-8 10-5 10-15 12 6-14 4-9Z" /></g><g class="claw-fractures"><path d="m39 18-5-2-2-4m7 6 5 2M73 19l-5-1-4-5m9 6 4 3M106 21l-6 1-3 5m9-6 4 1" /></g><g class="claw-edges"><path d="m42 10-4 9-8 12M77 11l-5 10-12 11m51-21-6 12-11 8" /></g></svg></span><template v-else>{{ heading.title }}</template></span>
          <span class="station-roman" aria-hidden="true">{{ heading.roman }} <span>{{ heading.scene === 'space' ? '↑' : '↗' }}</span></span>
        </span>
      </h1>
      <div class="station-rule" aria-hidden="true"><span /><i /><i /><i /></div>
    </div>
    <StoryContext :chapter="bridge.state.story" :appendix="bridge.state.researchAppendix" :run="bridge.state.storyRun" :blocked="!!bridge.state.dialog || bridge.state.eventActive || (bridge.state.workspaceOpen && !['world', 'space'].includes(bridge.state.workspaceModule))" :motion="bridge.state.display.motion && !bridge.state.display.reduced" :locale="bridge.state.locale" />
    <EmergencyBroadcast :status="bridge.state.status" :attention="bridge.state.statusAttention" :motion="bridge.state.display.motion && !bridge.state.display.reduced" :locale="bridge.state.locale" />
    <SystemMenu :bridge="bridge" />
  </header>
</template>

<style scoped>
/* The station plate stays inside the existing 280 × 68 header slot. */
.game-stage .terminal-heading {
  --station-cyan: #8ce6dc;
  --station-blue: #4aa9c1;
  --station-muted: #719c92;
  --station-ink: #d3eee1;
  position: relative;
  display: grid;
  grid-template-rows: 10px 46px 3px;
  align-content: center;
  gap: 4px;
  height: 67px;
  padding-right: 14px;
  box-sizing: border-box;
}
.game-stage .terminal-heading[data-scene="camp"] {
  padding-left: 6px;
  background:
    radial-gradient(circle, #74c69318 .6px, transparent .9px) 2px 2px / 7px 7px,
    linear-gradient(110deg, #0b261a77, #02110b33 55%, #0b261a55);
  box-shadow: inset 0 1px #2b594044, inset 0 -1px #2b594044;
}
.station-circuit { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.circuit-traces { stroke: #437957; opacity: .7; }
.circuit-pads { stroke: #b0b173; fill: #06150d; opacity: .75; }
.circuit-bus { stroke: #9fc38b; stroke-width: 1.5; opacity: .65; }
.terminal-heading[data-scene="camp"] > :not(.station-circuit) { position: relative; }
.game-stage .terminal-heading[data-scene="city"] {
  --station-cyan: #efc183;
  --station-blue: #bb8e4e;
  --station-muted: #ab9876;
  --station-ink: #eee0bd;
}
.game-stage .terminal-heading[data-scene="space"] {
  --station-cyan: #a7d8ff;
  --station-blue: #7496d5;
  --station-muted: #849dbb;
  --station-ink: #e1edff;
}
.terminal-heading[data-scene="space"] > :not(.station-launch-effect) { position: relative; }
.station-overline {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  color: var(--station-muted);
  font: 8px/10px Consolas, 'Microsoft YaHei', monospace;
  letter-spacing: 1px;
  white-space: nowrap;
}
.station-registration { display: flex; align-items: center; gap: 7px; letter-spacing: .5px; }
.station-registration i {
  display: block;
  width: 5px;
  height: 5px;
  border: 1px solid var(--station-cyan);
  background: color-mix(in srgb, var(--station-cyan) 15%, transparent);
  box-shadow: 0 0 6px color-mix(in srgb, var(--station-cyan) 18%, transparent);
}
.game-stage .port-title {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  height: 46px;
  margin: 0;
  overflow: visible;
  color: var(--station-ink);
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0;
  text-shadow: none;
}
.station-route {
  position: relative;
  display: flex;
  flex: 0 0 65px;
  align-items: baseline;
  gap: 4px;
  padding: 0 10px 0 0;
  box-sizing: border-box;
  border-right: 1px solid color-mix(in srgb, var(--station-blue) 30%, transparent);
  color: var(--station-cyan);
}
.station-number {
  position: relative;
  font: 700 43px/.95 'Arial Narrow', 'Helvetica Neue', Arial, sans-serif;
  letter-spacing: -3px;
  text-shadow: 0 0 10px #65d5d52b, 1px 0 #4aa9c144;
}
.station-number::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: repeating-linear-gradient(0deg, #04110c55 0 1px, transparent 1px 3px);
}
.station-line { font-size: 8px; font-weight: 400; line-height: 1; writing-mode: vertical-rl; letter-spacing: 2px; }
.station-emblem { display: block; width: 46px; height: 44px; overflow: visible; filter: drop-shadow(0 0 3px color-mix(in srgb, var(--station-cyan) 16%, transparent)); }
.station-emblem .emblem-grid { opacity: .12; }
.station-emblem .emblem-dim { opacity: .45; }
.station-emblem .emblem-solid { fill: currentColor; }
.station-destination { display: grid; flex: 1; min-width: 0; gap: 5px; }
.station-name { display: block; font-size: 29px; line-height: 30px; font-weight: 600; letter-spacing: 3px; white-space: nowrap; }
.station-plus { display: inline-block; margin: 0 2px 0 -1px; color: var(--station-cyan); font: 400 25px/1 Consolas, monospace; vertical-align: 1px; }
.station-wordmark {
  position: relative;
  display: inline-block;
  color: transparent;
  background-image:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.82' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Cpath d='M0 0h48v48H0z' fill='white' filter='url(%23n)' opacity='.3'/%3E%3C/svg%3E"),
    repeating-linear-gradient(0deg, #02110dea 0 1px, transparent 1px 3px),
    linear-gradient(112deg, #ceff81 0%, #65ffd2 19%, #8baeff 35%, #e18dff 51%, #ffa3c4 66%, #76f5ec 84%, #deff9b 100%);
  background-size: 48px 48px, auto, auto;
  background-blend-mode: soft-light, normal, normal;
  -webkit-background-clip: text;
  background-clip: text;
  filter: drop-shadow(-1px 0 #65e5c66b) drop-shadow(1px 0 #ed77d159);
}
.station-wordmark .station-plus { color: inherit; }
.station-wordmark::before, .station-wordmark::after {
  content: attr(data-text);
  position: absolute;
  inset: 0;
  pointer-events: none;
  font: inherit;
  letter-spacing: inherit;
}
.station-wordmark::before {
  color: #75ffe1;
  opacity: .8;
  transform: translate(-2px, .5px) skewX(-5deg);
  clip-path: polygon(0 8%, 100% 8%, 100% 19%, 0 19%, 0 38%, 100% 38%, 100% 47%, 0 47%, 0 72%, 100% 72%, 100% 81%, 0 81%);
}
.station-wordmark::after {
  color: #ee83e7;
  opacity: .75;
  transform: translate(2px, -.5px) skewX(4deg);
  clip-path: polygon(0 22%, 100% 22%, 100% 31%, 0 31%, 0 54%, 100% 54%, 100% 63%, 0 63%, 0 87%, 100% 87%, 100% 95%, 0 95%);
}
.terminal-heading[data-scene="camp"][data-motion="true"] .station-wordmark { animation: station-noise-drift 1.2s steps(1, end) infinite; }
.terminal-heading[data-scene="camp"][data-motion="true"] .station-wordmark::after { animation: station-signal-tear 4.6s steps(1, end) infinite; }
@keyframes station-noise-drift {
  0%, 100% { background-position: 0 0, 0 0, 0 0; }
  25% { background-position: -11px 7px, 0 0, 0 0; }
  50% { background-position: 9px -13px, 0 0, 0 0; }
  75% { background-position: -7px -5px, 0 0, 0 0; }
}
@keyframes station-signal-tear {
  0%, 86%, 96%, 100% { transform: translate(2px, -.5px) skewX(4deg); opacity: .75; }
  88%, 92% { transform: translate(-1px, .5px) skewX(-3deg); opacity: .45; }
  90%, 94% { transform: translate(3px, -.5px) skewX(6deg); opacity: .8; }
}
.station-city-wordmark {
  position: relative;
  display: inline-block;
  color: #e0d3b7;
  text-shadow: 1px 0 #75443788, -1px 0 #39282088;
}
.station-city-wordmark::before {
  content: '';
  position: absolute;
  inset: -2px -4px;
  pointer-events: none;
  background: radial-gradient(ellipse at 62% 48%, #6a171825, transparent 72%);
}
.station-claw-marks {
  position: absolute;
  left: -4px;
  top: -2px;
  width: 136px;
  height: 34px;
  pointer-events: none;
  filter: drop-shadow(1px 0 1px #000b);
}
.claw-cuts { fill: #020503; stroke: #98483d; stroke-width: 1; stroke-linejoin: miter; paint-order: stroke fill; }
.claw-fractures { stroke: #160b08; stroke-width: .8; }
.claw-edges { stroke: #bf75606b; stroke-width: .45; }
.station-roman { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--station-muted); font: 8px/9px Consolas, monospace; letter-spacing: 1.4px; white-space: nowrap; }
.station-roman > span { color: var(--station-cyan); font-size: 11px; }
.station-rule { display: flex; align-items: stretch; gap: 3px; pointer-events: none; }
.station-rule > span { flex: 1; background: linear-gradient(90deg, var(--station-cyan) 0 26%, color-mix(in srgb, var(--station-blue) 24%, transparent) 26% 100%); }
.station-rule > i { width: 13px; background: repeating-linear-gradient(125deg, var(--station-blue) 0 2px, transparent 2px 5px); opacity: .75; }
.terminal-heading[data-scene="camp"] .station-rule > span { background: repeating-linear-gradient(90deg, #8bc5a0 0 8px, #386c4c 8px 10px, transparent 10px 13px); opacity: .7; }
.terminal-heading[data-scene="camp"] .station-rule > i { width: 8px; border: 1px solid #98b07888; background: #0a1f12; box-sizing: border-box; }
.terminal-heading[data-scene="city"] .station-rule > span { background: repeating-linear-gradient(90deg, var(--station-cyan) 0 14px, transparent 14px 17px); opacity: .65; }
.terminal-heading[data-scene="city"] .station-registration i { background: var(--station-cyan); transform: rotate(45deg); }
.terminal-heading[data-scene="space"] .station-rule > span { height: 1px; align-self: center; background: linear-gradient(90deg, transparent, var(--station-cyan) 35%, var(--station-blue) 75%, transparent); }
.terminal-heading[data-scene="space"] .station-rule > i { width: 3px; border-radius: 50%; background: var(--station-cyan); }
.terminal-heading[data-scene="space"] .station-registration i { border-radius: 50%; box-shadow: 0 0 7px var(--station-blue); }
@media (prefers-reduced-motion: reduce) {
  .terminal-heading[data-scene="camp"][data-motion="true"] .station-wordmark,
  .terminal-heading[data-scene="camp"][data-motion="true"] .station-wordmark::after { animation: none; }
}
@media (forced-colors: active) {
  .station-number::after { display: none; }
  .station-circuit, .station-wordmark::before, .station-wordmark::after { display: none; }
  .station-claw-marks, .station-city-wordmark::before { display: none; }
  .station-city-wordmark { color: CanvasText; text-shadow: none; }
  .station-wordmark { background: none; color: CanvasText; filter: none; animation: none !important; }
  .station-rule { border-bottom: 1px solid CanvasText; }
}
</style>
