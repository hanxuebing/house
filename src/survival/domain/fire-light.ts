/** Keep source RGB, suppress the non-emissive matte left by the old warm mask. */
export function cleanFlamePixels(pixels:Uint8ClampedArray):void {
  for(let i=0;i<pixels.length;i+=4){
    const luma=.2126*pixels[i]!+.7152*pixels[i+1]!+.0722*pixels[i+2]!;
    const factor=Math.max(0,Math.min(1,(luma-85)/55));
    pixels[i+3]=Math.round(pixels[i+3]!*factor);
  }
}
