import test from 'node:test';
import assert from 'node:assert/strict';
import { watchSheetDrag } from '../src/sheet-gesture.js';

function fixture({ expanded = false, scrollTop = 0, handle = false } = {}) {
  const sheet = new EventTarget();
  const changes = [];
  let pull = null;
  sheet.closest = selector => handle && selector === '.sheetBar';
  sheet.setAttribute = () => { sheet.moving = true; };
  sheet.removeAttribute = () => { sheet.moving = false; };
  sheet.style = {
    setProperty(key, value) { assert.equal(key, '--pull'); pull = value; },
    removeProperty() { pull = null; },
  };
  const stop = watchSheetDrag(sheet, { scrollTop }, expanded, state => changes.push(state));
  function fire(type, y, { x = 0, time = 150, fingers = 1, cancelable = true } = {}) {
    const event = new Event(type, { cancelable });
    Object.defineProperty(event, 'timeStamp', { value: time });
    event.touches = Array(fingers).fill({ clientX: x, clientY: y });
    sheet.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return {
    changes, stop, sheet, pull: () => pull,
    start: () => fire('touchstart', 0, { time: 0 }),
    move: (dy, options) => fire('touchmove', dy, options),
    end: (time = 300) => fire('touchend', 0, { fingers: 0, time }),
    cancel: () => fire('touchcancel', 0),
  };
}

test('dragging a preview up expands it and dragging down dismisses it', () => {
  const f = fixture();
  for (const dy of [-90, 90]) {
    f.start();
    assert.ok(f.move(dy));
    assert.equal(f.pull(), dy + 'px');
    assert.ok(f.end());
    assert.equal(f.pull(), null);
    assert.equal(f.sheet.moving, false);
  }
  assert.deepEqual(f.changes, ['full', 'closed']);
});

test('scrolling an article is native except for a downward pull from the top or handle', () => {
  for (const [scrollTop, handle, dy, claimed] of [
    [0, false, -80, false], [0, false, 80, true],
    [30, false, -80, false], [30, false, 80, false], [30, true, 80, true],
  ]) {
    const f = fixture({ expanded: true, scrollTop, handle });
    f.start();
    assert.equal(f.move(dy), claimed);
    f.end();
    assert.deepEqual(f.changes, claimed ? ['closed'] : []);
  }
});

test('a short flick works but taps, slow nudges and sideways swipes do not change mode', () => {
  const f = fixture();
  f.start();
  assert.equal(f.move(4), false);
  assert.equal(f.end(), false);
  f.start();
  assert.equal(f.move(12, { x: 25 }), false);
  assert.equal(f.move(100), false);
  f.end();
  f.start();
  f.move(-28);
  f.end(150);
  assert.deepEqual(f.changes, []);
  f.start();
  f.move(-28, { time: 30 });
  f.end(45);
  assert.deepEqual(f.changes, ['full']);
});

test('pinching, cancellation, browser takeover and unmounting reset the drag', () => {
  for (const interrupt of [
    f => f.move(90, { fingers: 2 }), f => f.cancel(),
    f => f.move(90, { cancelable: false }), f => f.stop(),
  ]) {
    const f = fixture();
    f.start();
    f.move(75);
    interrupt(f);
    assert.equal(f.sheet.moving, false);
    assert.equal(f.pull(), null);
    assert.equal(f.end(), false);
    assert.deepEqual(f.changes, []);
    f.stop();
    f.start();
    assert.equal(f.move(90), false);
  }
});
