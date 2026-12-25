import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  statSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initProject } from '../skills/meatmap/scripts/cli/edit.mjs';
import { pack, hash } from '../skills/meatmap/scripts/shared/core/documents.mjs';
import { documentStory } from '../skills/meatmap/scripts/adapters/document-view.mjs';
import { packArticles, render } from '../skills/meatmap/scripts/cli/present.mjs';
import { writeBB } from '../skills/meatmap/scripts/cli/bb.mjs';

const cli = fileURLToPath(new URL('./helper-cli.mjs', import.meta.url));
function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'mm-storage-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'project');
  initProject(dir, 'example', 'Original', 'Only once.');
  const put = (note, state = 'active') => {
    const text = pack({ id: 'report', role: 'report', by: 'Team', state }, '# Report\n\n' + note);
    writeFileSync(join(dir, 'docs/report.md'), text);
  };
  put('Previous report.');
  const model = documentStory(dir, {});
  model.frames[0].sha = '1'.repeat(40);
  put('New report.');
  const updated = documentStory(dir, {}).frames[0];
  model.frames.push(updated);
  model.start = 1;
  return { root, dir, model, put };
}

test('a retelling and a reconstruction are independent across document versions and storage modes', (t) => {
  const { dir } = project(t);
  const kinds = [
    { origin: 'recorded', textKind: 'summary' },
    { origin: 'reconstructed', textKind: 'original' },
    { origin: 'example' },
    {},
  ];
  const story = documentStory(dir, {});
  story.frames = kinds.map((fields, i) => {
    const meta = { id: 'report', role: 'report', by: 'Team', ...fields };
    writeFileSync(join(dir, 'docs/report.md'), pack(meta, '# Report\n\nOne finding.'));
    return { ...documentStory(dir, {}).frames[0], sha: String(i).repeat(40) };
  });
  for (const model of [story, ...['inline', 'bb'].map((mode) => packArticles(story, mode).index)]) {
    for (const [i, frame] of model.frames.entries()) {
      const report = frame.nodes.find((n) => n.id === 'report');
      assert.equal(report.origin, kinds[i].origin);
      assert.equal(report.textKind, kinds[i].textKind);
      assert.equal('body' in report, model === story);
    }
  }
});

test('portable history stores display text once while preserving per-frame metadata and editions', (t) => {
  const { model, put, dir } = project(t);
  model.frames[1].sha = '2'.repeat(40);
  put('New report.', 'done');
  model.frames.push(documentStory(dir, {}).frames[0]);
  const html = render(model);
  const snapshot = JSON.parse(html.split('id="graph-data">')[1].split('</script>')[0]);
  assert.equal(snapshot.storage, 'inline');
  assert.equal(Object.keys(snapshot.articles).length, 3);
  assert.equal(html.split('Only once.').length, 2);
  for (const [i, frame] of snapshot.frames.entries()) {
    for (const [j, { article, ...node }] of frame.nodes.entries()) {
      assert.equal(hash(snapshot.articles[article]), article);
      assert.deepEqual(
        { ...node, body: snapshot.articles[article] },
        JSON.parse(JSON.stringify(model.frames[i].nodes[j])),
      );
    }
  }
  const reports = snapshot.frames.map((f) => f.nodes.find((n) => n.id === 'report'));
  assert.notEqual(reports[1].revision, reports[2].revision);
  assert.equal(reports[1].article, reports[2].article);
  assert(!render(documentStory(dir, {})).includes('Previous report.'));
});

test('lazy CLI builds a private, body-free index and never advertises it as standalone HTML', (t) => {
  const { dir, root } = project(t);
  const out = execFileSync(process.execPath, [cli, 'bb', dir, '--lazy', '--name', 'sample'], {
    env: { ...process.env, BB_THREAD_STORAGE: root },
    encoding: 'utf8',
  });
  assert.match(out, /^reports\/meatmap-sample\.json · \d+ documents · /m);
  assert.doesNotMatch(out, /::|inline-vis|undefined/);
  const stem = join(root, 'reports/meatmap-sample');
  const text = readFileSync(stem + '.json', 'utf8');
  assert.doesNotMatch(text, /New report\.|Only once\.|"body"|"articles"|"md"/);
  assert.equal(statSync(stem + '.json').mode & 0o077, 0);
  for (const node of JSON.parse(text).frames[0].nodes) {
    const path = join(stem + '.articles', node.article + '.md');
    assert.equal(statSync(path).mode & 0o077, 0);
    assert.equal(hash(readFileSync(path)), node.article);
  }
});

test('one small correction in a large history stays below the BB limit in both modes', (t) => {
  const { dir, root, put } = project(t);
  for (let i = 0; i < 6; i++) {
    const id = 'paper' + i;
    writeFileSync(
      join(dir, 'docs', id + '.md'),
      pack({ id, role: 'report', by: 'Team' }, '# Paper ' + i + '\n\n' + 'x'.repeat(450000)),
    );
  }
  const model = documentStory(dir, {});
  model.frames[0].sha = '1'.repeat(40);
  put('One correction.');
  model.frames.push(documentStory(dir, {}).frames[0]);
  model.start = 1;
  assert(Buffer.byteLength(JSON.stringify(model)) > 5 * 1024 * 1024);
  const html = writeBB(model, 'large', root);
  const index = writeBB(model, 'large', root, { lazy: true });
  assert(html.bytes < 5 * 1024 * 1024);
  assert(index.bytes < 32 * 1024);
  assert.equal(readdirSync(join(root, 'reports/meatmap-large.articles')).length, 9);
});

test('incomplete or conflicting writes cannot replace a working index or escape its folder', (t) => {
  const { model, root, dir } = project(t);
  const save = (data) => writeBB(data, 'current', root, { lazy: true });
  assert.throws(() => save({ version: 2 }), /document project/);
  const result = save(model);
  const text = readFileSync(join(root, result.file), 'utf8');
  const folder = join(root, 'reports/meatmap-current.articles');
  const names = readdirSync(folder);
  assert.equal(names.length, 3);
  const before = names.map((k) => statSync(join(folder, k)).ino);
  save(model);
  assert.deepEqual(
    names.map((k) => statSync(join(folder, k)).ino),
    before,
  );
  const conflict = structuredClone(model);
  conflict.frames[0].nodes.find((n) => n.id === 'start').body += 'Changed without a new revision';
  assert.throws(() => save(conflict), /inconsistent/);
  writeFileSync(join(folder, names[0]), 'different');
  assert.throws(() => save({ ...model, start: 0 }), /conflicting/);
  assert.equal(readFileSync(join(root, result.file), 'utf8'), text);
  symlinkSync(dir, join(root, 'reports/meatmap-other.articles'));
  assert.throws(() => writeBB(model, 'other', root, { lazy: true }), /unsafe/);
  assert.deepEqual(readdirSync(dir).sort(), ['docs', 'project.md']);
});
