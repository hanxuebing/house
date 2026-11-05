import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const original = read('public/survival/index.html');
const component = read('src/components/GameShell.vue');
const entry = read('index.html');
const normalize = text => text.trim().replaceAll('\r\n', '\n');
const body = original.match(/<body\b[^>]*>([\s\S]*?)<\/body>/)[1];
const template = component.match(/<template>([\s\S]*?)<\/template>/)[1];

test('Vue shell preserves every current game control, dialog, default and text node', () => {
  assert.equal(normalize(template), normalize(body));
  const ids = [...template.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(ids.length, new Set(ids).size, 'duplicate DOM IDs break native controls');
  for (const id of ['wrapper', 'content', 'outerSlider', 'main', 'header', 'scene-log-slot',
    'port-scene', 'native-workspace-body', 'port-api-key', 'resident-dialog', 'field-fire']) {
    assert.ok(ids.includes(id), `missing runtime integration point ${id}`);
  }
  assert.match(component, /<script setup lang="ts">/);
  assert.doesNotMatch(template, /\b(?:v-if|v-for|v-html|v-model)\b/, 'native-owned nodes must remain stable');
});

test('Vue entry retains stylesheet order, native relative asset base and terminal body identity', () => {
  const styles = text => [...text.matchAll(/<link\b[^>]*href="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(styles(entry), styles(original).map(href => `/survival/${href}`));
  assert.match(entry, /<base href="\/survival\/">/);
  assert.match(entry, /<body id="survival-terminal">/);
  assert.match(entry, /<div id="app"><\/div>/);
  assert.match(entry, /<script type="module" src="\/src\/main\.ts"><\/script>/);
  assert.equal([...entry.matchAll(/<script\b/g)].length, 1, 'runtime must be initialized exactly once by Vue');
  assert.doesNotMatch(entry, /vendor\/phaser\.min\.js/);
});
