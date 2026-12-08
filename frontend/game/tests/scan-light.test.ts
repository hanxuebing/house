import test from 'node:test';
import assert from 'node:assert/strict';
import {scanLight,SCAN_SEGMENTS} from '../src/survival/domain/scan-light';

test('scan light smoothly fades from pink at the emitter to near-white at the return',()=>{
  assert.equal(SCAN_SEGMENTS,16);
  const near=scanLight(0),far=scanLight(1);
  assert.equal(near.color,0xff87cb);assert.equal(far.color,0xfffafe);
  let previous=near;
  for(let i=1;i<=SCAN_SEGMENTS;i++){
    const current=scanLight(i/SCAN_SEGMENTS);
    assert.equal(current.color>>>16,255);
    assert.ok((current.color>>>8&255)>=(previous.color>>>8&255));
    assert.ok((current.color&255)>=(previous.color&255));
    assert.ok((current.core>>>8&255)>=(current.color>>>8&255));
    assert.ok((current.core&255)>=(current.color&255));
    assert.ok((current.color>>>8&255)-(previous.color>>>8&255)<=8,'adjacent segments have a gentle color change');
    previous=current;
  }
  assert.deepEqual(scanLight(-1),near);assert.deepEqual(scanLight(NaN),near);assert.deepEqual(scanLight(2),far);
});
