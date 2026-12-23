import test from 'node:test';
import assert from 'node:assert/strict';
import { readingFit } from '../src/reading-fit.js';
import { openingLink } from '../src/map-link.js';

const card = (id, x, y) => ({ id, position: { x, y }, width: 288, height: 208 });
const phone = { width: 390, height: 708, top: 0 };
const desktop = { width: 870, height: 600, top: 0 };

function inside(camera, node, width, height) {
  const x = camera.x + node.position.x * camera.zoom;
  const y = camera.y + node.position.y * camera.zoom;
  assert.ok(x >= -0.01 && x + node.width * camera.zoom <= width + 0.01, node.id + ' outside width');
  assert.ok(y >= -0.01 && y + node.height * camera.zoom <= height + 0.01, node.id + ' outside height');
}

test('the first and last stacks remain selectable without moving the graph', () => {
  const cards = [card('cover', 0, 928), ...Array.from({ length: 9 }, (_, i) => card('s' + i, 442, 232 * i))];
  const before = structuredClone(cards);
  for (const area of [desktop, phone]) {
    const mobile = area === phone;
    for (const item of cards) {
      const camera = readingFit(cards, item.id, area, mobile, false, 'closed', false);
      inside(camera, item, area.width, area.height + 42);
    }
    const full = readingFit(cards, 's0', area, mobile, false, 'closed', true);
    for (const item of cards) inside(full, item, area.width, area.height);
  }
  assert.deepEqual(cards, before);
});

test('both directions keep the reading step above the mobile preview', () => {
  for (const vertical of [false, true]) {
    const cards = Array.from({ length: 7 }, (_, i) => card(String(i), vertical ? 0 : 442 * i, vertical ? 232 * i : 0));
    const fit = (item, full) => readingFit(cards, item.id, phone, true, vertical, 'peek', full, 844);
    const all = fit(cards[0], true);
    for (const item of cards) {
      const camera = fit(item, false);
      assert.ok(camera.zoom > all.zoom);
      inside(camera, item, phone.width, phone.height - 844 * .38);
      inside(all, item, phone.width, phone.height - 844 * .38);
    }
  }
});

test('a stale selection or an unmeasured canvas leaves the current camera alone', () => {
  const cards = [card('note', 0, 0)];
  assert.equal(readingFit(cards, 'missing', desktop, false, true, 'closed', false), null);
  assert.equal(readingFit(cards, 'note', { ...phone, width: 0 }, true, false, 'peek', false), null);
});

test('a direct link takes priority over a guided example and other projects retain their start', () => {
  const path = { id: 'two-checks', members: ['try', 'packet'] };
  const map = { key: 'meat-map-story', paths: [path], nodes: [{ id: 'try' }] };
  const hash = '#article/packet/?section=after-the-decision&question=two-checks';
  assert.deepEqual(openingLink(map, hash), { hash });
  assert.deepEqual(openingLink(map, ''), { hash: '#article/try/?question=two-checks', overview: true });
  assert.equal(openingLink({ ...map, key: 'my-notes' }, ''), null);
  assert.equal(openingLink({ ...map, paths: [] }, ''), null);
  assert.equal(openingLink({ ...map, nodes: [] }, ''), null);
});
