import test from 'node:test';
import assert from 'node:assert/strict';
import {blendSurfaceRepair} from '../src/survival/domain/surface-repair';

test('background repair has no hard rectangular edge while preserving the repaired center and original surroundings',()=>{
 const width=21,height=21,base=new Uint8ClampedArray(width*height*4),repair=new Uint8ClampedArray(base.length);
 for(let i=0;i<base.length;i+=4){base.set([10,20,30,255],i);repair.set([110,120,130,255],i);}
 blendSurfaceRepair(base,repair,width,height,{x:2,y:2,width:17,height:17});
 const rgb=(x:number,y:number)=>[...base.slice((y*width+x)*4,(y*width+x)*4+3)];
 assert.deepEqual(rgb(0,10),[10,20,30]);
 assert.deepEqual(rgb(2,10),[10,20,30],'the old rectangular crop boundary must remain the original background');
 assert.deepEqual(rgb(2,2),[10,20,30],'a repaired corner cannot form a square');
 assert.deepEqual(rgb(10,10),[110,120,130]);
 const line=Array.from({length:21},(_,x)=>base[(10*width+x)*4]!);
 assert.ok(line.every((v,i)=>i===0||Math.abs(v-line[i-1]!)<45),'repair blends through a smooth shoulder');
});
