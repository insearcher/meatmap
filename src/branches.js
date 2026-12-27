// The whole map of a base, drawn as branches. A row of topics says which part
// of the work an article belongs to, so a level always means "part of". Links
// between articles never move a card.

// Read the tree from the saved views. Topics come from the folded view, and
// section links tell which card lists them. Return null for a map without a
// contents page, where a group can be one step of a chain.
export function branchTree({ views, graph, docs }) {
  const fold = views.find((v) => v?.id === 'main:fold' && v.groups.size);
  if (!fold || !views[0]) return null;
  const topics = fold.groups, listed = new Map(), cover = new Map();
  for (const [id, members] of topics) for (const m of members) cover.set(m, id);
  for (const { a, b, rel } of graph)
    if (rel === 'section' && fold.ids.has(a) && fold.ids.has(b) && !listed.has(b)) listed.set(b, a);
  const top = (id) => {
    const seen = new Set();
    while (listed.has(id) && !seen.has(id)) { seen.add(id); id = listed.get(id); }
    return id;
  };
  const roots = new Map();
  for (const id of topics.keys()) roots.set(top(id), (roots.get(top(id)) ?? 0) + 1);
  const root = [...roots.keys()].find((id) => !topics.has(id) && roots.get(id) * 2 > topics.size);
  if (!root) return null;

  const parents = new Map();
  for (const { id } of docs) {
    if (cover.has(id) || id === root) continue;
    // The contents can leave out an article that something else leads to.
    const lead = topics.has(id) ? root : fold.es.find((e) => !e.undirected && e.b === id)?.a;
    parents.set(id, listed.get(id) ?? lead ?? root);
  }
  // A card in a loop or under nothing stands next to the topics.
  for (const id of parents.keys())
    for (let k = parents.get(id), n = 0; k !== root; k = parents.get(k))
      if (k === undefined || k === id || ++n > parents.size) { parents.set(id, root); break; }

  // Inside a topic an article grows out of the closest article it relies on.
  const next = new Map();
  for (const { a, b } of graph)
    if (cover.has(b) && a !== b && (cover.get(a) ?? a) === cover.get(b)) next.set(a, [...(next.get(a) ?? []), b]);
  const place = new Map(docs.map(({ id }, i) => [id, i]));
  for (const id of topics.keys()) {
    for (let level = [id]; level.length;) {
      const found = [];
      for (const a of level) for (const b of next.get(a) ?? [])
        if (!parents.has(b)) { parents.set(b, a); found.push(b); }
      level = found.sort((a, b) => place.get(a) - place.get(b));
    }
    for (const m of topics.get(id)) if (!parents.has(m)) parents.set(m, id);
  }
  const children = new Map(docs.map(({ id }) => [id, []]));
  for (const { id } of docs) if (parents.has(id)) children.get(parents.get(id)).push(id);
  // A page filed under a topic belongs to its branch, even without a group.
  const head = (id) => id === root || topics.has(id) || (!cover.has(id) && head(parents.get(id)) && !topics.has(parents.get(id)));
  const heads = new Set(docs.map(({ id }) => id).filter(head));
  const below = (id) => children.get(id).flatMap((k) => [k, ...below(k)]);
  return { root, parents, children, heads, below, view: views[0] };
}

export const branchSize = { page: { width: 290, height: 112 }, head: 190, gap: 13, indent: 30, row: 300, topic: 46, part: 72 };

// Place every card in pixels. A row belongs to one level of the contents. The
// articles of a topic run down below it. An article with several followers
// moves them one step to the right, and a single next step stays in line.
// A topic with a long list can hang it in several strands. Each of them starts
// at the card of the topic, and an article never leaves its followers.
export function branchMap({ root, children, heads }, size = branchSize, room = () => 0, limit = Infinity) {
  const { page, head, gap, indent, row, topic, part } = size;
  const cells = new Map(), lines = new Map();
  const tall = (id) => page.height + gap + room(id) + children.get(id).reduce((sum, k) => sum + tall(k), children.get(id).length === 1 ? 6 : 0);
  function articles(id, x, y) {
    const items = children.get(id), level = cells.get(id).level + 1;
    let right = x;
    const put = (k, x, y) => {
      cells.set(k, { x, y, width: page.width, height: page.height, level });
      const next = articles(k, x, y + page.height + room(k));
      right = Math.max(right, x + page.width, next.right);
      return next.bottom;
    };
    if (items.length === 1 && !heads.has(id)) {
      const from = cells.get(id).y + page.height, to = y + gap + 6;
      lines.set(items[0], 'M' + (x + indent - 6) + ' ' + from + 'V' + to);
      return { bottom: put(items[0], x, to), right };
    }
    const start = cells.get(id).y + cells.get(id).height, strands = heads.has(id) ? limit : Infinity;
    let bottom = y, deepest = y;
    for (const k of items) {
      if (bottom > y && bottom - y + tall(k) > strands) { x = right + topic / 2; bottom = y; }
      const top = bottom + gap, middle = top + page.height / 2, trunk = x + 13;
      lines.set(k, 'M' + trunk + ' ' + start + 'V' + (middle - 12) + 'Q' + trunk + ' ' + middle + ' ' + (x + indent) + ' ' + middle);
      bottom = put(k, x + indent, top);
      deepest = Math.max(deepest, bottom);
    }
    return { bottom: deepest, right };
  }
  function branch(id, x, level) {
    const y = level * row, items = children.get(id);
    cells.set(id, { x, y, width: page.width + indent, height: head, level });
    const parts = items.filter((k) => heads.has(k));
    let right = x + page.width + indent;
    if (parts.length) {
      let at = x;
      for (const k of parts) at = branch(k, at, level + 1) + (children.get(k).some((c) => heads.has(c)) ? part : 0) + topic;
      right = Math.max(right, ...parts.map((k) => cells.get(k).x + cells.get(k).width));
    }
    const pages = items.filter((k) => !heads.has(k));
    if (pages.length) right = Math.max(right, articles(id, x, y + head).right);
    cells.get(id).width = right - x;
    return right;
  }
  branch(root, 0, 0);
  // The first card stays in the middle and keeps to a readable shape.
  const first = cells.get(root), whole = first.width;
  first.width = Math.min(whole, Math.max(page.width + indent, whole * .5));
  first.x = (whole - first.width) / 2;
  for (const [id, cell] of cells) {
    const items = children.get(id).filter((k) => heads.has(k));
    if (!items.length) continue;
    const from = cell.x + cell.width / 2, bottom = cell.y + head, bus = bottom + (row - head) / 2;
    for (const k of items) {
      const to = cells.get(k), x = to.x + to.width / 2;
      // A wide card stands above all of its topics, so the line runs straight down.
      const straight = id !== root;
      lines.set(k, straight ? 'M' + x + ' ' + bottom + 'V' + to.y : 'M' + from + ' ' + bottom + 'V' + bus + 'H' + x + 'V' + to.y);
    }
  }
  const boxes = [...cells.values()];
  return {
    cells, lines,
    width: Math.max(...boxes.map((c) => c.x + c.width)),
    height: Math.max(...boxes.map((c) => c.y + c.height)),
  };
}

// A tall map leaves the sides of a wide window empty. First hang the longest
// lists in several strands while that makes the whole map clearly larger. Then
// let wider cards take what is left. Neither ever makes the map smaller.
export function fillWindow(tree, { width, height }, room, size = branchSize) {
  const at = (w, limit) => branchMap(tree, { ...size, page: { ...size.page, width: w } }, room, limit);
  const fit = (map) => Math.min(1, width / map.width, height / map.height);
  const narrow = size.page.width, wide = Math.round(narrow * 1.4), step = size.page.height + size.gap;
  let first = at(narrow), limit;
  for (const rows of [60, 48, 38, 30, 24, 19, 15]) {
    if (first.height <= rows * step) continue;
    const next = at(narrow, rows * step);
    if (fit(next) > fit(first) * 1.08) { first = next; limit = rows * step; }
  }
  const free = width / Math.min(1, height / first.height) - first.width;
  if (free <= 0) return first;
  const grow = (at(wide, limit).width - first.width) / (wide - narrow);
  const w = Math.min(wide, narrow + Math.floor(free / grow / 10) * 10);
  return w > narrow ? at(w, limit) : first;
}

// A link between two branches, drawn only while the reader asks for it.
export function crossLine(a, b) {
  const y = a.y + a.height / 2, Y = b.y + b.height / 2;
  if (a.x < b.x + b.width && b.x < a.x + a.width) {
    // The same column. Go around on the right.
    const x = a.x + a.width, X = b.x + b.width, out = Math.max(x, X) + Math.min(160, 40 + Math.abs(Y - y) / 8);
    return 'M' + x + ' ' + y + 'C' + out + ' ' + y + ' ' + out + ' ' + Y + ' ' + X + ' ' + Y;
  }
  const right = a.x < b.x, x = right ? a.x + a.width : a.x, X = right ? b.x : b.x + b.width, middle = (x + X) / 2;
  return 'M' + x + ' ' + y + 'C' + middle + ' ' + y + ' ' + middle + ' ' + Y + ' ' + X + ' ' + Y;
}

// Sum up the links of every pair of cards. A pair that already has a line in
// the tree keeps its links there. An arrowhead needs a single direction.
export function branchWires({ parents }, graph) {
  const pairs = new Map(), key = (a, b) => JSON.stringify([a, b].sort());
  for (const [b, a] of parents) pairs.set(key(a, b), { a, b, raw: [], tree: true });
  graph.forEach(({ a, b }, i) => {
    if (a === b) return;
    const k = key(a, b), wire = pairs.get(k) ?? { a, b, raw: [], pinned: false };
    pairs.set(k, wire);
    wire.raw.push(i);
    if (wire.a !== a && !wire.tree) wire.undirected = true;
  });
  return [...pairs.values()];
}

// The contents list follows the same tree. A topic lists its articles in the
// reading order, without the steps between them.
export function branchOutline(tree, docs) {
  const by = new Map(docs.map((d, i) => [d.id, { ...d, i }])), entries = new Map();
  const { view, root, heads, children, below } = tree;
  const visit = (ids, parents) => ids.map((id) => {
    const doc = by.get(id), kids = children.get(id);
    const parts = kids.filter((k) => heads.has(k));
    const entry = { id, document: id, title: doc.short || doc.title, number: doc.no, mode: 0, view, ids: [id], parents };
    entries.set(id, entry);
    if (heads.has(id) && kids.length && id !== root) {
      const pages = kids.filter((k) => !heads.has(k)).flatMap((k) => [k, ...below(k)]).sort((a, b) => by.get(a).i - by.get(b).i);
      const path = [...parents, id];
      entry.items = [...visit(parts, path), ...pages.map((k) => {
        const doc = by.get(k), item = { id: k, document: k, title: doc.short || doc.title, number: doc.no, mode: 0, view, ids: [k], parents: path };
        entries.set(k, item);
        return item;
      })];
      entry.count = below(id).length + 1;
    }
    return entry;
  });
  const items = visit([root, ...children.get(root)], []);
  return { items, entries, count: docs.length, branches: true,
    root: { id: '', mode: 0, view, ids: docs.map((d) => d.id), parents: [] } };
}
