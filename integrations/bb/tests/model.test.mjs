import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compile, viewportFor } from '../skills/meatmap/scripts/core/model.mjs';

const fixture = JSON.parse(readFileSync(new URL('./first-map.json', import.meta.url), 'utf8'));

test('indexes the graph without mutating the input', () => {
  const data = structuredClone(fixture);
  const model = compile(data);
  assert.deepEqual(data, fixture);
  assert.deepEqual(model.adjacent.get('choose').map((i) => [i.peer.id, i.out]), [
    ['request', false],
    ['proof', true],
  ]);
  assert.ok(model.term.get('choose').includes('choose'));
  assert.deepEqual(model.stateLists.active.map((n) => n.id), ['goal']);
  assert.deepEqual(model.stateLists.me.map((n) => n.id), ['proof']);
  assert.deepEqual(model.stateLists.them.map((n) => n.id), ['photo']);
  assert.deepEqual(model.stateLists.idea.map((n) => n.id), ['idea']);
});
test('keeps focus within the map for small and large readers', () => {
  for (const w of [360, 710, 1100]) {
    const v = viewportFor([0, 0, 2, 2], w, 620);
    assert.ok(v.zoom > 0);
    assert.ok(v.x > 0);
    assert.ok(v.y > 0);
  }
});
test('rejects broken references', () => {
  const bad = [
    (d) => d.nodes.push(d.nodes[0]),
    (d) => (d.nodes[0].state = 'unknown'),
    (d) => (d.nodes[0].sources[0].thread = 'unknown'),
    (d) => (d.edges[0].to = 'unknown'),
    (d) => d.paths.exhibit.steps.push('unknown'),
  ];
  for (const change of bad) {
    const data = structuredClone(fixture);
    change(data);
    assert.throws(() => compile(data));
  }
});
