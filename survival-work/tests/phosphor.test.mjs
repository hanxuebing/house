import test from'node:test';
import assert from'node:assert/strict';
import{GLYPHS,GLYPH_RAMP,packGlyph,glyphCoverage,glyphGLSL,glyphDensityIndex,phosphorSamplingLayout,phosphorDisplayLayout,phosphorSignal,LUMA_FLOOR,MAX_INK_BOOST,DENSITY_EXPONENT}from'../../src/survival/domain/phosphor-glyphs.ts';

const bitAt=(chunks,x,y)=>{const index=y*5+x;return Math.floor(chunks[Math.floor(index/12)]/2**(index%12))%2;};

test('phosphor glyphs are actual readable ASCII bitmaps with exact 12-bit packing',()=>{
 for(const name of ['0','8','X','S','@'])assert.ok(GLYPHS.some(([glyph])=>glyph===name),name);
 for(const[name,rows]of GLYPHS){
  assert.equal(name.length,1,name);assert.ok(name.charCodeAt(0)>=32&&name.charCodeAt(0)<=126,name);
  const chunks=packGlyph(rows);assert.ok(chunks.every(value=>Number.isInteger(value)&&value>=0&&value<4096));
  for(let y=0;y<7;y++)for(let x=0;x<5;x++)assert.equal(bitAt(chunks,x,y),Number(rows[y][x]),`${name} ${x},${y}`);
 }
 assert.throws(()=>packGlyph(['11111']),RangeError);
 const asymmetric=['10000','00000','00100','00000','00000','00000','00001'];
 assert.equal(bitAt(packGlyph(asymmetric),0,0),1);assert.equal(bitAt(packGlyph(asymmetric),4,6),1);
 assert.equal(bitAt(packGlyph(asymmetric),4,0),0);assert.equal(bitAt(packGlyph(asymmetric),0,6),0);
});

test('dark cells stay empty, density is monotonic and highlights remain characters',()=>{
 const coverage=GLYPH_RAMP.map(([,rows])=>glyphCoverage(rows));
 assert.equal(coverage[0],0);assert.ok(coverage.every(value=>value<35));
 assert.equal(GLYPH_RAMP.at(-1)[0],'@');
 assert.deepEqual(GLYPH_RAMP.map(([name])=>name),[' ','.',':','+','X','S','0','8','@']);
 for(let index=1;index<coverage.length;index++)assert.ok(coverage[index]>=coverage[index-1]);
 for(const light of [-1,0,LUMA_FLOOR/2,LUMA_FLOOR,NaN])assert.equal(glyphDensityIndex(light),0);
 let previous=0;
 for(let step=0;step<=1000;step++){const ink=coverage[glyphDensityIndex(step/1000)];assert.ok(ink>=previous);previous=ink;}
 assert.equal(glyphDensityIndex(1),GLYPH_RAMP.length-1);
 assert.equal(glyphDensityIndex(100),GLYPH_RAMP.length-1);
 const brightest=packGlyph(GLYPH_RAMP.at(-1)[1]).map(value=>value+'.0').join(',');
 assert.ok(glyphGLSL().endsWith('return vec3('+brightest+');'));
});

test('cell sampling uses logical dimensions, independent axes and bounded symmetric taps',()=>{
 assert.deepEqual(phosphorSamplingLayout(960,640).cell,[6,8]);
 for(const cell of [[6,24],[18,8],[10,14]]){
  const layout=phosphorSamplingLayout(960,640,...cell);
  assert.deepEqual(layout.cell,cell);assert.deepEqual(layout.resolution,[960,640]);
  assert.equal(layout.sampleOffset[0]*960,cell[0]/4);assert.equal(layout.sampleOffset[1]*640,cell[1]/4);
 }
 assert.deepEqual(phosphorSamplingLayout(960,640,-1,100).cell,[6,24]);
 assert.deepEqual(phosphorSamplingLayout(NaN,0,NaN,Infinity),{resolution:[1,1],cell:[6,8],sampleOffset:[1.5,2]});
});

test('display-aware cells retain approximately one CSS pixel per bitmap stroke',()=>{
 for(const[displayWidth,displayHeight,expected]of [[414,276,[14,19]],[760,760*2/3,[8,11]],[960,640,[6,8]],[1920,1280,[6,8]]]){
  const layout=phosphorDisplayLayout(960,640,6,8,displayWidth,displayHeight);
  assert.deepEqual(layout.cell,expected);assert.deepEqual(layout.resolution,[960,640]);
  assert.ok(layout.cell[0]*displayWidth/960>=6);assert.ok(layout.cell[1]*displayHeight/640>=8);
  assert.equal(layout.sampleOffset[0]*960,layout.cell[0]/4);assert.equal(layout.sampleOffset[1]*640,layout.cell[1]/4);
 }
 assert.deepEqual(phosphorDisplayLayout(960,640,6,8,414).cell,[14,19]);
 assert.deepEqual(phosphorDisplayLayout(960,640).cell,[6,8]);
 assert.deepEqual(phosphorDisplayLayout(960,640,6,8,0,NaN).cell,[6,8]);
 assert.deepEqual(phosphorDisplayLayout(960,640,6,8,.1,.1).cell,[960,640]);
 const microscopic=phosphorDisplayLayout(960,640,6,8,Number.MIN_VALUE,Number.MIN_VALUE);
 assert.deepEqual(microscopic.cell,[960,640]);assert.ok(microscopic.sampleOffset.every(Number.isFinite));
 assert.equal(DENSITY_EXPONENT,.35,'this fix changes physical legibility, not tone mapping');
});


test('thin cyan and amber strokes survive while deep sky and blue halos stay weak',()=>{
 const luma=color=>color[0]*.2126+color[1]*.7152+color[2]*.0722;
 const profile=samples=>{
  const average=[0,1,2].map(channel=>samples[0][channel]*.4+samples.slice(1).reduce((sum,color)=>sum+color[channel]*.15,0));
  const signal=phosphorSignal(luma(average),Math.max(...samples.map(luma)));
  return {average,...signal,index:glyphDensityIndex(signal.luminance),color:average.map(value=>Math.min(1,value*signal.inkBoost*1.18))};
 };
 const sky=profile(Array.from({length:5},()=>[.0155,.0155,.0155]));assert.equal(sky.index,0);assert.equal(sky.inkBoost,1);
 const dark=[.003,.01,.025],halo=profile([[.006,.02,.07],dark,dark,dark,dark]);
 assert.ok(halo.index<=2,'a soft blue halo must not become an alphabetic solid');assert.ok(Math.max(...halo.color)<.07);
 for(const bright of [[.48,.85,.93],[1,.48,.09]]){
  const signal=profile([dark,bright,dark,dark,dark]);
  assert.ok(['X','S','0','8','@'].includes(GLYPH_RAMP[signal.index][0]),'one bright edge sample becomes a readable shape character');
  assert.ok(signal.luminance>luma(signal.average));assert.ok(signal.inkBoost>1&&signal.inkBoost<=MAX_INK_BOOST);
  assert.ok(Math.abs(signal.color[0]/signal.color[1]-signal.average[0]/signal.average[1])<1e-10,'red/green hue ratio remains source-derived');
  assert.ok(Math.abs(signal.color[2]/signal.color[1]-signal.average[2]/signal.average[1])<1e-10,'blue/green hue ratio remains source-derived');
 }
 for(const args of [[NaN,Infinity],[-1,-1],[0,1],[.01,1],[1,1]]){
  const signal=phosphorSignal(...args);assert.ok(Number.isFinite(signal.luminance)&&Number.isFinite(signal.inkBoost));assert.ok(signal.inkBoost>=1&&signal.inkBoost<=3);
 }
});
