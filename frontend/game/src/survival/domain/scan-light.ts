/** Optical scan colors, progressing from a pink emitter to a white-hot return. */
export const SCAN_SEGMENTS=16;
export function scanLight(progress:number) {
  const t=Number.isFinite(progress)?Math.max(0,Math.min(1,progress)):0;
  const green=Math.round(0x87+(0xfa-0x87)*t);
  const blue=Math.round(0xcb+(0xfe-0xcb)*t);
  const color=(0xff<<16)|(green<<8)|blue;
  const coreGreen=Math.round(green+(255-green)*.62);
  const coreBlue=Math.round(blue+(255-blue)*.62);
  return {color,core:(0xff<<16)|(coreGreen<<8)|coreBlue};
}
