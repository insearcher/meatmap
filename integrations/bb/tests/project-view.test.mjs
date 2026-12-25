import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspect } from '../skills/meatmap/scripts/core/graph.mjs';
import { project } from '../skills/meatmap/scripts/cli/present.mjs';
import { withTopics } from '../skills/meatmap/scripts/core/topics.mjs';
import { flowFrames, flowsRight, wholeProject } from '../skills/meatmap/scripts/core/flow.mjs';
import { compile, initialRoute, projectViewport, DX, DY, W, H } from '../skills/meatmap/scripts/core/model.mjs';

function snapshot(prefix, count) {
  const files = new Map();
  for (let i = 0; i < count; i++) {
    const id = prefix + i;
    const kind = i ? 'uses: ' + prefix + Math.floor((i - 1) / 3) : 'kind: goal';
    const context = i > 5 && i % 4 === 0 ? '\nrefs: ' + prefix + (i - 1) : '';
    files.set(id + '.md', '---\n' + kind + context + '\nsource: ' + id + '/1\n---\n# ' + id + '\nDetails');
  }
  return { graph: inspect(files), inbox: [] };
}
const wide = (n) => [n.x, n.y];
const narrow = (n) => n.compact;
const extent = (frame, xy) => compile({
  ...frame,
  nodes: frame.nodes.map((n) => ({ ...n, x: xy(n)[0], y: xy(n)[1] })),
  edges: frame.edges.map((e) => xy === wide || !e.smallRoute ? e : { ...e, via: undefined, ...e.smallRoute }),
}).all;

function assertRight(frame) {
  const { lookup } = compile(frame);
  assert.ok(flowsRight(frame));
  for (const n of frame.nodes) assert.deepEqual(n.compact, [n.x, n.y]);
  for (const e of frame.edges) {
    assert.equal(e.ports, 'rl');
    assert.equal(e.smallRoute, undefined);
    if (e.undirected) assert.equal(e.type, 'refs');
    const a = lookup.get(e.undirected ? e.to : e.from);
    const b = lookup.get(e.undirected ? e.from : e.to);
    const xs = [a.x * DX + W / 2, ...(e.via || []).map(([x]) => x * DX), b.x * DX - W / 2];
    for (let i = 1; i < xs.length; i++) assert.ok(xs[i - 1] < xs[i], e.from + ' → ' + e.to);
  }
}

test('a standalone v1 map retains its steps and untyped links when unfolded', () => {
  const old = JSON.parse(readFileSync(new URL('./first-map.json', import.meta.url), 'utf8'));
  const data = wholeProject(old);
  assertRight(data);
  assert.deepEqual(data.paths, old.paths);
  assert.equal(data.edges.length, old.edges.length);
  const loop = { from: 'proof', to: 'goal', action: 'Refer to the start' };
  const cyclic = wholeProject({ ...old, edges: [...old.edges, loop] });
  assert.ok(flowsRight(cyclic));
  assert.equal(cyclic.edges.filter((e) => e.undirected).length, 1);
  assert.deepEqual(cyclic.edges.map((e) => e.action), [...old.edges, loop].map((e) => e.action));
});

test('one project opens with every individual note and fork in view on both canvases', () => {
  const input = snapshot('branch', 110);
  const [frame] = project([input]).frames;
  assert.equal(frame.groups.length, 1);
  assertRight(frame);
  const id = (n) => n.id;
  const link = (e) => [e.from, e.to, e.type];
  assert.deepEqual(frame.nodes.map(id), input.graph.nodes.map(id));
  assert.deepEqual(frame.edges.map(link), input.graph.edges.map(link));
  assert.deepEqual(frame.nodes.map((n) => n.evidence), input.graph.nodes.map((n) => n.sources));
  for (const [width, height, xy] of [[320, 360, narrow], [564, 530, narrow], [565, 348, wide], [1010, 461, wide]]) {
    const view = projectViewport(extent(frame, xy), width, height);
    const coords = frame.nodes.map(xy);
    assert.equal(new Set(coords.map(String)).size, frame.nodes.length);
    for (const [x, y] of coords) {
      assert.ok(view.x + (x * DX - W / 2) * view.zoom >= 0);
      assert.ok(view.x + (x * DX + W / 2) * view.zoom <= width);
      assert.ok(view.y + (y * DY - H / 2) * view.zoom >= 0);
      assert.ok(view.y + (y * DY + H / 2) * view.zoom <= height - 52);
    }
  }
});

test('one origin, a vertical fork, a join, and a long unbroken continuation', () => {
  const files = new Map([
    ['goal.md', '---\nkind: goal\n---\n# Start'],
    ['up.md', '---\nuses: goal\n---\n# Branch A'],
    ['down.md', '---\nuses: goal\n---\n# Branch B'],
    ['join.md', '---\nuses: down, up\n---\n# Join'],
  ]);
  for (let i = 0; i < 32; i++) {
    files.set('step' + i + '.md', '---\nuses: ' + (i ? 'step' + (i - 1) : 'join') + '\n---\n# Follow-up');
  }
  const [frame] = project([{ graph: inspect(files), inbox: [] }]).frames;
  assertRight(frame);
  const { lookup } = compile(frame);
  const [start, a, b, join] = ['goal', 'up', 'down', 'join'].map((id) => lookup.get(id));
  assert.equal(frame.groups[0].root, 'goal');
  assert.equal(start.x, 0);
  assert.equal(a.x, b.x);
  assert.ok(Math.abs(a.y - b.y) * DY > H);
  assert.equal(start.y, (a.y + b.y) / 2);
  assert.equal(join.y, start.y);
  for (let i = 0; i < 32; i++) assert.equal(lookup.get('step' + i).y, join.y);
  assert.deepEqual(wholeProject(frame).nodes, frame.nodes);
});

test('a cycle of references retains provenance and cannot turn a dependency around', () => {
  const files = new Map([
    ['a.md', '---\nkind: goal\nrefs: b\n---\n# A'],
    ['b.md', '---\nuses: a\n---\n# B'],
    ['c.md', '---\nrefs: b\n---\n# C'],
  ]);
  const [frame] = project([{ graph: inspect(files), inbox: [] }]).frames;
  assertRight(frame);
  assert.equal(frame.edges.length, 3);
  const [back] = frame.edges.filter((e) => e.undirected);
  assert.deepEqual([back.from, back.to, back.type], ['b', 'a', 'refs']);
  assert.ok(back.via.length);
  assert.ok(back.dash);
  assert.deepEqual(compile(frame).lookup.get('a').refs, ['b']);
  assert.equal(compile(frame).adjacent.get('b').find((e) => e.undirected).out, true);
});

test('a later cycle leaves the direction of an earlier reference intact', () => {
  const snap = (b) => ({
    graph: inspect(new Map([['a.md', '---\nrefs: b\n---\n# A'], ['b.md', b]])),
    inbox: [],
  });
  const [before, after] = project([snap('# B'), snap('---\nuses: a\n---\n# B')]).frames;
  assertRight(before);
  assertRight(after);
  assert.equal(before.edges[0].undirected, undefined);
  assert.equal(before.groups[0].root, 'b');
  assert.equal(after.edges.find((e) => e.type === 'refs').undirected, true);
  assert.equal(after.groups[0].root, 'a');
});

test('positions are recomputed when a dependency changes direction between revisions', () => {
  const snap = (a, b) => ({
    graph: inspect(new Map([[a + '.md', '# Parent'], [b + '.md', '---\nuses: ' + a + '\n---\n# Child']])),
    inbox: [],
  });
  const frames = project([snap('a', 'b'), snap('b', 'a')]).frames;
  for (const f of frames) assertRight(f);
  assert.deepEqual(frames.map((f) => f.groups[0].root), ['a', 'b']);
  const legacy = structuredClone(frames[0]);
  legacy.edges[0].via = [[0.59, 0], [0.48, 0]];
  assert.equal(flowsRight(legacy), false);
  const [repaired] = flowFrames([legacy]);
  assertRight(repaired);
  assert.equal(repaired.edges[0].via, undefined);
  assert.equal(legacy.edges[0].via.length, 2);
});

test('manually reversed topic grids preserve labels and steps but obey the reading direction', () => {
  const [base] = project([snapshot('t', 7)]).frames;
  const f = withTopics(base, [{
    id: 'named',
    tab: 'Keep',
    grid: base.nodes.map((n, i) => [n.id, -i, 0]),
    walk: ['t0', 't2', 't6'],
  }]);
  assertRight(f);
  assert.deepEqual(f.paths.named.steps, ['t0', 't2', 't6']);
  assert.equal(f.groups[0].tab, 'Keep');
});

test('authored topics stay navigable without selecting the first set of nine on open', () => {
  const [frame] = project([snapshot('node', 21)]).frames;
  const grid = frame.nodes.map((_, i) => ['node' + i, i, 0]);
  const out = withTopics(frame, [
    { id: 'one', tab: 'First', grid: grid.slice(0, 9) },
    { id: 'two', tab: 'Next', grid: grid.slice(9) },
  ]);
  assert.equal(initialRoute(out), 'all');
  assert.equal(compile(out).byGroup.size, 2);
  assert.ok(extent(out, wide)[2] > out.groups[0].focus[2]);
  assert.equal(initialRoute({ ...out, format: 'legacy' }), 'one');
  const straight = out.edges.find((e) => e.from === grid[0][0] && e.to === grid[1][0]);
  assert.ok(straight);
  assert.equal(straight.via, undefined);
});

test('revisions preserve positions for the same branch without leaking nodes between projects', () => {
  const [first, next] = project([snapshot('a', 31), snapshot('a', 35)]).frames;
  const other = project([snapshot('b', 32)]).frames[0];
  assert.ok(other.nodes.every((n) => n.id.startsWith('b')));
  const latest = compile(next);
  for (const n of first.nodes) {
    const after = latest.lookup.get(n.id);
    assert.deepEqual(wide(n), wide(after));
    assert.deepEqual(n.compact, after.compact);
  }
  assert.equal(first.nodes.length, 31);
  assert.equal(first.edges.length, snapshot('a', 31).graph.edges.length);
  const positions = (n) => [n.id, n.x, n.y, n.compact];
  assert.deepEqual(next.nodes.map(positions), project([snapshot('a', 35)]).frames[0].nodes.map(positions));
  assert.equal(next.nodes.filter((n) => n.delta === 'added').length, 4);
});

test('explicit placements and very tall graphs fit the viewport without a three-column crop', () => {
  const placed = { p0: [-8, 2], p1: [15, 400] };
  const [frame] = project([snapshot('p', 2)], { placed }).frames;
  assert.deepEqual(frame.groups[0].focus, [-8, 2, 15, 400]);
  const view = projectViewport(compile(frame).all, 340, 396);
  assert.ok(view.zoom > 0 && view.zoom < 0.065);
  assert.ok(view.y + (400 * DY + H / 2) * view.zoom < 396);
});
