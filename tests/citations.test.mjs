import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { join } from 'node:path';
import { document, pack } from '../core/documents.mjs';
import { matchCitations } from '../cli/citations.mjs';
import { annotate } from '../src/citations.js';

const a = { id: 'a', resource: 'https://example.org/a' };
const b = { id: 'b', resource: 'Public reports from 2024' };
const question = { id: 'why', question: 'Who suggested this?', reason: 'No note names an author.' };

test('citation numbers follow prose order and repeated markers refer to the same entry', () => {
  const tokens = [
    { type: 'paragraph', tokens: [
      { type: 'text', text: 'Start.[^b]' }, { type: 'strong', tokens: [{ type: 'text', text: 'Look.[^a]' }] },
      { type: 'codespan', text: '[^skip]' }, { type: 'link', tokens: [{ type: 'text', text: '[^skip]' }] },
      { type: 'escape', text: '[' }, { type: 'text', text: '^literal]' },
    ] },
    { type: 'table', header: [], rows: [[{ tokens: [{ type: 'text', text: '[^a][^missing]' }] }]] },
    { type: 'list', items: [{ tokens: [{ type: 'text', text: '[^b]' }] }] },
    { type: 'code', text: '[^a]' },
  ];
  const out = annotate(tokens, { citations: [a, b, { resource: 'Another report' }] });
  assert.deepEqual([...out.blocks.values()].flat().map(m => [m.label, m.number]),
    [['b', 1], ['a', 2], ['a', 2], ['missing', undefined], ['b', 1]]);
  assert.deepEqual(out.uncited, [{ resource: 'Another report' }]);
  assert.equal(out.blocks.get(1)[1].item, undefined);
});

test('open questions are visible once in their paragraph or appended if no paragraph matches', () => {
  const para = { type: 'paragraph', text: question.question + ' **Source needed.**' };
  const doc = { openQuestions: [question] };
  assert.deepEqual(annotate([], doc).questions, [question]);
  const out = annotate([para], doc);
  assert.equal(out.gaps.get(0), question);
  assert.deepEqual(out.questions, []);
});

test('a document can cite a source but cannot declare verification or hide an open question', () => {
  const doc = (citations, openQuestions) => document(pack({
    id: 'trial', role: 'report', by: 'team', citations, ...(openQuestions && { openQuestions }),
  }, '# Trial\n\nSee the report.[^a]'));
  assert.throws(() => doc([a, a]));
  assert.throws(() => doc([{ ...a, match: { excerpt: 'self-asserted' } }]));
  assert.throws(() => doc([a], [question, question]));
  assert.throws(() => doc([a], [{ ...question, reason: ' ' }]));
  assert.deepEqual(doc([a]).sources, [a.resource]);
  assert.notEqual(doc([a]).basis, doc([b]).basis);
  assert.notEqual(doc([a]).basis, doc([a], [question]).basis);
  assert.equal(doc([a]).basis, doc([{ ...a, title: 'Edited title' }]).basis);
});

function trial(t) {
  const root = mkdtempSync(join(tmpdir(), 'mm-sources-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, 'policy.json');
  const env = {
    PATH: process.env.PATH, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Example', GIT_AUTHOR_EMAIL: 'team@example.invalid',
    GIT_COMMITTER_NAME: 'Example', GIT_COMMITTER_EMAIL: 'team@example.invalid',
  };
  const git = (args, input = '') => execFileSync('git', args, { cwd: root, env, input, encoding: 'utf8' }).trim();
  git(['init', '-q', '--bare', '--object-format=sha1', 'store']);
  const make = body => {
    const blob = git(['-C', 'store', 'hash-object', '-w', '--stdin'], body);
    const tree = git(['-C', 'store', 'mktree'], '100644 blob ' + blob + '\tnote ;.md\n120000 blob ' + blob + '\tlink\n');
    const commit = git(['-C', 'store', 'commit-tree', tree, '-m', 'Test']);
    return { blob, commit, ref: 'swh:1:cnt:' + blob + ';anchor=swh:1:rev:' + commit + ';path=/note%20%3B.md;lines=2' };
  };
  const old = make('Summary\nOriginal\n\nNever export this line\n');
  const now = make('Summary\nUpdated\n');
  const run = (resource, config = {}, approved = [resource]) => {
    const nodes = [{ citations: [{ id: 'manual', resource }] }];
    writeFileSync(file, JSON.stringify([{ repo: 'store', references: approved, ...config }]));
    matchCitations(nodes, file);
    return nodes[0].citations[0].match;
  };
  return { old, now, run };
}

test('match exact old bytes, disclose only explicit lines, preserve a blank line', t => {
  const { old, now, run } = trial(t);
  assert.deepEqual(run(old.ref), { file: 'note ;.md', commit: old.commit, lines: '2' });
  assert.equal(run(old.ref, { includeLines: true }).excerpt, 'Original');
  assert.equal(run(now.ref, { includeLines: true }).excerpt, 'Updated');
  assert.equal(run(old.ref.replace('lines=2', 'lines=3'), { includeLines: true }).excerpt, '');
  const range = run(old.ref + '-3', { includeLines: true, github: 'example/manual' });
  assert.equal(range.excerpt, 'Original\n');
  assert.ok(range.href.endsWith('/' + old.commit + '/note%20%3B.md?plain=1#L2-L3'));
  const whole = run(old.ref.split(';lines=')[0], { includeLines: true });
  assert.deepEqual(whole, { file: 'note ;.md', commit: old.commit });
});

test('reject a changed file, a stale policy, unsafe paths and unsupported selectors', t => {
  const { old, now, run } = trial(t);
  const ref = old.ref;
  const rejected = /Cannot verify citations/;
  for (const bad of [ref.replace(old.commit, now.commit), ref.replace(old.blob, now.blob),
    ref.replace('note%20%3B.md', 'link'), ref.replace('/note', '/%2E%2E/note'), ref + ';lines=1',
    ref.replace('lines=2', 'lines=5'), ref.replace('lines=2', 'lines=2-1'), ref + ';origin=https://example.org'])
    assert.throws(() => run(bad), rejected);
  assert.throws(() => run(now.ref, {}, [old.ref]), rejected);
  assert.throws(() => run(ref, {}, [ref, now.ref]), rejected);
  assert.throws(() => run(ref, {}, [ref, ref]), rejected);
  assert.throws(() => run(ref, { github: 'bad/input/extra' }), rejected);
  assert.throws(() => run(ref, { includeLines: 'yes' }), rejected);
});
