import { layoutView } from './overview.mjs';
import { cardSize } from './card-data.mjs';

// Project membership onto the cards already on screen. Two matching covers
// do not imply that the underlying articles are connected.
export function markPath(path, view, graph) {
  if (!path) return null;
  const ids = new Set(path.members), marked = new Map(), endpoints = new Map();
  for (const { id } of view.ns) {
    for (const member of [id, ...(view.groups.get(id) || [])]) {
      if (!ids.has(member)) continue;
      endpoints.set(member, id);
      marked.set(id, (marked.get(id) ?? 0) + 1);
    }
  }
  // A computed path may deliberately leave a gap between relevant articles.
  const allowed = path.edges && new Set(path.edges), sources = new Set();
  for (const wire of view.es) for (const i of wire.raw) {
    if (allowed && !allowed.has(i)) continue;
    const { a, b } = graph[i];
    if (endpoints.has(a) && endpoints.has(b) && endpoints.get(a) !== endpoints.get(b)) sources.add(i);
  }
  return { marked, endpoints, sources };
}

// Only an explicit navigation action can open the shared ancestor.
export function levelFor(path, tree) {
  if (!path.members.length) return '';
  const trails = path.members.map(id => tree.entries.get(id).parents);
  let key = '';
  for (const [i, parent] of trails[0].entries()) {
    if (!trails.every(t => t[i] === parent)) break;
    key = parent;
  }
  return key;
}

// Scope lines belong to the overview, never to the source graph. They can
// share a route with a real citation. Retain only its actual source indexes.
export function goalOverview(spec, graph, goal) {
  if (graph.some(e => e.b === goal)) throw Error('Expected a root goal without incoming links');
  const scopes = spec.groups.map(g => ({ a: goal, b: g.id, type: 'refs' }));
  const view = layoutView(spec, [...graph, ...scopes], cardSize);
  const es = view.es.map(e => e.raw.some(i => i >= graph.length)
    ? { ...e, scope: true, raw: e.raw.filter(i => i < graph.length) }
    : e);
  return { ...view, goal, es };
}
