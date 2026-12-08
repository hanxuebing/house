import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanFlamePixels} from '../src/survival/domain/fire-light';

test('prerender strips the dark flame matte while retaining source RGB and luminous ASCII ink',()=>{
  const pixels=new Uint8ClampedArray([25,23,16,255,60,52,35,200,245,210,155,255,255,255,255,0,130,120,100,180]);
  const before=[...pixels];cleanFlamePixels(pixels);
  assert.equal(pixels[3],0);assert.equal(pixels[7],0);assert.equal(pixels[11],255);assert.equal(pixels[15],0);
  assert.ok(pixels[19]!>0&&pixels[19]!<180);
  for(let i=0;i<pixels.length;i++)if(i%4!==3)assert.equal(pixels[i],before[i]);
});
