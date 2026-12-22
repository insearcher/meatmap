import assert from 'node:assert/strict';
import test from 'node:test';
import { atStep } from '../src/stage.js';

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
