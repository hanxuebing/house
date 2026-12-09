import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../../public/survival/',import.meta.url);
const read=name=>fs.readFileSync(new URL(name,root));
const json=name=>JSON.parse(read(name).toString().replace(/^\uFEFF/,''));
const frames=['ruin-tower','ruin-block','ruin-hospital','ruin-factory','tarp-shelter','broken-shop','metro-entrance','abandoned-bus','barrel-stove','generator','radio','water-filter','supply-crates','medical-case','camp-cot','broken-lamp'];

function validateAtlas(file,inspection,minimumTransparency){
 const png=read('assets/'+file+'.png'),atlas=json('assets/'+file+'.json'),report=json('assets/'+inspection);
 const hash=createHash('sha256').update(png).digest('hex');assert.equal(atlas.meta.sourceSha256,hash);assert.equal(report.sourceSha256,hash);
 assert.equal(report.width,png.readUInt32BE(16));assert.equal(report.height,png.readUInt32BE(20));assert.equal(report.frames,16);assert.equal(report.cutBoundaryPixels,0);
 assert.ok(report.transparentPixels>report.width*report.height*minimumTransparency);assert.deepEqual(Object.keys(atlas.frames).sort(),[...frames].sort());
 for(const name of frames){const entry=atlas.frames[name],f=entry.frame;assert.ok(f.w>0&&f.h>0);assert.ok(f.x>=0&&f.y>=0&&f.x+f.w<=report.width&&f.y+f.h<=report.height,name);assert.equal(entry.spriteSourceSize.y+f.h,entry.sourceSize.h,name+' foot anchor');}
 for(const cuts of [report.yCuts,...report.rowXCuts]){assert.equal(cuts.length,5);for(let i=1;i<cuts.length;i++)assert.ok(cuts[i]>cuts[i-1]);}
}

test('preserved ruined-city atlas retains original pixels and sixteen independently bounded alpha frames',()=>validateAtlas('urban-ruins','inspection.json',.4));
test('active phosphor scan atlas retains its original pixels and sixteen safe alpha-indexed frames',()=>validateAtlas('phosphor-objects-v11','inspection-phosphor-v11.json',.18));

test('all twelve preserved crowd sheets retain their 192 source frames and original hashes',()=>{
 const manifest=json('assets/crowd/manifest.json');assert.equal(manifest.sheets.length,12);assert.equal(manifest.frames,192);
 for(const sheet of manifest.sheets){const png=read('assets/crowd/'+sheet.file);assert.equal(createHash('sha256').update(png).digest('hex'),sheet.sha256);}
});


test('hero building source remains intact and its single alpha-bound frame is valid',()=>{
 const png=read('assets/phosphor-hero-building-v13.png'),atlas=json('assets/phosphor-hero-building-v13.json');
 assert.equal(createHash('sha256').update(png).digest('hex'),atlas.meta.sourceSha256);
 assert.equal(atlas.meta.size.w,png.readUInt32BE(16));assert.equal(atlas.meta.size.h,png.readUInt32BE(20));
 assert.deepEqual(Object.keys(atlas.frames),['ruin-block']);
 const entry=atlas.frames['ruin-block'],f=entry.frame;assert.ok(f.x>=0&&f.y>=0&&f.w>0&&f.h>0&&f.x+f.w<=atlas.meta.size.w&&f.y+f.h<=atlas.meta.size.h);
 assert.equal(entry.trimmed,false);assert.deepEqual(entry.sourceSize,{w:f.w,h:f.h});assert.deepEqual(entry.spriteSourceSize,{x:0,y:0,w:f.w,h:f.h});
 assert.ok(478*f.w/f.h>470&&478*f.w/f.h<520,'replacement preserves the near-camp silhouette spacing');
});


test('reference plate layers reconstruct the approved colors and separate extinguishable fire',()=>{
 const receipt=json('assets/study-live-v1/layers.json'),source=read('assets/study-cuts-v1/scene.png');
 assert.equal(createHash('sha256').update(source).digest('hex'),receipt.sourceSha256);
 assert.deepEqual(receipt.dimensions,{h:665,w:967});
 for(const entry of receipt.files){const png=read('assets/study-live-v1/'+entry.file);assert.equal(createHash('sha256').update(png).digest('hex'),entry.sha256);const expected=entry.file==='base.png'?[967,665]:entry.file==='person.png'?[108,232]:[116,208];assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],expected);}
 const v=receipt.validation;assert.equal(v.reconstructedDifferences,0);assert.equal(v.unchangedOutsideDifferences,0);assert.equal(v.flameOffWarmRemaining,0);assert.equal(v.flameOffBodyDifferences,0);assert.ok(v.flameOffDifferences>0);assert.equal(receipt.flame.localBoundaryY,112);
});
