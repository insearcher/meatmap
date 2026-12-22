// Browser-safe projection. No file reads, hashing or rendering.
import { check, fields, id, record, text, unique } from './fields.mjs';

// Iterative even for a long chain. Callers validate endpoints before sorting.
export function topological(ids, pairs, error) {
  const next = new Map(ids.map((k) => [k, []]));
  const degree = new Map(ids.map((k) => [k, 0]));
  for (const [from, to] of pairs) {
    next.get(from).push(to);
    degree.set(to, degree.get(to) + 1);
  }
  const queue = ids.filter((k) => degree.get(k) === 0);
  for (const k of queue) {
    for (const child of next.get(k)) {
      degree.set(child, degree.get(child) - 1);
      if (degree.get(child) === 0) queue.push(child);
    }
  }
  check(queue.length === ids.length, error);
  return queue;
}

// Preserve the index of every original edge, even when both endpoints fold
// into the same overview. Different relations may share the same endpoints.
export function project(ids, edges, groups = []) {
  return fold(ids, edges, groups, false);
}

// Named views can reference an existing synthesis. Keep all raw links for the
// article and give the layout only one wire per ordered pair of documents.
export function projectView({ order, groups = [] }, graph) {
  const visible = new Set([...order, ...groups.map((g) => g.id)]);
  const indexes = [];
  const edges = graph.filter(({ a, b }, i) => {
    if (!visible.has(a) || !visible.has(b)) return false;
    indexes.push(i);
    return true;
  });
  const folded = fold([...visible], edges, groups, true);
  const pairs = new Map();
  for (const { from, to, type, raw } of folded.edges) {
    const key = from + '/' + to;
    if (!pairs.has(key)) pairs.set(key, { from, to, type, raw: [] });
    const wire = pairs.get(key);
    wire.raw.push(...raw.map((i) => indexes[i]));
    if (type === 'uses') wire.type = 'uses';
  }
  return {
    ids: folded.ids,
    edges: [...pairs.values()],
    internal: folded.internal.map((e) => indexes[e.raw]),
  };
}

// A parsed view can identify an existing synthesis by role. In the standalone
// API the same ID would silently merge an unrelated node with the group.
function fold(ids, edges, groups, knownOverviews) {
  check(unique(ids) && ids.every(id), 'Invalid or duplicate member');
  check(Array.isArray(groups) && Array.isArray(edges), 'Invalid groups or edges');
  const rep = new Map(ids.map((k) => [k, k]));
  const names = new Set();
  for (const group of groups) {
    fields(group, ['id', 'members']);
    check(
      id(group.id) && !names.has(group.id) && Array.isArray(group.members) && group.members.length > 1,
      'Invalid or duplicate group',
    );
    check(knownOverviews || !rep.has(group.id), 'Ambiguous group ID');
    names.add(group.id);
  }
  for (const group of groups) {
    for (const key of group.members) {
      check(rep.has(key) && rep.get(key) === key && !names.has(key), 'Overlapping or absent member');
      rep.set(key, group.id);
    }
  }
  const order = [...new Set(rep.values())];
  const external = new Map();
  const internal = [];
  const original = [];
  const folded = [];
  for (const [i, edge] of edges.entries()) {
    check(record(edge) && rep.has(edge.a) && rep.has(edge.b), 'Unknown endpoint');
    const { a, b, type = 'refs', rel } = edge;
    check(a !== b && text(type) && (rel === undefined || text(rel)), 'Invalid edge');
    const from = rep.get(a);
    const to = rep.get(b);
    if (type === 'uses') original.push([a, b]);
    if (from === to) {
      internal.push({ group: from, raw: i });
      continue;
    }
    const key = JSON.stringify([from, to, type, rel]);
    if (!external.has(key)) {
      const bucket = { from, to, type, raw: [] };
      if (rel !== undefined) bucket.rel = rel;
      external.set(key, bucket);
      if (type === 'uses') folded.push([from, to]);
    }
    external.get(key).raw.push(i);
  }
  topological(ids, original, 'Dependency cycle');
  topological(order, folded, 'Projected dependency cycle');
  return { ids: order, edges: [...external.values()], internal };
}
