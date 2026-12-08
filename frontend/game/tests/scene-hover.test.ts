import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { defaultHover, installSceneHover } from '../src/survival/scene-hover';

function fixture() {
  const window = new Window({ url: 'http://127.0.0.1:5173/' });
  const document = window.document;
  document.body.innerHTML = '<div id="port-scene"><canvas></canvas></div><p id="resident-hover" role="tooltip" hidden></p>';
  const host = document.getElementById('port-scene')!;
  const tooltip = document.getElementById('resident-hover')!;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
  Object.defineProperty(tooltip, 'getBoundingClientRect', { configurable: true, value: () => ({ x: 0, y: 0, left: 0, top: 0, right: 240, bottom: 72, width: 240, height: 72 }) });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  const hover = installSceneHover(host as unknown as HTMLElement, tooltip as unknown as HTMLElement);
  const point = (x = 120, y = 180, pointerType = 'mouse') => host.dispatchEvent(new window.PointerEvent('pointermove', { clientX: x, clientY: y, pointerType, bubbles: true }));
  const close = async () => {
    hover.destroy();
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else Reflect.deleteProperty(globalThis, 'document');
    await window.happyDOM.close();
  };
  return { window, host, tooltip, hover, point, close };
}

test('scene text appears by a hovered object, follows the pointer and stays inside the viewport', async () => {
  const f = fixture();
  try {
    assert.equal(f.tooltip.hidden, true);
    assert.equal(f.tooltip.textContent, '');
    defaultHover('死去的同伴已找到栖身之所，安息吧...');
    assert.equal(f.tooltip.hidden, true, 'a hover without a known scene pointer cannot create a detached screen-corner tooltip');
    f.point();
    defaultHover('死去的同伴已找到栖身之所，安息吧...');
    assert.equal(f.tooltip.hidden, false);
    assert.equal(f.tooltip.textContent, '死去的同伴已找到栖身之所，安息吧...');
    const left = parseFloat(f.tooltip.style.left), top = parseFloat(f.tooltip.style.top);
    assert.ok(left > 120 && left < 170, 'the tooltip has a modest gap from the current pointer');
    assert.ok(top >= 0 && top < 180, 'prefer placing observations above the current pointer');
    f.point(1018, 760);
    const edgeLeft = parseFloat(f.tooltip.style.left), edgeTop = parseFloat(f.tooltip.style.top);
    assert.ok(edgeLeft >= 0 && edgeLeft + 240 <= 1024);
    assert.ok(edgeTop >= 0 && edgeTop + 72 <= 768);
    assert.ok(edgeLeft < 1018, 'the horizontal placement flips near the right edge');
    defaultHover('');
    assert.equal(f.tooltip.hidden, true);
    assert.equal(f.tooltip.textContent, '');
  } finally { await f.close(); }
});

test('scene exit, cancellation and page interruptions remove the observation text', async () => {
  const f = fixture();
  try {
    const show = () => { f.point(); defaultHover('火边的女人 · 呼吸平稳'); assert.equal(f.tooltip.hidden, false); };
    for (const event of ['pointerleave', 'pointercancel']) {
      show(); f.host.dispatchEvent(new f.window.PointerEvent(event, { pointerType: 'mouse' }));
      assert.equal(f.tooltip.hidden, true, event);
      assert.equal(f.tooltip.textContent, '', event);
    }
    show(); f.point(120, 180, 'touch'); assert.equal(f.tooltip.hidden, true, 'touch does not leave a mouse observation behind');
    for (const event of ['blur', 'scroll', 'resize']) {
      show(); f.window.dispatchEvent(new f.window.Event(event));
      assert.equal(f.tooltip.hidden, true, event);
      assert.equal(f.tooltip.textContent, '', event);
    }
    show(); f.hover.hide();
    assert.equal(f.tooltip.hidden, true);
    show(); f.hover.destroy();
    assert.equal(f.tooltip.hidden, true);
    const position = f.tooltip.style.cssText;
    f.point(500, 300);
    assert.equal(f.tooltip.style.cssText, position, 'unmounted observation listeners do not keep repositioning the node');
  } finally { await f.close(); }
});
