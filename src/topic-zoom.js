// Use different scales on the way in and out so a small reversal of a
// pinch cannot immediately undo a change in the graph.
const reveal = 0.86;
const fold = 0.6;

export function zoomDirection(from, to) {
  if (to > from && to >= reveal) return 1;
  if (to < from && to <= fold) return -1;
  return 0;
}

export function zoomPoint(event, bounds) {
  const touches = event.touches;
  if (touches && touches.length !== 2) return null;
  const a = touches ? touches[0] : event;
  const b = touches ? touches[1] : event;
  return {
    x: (a.clientX + b.clientX) / 2 - bounds.left,
    y: (a.clientY + b.clientY) / 2 - bounds.top,
  };
}

// A synthesis keeps its ID when it turns into a regular card. Comparing
// visible IDs alone would miss the cover on both sides of that transition.
export function changedTopics(before, after) {
  const changed = new Set();
  for (const [folded, open] of [
    [before, after],
    [after, before],
  ]) {
    for (const [id, members] of folded.groups) {
      if (open.groups.has(id) || !members.some((key) => open.ids.has(key))) continue;
      changed.add(id);
      for (const member of members) changed.add(member);
    }
  }
  return changed;
}

// Keep only the visible faces for the brief exit. They have no handles,
// links or input targets and never enter the next graph's layout.
export function leavingCards(nodes, changed, { x, y, zoom }, size) {
  const faces = [];
  for (const n of nodes) {
    if (!changed.has(n.id)) continue;
    const left = n.position.x * zoom + x;
    const top = n.position.y * zoom + y;
    if (
      left + n.width * zoom <= 0 ||
      top + n.height * zoom <= 0 ||
      left >= size.width ||
      top >= size.height
    ) continue;
    faces.push({ id: n.id, data: n.data, left, top, zoom });
  }
  return faces;
}

// Pointer gestures target exactly the card under the fingers or cursor.
// The +/- buttons have no pointer on the map, so use the nearest visible card.
export function zoomHit(nodes, viewport, size, point, selected) {
  const { x, y, zoom } = viewport;
  const focus = point ?? { x: size.width / 2, y: size.height / 2 };
  let best;
  let distance = Infinity;
  for (const n of nodes) {
    const left = n.position.x * zoom + x;
    const top = n.position.y * zoom + y;
    const w = n.width * zoom;
    const h = n.height * zoom;
    if (left + w < 0 || top + h < 0 || left > size.width || top > size.height) continue;
    const dx = focus.x - (left + w / 2);
    const dy = focus.y - (top + h / 2);
    const inside = Math.abs(dx) <= w / 2 && Math.abs(dy) <= h / 2;
    if (inside) return { id: n.id, ...focus, dx: dx / zoom, dy: dy / zoom };
    const d = Math.round(Math.hypot(dx, dy));
    if (!point && (d < distance || (n.id === selected && d === distance))) {
      distance = d;
      best = { id: n.id, x: left + w / 2, y: top + h / 2, dx: 0, dy: 0 };
    }
  }
  return best;
}

// Reuse the same point on the replacement card, scaling its screen position
// if the host also resized the canvas when opening a file.
export function anchoredViewport(node, hit, scale, size, before = size) {
  const zoom = Math.min(scale, size.width / node.width, size.height / node.height);
  const axis = (start, width, extent, point, offset) => {
    const margin = Math.min(extent / 2, (width * zoom) / 2 + 8);
    const center = Math.max(margin, Math.min(extent - margin, point - offset * zoom));
    return center - (start + width / 2) * zoom;
  };
  return {
    x: axis(node.position.x, node.width, size.width, hit.x * size.width / before.width, hit.dx),
    y: axis(node.position.y, node.height, size.height, hit.y * size.height / before.height, hit.dy),
    zoom,
  };
}

// Give the current topic and its nearest rank room in the available canvas.
// Read actual positions, including any extra space reserved for routed links.
export function projectViewport(nodes, selected, size, fit, vertical = false, top = 0) {
  if (fit.zoom >= 0.68 || !nodes.length) return fit;
  const focus = nodes.find(n => n.id === selected) || nodes[0];
  const key = vertical ? 'y' : 'x';
  const span = vertical ? 'height' : 'width';
  const gaps = nodes.map(n => Math.abs(n.position[key] - focus.position[key])).filter(gap => gap > 0);
  const pair = (size[span] - 24) / (focus[span] + Math.min(...gaps));
  // A narrow panel still shows the first card beside its column of topics.
  const least = vertical ? 0.61 : 0.44;
  const zoom = Math.min(pair >= least ? pair : 0.84, 0.84,
    (size.width - 16) / focus.width, (size.height - 16) / focus.height);
  if (zoom <= fit.zoom) return fit;
  const axis = (key, span, extent) => {
    const center = extent / 2 - (focus.position[key] + span / 2) * zoom;
    const positions = nodes.map(n => n.position[key]);
    const far = extent - 12 - (Math.max(...positions) + span) * zoom;
    const near = 12 - Math.min(...positions) * zoom;
    return far > near ? (near + far) / 2 : Math.max(far, Math.min(near, center));
  };
  return { x: axis('x', focus.width, size.width), y: top + axis('y', focus.height, size.height), zoom };
}

// A narrow panel can open on a card whose topics lie several columns away.
// Move it to where the most topics fit at the same scale, nearest the start.
// A topic marked true in the map has open work and counts twice.
export function topicsViewport(nodes, topics, size, camera, top = 0) {
  const { zoom } = camera, edge = 12 / zoom;
  const width = size.width / zoom, height = size.height / zoom;
  const cards = nodes.filter(n => topics.has(n.id));
  const within = (left, up) => cards.filter(({ position: { x, y }, width: w, height: h }) =>
    x >= left && y >= up && x + w <= left + width && y + h <= up + height);
  const shown = within(-camera.x / zoom, (top - camera.y) / zoom).length;
  if (shown >= Math.min(3, cards.length)) return camera;
  const starts = key => [...new Set(cards.map(n => n.position[key] - edge))].sort((a, b) => a - b);
  const score = found => found.reduce((sum, n) => sum + (topics.get(n.id) ? 2 : 1), 0);
  let best = [];
  for (const left of starts('x')) for (const up of starts('y')) {
    const found = within(left, up);
    if (score(found) > score(best)) best = found;
  }
  if (!best.length) return camera;
  const axis = (key, span, extent) => {
    const from = Math.min(...best.map(n => n.position[key]));
    const to = Math.max(...best.map(n => n.position[key] + n[span]));
    return extent / 2 - (from + to) / 2 * zoom;
  };
  return { x: axis('x', 'width', size.width), y: top + axis('y', 'height', size.height), zoom };
}
