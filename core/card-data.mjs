import { documentCard } from './direction.mjs';

// Scale the validated port clearance along with the wider face. Saved views
// still use the same graph units, including every authored bend.
export const cardSize = {
  width: 290,
  height: 138,
  step: Math.ceil(290 * documentCard.step / documentCard.width),
};

export function cardTone(state, warning) {
  if (warning || state === 'review') return 'review';
  if (state === 'active' || state === 'pause' || state === 'done') return state;
  if (state === 'me' || state === 'them' || state === 'idea') return 'waiting';
  return 'neutral';
}

export function sourceCount(n, edition) {
  if (edition) return n.uses?.length ?? 0;
  if (n.file) return (n.evidence?.length ?? 0) + Number(!!n.checked) + Number(!!n.answer);
  return n.sources.reduce((a, s) => a + s.seq.length, 0);
}

const priority = ['review', 'active', 'me', 'them', 'idea', 'pause'];

// A cover represents its own article and every folded member. Count original
// records, even for merged arrows and for neighbors outside this level. The
// caller supplies only the graph and documents available at this step.
export function cardDetails(view, graph, by, materialCount, review) {
  const details = new Map(), covers = new Map();
  for (const { id } of view.ns) {
    const members = view.groups.get(id) || [];
    const scope = [id, ...members];
    const totals = new Map();
    const counts = { sources: 0, incoming: 0, outgoing: 0 };
    for (const key of scope) {
      covers.set(key, id);
      const n = by.get(key);
      counts.sources += materialCount(n);
      const state = review(n) ? 'review' : n.state;
      totals.set(state, (totals.get(state) || 0) + 1);
    }
    const state = priority.find(k => totals.has(k)) ??
      (totals.size === 1 ? totals.keys().next().value : undefined);
    details.set(id, { counts, state, total: totals.get(state) ?? 0 });
  }
  for (const { a, b } of graph) {
    const from = covers.get(a), to = covers.get(b);
    if (from === to) continue;
    if (from !== undefined) details.get(from).counts.outgoing++;
    if (to !== undefined) details.get(to).counts.incoming++;
  }
  return details;
}
