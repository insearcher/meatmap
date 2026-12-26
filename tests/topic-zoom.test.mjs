import test from 'node:test';
import assert from 'node:assert/strict';
import { projectViewport, topicsViewport, anchoredViewport, changedTopics, leavingCards, zoomDirection, zoomHit, zoomPoint } from '../src/topic-zoom.js';

const card = (id, x, y) => ({ id, position: { x, y }, width: 186, height: 102 });
const bounds = { width: 712, height: 400 };
const viewport = { x: 50, y: 30, zoom: 1 };
const nodes = [card('a', 213, 30), card('b', 213, 208), card('hidden', 850, 119)];

test('a large inline graph focuses the chosen row below the toolbar without shifting a readable fit', () => {
  const rows = Array.from({ length: 60 }, (_, i) => card('d' + i, 0, i * 145));
  const small = { x: 0, y: 0, zoom: 0.04 };
  const size = { width: 390, height: 330 };
  for (const n of [rows[0], rows[20], rows.at(-1)]) {
    const camera = projectViewport(rows, n.id, size, small, true, 42);
    const top = camera.y + n.position.y * camera.zoom;
    assert.ok(camera.zoom >= 0.61);
    assert.ok(top >= 42 && top + n.height * camera.zoom <= 42 + size.height);
    assert.equal(projectViewport(rows, n.id, size, viewport, true, 42), viewport);
  }
});

test('only the changing branch animates, including the cover when its ID survives', () => {
  const folded = {
    groups: new Map([['a', ['c', 'd']], ['b', ['e', 'f']]]),
    ids: new Set(['a', 'b', 'other']),
  };
  const open = { groups: new Map([['b', ['e', 'f']]]), ids: new Set(['a', 'b', 'c', 'd', 'other']) };
  for (const [before, after] of [[folded, open], [open, folded]]) {
    assert.deepEqual(changedTopics(before, after), new Set(['a', 'c', 'd']));
  }
  assert.equal(changedTopics(open, open).size, 0);
  assert.equal(changedTopics(folded, { groups: new Map(), ids: new Set(['other']) }).size, 0);
});

test('departing faces use the last visible zoom and never include offscreen or unrelated cards', () => {
  const camera = { x: -340, y: -50, zoom: 1.5 };
  const cards = leavingCards(nodes, new Set(['a', 'hidden']), camera, bounds);
  assert.deepEqual(cards.map(({ id, left, top, zoom }) => [id, left, top, zoom]), [['a', -20.5, -5, 1.5]]);
});

test('a zoom has separate thresholds for opening and closing, and panning does neither', () => {
  assert.equal(zoomDirection(0.7, 0.81), 0);
  assert.equal(zoomDirection(0.81, 0.9), 1);
  assert.equal(zoomDirection(1.05, 1.26), 1);
  assert.equal(zoomDirection(1.26, 1.26), 0);
  assert.equal(zoomDirection(1, 0.71), 0);
  assert.equal(zoomDirection(0.71, 0.5), -1);
});

test('pinch midpoint and wheel coordinates select the same card inside an offset panel', () => {
  const rect = { left: 70, top: 125 };
  const wheel = zoomPoint({ clientX: 440, clientY: 400 }, rect);
  const fingers = [{ clientX: 390, clientY: 360 }, { clientX: 490, clientY: 440 }];
  assert.deepEqual(zoomPoint({ touches: fingers }, rect), wheel);
  assert.equal(zoomPoint({ touches: fingers.slice(0, 1) }, rect), null);
  assert.deepEqual(zoomHit(nodes, viewport, bounds, wheel), { id: 'b', x: 370, y: 275, dx: 14, dy: -14 });
  assert.equal(zoomHit(nodes, viewport, bounds, { x: 356, y: 200 }), undefined);
  assert.equal(zoomHit(nodes, viewport, bounds, null, 'b').id, 'b');
  assert.equal(zoomHit(nodes.slice(2), viewport, bounds), undefined);
});

test('the first revealed card stays under the cursor after relayout, including near a screen edge', () => {
  const node = card('first', 1800, 490);
  for (const width of [320, 390, 712, 1100]) {
    const size = { width, height: 209 };
    const hit = { x: width / 2, y: 94, dx: -21, dy: 8 };
    const v = anchoredViewport(node, hit, 1.05, size);
    assert.ok(Math.abs(v.x + (1800 + 93 + hit.dx) * v.zoom - hit.x) < 0.01);
    assert.ok(Math.abs(v.y + (490 + 51 + hit.dy) * v.zoom - hit.y) < 0.01);
    const edge = anchoredViewport(node, { ...hit, x: width - 5, y: 5 }, 1, size);
    assert.ok(edge.x + 1800 + 186 <= width && edge.y + 490 >= 0);
  }
});

test('resizing the viewport retains the selected card at the same relative position', () => {
  const node = card('selected', 950, 330);
  const hit = { x: 530, y: 210, dx: 0, dy: 0 };
  const before = { width: 1060, height: 420 };
  const after = { width: 550, height: 332 };
  const v = anchoredViewport(node, hit, 1.04, after, before);
  assert.equal(v.zoom, 1.04);
  assert.equal(v.x + (950 + 93) * v.zoom, 275);
  assert.equal(v.y + (330 + 51) * v.zoom, 166);
});

test('the vertical tab fits neighboring rows, independent of parallel branches', () => {
  const nodes = [card('parallel', 2000, 0), card('start', 0, 0), card('next', 0, 190)];
  const v = projectViewport(nodes, 'start', { width: 340, height: 224 }, { zoom: 0.12 }, true);
  assert.ok(v.zoom >= 0.61);
  assert.ok(v.y >= 11.99 && v.y + 292 * v.zoom <= 212.01);
});

test('a project tab opens on the active work and fits its real neighboring column', () => {
  const spaced = [card('root', 0, 5), card('before', 9930, 5), card('current', 10218, 5)];
  for (const width of [320, 378, 430, 600, 876, 1300]) {
    const size = { width, height: 610 };
    const fit = { x: 12, y: 120, zoom: 0.03 };
    const view = projectViewport(spaced, 'current', size, fit);
    assert.ok(view.zoom >= 0.61);
    for (const n of spaced.slice(1)) {
      const left = view.x + n.position.x * view.zoom;
      assert.ok(left >= 11.99 && left + n.width * view.zoom <= width - 11.99);
    }
    const readable = { ...fit, zoom: 1 };
    assert.deepEqual(projectViewport(spaced, 'current', size, readable), readable);
  }
});

test('a narrow panel opens the first card together with its column of topics', () => {
  const card = (id, x, y) => ({ id, position: { x, y }, width: 280, height: 134 });
  const rows = [card('index', 0, 780), ...Array.from({ length: 11 }, (_, i) => card('topic-' + i, 433, i * 156))];
  for (const width of [360, 400, 552, 760]) {
    const size = { width, height: 760 };
    const view = projectViewport(rows, 'index', size, { zoom: 0.2 });
    const left = view.x, right = (433 + 280) * view.zoom + view.x;
    assert.ok(left >= 0 && right <= width, width + ': ' + left + ' to ' + right);
    assert.ok(view.zoom >= 0.44);
  }
});

test('a narrow panel moves to the topics when they start out of sight', () => {
  const card = (id, x, y) => ({ id, position: { x, y }, width: 290, height: 138 });
  // One chain of articles leads from the first card to topics far to the right.
  const nodes = [card('index', 0, 900), card('step', 450, 900), card('done', 900, 2600),
    ...[0, 200, 400].map((y, i) => card('left-' + i, 900, y)), ...[0, 200].map((y, i) => card('right-' + i, 1350, y))];
  const topics = new Map(nodes.slice(2).map(n => [n.id, false]));
  const shown = (view, size, top = 0) => nodes.filter(({ position: { x, y }, width, height }) => {
    const left = view.x + x * view.zoom, up = view.y + y * view.zoom;
    return left >= 0 && up >= top && left + width * view.zoom <= size.width && up + height * view.zoom <= top + size.height;
  }).map(n => n.id);
  for (const [width, height, top] of [[380, 560, 0], [510, 700, 42], [760, 900, 0]]) {
    const size = { width, height };
    const first = projectViewport(nodes, 'index', size, { x: 0, y: 0, zoom: .1 }, false, top);
    assert.equal(shown(first, size, top).filter(id => topics.has(id)).length, 0);
    const view = topicsViewport(nodes, topics, size, first, top);
    assert.equal(view.zoom, first.zoom);
    assert.deepEqual(shown(view, size, top), ['left-0', 'left-1', 'left-2', 'right-0', 'right-1']);
    // A view that already shows its topics stays where it is.
    assert.equal(topicsViewport(nodes, topics, size, view, top), view);
  }
  assert.equal(topicsViewport(nodes, new Map(), bounds, viewport), viewport);
});

test('among the topics a narrow panel prefers the ones with open work', () => {
  const card = (id, x, y) => ({ id, position: { x, y }, width: 290, height: 138 });
  const nodes = [card('index', 0, 0), ...[0, 200, 400].map((y, i) => card('old-' + i, 900, y)),
    ...[3000, 3200].map((y, i) => card('open-' + i, 900, y))];
  const size = { width: 400, height: 420 }, camera = { x: 12, y: 12, zoom: .6 };
  const row = topics => (300 - topicsViewport(nodes, new Map(topics), size, camera).y) / .6;
  const ids = nodes.slice(1).map(n => n.id);
  assert.ok(row(ids.map(id => [id, false])) < 1000);
  assert.ok(row(ids.map(id => [id, id.startsWith('open')])) > 3000);
});
