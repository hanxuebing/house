import { message, readLocale } from '@district17/survival-engine';
import {GLYPH_RAMP,glyphDensityIndex} from '../domain/phosphor-glyphs';
import {isRecord,type DisplaySettings} from '../domain/types';
export interface PortraitFrame {frame: {x:number;y:number;w:number;h:number};sourceSize:{w:number;h:number};spriteSourceSize:{x:number;y:number};rotated?:boolean}
function readFrame(atlas: unknown,key: string): PortraitFrame | null {
 if(!isRecord(atlas)||!isRecord(atlas.frames))return null;
 const frame=atlas.frames[key];if(!isRecord(frame)||frame.rotated===true||!isRecord(frame.frame)||!isRecord(frame.sourceSize)||!isRecord(frame.spriteSourceSize))return null;
 for(const [object,fields] of [[frame.frame,['x','y','w','h']],[frame.sourceSize,['w','h']],[frame.spriteSourceSize,['x','y']]] as const)if(fields.some(field=>typeof object[field]!=='number'||!Number.isFinite(object[field])))return null;
 if(Number(frame.sourceSize.h)<=0||Number(frame.sourceSize.w)<=0||Number(frame.frame.w)<=0||Number(frame.frame.h)<=0)return null;
 return frame as unknown as PortraitFrame;
}

// A visual scan of the existing survivor sprite, not a health simulation.
// The same trimmed-frame anchor is used for every idle frame.
export function portraitPlacement(frame: PortraitFrame,width=160,height=184): {x:number;y:number;width:number;height:number}{
 const scale=158/frame.sourceSize.h;
 return {x:width/2+(frame.spriteSourceSize.x-frame.sourceSize.w/2)*scale,
  y:height-16+(frame.spriteSourceSize.y-frame.sourceSize.h)*scale,
  width:frame.frame.w*scale,height:frame.frame.h*scale};
}

export function installPortrait(canvas: HTMLCanvasElement | null,getDisplay?: ()=>Partial<DisplaySettings>): ()=>void{
 if(!canvas)return()=>{};
 const ctx=canvas.getContext('2d'),source=document.createElement('canvas');
 source.width=canvas.width;source.height=canvas.height;
 const ink=source.getContext('2d',{willReadFrequently:true});
 if(!ctx||!ink)return()=>{};
 const {width,height}=canvas,reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const controller=new AbortController();let image: HTMLImageElement | null=null,frames: PortraitFrame[]=[],tick=0,disposed=false,timer: ReturnType<typeof setInterval> | undefined;
 const motion=()=>{const display=getDisplay?.();const input=document.getElementById('port-motion');return !reduced.matches&&(!display||display.motion!==false&&!display.reduced)&&(getDisplay||!(input instanceof HTMLInputElement)||input.checked!==false);};
 const draw=()=>{
  if(disposed||document.hidden)return;
  ctx.clearRect(0,0,width,height);ctx.fillStyle='#01070d';ctx.fillRect(0,0,width,height);
  ctx.strokeStyle='#315c50';ctx.lineWidth=1;
  for(const[x,y,dx,dy]of [[6,6,1,1],[width-6,6,-1,1],[6,height-6,1,-1],[width-6,height-6,-1,-1]]){
   ctx.beginPath();ctx.moveTo(x+dx*9,y);ctx.lineTo(x,y);ctx.lineTo(x,y+dy*9);ctx.stroke();
  }
  if(!image||!frames.length)return;
  const frame=frames[Math.floor(tick/2)%frames.length],r=frame.frame,p=portraitPlacement(frame,width,height);
  ink.clearRect(0,0,width,height);ink.imageSmoothingEnabled=false;
  ink.drawImage(image,r.x,r.y,r.w,r.h,p.x,p.y,p.width,p.height);
  const pixels=ink.getImageData(0,0,width,height).data;
  // Draw actual 5x7 letters with a blank gutter; empty space remains unlit.
  for(let y=8;y<height-8;y+=8)for(let x=8;x<width-8;x+=6){
   let alpha=0,light=0;
   for(let dy=0;dy<8&&y+dy<height;dy++)for(let dx=0;dx<6&&x+dx<width;dx++){
    const i=((y+dy)*width+x+dx)*4,a=pixels[i+3]/255;
    alpha+=a;light+=(pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722)/255*a;
   }
   alpha/=48;light/=48;if(alpha<.06)continue;
   const density=Math.min(1,alpha*.38+light*.9),rows=GLYPH_RAMP[glyphDensityIndex(density)][1];
   const brightness=.48+Math.min(.52,light*.9+alpha*.24);
   ctx.fillStyle=`rgb(${Math.round(130*brightness)},${Math.round(226*brightness)},${Math.round(240*brightness)})`;
   for(let row=0;row<7;row++)for(let col=0;col<5;col++)if(rows[row][col]==='1')ctx.fillRect(x+col,y+row,1,1);
  }
  const scan=14+(tick*7)%(height-28);
  ctx.fillStyle='#9ff4db0c';ctx.fillRect(8,scan,width-16,2);
 }
 const update=()=>{if(document.hidden)return;if(motion())tick++;draw();};
 const settings=getDisplay?null:document.getElementById('port-motion');
 settings?.addEventListener('change',draw);reduced.addEventListener('change',draw);
 draw();
 Promise.all([
  fetch('/survival/assets/crowd/adult-male-motion.json',{signal:controller.signal}).then(async(response): Promise<unknown>=>{if(!response.ok)throw Error('portrait atlas');return response.json();}),
  new Promise<HTMLImageElement>((resolve,reject)=>{const sprite=new Image();sprite.onload=()=>resolve(sprite);sprite.onerror=()=>reject(Error('portrait source'));sprite.src='/survival/assets/crowd/adult-male-motion.png';})
 ]).then(([atlas,sprite])=>{
  if(disposed)return;const candidates=[0,1,2,3].map(index=>readFrame(atlas,'adult-male-b-idle-'+index));
  if(candidates.some(frame=>!frame))throw Error('portrait frames');
  frames=candidates.filter((frame): frame is PortraitFrame=>frame!==null);
  image=sprite;draw();timer=setInterval(update,333);
 }).catch(()=>{if(!disposed){canvas.setAttribute('aria-label',message(readLocale(canvas.ownerDocument?.defaultView),'scene.portrait.unavailable'));draw();}});
 return()=>{if(disposed)return;disposed=true;controller.abort();clearInterval(timer);settings?.removeEventListener('change',draw);reduced.removeEventListener('change',draw);};
}
