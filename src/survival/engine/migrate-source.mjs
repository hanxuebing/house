/** Deterministic one-time source migration. Preserves MPL notices and all active catalog entries. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const out = path.dirname(fileURLToPath(import.meta.url));
const source = 'D:/personal/house/public/survival';
const read = name => fs.readFileSync(path.join(source, name), 'utf8');
for (const [name, file] of [['baseTranslations', 'lang/zh_cn/strings.js'], ['storyTranslations', 'adaptation/story-translation.js']]) {
  const text = read(file);
  const json = JSON.parse(text.slice(text.indexOf('_.setTranslation(') + 17).trim().replace(/\);\s*$/, ''));
  fs.writeFileSync(path.join(out, name === 'baseTranslations' ? 'translations.ts' : 'story.tmp'), `export const ${name}: Record<string, string> = ${JSON.stringify(json, null, 2)};\n`);
}
fs.appendFileSync(path.join(out, 'translations.ts'), fs.readFileSync(path.join(out, 'story.tmp')));
fs.unlinkSync(path.join(out, 'story.tmp'));

const files = ['lib/base64.js', 'script/Button.js', 'script/audioLibrary.js', 'script/audio.js', 'script/engine.js', 'script/state_manager.js', 'script/header.js', 'script/notifications.js', 'script/events.js', 'script/room.js', 'script/outside.js', 'script/world.js', 'script/path.js', 'script/ship.js', 'script/space.js', 'script/fabricator.js', 'script/prestige.js', 'script/scoring.js', 'script/events/global.js', 'script/events/room.js', 'script/events/outside.js', 'script/events/encounters.js', 'script/events/setpieces.js', 'script/events/executioner.js'];
let merged = files.map(file => {
  let text = read(file);
  if (file === 'script/engine.js') {
    text = text.replace('(function() {', '').replace('var Engine = window.Engine = {', 'var Engine = {');
    text = text.replace(/\n\}\)\(\);\s*\nfunction inView/, '\nfunction inView');
    text = text.replace(/\$\(function\(\)\s*\{\s*Engine\.init\(\);\s*\}\);\s*$/, '');
    text = text.replaceAll('window.State', 'State').replace(/window\.location = ([^;]+);/g, 'window.location.href = $1;').replace('swipeElement =', 'const swipeElement =');
  }
  if (file === 'script/events/executioner.js') text = text.replace('Enemies = window.Enemies ?? {};', 'const Enemies = {Executioner: {} as Record<string, EventScene>};');
  if (file === 'script/state_manager.js') {
    text = text.replace("eval('('+fullPath+') = value');", 'writeStatePath(State, stateName, value);')
      .replace("eval('('+fullPath+') = 0');", 'writeStatePath(State, stateName, 0);')
      .replace("eval('whichState = ('+fullPath+')');", 'whichState = readStatePath(State, stateName);')
      .replace("return eval('('+$SM.buildPath(stateName)+')');", 'return readStatePath(State, stateName);')
      .replace("eval('(delete '+whichState+')');", 'removeStatePath(State, stateName);');
    text = text.replace(/createState: function\(stateName, value\) \{[\s\S]*?\n\t\},/, 'createState: function(stateName, value) {\n writeStatePath(State, stateName, value);\n return State;\n },');
  }
  return `\n// ── Original MPL-2.0 source: ${file} ──\n${text}`;
}).join('\n');

// TypeScript optional parameters preserve the JavaScript call contract, including
// callbacks intentionally invoked without options and native Button constructors.
const parsed = ts.createSourceFile('core.ts', merged, ts.ScriptTarget.Latest, true);
const systems = new Map();
const mutations = new Map();
function collect(node) {
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isObjectLiteralExpression(node.initializer)) systems.set(node.name.text, node.initializer);
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left) && ts.isIdentifier(node.left.expression)) {
    const owner = node.left.expression.text;
    if (!mutations.has(owner)) mutations.set(owner, new Set());
    mutations.get(owner).add(node.left.name.text);
  }
  if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
    const owner = node.expression.text;
    if (!mutations.has(owner)) mutations.set(owner, new Set());
    mutations.get(owner).add(node.name.text);
  }
  ts.forEachChild(node, collect);
}
collect(parsed);
const transformer = context => root => {
  function visit(node) {
    if (ts.isParameter(node) && !node.dotDotDotToken && !node.initializer && !node.questionToken && ts.isIdentifier(node.name) && node.name.text !== 'this') {
      return ts.factory.updateParameterDeclaration(node, node.modifiers, node.dotDotDotToken, node.name, ts.factory.createToken(ts.SyntaxKind.QuestionToken), node.type, node.initializer);
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isObjectLiteralExpression(node.initializer) && systems.get(node.name.text) === node.initializer) {
      const object = node.initializer;
      const existing = new Set(object.properties.map(p => p.name?.getText(parsed).replace(/^['"]|['"]$/g, '')));
      const added = [...(mutations.get(node.name.text) ?? [])].filter(k => !existing.has(k));
      const extras = added.map(k => ts.factory.createPropertyAssignment(k, ts.factory.createIdentifier('undefined')));
      const updated = ts.factory.updateObjectLiteralExpression(object, [...extras, ...object.properties]);
      return ts.factory.updateVariableDeclaration(node, node.name, node.exclamationToken, node.type, ts.visitEachChild(updated, visit, context));
    }
    return ts.visitEachChild(node, visit, context);
  }
  return ts.visitNode(root, visit);
};
const transformed = ts.transform(parsed, [transformer]);
const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });
merged = printer.printFile(transformed.transformed[0]);
merged = merged.replace('Button: function (options?) {', 'Button: function (options?: ButtonOptions) {');
merged = merged.replace(/return el;\n    \},\n    saveCooldown/, 'return el;\n    } as unknown as NativeButtonConstructor,\n    saveCooldown');
merged = merged.replace('var c = c1 = c2 = 0;', 'var c = 0, c1 = 0, c2 = 0, c3 = 0;');
merged = merged.replace('whichState == {}', 'whichState === emptyObjectSentinel');
transformed.dispose();

const prefix = `/**\n * A Dark Room full native simulation, adapted for District 17.\n * MPL-2.0. Upstream: 1fada4620b6c66bd07bf15a3f1eb8223df8bc1d7.\n * Generated once from the pinned active sources; all gameplay executes as checked\n * TypeScript in this factory. The separate package isolates legacy null/arity\n * compatibility options from the strict Vue application. No DOM-ready side effect.\n */\nimport type { NativeRuntime, NativeState, ButtonOptions, EventScene } from './types.js';\nimport { createTranslator } from './translation.js';\nimport {readStatePath,writeStatePath,removeStatePath} from './state-path.js';\n\nexport interface InitializeNativeOptions { jquery: JQueryStatic; window?: Window; document?: Document; }\ninterface DispatchTopic { publish(value: unknown): void; subscribe(callback: (value: unknown) => void): void; unsubscribe(callback: (value: unknown) => void): void; }\ninterface SurvivalJQuery extends JQueryStatic { Dispatch(id: string): DispatchTopic; }\ninterface NativeButtonConstructor { new(options?:ButtonOptions):JQuery; (options?:ButtonOptions):JQuery; }\ninterface AudioWindow extends Window { AudioContext: typeof AudioContext; webkitAudioContext?: typeof AudioContext; ga?: (...args: string[])=>void; }\n\nexport function initializeNativeCore(options: InitializeNativeOptions): NativeRuntime {\n const window = (options.window ?? globalThis.window) as AudioWindow;\n const document = options.document ?? window.document;\n const location = window.location, navigator = window.navigator, localStorage = window.localStorage;\n const ga=window.ga, emptyObjectSentinel={};\n const $ = options.jquery as SurvivalJQuery, jQuery = $;\n const _ = createTranslator();\n const oldIE = false, lang = 'zh_cn';\n const langs = undefined;\n let State: NativeState = {};\n const timeouts = new Set<number>(), intervals = new Set<number>();\n const setTimeout = (handler: () => void, timeout?: number) => { let id=0; id=window.setTimeout(()=>{timeouts.delete(id);handler();},timeout);timeouts.add(id);return id; };\n const setInterval = (handler: () => void, timeout?: number) => {const id=window.setInterval(handler,timeout);intervals.add(id);return id;};\n const clearTimeout = (id?: number) => {window.clearTimeout(id);timeouts.delete(id);};\n const clearInterval = (id?: number) => {window.clearInterval(id);intervals.delete(id);};\n`;
const suffix = `\n let disposed=false;\n return {Engine,Room,Outside,World,Path,Ship,Space,Fabricator,Events,Notifications,Button,$SM,AudioEngine,\n get State(){return State;}, translate:_,replaceState(next){State=next;},\n dispose(){if(disposed)return;disposed=true;for(const id of timeouts)window.clearTimeout(id);for(const id of intervals)window.clearInterval(id);timeouts.clear();intervals.clear(); $('body').off('keydown',Engine.keyDown).off('keyup',Engine.keyUp); $('#outerSlider').off('swipeleft',Engine.swipeLeft).off('swiperight',Engine.swipeRight).off('swipeup',Engine.swipeUp).off('swipedown',Engine.swipeDown);}\n };\n}\n`;
fs.writeFileSync(path.join(out, 'index.ts'), prefix + merged + suffix);
fs.copyFileSync(path.join(source, 'LICENSE.md'), path.join(out, 'LICENSE.md'));
fs.writeFileSync(path.join(out, 'source-receipt.json'), JSON.stringify({upstream:'1fada4620b6c66bd07bf15a3f1eb8223df8bc1d7',files,autoReady:false,notes:['Original save keys and numeric constants retained','State-path eval replaced by local path traversal','Optional TypeScript parameters preserve JavaScript omitted-argument contract','Implicit Enemies and swipeElement declarations made explicit']},null,2));
console.log('Migrated', files.length, 'active native files.');
