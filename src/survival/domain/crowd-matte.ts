/** Remove the dark, low-alpha extraction matte without clipping luminous ink. */
export function cleanCrowdMatte(pixels:Uint8ClampedArray):void {
  for(let i=0;i<pixels.length;i+=4){
    const alpha=pixels[i+3]!;
    if(alpha>0&&alpha<192&&Math.max(pixels[i]!,pixels[i+1]!,pixels[i+2]!)<60){
      pixels[i+3]=alpha<=128?0:Math.round(alpha*(alpha-128)/64);
    }
    // Transparent RGB must also be empty, including atlas padding, to prevent
    // additive/tinted underlays or resampling from exposing a dark rectangle.
    if(pixels[i+3]===0)pixels[i]=pixels[i+1]=pixels[i+2]=0;
  }
}
