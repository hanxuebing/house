import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {thermalReading,thermalTrace,sampleThermal} from '../../public/survival/adaptation/terminal-readout.js';

const directory=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../public/survival');
const read=name=>fs.readFileSync(path.join(directory,name),'utf8');
const html=read('index.html'),skin=read('adaptation/terminal.css'),phosphor=read('adaptation/phosphor-terminal.css');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
const translations=text=>{let output;vm.runInNewContext(text,{_:{setTranslation:value=>{output=value;}}});return output;};

test('the new shell retains every native game module in its original loading order',()=>{
 const scripts=text=>[...text.matchAll(/<script\b[^>]*src="([^"]+)"/g)].map(match=>match[1]);
 const before=scripts(fs.readFileSync(path.join(directory,'../expedition/index.html'),'utf8'));
 const helpers=new Set(['adaptation/terminal-readout.js','adaptation/study-console.js','adaptation/terminal-portrait.js']);
 const after=scripts(html);assert.deepEqual(after.filter(src=>!helpers.has(src)),before);
 for(const module of ['world','path','room','outside','events','ship','space','fabricator','state_manager'])assert.ok(after.includes('script/'+module+'.js'),module+' remains available');
 assert.match(html,/MPL-2\.0/);assert.match(html,/<div class="terminal-heading"><h1 class="port-title">14号线高\+园站<\/h1><\/div>/);
});

test('native wrapper nesting is preserved without duplicate IDs or unbalanced tags',()=>{
 assert.equal(ids.length,new Set(ids).size);
 const stack=[],ancestors=new Map(),voids=new Set(['meta','link','input','br','img','hr','source','area','base','embed','param','wbr']);
 for(const match of html.matchAll(/<(\/?)([a-z][\w:-]*)\b([^>]*)>/gi)){
  const [,closing,rawTag,attributes]=match,tag=rawTag.toLowerCase();
  if(closing){assert.equal(stack.pop(),tag,'balanced '+tag);continue;}
  const id=attributes.match(/\bid="([^"]+)"/)?.[1];if(id)ancestors.set(id,[...stack]);
  if(!voids.has(tag)&&!(/\/\s*$/.test(attributes)))stack.push(tag);
 }
 assert.deepEqual(stack,[]);
 assert.deepEqual(ancestors.get('header').slice(-4),['div','div','div','div']);
 assert.match(html,/<div id="wrapper">[\s\S]*<div id="content"><div id="outerSlider"><div id="main"><div id="header">/);
});

test('optional Jev and intel controls remain behind dialogs and all integration IDs exist',()=>{
 for(const id of ['port-scene','scene-log-slot','port-error','port-status','port-settings','port-ascii','port-motion','port-background','display-dialog','port-key','port-api-key','key-dialog','key-status','key-apply','key-clear','resident-dialog','resident-title','resident-description','resident-memory','resident-proposal','resident-result','resident-leave','port-intel','intel-dialog','intel-list','intel-status'])assert.ok(ids.includes(id),id);
 assert.deepEqual([...html.matchAll(/data-resident-action="([^"]+)"/g)].map(match=>match[1]),['offer','explain','scout','followup']);
 assert.match(html,/<button id="port-intel" hidden>/);assert.equal(/<dialog[^>]*\bopen\b/.test(html),false);
 for(const match of html.matchAll(/\bfor="([^"]+)"/g))assert.ok(ids.includes(match[1]),'label target '+match[1]);
});

test('the terminal skin keeps exact native slider geometry and the map font budget',()=>{
 assert.match(read('script/engine.js'),/panelIndex \* 700/);assert.match(read('css/main.css'),/div\.location\s*\{[^}]*width: 700px/s);
 assert.match(skin,/div#wrapper\{width:700px/);assert.match(skin,/div#content\{height:700px;min-height:700px/);
 assert.match(skin,/#worldPanel\{height:700px;overflow-y:auto!important/);
 assert.ok(61*(12*.6+1)<700,'61 monospace columns fit the native panel width budget');
 assert.match(skin,/#port-scene\{aspect-ratio:3\/2/);assert.match(skin,/@media\(max-width:640px\)/);
});

test('cooldown bars override the original negative stacking rule while keeping native width animation',()=>{
 assert.match(read('css/main.css'),/div\.button div\.cooldown\s*\{[^}]*z-index: -1/s);
 const rule=skin.match(/\.legacy-card div\.button>div\.cooldown\{([^}]+)\}/)?.[1];assert.ok(rule);
 assert.match(rule,/z-index:2/);assert.match(rule,/height:4px/);assert.match(rule,/opacity:1/);
 assert.match(skin,/\.legacy-card div\.button::after\{[^}]*height:4px;[^}]*z-index:1/);
 assert.match(read('script/Button.js'),/\$\('div\.cooldown', btn\)\.width\(left \* 100/);
 assert.equal(/\.legacy-card div\.button>div\.cooldown\{[^}]*width:/s.test(skin),false,'skin must not override the live inline width');
});

test('the nuclear-city translation keeps all existing keys and useful resource distinctions',()=>{
 const old=translations(fs.readFileSync(path.join(directory,'../expedition/adaptation/story-translation.js'),'utf8')),current=translations(read('adaptation/story-translation.js'));
 for(const key of Object.keys(old))assert.ok(Object.hasOwn(current,key),'preserved '+key);
 assert.notEqual(current.meat,current['cured meat']);assert.notEqual(current.iron,current.steel);
 assert.equal(current['a stranger arrives in the night'],'__EMBER_ARRIVAL__','society integration retains its arrival marker');
 assert.equal(Object.values(current).some(value=>value.includes('被注销的')),false);
 assert.match(current['the stranger is standing by the fire. she says she can help. says she builds things.'],/维修城市设施/);
});

test('fiction and tools explain nuclear survival and optional-key completion without mandatory intro screens',()=>{
 assert.match(html,/<title>第17街区 · DISTRICT 17<\/title>/);
 assert.match(html,/秘密夺取主要核大国的核武器/);assert.match(html,/我独自留在这座都市/);
 assert.match(html,/不填Key也能完整通关/);assert.match(html,/Key只在本页内存中/);
 assert.equal(/<details[^>]*id="survival-intro"[^>]*\bopen\b/.test(html),false);
 assert.match(skin,/@media\(prefers-reduced-motion:reduce\)/);
});

test('all local entry-point scripts, styles and navigation targets resolve on disk',()=>{
 for(const match of html.matchAll(/\b(?:src|href)="([^"]+)"/g)){
  const target=match[1];if(/^(?:https?:|#)/.test(target))continue;
  assert.ok(fs.existsSync(path.resolve(directory,target.split(/[?#]/)[0])),target+' resolves');
 }
 assert.ok(html.indexOf('adaptation/terminal.css')>html.indexOf('adaptation/port.css'));
 assert.ok(html.indexOf('adaptation/phosphor-terminal.css')>html.indexOf('adaptation/terminal.css'));
 assert.ok(html.indexOf('adaptation/study-console.css')>html.indexOf('adaptation/phosphor-terminal.css'));
});

test('deep native panels keep their labels, modal headings and end-of-flight controls in view',()=>{
 assert.match(read('css/fabricator.css'),/div#blueprints::before\s*\{[^}]*background-color: white/s);
 assert.match(read('css/outside.css'),/div#population\s*\{[^}]*background-color: white/s);
 assert.match(skin,/#blueprints::before,#population,[^{]+\{background:#101a12!important;color:#c3ceb6!important/);
 assert.match(read('css/main.css'),/\.eventTitle\s*\{[^}]*position: absolute;[^}]*top: -12px/s);
 assert.match(skin,/\.eventPanel>\.eventTitle\{position:static;display:block/);
 assert.match(read('script/space.js'),/\.addClass\('centerCont'\)\s*\.appendTo\('body'\)/);
 assert.match(skin,/body>\.centerCont,body>\.outroContainer\{position:fixed;inset:0;z-index:300/);
 assert.match(skin,/\.eventPanel\{[^}]*z-index:1000!important/);
 assert.match(skin,/#spacePanel\{color:#d1d9cc!important/);
 assert.match(read('css/space.css'),/#spacePanel\s*\{[^}]*top: -700px/s);
 assert.match(read('script/ship.js'),/\$\('#outerSlider'\)\.animate\(\{top: '700px'\}/);
});

test('the phosphor skin preserves the scene ratio and native panels while using restrained signal backgrounds',()=>{
 assert.match(phosphor,/--scope-green:#a2ff80/);assert.match(phosphor,/\.headerButton\.selected::before\{content:'\['/);
 assert.match(phosphor,/\.legacy-card div\.button>div\.cooldown\{height:4px;background:#a5fff0!important/);
 assert.match(phosphor,/@media\(prefers-reduced-motion:reduce\)/);
 assert.equal(/#(?:wrapper|outerSlider|spacePanel|worldPanel)\{[^}]*width:/.test(phosphor),false,'new optical skin must not resize native coordinates');
 assert.match(html,/<input id="port-background"[^>]*max="0\.18"[^>]*step="\.01"[^>]*value="\.05"/);
 const current=translations(read('adaptation/story-translation.js'));
 assert.equal(Object.values(current).some(value=>/\bAI\b/.test(value)),false);
 const text=html.replace(/<[^>]+>/g,'');assert.match(text,/ASI的发展/);assert.equal(/\bAI\b/.test(text),false);
});

test('the instrument reads only actual native fire stages without modifying simulation state',()=>{
 const state={game:{fire:{value:3},population:12}},before=JSON.stringify(state);
 assert.deepEqual(thermalReading(state),{level:3,known:true,label:'燃烧'});assert.equal(JSON.stringify(state),before);
 assert.equal(thermalReading({}).known,false);assert.equal(thermalReading({game:{fire:{value:NaN}}}).known,false);
 assert.equal(thermalReading({game:{fire:{value:4}}}).label,'旺盛');assert.equal(thermalReading({game:{fire:{value:0}}}).label,'已熄灭');
});

test('the thermal trace is a bounded history of recorded stages and invents no unknown samples',()=>{
 const history=[0,1,2],after=sampleThermal(history,thermalReading({game:{fire:{value:4}}}));
 assert.deepEqual(history,[0,1,2]);assert.deepEqual(after,[0,1,2,4]);
 assert.deepEqual(sampleThermal(history,thermalReading({})),history);
 assert.equal(sampleThermal(Array(32).fill(2),{known:true,level:3}).length,32);
 assert.equal(thermalTrace([]),'');const points=thermalTrace(after).split(' ').map(pair=>pair.split(',').map(Number));
 assert.equal(points.length,4);assert.deepEqual(points.map(pair=>pair[1]),[30,23,16,2]);
 assert.ok(points.every(([x,y])=>x>=0&&x<=240&&y>=0&&y<=32));
});

test('late native dark-mode CSS cannot replace the terminal body or darken event text, while Space keeps inline animation authority',()=>{
 assert.match(read('script/engine.js'),/head'\)\.append\('<link rel="stylesheet" href="css\/dark\.css"/);
 const dark=read('css/dark.css');assert.match(dark,/body\s*\{[^}]*background-color: #272823/s);
 assert.match(dark,/body\.noMask #description\s*\{[^}]*color: #272823/s);
 assert.match(html,/<body id="survival-terminal">/);
 const bodyRule=phosphor.match(/body#survival-terminal\{([^}]+)\}/)?.[1];assert.ok(bodyRule);
 assert.match(bodyRule,/background:[^;]+#010503/);assert.match(bodyRule,/color:#c7d9c6/);
 assert.equal(bodyRule.includes('!important'),false,'normal ID rule must remain below native inline Space animation');
 assert.match(phosphor,/#survival-terminal #description\{color:#c9dfbf\}/);
 assert.match(phosphor,/#survival-terminal \.eventPanel>\.eventTitle\{background:transparent;color:#f3c378\}/);
 assert.match(read('script/space.js'),/\$\('body'\)\.addClass\('noMask'\)\.css\(\{backgroundColor: body_color\}\)\.animate\(\{/);
});
