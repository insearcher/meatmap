import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutView } from '../core/overview.mjs';
import { viewFlowsRight } from '../core/direction.mjs';
import { cardDetails, cardSize } from '../core/card-data.mjs';
import { groupView } from '../src/group-view.js';
import { screenAxes, topicCurve } from '../src/orientation.js';
import { detours, visibleWires } from '../src/visible-wires.js';

const link = (a, b, type = 'refs') => ({ a, b, type });

test('stroke, route and arrow come from the strongest existing line, highlight from any input', () => {
  const neutral = { a: 'b', b: 'a', undirected: true, via: [[1, 1]], raw: [11] };
  const input = { a: 'a', b: 'b', pinned: true, via: [[1, 2]], raw: [2] };
  const solid = { a: 'a', b: 'b', pinned: false, via: [[1, 3]], raw: [4] };
  assert.deepEqual(visibleWires([]), []);
  for (const [edges, best, dash, raw] of [
    [[neutral], neutral, '4 5', [11]],
    [[input], input, '8 4', [2]],
    [[solid], solid, undefined, [4]],
    [[neutral, input], input, '8 4', [2, 11]],
    [[neutral, solid], solid, undefined, [4, 11]],
    [[input, solid], solid, undefined, [2, 4]],
    [[neutral, input, solid], solid, undefined, [2, 4, 11]],
  ]) {
    const expected = [{ ...best, dash, pinned: edges.includes(input), raw }];
    const before = structuredClone(edges);
    assert.deepEqual(visibleWires(edges), expected);
    assert.deepEqual(visibleWires([...edges].reverse()), expected);
    assert.deepEqual(visibleWires(expected), expected);
    assert.deepEqual(edges, before);
  }
});

test('folded explanations keep both directions, original counts and separate boundary ports', () => {
  const order = ['a', 'b', 'c', 'd', 'e', 'f'];
  const groups = [{ id: 'a', members: ['b', 'c'] }, { id: 'd', members: ['e', 'f'] }];
  const graph = [
    link('b', 'c', 'uses'), link('e', 'a'), link('c', 'd', 'uses'),
    link('b', 'f'), link('e', 'f'), link('outside', 'c'),
  ];
  const by = new Map(order.map(id => [id, { state: 'done' }]));
  const layout = layoutView({ order, groups }, graph, cardSize);
  assert.deepEqual(layout.internal, [0, 4]);
  const view = groupView({
    ...layout, ids: new Set(layout.ns.map(n => n.id)),
    groups: new Map(groups.map(g => [g.id, g.members])),
  }, graph, by);
  const before = structuredClone(view);
  const wires = visibleWires(view.es);
  assert.equal(view.es.length, 2);
  assert.equal(view.boundary.lines.length, 2);
  assert.equal(wires.length, 1);
  const [wire] = wires;
  assert.deepEqual([wire.a, wire.b, wire.pinned, wire.dash], ['a', 'd', true, '8 4']);
  assert.ok(!wire.undirected);
  assert.deepEqual(wire.raw.map(i => graph[i]), [graph[1], graph[2], graph[3]]);
  const details = cardDetails(view, graph, by, () => 0, () => false);
  assert.deepEqual(details.get('a').counts, { sources: 0, incoming: 2, outgoing: 2 });
  assert.deepEqual(details.get('d').counts, { sources: 0, incoming: 2, outgoing: 1 });
  assert.deepEqual(view, before);
});

test('a neutral shortcut stays unheaded alone and shares the directed curve in both orientations', () => {
  const graph = [link('a', 'b', 'uses'), link('b', 'c', 'uses'), link('c', 'a')];
  const { width, height, step } = cardSize;
  for (const directed of [false, true]) {
    if (directed) graph.push(link('a', 'c'));
    const view = layoutView({ order: ['a', 'b', 'c'] }, graph, cardSize);
    const es = visibleWires(view.es);
    assert.equal(es.length, 3);
    assert.ok(viewFlowsRight({ ...view, es }, cardSize));
    const wire = es.find(e => e.a === 'a' && e.b === 'c');
    assert.equal(!!wire.undirected, !directed);
    assert.equal(wire.dash, directed ? undefined : '4 5');
    assert.deepEqual(wire.raw, directed ? [2, 3] : [2]);
    assert.deepEqual(wire.via, view.es.find(e => e.raw.includes(directed ? 3 : 2)).via);
    for (const vertical of [false, true]) {
      const { point } = screenAxes(vertical, width, height, step, (height + 24) / 1.22);
      const axis = vertical ? 1 : 0;
      const radius = (vertical ? height : width) / 2;
      const centers = new Map(view.ns.map(n => [n.id, point(n.x, n.y)]));
      for (const e of es) {
        const from = [...centers.get(e.a)], to = [...centers.get(e.b)];
        from[axis] += radius;
        to[axis] -= radius;
        const via = (e.via ?? []).map(([x, y]) => point(x, y));
        const path = topicCurve(...from, ...to, via, vertical);
        const coords = path.split(' ').filter(x => x !== 'M' && x !== 'C').map(Number);
        for (let i = axis + 2; i < coords.length; i += 2) assert.ok(coords[i] > coords[i - 2]);
      }
    }
  }
});

test('seven routes on a chain become four wires with all eighteen explanations after reopening', () => {
  const order = ['a', 'b', 'c', 'd', 'e'];
  const graph = order.slice(1).flatMap((b, i) => {
    const a = order[i];
    return [
      link(a, b), link(a, b, i % 2 ? 'refs' : 'uses'), link(a, b),
      ...(i < 3 ? [link(b, a), link(b, a)] : []),
    ];
  });
  const fold = [{ id: 'a', members: ['b', 'c'] }];
  let first;
  for (const groups of [[], fold, []]) {
    const view = layoutView({ order, groups }, graph, cardSize);
    const wires = visibleWires(view.es);
    assert.ok(viewFlowsRight({ ...view, es: wires }, cardSize));
    const indexes = [...view.internal, ...wires.flatMap(w => w.raw)];
    assert.deepEqual(indexes.sort((a, b) => a - b), Array.from({ length: 18 }, (_, i) => i));
    if (groups.length) continue;
    assert.equal(view.es.length, 7);
    assert.deepEqual(wires.map(w => [w.a, w.b]), [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e']]);
    if (first) assert.deepEqual(wires, first);
    first = wires;
  }
});

test('an overview drops only the arrows that repeat a way through other topics', () => {
  const wire = (a, b, more) => ({ a, b, raw: [1], ...more });
  const direct = wire('start', 'c'), aside = wire('b', 'c', { undirected: true });
  assert.deepEqual(detours([]), new Set());
  assert.deepEqual(detours([wire('start', 'a'), wire('a', 'b'), direct]), new Set());
  assert.deepEqual(detours([wire('start', 'a'), wire('a', 'b'), wire('b', 'c'), direct]), new Set([direct]));
  // A line without a direction leads nowhere by itself.
  assert.deepEqual(detours([wire('start', 'b'), aside, direct]), new Set());

  const reach = (edges, from) => {
    const found = [from];
    for (const id of found) for (const e of edges) if (e.a === id && !found.includes(e.b)) found.push(e.b);
    return found.sort();
  };
  let seed = 7;
  const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let round = 0; round < 40; round++) {
    const ids = Array.from({ length: 12 }, (_, i) => 't' + String(i).padStart(2, '0'));
    const edges = ids.flatMap((a, i) => ids.slice(i + 1).filter(() => chance() < .4).map(b => wire(a, b)));
    const left = edges.filter(e => !detours(edges).has(e));
    for (const id of ids) assert.deepEqual(reach(left, id), reach(edges, id));
    for (const e of left) assert.ok(!reach(left.filter(x => x !== e), e.a).includes(e.b));
  }
});
