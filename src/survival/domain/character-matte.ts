/** Remove the background carried by the reference character's rectangular crop. */
export function cleanReferencePersonPixels(pixels:Uint8ClampedArray,background:Uint8ClampedArray,width:number,height:number):void {
  if(pixels.length!==width*height*4||background.length!==pixels.length)throw new RangeError('Character matte dimensions must match.');
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4;
    const foreground=.2126*pixels[i]!+.7152*pixels[i+1]!+.0722*pixels[i+2]!;
    const backdrop=.2126*background[i]!+.7152*background[i+1]!+.0722*background[i+2]!;
    const contrast=Math.max(0,Math.min(1,(foreground-backdrop-9)/31));
    const signal=contrast*contrast*(3-2*contrast);
    const edge=Math.min(1,Math.min(x,y,width-1-x,height-1-y)/2);
    pixels[i+3]=Math.round(pixels[i+3]!*signal*edge);
    if(pixels[i+3]===0){pixels[i]=0;pixels[i+1]=0;pixels[i+2]=0;}
  }
}
