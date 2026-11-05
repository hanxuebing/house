/** A single light field in the fixed, wide shelter camera's logical pixels. */
export const RADIAL_FIRE_FRAME=Object.freeze({
  width:1506,
  height:640,
  centerX:499*640/665+(960-967*640/665)/2+273,
  centerY:485*640/665,
});

const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
export function fireField(heat:number,seconds=0,reveal=1){
  const level=Number.isFinite(heat)?clamp(heat,0,1):0;
  const time=Number.isFinite(seconds)?Math.max(0,seconds):0;
  const spread=Number.isFinite(reveal)?clamp(reveal,0,1):1;
  const flicker=.97+Math.sin(time*5.3)*.018+Math.sin(time*8.1+.7)*.012;
  return {
    ...RADIAL_FIRE_FRAME,
    heat:level,
    ambient:.07,
    radius:Math.max(1,(380+level*360)*spread),
    intensity:Math.pow(level,.8)*1.6*flicker*Math.sqrt(spread),
    warmth:level*.38,
  };
}

/** Same radial attenuation as the shader, useful for fallback and regression checks. */
export function radialFireLightAt(x:number,y:number,heat:number,seconds=0,reveal=1):number{
  const field=fireField(heat,seconds,reveal);
  if(!Number.isFinite(x)||!Number.isFinite(y))return field.ambient;
  const distance=Math.hypot(x-field.centerX,y-field.centerY);
  const near=clamp(1-distance/field.radius,0,1);
  const falloff=near*near*(3-2*near);
  return field.ambient+field.intensity*falloff;
}
