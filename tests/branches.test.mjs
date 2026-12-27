import test from 'node:test';
import assert from 'node:assert/strict';
import { branchMap, branchOutline, branchTree, branchWires, fillWindow } from '../src/branches.js';
import { layoutView } from '../core/overview.mjs';
import { cardSize } from '../core/card-data.mjs';

const link = (a, b, rel = 'follows') => ({ a, b, rel, type: 'refs', txt: 'Because.' });
const pages = (topic, n) => Array.from({ length: n }, (_, i) => topic + '-' + i);

// An index with a goal, areas of topics and topics with `size` articles each.
function base({ areas = {}, topics = [], size = 4, more = [] }) {
  const under = Object.entries(areas).flatMap(([area, list]) => list.map((t) => [t, area]));
  const all = [...under.map(([t]) => t), ...topics], groups = all.map((id) => ({ id, members: pages(id, size) }));
  const order = ['index', 'goal', ...Object.entries(areas).flatMap(([area, list]) => [area, ...list.flatMap((t) => [t, ...pages(t, size)])]),
    ...topics.flatMap((t) => [t, ...pages(t, size)])];
  const graph = [link('index', 'goal', 'section'), ...Object.keys(areas).map((a) => link('index', a, 'section')),
    ...topics.map((t) => link('index', t, 'section')), ...under.map(([t, a]) => link(a, t, 'section')),
    ...groups.flatMap(({ id, members }) => members.map((m) => link(id, m, 'section'))), ...more];
  const views = [['main', []], ['main:fold', groups]].map(([id, groups]) => {
    const view = layoutView({ id, order, groups, initial: 'index' }, graph, cardSize);
    return { ...view, ids: new Set(view.ns.map((n) => n.id)), groups: new Map(groups.map((g) => [g.id, g.members])) };
  });
  return { views, graph, docs: order.map((id, i) => ({ id, title: id, no: i + 1 })) };
}
const shop = { areas: { orders: ['press', 'games'], work: ['rules', 'plan'] }, topics: ['prizes'] };
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('a row holds one level of the contents, and an article hangs under its topic', () => {
  const tree = branchTree(base(shop)), { cells } = branchMap(tree);
  assert.equal(tree.root, 'index');
  assert.deepEqual([...tree.heads], ['index', 'goal', 'orders', 'press', 'games', 'work', 'rules', 'plan', 'prizes']);
  const row = (y) => [...cells].filter(([id, c]) => tree.heads.has(id) && c.y === y).map(([id]) => id).sort();
  assert.deepEqual(row(cells.get('orders').y), ['goal', 'orders', 'prizes', 'work']);
  assert.deepEqual(row(cells.get('press').y), ['games', 'plan', 'press', 'rules']);
  for (const [area, list] of Object.entries(shop.areas)) for (const t of list) {
    const [a, b] = [cells.get(area), cells.get(t)];
    assert.ok(b.x >= a.x && b.x + b.width <= a.x + a.width);
  }
  for (const t of ['press', 'prizes']) for (const m of pages(t, 4)) {
    const [a, b] = [cells.get(t), cells.get(m)];
    assert.ok(b.y > a.y + a.height && b.x > a.x && b.x + b.width <= a.x + a.width);
  }
  const all = [...cells.values()];
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) assert.ok(!overlap(a, b));
});

test('links between topics never move a card', () => {
  const calm = branchMap(branchTree(base(shop))).cells;
  const more = [link('press-0', 'rules-1'), link('games-3', 'press-2'), link('plan', 'games'), link('prizes-1', 'orders')];
  assert.deepEqual(branchMap(branchTree(base({ ...shop, more }))).cells, calm);
  // A new article makes its own topic longer and leaves the others alone.
  const data = base(shop);
  data.docs.push({ id: 'late', title: 'late', no: 99 });
  data.graph.push(link('games', 'late', 'section'));
  data.views[1].groups.get('games').push('late');
  const grown = branchMap(branchTree(data)).cells;
  for (const [id, cell] of calm) assert.deepEqual(grown.get(id), cell, id);
  assert.ok(grown.get('late').y > grown.get('games-3').y);
});

test('a next step stays in line and several followers move to the right', () => {
  const more = [link('press-0', 'press-1'), link('press-1', 'press-2'), link('press-1', 'press-3')];
  const data = base({ topics: ['press', 'games'], more });
  data.graph = data.graph.filter(({ a, b, rel }) => rel !== 'section' || a !== 'press' || b === 'press-0');
  const tree = branchTree(data), { cells, lines } = branchMap(tree), at = (i) => cells.get('press-' + i);
  assert.deepEqual([1, 2, 3].map((i) => tree.parents.get('press-' + i)), ['press-0', 'press-1', 'press-1']);
  assert.equal(at(1).x, at(0).x);
  assert.ok(at(2).x > at(1).x && at(3).x === at(2).x && at(3).y > at(2).y);
  assert.match(lines.get('press-1'), /^M[\d.]+ [\d.]+V[\d.]+$/);
});

test('a map stays whole with a loop, an unlisted topic and an article outside the topics', () => {
  const data = base({ topics: ['press', 'games', 'prizes'], more: [link('press-1', 'press-2'), link('press-2', 'press-1')] });
  data.graph = data.graph.filter(({ b, rel }) => rel !== 'section' || !['games', 'press-1', 'press-2'].includes(b));
  data.docs.push({ id: 'note', title: 'note', no: 98 }, { id: 'lost', title: 'lost', no: 99 },
    { id: 'unfiled', title: 'unfiled', no: 100 });
  for (const v of data.views) v.ids.add('note').add('lost');
  data.graph.push(link('press', 'note', 'section'), link('lost', 'lost', 'section'));
  const tree = branchTree(data), { cells } = branchMap(tree);
  assert.equal(cells.size, data.docs.length);
  assert.equal(tree.parents.get('games'), 'index');
  assert.equal(tree.parents.get('lost'), 'index');
  assert.ok(!tree.heads.has('note') && cells.get('note').y > cells.get('press').y);
  assert.deepEqual(['press-1', 'press-2'].map((id) => tree.parents.get(id)), ['press', 'press']);
});

test('a chain with a folded step has no contents page', () => {
  const order = ['question', 'estimate', 'demand', 'cost', 'trial'], groups = [{ id: 'estimate', members: ['demand', 'cost'] }];
  const graph = [link('question', 'demand'), link('question', 'cost'), link('demand', 'estimate'), link('cost', 'estimate'), link('estimate', 'trial')];
  const views = [[], groups].map((groups, i) => {
    const view = layoutView({ id: i ? 'main:fold' : 'main', order, groups, initial: 'question' }, graph, cardSize);
    return { ...view, ids: new Set(view.ns.map((n) => n.id)), groups: new Map(groups.map((g) => [g.id, g.members])) };
  });
  const docs = order.map((id) => ({ id }));
  assert.equal(branchTree({ views, graph, docs }), null);
  assert.equal(branchTree({ views: views.slice(0, 1), graph, docs }), null);
});

test('a wide window hangs a long list in strands and never shrinks the map', () => {
  const tree = branchTree(base({ topics: ['press', 'games', 'prizes'], size: 70 }));
  const plain = branchMap(tree), fit = (map, w) => Math.min(1, w.width / map.width, w.height / map.height);
  for (const area of [{ width: 1376, height: 780 }, { width: 596, height: 780 }, { width: 366, height: 640 }]) {
    const map = fillWindow(tree, area, () => 0);
    assert.ok(fit(map, area) >= fit(plain, area));
    assert.equal(map.cells.size, plain.cells.size);
    const all = [...map.cells.values()];
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) assert.ok(!overlap(a, b));
    const { x, width } = map.cells.get('press');
    for (const m of pages('press', 70)) assert.ok(map.cells.get(m).x >= x && map.cells.get(m).x + map.cells.get(m).width <= x + width);
  }
  const wide = fillWindow(tree, { width: 1376, height: 780 }, () => 0);
  assert.ok(new Set(pages('press', 70).map((id) => wide.cells.get(id).x)).size > 1);
  assert.ok(fit(wide, { width: 1376, height: 780 }) > 1.5 * fit(plain, { width: 1376, height: 780 }));
});

test('every link keeps one line, and only a single direction gets an arrow', () => {
  const more = [link('press-0', 'rules-1'), link('rules-1', 'press-0'), link('games-0', 'plan-0'), link('games-0', 'press')];
  const data = base({ ...shop, more }), wires = branchWires(branchTree(data), data.graph);
  assert.deepEqual(wires.flatMap((w) => w.raw).sort((a, b) => a - b), data.graph.map((_, i) => i));
  assert.deepEqual(wires.filter((w) => !w.tree).map(({ a, b, undirected }) => [a, b, !!undirected]),
    [['press-0', 'rules-1', true], ['games-0', 'plan-0', false], ['games-0', 'press', false]]);
});

test('the contents list follows the areas and topics', () => {
  const data = base(shop), outline = branchOutline(branchTree(data), data.docs);
  assert.deepEqual(outline.items.map((i) => [i.id, i.count]),
    [['index', undefined], ['goal', undefined], ['orders', 11], ['work', 11], ['prizes', 5]]);
  assert.deepEqual(outline.entries.get('press-2').parents, ['orders', 'press']);
  assert.deepEqual(outline.entries.get('games').items.map((i) => i.id), pages('games', 4));
  assert.equal(outline.entries.size, data.docs.length);
});
