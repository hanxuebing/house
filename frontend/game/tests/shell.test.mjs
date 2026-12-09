import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse, compileScript } from 'vue/compiler-sfc';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const entry = read('index.html');

test('terminal surfaces compile as typed Vue components with a single native simulation island', () => {
  const names = readdirSync(new URL('../src/survival/ui/', import.meta.url)).filter(file => file.endsWith('.vue'));
  assert.ok(names.length >= 10);
  for (const file of ['src/components/GameShell.vue', ...names.map(name => 'src/survival/ui/' + name)]) {
    const source = read(file);
    const parsed = parse(source, { filename: file });
    assert.deepEqual(parsed.errors, []);
    assert.equal(parsed.descriptor.scriptSetup.lang, 'ts');
    const compiled = compileScript(parsed.descriptor, { id: file, inlineTemplate: true });
    assert.ok(compiled.content.includes('setup('), file);
    assert.doesNotMatch(source, /@ts-nocheck|v-html/);
  }
  const island = read('src/survival/ui/NativeWorkspace.vue');
  assert.match(island, /id="wrapper" v-once/);
  assert.match(island, /id="outerSlider"/);
  assert.doesNotMatch(island, /display:\s*none/);
});

test('mobile viewport guard keeps Safari gestures outside the fixed game surface', () => {
  const source = read('src/game/mobile-viewport.ts');
  assert.match(source, /gesturestart/);
  assert.match(source, /touches\.length > 1/);
  assert.match(read('src/survival/render/camp-scene.ts'), /mode:P\.Scale\.NONE/);
});

test('Vue entry preserves the terminal body, native asset base and a single module startup', () => {
  assert.match(entry, /<base href="\/survival\/">/);
  assert.match(entry, /maximum-scale=1,user-scalable=no/);
  assert.match(entry, /<body id="survival-terminal">/);
  assert.match(entry, /<div id="app"><\/div>/);
  assert.match(entry, /<script type="module" src="\/src\/main\.ts"><\/script>/);
  assert.equal([...entry.matchAll(/<script\b/g)].length, 1);
  assert.doesNotMatch(entry, /vendor\/phaser\.min\.js/);
});
