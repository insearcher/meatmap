import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  readFileSync,
  symlinkSync,
  readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construct } from '../skills/meatmap/scripts/cli/construct.mjs';
import { pack, hash, pin, document } from '../skills/meatmap/scripts/shared/core/documents.mjs';
import { projectFiles } from '../skills/meatmap/scripts/adapters/project-files.mjs';

const cli = fileURLToPath(new URL('./helper-cli.mjs', import.meta.url));
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'mm-docs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, 'project files');
  const env = {
    PATH: process.env.PATH,
    HOME: root,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    BB_THREAD_STORAGE: root,
  };
  const command = (...args) =>
    spawnSync(process.execPath, [cli, ...args], { cwd: root, env, encoding: 'utf8' });
  const run = (...args) => {
    const r = command(...args);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: root, env, stdio: 'pipe' },
    );
  const put = (name, md) => writeFileSync(join(folder, name), md);
  run('init', folder, '--id', 'cafe', '--title', 'Cafe', '--goal', 'Could we make lunch faster?');
  return { root, folder, command, run, git, put };
}
const report = (note, more = {}) =>
  pack({ id: 'trial', role: 'report', by: 'Team A', ...more }, '# Trial\n\n' + note);

test('one BB message can start a private map without fetching its target', t => {
  const { root, run, command } = fixture(t);
  const ref = '@thread:thr_cafe#msg=42', dir = join(root, 'seed');
  const init = ['init', dir, '--id', 'cafe', '--title', 'Cafe', '--message'];
  for (const bad of ['@thread:thr_cafe', ref + 'x', ref + '\n', ref + '/secret', 'file:///tmp/work']) {
    assert.equal(command(...init, bad).status, 1);
    assert(!readdirSync(root).includes('seed'));
  }
  run(...init, ref);
  const files = projectFiles(dir);
  assert.equal(files.size, 2);
  const item = document(files.get('docs/start.md'));
  assert.deepEqual(item.materials, [{ kind: 'message', ref, label: 'Starting message' }]);
  assert.equal(command(...init, ref).status, 1);
  assert.deepEqual(projectFiles(dir), files);
  const query = ['trace', dir, '--message', ref, '--json'];
  const result = JSON.parse(run(...query));
  assert.deepEqual(result.matches.map(n => n.id), ['start']);
  assert.deepEqual(result.links, []);
});

test('trace keeps every exact citation and the adjacent relationships without copying the conversation', t => {
  const { folder, put, run, command } = fixture(t);
  const ref = '@thread:thr_cafe#msg=42', other = '@thread:thr_other#msg=42';
  const doc = (id, fields = {}) => put('docs/' + id + '.md',
    pack({ id, role: 'topic', by: 'Team', ...fields }, '# Hidden title\n\nPrivate text ' + ref));
  doc('task', { sources: [ref] });
  doc('result', { materials: [{ kind: 'reply', label: 'Private label', ref }],
    links: [{ from: 'task', rel: 'answers', why: 'Private explanation' }] });
  doc('open', { state: 'active', sources: [other], links: [{ from: 'result', rel: 'follows', why: 'Later' }] });
  doc('later', { sources: [ref + '1'], links: [{ from: 'open', rel: 'context', why: 'Later' }] });
  const before = projectFiles(folder);
  const trace = ['trace', folder, '--json', '--message'];
  const text = run(...trace, ref);
  assert.equal(run(...trace, ref), text);
  assert.doesNotMatch(text, /Hidden|Private|@thread|later/);
  const { matches, links } = JSON.parse(text);
  assert.deepEqual(matches.map(n => n.id).sort(), ['result', 'task']);
  assert.deepEqual(links.map(e => e.rel).sort(), ['answers', 'follows']);
  assert.equal(command(...trace, '42').status, 1);
  const miss = command(...trace, ref + '2');
  assert.equal(miss.status, 2);
  assert.deepEqual(JSON.parse(miss.stdout).matches, []);
  assert.deepEqual(projectFiles(folder), before);
});

test('reports inventory separates declarations from links, length and work state', (t) => {
  const { folder, put, run } = fixture(t);
  const materials = [{ kind: 'document', label: 'Private manual', ref: 'https://example.invalid/manual' }];
  const list = () => JSON.parse(run('reports', folder, '--json'));
  assert.deepEqual(list().reports, []);
  put('docs/trial.md', report('No delay.', { textKind: 'original', origin: 'reconstructed' }));
  put('docs/recap.md', report('Long recap. '.repeat(400), {
    id: 'recap', textKind: 'summary', state: 'done', materials,
  }));
  put('docs/manual.md', report('', { id: 'manual', materials }));
  put('docs/old.md', report('Original heading in an older article.', { id: 'old', materials }));
  put('docs/other.md', report('This manual belongs to a topic.', { id: 'other', role: 'topic', textKind: 'original' }));
  const before = run('manifest', folder, '--json');
  const { counts, reports } = list();
  assert.deepEqual(counts, { original: 1, summary: 1, referenceOnly: 1, unclassified: 1 });
  assert.deepEqual(reports.map(({ id, kind, materials }) => [id, kind, materials]), [
    ['manual', 'referenceOnly', 1], ['old', 'unclassified', 1],
    ['recap', 'summary', 1], ['trial', 'original', 0],
  ]);
  assert.equal(reports.at(-1).revision, JSON.parse(run('pin', folder, 'trial')).edition);
  for (const output of [JSON.stringify(reports), run('reports', folder)])
    assert.doesNotMatch(output, /example\.invalid|Private manual|Long recap|No delay/);
  assert.equal(run('manifest', folder, '--json'), before);
  assert.equal(JSON.parse(run('check', folder, '--json')).pending, false);
});

test('a comparison checks only the supplied lines in the selected current article', (t) => {
  const { folder, put, run } = fixture(t);
  const source = '# Timing log\n\n| Menu | Minutes |\n| --- | --- |\n| Regular | 8 |\n| Short | 6 |\n';
  const intro = 'We timed preparation. The queue is still unmeasured.\n\n';
  const full = report(intro + source + '\nFollow-up pending.', { textKind: 'original' });
  put('docs/trial.md', full);
  put('docs/manual.md', report(source, { id: 'manual', role: 'topic' }));
  const compare = (id, input) => spawnSync(process.execPath, [
    cli, 'reports', folder, '--compare', id, '--json',
  ], { input, encoding: 'utf8' });
  const revision = JSON.parse(run('pin', folder, 'trial')).edition;
  const result = compare('trial', '\uFEFF' + source.replaceAll('\n', '\r\n'));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { id: 'trial', revision, matches: true });
  assert.equal(compare('manual', source.trimEnd()).status, 0);
  assert.equal(compare('trial', 'We timed preparation.').status, 2);
  put('docs/trial.md', full.replace('| Short | 6 |\n', ''));
  const missing = compare('trial', source);
  assert.equal(missing.status, 2);
  assert.equal(JSON.parse(missing.stdout).matches, false);
  assert.doesNotMatch(missing.stdout + missing.stderr, /Timing log|Short|Minutes/);
  put('docs/trial.md', full);
});

test('source comparison rejects invalid input and never searches metadata or other documents', (t) => {
  const { folder, put } = fixture(t);
  put('docs/trial.md', report('No measurements.', { sources: ['private-source'] }));
  const compare = (input, id = 'trial') => spawnSync(process.execPath, [
    cli, 'reports', folder, '--compare', id,
  ], { input, encoding: 'utf8' });
  assert.equal(compare('sources: ["private-source"]').status, 2);
  assert.equal(compare('No measurements.', 'missing').status, 1);
  for (const input of ['', ' \t\n', '# Trial\n', 'private-source\0', Buffer.from([255]), 'a'.repeat(524289)]) {
    const result = compare(input);
    assert.equal(result.status, 1, result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr, /private-source/);
  }
});

test('init refuses nonempty folders and links, normal report round trips, lookup is project specific', (t) => {
  const { root, folder, put, run, command } = fixture(t);
  const title = readFileSync(join(folder, 'project.md'), 'utf8');
  assert.equal(command('init', folder, '--id', 'new', '--title', 'Other').status, 1);
  assert.equal(readFileSync(join(folder, 'project.md'), 'utf8'), title);
  const content = report('First part.\n\n---\n\n## Our results\n\n' + 'Full text. '.repeat(2300));
  put('docs/trial.md', content);
  const ref = JSON.parse(run('pin', folder, 'trial'));
  assert.equal(ref.edition, hash(content));
  assert.equal(run('lookup', folder, 'cafe/trial@' + ref.edition.slice(0, 12)), content);
  assert.equal(command('lookup', folder, 'other/trial@' + ref.edition).status, 1);
  const story = construct(folder, {});
  assert.equal(story.version, 3);
  assert.equal(
    story.frames[0].nodes.find((n) => n.id === 'trial').body,
    content.slice(content.indexOf('\n---\n') + 5),
  );
  assert.equal(JSON.parse(run('check', folder, '--json')).pending, false);
  run('render', folder, 'out.html');
  run('bb', folder, '--name', 'cafe');
  assert.equal(
    readFileSync(join(root, 'out.html'), 'utf8'),
    readFileSync(join(root, 'reports/meatmap-cafe.html'), 'utf8'),
  );
  symlinkSync(folder, join(root, 'unsafe'));
  assert.equal(command('init', 'unsafe', '--id', 'cafe', '--title', 'Other').status, 1);
  symlinkSync(join(folder, 'docs'), join(folder, 'views'));
  assert.throws(() => projectFiles(folder), /unsafe/);
});

test('one project history follows selected paths without an unrelated commit or implicit archives', (t) => {
  const { root, folder, git, put } = fixture(t);
  git('init', '--quiet');
  const commit = (message) => {
    git('add', '--all');
    git('commit', '--quiet', '-m', message);
  };
  put('docs/trial.md', report('FIRST-EDITION'));
  commit('initial');
  writeFileSync(join(root, 'elsewhere.txt'), 'not part of this project');
  commit('elsewhere');
  put('docs/trial.md', report('SECOND-EDITION'));
  commit('second');
  put('docs/diagram.txt', 'Ignored by the document reader.');
  commit('unrelated asset');
  assert.equal(construct(folder, { '--history': '6' }).frames.length, 2);
  put('docs/trial.md', report('UNCOMMITTED'));
  const two = construct(folder, { '--history': '2' });
  assert.equal(two.start, 2);
  assert.equal(two.frames[1].label, 'Updated · Trial');
  assert.equal(two.frames[2].label, 'Working version · Updated · Trial');
  assert.deepEqual(
    two.frames.map((f) => f.nodes.find((n) => n.id === 'trial').body.split('\n')[2]),
    ['FIRST-EDITION', 'SECOND-EDITION', 'UNCOMMITTED'],
  );
  assert(two.frames[0].sha && two.frames[1].sha && !two.frames[2].sha);
  assert(!JSON.stringify(construct(folder, {})).includes('FIRST-EDITION'));
  assert.throws(() => construct(folder, { '--history': '31' }));
  put('project.md', pack({ id: 'new', schema: 'meatmap/1' }, '# New'));
  assert.throws(() => construct(folder, { '--history': '1' }), /different project/);
});

test('commit checks refer to the current document IDs only and report missing links', (t) => {
  const { root, folder, git, put, run, command } = fixture(t);
  git('init', '--quiet');
  function commit(message) {
    git('add', '--all');
    git('commit', '--quiet', '-m', message);
    return git('rev-parse', 'HEAD').toString().trim();
  }
  const base = commit('private subject 1');
  put('docs/trial.md', report('New evidence', { step: 4 }));
  const sha = commit('private subject 2');
  const conf = join(root, 'git.json');
  const setLinks = (links) =>
    writeFileSync(
      conf,
      JSON.stringify({
        version: 1,
        repositories: [{ name: 'cafe', path: '.', base, links }],
      }),
    );
  setLinks([]);
  const gap = command('check', folder, '--git', conf, '--json');
  assert.equal(gap.status, 2, gap.stderr);
  assert.equal(JSON.parse(gap.stdout).pending, true);
  setLinks([{ sha, nodes: ['trial'] }]);
  assert.equal(JSON.parse(run('check', folder, '--git', conf, '--json')).pending, false);
  const frames = construct(folder, { '--git': conf, '--history': '2' }).frames;
  assert.equal(frames[0].git, undefined);
  assert.deepEqual(frames[1].git.repositories[0].commits, [{ sha, nodes: ['trial'] }]);
  assert.equal(frames[1].nodes.find((n) => n.id === 'trial').step, 1);
  assert.equal(frames[1].initial, 'start');
  assert.ok(!JSON.stringify(frames).includes('private subject'));
  assert.ok(!JSON.stringify(frames).includes(root));
  assert.equal(command('review', folder, 'start', '--expect', 'token').status, 1);
});

test('only amended dependencies require review, archives do not leak into current output', (t) => {
  const { folder, put, run, command } = fixture(t);
  const original = report('REMOVED-TEXT');
  const use = pin(document(original));
  const overview = pack(
    { id: 'review', role: 'synthesis', by: 'Lead', uses: [use] },
    '# Review\n\nLower cost.',
  );
  put('docs/trial.md', original);
  put('docs/review.md', overview);
  put(
    'docs/decision.md',
    pack(
      { id: 'decision', role: 'decision', by: 'Owner', uses: [pin(document(overview))] },
      '# Decision\n\nOne day.',
    ),
  );
  put('docs/trial.md', report('New figures'));
  const check = () => {
    const r = command('check', folder, '--json');
    assert.equal(r.status, 2, r.stderr);
    return Object.fromEntries(JSON.parse(r.stdout).queue.map((n) => [n.id, n.freshness]));
  };
  assert.deepEqual(check(), { review: 'missing', decision: 'blocked' });
  mkdirSync(join(folder, 'editions'));
  put('editions/' + use.edition + '.md', original);
  assert.deepEqual(check(), { review: 'review', decision: 'blocked' });
  assert.equal(command('pin', folder, 'decision').status, 1);
  assert(!JSON.stringify(construct(folder, {})).includes('REMOVED-TEXT'));
  assert.equal(run('lookup', folder, 'cafe/trial@' + use.edition), original);
  assert.equal(readFileSync(join(folder, 'docs/review.md'), 'utf8'), overview);
});

test('multiple views keep every edge index and preserve statement direction for context loops', (t) => {
  const { folder, put } = fixture(t);
  const link = (from) => ({ from, rel: 'objects', why: 'Cost matters.' });
  put(
    'docs/price.md',
    pack({ id: 'price', role: 'report', by: 'B', links: [link('trial')] }, '# Price\n\nToo expensive.'),
  );
  put('docs/trial.md', report('Faster.', { links: [link('price')] }));
  put(
    'docs/review.md',
    pack(
      { id: 'review', role: 'synthesis', by: 'Lead', links: [link('trial'), link('start')] },
      '# Review\n\nTest again.',
    ),
  );
  mkdirSync(join(folder, 'views'));
  put(
    'views/main.md',
    pack({ id: 'main', groups: [{ id: 'review', members: ['trial', 'price'] }] }, '# Main'),
  );
  put('views/cost.md', pack({ id: 'cost', order: ['price', 'trial'] }, '# Costs'));
  const f = construct(folder, {}).frames[0];
  assert.equal(f.views.length, 3);
  const fold = f.views.find((v) => v.groups.length);
  assert.equal(fold.ns.length, 2);
  assert.equal(fold.internal.length, 3);
  assert.equal(f.views.find((v) => v.id === 'cost').es.filter((e) => e.undirected).length, 1);
  for (const view of [f.views[0], fold]) {
    const x = new Map(view.ns.map((n) => [n.id, n.x]));
    assert(view.es.every((e) => x.get(e.a) < x.get(e.b)));
    assert.deepEqual([...view.internal, ...view.es.flatMap((e) => e.raw)].sort(), [0, 1, 2, 3]);
  }
});

test('project.md can be an ordinary v2 note and a malformed project never becomes a blank legacy map', (t) => {
  const { root, folder, put, command } = fixture(t);
  const legacy = join(root, 'legacy');
  mkdirSync(legacy);
  writeFileSync(join(legacy, 'project.md'), '# Flat\n\nKept.');
  assert.equal(construct(legacy, {}).version, 2);
  put('project.md', pack({ id: 'cafe', schema: 'other/1' }, '# Other'));
  assert.throws(() => construct(folder, {}), /schema/);
  put('project.md', pack({ id: 'cafe' }, '# Cafe'));
  for (const [cmd, ...args] of [['check', '--json'], ['render', 'bad.html'], ['bb']]) {
    const result = command(cmd, folder, ...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /schema/);
  }
  assert(!readdirSync(root).includes('bad.html'));
  assert.equal(readdirSync(join(folder, 'docs')).length, 1);
});

test('manifest checks exact source bytes, including archived editions, independent of Git', (t) => {
  const { folder, put, run, command } = fixture(t);
  const prior = report('Archived text');
  const cite = pin(document(prior));
  mkdirSync(join(folder, 'editions'));
  put('editions/' + cite.edition + '.md', prior);
  put('docs/trial.md', report('New conclusion'));
  put('docs/diagram.txt', 'unrelated');
  put('project.html', 'local output');
  const list = () => JSON.parse(run('manifest', folder, '--json'));
  const initial = list();
  assert.equal(initial.project, 'cafe');
  assert.deepEqual(initial.files.map((f) => f.path), [
    'docs/start.md', 'docs/trial.md', 'editions/' + cite.edition + '.md', 'project.md',
  ]);
  assert.equal(initial.files[2].sha256, cite.edition);
  assert(!JSON.stringify(initial).includes('Archived text'));
  assert(!JSON.stringify(initial).includes(folder));
  assert.equal(initial.matches, undefined);
  assert.equal(JSON.parse(run('manifest', folder, '--json', '--expect', initial.digest)).matches, true);
  put('docs/trial.md', report('New conclusion').replaceAll('\n', '\r\n'));
  assert.notEqual(list().digest, initial.digest);
  assert.equal(command('manifest', folder, '--expect', initial.digest).status, 2);
  put('docs/trial.md', report('New conclusion'));
  rmSync(join(folder, 'editions', cite.edition + '.md'));
  assert.equal(command('manifest', folder, '--expect', initial.digest).status, 2);
  assert.equal(command('manifest', folder, '--expect', 'short').status, 1);
  assert.equal(command('manifest', folder, '--commit', 'HEAD').status, 1);
});

for (const algorithm of ['sha1', 'sha256']) {
  test('dedicated ' + algorithm + ' commit must contain exactly the verified files', (t) => {
    const { folder, git, put, command, run } = fixture(t);
    const local = (...args) => git('-C', folder, ...args).toString().trim();
    local('init', '-q', '--object-format=' + algorithm);
    local('add', '--', 'docs/start.md', 'project.md');
    local('commit', '-qm', 'First step');
    const first = local('rev-parse', 'HEAD');
    const m = JSON.parse(run('manifest', folder, '--commit', first, '--json'));
    assert.equal(m.committed, true);
    assert.equal(m.commit, first);
    const verify = (sha) => command('manifest', folder, '--commit', sha, '--json');
    put('docs/trial.md', report('Untracked'));
    assert.equal(verify(first).status, 2);
    local('add', 'docs/trial.md');
    assert.equal(verify(first).status, 2);
    local('commit', '-qm', 'New report');
    const latest = local('rev-parse', 'HEAD');
    assert.equal(verify(first).status, 2);
    assert.equal(verify(latest).status, 0);
    put('docs/trial.md', report('Other bytes'));
    assert.equal(verify(latest).status, 2);
    put('docs/trial.md', report('Untracked'));
    put('unrelated.txt', 'Out of scope');
    assert.equal(verify(latest).status, 0);
    local('add', 'unrelated.txt');
    local('commit', '-qm', 'Extraneous file');
    const extra = verify(local('rev-parse', 'HEAD'));
    assert.equal(extra.status, 2);
    assert.equal(JSON.parse(extra.stdout).committed, false);
    assert(!extra.stdout.includes('unrelated.txt'));
  });
}
