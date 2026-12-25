import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { document, pack, parseProject, pin } from '../skills/meatmap/scripts/shared/core/documents.mjs';
import { documentData } from '../skills/meatmap/scripts/shared/core/document-data.mjs';
import { projectFiles } from '../skills/meatmap/scripts/adapters/project-files.mjs';
import { proposeQuestions } from '../skills/meatmap/scripts/engine/questions.mjs';

const article = (id, kind, title) => ({ id, kind, title });
const ref = (a, b, rel) => ({ a, b, type: 'refs', rel });
const input = (a, b) => ({ a, b, type: 'uses', rel: 'input' });

// Two returns, one rental. No titles are questions and there are no saved routes.
function rental() {
  const articles = [
    article('choice', 'decision', 'Close the rental'),
    article('vehicle', 'task', 'Check the return'),
    article('deposit', 'task', 'Check the return'),
    article('checkin', 'report', 'The bicycle was checked in.'),
    article('refund', 'report', 'The deposit was refunded'),
    article('review', 'synthesis', 'End of rental'),
  ];
  const links = [
    ref('choice', 'vehicle', 'requests'), ref('choice', 'deposit', 'requests'),
    ref('vehicle', 'checkin', 'answers'), ref('deposit', 'refund', 'answers'),
    ref('checkin', 'review', 'reviews'), ref('refund', 'review', 'reviews'),
    ref('vehicle', 'refund', 'context'),
  ];
  return { articles, links };
}

test('one request and review can support two independently worded checks', () => {
  const data = rental();
  data.links.push(input('deposit', 'refund'));
  const original = structuredClone(data);
  const first = proposeQuestions(data);
  assert.deepEqual(first.paths.map(p => [p.title, p.members]), [
    ['Was the deposit refunded?', ['choice', 'deposit', 'refund', 'review']],
    ['Was the bicycle checked in?', ['choice', 'vehicle', 'checkin', 'review']],
  ]);
  assert.deepEqual(first.evidence.map(e => [e.source, e.method, e.edges]), [
    ['refund', 'observation', [1, 3, 5, 7]], ['checkin', 'observation', [0, 2, 4]],
  ]);
  assert.deepEqual(data, original);
  data.articles.reverse().push(article('unrelated', 'report', 'The third bicycle was returned'));
  data.links.reverse();
  assert.deepEqual(proposeQuestions(data).paths, first.paths);
  assert.deepEqual(proposeQuestions({ ...data, around: 'checkin' }).paths, first.paths.slice(1));
  assert.deepEqual(proposeQuestions({ ...data, around: 'review' }).paths, first.paths);
  assert.equal(proposeQuestions({ ...data, limit: 1 }).remaining, 1);
  assert.throws(() => proposeQuestions({ ...data, around: 'unknown' }), /Unknown article/);
});

test('an explicit question wins over a template and independent inputs stay separate', () => {
  const articles = [
    article('move', 'decision', 'Change map direction'),
    article('scroll', 'decision', 'When should a group open?'),
    article('ship', 'task', 'Publish the new reader'),
    article('result', 'report', 'The reader was published'),
  ];
  const links = [input('move', 'ship'), input('scroll', 'ship'), ref('ship', 'result', 'answers')];
  const q = proposeQuestions({ articles, links });
  assert.deepEqual(q.paths.map(p => [p.title, p.members]), [
    ['What did we learn from “Change map direction”?', ['move', 'ship', 'result']],
    ['When should a group open?', ['scroll', 'ship', 'result']],
  ]);
  assert.deepEqual(q.evidence.map(e => e.method), ['template', 'heading']);
  const recap = article('recap', 'synthesis', 'Where did we leave off?');
  const result = proposeQuestions({ articles: [...articles, recap], links: [
    input('scroll', 'recap'), input('move', 'recap'), ref('ship', 'recap', 'context'),
  ] });
  assert.deepEqual(result.paths.map(p => p.members), [['move', 'scroll', 'recap']]);
});

test('context, goals, order and reference cycles cannot supply an answer', () => {
  const articles = [
    article('goal', 'goal', 'Return the equipment'), article('ask', 'question', 'Was it received?'),
    article('note', 'report', 'An unrelated return'),
  ];
  for (const links of [
    [], [input('ask', 'goal'), input('goal', 'note')], [ref('ask', 'note', 'context')],
    [ref('ask', 'note', 'follows')], [ref('ask', 'note', 'answers'), ref('note', 'ask', 'requests')],
  ]) {
    const result = proposeQuestions({ articles, links });
    assert.deepEqual(result.paths, []);
    assert.deepEqual(result.review, [{ id: 'ask', reason: 'no-linked-result' }]);
  }
});

test('competing reports, stale pins and unresolved edits require review', () => {
  const data = rental();
  data.links.push(ref('deposit', 'checkin', 'answers'));
  data.articles[1].revision = 'today';
  data.links[2].edition = 'yesterday';
  const result = proposeQuestions(data);
  assert.deepEqual(result.paths, []);
  assert.deepEqual(result.review, [
    { id: 'deposit', reason: 'several-results' }, { id: 'vehicle', reason: 'outdated-source' },
  ]);
  assert.deepEqual(proposeQuestions({ ...data, around: 'checkin' }).review, result.review);
  assert.deepEqual(proposeQuestions({ ...data, around: 'refund' }).review, result.review.slice(0, 1));
  data.links.pop();
  data.articles[4].freshness = 'review';
  assert.deepEqual(proposeQuestions(data).paths, []);
});

test('a revised report withholds only the outdated joint review while both current checks remain readable', () => {
  const { articles, links } = rental();
  const files = new Map([['project.md', pack({ schema: 'meatmap/1', id: 'rental' }, '# Rental')]]);
  function add(id, role, title) {
    const inputs = links.filter(e => e.b === id && e.rel !== 'context');
    const uses = inputs.map(e => pin(document(files.get('docs/' + e.a + '.md'))));
    const refs = inputs.map(({ a, rel }, i) => ({ from: a, rel, edition: uses[i].edition, why: 'Rental return' }));
    files.set('docs/' + id + '.md', pack({ id, role, by: 'Team', links: refs, uses }, '# ' + title + '\n\n' + title));
  }
  for (const { id, kind, title } of articles) add(id, kind, title);
  const preview = () => {
    const { nodes, graph } = documentData(parseProject(files));
    return proposeQuestions({ articles: nodes, links: graph });
  };
  const before = preview();
  assert.deepEqual(before.paths, proposeQuestions(rental()).paths);
  const old = files.get('docs/refund.md');
  files.set('editions/' + document(old).revision + '.md', old);
  add('refund', 'report', 'The deposit was refunded in part');
  const revised = preview();
  assert.deepEqual(revised.review, [{ id: 'review', reason: 'outdated-source' }]);
  assert.equal(revised.paths[0].title, 'Was the deposit refunded in part?');
  assert.equal(revised.paths[1].title, before.paths[1].title);
  assert.deepEqual(revised.paths.map(p => p.members), before.paths.map(p => p.members.slice(0, -1)));
  add('review', 'synthesis', 'Updated rental balance');
  assert.deepEqual(preview().paths.map(p => p.members), before.paths.map(p => p.members));
});

test('a repeated broad question splits by evidence and long labels keep the distinguishing words', () => {
  const data = rental();
  data.articles[1].title = 'What was returned?';
  data.articles[2].title = 'What was returned ?';
  const narrow = proposeQuestions(data);
  assert.deepEqual(narrow.paths, proposeQuestions(rental()).paths);
  data.articles[1].title = 'What happened when the customer returned the bicycle?';
  data.articles[2].title = 'What happened when the customer returned the trailer?';
  const { paths } = proposeQuestions(data);
  assert.match(paths[0].tag, /trailer/);
  assert.match(paths[1].tag, /bicycle/);
});

test('duplicate questions without distinct observations need editorial review', () => {
  const data = rental();
  data.articles[1].title = 'What was returned?';
  data.articles[2].title = 'What was returned ?';
  data.articles[3].title = data.articles[4].title = 'Return confirmed';
  const first = proposeQuestions({ ...data, around: 'review' });
  assert.deepEqual(first.paths, []);
  assert.deepEqual(first.review.map(r => [r.id, r.reason]), [
    ['deposit', 'ambiguous-wording'], ['vehicle', 'ambiguous-wording'],
  ]);
  const edit = { id: 'deposit', title: 'What happened to the deposit?', tag: 'Refund' };
  const next = proposeQuestions({ ...data, labels: [edit] });
  assert.deepEqual(next.paths.map(p => p.members), first.review.map(r => r.members));
  assert.deepEqual(next.evidence.map(e => e.method), ['editor', 'heading']);
  for (const labels of [
    [edit, edit], [{ ...edit, id: 'elsewhere' }], [{ ...edit, members: ['choice', 'refund'] }],
    [{ ...edit, title: 'No question' }], [{ ...edit, tag: 'x'.repeat(33) }], [{ ...edit, title: 'x\ny?' }],
  ]) assert.throws(() => proposeQuestions({ ...data, labels }));
  assert.throws(() => proposeQuestions({ ...data, around: 'vehicle', labels: [edit] }));
});

test('both local commands preview reusable paths, check the project digest and leave source files alone', t => {
  const dir = mkdtempSync(join(tmpdir(), 'mm-questions-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const sub of ['docs', 'views']) mkdirSync(join(dir, sub));
  const { articles, links } = rental();
  const files = new Map([
    ['project.md', pack({ schema: 'meatmap/1', id: 'rental' }, '# Rental')],
    ['views/main.md', pack({ id: 'main', paths: [
      { id: 'old', title: 'Unrelated saved path', tag: 'Old', members: ['refund', 'vehicle'] },
    ] }, '# Rental')],
  ]);
  for (const { id, kind, title } of articles) {
    const refs = links.filter(e => e.b === id).map(e => ({ from: e.a, rel: e.rel, why: 'Private rationale' }));
    files.set('docs/' + id + '.md', pack({ id, role: kind, by: 'Team', links: refs }, '# ' + title + '\n\nPrivate body'));
  }
  for (const [file, text] of files) writeFileSync(join(dir, file), text);
  function run(script, args = [], input) {
    return spawnSync(process.execPath, [script, 'questions', dir, '--json', ...args], { encoding: 'utf8', input });
  }
  const cli = fileURLToPath(new URL('../skills/meatmap/scripts/project.mjs', import.meta.url));
  const first = run(cli);
  assert.equal(first.status, 0, first.stderr);
  assert.doesNotMatch(first.stdout, /Private|Unrelated saved path/);
  const { paths, digest, evidence } = JSON.parse(first.stdout);
  assert.deepEqual(paths, proposeQuestions(rental()).paths);
  assert.deepEqual(evidence[0].links.map(l => l.rel).sort(), ['answers', 'requests', 'reviews']);
  const labels = [{ id: 'deposit', title: 'Was the deposit returned in full?', tag: 'Refund' }];
  const payload = JSON.stringify({ digest, labels });
  const args = ['--wording', '--around', 'refund'];
  const edited = run(cli, args, payload);
  assert.equal(edited.status, 0, edited.stderr);
  const preview = JSON.parse(edited.stdout);
  assert.deepEqual(preview.paths, [{ ...paths[0], ...labels[0] }]);
  assert.deepEqual(preview.evidence, [{ ...evidence[0], method: 'editor' }]);
  const copy = new Map(files).set('views/main.md', pack({ id: 'main', paths: preview.paths }, '# Rental'));
  assert.deepEqual(parseProject(copy).main.paths, preview.paths);
  assert.deepEqual(projectFiles(dir), files);
  assert.match(run(cli, ['--limit', '33']).stderr, /1 to 32/);
  assert.match(run(cli, args, 'Private malformed input').stderr, /^Expected JSON question labels/);
  writeFileSync(join(dir, 'docs/vehicle.md'), files.get('docs/vehicle.md') + '\nBody edit.');
  assert.match(run(cli, args, payload).stderr, /Project changed/);
});
