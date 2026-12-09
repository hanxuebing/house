<script setup lang="ts">
defineProps<{ motion: boolean }>();
</script>

<template>
  <span class="station-launch-effect" :data-motion="motion" aria-hidden="true">
    <svg viewBox="0 0 280 67" fill="none">
      <defs>
        <linearGradient id="title-launch-plume" x1="0" y1="0" x2="-74" y2="0" gradientUnits="userSpaceOnUse">
          <stop stop-color="#efffff" /><stop offset=".18" stop-color="#65f9ff" />
          <stop offset=".43" stop-color="#6384ff" /><stop offset=".67" stop-color="#d25cff" />
          <stop offset=".86" stop-color="#ff8c78" stop-opacity=".8" /><stop offset="1" stop-color="#ffb668" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="title-launch-core" x1="0" y1="0" x2="-60" y2="0" gradientUnits="userSpaceOnUse">
          <stop stop-color="#fffce7" /><stop offset=".22" stop-color="#d4ffff" />
          <stop offset=".52" stop-color="#8acaff" stop-opacity=".9" /><stop offset="1" stop-color="#f7a2ff" stop-opacity="0" />
        </linearGradient>
      </defs>
      <g transform="translate(239 31) rotate(-20)">
        <g class="launch-exhaust">
          <g class="launch-flame">
            <path class="launch-halo" d="M0-4C-14-13-36-10-74 0-40 11-14 14 0 4Z" />
            <path class="launch-plume" d="M0-3C-13-9-28-7-69 0-33 8-13 9 0 3Z" />
            <path class="launch-core" d="M0-1.7C-12-4-31-3-60 0-30 4-11 4 0 1.7Z" />
          </g>
          <g class="launch-mach-cell" style="--cell: 0"><path d="m-4 0-8-4.3L-20 0l8 4.3Z" /><ellipse cx="-12" rx="1.6" ry="4.3" /></g>
          <g class="launch-mach-cell" style="--cell: 1"><path d="m-20 0-7-3.7L-34 0l7 3.7Z" /><ellipse cx="-27" rx="1.4" ry="3.7" /></g>
          <g class="launch-mach-cell" style="--cell: 2"><path d="m-34 0-7-3L-48 0l7 3Z" /><ellipse cx="-41" rx="1.2" ry="3" /></g>
          <g class="launch-mach-cell" style="--cell: 3"><path d="m-48 0-6-2.1L-60 0l6 2.1Z" /><ellipse cx="-54" rx="1" ry="2.1" /></g>
          <g class="launch-sparks"><circle cx="-54" cy="-6" r=".6" /><circle cx="-62" cy="4" r=".5" /><circle cx="-68" cy="-2" r=".4" /></g>
        </g>
        <path class="launch-fins" d="m4-3-7-7 1 8m6 5-7 7 1-8" />
        <path class="launch-body" d="M0-3C10-6 19-4 27 0 19 4 10 6 0 3Z" />
        <path class="launch-nose" d="M18-3.4C21-2.7 24-1.4 27 0c-3 1.4-6 2.7-9 3.4Z" />
        <circle class="launch-window" cx="12" r="2.2" />
        <path class="launch-nozzle" d="M0-3.4h-3v6.8h3" />
      </g>
    </svg>
  </span>
</template>

<style scoped>
.station-launch-effect { position: absolute; inset: 0; pointer-events: none; }
.station-launch-effect > svg { display: block; width: 100%; height: 100%; overflow: visible; }
.launch-halo { fill: url(#title-launch-plume); opacity: .35; filter: blur(2px); }
.launch-plume { fill: url(#title-launch-plume); opacity: .85; }
.launch-core { fill: url(#title-launch-core); }
.launch-flame { transform-box: fill-box; transform-origin: right center; }
.launch-mach-cell { transform-box: fill-box; transform-origin: center; opacity: .85; }
.launch-mach-cell > path { fill: #b5faff18; stroke: #d8feff; stroke-width: .5; }
.launch-mach-cell > ellipse { stroke: #9fe7ff; stroke-width: .75; }
.launch-sparks { fill: #f4a9ff; opacity: .65; }
.launch-fins { fill: #b477c0; stroke: #e8bcff; stroke-width: .6; }
.launch-body { fill: #182a44; stroke: #c9e7ff; stroke-width: .8; }
.launch-nose { fill: #d8e9ff; }
.launch-window { fill: #89f8ff; stroke: #e5ffff; stroke-width: .5; }
.launch-nozzle { fill: #ffb47e; stroke: #fbe3c3; stroke-width: .6; }
.station-launch-effect[data-motion="true"] .launch-exhaust { animation: launch-spectrum 7s linear infinite; }
.station-launch-effect[data-motion="true"] .launch-flame { animation: launch-thrust 1.4s ease-in-out infinite alternate; }
.station-launch-effect[data-motion="true"] .launch-mach-cell { animation: launch-mach-wave 1.35s ease-in-out infinite; animation-delay: calc(var(--cell) * .18s); }
.station-launch-effect[data-motion="true"] .launch-sparks { animation: launch-sparks 1.6s ease-out infinite; }
@keyframes launch-spectrum {
  0%, 100% { filter: hue-rotate(0deg); }
  35% { filter: hue-rotate(45deg); }
  70% { filter: hue-rotate(-45deg); }
}
@keyframes launch-thrust {
  from { transform: scale(.88, .78); opacity: .78; }
  to { transform: scale(1.04, 1.12); opacity: 1; }
}
@keyframes launch-mach-wave {
  0%, 100% { transform: scale(.9, .8); opacity: .45; }
  50% { transform: scale(1.06, 1.22); opacity: 1; }
}
@keyframes launch-sparks {
  from { transform: translateX(0); opacity: .75; }
  to { transform: translateX(-8px); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .station-launch-effect[data-motion="true"] :is(.launch-exhaust, .launch-flame, .launch-mach-cell, .launch-sparks) { animation: none; }
}
@media (forced-colors: active) {
  .station-launch-effect { display: none; }
}
</style>
