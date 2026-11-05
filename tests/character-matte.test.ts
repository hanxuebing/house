import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanReferencePersonPixels} from '../src/survival/domain/character-matte';

test('opaque navy character-crop background becomes transparent while cyan ASCII ink survives',()=>{
  const width=5,height=5,pixels=new Uint8ClampedArray(width*height*4),background=new Uint8ClampedArray(pixels.length);
  // Actual source/bottom-plate border samples from person.png and base.png.
  for(let i=0;i<pixels.length;i+=4){pixels.set([8,15,21,255],i);background.set([9,15,20,255],i);}
  const center=(2*width+2)*4;pixels.set([170,228,241,255],center);
  cleanReferencePersonPixels(pixels,background,width,height);
  assert.equal(pixels[3],0,'source alpha255 rectangle corner must not reach the rendered texture');
  assert.equal(pixels[(width+1)*4+3],0,'similar dark interior background is also removed');
  assert.deepEqual([...pixels.slice(center,center+4)],[170,228,241,255],'real luminous anatomy keeps source RGB and alpha');
});

test('background ground glyphs are not carried by the breathing character crop',()=>{
  const pixels=new Uint8ClampedArray(5*5*4),background=new Uint8ClampedArray(pixels.length);
  for(let i=0;i<pixels.length;i+=4){pixels.set([100,170,190,255],i);background.set([100,170,190,255],i);}
  cleanReferencePersonPixels(pixels,background,5,5);
  assert.ok(pixels.every(value=>value===0),'shared background is fully transparent rather than a luminous quad');
});
