import assert from 'node:assert/strict';
import test from 'node:test';
import { atStep, cardFor, foldedView } from '../src/stage.js';

test('a map opens on its topics only when there is something to fold', () => {
  const view = (id, ids, groups = []) => ({ id, ids: new Set(ids), groups: new Map(groups), ns: ids.map(id => ({ id })) });
  const full = view('main', ['a', 'b', 'c']);
  const topics = { ...view('main:fold', ['a', 'b'], [['b', ['c']]]), initial: 'a' };
  assert.equal(foldedView([full, topics]), 1);
  assert.equal(foldedView([full]), -1);
  // At an early stage the topic can have no members yet, or no view at all.
  assert.equal(foldedView([full, view('main:fold', ['a', 'b'])]), -1);
  assert.equal(foldedView([full, null]), -1);
  assert.equal(cardFor(topics, 'a'), 'a');
  assert.equal(cardFor(topics, 'c'), 'b');
  assert.equal(cardFor(topics, 'gone'), 'a');
  assert.equal(cardFor({ ...topics, initial: 'c' }, 'gone'), 'a');
});

test('a folded wire keeps only the evidence available at the selected step', () => {
  const map = {
    nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c', step: 2 }],
    steps: [{ focus: 'a', src: 'first' }, { focus: 'a', src: 'second' }],
    graph: [{ a: 'a', b: 'c', type: 'uses' }, { a: 'a', b: 'b', type: 'link' }],
    views: [{
      ns: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 1, y: 0 }],
      es: [{ a: 'a', b: 'b', raw: [0, 1], pinned: true }],
      groups: [{ id: 'b', members: ['c'] }],
    }],
    paths: [{ members: ['a', 'c'] }],
  };
  const by = new Map(map.nodes.map(n => [n.id, n]));
  const first = atStep(map, by, 1);
  assert.deepEqual(first.graph, [map.graph[1]]);
  assert.deepEqual(first.views[0].es[0].raw, [0]);
  assert.equal(first.views[0].es[0].pinned, false);
  assert.equal(first.views[0].groups.size, 0);
  assert.deepEqual([...first.sources.get('a')], ['first']);
  assert.deepEqual(first.paths, []);
  const second = atStep(map, by, 2);
  assert.deepEqual(second.graph, map.graph);
  assert.deepEqual(second.views[0].es[0].raw, [0, 1]);
  assert.ok(second.views[0].es[0].pinned);
  assert.deepEqual(second.views[0].groups.get('b'), ['c']);
  assert.deepEqual(second.paths, map.paths);
  assert.deepEqual(atStep(map, by, 1).graph, first.graph);
  map.views[0].ns.reverse()[0].x = -1;
  assert.throws(() => atStep(map, by, 1), /left-to-right/);
});
