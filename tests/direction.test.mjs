import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutView } from '../core/overview.mjs';
import { routeAdvances, viewFlowsRight } from '../core/direction.mjs';
import { opensDown, screenAxes, topicCurve } from '../src/orientation.js';

const link = (a, b, type = 'refs') => ({ a, b, type });
const chain = ['n33', 'n34', 'n35', 'n36', 'n37'];
const links = [...chain.slice(1).map((id, i) => link(chain[i], id)), link('n34', 'n36')];
const five = () => layoutView({ id: 'main', order: chain }, links);

test('both orientations advance from port to port through every curve and shortcut', () => {
  const view = five();
  for (const height of [73, 102, 138]) {
    for (const vertical of [true, false]) {
      const { point } = screenAxes(vertical, 186, height, 257, (height + 24) / 1.22);
      const axis = vertical ? 1 : 0;
      const radius = vertical ? height / 2 : 93;
      const centers = new Map(view.ns.map((n) => [n.id, point(n.x, n.y)]));
      for (const e of view.es) {
        const from = [...centers.get(e.a)], to = [...centers.get(e.b)];
        from[axis] += radius;
        to[axis] -= radius;
        const via = (e.via || []).map(([x, y]) => point(x, y));
        const path = topicCurve(...from, ...to, via, vertical);
        const values = path.split(' ').filter((s) => !['M', 'C'].includes(s)).map(Number);
        assert.deepEqual(values.slice(-2), to);
        for (let i = axis + 2; i < values.length; i += 2) assert(values[i] > values[i - 2]);
      }
    }
  }
  assert(viewFlowsRight(view));
});

test('a five-step chain with a shortcut keeps five columns across viewport sizes', () => {
  const view = five();
  assert.equal(view.es.length, 5);
  assert(view.es.every((e) => !e.undirected));
  assert(view.es.find((e) => e.a === 'n34' && e.b === 'n36').via.length);
  const x = view.ns.map((n) => n.x);
  assert(x.every((n, i) => !i || n > x[i - 1]));
  for (const width of [320, 390, 739, 740, 810, 1100]) {
    const zoom = (width - 24) / (x.at(-1) * 257 + 186);
    assert(viewFlowsRight(view, { width: 186 * zoom, step: 257 * zoom }));
  }
  for (const [i, n] of view.ns.entries()) n.x = Math.floor(i / 2);
  assert.equal(viewFlowsRight(view), false);
});

test('card edges and every bend must advance, including custom card sizes', () => {
  assert(!routeAdvances(0, 0.1));
  assert(!routeAdvances(0, 2, [[0.8, 1], [0.7, 2]]));
  assert(!routeAdvances(0, 2, [[0.8, 1], [0.8, 2]]));
  assert(!routeAdvances(0, 2, [[0.8, NaN]]));
  assert(!routeAdvances(0, 2, [[0.2, 0]]));
  assert(!routeAdvances(0, 2, [[1.8, 0]]));
  assert.throws(() => layoutView({ order: chain }, links, { width: 260, step: 220 }), /left-to-right/);
});

test('folding a shared source preserves the dependency and neutralizes only cyclic context', () => {
  const order = ['intro', 'study', 'result', 'next', 'source'];
  const graph = [
    link('intro', 'study'), link('study', 'result', 'uses'), link('result', 'next'),
    link('intro', 'source'), link('next', 'source'),
  ];
  const open = layoutView({ order }, graph);
  assert(open.es.every((e) => !e.undirected));
  const groups = [{ id: 'topic', members: ['intro', 'source'] }];
  const folded = layoutView({ order, groups }, graph);
  assert.deepEqual(folded.internal, [3]);
  assert.deepEqual(folded.es.flatMap((e) => e.raw).sort(), [0, 1, 2, 4]);
  assert.equal(folded.es.filter((e) => e.undirected).length, 1);
  assert(folded.es.some((e) => e.a === 'study' && e.b === 'result' && e.pinned && !e.undirected));
  assert(viewFlowsRight(folded));
  assert.deepEqual(layoutView({ order }, graph), open);
});

test('a reverse citation never cancels a dependency between two groups', () => {
  const order = ['a', 'b', 'c', 'd'];
  const groups = [{ id: 'left', members: ['a', 'b'] }, { id: 'right', members: ['c', 'd'] }];
  const graph = [link('d', 'a'), link('a', 'c', 'uses'), link('b', 'c')];
  const { es } = layoutView({ order, groups }, graph);
  assert.equal(es.length, 2);
  assert.deepEqual(es.find((e) => e.pinned).raw, [1, 2]);
  assert.deepEqual(es.find((e) => e.undirected).raw, [0]);
  assert(es.every((e) => e.a === 'left' && e.b === 'right'));
  graph[0].type = 'uses';
  assert.throws(() => layoutView({ order, groups }, graph), /Projected dependency cycle/);
});

test('a topic stays above an article that it also relies on', () => {
  const order = ['index', 'topic', 'first', 'second'];
  const section = (a, b) => ({ ...link(a, b), rel: 'section' });
  const graph = [link('first', 'topic'), link('second', 'topic'), section('index', 'topic'), section('topic', 'first'), section('topic', 'second')];
  const view = layoutView({ order }, graph), at = new Map(view.ns.map((n) => [n.id, n.x]));
  for (const e of view.es) assert.equal(!!e.undirected, e.raw[0] < 2);
  assert(at.get('index') < at.get('topic') && at.get('topic') < at.get('first'));
});

test('all fold combinations retain every link and a rightward fork and join', () => {
  const order = ['begin', 'a', 'b', 'c', 'd', 'join'];
  const graph = [
    link('begin', 'a'), link('begin', 'c'), link('a', 'b'), link('c', 'd'),
    link('b', 'join', 'uses'), link('d', 'join', 'uses'),
  ];
  const branches = [{ id: 'one', members: ['a', 'b'] }, { id: 'two', members: ['c', 'd'] }];
  for (const mask of [0, 1, 3, 2, 0]) {
    const groups = branches.filter((_, i) => mask & (1 << i));
    const view = layoutView({ order, groups }, graph);
    assert.deepEqual([...view.internal, ...view.es.flatMap((e) => e.raw)].sort(), [0, 1, 2, 3, 4, 5]);
    assert(viewFlowsRight(view));
    const a = view.ns.find((n) => n.id === (mask & 1 ? 'one' : 'a'));
    const b = view.ns.find((n) => n.id === (mask & 2 ? 'two' : 'c'));
    assert.equal(a.x, b.x);
    assert.notEqual(a.y, b.y);
  }
});

test('a crowded rank stacks in a tall window and shares a row in a wide one', () => {
  const view = (id, ranks, groups = []) => ({ id, groups, ns: ranks.flatMap((n, x) => Array.from({ length: n }, () => ({ x }))) });
  const chain = [view('main', [1, 3, 2])], broad = [view('main', [1, 4, 2])];
  assert.equal(opensDown(true, broad), false);
  assert.equal(opensDown(false, broad), true);
  assert.equal(opensDown(true, chain), true);
  assert.equal(opensDown(false, chain), false);
  // A map opens on its topics, so the full view behind them has no say.
  const folded = [view('main', [1, 9]), view('main:fold', [1, 2], [{ id: 'a' }])];
  assert.equal(opensDown(true, folded), true);
  assert.equal(opensDown(true, [view('main', [1, 9]), view('main:fold', [1, 2])]), false);
  // An empty map or an unknown window shape still gets a direction.
  assert.equal(opensDown(true, []), true);
  assert.equal(opensDown(undefined, broad), true);
});
