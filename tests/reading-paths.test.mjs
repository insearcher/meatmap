import test from 'node:test';
import assert from 'node:assert/strict';
import { document, pack, parseProject, pin } from '../core/documents.mjs';
import { readingPaths } from '../core/reading-paths.mjs';
import { pathsAtStep } from '../src/path-view.js';
import { markPath } from '../core/highlight.mjs';
import { layoutView } from '../core/overview.mjs';
import { viewFlowsRight } from '../core/direction.mjs';
import { cardSize } from '../core/card-data.mjs';
import { visibleWires } from '../src/visible-wires.js';

const paths = (a, b, cover) => [
  { id: 'evidence', title: 'What did we check?', tag: 'Proof', desc: 'Read back to the source.', members: [b, a] },
  { id: 'review', title: 'What changed?', tag: 'Review', members: [b, cover] },
];
const main = (extra = {}) => pack({
  id: 'main', groups: [{ id: 'cover', members: ['a', 'b'] }], startFolded: true, ...extra,
}, '# Contents');

test('paths stay hidden until complete and cannot introduce a shortcut or reverse an input', () => {
  const list = paths('a', 'b', 'c');
  const graph = [
    { a: 'a', b: 'b', type: 'uses' }, { a: 'b', b: 'a', type: 'refs' },
    { a: 'a', b: 'c', type: 'refs' },
  ];
  assert.deepEqual(pathsAtStep(undefined, () => true), []);
  assert.deepEqual(pathsAtStep(list, k => k === 'a'), []);
  assert.deepEqual(pathsAtStep(list, k => k !== 'c'), [list[0]]);
  const view = layoutView({ id: 'main', order: ['a','b','c'], groups: [] }, graph, cardSize);
  view.groups = new Map();
  const before = structuredClone(view);
  const first = markPath(list[0], view, graph);
  assert.ok(viewFlowsRight(view, cardSize));
  assert.equal(first.marked.size, 2);
  assert.deepEqual(visibleWires(view.es).filter(w => w.raw.some(i => first.sources.has(i)))
    .map(w => [w.a, w.b, w.raw]), [['a', 'b', [0, 1]]]);
  assert.equal(markPath(list[1], view, graph).sources.size, 0);
  assert.deepEqual(markPath(list[0], view, graph), first);
  assert.deepEqual(before, view);
  assert.equal(markPath(null, view, graph), null);
});

function project() {
  const source = pack({ id: 'a', role: 'task', by: 'Team' }, '# Source\n\nOriginal request.');
  const old = document(source);
  const review = pack({
    id: 'b', role: 'report', by: 'Team', step: 2, uses: [pin(old)],
    links: [{ from: 'a', rel: 'answers', why: 'Review', edition: old.revision }],
  }, '# Result\n\nFindings.');
  const event = (step, focus) => pack({ step, focus, origin: 'reconstructed' }, '# Stage ' + step);
  return new Map([
    ['project.md', pack({ schema: 'meatmap/1', id: 'demo' }, '# Demo')],
    ['docs/a.md', source.replace('Original', 'Revised')],
    ['docs/b.md', review],
    ['docs/cover.md', pack({ id: 'cover', role: 'synthesis', by: 'Team', step: 2 }, '# Cover\n\nSummary.')],
    ['editions/' + old.revision + '.md', source],
    ['events/1.md', event(1, 'a')], ['events/2.md', event(2, 'b')],
    ['views/main.md', main()],
  ]);
}

test('a main view needs no folding or manual order to carry paths', () => {
  const files = project();
  files.delete('views/main.md');
  const original = parseProject(files).main;
  assert.ok(!Object.hasOwn(original, 'paths'));
  for (const list of [[], paths('a', 'b', 'cover')]) {
    files.set('views/main.md', pack({ id: 'main', paths: list }, '# Demo'));
    assert.deepEqual(parseProject(files).main, { ...original, paths: list });
  }
});

test('only views/main.md can declare paths, using current article IDs', () => {
  const list = paths('a', 'b', 'cover');
  for (const [file, text] of [
    ['views/other.md', pack({ id: 'other', paths: list }, '# Other')],
    ['project.md', pack({ schema: 'meatmap/1', id: 'demo', paths: list }, '# Demo')],
    ['docs/a.md', pack({ id: 'a', role: 'task', by: 'Team', paths: list }, '# A\n\nNote')],
  ]) assert.throws(() => parseProject(project().set(file, text)), /main.md|field/);
  const old = document(pack({ id: 'retired', role: 'task', by: 'Team' }, '# Old\n\nNote'));
  const input = project().set('editions/' + old.revision + '.md', old.md);
  for (const member of [7, 'retired', 'missing', old.revision, 'review', 'a']) {
    input.set('views/main.md', main({ paths: paths('a', member, 'cover') }));
    assert.throws(() => parseProject(input), /member/);
  }
});

test('path shape, unique IDs, distinct members and single-line labels are enforced', () => {
  const p = paths('a', 'b', 'c')[0];
  for (const bad of [null, {}, [null], [p, p], ...[
    { id: 'constructor' }, { id: '0x' }, { id: 'x'.repeat(82) }, { title: '' }, { tag: '  ' },
    { title: 'two\nlines' }, { desc: null }, { tag: undefined }, { desc: '\ud800' },
    { members: 'a,b' }, { members: ['a'] }, { members: ['a', 'b', 'a'] }, { extra: 'no' },
  ].map(patch => [{ ...p, ...patch }])]) {
    assert.throws(() => readingPaths(bad, k => k), /path|field/);
  }
});

test('bounds are inclusive and apply before resolving large membership lists', () => {
  const p = {
    id: 'a', title: 't'.repeat(200), tag: 'x'.repeat(32), desc: 'd'.repeat(512),
    members: Array.from({ length: 1000 }, (_, i) => 'm' + i),
  };
  const list = Array.from({ length: 32 }, (_, i) => ({ ...p, id: 'p' + i }));
  assert.deepEqual(readingPaths(list, k => k), list);
  assert.throws(() => readingPaths([...list, p], k => k), /32/);
  for (const key of ['title', 'tag', 'desc']) {
    assert.throws(() => readingPaths([{ ...p, [key]: p[key] + 'x' }], k => k), /text/);
  }
  assert.throws(() => readingPaths([{ ...p, members: [...p.members, 'last'] }], assert.fail), /1000/);
});
