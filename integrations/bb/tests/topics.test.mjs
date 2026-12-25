import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from '../skills/meatmap/scripts/core/graph.mjs';
import { project } from '../skills/meatmap/scripts/cli/present.mjs';
import { withTopics } from '../skills/meatmap/scripts/core/topics.mjs';
import { compile, lineage } from '../skills/meatmap/scripts/core/model.mjs';

const graph = inspect(
  new Map([
    ['a.md', '# First'],
    ['b.md', '# Second'],
    ['c.md', '---\nuses: a\n---\n# Third'],
    ['d.md', '---\nrefs: b\n---\n# Fourth'],
  ]),
);
const [frame] = project([{ graph, inbox: [] }]).frames;
const topics = [
  {
    id: 'one',
    tab: 'Cluster 1',
    grid: [
      ['a', 0, 0],
      ['b', 1, 0, 0, 1],
      ['c', 2, 0, 0, 2],
    ],
    walk: ['a', 'b', 'missing', 'c'],
  },
  { id: 'two', tab: 'Cluster 2', grid: [['d', 3, 2]] },
];
test('topics retain a single layout and route right around intervening cards', () => {
  const old = JSON.stringify(frame);
  const f = withTopics(frame, topics);
  assert.equal(JSON.stringify(frame), old);
  const m = compile(f);
  assert.equal(m.nodes.length, 4);
  assert.deepEqual(
    lineage(m, 'c').before.map((n) => n.id),
    ['a'],
  );
  assert.equal(m.edges.length, 2);
  const e = m.edges.find((e) => e.from === 'a');
  assert.equal(e.ports, 'rl');
  assert.equal(e.smallRoute, undefined);
  assert.ok(e.via.every(([x], i) => !i || x > e.via[i - 1][0]));
  assert.ok(e.via[1][1] > 0 && e.via[1][1] === e.via[2][1]);
  assert.ok(e.via[1][0] < m.lookup.get('b').x && e.via[2][0] > m.lookup.get('b').x);
  for (const n of m.nodes) assert.deepEqual(n.compact, [n.x, n.y]);
  assert.deepEqual(m.groups[0].focus, [0, 0, 1.96, 0]);
  assert.deepEqual(m.groups[0].smallFocus, m.groups[0].focus);
  assert.deepEqual(m.paths.one.steps, ['a', 'b', 'c']);
});
test('curated layout cannot drop, overwrite or silently duplicate a note', () => {
  assert.throws(() => withTopics(frame, topics.slice(1)), /missing topic/);
  assert.throws(() => withTopics(frame, [...topics, { ...topics[0], id: 'three' }]), /duplicate slot/);
  assert.throws(() => withTopics(frame, [topics[0], { ...topics[1], id: 'one' }]), /duplicate topic/);
  for (const [x, y, sx, sy] of [
    [0, 0, 3, 4],
    [4, 2, 0, 0],
    [4, 0.2, 0, 3],
  ]) {
    assert.throws(() => withTopics(frame, [topics[0], { ...topics[1], grid: [['d', x, y, sx, sy]] }]), /slot/);
  }
  assert.throws(() => withTopics(frame, [topics[0], { ...topics[1], id: 'all' }]), /invalid topic/);
  assert.throws(() => withTopics(frame, {}));
});