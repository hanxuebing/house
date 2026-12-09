import { skyCeiling } from './skyline';
/** An ambiguous far-sky glint. This visual clock never changes game state. */
export interface DistantFragment {
  x: number; y: number; tailX: number; tailY: number; alpha: number;
}
export interface DistantBurst {
  x: number; y: number; progress: number; alpha: number; fragments: DistantFragment[];
}
export interface DistantTrail {
  id: number; x: number; y: number; tailX: number; tailY: number;
  depth: number; width: number; startX: number; startY: number; endX: number; endY: number;
  alpha: number; color: number; burst: DistantBurst | null;
}

const PERIOD = 30;
const START_JITTER = 6;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
function sample(seed: number, index: number, lane: number): number {
  let value = (seed ^ Math.imul(index + 1, 0x9e3779b9) ^ Math.imul(lane + 1, 0x85ebca6b)) >>> 0;
  value = Math.imul(value ^ value >>> 16, 0x7feb352d);
  value = Math.imul(value ^ value >>> 15, 0x846ca68b);
  return ((value ^ value >>> 16) >>> 0) / 0x100000000;
}
const ease = (value: number) => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };

/** Stateless sampling avoids a timer backlog or a burst of missed trails on resume.
 * The first sighting starts after 4..8s, then starts are 24..36s apart.
 * Each crossing lasts 11..15s, with at most one active. */
export function distantTrailFrame(seconds: number, seed: number, ceiling=skyCeiling): DistantTrail | null {
  const time = Number.isFinite(seconds) ? clamp(seconds, 0, 1e9) : 0;
  const key = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = 4 + sample(key, 0, 0) * 4;
  if (time < first) return null;
  const slot = Math.floor((time - first) / PERIOD);
  for (let id = Math.max(0, slot - 1); id <= slot + 1; id++) {
    const start = first + id * PERIOD + (id === 0 ? 0 : (sample(key, id, 1) - .5) * START_JITTER);
    const depth = sample(key, id, 16);
    const duration = 11 + sample(key, id, 2) * 4;
    const bursting = sample(key, id, 3) < .2;
    const burstDuration = bursting ? .45 + sample(key, id, 4) * .3 : 0;
    const age = time - start;
    if (age < 0 || age >= duration + burstDuration) continue;

    const length = 90 + depth * 220 + sample(key, id, 5) * 70;
    const direction = sample(key, id, 7) > .5 ? 1 : -1;
    let x0=direction>0?50:600,y0=20,dx=direction*length,dy=length*.15;
    // Pick an entire falling path once per sighting. Reject routes that would
    // originate below the roofline, cross a building, or terminate on the ground.
    for(let attempt=0;attempt<18;attempt++){
      const angle=.12+sample(key,id,17+attempt*3)*.58;
      const px=24+sample(key,id,18+attempt*3)*1458;
      const py=14+sample(key,id,19+attempt*3)*130;
      const vx=Math.cos(angle)*length*direction,vy=Math.sin(angle)*length;
      let clear=true;
      const steps=Math.max(20,Math.ceil(Math.abs(vx)*2));
      for(let step=0;step<=steps;step++){
        const x=px+vx*step/steps,y=py+vy*step/steps;
        if(x<20||x>1486||y<10||y>ceiling(x)-24){clear=false;break;}
      }
      if(clear){x0=px;y0=py;dx=vx;dy=vy;break;}
    }
    const progress = clamp(age / duration, 0, 1);
    const tail = Math.max(0, progress - (.12 + depth * .09 + sample(key, id, 10) * .04));
    const x = x0 + dx * progress, y = y0 + dy * progress;
    const envelope = ease(progress / .12) * Math.pow(1 - ease((progress - .7) / .3), .7);
    let burst: DistantBurst | null = null;
    if (bursting && age >= duration) {
      const p = clamp((age - duration) / burstDuration, 0, 1);
      const alpha = (.18+depth*.16) * ease(p / .12) * Math.pow(1 - p, 1.7);
      const fragments = Array.from({ length: 3 + Math.floor(sample(key, id, 11) * 3) }, (_, index) => {
        const a = sample(key, id * 7 + index, 12) * Math.PI * 2;
        const distance = (3 + depth*3 + sample(key, id * 7 + index, 13) * 8) * p;
        const fx = x + Math.cos(a) * distance, fy = y + Math.sin(a) * distance + p * p * 3;
        return { x: fx, y: fy, tailX: fx - Math.cos(a) * 1.8, tailY: fy - Math.sin(a) * 1.8, alpha: alpha * (.45 + sample(key, id * 7 + index, 14) * .35) };
      });
      burst = { x, y, progress: p, alpha, fragments };
    }
    return {
      id, x, y, tailX: x0 + dx * tail, tailY: y0 + dy * tail,
      depth, width: .65+depth*.7, startX:x0, startY:y0, endX:x0+dx, endY:y0+dy,
      alpha: age < duration ? (.19+depth*.23) * envelope : 0,
      color: sample(key, id, 15) < .35 ? 0xc1ad93 : 0xb5c6bd,
      burst,
    };
  }
  return null;
}
