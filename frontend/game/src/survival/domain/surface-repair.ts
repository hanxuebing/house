export interface RepairRegion {x:number;y:number;width:number;height:number}

/** Compose the corrected artwork without carrying a rectangular replacement edge. */
export function blendSurfaceRepair(base:Uint8ClampedArray,repair:Uint8ClampedArray,width:number,height:number,region:RepairRegion):void {
  if(base.length!==width*height*4||repair.length!==base.length)throw new RangeError('Surface repair dimensions must match.');
  const cx=region.x+(region.width-1)/2,cy=region.y+(region.height-1)/2;
  const rx=Math.max(1,(region.width-1)/2),ry=Math.max(1,(region.height-1)/2);
  for(let y=region.y;y<region.y+region.height;y++)for(let x=region.x;x<region.x+region.width;x++){
    if(x<0||y<0||x>=width||y>=height)continue;
    const distance=Math.hypot((x-cx)/rx,(y-cy)/ry);
    const t=Math.max(0,Math.min(1,(1-distance)/.65)),weight=t*t*(3-2*t);
    if(weight===0)continue;
    const i=(y*width+x)*4;
    for(let c=0;c<4;c++)base[i+c]=Math.round(base[i+c]!*(1-weight)+repair[i+c]!*weight);
  }
}
