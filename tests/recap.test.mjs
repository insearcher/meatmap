import test from 'node:test';
import assert from 'node:assert/strict';
import { recapIndex, recapRows } from '../src/bb/recap.js';
import { markPath } from '../core/highlight.mjs';

const doc = (id, kind = 'task', revision = 'v1') =>
  ({ id, kind, revision, title: id, freshness: 'current', state: 'done' });
const input = (a, b, rel = 'input', edition = 'v1') => ({ a, b, rel, edition, type: 'refs' });
function index(nodes, graph, previous = [], okf) {
  const slice = { docs: nodes, graph, available: id => nodes.some(n => n.id === id) };
  const frames = [...previous, { key: 'team', nodes, graph }];
  return recapIndex({ frames, okf }, frames.length - 1, slice, !!okf);
}

test('the recap uses only visible articles and never treats completion as proof of deployment', () => {
  const goal = { ...doc('a','goal'), state:'active' };
  const decision = { ...doc('b','decision'), freshness:'review' };
  const task = { ...doc('c'), state:'active' };
  const rows = recapRows({ docs:[goal, decision, task] }, 'future');
  assert.equal(rows.focus, task);
  assert.deepEqual(rows.picks, [decision]);
  assert.deepEqual(rows.rest, [task]);
  assert.equal(rows.open, 1);
  assert.equal(rows.changed, decision);
});

test('the same graph lights only the evidence chain, including repeated links and a folded cover', () => {
  const nodes = ['goal','request','report','decision','elsewhere'].map(id => doc(id));
  const graph = [
    input('goal','request','requests'), input('request','report','answers'),
    input('report','decision'), input('report','decision','reviews'),
    input('goal','decision','follows'), input('elsewhere','report','context'),
    input('decision','report','context'),
  ];
  const data = index(nodes, graph);
  const trail = data.trace(data.current.get('decision'));
  assert.deepEqual(trail.members, ['decision','report','request','goal']);
  assert.deepEqual(trail.edges, [2,3,1,0]);
  const view = { ns:[{ id:'goal' },{ id:'cover' },{ id:'decision' }],
    groups:new Map([['cover',['request','report']]]), es:[{raw:[0]},{raw:[2,3,4]}] };
  const marked = markPath(trail,view,graph);
  assert.equal(marked.marked.get('cover'),2);
  assert.deepEqual([...marked.sources],[0,2,3]);
});

test('a pinned predecessor never borrows a later link or an article from a different map', () => {
  const now = [doc('a','report','v2'),doc('b','report','v2'),doc('d','decision')];
  const graph = [input('b','d'), input('a','b','input','v2')];
  const old = {key:'team', nodes:[doc('b')], graph:[input('a','b')]};
  const data = index(now, graph, [old, {key:'other', nodes:[doc('a'),doc('b')]}]);
  const decision = data.current.get('d');
  const [basis] = data.inputs(decision);
  assert.equal(basis.cited.frame, 0);
  assert.equal(basis.now.doc.revision,'v2');
  assert.equal(data.inputs(basis.cited)[0].cited, undefined);
  assert.deepEqual(data.trace(decision), { members:['d','b'], edges:[0] });
  const fresh = index(now, graph);
  assert.deepEqual(fresh.trace(fresh.current.get('d')), { members:['d'], edges:[] });
});

test('OKF uses the cited row and preserves a matching earlier chain, even for opaque IDs', () => {
  const row = (id, revision, links) => ({...doc(id,'report',revision), okf:{ id:'folder/'+id, links }});
  const link = (id, h='v1') => ({id:'folder/'+id,h,role:'input'});
  const now = [row('a','v1',[]), row('b','v2',[link('a')]),row('c','v1',[link('b')])];
  const graph = [input('a','b'), input('b','c')];
  const data = index(now,graph,[],{history:[row('b','v1',[link('a')])]});
  const decision = data.current.get('c');
  assert.equal(data.inputs(decision)[0].cited.active,false);
  assert.deepEqual(data.trace(decision),{members:['c','b','a'],edges:[1,0]});
  const missing = index(now, graph, [], {history:[]});
  assert.deepEqual(missing.trace(missing.current.get('c')), { members:['c'], edges:[] });
});

test('recorded inputs match type, role, endpoints and edition even on a shared wire', () => {
  const row = (id, links = []) => ({ ...doc(id), okf: { id, links } });
  const from = (type, role = 'input') => ({ id: 'a', h: 'v1', type, role });
  const nodes = [row('a'), row('b', [from('refs', 'reviews'), from('uses'), from('refs')]), row('c')];
  const graph = [
    input('a', 'b', 'reviews'), input('a', 'c'), input('c', 'b'),
    input('a', 'b', 'input', 'v2'), input('a', 'b'), { ...input('a', 'b'), type: 'uses' },
  ];
  const rec = index(nodes, graph, [], { history: [] });
  const selection = rec.current.get('b');
  const [basis] = rec.inputs(selection);
  assert.equal(basis.cited, rec.current.get('a'));
  assert.deepEqual(basis.edges, [5, 4]);
  assert.deepEqual(rec.trace(selection), { members: ['b', 'a'], edges: [5, 4] });
  const partial = index(nodes, graph.slice(0, -1), [], { history: [] });
  assert.deepEqual(partial.trace(partial.current.get('b')).edges, [4]);
});

test('an untyped historical input remains navigable without borrowing a recorded edge', () => {
  const row = (id, revision, links = []) => ({ ...doc(id, 'report', revision), okf: { id, links } });
  const ref = id => ({ id, h: 'v1', role: 'input', type: 'refs' });
  const old = row('b', 'v1', [{ id: 'a', h: 'v1', role: 'input' }]);
  const nodes = [row('a', 'v1'), row('b', 'v2', [ref('a')]), row('c', 'v1', [ref('b')])];
  const rec = index(nodes, [input('a', 'b'), input('b', 'c')], [], { history: [old] });
  assert.deepEqual(rec.trace(rec.current.get('c')), { members: ['c', 'b', 'a'], edges: [1] });
});
