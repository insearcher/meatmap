import { chmodSync } from 'node:fs';
import { key, prepare as prepareFixture, sha, shared, writeFixture } from './okf-fixture.mts';
import { linkDigest } from '../project-contract.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, lstatSync, readFileSync, readdirSync, rmSync, mkdirSync, symlinkSync, writeFileSync, unlinkSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createFakePluginHost } from '@get-bb/plugin-sdk/testing';
import plugin from '../server.ts';
import host from '../host.ts';
import { initProject } from '../skills/meatmap/scripts/cli/edit.mjs';
import { projectLink } from '../skills/meatmap/scripts/core/link.mjs';

const pointer = 'version: 1\nrepository: https://github.com/Test-Org/sample-memory\nbranch: main\n';
const args = { threadId: 'thr_a', environmentId: 'env_a' };
async function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'mm-connect-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, 'code'), folder = join(dir, 'memory'), storage = join(dir, 'store');
  mkdirSync(root);
  mkdirSync(storage);
  const marker = join(root, '.meatmap');
  const sent = [], calls = [];
  const { bb, harness } = createFakePluginHost({
    pluginId: 'meatmap',
    experimental_callHostRpc: ({ method, input, hostId }) => {
      calls.push({ method, hostId });
      return host.handlers[method](input, { signal: new AbortController().signal });
    },
    sdk: {
      threads: {
        get: async ({ threadId: id }) => ({
          id, projectId: id === 'thr_other' ? 'other' : 'project', environmentId: 'env_a',
        }),
        storageLocation: async () => ({ hostId: 'local', storageRootPath: storage }),
        send: async (item) => { sent.push(item); return { ok: true, delivery: 'sent', messageSequence: 11 }; },
      },
      environments: {
        get: async ({ environmentId: id }) => ({ id, path: root, hostId: 'local', projectId: 'project' }),
      },
      files: {
        read: async ({ path }) => {
          const bytes = readFileSync(path);
          const text = bytes.toString('utf8');
          const contentEncoding = Buffer.from(text).equals(bytes) ? 'utf8' as const : 'base64' as const;
          const content = contentEncoding === 'utf8' ? text : bytes.toString('base64');
          return { path, content, contentEncoding, sha256: sha(content), sizeBytes: bytes.length };
        },
      },
    },
  });
  t.after(() => harness.lifecycle.dispose());
  await plugin(bb);
  const io = harness.behavior;
  const git = (...params) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...params], { cwd: folder, stdio: 'pipe' });
  function prepare() {
    writeFileSync(marker, pointer);
    initProject(folder, 'sample', 'Example', 'First question.');
    git('init', '-b', 'main');
    git('remote', 'add', 'origin', 'git@github.com:test-org/sample-memory.git');
    git('add', 'project.md', 'docs');
    git('commit', '-m', 'Initial project');
  }
  return {
    marker, folder, storage, sent, calls, io, prepare, git,
    query: (extra = {}) => io.callRpc('projectMap', { ...args, ...extra }),
    ask: (intent) => io.callRpc('requestMap', { ...args, intent }),
    connect: (...more) => io.runCli(['connect', '--folder', folder, ...more], { threadId: args.threadId }),
  };
}

test('link uses only an exact GitHub repository and a safe branch', () => {
  assert.deepEqual(projectLink(pointer.replaceAll('\n', '\r\n')), {
    repository: 'https://github.com/test-org/sample-memory', branch: 'main',
  });
  for (const bad of [pointer + 'place: x', pointer + 'branch: x', '', pointer.replace('1', '2'),
    ...['/tmp/path', 'https://x@github.com/a/b', 'https://github.com/a/b?access=x', 'file:///path',
      'https://github.com/a/..'].map(s => pointer.replace(/https:.*\n/, s + '\n')),
    ...['a..b', 'main/.secret', '-f', 'feat/', 'a.lock', 'HEAD:ref', 'main\0'].map(s => pointer.replace('main', s))])
    assert.throws(() => projectLink(bad));
});

test('missing, invalid, moved and disconnected projects cannot initiate work on discovery', async t => {
  const h = await setup(t);
  assert.equal((await h.query()).status, 'missing');
  assert.equal(h.sent.length, 0);
  assert.equal((await h.ask('connect')).sent, false);
  assert.equal((await h.ask('initialize')).sent, true);
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].threadId, args.threadId);
  assert.equal(h.sent[0].mode, 'queue-if-active');
  assert.match(h.sent[0].input[0].text, /meatmap skill.*no automatic migration/);
  writeFileSync(h.marker, 'version: 999');
  assert.equal((await h.query()).status, 'invalid');
  assert.equal((await h.ask('initialize')).sent, false);
  unlinkSync(h.marker);
  symlinkSync('unavailable', h.marker);
  assert.equal((await h.query()).status, 'invalid');
  unlinkSync(h.marker);
  writeFileSync(h.marker, pointer);
  assert.equal((await h.query()).status, 'unlinked');
  assert.equal((await h.ask('initialize')).sent, false);
  assert.equal((await h.ask('connect')).sent, true);
  assert.doesNotMatch(h.sent[1].input[0].text, /Test-Org|sample-memory/);
  const calls = h.calls.length;
  assert.equal((await h.query({ environmentId: 'old' })).status, 'unavailable');
  assert.equal((await h.query({ threadId: 'thr_other' })).status, 'unavailable');
  assert.equal(h.calls.length, calls);
  await assert.rejects(h.query({ folder: h.folder }));
  assert.equal(h.sent.length, 2);
});

test('one project cache for two threads, lazy native file, automatic refresh and recovery', async t => {
  const h = await setup(t);
  h.prepare();
  assert.equal((await h.connect()).exitCode, 0);
  const state = await h.query();
  assert.equal(state.status, 'ready');
  assert.doesNotMatch(JSON.stringify(state), /sample-memory|mm-connect-/);
  const index = join(h.storage, state.file);
  const stamp = lstatSync(index, { bigint: true }).ctimeNs;
  assert.deepEqual(await h.query({ threadId: 'thr_b' }), state);
  assert.equal(lstatSync(index, { bigint: true }).ctimeNs, stamp);
  const input = { threadId: state.owner, file: state.file };
  const page = await h.io.callRpc('readMap', input);
  assert.equal(page.status, 'ready');
  assert.doesNotMatch(page.snapshot, /First question/);
  const { id, revision, article } = JSON.parse(page.snapshot).frames[0].nodes[0];
  const key = { ...input, project: 'sample', frame: 0, id, revision, article };
  assert.equal((await h.io.callRpc('checkDocument', key)).status, 'ready');
  const doc = join(h.folder, 'docs/start.md');
  const original = readFileSync(doc, 'utf8');
  writeFileSync(doc, original.replace('First', 'Other'));
  const next = await h.query();
  assert.equal(next.status, 'ready');
  assert.notEqual(next.revision, state.revision);
  assert.equal((await h.io.callRpc('checkDocument', key)).status, 'stale');
  writeFileSync(doc, '# Bad document');
  assert.equal((await h.query()).status, 'broken');
  writeFileSync(doc, original);
  assert.deepEqual(await h.query(), state);
  unlinkSync(index);
  assert.deepEqual(await h.query(), state);
  assert.equal((await h.io.callRpc('checkDocument', key)).status, 'ready');
  assert.equal((await h.io.runCli(['disconnect'], { threadId: 'thr_b' })).exitCode, 0);
  assert.equal((await h.query()).status, 'unlinked');
  assert.ok(lstatSync(index).isFile());
  assert.equal(h.sent.length, 0);
  assert.ok(h.calls.every(c => c.hostId === 'local'));
});

test('connection is pinned to the marker, origin and working branch', async t => {
  const h = await setup(t);
  h.prepare();
  assert.equal((await h.connect('--history', '31')).exitCode, 1);
  assert.equal((await h.connect('--history', '1')).exitCode, 0);
  h.git('switch', '-c', 'another');
  assert.equal((await h.query()).status, 'mismatch');
  h.git('switch', 'main');
  h.git('remote', 'set-url', 'origin', 'https://github.com/test-org/other');
  assert.equal((await h.query()).status, 'mismatch');
  assert.equal((await h.connect()).exitCode, 1);
  h.git('remote', 'set-url', 'origin', 'https://github.com/test-org/sample-memory');
  assert.equal((await h.query()).status, 'ready');
  writeFileSync(h.marker, pointer.replace('main', 'next'));
  assert.equal((await h.query()).status, 'mismatch');
  assert.equal(h.sent.length, 0);
});

const repo = 'https://github.com/Test-Org/sample-memory';
const local = ['--local', '--repository', repo, '--branch', 'main'];

test('local connection requires an explicit matching branch and repository, without a marker', async t => {
  const h = await setup(t);
  h.prepare();
  assert.equal((await h.connect(...local)).exitCode, 1);
  unlinkSync(h.marker);
  for (const opts of [[], ['--local'], local.slice(1), local.slice(0, 3),
    ['--local', '--repository', repo + '\n', '--branch', 'main'],
    ['--local', '--repository', repo, '--branch', 'Main'],
    ['--local', '--repository', repo + '-other', '--branch', 'main']]) {
    assert.equal((await h.connect(...opts)).exitCode, 1);
    assert.equal((await h.query()).status, 'missing');
  }
  assert.deepEqual(readdirSync(h.storage), []);
  const results = await Promise.all([h.connect(...local), h.connect(...local)]);
  assert.deepEqual(results.map(r => r.exitCode).sort(), [0, 1]);
  const initial = await h.query();
  assert.equal(initial.status, 'ready');
  assert.doesNotMatch(JSON.stringify(initial), /mm-connect-|sample-memory/);
  assert.deepEqual(await h.query({ threadId: 'thr_b' }), initial);
  await assert.rejects(h.query({ local: true }));
  assert.equal((await h.ask('initialize')).sent, false);
  const page = await h.io.callRpc('readMap', { threadId: initial.owner, file: initial.file });
  assert.equal(page.status, 'ready');
  const frame = JSON.parse(page.snapshot).frames[0], { id, revision, article } = frame.nodes[0];
  const doc = await h.io.callRpc('checkDocument', {
    threadId: initial.owner, file: initial.file, project: 'sample', frame: 0, id, revision, article,
  });
  assert.equal(doc.status, 'ready');
  const path = join(h.folder, 'docs/start.md');
  writeFileSync(path, readFileSync(path, 'utf8').replace('First', 'Second'));
  assert.notEqual((await h.query()).revision, initial.revision);
  assert.equal((await h.io.runCli(['disconnect'], { threadId: 'thr_b' })).exitCode, 0);
  assert.equal((await h.query()).status, 'missing');
  assert.deepEqual(readdirSync(dirname(h.marker)), []);
  assert.equal(h.sent.length, 0);
});

test('local and marker connections cannot silently replace one another', async t => {
  const h = await setup(t);
  h.prepare();
  assert.equal((await h.connect()).exitCode, 0);
  unlinkSync(h.marker);
  assert.equal((await h.query()).status, 'mismatch');
  assert.equal((await h.connect(...local)).exitCode, 1);
  await h.io.runCli(['disconnect'], { threadId: args.threadId });
  assert.equal((await h.connect(...local)).exitCode, 0);
  const initial = await h.query();
  assert.equal((await h.connect(...local, '--history', '2')).exitCode, 1);
  writeFileSync(h.marker, pointer);
  assert.equal((await h.query()).status, 'mismatch');
  assert.equal((await h.connect()).exitCode, 1);
  writeFileSync(h.marker, 'version: 2');
  assert.equal((await h.query()).status, 'invalid');
  unlinkSync(h.marker);
  assert.deepEqual(await h.query(), initial);
  h.git('switch', '-c', 'next');
  assert.equal((await h.query()).status, 'mismatch');
  h.git('switch', '--detach');
  assert.equal((await h.query()).status, 'mismatch');
  h.git('switch', 'main');
  h.git('remote', 'set-url', 'origin', 'https://github.com/other/sample-memory');
  assert.equal((await h.query()).status, 'mismatch');
  h.git('remote', 'set-url', 'origin', repo);
  assert.deepEqual(await h.query(), initial);
  h.git('remote', 'set-url', '--add', 'origin', repo);
  assert.equal((await h.query()).status, 'mismatch');
  assert.equal(h.sent.length, 0);
});

test('the local operator can bind one owner to a verified HEAD and revoke it without a restart', async t => {
  const home = mkdtempSync(join(tmpdir(), 'mm-grant-'));
  const original = process.env.HOME;
  process.env.HOME = home;
  t.after(() => {
    if (original === undefined) delete process.env.HOME;
    else process.env.HOME = original;
    rmSync(home, { recursive: true, force: true });
  });
  const h = await setup(t);
  h.prepare();
  assert.equal((await h.connect()).exitCode, 0);
  assert.equal((await h.query()).status, 'ready');
  const model = shared();
  model.data.ref = h.git('rev-parse', 'HEAD').toString().trim();
  const prepared = prepareFixture(model);
  writeFixture(join(h.storage, 'private'), prepared);
  const grant = { ...args, hostId:'local', projectId:'project', folder:'private',
    link:linkDigest(pointer), approval:prepared.approval };
  const dir = join(home, '.config', 'meatmap', 'okf');
  mkdirSync(dir, {recursive:true, mode:0o700});
  const path = join(dir, args.threadId+'.json');
  const save = data => writeFileSync(path, JSON.stringify(data), {mode:0o600});
  for (const bad of [{link:sha('unbound')},{hostId:'other'},{folder:'../private'},
                     {environmentId:'env_b'},{threadId:'thr_b'},{projectId:'other'}]) {
    save({...grant,...bad});
    assert.equal((await h.query()).status, 'unavailable');
  }
  save(grant);
  const bound = {...args, stamp:grant.approval.stamp};
  assert.deepEqual(await h.query(), {status:'okf', stamp:bound.stamp});
  const opened = await h.io.callRpc('okfIndex',bound);
  assert.equal(opened.status,'ready');
  const graph = JSON.parse(opened.snapshot);
  const query = {...bound,...key(graph,graph.okf.history[0])};
  const read = () => h.io.callRpc('okfDocument',query);
  assert.match((await read()).body,/42 seconds/);
  assert.equal((await h.io.callRpc('okfDocument',{...query, threadId:'thr_b'})).status,'unavailable');
  chmodSync(path,0o644);
  assert.equal((await read()).status,'unavailable');
  chmodSync(path,0o600);
  assert.equal((await read()).status,'ready');
  h.git('commit','--allow-empty','-m','Advance');
  assert.equal((await read()).status,'unavailable');
  assert.equal((await h.query()).status,'unavailable');
  unlinkSync(path);
  assert.equal((await h.query()).status,'ready');
  assert.equal((await read()).status,'unavailable');
  assert.equal(h.sent.length,0);
});

import { documentStory } from '../skills/meatmap/scripts/adapters/document-view.mjs';

const standalone = [...local, '--standalone'];
function standaloneFixture(h, change = m => m) {
  const page = join(h.folder, 'docs/index.html');
  const data = change(documentStory(h.folder, {}));
  writeFileSync(page, '<meta name="generator" content="meat-map/standalone">' +
    '<script type="application/json" id="graph-data">' + JSON.stringify(data) + '</script>' +
    '<script>throw Error("shell-is-not-input")</script>');
  h.git('add', 'docs/index.html');
  h.git('commit', '-m', 'Export map');
  return page;
}

test('standalone mode requires explicit local approval, a single valid frame and the committed export', async t => {
  const h = await setup(t);
  h.prepare();
  assert.equal((await h.connect('--standalone')).exitCode, 1);
  assert.equal((await h.connect(...standalone)).exitCode, 1);
  unlinkSync(h.marker);
  assert.equal((await h.connect(...standalone)).exitCode, 1);
  standaloneFixture(h, m => ({ ...m, frames: [] }));
  assert.equal((await h.connect(...standalone)).exitCode, 1);
  assert.equal((await h.query()).status, 'missing');
  standaloneFixture(h);
  assert.equal((await h.connect(...standalone, '--history', '1')).exitCode, 1);
  assert.equal((await h.connect(...standalone)).exitCode, 0);
  assert.equal((await h.query()).status, 'ready');
  assert.equal((await h.connect(...local)).exitCode, 1);
  assert.equal(h.sent.length, 0);
});

test('standalone mode follows local HEAD and ignores drafts and page scripts', async t => {
  const h = await setup(t);
  h.prepare();
  unlinkSync(h.marker);
  const page = standaloneFixture(h);
  assert.equal((await h.connect(...standalone)).exitCode, 0);
  const first = await h.query();
  assert.equal(first.status, 'ready');
  const input = { threadId: first.owner, file: first.file };
  const read = await h.io.callRpc('readMap', input);
  assert.equal(read.status, 'ready');
  assert.doesNotMatch(read.snapshot, /shell-is-not-input|First question/);
  const frame = JSON.parse(read.snapshot).frames[0];
  assert.equal(frame.sha, h.git('rev-parse', 'HEAD').toString().trim());
  const { id, revision, article } = frame.nodes[0];
  const key = { ...input, project: frame.key, frame: 0, id, revision, article };
  assert.match((await h.io.callRpc('readDocument', key)).body, /First question/);
  const search = { ...input, project: frame.key, frame: 0, step: 1, stamp: sha(read.snapshot), query: 'First question' };
  assert.deepEqual(await h.io.callRpc('searchDocuments', search), { status: 'ready', ids: [id] });
  const doc = join(h.folder, 'docs/start.md');
  writeFileSync(doc, readFileSync(doc, 'utf8').replace('First', 'Second'));
  writeFileSync(page, 'Uncommitted export');
  assert.deepEqual(await h.query(), first);
  standaloneFixture(h);
  assert.notEqual((await h.query()).revision, first.revision);
  assert.equal((await h.io.callRpc('readDocument', key)).status, 'stale');
  assert.equal((await h.io.callRpc('searchDocuments', search)).status, 'stale');
  writeFileSync(page, 'Invalid export');
  h.git('commit', '-m', 'Break export', '--', 'docs/index.html');
  assert.equal((await h.query()).status, 'broken');
  h.git('switch', '-c', 'draft');
  assert.equal((await h.query()).status, 'mismatch');
});

const okf = [...local, '--okf'];
const yaml = (() => {
  try { execFileSync('python3', ['-IB', '-c', 'import yaml'], { stdio: 'ignore' }); return true; } catch { return false; }
})();
const page = (id: string, type: string, title: string, body: string, more = '') =>
  '---\nokf_version: "0.3"\nx-id: "' + id + '"\ntype: "' + type + '"\n' + more + '---\n# ' + title + '\n\n' + body + '\n';
function prepareWiki(h) {
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(h.folder, path)), { recursive: true });
    writeFileSync(join(h.folder, path), text);
  };
  h.prepare();
  unlinkSync(h.marker);
  put('wiki/index.md', page('index', 'goal', 'Cafe', '- [Queue](topics/queue.md)\n- [First day](events/first.md)\n- [Second day](events/second.md)'));
  put('wiki/topics/queue.md', page('queue', 'synthesis', 'Queue', 'What we know.'));
  put('wiki/events/first.md', page('first', 'report', 'First day', 'Eight minutes. See [the topic](../topics/queue.md).',
    'x-nsz-parent: "queue"\nx-work-state: "done"\nx-materials:\n' +
    '  - {kind: "prompt", label: "Request", ref: "@thread:thr_example#msg=7"}\n' +
    '  - {kind: "document", label: "Local file", ref: "notes/private.md"}\n'));
  put('wiki/events/second.md', page('second', 'report', 'Second day', 'Six minutes.', 'x-nsz-parent: "queue"\n'));
  const descriptor = (sources: unknown[], extra = {}) => put('map.json', JSON.stringify({ format: 1, sources, ...extra }));
  const commit = (message: string) => { h.git('add', '-A'); h.git('commit', '-m', message); };
  const source = { name: 'cafe', local: 'wiki' };
  descriptor([source], { views: { main: { groups: ['queue'] } } });
  commit('Add pages');
  return { put, descriptor, commit, source };
}

test('OKF mode reads committed pages, keeps message links and ignores drafts', { skip: !yaml }, async t => {
  const h = await setup(t);
  const { put, commit } = prepareWiki(h);
  assert.equal((await h.connect(...local.slice(1), '--okf')).exitCode, 1);
  assert.equal((await h.connect(...okf, '--standalone')).exitCode, 1);
  assert.equal((await h.connect(...okf, '--history', '1')).exitCode, 1);
  assert.equal((await h.query()).status, 'missing');
  assert.equal((await h.connect(...okf)).exitCode, 0);
  const first = await h.query();
  assert.equal(first.status, 'ready');
  const input = { threadId: first.owner, file: first.file };
  const { status, snapshot } = await h.io.callRpc('readMap', input);
  assert.equal(status, 'ready');
  assert.doesNotMatch(snapshot, /Eight minutes|private\.md|mm-connect-|meatmap-okf-/);
  const frame = JSON.parse(snapshot).frames[0];
  assert.equal(frame.sha, h.git('rev-parse', 'HEAD').toString().trim());
  assert.deepEqual(frame.nodes.map(n => n.id), ['index', 'queue', 'first', 'second']);
  assert.deepEqual(frame.views[1].groups, [{ id: 'queue', members: ['first', 'second'] }]);
  const doc = frame.nodes.find(n => n.id === 'first');
  assert.equal(doc.state, 'done');
  assert.deepEqual(doc.materials, [{ kind: 'prompt', label: 'Request', ref: '@thread:thr_example#msg=7' }]);
  assert.ok(doc.sources.includes('Originals without a public address: 1'));
  const key = { ...input, project: frame.key, frame: 0, id: doc.id, revision: doc.revision, article: doc.article };
  assert.match((await h.io.callRpc('readDocument', key)).body, /Eight minutes\. See \[the topic\]\(#article\/queue\/\)/);
  const search = { ...input, project: frame.key, frame: 0, step: 1, stamp: sha(snapshot), query: 'eight minutes' };
  assert.deepEqual(await h.io.callRpc('searchDocuments', search), { status: 'ready', ids: ['first'] });
  put('wiki/events/second.md', page('second', 'report', 'Second day', 'A draft.', 'x-nsz-parent: "queue"\n'));
  put('map.json', '{');
  assert.deepEqual(await h.query(), first);
  h.git('checkout', '--', 'map.json');
  commit('Correct the second day');
  const next = await h.query();
  assert.equal(next.status, 'ready');
  assert.notEqual(next.revision, first.revision);
  assert.ok(!readdirSync(tmpdir()).some(name => name.startsWith('meatmap-okf-')));
  assert.equal(h.sent.length, 0);
});

test('OKF mode skips a Python without PyYAML at the start of PATH', { skip: !yaml }, async t => {
  const h = await setup(t);
  prepareWiki(h);
  const bin = join(dirname(h.folder), 'bin'), path = process.env.PATH;
  mkdirSync(bin);
  writeFileSync(join(bin, 'python3'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  t.after(() => { process.env.PATH = path; });
  process.env.PATH = bin + delimiter + path;
  assert.equal((await h.connect(...okf)).exitCode, 0);
  assert.equal((await h.query()).status, 'ready');
});

test('OKF pages open the files they link to and nothing else in the repository', { skip: !yaml }, async t => {
  const h = await setup(t);
  const { put, commit } = prepareWiki(h);
  const png = Buffer.from('89504e470d0a1a0a00ff', 'hex');
  put('notes/prices, June.csv', 'tea,3\n');
  put('notes/plan.md', '# Plan\n');
  put('notes/unused.txt', 'Not linked.');
  put('data/one.txt', 'One.');
  put('data/deep/two.txt', 'Two.');
  put('.env', 'TOKEN=example');
  put('data/.hidden', 'Hidden.');
  put('large.bin', 'x'.repeat(10 * 1024 * 1024 + 1));
  writeFileSync(join(h.folder, 'notes/plate.png'), png);
  symlinkSync('../../outside.txt', join(h.folder, 'notes/shortcut.txt'));
  put('wiki/events/second.md', page('second', 'report', 'Second day', [
    '[Prices](../../notes/prices%2C%20June.csv) and [the plan](../../notes/plan.md#costs).',
    '![Plate](../../notes/plate.png)', '[Everything](../../data/)', '[Lunch](#lunch)',
    '[Settings](../../.env)', '[Shortcut](../../notes/shortcut.txt)', '[Outside](../../../outside.txt)',
    '[Root](/notes/unused.txt)', '[Large](../../large.bin)', '[Gone](../../notes/gone.txt)', '## Lunch', 'Soup.',
  ].join('\n\n'), 'x-nsz-parent: "queue"\n'));
  commit('Link to files');
  assert.equal((await h.connect(...okf)).exitCode, 0);
  const view = await h.query();
  const input = { threadId: view.owner, file: view.file };
  const { snapshot } = await h.io.callRpc('readMap', input);
  const frame = JSON.parse(snapshot).frames[0];
  assert.deepEqual(frame.files, {
    'data/deep/two.txt': sha('Two.'), 'data/one.txt': sha('One.'), 'notes/plan.md': sha('# Plan\n'),
    'notes/plate.png': sha(png), 'notes/prices, June.csv': sha('tea,3\n'),
  });
  const doc = frame.nodes.find(n => n.id === 'second');
  const { body } = await h.io.callRpc('readDocument', { ...input, project: frame.key, frame: 0,
    id: doc.id, revision: doc.revision, article: doc.article });
  for (const text of ['(#file/notes/prices%2C%20June.csv)', '(#file/notes/plan.md)', '![Plate](#file/notes/plate.png)',
    '(#file/data/)', '(#article/second/?section=lunch)', '(../../.env)', '(../../notes/shortcut.txt)',
    '(../../../outside.txt)', '(/notes/unused.txt)', '(../../notes/gone.txt)'])
    assert.ok(body.includes(text), text);
  const ask = (path: string) => ({ ...input, project: frame.key, frame: 0, path });
  const csv = 'notes/prices, June.csv';
  const target = (path: string) => view.file.replace(/\.json$/, '.files/') + frame.files[path] + '/' + path.split('/').at(-1);
  assert.deepEqual(await h.io.callRpc('checkFile', ask(csv)), { status: 'ready', target: target(csv) });
  assert.equal(readFileSync(join(h.storage, target(csv)), 'utf8'), 'tea,3\n');
  assert.deepEqual(await h.io.callRpc('readPicture', ask('notes/plate.png')),
    { status: 'ready', type: 'image/png', data: png.toString('base64') });
  assert.deepEqual(await h.io.callRpc('readPicture', ask(csv)), { status: 'invalid' });
  for (const path of ['.env', 'notes/unused.txt', 'notes/shortcut.txt', 'large.bin', '../outside.txt', 'data/', 'constructor'])
    assert.deepEqual(await h.io.callRpc('checkFile', ask(path)), { status: 'stale' }, path);
  for (const extra of [{ project: 'other' }, { frame: 1 }])
    assert.deepEqual(await h.io.callRpc('checkFile', { ...ask(csv), ...extra }), { status: 'stale' });
  await assert.rejects(h.io.callRpc('checkFile', { ...ask(csv), target: 'other' }));
  // A copy saved over in BB is refused. The next check restores it and keeps the edit.
  const copy = join(h.storage, target(csv));
  writeFileSync(copy, 'tea,9\n');
  assert.deepEqual(await h.io.callRpc('checkFile', ask(csv)), { status: 'invalid' });
  assert.deepEqual(await h.query(), view);
  assert.equal(readFileSync(copy, 'utf8'), 'tea,3\n');
  const [edited] = readdirSync(dirname(copy)).filter(name => name.startsWith('edited-'));
  assert.equal(readFileSync(join(dirname(copy), edited), 'utf8'), 'tea,9\n');
  unlinkSync(copy);
  assert.deepEqual(await h.io.callRpc('checkFile', ask(csv)), { status: 'unavailable' });
  assert.deepEqual(await h.query(), view);
  assert.equal((await h.io.callRpc('checkFile', ask(csv))).status, 'ready');
  // Never write through a link that someone put in place of a copy.
  unlinkSync(copy);
  symlinkSync(join(h.folder, 'map.json'), copy);
  assert.equal((await h.query()).status, 'broken');
  unlinkSync(copy);
  assert.deepEqual(await h.query(), view);
  // After a new commit the old address is stale and the new file opens.
  put(csv, 'tea,4\n');
  commit('New prices');
  assert.equal((await h.query()).status, 'ready');
  const next = await h.io.callRpc('checkFile', ask(csv));
  assert.equal(next.status, 'ready');
  assert.equal(readFileSync(join(h.storage, next.target), 'utf8'), 'tea,4\n');
  assert.equal(h.sent.length, 0);
});

test('OKF mode never leaves the checkout or the network boundary', { skip: !yaml }, async t => {
  const h = await setup(t);
  const { put, descriptor, commit, source } = prepareWiki(h);
  assert.equal((await h.connect(...okf)).exitCode, 0);
  const good = await h.query();
  const outside = join(dirname(h.folder), 'outside');
  mkdirSync(outside);
  writeFileSync(join(outside, 'index.md'), page('index', 'goal', 'Private', 'Outside text.'));
  for (const local of ['../outside', outside, 'wiki/../../outside', '.', '', '.git', 'wiki/', 'missing', 7]) {
    descriptor([{ ...source, local }]);
    commit('Point to ' + local);
    assert.equal((await h.query()).status, 'broken', String(local));
  }
  descriptor([{ name: 'cafe', github: 'example/cafe', commit: 'a'.repeat(40) }]);
  commit('Point to GitHub');
  assert.equal((await h.query()).status, 'broken');
  descriptor([source]);
  symlinkSync(join(outside, 'index.md'), join(h.folder, 'wiki/events/linked.md'));
  commit('Add a link to a file outside');
  assert.equal((await h.query()).status, 'broken');
  unlinkSync(join(h.folder, 'wiki/events/linked.md'));
  put('wiki/events/second.md', page('second', 'report', 'Second day', 'See [a missing page](gone.md).', 'x-nsz-parent: "queue"\n'));
  commit('Remove the link');
  assert.equal((await h.query()).status, 'ready');
  const stored = JSON.parse(readFileSync(join(h.storage, good.file), 'utf8'));
  assert.doesNotMatch(JSON.stringify(stored), /Private|Outside/);
  assert.equal(h.sent.length, 0);
});
