import { viewFlowsRight } from '../core/direction.mjs';
import { cardSize } from '../core/card-data.mjs';
import { pathsAtStep } from './path-view.js';

// The author's topics, or -1 when this stage has nothing to fold.
export const foldedView = (views) => views.findIndex((v) => v?.id === 'main:fold' && v.groups.size > 0);

// The card that stands for a document in a view, even when a topic hides it.
export function cardFor(view, id) {
  if (view.ids.has(id)) return id;
  const topic = [...view.groups].find(([, members]) => members.includes(id));
  return topic?.[0] ?? (view.ids.has(view.initial) ? view.initial : view.ns[0].id);
}

// A reconstructed stage limits visibility inside one snapshot. Neither an
// aggregated wire nor a folded group may expose a later document.
export function atStep(map, by, step) {
  const limit = map.steps.length === 1 ? Infinity : step;
  const available = (id) => by.has(id) && (by.get(id).step ?? 1) <= limit;
  const visible = (e) => e && available(e.a) && available(e.b);
  const docs = map.nodes.filter((n) => available(n.id));
  // Saved edges index the whole snapshot. Reprojected edges index this stage.
  // Normalize both here so a click can never reveal an entry from a later stage.
  const graph = [];
  const indices = map.graph.map((link) => visible(link) ? graph.push(link) - 1 : -1);
  const views = map.views.map((raw) => {
    if (!viewFlowsRight(raw, cardSize)) throw Error('Invalid left-to-right view');
    const ns = raw.ns.filter((n) => available(n.id));
    const ids = new Set(ns.map((n) => n.id));
    const groups = new Map();
    for (const g of raw.groups) {
      const members = g.members.filter(available);
      if (members.length && !ids.has(g.id)) return null;
      if (members.length) groups.set(g.id, members);
    }
    if (!ids.size) return null;
    const es = [];
    for (const e of raw.es) {
      if (!ids.has(e.a) || !ids.has(e.b)) continue;
      const indexes = e.raw.map((i) => indices[i]).filter((i) => i >= 0);
      if (!indexes.length && !e.scope) continue;
      es.push({ ...e, raw: indexes, pinned: indexes.some((i) => graph[i].type === 'uses') });
    }
    return { ns, ids, groups, es, goal: raw.goal, title: raw.title, id: raw.id, initial: raw.initial };
  });
  // Match the source list exactly, including stage references and deduplication.
  const sources = new Map(docs.map(n => [n.id, new Set(n.sources)]));
  for (const s of map.steps.slice(0, step)) if (s.src) sources.get(s.focus)?.add(s.src);
  return { views, docs, available, graph, sources, paths: pathsAtStep(map.paths, available) };
}
