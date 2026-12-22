import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync, mkdirSync, existsSync, linkSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { documentStory } from '../adapters/document-view.mjs';
import { document, pack, pin } from '../core/documents.mjs';
import { validMaterials } from '../core/materials.mjs';
import { layoutView } from '../core/overview.mjs';
import { viewFlowsRight } from '../core/direction.mjs';
import { cardSize } from '../core/card-data.mjs';
import { render } from '../cli/html.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(file, 'utf8');
const demo = join(root, 'example');
const data = page => JSON.parse(page.split('<script type="application/json" id="graph-data">')[1].split('</script>')[0]);
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'map-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(demo, join(dir, 'input'), { recursive: true });
  const run = (...args) => spawnSync(process.execPath, [join(root, 'map.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  return { dir, run, output: join(dir, 'map.html'), input: join(dir, 'input') };
}

test('standalone example, full graph and fold preserve all links and current bodies', () => {
  const model = documentStory(demo);
  const { nodes, views, graph } = model.frames[0];
  assert.deepEqual([nodes.length, graph.length, views.length], [5, 5, 2]);
  for (const v of views) {
    assert.ok(viewFlowsRight(v, cardSize));
    assert.deepEqual([...v.internal, ...v.es.flatMap(e => e.raw)].sort(), graph.map((_, i) => i));
  }
  assert.equal(views[1].internal.length, 2);
  const page = read(join(root, 'viewer.html'));
  assert.equal(render(model), page);
  assert.deepEqual(data(page), JSON.parse(JSON.stringify(model)));
  assert.match(page, /connect-src 'none'/);
  assert.doesNotMatch(page, /<script[^>]+ src=|<link[^>]+rel="stylesheet"|sourceMappingURL=/i);
  for (const file of ['LICENSE', 'NOTICE.md', 'THIRD_PARTY_NOTICES.txt']) {
    assert.ok(page.includes(read(join(root, file))), file);
  }
  assert.ok(page.includes(encodeURIComponent(read(join(root, 'brand/mm-icon.svg')))));
});

test('public commands work outside the package and overwrite only a generated file', t => {
  const { run, output, dir } = fixture(t);
  assert.equal(run('check', 'input').status, 0);
  assert.equal(existsSync(output), false);
  assert.equal(run('render', 'input', 'map.html').status, 0);
  const page = read(output);
  assert.equal(page, read(join(root, 'viewer.html')));
  assert.equal(run('render', 'input', 'map.html').status, 0);
  assert.equal(read(output), page);
  assert.notEqual(run('render', 'input', 'map.txt').status, 0);
  assert.notEqual(run('render', 'input', join(root, 'viewer.html')).status, 0);
  symlinkSync(output, join(dir,'link.html'));
  assert.notEqual(run('render', 'input', 'link.html').status, 0);
  writeFileSync(output, 'unrelated');
  assert.notEqual(run('render', 'input', 'map.html').status, 0);
  assert.equal(read(output), 'unrelated');
});

test('only current project data replaces the demo and embedded markup stays JSON', t => {
  const { run, input, output } = fixture(t);
  rmSync(input, { recursive: true });
  mkdirSync(join(input,'docs'), {recursive:true});
  writeFileSync(join(input,'project.md'),pack({ id:'sky', schema:'meatmap/1' },'# Sky'));
  const odd = '</script><script>unexpected()</script> $& $1';
  writeFileSync(join(input,'docs/cloud.md'),pack({id:'cloud',role:'report',by:'Desk'},'# Rain\n\n'+odd));
  writeFileSync(join(input,'docs/.skip.md'),'hidden-marker');
  writeFileSync(join(input,'skip.md'),'hidden-marker');
  assert.equal(run('render','input','map.html').status,0);
  const html = read(output);
  assert.ok(!html.includes(odd));
  assert.doesNotMatch(html,/hidden-marker|Saturday ferry|four Saturday trips/i);
  assert.equal(data(html).frames[0].nodes[0].body.trim(), '# Rain\n\n'+odd);
});

test('broken inputs, hard links and symlinks stop before changing the output', t => {
  const { run, input, output } = fixture(t);
  assert.equal(run('render','input','map.html').status,0);
  const before = read(output);
  const cost = join(input,'docs/cost.md'), extra = join(input,'docs/extra.md');
  for (const link of [linkSync, symlinkSync]) {
    link(cost, extra);
    assert.throws(() => documentStory(input), /regular note/);
    rmSync(extra);
  }
  writeFileSync(cost, read(cost).replace('"from":"question"', '"from":"absent"'));
  assert.notEqual(run('render','input','map.html').status,0);
  assert.equal(read(output),before);
});

test('reject cycle introduced only by folding and reject invalid original addresses', () => {
  const graph = [{a:'a',b:'b',type:'uses'},{a:'b',b:'c',type:'uses'}];
  const order = ['a','b','c'];
  assert.ok(viewFlowsRight(layoutView({ order },graph)));
  assert.throws(()=>layoutView({ order,groups:[{id:'ac',members:['a','c']}] },graph),/Projected dependency cycle/);
  const ok = ref => validMaterials([{kind:'document',label:'Source',ref}]);
  assert.ok(ok('https://example.org/notes'));
  for (const ref of ['file:///notes','javascript:void(0)','https://user@example.org/','../note']) assert.ok(!ok(ref));
});

test('unavailable evidence stays missing without embedding an archived body', t => {
  const { input, run } = fixture(t);
  const old = pack({id:'cost',role:'report',by:'Crew'}, '# Past price\n\nARCHIVED_BODY');
  const use = pin(document(old));
  const file = join(input, 'docs/trial.md');
  writeFileSync(file, read(file).replace('role:', 'uses: '+JSON.stringify([use])+'\nrole:'));
  const status = () => documentStory(input).frames[0].nodes.find(n=>n.id==='trial').freshness;
  assert.equal(status(), 'missing');
  const result = run('check','input','--json');
  assert.equal(result.status, 2);
  const { pending, queue } = JSON.parse(result.stdout);
  assert.equal(pending, true);
  assert.deepEqual(queue.map(n => [n.id,n.freshness]), [['trial','missing']]);
  mkdirSync(join(input,'editions'));
  writeFileSync(join(input,'editions',use.edition+'.md'), old);
  assert.equal(status(), 'review');
  assert.ok(!render(documentStory(input)).includes('ARCHIVED_BODY'));
});

test('JSON check returns metadata and no embedded bodies, extra arguments fail', t => {
  const { run } = fixture(t);
  const result = run('check', 'input', '--json');
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const data = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(data), ['id','title','nodes','queue','pending']);
  assert.equal(data.id, 'ferry');
  assert.equal(data.pending, false);
  assert.deepEqual(data.queue, []);
  const frame = documentStory(demo).frames[0];
  assert.deepEqual(data.nodes, frame.nodes.map(({ id, title, kind, by, freshness, revision }) =>
    ({ id, title, role: kind, by, freshness, revision })));
  assert.equal(run('check', 'input', '--json', 'extra').status, 1);
  assert.equal(run('check', 'input', '--unknown').status, 1);
});
