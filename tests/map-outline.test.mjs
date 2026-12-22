import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutView } from '../core/overview.mjs';
import { documentOutline, fitLevel, mapOutline, outlineTarget } from '../src/map-outline.js';
import { groupView, projectBoundary, rememberLevel, savedViewport } from '../src/group-view.js';
import { screenAxes } from '../src/orientation.js';

function view(spec, graph) {
  const data = layoutView(spec, graph);
  return {
    ...data,
    ids: new Set(data.ns.map((n) => n.id)),
    groups: new Map(data.groups.map((g) => [g.id, g.members])),
  };
}
const ids = (items) => items.map((n) => n.id);
const docs = (order) => order.map((id, i) => ({ id, no: i + 1, title: 'Topic ' + id }));

test('parallel chains have four sibling rows in screen order, even after turning the graph', () => {
  const order = ['a', 'c', 'b', 'd'];
  const graph = [{ a: 'a', b: 'c', type: 'uses' }, { a: 'b', b: 'd', type: 'uses' }];
  const main = view({ id: 'main', order }, graph);
  const slice = { docs: docs(order), views: [main, null], graph };
  const vertical = documentOutline(slice, true);
  assert.deepEqual(ids(vertical.items), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids(documentOutline(slice, false).items), ['a', 'c', 'b', 'd']);
  assert.ok(vertical.items.every((n) => !n.items && !n.parents.length));
  assert.deepEqual(ids(main.ns), order);
  assert.equal(vertical.count, 4);
});

test('coordinates determine order within a level and membership alone sets depth', () => {
  const card = (id, x, y) => ({ id, x, y });
  const children = { a: [card('q', 2, 1), card('z', 0, 1)], q: [card('r', 5, 6)] };
  const roots = [card('b', 5, 2), card('a', 1, 2), card('c', 10, 0)];
  const tree = mapOutline(roots, (id) => children[id], (title) => ({ title }));
  assert.deepEqual(ids(tree.items), ['c', 'a', 'b']);
  assert.deepEqual(ids(tree.entries.get('a').items), ['z', 'q']);
  assert.deepEqual(tree.entries.get('r').parents, ['a', 'q']);
  assert.equal(tree.entries.get('a').count, 2);
  assert.deepEqual(ids(roots), ['b', 'a', 'c']);
  assert.deepEqual(ids(children.a), ['q', 'z']);
});

test('a topic can refine a group with its own view, without absorbing unrelated branches', () => {
  const order = ['main-topic', 'task', 'other', 'sub', 'first', 'second'];
  const group = { id: 'main-topic', members: ['task', 'sub', 'first', 'second'] };
  const subgroup = { id: 'sub', members: ['first', 'second'] };
  const graph = [{ a: 'other', b: 'first', type: 'uses' }, { a: 'first', b: 'second', type: 'uses' }];
  const main = view({ id: 'main', order }, graph);
  const overview = view({ id: 'main:fold', order, groups: [group] }, graph);
  const nested = view({ id: group.id, order: [group.id, ...group.members], groups: [subgroup] }, graph);
  const slice = { docs: docs(order), views: [main, overview, nested], graph };
  const tree = documentOutline(slice, true);
  assert.equal(tree.count, order.length);
  assert.equal(tree.root.view, overview);
  assert.deepEqual(new Set(tree.root.ids), new Set(['other', 'main-topic']));
  const topic = tree.entries.get('group:main-topic');
  assert.equal(topic.view.id, nested.id);
  assert.deepEqual(topic.view.ids, nested.ids);
  assert.ok(topic.view.boundary);
  assert.deepEqual(new Set(ids(topic.items)), new Set(['main-topic', 'task', 'group:sub']));
  const child = tree.entries.get('group:sub');
  assert.deepEqual(child.view.ids, new Set(['first', 'second', 'sub']));
  assert.deepEqual(child.view.es.map((e) => e.raw), [[1]]);
  assert.deepEqual(tree.entries.get('first').parents, ['group:main-topic', 'group:sub']);
  assert.equal(tree.entries.get('first').view, child.view);
  assert.equal(tree.entries.get('sub').items, undefined);
  assert.deepEqual(outlineTarget(tree, 'first').path, ['group:main-topic', 'group:sub']);
  assert.deepEqual(outlineTarget(tree, 'group:sub').path, ['group:main-topic', 'group:sub']);
  assert.deepEqual(outlineTarget(tree, '').path, []);
  assert.equal(outlineTarget(tree, 'missing'), null);
  assert.equal(main.es.length, 2);
  const extra = view({ id: group.id, order, groups: [subgroup] }, graph);
  const other = documentOutline({ ...slice, views: [main, overview, extra] }, true);
  assert.ok(!other.entries.has('group:sub'));
  assert.ok(!other.entries.get('group:main-topic').view.ids.has('other'));
});

test('one entry reaches every root and one exit receives every terminal without creating sources', () => {
  const order = ['mm-entry', 'b', 'c', 'mm-exit', 'solo'];
  const graph = [{ a: order[0], b: 'b', type: 'uses' }, { a: 'b', b: 'c', type: 'refs' },
    { a: order[0], b: order[3], type: 'uses' }];
  const base = view({ id: 'group', order }, graph);
  const routed = groupView(base, graph, base.ids);
  assert.deepEqual(routed.es.flatMap(e => e.raw).sort(), [0, 1, 2]);
  assert.deepEqual(ids(routed.ns), order);
  for (const vertical of [true, false]) {
    for (const height of [73, 102, 138]) {
      const axes = screenAxes(vertical, 186, height, 257, (height + 24) / 1.22);
      const nodes = routed.ns.map(n => {
        const [x, y] = axes.point(n.x, n.y);
        return { id: n.id, position: { x: x - 93, y: y - height / 2 } };
      });
      const { routes } = projectBoundary(routed.boundary, axes, 186, height, nodes);
      assert.deepEqual(ids(routes.filter(r => r.entering)).sort(), ['mm-entry', 'solo']);
      assert.deepEqual(ids(routes.filter(r => !r.entering)).sort(), ['c', 'mm-exit', 'solo']);
      for (const r of routes) {
        const path = [r.start, ...r.via, r.end];
        const axis = vertical ? 1 : 0;
        assert.ok(path.slice(1).every((p, i) => p[axis] > path[i][axis]));
      }
    }
  }
});

test('closing a parent bookmarks its deepest child without overwriting its own saved position', () => {
  const places = new Map(), area = { width: 400, height: 300, vertical: true };
  const parent = { key: 'group:a' }, doc = { key: 'd', pose: { ...area, camera: { x: -40, y: 7, zoom: 1.3 } } };
  rememberLevel(places, ['a'], ['a', 'b'], parent);
  rememberLevel(places, ['a', 'b'], [], doc);
  assert.equal(places.get('a').here, parent);
  assert.equal(places.get('a').resume, doc);
  assert.equal(places.get('b').resume, doc);
  assert.equal(savedViewport(doc.pose, area), doc.pose.camera);
  assert.equal(savedViewport(doc.pose, { ...area, width: 800 }), null);
  assert.equal(savedViewport(doc.pose, { ...area, vertical: false }), null);
});

test('a stage lacking the overview stays flat and excludes future documents', () => {
  const order = ['a', 'b'];
  const main = view({ id: 'main', order }, []);
  const tree = documentOutline({ views: [main, null], docs: docs(order), graph: [] }, true);
  assert.equal(tree.root.mode, 0);
  assert.deepEqual(new Set(tree.entries.keys()), new Set(order));
});

test('fit accounts for card dimensions, toolbar and available width at every depth', () => {
  const cards = [{ x: -174, y: -82, w: 440, h: 180 }, { x: 875, y: 1709, w: 125, h: 86 }];
  for (const width of [320, 390, 759, 760, 1100, 1640]) {
    const rect = { width, height: 437, top: 42 };
    const { x, y, zoom } = fitLevel(cards, rect, 1.5);
    for (const c of cards) {
      assert.ok(x + (c.x - c.w / 2) * zoom >= 15.99);
      assert.ok(x + (c.x + c.w / 2) * zoom <= width - 15.99);
      assert.ok(y + (c.y - c.h / 2) * zoom >= rect.top + 15.99);
      assert.ok(y + (c.y + c.h / 2) * zoom <= rect.top + rect.height - 15.99);
    }
    const focus = fitLevel(cards.slice(1), rect, 1.5);
    assert.equal(focus.zoom, 1.5);
    assert.equal(focus.x + cards[1].x * focus.zoom, width / 2);
    assert.equal(fitLevel([], rect, 1.5), null);
  }
});
