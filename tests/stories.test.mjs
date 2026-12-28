import test from 'node:test';
import assert from 'node:assert/strict';
import { branchTree } from '../src/branches.js';
import { mainBridges, storyBlocks, storyCard, storyMap, storyPath, storyShapes, storyWires } from '../src/stories.js';
import { layoutView } from '../core/overview.mjs';
import { cardSize } from '../core/card-data.mjs';

const link = (a, b, rel = 'follows') => ({ a, b, rel, type: 'refs', txt: 'Because.' });
const pages = (topic, n) => Array.from({ length: n }, (_, i) => topic + '-' + i);
const chain = (ids) => ids.slice(1).map((id, i) => link(ids[i], id));

// An index with areas of topics. `sizes` gives the number of articles in each
// topic, and the articles of a topic follow one another in short chains.
function base(areas, { step = 4, more = [] } = {}) {
  const topics = Object.values(areas).flatMap((list) => Object.entries(list)), groups = topics.map(([id, n]) => ({ id, members: pages(id, n) }));
  const order = ['index', ...Object.entries(areas).flatMap(([area, list]) => [area, ...Object.entries(list).flatMap(([t, n]) => [t, ...pages(t, n)])])];
  const graph = [...Object.keys(areas).map((a) => link('index', a, 'section')),
    ...Object.entries(areas).flatMap(([a, list]) => Object.keys(list).map((t) => link(a, t, 'section'))),
    ...groups.flatMap(({ id, members }) => members.map((m) => link(id, m, 'section'))),
    ...groups.flatMap(({ members }) => members.flatMap((_, i) => i % step ? [] : chain(members.slice(i, i + step)))), ...more];
  const views = [['main', []], ['main:fold', groups]].map(([id, groups]) => {
    const view = layoutView({ id, order, groups, initial: 'index' }, graph, cardSize);
    return { ...view, ids: new Set(view.ns.map((n) => n.id)), groups: new Map(groups.map((g) => [g.id, g.members])) };
  });
  return { views, graph, docs: order.map((id, i) => ({ id, title: id, no: i + 1 })) };
}
const shop = { orders: { press: 6, games: 3 }, work: { rules: 9, plan: 2 }, home: { lamps: 12 } };
const large = Object.fromEntries(Array.from({ length: 5 }, (_, a) => ['area' + a,
  Object.fromEntries(Array.from({ length: a === 4 ? 11 : 5 }, (_, t) => ['a' + a + 't' + t, 3 + (a * 7 + t * 5) % 19]))]));
function draw(data, window = { width: 1100, height: 700 }) {
  const blocks = storyBlocks(branchTree(data)), wires = storyWires(blocks, data.graph);
  return { blocks, wires, map: storyMap(storyShapes(blocks, wires, data.docs), (id) => id.length * .6, window) };
}
const inside = (a, b) => a.x >= b.x - .01 && a.y >= b.y - .01 && a.x + a.width <= b.x + b.width + .01 && a.y + a.height <= b.y + b.height + .01;
const overlap = (a, b) => a.x < b.x + b.width - .01 && b.x < a.x + a.width - .01 && a.y < b.y + b.height - .01 && b.y < a.y + a.height - .01;

test('every article has a place inside its topic, and nothing overlaps', () => {
  for (const [name, areas] of Object.entries({ shop, large })) for (const window of [{ width: 1100, height: 700 }, { width: 340, height: 600 }, { width: 1700, height: 500 }]) {
    const data = base(areas), { blocks, map } = draw(data, window), whole = { x: 0, y: 0, width: map.width, height: map.height };
    for (const { id } of data.docs) assert.ok(map.cells.has(id), name + ' ' + id);
    assert.equal(map.panels.length, blocks.blocks.length);
    for (const [i, p] of map.panels.entries()) {
      assert.ok(inside(p, whole), p.id);
      for (const q of map.panels.slice(i + 1)) assert.ok(!overlap(p, q), p.id + ' ' + q.id);
    }
    for (const { id, cards } of blocks.blocks) for (const [i, a] of cards.entries()) {
      const cell = map.cells.get(a);
      assert.ok(cell.card && cell.width === storyCard.width && inside(cell, map.cells.get(id)), a);
      assert.ok(cell.y >= map.cells.get(id).y + map.frame.head - .01, a + ' leaves room for the name');
      for (const b of cards.slice(i + 1)) assert.ok(!overlap(cell, map.cells.get(b)), a + ' ' + b);
    }
  }
});

test('an article stands to the right of what led to it', () => {
  const { map, wires } = draw(base(shop));
  assert.equal(map.lines.length, wires.inside.length);
  for (const { a, b } of wires.inside) assert.ok(map.cells.get(b).x > map.cells.get(a).x, a + ' ' + b);
});

test('panels end on shared lines, and names have room', () => {
  const data = base(large), { blocks, map } = draw(data), near = (a, b) => Math.abs(a - b) < .5;
  const columns = new Map();
  for (const t of map.titles) columns.set(Math.round(t.x), [...(columns.get(Math.round(t.x)) ?? []), t]);
  for (const list of columns.values()) {
    assert.ok(near(Math.max(...list.map((t) => t.y + t.height)), map.height));
    for (const t of list) {
      const own = map.panels.filter((p) => p.area === t.id);
      assert.ok(near(Math.min(...own.map((p) => p.x)), t.x));
      for (const y of new Set(own.map((p) => p.y))) assert.ok(near(Math.max(...own.filter((p) => p.y === y).map((p) => p.x + p.width)), t.x + t.width));
    }
  }
  for (const p of map.panels) assert.ok(p.width >= p.id.length * .6 * map.frame.name + 2 * map.frame.pad - .01, p.id);
  // Areas follow the contents inside a column, and so do the rows of an area.
  const place = new Map(data.docs.map(({ id }, i) => [id, i]));
  for (const list of columns.values()) assert.deepEqual([...list].sort((a, b) => a.y - b.y).map((t) => t.id), [...list].sort((a, b) => place.get(a.id) - place.get(b.id)).map((t) => t.id));
  for (const { blocks: own } of blocks.areas) {
    const rows = [...new Set(own.map((b) => map.cells.get(b.id).y))].sort((a, b) => a - b)
      .map((y) => Math.min(...own.filter((b) => map.cells.get(b.id).y === y).map((b) => place.get(b.id))));
    assert.deepEqual(rows, [...rows].sort((a, b) => a - b));
  }
});

test('a link between topics leaves every card in its place', () => {
  const more = [link('press-1', 'rules-3'), link('press-2', 'rules-3', 'answers'), link('lamps-0', 'games-1')];
  const calm = draw(base(shop)), busy = draw(base(shop, { more }));
  assert.deepEqual(busy.map.cells, calm.map.cells);
  assert.deepEqual(busy.wires.across.map(({ a, b }) => a + ' ' + b), ['press-1 rules-3', 'press-2 rules-3', 'lamps-0 games-1']);
  assert.deepEqual(busy.wires.bridges, [['press', 'rules', 2], ['games', 'lamps', 1]]);
});

test('a path holds what led to an article and what came out of it', () => {
  const { wires } = draw(base({ orders: { press: 4 }, work: { rules: 4 } }, { more: [link('press-1', 'press-3'), link('press-1', 'rules-2')] }));
  const { cards, lines } = storyPath('press-1', wires);
  assert.deepEqual([...cards].sort(), ['press-0', 'press-1', 'press-2', 'press-3', 'rules-2']);
  assert.equal(lines.size, 5);
  assert.deepEqual([...storyPath('rules-0', wires).cards].sort(), pages('rules', 4));
});

test('only the strongest links between topics are drawn together', () => {
  const few = [['a', 'b', 1], ['a', 'c', 1]], many = Array.from({ length: 60 }, (_, i) => ['a', 'b' + i, 1 + i % 10]);
  assert.deepEqual(mainBridges(few), few);
  assert.deepEqual(mainBridges([]), []);
  assert.deepEqual([...new Set(mainBridges(many).map((b) => b[2]))].sort((a, b) => a - b), [8, 9, 10]);
  assert.equal(mainBridges(many.map(([a, b]) => [a, b, 2])).length, 60);
});
