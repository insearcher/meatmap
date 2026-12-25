import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutView } from '../core/overview.mjs';
import { viewFlowsRight } from '../core/direction.mjs';
import { documentOutline, outlineTarget } from '../src/map-outline.js';
import { articleText, documentSearch, queryLimit } from '../core/document-search.mjs';

const words = (text) => [{ type: 'text', text }];
const ids = (hits) => hits.map(({ doc }) => doc.id);
const view = (spec, graph) => {
  const data = layoutView(spec, graph);
  return {
    ...data,
    ids: new Set(data.ns.map((n) => n.id)),
    groups: new Map(data.groups.map((g) => [g.id, g.members])),
  };
};

function fixture() {
  const docs = [
    { id: 'root', kind: 'synthesis', title: 'Project summary' },
    { id: 'inner', kind: 'synthesis', title: 'Summary of trials' },
    { id: 'one', kind: 'report', title: 'First results', short: 'Baseline', tiny: 'Start', body: 'OKF worked' },
    { id: 'two', kind: 'report', title: 'Second results', short: 'Costs' },
    { id: 'choice', kind: 'decision', title: 'Decision', body: 'Run another trial' },
  ].map((doc, i) => ({ ...doc, no: i + 1 }));
  const order = docs.map((d) => d.id);
  const graph = [{ a: 'one', b: 'two', type: 'uses' }, { a: 'two', b: 'choice', type: 'uses' }];
  const main = view({ id: 'main', order }, graph);
  const overview = view({
    id: 'main:fold', order, labels: { root: { short: 'Project cover' } },
    groups: [{ id: 'root', members: ['inner', 'one', 'two'] }],
  }, graph);
  const child = view({
    id: 'root', order: ['root', 'inner', 'one', 'two'], labels: { inner: { short: 'Experiments' } },
    groups: [{ id: 'inner', members: ['one', 'two'] }],
  }, graph);
  return { docs, views: [main, overview, child], graph };
}

test('a report found only in the article opens its leaf inside two groups in either orientation', () => {
  const slice = fixture();
  const { find } = documentSearch({ version: 3 }, slice, words);
  for (const vertical of [true, false]) {
    const tree = documentOutline(slice, vertical);
    const list = [...tree.entries];
    const hits = find(' okF ');
    assert.deepEqual(ids(hits), ['one']);
    assert.equal(hits[0].inText, true);
    assert.equal(hits[0].doc.kind, 'report');
    const target = outlineTarget(tree, hits[0].doc.id);
    assert.equal(target.document, 'one');
    assert.deepEqual(target.path, ['group:root', 'group:inner']);
    assert.ok(target.view.ids.has('one'));
    assert.ok(viewFlowsRight(target.view));
    assert.deepEqual(target.view.es.flatMap((e) => e.raw), [0]);
    assert.equal(find('  '), null);
    assert.deepEqual([...tree.entries], list);
    assert.deepEqual(ids(find('decision')), ['choice']);
    assert.equal(find('decision')[0].doc.kind, 'decision');
  }
});

test('each cover uses its own level caption while the article keeps its full title', () => {
  const slice = fixture();
  const tree = documentOutline(slice, true);
  assert.equal(tree.entries.get('group:root').title, 'Project cover');
  assert.equal(tree.entries.get('root').title, 'Project summary');
  assert.equal(tree.entries.get('group:inner').title, 'Experiments');
  assert.equal(tree.entries.get('inner').title, 'Summary of trials');
  const { find } = documentSearch({ version: 3 }, slice, words);
  assert.deepEqual(ids(find('EXPERIMENTS')), ['inner']);
  assert.deepEqual(ids(find('Summary of trials')), ['inner']);
  assert.equal(find('experiments')[0].caption, 'Experiments');
  delete slice.views[1].ns.find((n) => n.id === 'root').short;
  assert.equal(documentOutline(slice, true).entries.get('group:root').title, 'Project summary');
});

test('blank browsing, no matches, numbers, labels, stable ordering and Unicode use the same list', () => {
  const slice = fixture();
  const before = structuredClone(slice);
  const { find } = documentSearch({ version: 3 }, slice, words);
  assert.equal(find(''), null);
  assert.deepEqual(find('unlisted'), []);
  assert.deepEqual(find('!!!'), []);
  assert.deepEqual(ids(find('03')), ['one']);
  assert.deepEqual(ids(find('3')), ['one']);
  assert.deepEqual(ids(find('baseline')), ['one']);
  assert.deepEqual(ids(find('Start')), ['one']);
  assert.deepEqual(ids(find('results')), ['one', 'two']);
  assert.deepEqual(find(' '.repeat(queryLimit) + 'OKF'), null);
  assert.deepEqual(slice, before);
  // Cyrillic upper case with a diaeresis, queried in lower case without it.
  const body = String.fromCodePoint(0x41e, 0x422, 0x427, 0x401, 0x422);
  const term = String.fromCodePoint(0x43e, 0x442, 0x447, 0x435, 0x442);
  const docs = [{ ...slice.docs[2], body }];
  assert.deepEqual(ids(documentSearch({ version: 3 }, { ...slice, docs }, words).find(term)), ['one']);
});

test('the same ID cannot leak an earlier text, a future stage or an unreferenced article', () => {
  const slice = fixture();
  const model = { version: 4, storage: 'inline', articles: {
    earlier: 'Old observation', now: 'Current evidence',
    get future() { throw Error('Read an unavailable article'); },
  } };
  const at = (article) => ({ ...slice, docs: [{ ...slice.docs[2], article }] });
  const first = documentSearch(model, at('earlier'), words).find;
  const second = documentSearch(model, at('now'), words).find;
  assert.deepEqual(ids(first('observation')), ['one']);
  assert.deepEqual(second('observation'), []);
  assert.deepEqual(second('OKF'), []);
  assert.deepEqual(second('experiments'), []);
  assert.deepEqual(ids(second('evidence')), ['one']);
  assert.deepEqual(first('evidence'), []);
});

test('BB reads no bodies and accepts host results only for distinct, currently available IDs', () => {
  const slice = fixture();
  const fail = () => assert.fail('Read an unavailable body');
  const model = { version: 4, storage: 'bb', get articles() { return fail(); } };
  slice.docs.forEach((doc) => Object.defineProperty(doc, 'body', { get: fail }));
  const { find, indexBodies } = documentSearch(model, slice, fail);
  assert.deepEqual([...indexBodies()], []);
  assert.deepEqual(find('OKF'), []);
  assert.deepEqual(ids(find('OKF', ['one', 'one', 'future', 'group:inner'])), ['one']);
  assert.deepEqual(ids(find('costs', ['one', 'two'])), ['two', 'one']);
  assert.deepEqual(find('OKF'), []);
});

test('cancelling the first pass does not discard work or force a second parse', () => {
  const slice = fixture();
  slice.docs = slice.docs.map((d) => ({ ...d, body: d.title }));
  const parsed = [];
  const search = documentSearch({ version: 3 }, slice, (body) => {
    parsed.push(body);
    return words(body);
  });
  assert.deepEqual(parsed, []);
  const first = search.indexBodies();
  first.next();
  first.return();
  assert.deepEqual(parsed, ['Project summary']);
  Array.from(search.indexBodies());
  assert.deepEqual(parsed, slice.docs.map((d) => d.title));
  assert.deepEqual([...search.indexBodies()], []);
  assert.deepEqual(search.find('absent'), []);
  assert.equal(parsed.length, slice.docs.length);
});

test('only rendered Markdown token text is searchable, including nested lists and tables', () => {
  const tokens = [
    { type: 'html', text: '<!-- secret -->' },
    { type: 'paragraph', tokens: [
      ...words('O'), { type: 'strong', tokens: words('KF') }, ...words(' '),
      { type: 'link', href: 'https://example.invalid/secret', tokens: words('label') },
    ] },
    { type: 'list', items: [{ tokens: [{ type: 'blockquote', tokens: words('quote') }] }] },
    { type: 'table', header: [{ tokens: words('cost') }], rows: [[{ tokens: words('value') }]] },
  ];
  assert.equal(articleText(tokens).trim().replace(/\s+/g, ' '), 'OKF label quote cost value');
});
