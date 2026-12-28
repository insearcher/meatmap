// The whole map of a base, drawn as stories. Every topic is a panel, and inside
// it an article stands to the right of what led to it. Panels fill the window in
// even rows, in the order of the contents, so their edges line up.
import { projectLayout } from '../core/overview.mjs';

export const storyCard = { width: 232, height: 136, column: 304, row: 166 };
const { width: W, height: H, column: COL, row: ROW } = storyCard;
const upHalf = (v) => Math.ceil(v * 2 - .02) / 2;

// Sizes around the cards, in map units. They follow the scale of the whole map,
// so names and gaps look the same on a small map and on a large one.
export function storyFrame(k) {
  return { name: 134 * k, pad: Math.max(16, 72 * k), head: 250 * k, gap: 60 * k, areaName: 165 * k, areaHead: 270 * k, areaGap: 170 * k };
}

// Panels in the order of the contents. A page without articles of its own is a
// card in the panel of its parent. The path names the areas above a panel.
export function storyBlocks({ root, children, heads }) {
  const blocks = [], areas = [], inner = new Map();
  const part = (id) => heads.has(id) && children.get(id).length > 0;
  const chain = (id) => [id, ...children.get(id).flatMap(chain)];
  function visit(id, above) {
    const kids = children.get(id), parts = kids.filter(part), cards = kids.filter((k) => !part(k)).flatMap(chain);
    const own = parts.length || id === root ? id : above.at(-1) ?? root;
    if (cards.length) {
      let area = areas.find((a) => a.id === own);
      if (!area) areas.push(area = { id: own, path: own === root ? [] : own === id ? [...above, id] : above, blocks: [] });
      const block = { id, area: own, cards };
      area.blocks.push(block);
      blocks.push(block);
    }
    const at = blocks.length;
    for (const k of parts) visit(k, id === root ? [] : [...above, id]);
    if (!cards.length) inner.set(id, blocks.slice(at).map((b) => b.id));
  }
  visit(root, []);
  return { blocks, areas, inner };
}

// One line for every pair of articles, with all of its recorded links. Links
// inside a panel are always drawn. The others appear when the reader asks.
export function storyWires({ blocks }, graph) {
  const home = new Map(blocks.flatMap((b) => b.cards.map((id) => [id, b.id]))), pairs = new Map();
  graph.forEach(({ a, b, type }, i) => {
    if (a === b || !home.has(a) || !home.has(b)) return;
    const key = JSON.stringify([a, b]), wire = pairs.get(key) ?? { a, b, type: 'refs', raw: [] };
    pairs.set(key, wire);
    wire.raw.push(i);
    if (type === 'uses') wire.type = 'uses';
  });
  const inside = [], across = [], bridges = new Map();
  for (const wire of pairs.values()) {
    const from = home.get(wire.a), to = home.get(wire.b);
    if (from === to) { inside.push(wire); continue; }
    across.push(wire);
    const key = JSON.stringify([from, to].sort());
    bridges.set(key, (bridges.get(key) ?? 0) + wire.raw.length);
  }
  return { home, inside, across, bridges: [...bridges].map(([key, count]) => [...JSON.parse(key), count]) };
}

// What led straight to an article and what came straight out of it, here and in
// other topics. `more` holds the rest of its story inside the topic.
export function storyPath(id, { inside, across }) {
  const cards = new Set([id]), lines = new Set(), more = { cards: new Set(), lines: new Set() };
  for (const wire of [...inside, ...across]) if (wire.a === id || wire.b === id) { lines.add(wire); cards.add(wire.a).add(wire.b); }
  for (const [from, to] of [['a', 'b'], ['b', 'a']]) {
    const seen = new Set([id]);
    for (const at of seen) for (const wire of inside) if (wire[from] === at) {
      seen.add(wire[to]);
      if (!lines.has(wire)) more.lines.add(wire);
      if (!cards.has(wire[to])) more.cards.add(wire[to]);
    }
  }
  return { cards, lines, more };
}

// The nearest box in the direction of an arrow key.
export function storyStep(id, key, cells) {
  const from = cells.get(id), flat = key === 'ArrowLeft' || key === 'ArrowRight', sign = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
  const span = (c, along) => along === flat ? [c.x, c.x + c.width] : [c.y, c.y + c.height];
  const [near, far] = span(from, true), [low, high] = span(from, false);
  let best = null;
  for (const [other, c] of cells) {
    if (other === id) continue;
    const [start, end] = span(c, true), [left, right] = span(c, false), gap = sign > 0 ? start - far : near - end;
    if (gap < -1) continue;
    const aside = Math.max(0, left - high, low - right), cost = gap + aside * 3 + Math.abs(left + right - low - high) * .1;
    if (!best || cost < best.cost) best = { id: other, cost };
  }
  return best?.id;
}

// A line to another topic leaves a card on the side that faces the other end.
export function acrossCurve(a, b) {
  const mid = (c) => [c.x + c.width / 2, c.y + c.height / 2], [ax, ay] = mid(a), [bx, by] = mid(b);
  const flat = Math.abs(bx - ax) - a.width > Math.abs(by - ay) - a.height, way = Math.sign(flat ? bx - ax : by - ay) || 1;
  const [x, y] = flat ? [ax + way * a.width / 2, ay] : [ax, ay + way * a.height / 2];
  const [X, Y] = flat ? [bx - way * b.width / 2, by] : [bx, by - way * b.height / 2];
  const pull = way * Math.max(50, Math.abs(flat ? X - x : Y - y) * .4), [u, v] = flat ? [pull, 0] : [0, pull];
  return [[x, y], [x + u, y + v], [X - u, Y - v], [X, Y]];
}

// The strongest links between topics. More than twenty would hide the map.
export function mainBridges(bridges) {
  const counts = bridges.map((b) => b[2]).sort((a, b) => b - a);
  const least = counts.length > 20 ? counts[20] + 1 : 1;
  return bridges.filter((b) => b[2] >= Math.min(least, counts[0]));
}

// The connected parts of a topic on a grid of columns and rows.
function storyParts({ cards }, wires, place) {
  const near = new Map(cards.map((id) => [id, []]));
  for (const w of wires) { near.get(w.a).push(w); near.get(w.b).push(w); }
  const seen = new Set();
  return [...cards].sort((a, b) => place.get(a) - place.get(b)).flatMap((first) => {
    if (seen.has(first)) return [];
    const part = new Set([first]);
    for (const id of part) for (const w of near.get(id)) part.add(w.a).add(w.b);
    for (const id of part) seen.add(id);
    const own = [...new Set([...part].flatMap((id) => near.get(id)))];
    const { points, routes } = projectLayout({
      nodes: [...part].map((id, i) => ({ id, root: !i })), edges: own.map((w) => ({ from: w.a, to: w.b, type: w.type })),
    });
    const found = own.map((wire) => ({ wire, ...routes.get(JSON.stringify([wire.a, wire.b, wire.type])) }));
    const all = [...points.values()], xs = all.map((p) => p.x), ys = all.map((p) => p.y), lanes = found.flatMap(({ via = [] }) => via.map((v) => v[1]));
    // A line that runs around the cards needs room too.
    const left = Math.min(...xs), base = Math.min(...ys), top = Math.min(base, ...lanes.map((y) => y + .35)), low = Math.max(...ys, ...lanes.map((y) => y - .35));
    const shift = upHalf((base - top) / 1.22), at = (x, y) => [(x - left) / 1.12, (y - base) / 1.22 + shift];
    const lines = found.map(({ wire, via = [], undirected }) => ({ wire, undirected: !!undirected, via: via.map(([x, y]) => at(x, y)) }));
    // Put the cards on half rows, unless a line would then run through a card.
    const free = [...points].map(([id, p]) => [id, ...at(p.x, p.y)]), even = free.map(([id, x, y]) => [id, x, Math.round(y * 2) / 2]);
    const hits = (list) => lines.reduce((sum, { via }) => sum + via.slice(1).filter(([X, y], i) => Math.abs(via[i][1] - y) < .01 &&
      list.some(([, x, cy]) => x > Math.min(via[i][0], X) - .3 && x < Math.max(via[i][0], X) + .3 && Math.abs(y - cy) < .46)).length, 0);
    return [{ lines, cards: hits(even) > hits(free) ? free : even,
      w: Math.round((Math.max(...xs) - left) / 1.12) + 1, h: upHalf((low - base) / 1.22 + shift) + 1 }];
  });
}

// Put every part as high as possible, then as far left as possible.
function packParts(parts, columns) {
  const put = [];
  for (const part of parts) {
    let spot = null;
    for (const x of new Set([0, ...put.map((p) => p.x + p.w)])) {
      if (x + part.w > columns) continue;
      let y = 0, hit;
      while ((hit = put.find((p) => p.x < x + part.w && x < p.x + p.w && p.y < y + part.h && y < p.y + p.h))) y = hit.y + hit.h;
      if (!spot || y < spot.y || (y === spot.y && x < spot.x)) spot = { part, x, y, w: part.w, h: part.h };
    }
    put.push(spot);
  }
  return { put, columns: Math.max(...put.map((p) => p.x + p.w)), rows: Math.max(...put.map((p) => p.y + p.h)) };
}

// Every useful shape of every topic. The window only chooses among them.
export function storyShapes({ blocks, areas, inner }, wires, docs) {
  const place = new Map(docs.map(({ id }, i) => [id, i]));
  const own = new Map(blocks.map((b) => [b.id, []]));
  for (const wire of wires.inside) own.get(wires.home.get(wire.a)).push(wire);
  const packs = new Map(blocks.map((b) => {
    const parts = storyParts(b, own.get(b.id), place), forms = [];
    const narrow = Math.max(...parts.map((p) => p.w)), wide = parts.reduce((sum, p) => sum + p.w, 0);
    for (let n = narrow; n <= wide; n = Math.max(n + 1, Math.floor(n * 1.06))) {
      const form = packParts(parts, n);
      if (!forms.some((f) => f.columns <= form.columns && f.rows <= form.rows)) forms.push(form);
    }
    return [b.id, forms];
  }));
  return { areas, packs, inner };
}

// A row of panels for a set of topics. A wider row can be lower, so keep the
// width it needs for each height.
function shelf(forms, gap) {
  const steps = [];
  for (const h of [...new Set(forms.flat().map((f) => f.h))].sort((a, b) => a - b)) {
    const pick = forms.map((list) => list.reduce((best, f) => f.h <= h && (!best || f.w < best.w) ? f : best, null));
    if (pick.includes(null)) continue;
    const w = pick.reduce((sum, f) => sum + f.w, 0) + (pick.length - 1) * gap;
    if (!steps.length || w < steps.at(-1).w) steps.push({ w, h, pick });
  }
  return steps;
}
// Rows of an area at a given width, together as low as possible. A short list of
// topics can change places to fill the rows. A long one keeps its order.
function areaRows(area, packs, names, frame) {
  const forms = area.blocks.map(({ id }) => packs.get(id).map((form) => ({ id, form,
    w: Math.max(names(id) * frame.name + 2 * frame.pad, form.columns * COL - (COL - W) + 2 * frame.pad),
    h: frame.head + form.rows * ROW - (ROW - H) + frame.pad })));
  const n = forms.length, free = n <= 8, full = 2 ** n - 1, rows = [];
  if (free) for (let set = 1; set <= full; set++) rows.push([set, forms.filter((_, i) => set >> i & 1)]);
  else for (let from = 0; from < n; from++) for (let to = from + 1; to <= Math.min(n, from + 6); to++) rows.push([[from, to], forms.slice(from, to)]);
  const shelves = rows.map(([key, list]) => [key, shelf(list, frame.gap)]), first = new Map(area.blocks.map((b, i) => [b.id, i]));
  const narrow = Math.max(...forms.map((list) => Math.min(...list.map((f) => f.w))));
  const wide = forms.reduce((sum, list) => sum + Math.max(...list.map((f) => f.w)) + frame.gap, 0);
  const at = (width) => {
    const known = [{ h: -frame.gap, rows: [] }], fit = shelves.map(([key, steps]) => [key, steps.find((s) => s.w <= width)]).filter(([, row]) => row);
    const better = (row, rest, best) => rest && (!best || row.h + frame.gap + rest.h < best.h) ? { h: row.h + frame.gap + rest.h, rows: [...rest.rows, row] } : best;
    if (!free) for (let to = 1; to <= n; to++) for (const [[from, end], row] of fit) { if (end === to) known[to] = better(row, known[from], known[to]); }
    else {
      const by = new Map(fit);
      for (let set = 1; set <= full; set++) for (let part = set; part; part = (part - 1) & set)
        if (part & set & -set && by.has(part)) known[set] = better(by.get(part), known[set ^ part], known[set]);
    }
    const { h, rows } = known[free ? full : n], lead = (row) => Math.min(...row.pick.map((f) => first.get(f.id)));
    return { h, rows: [...rows].sort((a, b) => lead(a) - lead(b)) };
  };
  return { narrow, wide, at };
}

// Areas stand in one to three columns, and the columns end on one line.
function arrange({ areas, packs }, names, frame, { width, height }, cap) {
  const sets = areas.map((a) => areaRows(a, packs, names, frame));
  const headOf = (a) => a.path.length ? frame.areaHead : 0;
  const narrow = Math.max(...sets.map((s) => s.narrow)), wide = Math.max(narrow, ...sets.map((s) => s.wide));
  const widths = [];
  for (let w = narrow; w < wide; w *= 1.03) widths.push(w);
  widths.push(wide);
  const rows = sets.map((s) => widths.map((w) => s.at(w))), tall = rows.map((list, i) => list.map(({ h }) => h + headOf(areas[i])));
  let best = null;
  function consider(groups) {
    const high = groups.map((group) => widths.map((_, i) => group.reduce((sum, a) => sum + tall[a][i], (group.length - 1) * frame.areaGap)));
    for (const h of new Set(high.flat())) {
      const pick = high.map((column) => column.findIndex((v) => v <= h));
      if (pick.includes(-1)) continue;
      const w = pick.reduce((sum, i) => sum + widths[i], (pick.length - 1) * frame.areaGap);
      const zoom = Math.min(cap, width / w, height / h);
      if (!best || zoom > best.zoom * 1.0001 || (zoom > best.zoom * .9999 && w * h < best.w * best.h)) best = { zoom, w, h, groups, pick };
    }
  }
  const all = areas.map((_, i) => i);
  consider([all]);
  // Any split into two columns keeps the order inside each of them.
  if (all.length <= 9) for (let set = 1; set < 2 ** (all.length - 1); set++) consider([all.filter((i) => !(set >> (i - 1) & 1) || !i), all.filter((i) => i && set >> (i - 1) & 1)]);
  for (let i = 1; i < areas.length; i++) {
    if (all.length > 9) consider([all.slice(0, i), all.slice(i)]);
    for (let j = i + 1; j < areas.length; j++) consider([all.slice(0, i), all.slice(i, j), all.slice(j)]);
  }
  return { ...best, widths, rows, headOf };
}

// Place every document of the map. `names` tells the width of a panel name at
// size 1, together with its mark. `cap` is the largest useful scale.
export function storyMap(shapes, names, window, cap = .8) {
  let k = 1, plan, frame;
  // The frame around the cards depends on the scale and changes it a little.
  for (let n = 0; n < 4; n++) {
    frame = storyFrame(k);
    plan = arrange(shapes, names, frame, window, cap);
    const next = Math.min(1.5, Math.max(.14, 13.4 / plan.zoom / 134));
    if (Math.abs(next / k - 1) < .03) break;
    k = next;
  }
  const { areas, inner } = shapes, cells = new Map(), lines = [], panels = [], titles = [];
  let left = 0;
  plan.groups.forEach((group, c) => {
    const width = plan.widths[plan.pick[c]], sets = group.map((a) => plan.rows[a][plan.pick[c]]);
    const used = sets.reduce((sum, s, i) => sum + s.h + plan.headOf(areas[group[i]]), (sets.length - 1) * frame.areaGap);
    const spare = (plan.h - used) / sets.reduce((sum, s) => sum + s.rows.length, 0);
    let y = 0;
    sets.forEach(({ rows }, i) => {
      const area = areas[group[i]], top = y;
      y += plan.headOf(area);
      for (const { h, pick, w } of rows) {
        let x = left;
        const wider = (width - w) / pick.length;
        for (const { id, form, w: own } of pick) {
          const box = { x, y, width: own + wider, height: h + spare };
          panels.push({ id, area: area.id, ...box });
          cells.set(id, box);
          for (const { part, x: px, y: py } of form.put) {
            const at = (cx, cy) => [x + frame.pad + (px + cx) * COL, y + frame.head + (py + cy) * ROW];
            for (const [card, cx, cy] of part.cards) { const [X, Y] = at(cx, cy); cells.set(card, { x: X, y: Y, width: W, height: H, card: true }); }
            for (const line of part.lines) lines.push({ ...line, via: line.via.map(([vx, vy]) => { const [X, Y] = at(vx, vy); return [X + W / 2, Y + H / 2]; }) });
          }
          x += own + wider + frame.gap;
        }
        y += h + spare + frame.gap;
      }
      y -= frame.gap;
      const box = { x: left, y: top, width, height: y - top };
      if (area.path.length) titles.push({ id: area.id, path: area.path, ...box });
      if (!cells.has(area.id)) cells.set(area.id, box);
      y += frame.areaGap;
    });
    left += width + frame.areaGap;
  });
  // The first page and an area of smaller areas cover everything below them.
  for (const [id, list] of inner) if (!cells.has(id)) {
    const boxes = list.map((k) => cells.get(k)), x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
    cells.set(id, { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y });
  }
  return { cells, lines, panels, titles, frame, width: plan.w, height: plan.h };
}
