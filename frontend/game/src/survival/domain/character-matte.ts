/** Outline of the fixed 108 × 232 source, including both feet but excluding the street. */
const PERSON_OUTLINE = [
  [49, 19], [58, 12], [76, 12], [87, 19], [89, 38], [82, 49],
  [86, 66], [90, 86], [95, 108], [94, 137], [85, 142], [81, 169],
  [77, 189], [74, 205], [77, 218], [59, 218], [56, 203], [56, 184],
  [61, 164], [56, 155], [50, 157], [45, 176], [42, 190], [39, 206],
  [37, 218], [24, 218], [22, 203], [24, 185], [29, 169], [32, 149],
  [29, 126], [30, 116], [12, 115], [5, 108], [4, 66], [16, 56],
  [26, 55], [27, 49], [39, 45], [45, 37], [49, 34],
] as const;

export function referencePersonMask(width: number, height: number): Uint8ClampedArray {
  const mask = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let inside = false, distance = Infinity;
    for (let i = 0; i < PERSON_OUTLINE.length; i++) {
      const [ax, ay] = PERSON_OUTLINE[i]!;
      const [bx, by] = PERSON_OUTLINE[(i + 1) % PERSON_OUTLINE.length]!;
      const dx = bx - ax, dy = by - ay;
      if ((ay > y) !== (by > y) && x < ax + (y - ay) * dx / dy) inside = !inside;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      distance = Math.min(distance, Math.hypot(x - ax - dx * t, y - ay - dy * t));
    }
    mask[y * width + x] = inside ? 255 : 255 * Math.max(0, 1 - distance / 3);
  }
  return mask;
}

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
