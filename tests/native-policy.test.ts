import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { initializeNativeCore, type EventDefinition } from '@district17/survival-engine';
import { installNativePolicy } from '../src/survival/native-policy';
import { installEpilogueRecord } from '../src/survival/epilogue-record';
import { nativeRequired } from '../src/survival/native-controls';
import { createSurvivalController } from '../src/survival/controller';

test('the actual restart menu uses independent confirmation and never opens a workspace event', async () => {
  const window = new Window({ url: 'http://127.0.0.1:5173/' });
  window.document.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const name of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) window.eval(readFileSync(new URL('../public/survival/lib/' + name, import.meta.url), 'utf8'));
  const jquery = (window as unknown as { jQuery: JQueryStatic }).jQuery;
  const controller = createSurvivalController({ document: window.document as unknown as Document, autoTick: false, clock: () => 0 });
  const core = initializeNativeCore({ jquery, window: window as unknown as globalThis.Window, document: window.document as unknown as Document, onEventEnd: controller.synchronize });
  const restore = installNativePolicy(core, window.document as unknown as Document, () => controller.openDialog('restart'));
  let resets = 0;
  window.confirm = () => { throw Error('Restart must use the terminal-styled dialog'); };
  core.Engine.deleteSave = () => { resets++; };
  try {
    core.Engine.init();
    controller.connect(core, jquery);
    controller.confirmRestart();
    assert.equal(resets, 0, 'resetting requires an open confirmation first');
    const before = JSON.stringify(core.State);
    const menu = [...window.document.querySelectorAll('.menuBtn')].find(node => node.textContent === core.translate('restart.'));
    assert.ok(menu);
    jquery(menu as unknown as HTMLElement).trigger('click');
    assert.equal(resets, 0);
    assert.equal(controller.state.dialog, 'restart');
    assert.equal(controller.state.workspaceOpen, false);
    controller.closeDialog('restart');
    assert.equal(JSON.stringify(core.State), before);
    assert.equal(window.document.getElementById('event'), null);
    assert.equal(nativeRequired(core), false);
    jquery(menu as unknown as HTMLElement).trigger('click');
    const pending: EventDefinition = { title: 'Pending camp event', scenes: {
      start: { text: ['A visitor arrives.'], buttons: { leave: { text: 'Leave', nextScene: 'end' } } },
    } };
    core.Events.startEvent(pending);
    controller.synchronize();
    assert.equal(controller.state.dialog, 'restart');
    assert.equal(core.Events.activeEvent(), pending);
    controller.closeDialog('restart');
    assert.equal(core.Events.activeEvent(), pending);
    assert.equal(core.Engine.keyLock, true);
    jquery('#event #leave').trigger('click');
    assert.equal(controller.state.eventActive, false);
    jquery(menu as unknown as HTMLElement).trigger('click');
    controller.confirmRestart();
    assert.equal(resets, 1, 'only explicit confirmation calls the existing reset implementation');
    assert.equal(window.document.getElementById('event'), null);
    controller.confirmRestart();
    assert.equal(resets, 1, 'a repeated confirmation cannot reset twice');
  } finally { controller.dispose(); restore(); core.dispose(); await window.happyDOM.close(); }
});

for (const locale of ['zh-Hans', 'en'] as const) test(`the actual beacon epilogue in ${locale} shows the rescue before offering restart and scores`, async () => {
  const window = new Window({ url: 'http://127.0.0.1:5173/' });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const name of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) window.eval(readFileSync(new URL('../public/survival/lib/' + name, import.meta.url), 'utf8'));
  const jquery = (window as unknown as { jQuery: JQueryStatic }).jQuery;
  jquery.fx.off = true;
  const core = initializeNativeCore({ jquery, window: window as unknown as globalThis.Window, document: doc, locale });
  const controller = createSurvivalController({ document: doc, autoTick: false, clock: () => 0 });
  const restore = installNativePolicy(core, doc, () => controller.openDialog('restart'), locale);
  const tasks: Array<{ delay: number; run(): void }> = [];
  window.setTimeout = ((run: () => void, delay: number) => { tasks.push({ delay, run }); return tasks.length; }) as typeof window.setTimeout;
  let resets = 0;
  try {
    core.Engine.init({ state: { stores: { 'fleet beacon': 1 }, linCen: { affinity: 6 } } });
    controller.connect(core, jquery);
    core.Engine.GAME_OVER = true;
    core.Engine.deleteSave = () => { resets++; };
    const saved = JSON.stringify(core.State);
    const ending = core.Space.showExpansionEnding();
    const runAt = async (delay: number) => {
      const task = tasks.find(task => task.delay === delay);
      assert.ok(task); task.run();
      await new Promise(resolve => setTimeout(resolve, 0));
    };
    await runAt(2000);
    await runAt(7000);
    await runAt(14000);
    assert.match(doc.querySelector('.outroContainer')!.textContent!, locale === 'zh-Hans' ? /舱内的空气一点点耗尽/ : /The air in the cabin is running out/);
    assert.match(doc.querySelector('.outroContainer')!.textContent!, locale === 'zh-Hans' ? /铁桶炉.*笑出了声/ : /barrel stove.*laughed/);
    assert.equal(doc.querySelectorAll('.orbital-epilogue-art').length, 3);
    assert.equal(doc.getElementById('outro-restart'), null, 'the restart waits for the final description');
    await runAt(17000);
    const button = doc.getElementById('outro-restart')!;
    assert.ok(button);
    const finalProse = button.previousElementSibling!.textContent!;
    assert.match(finalProse, locale === 'zh-Hans'
      ? /小时候.*林岑.*晚归的人.*这只救生舱很冷。.*舷窗边缘慢慢暗下去.*我睁开眼.*太空国土防卫军.*轨道避难信标/
      : /When I was a child.*Lin Cen.*came home late.*This capsule is cold\..*The edges of the window go dark.*I open my eyes.*Space Homeland Defense Force.*orbital refuge beacon/i);
    assert.match(finalProse, locale === 'zh-Hans'
      ? /ASI接管了中央军.*朝彼此开火.*检修.*断开了连接.*呼叫轨道避难船队.*太空国土防卫军还有几艘船幸存.*药品和净水物资.*把人从ASI手里救出来.*有人还在等我回信。”.*我给你留着照片上那个位置/
      : /the ASI took over the Central Military.*firing on each other.*maintenance.*disconnected.*calling the orbital refuge fleet.*a few Space Homeland Defense Force ships survived.*medicine and water purification supplies.*get people out from under the ASI.*Someone’s waiting to hear from me\.”.*saving you that spot in the picture/);
    assert.doesNotMatch(doc.querySelector('.outroContainer')!.textContent!, /虫洞|另一个地球|星光弯成|wormhole|another Earth|starlight bends/i);
    assert.equal(button.textContent, locale === 'zh-Hans' ? '重燃炉火' : 'Rekindle the fire');
    assert.equal(doc.querySelectorAll('.outroContainer .outro').length, 4, 'expanded prose keeps the four timed native scenes');
    const art = [...doc.querySelectorAll<HTMLImageElement>('.orbital-epilogue-art')];
    assert.deepEqual(art.map(image => image.src.split('/').at(-1)), ['approach-instant.webp', 'fleet.webp', 'air.webp', 'blackout-instant.webp', 'rescue.webp', 'resolve-instant.webp', 'radio-reply.webp']);
    assert.ok(art.every(image => image.alt && !image.alt.includes('{term:')));
    art[0].dispatchEvent(new window.Event('error') as unknown as Event);
    assert.match(doc.querySelector('.orbital-epilogue-captions')!.textContent!, locale === 'zh-Hans' ? /拍立得/ : /instant print/);
    assert.doesNotMatch(doc.querySelector('.outroContainer')!.textContent!, /the beacon pulses gently|the capsule is cold./);
    assert.equal(doc.querySelectorAll('#outro-restart').length, 1);
    button.click();
    assert.equal(controller.state.dialog, 'restart');
    assert.equal(resets, 0);
    await Promise.resolve();
    assert.equal(doc.querySelector('.epilogue-record')?.textContent, locale === 'zh-Hans'
      ? 'Lemarchand已记录本次数据...' : 'Lemarchand has recorded this run’s data...');
    controller.closeDialog('restart');
    assert.equal(JSON.stringify(core.State), saved, 'cancelling keeps the epilogue and progress');
    button.click(); controller.confirmRestart();
    assert.equal(resets, 1);
    await runAt(19500);
    assert.ok(doc.getElementById('wait-btn'), 'the original route to the score screen is retained');
    jquery('#wait-btn').trigger('click');
    await runAt(3000);
    await ending;
    assert.equal(doc.querySelector('.outroContainer'), null);
    button.click();
    assert.equal(controller.state.dialog, null, 'detached epilogue actions no longer respond');
    core.$SM.set('game.spaceShip.hull', 1);
    core.$SM.set('previous.score', 550);
    core.Space.showEndingOptions();
    const scores = doc.querySelector('.centerCont')!;
    const restart = scores.querySelector<HTMLElement>('[data-ending-action="restart"]')!;
    assert.equal(scores.querySelectorAll('.endGame').length, 3);
    assert.match(scores.textContent!, locale === 'zh-Hans' ? /游戏得分: \d+总分: \d+/ : /Run score: \d+Total score: \d+/);
    assert.equal(scores.lastElementChild, restart, 'restart ends the score screen');
    restart.click();
    assert.equal(controller.state.dialog, 'restart');
    controller.closeDialog('restart');
    tasks.length = 0;
    core.State.linCen = { affinity: 5 };
    const ordinaryEnding = core.Space.showExpansionEnding();
    await runAt(2000);
    await runAt(7000);
    await runAt(14000);
    await runAt(17000);
    assert.equal(doc.querySelectorAll('.outroContainer .outro').length, 4);
    assert.equal(doc.querySelectorAll('.orbital-epilogue-art').length, 0);
    await runAt(19500);
    jquery('#wait-btn').trigger('click');
    await runAt(3000);
    await ordinaryEnding;
  } finally { controller.dispose(); restore(); core.dispose(); await window.happyDOM.close(); }
});

test('epilogue records after a minute in view or when restarting, and removes the notice after five seconds', async () => {
  const window = new Window();
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div class="outroContainer"><div class="outro">Final scene</div><button>Restart</button></div><dialog id="restart-dialog"></dialog>';
  const scene = doc.querySelector('.outro')!;
  const restart = doc.querySelector('button')!;
  const dialog = doc.querySelector('dialog')!;
  let intersect: (isIntersecting: boolean) => void = () => {};
  let hidden = false;
  Object.defineProperty(doc, 'hidden', { get: () => hidden });
  Reflect.set(window, 'IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) {
      intersect = isIntersecting => callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    observe(target: Element) { assert.equal(target, scene); }
    disconnect() {}
  });
  const timers = new Map<number, { delay: number; run(): void }>();
  let timerId = 0;
  Reflect.set(window, 'setTimeout', (run: () => void, delay: number) => { timers.set(++timerId, { delay, run }); return timerId; });
  Reflect.set(window, 'clearTimeout', (id: number) => timers.delete(id));
  const expire = (delay: number) => {
    const entry = [...timers].find(([, timer]) => timer.delay === delay);
    assert.ok(entry);
    timers.delete(entry[0]);
    entry[1].run();
  };
  const notice = () => doc.querySelector<HTMLElement>('.epilogue-record');
  restart.addEventListener('click', () => dialog.showModal());
  const dispose = installEpilogueRecord(scene, restart, 'zh-Hans', () => false);
  try {
    assert.equal(timers.size, 0);
    intersect(true);
    hidden = true;
    window.document.dispatchEvent(new window.Event('visibilitychange'));
    assert.equal(timers.size, 0);
    hidden = false;
    window.document.dispatchEvent(new window.Event('visibilitychange'));
    intersect(false);
    assert.equal(timers.size, 0);
    intersect(true);
    expire(60_000);
    assert.equal(notice()?.textContent, 'Lemarchand已记录本次数据...');
    assert.equal(notice()?.querySelector('em')?.textContent, 'Lemarchand');
    assert.equal(notice()?.querySelector<HTMLElement>('.sequential-dots')?.dataset.motion, 'false');
    assert.equal(dialog.open, false);
    expire(5_000);
    assert.equal(notice(), null);
    intersect(true);
    assert.equal(timers.size, 0, 'the automatic notice only appears once');
    restart.click();
    await Promise.resolve();
    assert.equal(notice()?.parentElement, dialog);
    dialog.close();
    dialog.dispatchEvent(new window.Event('close') as unknown as Event);
    assert.equal(notice()?.parentElement, scene.parentElement);
    expire(5_000);
    assert.equal(notice(), null);
    restart.click();
    dispose();
    await Promise.resolve();
    assert.equal(notice(), null);
    assert.equal(timers.size, 0);
  } finally { dispose(); await window.happyDOM.close(); }
});

test('camp hover learns Lin Cen’s name when her introduction is shown and keeps it without a reply', async () => {
  const window = new Window({ url: 'http://127.0.0.1:5173/' });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const name of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) window.eval(readFileSync(new URL('../public/survival/lib/' + name, import.meta.url), 'utf8'));
  const jquery = (window as unknown as { jQuery: JQueryStatic }).jQuery;
  jquery.fx.off = true;
  const controller = createSurvivalController({ document: doc, autoTick: false, clock: () => 0 });
  const core = initializeNativeCore({ jquery, window: window as unknown as globalThis.Window, document: doc });
  const restore = installNativePolicy(core, doc, () => controller.openDialog('restart'));
  try {
    core.Engine.init({ state: { features: { location: { room: true } }, game: { builder: { level: 4 }, population: 3 }, linCen: {
      affinity: 3, answers: { cup: 0, hinge: 0, window: 1 },
    } } });
    controller.connect(core, jquery);
    assert.equal(controller.snapshot().linCenKnown, false);
    controller.openLinCen();
    assert.equal(controller.state.linCen.view?.id, 'workbench');
    assert.equal(controller.state.linCen.view?.speaker, 'person.firesideWoman');
    controller.answerLinCen(2);
    assert.equal(controller.snapshot().linCenKnown, false);
    controller.continueLinCen();
    assert.equal(controller.state.linCen.view?.id, 'name');
    assert.equal(controller.state.linCen.view?.speaker, 'person.linCen');
    assert.equal(controller.snapshot().linCenKnown, true);
    controller.closeDialog('linCen');
    const saved = JSON.parse(window.localStorage.getItem('district17-survival-state-v1')!);
    assert.deepEqual(saved.linCen, {
      affinity: 4, answers: { cup: 0, hinge: 0, window: 1, workbench: 2 }, scoreByAnswers: true, nameRevealed: true,
    });
    controller.synchronize();
    assert.equal(controller.snapshot().linCenKnown, true);
    controller.openLinCen();
    assert.equal(controller.state.linCen.view?.id, 'name');
    assert.equal(controller.state.linCen.view?.response, undefined);
  } finally { controller.dispose(); restore(); core.dispose(); await window.happyDOM.close(); }
});

test('native camp events take precedence and Lin Cen resumes the exact question or reply', async () => {
  const window = new Window({ url: 'http://127.0.0.1:5173/' });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const name of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) window.eval(readFileSync(new URL('../public/survival/lib/' + name, import.meta.url), 'utf8'));
  const jquery = (window as unknown as { jQuery: JQueryStatic }).jQuery;
  jquery.fx.off = true;
  const controller = createSurvivalController({ document: doc, autoTick: false, clock: () => 0 });
  const core = initializeNativeCore({ jquery, window: window as unknown as globalThis.Window, document: doc, onEventEnd: controller.synchronize });
  const restore = installNativePolicy(core, doc, () => controller.openDialog('restart'));
  const event: EventDefinition = {
    title: 'Camp event', isAvailable: () => true,
    scenes: { start: { text: ['A visitor arrives.'], buttons: { leave: { text: 'Leave', nextScene: 'end' } } } },
  };
  try {
    core.Engine.init({ state: { features: { location: { room: true } }, game: { builder: { level: 4 }, population: 3 }, linCen: {
      affinity: 3, answers: { cup: 0, hinge: 0, window: 1, workbench: 0, name: 2, lamp: 0 },
    } } });
    controller.connect(core, jquery);
    assert.equal(controller.snapshot().linCenKnown, true, 'legacy saves use the saved introduction answer');
    controller.openLinCen();
    assert.equal(controller.state.linCen.view?.id, 'shifts');
    assert.equal(controller.state.dialog, 'linCen');
    assert.equal(!!core.Engine.keyLock, false, 'Lin Cen leaves the native lock to the game');
    const question = controller.state.linCen.view;
    core.Events.startEvent(event);
    assert.equal(controller.answerLinCen(1), false);
    controller.synchronize();
    assert.equal(controller.state.dialog, 'linCen');
    assert.equal(controller.state.linCen.view, question);
    assert.equal(controller.state.eventActive, true);
    assert.equal(core.Engine.keyLock, true);
    assert.equal(doc.querySelector('#event .eventTitle')?.textContent, 'Camp event');
    assert.equal(controller.openLinCen(), false);
    jquery('#event #leave').trigger('click');
    assert.equal(controller.state.eventActive, false);
    assert.equal(core.Engine.keyLock, false);
    assert.equal(controller.answerLinCen(1), 'affinity-gained');
    assert.equal(controller.answerLinCen(1), false);
    assert.equal(core.State.stores?.['cured meat'], 1);
    const saved = JSON.parse(window.localStorage.getItem('district17-survival-state-v1')!);
    assert.equal(saved.stores['cured meat'], 1);
    assert.equal(saved.linCen.affinity, 4);
    assert.equal(saved.linCen.answers.shifts, 1);
    const reply = controller.state.linCen.view;
    core.Events.startEvent(event);
    controller.synchronize();
    assert.equal(controller.continueLinCen(), false);
    jquery('#event #leave').trigger('click');
    assert.equal(controller.state.linCen.view, reply);
    assert.equal(controller.state.linCen.view?.response, 1);
    assert.equal(controller.state.linCen.view?.gift?.item, 'cured meat');
    controller.continueLinCen();
    assert.equal(controller.state.linCen.view?.id, 'static');
  } finally { controller.dispose(); restore(); core.dispose(); await window.happyDOM.close(); }
});
