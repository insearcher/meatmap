import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { document, pack, parseProject, pin } from '../skills/meatmap/scripts/shared/core/documents.mjs';
import { documentStory } from '../skills/meatmap/scripts/adapters/document-view.mjs';
import { packArticles } from '../skills/meatmap/scripts/cli/present.mjs';

const paths = (a, b, cover) => [
  { id: 'evidence', title: 'What did we check?', tag: 'Proof', desc: 'Read back to the source.', members: [b, a] },
  { id: 'review', title: 'What changed?', tag: 'Review', members: [b, cover] },
];
const main = (extra = {}) => pack({
  id: 'main', groups: [{ id: 'cover', members: ['a', 'b'] }], startFolded: true, ...extra,
}, '# Contents');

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

test('overlapping paths preserve historical pins, stages, layouts and article reuse in both storage modes', t => {
  const dir = mkdtempSync(join(tmpdir(), 'mm-paths-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ['docs', 'editions', 'events', 'views']) mkdirSync(join(dir, name));
  const files = project();
  for (const [file, text] of files) writeFileSync(join(dir, file), text);
  const story = documentStory(dir, {}), original = story.frames[0];
  assert.ok(!Object.hasOwn(original, 'paths'));
  const expected = paths('a', 'b', 'cover');
  writeFileSync(join(dir, 'views/main.md'), main({ paths: expected }));
  const current = documentStory(dir, {}).frames[0];
  assert.deepEqual(current, { ...original, paths: expected });
  assert.equal(JSON.stringify(documentStory(dir, {}).frames[0]), JSON.stringify(current));
  const [old] = parseProject(files).archive;
  assert.deepEqual(current.graph.map(e => [e.type, e.edition]), [['refs', old.revision], ['uses', old.revision]]);
  assert.deepEqual(current.views[1].internal, [0, 1]);
  assert.equal(current.nodes.find(n => n.id === 'b').freshness, 'review');
  story.frames.push(current);
  story.start = 1;
  for (const mode of ['inline', 'bb']) {
    const { index, articles } = packArticles(story, mode);
    assert.equal(articles.size, 3);
    assert.ok(!Object.hasOwn(index.frames[0], 'paths'));
    assert.deepEqual(index.frames[1].paths, expected);
    assert.deepEqual(index.frames[0].nodes, index.frames[1].nodes);
  }
});
