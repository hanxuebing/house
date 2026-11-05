// Pure, deterministic visual clocks. They never advance the gameplay RNG or save state.
const safeTime=seconds=>Number.isFinite(seconds)?Math.max(0,seconds):0;
const wrap=(value,span)=>((value%span)+span)%span;
export function seededUnit(seed){
 let n=Number(seed)>>>0;n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967296;
}
export function quantizedTime(seconds,fps=12,reduced=false){
 if(reduced)return 0;const rate=Number.isFinite(fps)&&fps>0?fps:12;return Math.floor(safeTime(seconds)*rate+1e-7)/rate;
}
export function loopPosition(seconds,start,end,speed,phase=0,reduced=false){
 const span=end-start;if(!Number.isFinite(span)||span<=0)return Number.isFinite(start)?start:0;
 const distance=(reduced?0:safeTime(seconds))*(Number.isFinite(speed)?speed:0)+(Number.isFinite(phase)?phase:0);
 return start+wrap(distance,span);
}
// An old lamp makes two short, local dips once per long cycle. It never strobes a whole scene.
export function flickerAt(seconds,seed=1,reduced=false){
 if(reduced)return .92;
 const period=9+seededUnit(seed)*11;
 const phase=wrap(safeTime(seconds)+seededUnit(seed+37)*period,period);
 const base=.92+Math.sin(safeTime(seconds)*1.2+seed)*.018;
 if(phase<.10)return .60;
 if(phase<.20)return .91;
 if(phase<.34)return .74;
 return base;
}
// Occupancy changes slowly over several seconds; independent banks do not blink in unison.
export function windowLevel(seconds,seed=1,reduced=false){
 const t=reduced?0:safeTime(seconds),period=18+seededUnit(seed+13)*18;
 const clock=t+seededUnit(seed+7)*period,cycle=Math.floor(clock/period),phase=clock%period;
 const level=c=>{const n=seededUnit(seed+c*97);return n<.20?.075:.45+seededUnit(seed+c*53+11)*.46;};
 const blend=Math.max(0,Math.min(1,(phase-(period-3))/3));
 const smooth=blend*blend*(3-2*blend);
 return level(cycle)*(1-smooth)+level(cycle+1)*smooth;
}

