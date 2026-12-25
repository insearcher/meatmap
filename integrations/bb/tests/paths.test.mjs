import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverPath } from '../skills/meatmap/scripts/engine/paths.mjs';

const article = (id, title = 'Kiln insulation', kind = 'report') => ({ id, kind, title, lead: '', body: '' });
const input = (a, b) => ({ a, b, type: 'uses', rel: 'input', txt: '' });
const ref = (a, b, rel, txt = '') => ({ a, b, type: 'refs', rel, txt });
const graph = (ids, pairs, anchors) => ({
  articles: ids.map(id => article(id)),
  links: pairs.map(([a, b]) => input(a, b)),
  question: 'Where did the kiln overheat?',
  anchors,
});
const kiln = {
  articles: [
    article('a', 'Why did the kiln overheat?', 'question'),
    { ...article('b', 'Inspect the sensor'), lead: 'The kiln was switched off.' },
    { ...article('c', 'Compare the measurements'), body: 'The kiln cooled slowly.' },
    article('d', 'The thermostat caused the kiln to overheat', 'decision'),
    article('e', 'Buy a tile'),
    article('g', 'Kiln overheat', 'goal'),
  ],
  links: [ref('a', 'b', 'follows', 'Start with the sensor'), input('b', 'c'), ref('c', 'd', 'reviews'),
    input('g', 'd'), ref('a', 'd', 'context', 'See also')],
  question: 'Why did the KILN overheat?',
};

test('text control and two editorial anchors on the same four-step route', () => {
  assert.deepEqual(recoverPath(kiln), { members: ['a', 'd'], edges: [] });
  assert.deepEqual(recoverPath({ ...kiln, anchors: ['d', 'a', 'a'] }),
    { members: ['a', 'b', 'c', 'd'], edges: [0, 1, 2] });
});

test('explicit abstention differs from search, and absent IDs never become articles', () => {
  assert.deepEqual(recoverPath({ ...kiln, anchors: [] }), { members: [], edges: [] });
  assert.deepEqual(recoverPath({ ...kiln, anchors: ['missing', 'e'] }),
    { members: ['e'], edges: [], missing: ['missing'] });
  for (const question of ['', 'How and why?', 'unknown vocabulary']) {
    assert.deepEqual(recoverPath({ ...kiln, question }), { members: [], edges: [] });
  }
  assert.deepEqual(recoverPath(graph([], [], undefined)), { members: [], edges: [] });
});

test('two confirmed segments can meet across one supported intermediate article', () => {
  const data = graph(['a', 'b', 'c', 'd', 'e'],
    [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e']], ['e', 'a', 'b', 'd']);
  data.question = 'different vocabulary';
  assert.deepEqual(recoverPath(data), { members: ['a', 'b', 'c', 'd', 'e'], edges: [0, 1, 2, 3] });
});

test('equal routes, including a tie before a shared tail, remain unresolved', () => {
  for (const end of ['d', 'e']) {
    const data = graph(['a', 'b', 'c', 'd', 'e'],
      [['a', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'd'], ['d', 'e']], ['a', end]);
    for (const links of [data.links, data.links.toReversed()]) {
      assert.deepEqual(recoverPath({ ...data, links }), { members: ['a', end], edges: [] });
    }
  }
});

test('three missing articles are beyond the limit, no partial path leaks out', () => {
  const data = graph(['a', 'b', 'c', 'd', 'e'],
    [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e']], ['a', 'e']);
  assert.deepEqual(recoverPath(data), { members: ['a', 'e'], edges: [] });
});

test('an ambiguous endpoint cannot cancel an independent, uniquely supported link', () => {
  const data = graph(['start', 'test', 'one', 'two', 'unclear', 'ship', 'finish'],
    [['start','test'], ['start','one'], ['start','two'], ['one','unclear'], ['two','unclear'],
      ['test','ship'], ['ship','finish']], ['start','test','unclear','finish']);
  const result = recoverPath(data);
  assert.deepEqual(result.members, ['finish','ship','start','test','unclear']);
  assert.deepEqual(result.edges, [0,5,6]);
  // Two distinct viable continuations would still require an editorial choice.
  data.links.splice(2, 1);
  assert.deepEqual(recoverPath(data).members, ['finish','start','test','unclear']);
});

test('an unrelated middle step blocks the whole gap, even if a longer route exists', () => {
  const data = graph(['a', 'b', 'c', 'd', 'x'],
    [['a', 'x'], ['x', 'd'], ['a', 'b'], ['b', 'c'], ['c', 'd']], ['a', 'd']);
  data.articles[4] = article('x', 'Repaint the bicycle');
  assert.deepEqual(recoverPath(data), { members: ['a', 'd'], edges: [] });
});

test('a shared parent, a shared child and a dangling endpoint cannot bridge separate evidence', () => {
  const data = graph(['a', 'b', 'c', 'd', 'x', 'y'],
    [['a', 'b'], ['c', 'd'], ['x', 'b'], ['x', 'c'], ['b', 'y'], ['c', 'y'],
      ['b', 'gone'], ['gone', 'c']], ['a', 'b', 'c', 'd']);
  assert.deepEqual(recoverPath(data), { members: ['a', 'b', 'c', 'd'], edges: [0, 1] });
});

test('goals and service references never manufacture a route, even with keyword matches', () => {
  const data = graph(['a', 'b', 'g'], [['a', 'g'], ['g', 'b']], ['a', 'b']);
  data.articles[2].kind = 'goal';
  data.links.push(...['context', 'supersedes', 'navigation', 'service', 'follows'].map(rel => ref('a', 'b', rel)));
  assert.deepEqual(recoverPath(data), { members: ['a', 'b'], edges: [] });
  assert.deepEqual(recoverPath({ ...data, anchors: ['a', 'g', 'b'] }), { members: ['a', 'b', 'g'], edges: [] });
  assert.deepEqual(recoverPath({ ...data, articles: [data.articles[2]], question: 'kiln', anchors: undefined }),
    { members: [], edges: [] });
});

test('a cycle and a self-link do not consume independent evidence', () => {
  const data = graph(['a', 'b', 'c', 'd', 'e'],
    [['a', 'b'], ['b', 'c'], ['c', 'a'], ['c', 'c'], ['d', 'e']], ['a', 'c', 'd', 'e']);
  assert.deepEqual(recoverPath(data), { members: ['a', 'c', 'd', 'e'], edges: [4] });
});

test('parallel evidence keeps its real source indices, opaque IDs and direction', () => {
  const data = graph(['__proto__', '01', '1'], [['__proto__', '01'], ['01', '1']], ['1', '__proto__']);
  data.links.unshift(ref('1', '__proto__', 'context'));
  data.links.push(ref('__proto__', '01', 'reviews'), input('01', '1'));
  assert.deepEqual(recoverPath(data), { members: ['01', '1', '__proto__'], edges: [1, 2, 3, 4] });
});

function canonical(data) {
  const result = recoverPath(data);
  const links = result.edges.map(index => {
    assert.ok(Number.isInteger(index) && index >= 0 && index < data.links.length);
    const link = data.links[index];
    assert.ok(result.members.includes(link.a) && result.members.includes(link.b));
    return JSON.stringify(link);
  });
  return { members: result.members, links: links.sort() };
}

test('replay, permutations and unrelated growth preserve membership and source identities', () => {
  for (const anchors of [undefined, ['a', 'd']]) {
    const data = { ...kiln, anchors };
    const before = structuredClone(data);
    const expected = canonical(data);
    const extended = {
      ...data, anchors: anchors?.toReversed(),
      articles: [article('p', 'Solar cells'), ...data.articles.toReversed(), article('q', 'Solar panels')],
      links: [input('p', 'q'), ...data.links.toReversed(), input('a', 'p')],
    };
    assert.deepEqual(canonical(extended), expected);
    assert.deepEqual(canonical(data), expected);
    assert.deepEqual(data, before);
  }
});

test('a reverse reference cannot erase a dependency, regardless of record order', () => {
  const data = graph(['a', 'b'], [['a', 'b']], ['a', 'b']);
  data.links.push(ref('b', 'a', 'reviews'));
  assert.deepEqual(recoverPath(data), { members: ['a', 'b'], edges: [0] });
  assert.deepEqual(recoverPath({ ...data, links: data.links.toReversed() }), { members: ['a', 'b'], edges: [1] });
});

test('all 4096 directed simple graphs on four IDs agree with the reachability oracle', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const arcs = ids.flatMap(a => ids.filter(b => b !== a).map(b => input(a, b)));
  for (let mask = 0; mask < 2 ** arcs.length; mask++) {
    const links = arcs.filter((_, i) => mask & (1 << i));
    const data = { ...graph(ids, [], ids), links };
    // A dependency is in a cycle exactly when its target can reach its source.
    const reach = new Map(ids.map(id => [id, new Set()]));
    for (const { a, b } of links) reach.get(a).add(b);
    for (const k of ids) for (const a of ids) {
      if (reach.get(a).has(k)) for (const b of reach.get(k)) reach.get(a).add(b);
    }
    const edges = links.flatMap(({ a, b }, i) => reach.get(b).has(a) ? [] : [i]);
    assert.deepEqual(recoverPath(data), { members: ids, edges });
    const two = { ...data, anchors: ['a', 'd'] };
    const reversed = { ...two, links: links.toReversed(), anchors: ['d', 'a'], articles: two.articles.toReversed() };
    assert.deepEqual(canonical(two), canonical(reversed));
  }
});

test('counterexample: a competing route forces abstention even if text alone finds the intended branch', () => {
  const data = graph(['a', 'b', 'c'], [['a', 'b'], ['b', 'c']], ['a', 'c']);
  data.question = 'Kiln insulation';
  const intended = { members: ['a', 'b', 'c'], edges: [0, 1] };
  assert.deepEqual(recoverPath(data), intended);
  data.articles.push(article('x', 'Bicycle spare parts'));
  data.links.push(input('a', 'x'), input('x', 'c'));
  assert.deepEqual(recoverPath({ ...data, anchors: undefined }), intended);
  assert.deepEqual(recoverPath(data), { members: ['a', 'c'], edges: [] });
});

test('one strong query term works alone, and no new bridge starts from an inferred member', () => {
  const data = graph(['a', 'b', 'c', 'd', 'e'], [['a', 'b'], ['b', 'c'], ['b', 'd'], ['d', 'e']], ['a', 'c', 'e']);
  data.question = 'Kiln?';
  assert.deepEqual(recoverPath({ ...data, anchors: undefined }),
    { members: ['a', 'b', 'c', 'd', 'e'], edges: [0, 1, 2, 3] });
  assert.deepEqual(recoverPath(data), { members: ['a', 'b', 'c', 'e'], edges: [0, 1] });
});

test('separate assignments starting at one decision lead to different checks', () => {
  const articles = ['plan','site','mobile','webTest','phoneTest','review'].map(id => article(id));
  const links = [
    ref('plan', 'site', 'requests', 'Check the site'),
    ref('plan', 'mobile', 'requests', 'Check the phone'),
    ref('site', 'webTest', 'answers'), ref('mobile', 'phoneTest', 'answers'),
    ref('webTest', 'review', 'reviews'), ref('phoneTest', 'review', 'reviews'),
  ];
  const data = { articles, links, question: 'What did the kiln check establish?' };
  assert.deepEqual(recoverPath({ ...data, anchors: ['plan','review'] }).edges, []);
  assert.deepEqual(recoverPath({ ...data, anchors: ['plan','webTest','review'] }).edges, [0,2,4]);
  assert.deepEqual(recoverPath({ ...data, anchors: ['plan','phoneTest','review'] }).edges, [1,3,5]);
});
