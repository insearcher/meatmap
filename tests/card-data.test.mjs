import test from 'node:test';
import assert from 'node:assert/strict';
import { cardDetails, cardSize, cardTone, sourceCount } from '../core/card-data.mjs';
import { documentCard, viewFlowsRight } from '../core/direction.mjs';
import { layoutView } from '../core/overview.mjs';

const docs = new Map([
  ['a', { state: 'done', files: 1 }],
  ['b', { state: 'active', files: 2 }],
  ['c', { state: 'idea', files: 0 }],
  ['d', { state: 'done', files: 1 }],
  ['e', { state: 'done', files: 0 }],
  ['f', { state: 'done', files: 0 }],
]);
const graph = [
  { a: 'a', b: 'b', type: 'uses' },
  { a: 'a', b: 'c', type: 'uses' },
  { a: 'b', b: 'c', type: 'uses' },
  { a: 'b', b: 'c', type: 'refs' },
  { a: 'd', b: 'b', type: 'refs' },
  { a: 'c', b: 'd', type: 'uses' },
];
function counts(by, view) {
  return cardDetails(view, graph, by, n => n.files, n => n.stale);
}

test('the card palette distinguishes active work, pending input, reviews and pauses', () => {
  for (const state of ['active', 'done', 'pause']) assert.equal(cardTone(state), state);
  for (const state of ['me', 'them', 'idea']) assert.equal(cardTone(state), 'waiting');
  for (const state of [undefined, 'cancel']) assert.equal(cardTone(state), 'neutral');
  assert.equal(cardTone('done', 'Missing input'), 'review');
  assert.equal(cardTone('review'), 'review');
});

test('folding counts each original link across the boundary and each article once', () => {
  const covers = [{ id: 'a', members: ['b', 'e'] }, { id: 'd', members: ['c', 'f'] }];
  assert.ok(cardSize.step / cardSize.width >= documentCard.step / documentCard.width);
  for (const mask of [0, 1, 3, 2, 0]) {
    const groups = covers.filter((_, i) => mask & (1 << i));
    const raw = layoutView({ id: 'main', order: [...docs.keys()], groups }, graph, cardSize);
    assert.ok(viewFlowsRight(raw, cardSize));
    const result = counts(docs, { ns: raw.ns, groups: new Map(groups.map(g => [g.id, g.members])) });
    const sum = name => [...result.values()].reduce((s, d) => s + d.counts[name], 0);
    assert.equal(sum('sources'), 4);
    assert.equal(sum('incoming'), graph.length - raw.internal.length);
    assert.equal(sum('outgoing'), sum('incoming'));
    if (mask & 1) {
      assert.deepEqual(result.get('a'), {
        state: 'active', total: 1, counts: { sources: 3, incoming: 1, outgoing: 3 },
      });
    } else assert.equal(result.get('a').state, 'done');
    if (mask & 2) assert.equal(result.get('d').state, 'idea');
  }
});

test('a topic never claims completion for unknown members and retains links to other levels', () => {
  const view = { ns: [{ id: 'a' }], groups: new Map([['a', ['b']]]) };
  const changed = new Map(docs);
  for (const [member, expected] of [
    [{}, undefined], [{ state: 'pause' }, 'pause'], [{ state: 'done' }, 'done'],
    [{ state: 'done', stale: true }, 'review'],
  ]) {
    changed.set('b', { ...member, files: 0 });
    const info = counts(changed, view).get('a');
    assert.equal(info.state, expected);
    assert.equal(info.counts.incoming, 1);
    assert.equal(info.counts.outgoing, 3);
  }
});

test('flat cards count only material exposed by the matching reader', () => {
  const n = { sources: [{ seq: [1, 2] }, { seq: [3] }], uses: [{}] };
  assert.equal(sourceCount(n), 3);
  const note = { ...n, file: 'note.md', evidence: [1, 2], answer: 'yes', checked: 'ok' };
  assert.equal(sourceCount(note), 4);
  assert.equal(sourceCount(note, true), 1);
});
