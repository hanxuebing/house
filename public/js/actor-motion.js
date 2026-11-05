// Decorative movement only: no gameplay clock, random state or sprite mutation.
// Pauses keep the direction of arrival. Characters turn when the next leg starts.
export function patrolPose(seconds,options={}){
 const config=options&&typeof options==='object'?options:{};
 const from=Number.isFinite(config.from)?config.from:0;
 const to=config.to,speed=config.speed;
 const still=()=>({x:from,moving:false,flipX:false});
 if(!Number.isFinite(config.from)||!Number.isFinite(to)||!Number.isFinite(speed)||speed<=0)return still();
 const distance=to-from,travel=distance/speed;
 const pause=Number.isFinite(config.pause)?Math.max(0,config.pause):0;
 const half=travel+pause,period=half*2;
 if(!Number.isFinite(distance)||distance<=0||!Number.isFinite(period)||period<=0||travel<=0)return still();
 const time=Number.isFinite(seconds)?Math.max(0,seconds):0;
 const phase=Number.isFinite(config.phase)?config.phase:0;
 let offset=phase%period;if(offset<0)offset+=period;
 let clock=time%period;
 // Add wrapped clocks without overflowing when a caller supplies a huge value.
 clock=clock<period-offset?clock+offset:clock-(period-offset);
 const bounded=x=>Math.max(from,Math.min(to,x));
 if(clock<travel)return {x:bounded(from+clock*speed),moving:true,flipX:false};
 if(clock<half)return {x:to,moving:false,flipX:false};
 if(clock<half+travel)return {x:bounded(to-(clock-half)*speed),moving:true,flipX:true};
 return {x:from,moving:false,flipX:true};
}
