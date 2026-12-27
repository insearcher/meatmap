import { cardSize } from '../core/card-data.mjs';
import { layoutView } from '../core/overview.mjs';
import { groupView } from './group-view.js';

// Only coordinates and explicit membership define the list. Connecting two
// cards changes neither their depth nor their parent. Never sort in place:
// the graph's own order also indexes the author's links and documents.
export function screenOrder(items) {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x);
}

// The entries are the immediate children of each level, in canvas units.
// A level can also be chosen directly, without opening its parents first.
export function mapOutline(roots, children, describe) {
  const entries = new Map();
  function visit(nodes, parents) {
    return screenOrder(nodes).map((cell) => {
      const { id } = cell;
      if (entries.has(id)) throw Error('Repeated outline entry');
      const entry = { ...describe(id), id, parents };
      entries.set(id, entry);
      const next = children(id);
      if (next?.length) {
        entry.items = visit(next, [...parents, id]);
        entry.count = entry.items.reduce((sum, item) => sum + (item.count ?? 1), 0);
      }
      return entry;
    });
  }
  const items = visit(roots, []);
  return { items, entries, count: items.reduce((sum, item) => sum + (item.count ?? 1), 0) };
}

// Keep the cover and its own article independently selectable. A named view
// can refine a cover only if it accounts for exactly the same documents.
// No relationships, text or future stages are consulted here.
export function documentOutline({ views, docs, graph }, vertical) {
  const index = new Map(docs.map((d) => [d.id, d]));
  const root = Math.max(0, views.findIndex((v) => v?.id === 'main:fold'));
  const details = new Map();
  const levels = new Map();
  function level(mode, view = views[mode]) {
    return view.ns.map(({ id, x, y, short }) => {
      const members = view.groups.get(id);
      const doc = index.get(id);
      const key = members ? 'group:' + id : id;
      const title = members && short ? short : doc.title;
      const info = { title, number: doc.no, mode, view, ids: [id] };
      if (members) {
        const scope = new Set([id, ...members]);
        const nested = views.findIndex((v, i) => {
          if (!v || i === mode || v.id !== id || !v.ids.has(id) || v.groups.has(id)) return false;
          const all = [...v.ids, ...[...v.groups.values()].flat()];
          return all.length === scope.size && all.every((k) => scope.has(k));
        });
        info.mode = Math.max(0, nested);
        info.view = views[nested];
        if (!info.view) {
          // Fitting a rectangle in the full map can include unrelated cards
          // between members. Keep only the induced graph, with the original
          // edge indexes so every connection still opens its explanation.
          const order = views[0].ns.map((n) => n.id).filter((k) => scope.has(k));
          const detail = layoutView({ id: 'group:' + id, initial: id, order }, graph, cardSize);
          info.view = { ...detail, ids: scope, groups: new Map() };
        }
        // Every level has one shared set of coordinates for the list,
        // its cards, and its incoming and outgoing connectors.
        info.view = groupView(info.view, graph, index);
        info.members = members.length;
        const kids = level(info.mode, info.view);
        levels.set(key, kids);
        info.ids = kids.map((k) => k.document);
      }
      details.set(key, info);
      return { id: key, document: id, x: vertical ? y : x, y: vertical ? x : y };
    });
  }
  const roots = level(root);
  const tree = mapOutline(roots, (id) => levels.get(id), (id) => details.get(id));
  tree.root = { id: '', mode: root, view: views[root], ids: roots.map((n) => n.document), parents: [] };
  tree.nested = tree.items.some((n) => n.items?.some((child) => child.items));
  return tree;
}

export function outlineTarget(tree, key) {
  const entry = key ? tree.entries.get(key) : tree.root;
  if (!entry) return null;
  // The whole map has no levels to enter. A topic is a place on it.
  const path = tree.branches ? [] : entry.items ? [...entry.parents, entry.id] : entry.parents;
  const id = key ? key.replace(/^group:/, '') : entry.view.initial;
  const document = entry.view.ids.has(id) ? id : entry.ids[0];
  return { key, path, document, view: entry.view, mode: entry.mode, ids: new Set(entry.ids) };
}

// Center the chosen siblings in the usable canvas. Points are cell centers,
// so the first and last cards need their half extents on either side.
export function fitLevel(cells, { width, height, top = 0 }, maxZoom, margin = 16) {
  if (!cells.length || width <= 0 || height <= 0) return null;
  let left = Infinity, right = -Infinity, first = Infinity, last = -Infinity;
  for (const { x, y, w, h } of cells) {
    left = Math.min(left, x - w / 2);
    right = Math.max(right, x + w / 2);
    first = Math.min(first, y - h / 2);
    last = Math.max(last, y + h / 2);
  }
  const zoom = Math.min(maxZoom, Math.max(1, width - margin * 2) / (right - left),
    Math.max(1, height - margin * 2) / (last - first));
  return {
    x: (width - (left + right) * zoom) / 2,
    y: top + (height - (first + last) * zoom) / 2,
    zoom,
  };
}
