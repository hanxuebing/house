import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';

const require=createRequire(import.meta.url);
const phaserRoot=path.dirname(require.resolve('phaser/package.json'));
const vendor=fs.readFileSync(path.join(phaserRoot,'dist/phaser.min.js'),'utf8');
const crowdSource=fs.readFileSync(new URL('../../src/survival/render/crowd.ts',import.meta.url),'utf8');
// Read the installed Phaser engine's actual tint methods.
const tintModule=vendor.slice(vendor.indexOf('tintMode:r.MULTIPLY,clearTint:function'));
const enumId=vendor.match(/TintModes:i\((\d+)\)/)?.[1];
const enumSource=vendor.match(new RegExp(enumId+'\\(t\\)\\{t.exports=(\\{[^}]+\\})\\}'))?.[1];
assert.ok(enumSource,'the shipped Phaser must export TintModes');
const TintModes=vm.runInNewContext('('+enumSource+')');
function actualTintSprite(){
 const warnings=[],context=vm.createContext({console:{error:message=>warnings.push(message)}}),sprite={setAlpha(value){this.alpha=value;return this;}};
 for(const name of ['setTint','setTintMode','setTintFill']){
  const source=tintModule.match(new RegExp(name+':(function\\([^)]*\\)\\{[^}]*\\})'))?.[1];
  assert.ok(source,name+' must exist in the shipped tint component');sprite[name]=vm.runInContext('('+source+')',context);
 }
 return{sprite,warnings};
}

test('the shipped Phaser 4 legacy tint-fill shim returns undefined and breaks a chained alpha call',()=>{
 const{sprite,warnings}=actualTintSprite();
 assert.equal(sprite.setTintFill(0xa8eaff),undefined);
 assert.throws(()=>sprite.setTintFill(0xa8eaff).setAlpha(.4),{name:'TypeError',message:/setAlpha/});
 assert.match(warnings[0],/removed as of Phaser 4/);assert.equal(sprite.alpha,undefined);
});

test('the actual production focal tint chain succeeds with the shipped Phaser component and FILL enum',()=>{
 assert.equal(TintModes.FILL,1);
 const line=crowdSource.match(/const underlay=[^\n]+/)?.[0];assert.ok(line);
 const chain=line.slice(line.indexOf('.setTint'),line.lastIndexOf(':null'));
 const{sprite,warnings}=actualTintSprite();
 const result=vm.runInNewContext('sprite'+chain,{sprite,Phaser:{TintModes}});
 assert.equal(result,sprite);assert.equal(sprite.tintMode,TintModes.FILL);assert.equal(sprite.alpha,.4);
 for(const corner of ['TopLeft','TopRight','BottomLeft','BottomRight'])assert.equal(sprite['tint'+corner],0xa8eaff);
 assert.equal(warnings.length,0);
});

test('the crowd calls no removed-method shims present in the shipped Phaser build',()=>{
 const methods=new Set([...crowdSource.matchAll(/\.([A-Za-z]\w*)\(/g)].map(match=>match[1]));
 const removed=[...vendor.matchAll(/([A-Za-z]\w*):function\([^)]*\)\{([^{}]{0,1000})\}/g)].filter(([,name,body])=>/console\.(error|warn)/.test(body)&&/removed as of Phaser 4/.test(body)).map(([,name])=>name);
 assert.ok(removed.includes('setTintFill'));
 assert.deepEqual(removed.filter(name=>methods.has(name)),[]);
});
