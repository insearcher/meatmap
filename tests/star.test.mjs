import test from 'node:test';
import assert from 'node:assert/strict';
import { starLine, starMap, starNames, starSize, starTree, tangles } from '../src/star.js';

// A small contents page: areas, topics and articles. Every third article of a
// topic starts a line of its own, and the rest follow the one before.
function base(areas) {
  const parents = new Map(), heads = new Set(), docs = [{ id: 'index' }];
  const add = (id, parent) => { parents.set(id, parent); docs.push({ id }); };
  for (const [area, topics] of Object.entries(areas)) {
    add(area, 'index'); heads.add(area);
    for (const [topic, n] of Object.entries(topics)) {
      add(topic, area); heads.add(topic);
      for (let i = 0; i < n; i++) add(topic + '-' + i, i % 3 ? topic + '-' + (i - 1) : topic);
    }
  }
  return { tree: { root: 'index', parents, heads }, docs };
}
const shop = base({ orders: { press: 6, games: 3 }, work: { rules: 9, plan: 2 }, home: { lamps: 12 } });
const large = base(Object.fromEntries(Array.from({ length: 6 }, (_, a) => ['area' + a,
  Object.fromEntries(Array.from({ length: 5 }, (_, t) => ['a' + a + 't' + t, 3 + (a * 7 + t * 5) % 19]))])));
const size = (n) => n.type === 'dot' ? null : { width: n.type === 'root' ? 170 : 110, height: 36 };
const windows = [{ width: 1100, height: 700 }, { width: 640, height: 860 }, { width: 1700, height: 700 }];
const middle = (list) => list.reduce((s, c) => ({ x: s.x + c.x / list.length, y: s.y + c.y / list.length }), { x: 0, y: 0 });

test('the project stands in the middle and every article hangs on what it grew from', () => {
  const nodes = starTree(shop.tree, shop.docs);
  assert.equal(nodes.size, shop.docs.length);
  assert.deepEqual([...nodes.values()].filter((n) => !n.parent).map((n) => n.id), ['index']);
  const type = (id) => nodes.get(id).type;
  assert.deepEqual(['index', 'orders', 'press', 'press-0'].map(type), ['root', 'area', 'topic', 'dot']);
  assert.equal(nodes.get('press-1').parent, 'press-0');
  assert.equal(nodes.get('press-3').parent, 'press');
});

test('by state, only articles with a state stay, and each keeps the way to its topic', () => {
  const states = { 'press-0': 'waiting', 'press-1': 'active', 'press-2': 'waiting', 'lamps-4': 'active', plan: 'active' };
  const nodes = starTree(shop.tree, shop.docs, (id) => states[id]);
  assert.deepEqual([...nodes.values()].filter((n) => n.type === 'area').map((n) => n.group).sort(), ['active', 'waiting']);
  assert.deepEqual([...nodes.values()].filter((n) => n.type === 'dot').map((n) => n.id).sort(), ['lamps-4', 'press-0', 'press-1', 'press-2']);
  // The step between them has another state, so the closest earlier step holds the line.
  assert.equal(nodes.get('press-2').parent, 'press-0');
  assert.equal(nodes.get('press-1').parent, 'ray active press');
  assert.equal(nodes.get('ray active plan').doc, 'plan');
});

test('names and articles never lie on each other, and the map fits its window', () => {
  for (const [name, data] of Object.entries({ shop, large })) for (const window of windows) {
    const nodes = starTree(data.tree, data.docs), map = starMap(nodes, size, window), list = [...nodes.values()];
    const boxes = list.map((n) => { const c = map.cells.get(n.id), s = size(n); return { id: n.id, ...c, w: s ? s.width / map.zoom : starSize.dot, h: s ? s.height / map.zoom : starSize.dot }; });
    assert.ok(map.width * map.zoom <= window.width + 1 && map.height * map.zoom <= window.height + 1, name);
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1))
      assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 1 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2 - 1, [name, window.width, a.id, b.id].join(' '));
  }
});

test('branches leave in different directions', () => {
  const nodes = starTree(large.tree, large.docs), { cells } = starMap(nodes, size, windows[0]), root = cells.get('index');
  const areas = [...nodes.values()].filter((n) => n.type === 'area').map(({ id }) => {
    const c = middle([...cells].filter(([k]) => k.startsWith('a' + id.at(-1) + 't')).map(([, c]) => c));
    return Math.atan2(c.y - root.y, c.x - root.x);
  }).sort((a, b) => a - b);
  areas.forEach((turn, i) => {
    const next = i + 1 < areas.length ? areas[i + 1] : areas[0] + Math.PI * 2;
    assert.ok(next - turn > .3, 'two parts share a direction: ' + areas.map((a) => a.toFixed(2)));
  });
});

test('a heavy branch stays close to the rest of the map', () => {
  const nodes = new Map([['index', { id: 'index', type: 'root' }]]), add = (id, parent, type) => nodes.set(id, { id, parent, type });
  for (const topic of ['a', 'b', 'c']) { add(topic, 'index', 'topic'); add(topic + 0, topic, 'dot'); }
  for (let i = 1; i < 30; i++) add('c' + i, 'c' + Math.floor(i < 4 ? i - 1 : (i - 1) / 3), 'dot');
  const { cells } = starMap(nodes, size, windows[1]), lines = [...nodes.values()].filter((n) => n.type === 'dot' && nodes.get(n.parent).type === 'dot');
  for (const { id, parent } of lines) {
    const a = cells.get(id), b = cells.get(parent);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < starSize.step * 4, id);
  }
});

test('the same base gives the same star, and a tiny base works too', () => {
  const nodes = starTree(shop.tree, shop.docs), draw = () => [...starMap(nodes, size, windows[0]).cells];
  assert.deepEqual(draw(), draw());
  for (const areas of [{}, { one: {} }, { one: { two: 1 } }]) {
    const data = base(areas), map = starMap(starTree(data.tree, data.docs), size, windows[0]);
    assert.equal(map.cells.size, data.docs.length);
    for (const c of map.cells.values()) assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y));
  }
});

test('a tangle is a crossing or a line behind the name of another branch', () => {
  const nodes = new Map([['r', 'root'], ['a', 'topic', 'r'], ['b', 'topic', 'r'], ['a1', 'dot', 'a'], ['b1', 'dot', 'b']].map(([id, type, parent]) => [id, { id, type, parent }]));
  const at = (x, y, w = 10, h = 10) => ({ x, y, w, h });
  const count = (places) => tangles(nodes, new Map(Object.entries(places)));
  assert.equal(count({ r: at(0, 0), a: at(-100, 0), b: at(100, 0), a1: at(-200, 0), b1: at(200, 0) }), 0);
  assert.equal(count({ r: at(0, 0), a: at(-50, 100), b: at(50, 100), a1: at(50, 200), b1: at(-50, 200) }), 1);
  assert.equal(count({ r: at(0, 0), a: at(100, 0), b: at(0, 100), a1: at(100, 100), b1: at(0, 200) }), 0);
  assert.equal(count({ r: at(0, 0), a: at(200, 0), b: at(100, 0, 30, 30), a1: at(300, 0), b1: at(100, 100) }), 2);
});

test('names take free room only, and a name that is shown keeps its side', () => {
  const cells = new Map([['a', { x: 100, y: 100, w: 34, h: 34 }], ['b', { x: 120, y: 100, w: 34, h: 34 }], ['c', { x: 400, y: 100, w: 34, h: 34 }]]);
  const text = () => ({ width: 60, height: 14 }), solid = [...cells.values()].map((c) => ({ l: c.x - 17, r: c.x + 17, t: c.y - 17, b: c.y + 17 }));
  const first = starNames(cells, ['a', 'b', 'c'], text, solid, 1);
  assert.equal(first.get('a'), 'down');
  assert.notEqual(first.get('b'), 'down');
  assert.equal(starNames(cells, ['c'], text, solid, 1, Infinity, new Map([['c', 'left']])).get('c'), 'left');
  const full = starNames(cells, ['a', 'b', 'c'], text, [{ l: -500, r: 900, t: -500, b: 900 }], 1);
  assert.equal(full.size, 0);
  // The opened article always has its name, and it stays inside the window.
  const opened = starNames(cells, ['a', 'b', 'c'], text, [{ l: -500, r: 900, t: -500, b: 900 }], 1, 200, undefined, 'c');
  assert.deepEqual([...opened], [['c', 'left']]);
});

test('a line starts at one card and ends at the other', () => {
  assert.match(starLine(null, { x: 0, y: 0 }, { x: 100, y: 0 }), /^M 0 0 Q 38 0 100 0$/);
  assert.match(starLine({ x: 0, y: -100 }, { x: 0, y: 0 }, { x: 100, y: 0 }), /^M 0 0 Q .* 100 0$/);
});
