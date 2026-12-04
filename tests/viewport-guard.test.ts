import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { installViewportZoomGuard } from '../src/game/viewport-guard';

test('viewport zoom guard blocks pinch and gesture zoom while allowing single-finger touch', () => {
  const win = new Window();
  try {
    const doc = win.document as unknown as Document;
    const dispose = installViewportZoomGuard(doc);

    const dispatchTouch = (type: 'touchstart' | 'touchmove', touchCount: number) => {
      const event = new win.Event(type, { cancelable: true }) as unknown as TouchEvent;
      Object.defineProperty(event, 'touches', { value: Array.from({ length: touchCount }, () => ({})) });
      doc.dispatchEvent(event);
      return event.defaultPrevented;
    };

    const dispatchGesture = (type: 'gesturestart' | 'gesturechange' | 'gestureend') => {
      const event = new win.Event(type, { cancelable: true }) as unknown as Event;
      doc.dispatchEvent(event);
      return event.defaultPrevented;
    };

    assert.equal(dispatchTouch('touchstart', 1), false, 'single-finger touchstart stays allowed');
    assert.equal(dispatchTouch('touchmove', 1), false, 'single-finger touchmove stays allowed');
    assert.equal(dispatchTouch('touchstart', 2), true, 'multi-touch touchstart is prevented');
    assert.equal(dispatchTouch('touchmove', 2), true, 'multi-touch touchmove is prevented');
    assert.equal(dispatchGesture('gesturestart'), true, 'gesturestart is prevented');
    assert.equal(dispatchGesture('gesturechange'), true, 'gesturechange is prevented');
    assert.equal(dispatchGesture('gestureend'), true, 'gestureend is prevented');

    dispose();

    assert.equal(dispatchTouch('touchstart', 2), false, 'cleanup removes touchstart listener');
    assert.equal(dispatchTouch('touchmove', 2), false, 'cleanup removes touchmove listener');
    assert.equal(dispatchGesture('gesturestart'), false, 'cleanup removes gesturestart listener');
  } finally {
    win.close();
  }
});
