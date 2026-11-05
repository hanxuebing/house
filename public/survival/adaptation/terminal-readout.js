// Read-only phosphor instrument. Native Room owns the 0..4 fire state.
const LABELS=['已熄灭','余火','微火','燃烧','旺盛'];
export function thermalReading(state){
 const raw=state?.game?.fire?.value,known=typeof raw==='number'&&Number.isFinite(raw);
 const level=known?Math.max(0,Math.min(4,Math.floor(raw))):0;
 return {level,known,label:known?LABELS[level]:'待采样'};
}
export function thermalTrace(samples,{width=240,height=32,limit=32}={}){
 return samples.slice(-limit).map((sample,index)=>{
  const level=Number.isFinite(sample)?Math.max(0,Math.min(4,sample)):0;
  return `${(index*width/(limit-1)).toFixed(2)},${(height-2-level*(height-4)/4).toFixed(2)}`;
 }).join(' ');
}
export function sampleThermal(history,reading,{limit=32}={}){
 return reading.known?[...history,reading.level].slice(-limit):history.slice(-limit);
}
if(typeof document!=='undefined'&&!globalThis.__houseBridge?.isDisposed?.()){
 const scope=document.getElementById('thermal-instrument');
 if(scope){
  const label=document.getElementById('thermal-level'),value=document.getElementById('thermal-value'),trace=document.getElementById('thermal-trace');
  let history=[],disposed=false;
  const sample=()=>{
   if(disposed||document.hidden)return;
   const reading=thermalReading(globalThis.State);history=sampleThermal(history,reading);
   scope.dataset.level=String(reading.level);label.textContent=reading.label;
   value.textContent=reading.known?`${reading.level} / 4 档`:'— / 4 档';
   trace.setAttribute('points',thermalTrace(history));
  };
  sample();const timer=setInterval(sample,750);
  const dispose=()=>{if(disposed)return;disposed=true;clearInterval(timer);window.removeEventListener('pagehide',dispose);};
  window.addEventListener('pagehide',dispose,{once:true});
  globalThis.__houseBridge?.registerCleanup(dispose);
 }
}
