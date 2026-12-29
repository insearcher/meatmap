// A base as a star. The project stands in the middle, its parts leave in every
// direction, and a story grows outwards, so a later step is farther away.

export const starSize = { dot: 34, step: 118 };

// Who stands on whom. `rays` picks what the directions mean: the topics of the
// contents, the states or the kinds. `groupOf` names the ray of an article.
export function starTree(tree, docs, groupOf) {
  const { root, parents, heads } = tree, nodes = new Map([[root, { id: root, type: 'root', doc: root }]]);
  const place = docs.map(({ id }) => id);
  if (!groupOf) {
    const inner = new Set([...heads].map((id) => parents.get(id)).filter((id) => id && id !== root));
    const add = (id) => {
      if (nodes.has(id)) return;
      const parent = parents.get(id);
      add(parent);
      nodes.set(id, { id, parent, doc: id, type: !heads.has(id) ? 'dot' : inner.has(id) ? 'area' : 'topic' });
    };
    place.forEach(add);
    return nodes;
  }
  const topicOf = (id) => { while (!heads.has(id)) id = parents.get(id); return id; };
  for (const id of place) {
    const group = id !== root && groupOf(id);
    if (!group) continue;
    const ray = 'ray ' + group, topic = topicOf(id), stand = ray + ' ' + topic;
    if (!nodes.has(ray)) nodes.set(ray, { id: ray, parent: root, type: 'area', group });
    if (!nodes.has(stand)) nodes.set(stand, { id: stand, parent: ray, type: 'topic', doc: topic });
    if (heads.has(id)) continue;
    // The closest earlier step of the same ray, or else the topic itself.
    let before = parents.get(id);
    while (!heads.has(before) && groupOf(before) !== group) before = parents.get(before);
    nodes.set(id, { id, parent: heads.has(before) ? stand : before, doc: id, type: 'dot' });
  }
  return nodes;
}

// Let the branches push each other apart until every name and every article has
// room. The start is a plain fan, so branches keep their order and the same
// base always gives the same star. `sizeOf` tells the size of a name on the
// screen, and `zoom` the scale at which the whole star is seen. `apart` keeps
// branches away from each other, `pull` holds the star together, and `limb` and
// `air` are the length of a line to a name and the gap around it on the screen.
function layOut(nodes, sizeOf, window, { from: start = 0, cut = 400, pull = .02, wind = .9, push = .35, big = 10, share: power = 1, tie = 1.4, apart = 3, limb = 40, air = 8, stretch = .6, slackness = 1.3 } = {}) {
  const list = [...nodes.values()], index = new Map(list.map((n, i) => [n.id, i])), n = list.length;
  const kids = list.map(() => []), up = list.map((a) => index.get(a.parent) ?? -1);
  up.forEach((p, i) => { if (p >= 0) kids[p].push(i); });
  const mass = new Float64Array(n).fill(1), level = new Uint16Array(n);
  const seen = [];
  (function walk(i, l) { level[i] = l; seen.push(i); for (const k of kids[i]) { walk(k, l + 1); mass[i] += mass[k]; } })(0, 0);
  // The part of the project and the topic that an article belongs to.
  const part1 = new Int32Array(n).fill(-1), part2 = new Int32Array(n).fill(-1);
  for (const i of seen) if (i) {
    const p = up[i];
    part1[i] = p ? part1[p] : i;
    part2[i] = list[i].type === 'dot' ? (list[p].type === 'dot' ? part2[p] : p) : i;
  }
  const { step } = starSize, x = new Float64Array(n), y = new Float64Array(n), vx = new Float64Array(n), vy = new Float64Array(n);
  const wide = window.width / window.height, sx = Math.sqrt(wide), sy = 1 / sx;
  let tilt = 1;
  // The fan: a branch gets a sector by its size.
  (function fan(i, from, to) {
    const share = (k) => mass[k] ** power, all = kids[i].reduce((s, k) => s + share(k), 0);
    let at = from;
    for (const k of kids[i]) {
      const end = at + (to - from) * share(k) / all, turn = (at + end) / 2, r = level[k] * step * 2.4;
      x[k] = Math.cos(turn) * r * sx; y[k] = Math.sin(turn) * r * sy;
      fan(k, at, end);
      at = end;
    }
  })(0, start - Math.PI / 2, start + Math.PI * 1.5);

  const boxes = list.map(sizeOf), w = new Float64Array(n), h = new Float64Array(n);
  let zoom = Math.min(.9, Math.sqrt(window.width * window.height * .3 / (n * step * step)));
  const measure = () => list.forEach((_, i) => {
    w[i] = boxes[i] ? (boxes[i].width + air) / zoom + 26 : step * .86;
    h[i] = boxes[i] ? (boxes[i].height + air) / zoom + 26 : step * .86;
  });
  const bounds = () => {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (let i = 0; i < n; i++) { l = Math.min(l, x[i] - w[i] / 2); r = Math.max(r, x[i] + w[i] / 2); t = Math.min(t, y[i] - h[i] / 2); b = Math.max(b, y[i] + h[i] / 2); }
    return { l, t, width: r - l, height: b - t };
  };
  const heads = [], dots = [], far = cut * Math.sqrt(apart);
  boxes.forEach((b, i) => (b ? heads : dots).push(i));
  const row = list.map((_, i) => i), edges = new Float64Array(n), slack = step;
  const part = () => {
    let hits = 0;
    // From left to right, so each card meets only the ones beside it.
    for (let i = 0; i < n; i++) edges[i] = x[i] - w[i] / 2;
    row.sort((a, b) => edges[a] - edges[b]);
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      const i = row[p], j = row[q];
      if (edges[j] > edges[i] + w[i] + slack) break;
      const dx = x[j] - x[i], dy = y[j] - y[i], ox = (w[i] + w[j]) / 2 - Math.abs(dx), oy = (h[i] + h[j]) / 2 - Math.abs(dy);
      if (ox <= 1 || oy <= 1) continue;
      hits++;
      const li = i ? mass[j] / (mass[i] + mass[j]) : 0, lj = i ? 1 - li : 1;
      if (ox * sy < oy * sx) { const s = dx < 0 ? -ox : ox; x[i] -= s * li * .5; x[j] += s * lj * .5; }
      else { const s = dy < 0 ? -oy : oy; y[i] -= s * li * .5; y[j] += s * lj * .5; }
    }
    return hits;
  };
  // How long the line from a card to what it grew from has to be.
  const reachOf = (i, ux) => {
    const p = up[i];
    return boxes[i] || boxes[p] ? (w[i] + w[p]) / 2 * ux + (h[i] + h[p]) / 2 * (1 - ux) + step * .15 + (boxes[i] ? limb / zoom : 0) : step;
  };
  // A heavy branch drifts away on one long line. Bring it back as a whole.
  const gather = () => {
    for (const i of seen) if (i) {
      const p = up[i], dx = x[i] - x[p], dy = y[i] - y[p], d = Math.hypot(dx, dy) || 1, extra = d - reachOf(i, Math.abs(dx) / d) * slackness;
      if (extra <= 0) continue;
      (function shift(k) { x[k] -= dx / d * extra; y[k] -= dy / d * extra; kids[k].forEach(shift); })(i);
    }
  };
  function settle(ticks, heat) {
    for (let t = 0; t < ticks; t++) {
      const a = heat * (1 - t / ticks);
      const repel = (i, j, near) => {
        const dx = x[j] - x[i], dy = y[j] - y[i], d = Math.max(900, dx * dx + dy * dy);
        if (d > near * apart) return;
        // Branches keep more distance from each other than cards of one branch.
        const alien = part1[i] !== part1[j] ? apart : part2[i] !== part2[j] ? 1 + (apart - 1) * .5 : 1;
        if (d > near * alien) return;
        const f = a * step * step * push * alien / d, fi = boxes[j] ? f * big : f, fj = boxes[i] ? f * big : f;
        vx[i] -= dx * fi; vy[i] -= dy * fi; vx[j] += dx * fj; vy[j] += dy * fj;
      };
      for (const i of heads) for (let j = 0; j < n; j++) if (!boxes[j] || j > i) repel(i, j, cut * cut * 4);
      dots.sort((a, b) => x[a] - x[b]);
      for (let p = 0; p < dots.length; p++) for (let q = p + 1; q < dots.length && x[dots[q]] - x[dots[p]] <= far; q++) repel(dots[p], dots[q], cut * cut);
      for (let i = 1; i < n; i++) {
        const p = up[i], dx = x[i] - x[p], dy = y[i] - y[p], d = Math.hypot(dx, dy) || 1;
        // A name needs a longer line than an article does.
        const reach = reachOf(i, Math.abs(dx) / d);
        const f = (d - reach) / d * a * tie, back = kids[i].length + 1, fore = kids[p].length + 1, s = fore / (back + fore);
        vx[i] -= dx * f * s; vy[i] -= dy * f * s;
        if (p) { vx[p] += dx * f * (1 - s); vy[p] += dy * f * (1 - s); }
      }
      for (let i = 1; i < n; i++) {
        // An article keeps to the outer side of what it grew from.
        const away = Math.hypot(x[i] * sy, y[i] * sx) || 1, out = boxes[i] ? 0 : a * step * wind;
        vx[i] += x[i] * sy / away * out - x[i] * a * pull * sy * sy * tilt; vy[i] += y[i] * sx / away * out - y[i] * a * pull * sx * sx / tilt;
        x[i] += vx[i] *= .6; y[i] += vy[i] *= .6;
      }
      part();
    }
  }
  measure();
  // A very large base gets fewer rounds, so the map still opens in about a second.
  const pace = Math.min(1, 500 / n);
  for (const [ticks, heat] of [[150, 1], [70, .5], [50, .35], [40, .25]]) {
    settle(Math.ceil(ticks * pace), heat);
    let box = bounds();
    // Stretch the star towards the shape of the window before the next round.
    const k = Math.min(1.8, Math.max(.55, box.width / box.height / wide)) ** (.5 * stretch);
    for (let i = 0; i < n; i++) { x[i] /= k; y[i] *= k; }
    tilt *= k;
    box = bounds();
    zoom = Math.min(.9, window.width / box.width, window.height / box.height);
    measure();
  }
  for (let round = 0; round < 6; round++) {
    if (round < 3) gather();
    for (let t = 0; t < 90; t++) if (!part()) break;
    const box = bounds();
    zoom = Math.min(.9, window.width / box.width, window.height / box.height);
    measure();
  }
  const box = bounds(), cells = new Map();
  list.forEach((node, i) => cells.set(node.id, { x: x[i] - box.l, y: y[i] - box.t, w: w[i], h: h[i] }));
  return { cells, width: box.width, height: box.height, zoom: Math.min(.9, window.width / box.width, window.height / box.height) };
}

// A small star is quick to draw, so try a few turns of the fan and keep the one
// with the fewest lines that cross or run behind a name of another branch.
export function starMap(nodes, sizeOf, window, options) {
  const turns = nodes.size > 200 ? 1 : 6;
  let best, least = Infinity;
  for (let i = 0; i < turns && least; i++) {
    const map = layOut(nodes, sizeOf, window, { from: i * Math.PI * 2 / turns, ...options }), count = tangles(nodes, map.cells);
    if (count < least) { best = map; least = count; }
  }
  return best;
}
export function tangles(nodes, cells) {
  const heads = [...nodes.values()].filter((n) => n.type !== 'dot'), lines = [...nodes.values()].filter((n) => n.parent).map((n) => {
    const p = nodes.get(n.parent), a = cells.get(p.id), b = cells.get(n.id), m = starBend(p.parent && cells.get(p.parent), a, b);
    return { n, p, a, b, points: Array.from({ length: 13 }, (_, i) => { const t = i / 12, u = 1 - t; return { x: u * u * a.x + 2 * u * t * m.x + t * t * b.x, y: u * u * a.y + 2 * u * t * m.y + t * t * b.y }; }) };
  });
  const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  let count = 0;
  lines.forEach(({ n, p, a, b, points }, i) => {
    for (const { id } of heads) {
      const c = cells.get(id);
      if (id !== n.id && id !== p.id && points.some((q) => Math.abs(q.x - c.x) < c.w / 2 && Math.abs(q.y - c.y) < c.h / 2)) count += 2;
    }
    for (const o of lines.slice(i + 1)) if (o.p !== p && o.p !== n && o.n !== p && side(a, b, o.a) * side(a, b, o.b) < 0 && side(o.a, o.b, a) * side(o.a, o.b, b) < 0) count++;
  });
  return count;
}

// A line keeps the direction it came with, so a story bends instead of breaking.
export function starLine(before, a, b) {
  const m = starBend(before, a, b);
  return `M ${a.x} ${a.y} Q ${m.x} ${m.y} ${b.x} ${b.y}`;
}
function starBend(before, a, b) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  let dx = b.x - a.x, dy = b.y - a.y;
  if (before) {
    const back = Math.hypot(a.x - before.x, a.y - before.y) || 1;
    dx = dx / len + (a.x - before.x) / back * .8; dy = dy / len + (a.y - before.y) / back * .8;
  }
  const d = Math.hypot(dx, dy) || 1, r = len * .38;
  return { x: a.x + dx / d * r, y: a.y + dy / d * r };
}

// Names appear as soon as there is room for them, the important ones first.
// Everything is measured on the screen at one scale.
// `half` is the half of the window while all of the star is in sight. Names that
// are already `shown` keep their place while it is free, so zooming stays calm.
// `must` is the opened article. Its name comes first and always finds a place.
export function starNames(cells, order, sizeOf, solid, zoom, half = Infinity, shown = new Map(), must) {
  const taken = new Map(), size = 90, out = new Map(), middle = Math.max(...[...cells.values()].map((c) => c.x + c.w / 2)) / 2 * zoom;
  const spots = (b) => { const list = []; for (let i = Math.floor(b.l / size); i <= b.r / size; i++) for (let j = Math.floor(b.t / size); j <= b.b / size; j++) list.push(i + ' ' + j); return list; };
  const put = (b) => spots(b).forEach((k) => taken.has(k) ? taken.get(k).push(b) : taken.set(k, [b]));
  const free = (b) => spots(b).every((k) => (taken.get(k) ?? []).every((o) => b.r <= o.l || b.l >= o.r || b.b <= o.t || b.t >= o.b));
  for (const b of solid) put(b);
  const r = Math.max(starSize.dot * zoom, 13) / 2 + 3;
  const rank = (id) => id === must ? 0 : shown.has(id) ? 1 : 2;
  for (const id of [...order].sort((a, b) => rank(a) - rank(b))) {
    const c = cells.get(id), x = c.x * zoom, y = c.y * zoom, s = sizeOf(id), mid = y - s.height / 2;
    const sides = [['down', x - s.width / 2, y + r], ['right', x + r + 1, mid], ['left', x - r - 1 - s.width, mid], ['up', x - s.width / 2, y - r - s.height]];
    if (shown.has(id)) sides.sort((a, b) => (b[0] === shown.get(id)) - (a[0] === shown.get(id)));
    const boxes = sides.map(([side, l, t]) => ({ side, l, t, r: l + s.width, b: t + s.height })).filter((b) => b.l >= middle - half && b.r <= middle + half);
    const box = boxes.find(free) ?? (id === must ? boxes[0] : null);
    if (box) { put(box); out.set(id, box.side); }
  }
  return out;
}
