import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { document, pack, parseProject, pin, unpack } from '../core/documents.mjs';
import { documentData } from '../core/document-data.mjs';
import { layoutView } from '../core/overview.mjs';
import { viewFlowsRight } from '../core/direction.mjs';
import { documentOutline, outlineTarget } from '../src/map-outline.js';

const guide = readFileSync(
  new URL('../integrations/bb/skills/meatmap/references/documents.md', import.meta.url),
  'utf8',
);
const examples = (text) => [...text.matchAll(/\x60{3}md\n([\s\S]*?)\x60{3}/g)].map((m) => m[1]);

// Use the two supplied originals and both view files verbatim. The project
// already has its reports, overviews and owner decision before the edit.
function cafe() {
  const [speed, price] = examples(guide);
  const files = new Map([
    ['project.md', pack({ schema: 'meatmap/1', id: 'cafe' }, '# Cafe')],
    ['docs/start.md', pack({ id: 'start', role: 'topic', by: 'Lead' }, '# Lunch\n\nCan we reduce the wait?')],
    ['docs/speed.md', speed],
    ['docs/price.md', price],
    ['docs/record.md', pack(
      { id: 'record', role: 'report', by: 'Observer', textKind: 'original' },
      '# Field notes\n\nThe pickup code OKF was called twice for one order.',
    )],
  ]);
  function cite(id, inputs, body, role = 'synthesis') {
    const uses = inputs.map((key) => pin(document(files.get('docs/' + key + '.md'))));
    const author = role === 'decision' ? { by: 'Owner', sources: ['trial/choice'] } : { by: 'Lead' };
    files.set('docs/' + id + '.md', pack({ id, role, ...author, uses }, body));
  }
  cite('overview', ['speed', 'price'], '# Menu trade-offs\n\nFaster service costs more per lunch.');
  cite('trial', ['overview', 'record'], '# Lunch trial\n\nRepeated calls could offset the time saved.');
  cite('choice', ['trial'], '# Trial scope\n\nMeasure pickup delays before switching menus.', 'decision');
  const originals = parseProject(files).by;
  const recipe = guide.split('### Group a large map')[1].split('\n## ')[0];
  for (const md of examples(recipe)) {
    files.set('views/' + unpack(md).h.id + '.md', md);
  }
  assert.deepEqual(parseProject(files).by, originals);
  return files;
}

function outline(files, vertical) {
  const { nodes: docs, graph, specs } = documentData(parseProject(files));
  const views = specs.map((spec) => {
    const v = layoutView(spec, graph);
    return {
      ...v,
      ids: new Set(v.ns.map((n) => n.id)),
      groups: new Map(v.groups.map((g) => [g.id, g.members])),
    };
  });
  return { tree: documentOutline({ views, docs, graph }, vertical), docs, graph, views };
}

function checkLinks(view, graph) {
  assert.ok(viewFlowsRight(view));
  const cover = new Map([...view.ids].map((id) => [id, id]));
  for (const [id, members] of view.groups) for (const member of members) cover.set(member, id);
  const expected = graph.flatMap(({ a, b }, i) => cover.has(a) && cover.has(b) ? [i] : []);
  const seen = [...view.internal, ...view.es.flatMap((e) => e.raw)];
  assert.deepEqual(seen.sort((a, b) => a - b), expected);
  for (const i of expected) {
    const { a, b, type } = graph[i];
    if (cover.get(a) === cover.get(b)) assert.ok(view.internal.includes(i));
    else {
      const e = view.es.find((wire) => wire.raw.includes(i));
      if (type === 'uses') assert.ok(e.pinned && !e.undirected);
      if (!e.undirected) assert.deepEqual([e.a, e.b], [cover.get(a), cover.get(b)]);
    }
  }
}

test('the guide keeps the body-only report, its two-level outline and the decision distinct', () => {
  const files = cafe();
  for (const vertical of [true, false]) {
    const { tree, docs, graph, views } = outline(files, vertical);
    assert.equal(views[0].ids.size, docs.length);
    assert.equal(tree.count, docs.length);
    assert.deepEqual(outlineTarget(tree, 'speed').path, ['group:trial', 'group:overview']);
    assert.deepEqual(outlineTarget(tree, 'record').path, ['group:trial']);
    assert.deepEqual(outlineTarget(tree, 'choice').path, []);
    assert.deepEqual(docs.filter((d) => d.body.includes('OKF')).map((d) => d.id), ['record']);
    assert.ok(docs.every((d) => ![d.title, d.short, d.tiny].join(' ').includes('OKF')));
    const by = new Map(docs.map((d) => [d.id, d]));
    assert.equal(by.get('choice').kind, 'decision');
    assert.equal(by.get('record').kind, 'report');
    assert.equal(by.get('record').title, 'Field notes');
    assert.equal(by.get('record').short, 'Pickup code test');
    const card = outlineTarget(tree, 'record').view.ns.find((n) => n.id === 'record');
    assert.equal(card.tiny, 'Pickup code');
    for (const [to, from] of [['choice', 'trial'], ['trial', 'record']])
      assert.equal(by.get(to).uses.find((u) => u.id === from).edition, by.get(from).revision);
    for (const view of views) checkLinks(view, graph);
    for (const key of ['group:trial', 'group:overview']) {
      const { view } = outlineTarget(tree, key);
      checkLinks(view, graph);
      assert.ok(view.boundary);
    }
  }
});

test('a different scope stays separate and a fold across an intervening input fails', () => {
  const files = cafe();
  const { h, body } = unpack(files.get('views/trial.md'));
  for (const order of [[...h.order, 'choice'], h.order.filter((id) => id !== 'record')]) {
    files.set('views/trial.md', pack({ ...h, order, labels: {} }, body));
    const { tree } = outline(files, true);
    assert.equal(tree.nested, false);
    assert.deepEqual(outlineTarget(tree, 'group:trial').view.ids, new Set(h.order));
  }
  const main = unpack(files.get('views/main.md'));
  // The two reports inside trial would feed overview outside it, which feeds trial again.
  main.h.groups[0].members = ['speed', 'price', 'record'];
  files.set('views/main.md', pack(main.h, main.body));
  assert.throws(() => parseProject(files), /Projected dependency cycle/);
});
