import { fitLevel } from './map-outline.js';

// The preview covers part of the graph. Mirror the peek height limit in
// reading.css while the sheet animates, so the camera only needs to move once.
function readingBox(area, phone, sheet, viewportHeight) {
  if (!phone || sheet === 'closed') return area;
  const overlay = Math.min(
    Math.max(114, viewportHeight - 486),
    viewportHeight * .55,
    Math.max(210, Math.min(330, viewportHeight * .38)),
  );
  return { ...area, height: Math.max(1, area.height - overlay) };
}

// Center whole rows of a long stack in the gaps between cards. Keep the
// underlying coordinates intact so a pan or Full map reveals the other rows.
function stackFit(parent, rows, target, box, margin, phone) {
  const stride = rows[1].position.y - rows[0].position.y;
  if (stride <= 0 || rows.some((row, i) =>
    Math.abs(row.position.y - rows[0].position.y - i * stride) > 1)) return null;
  const width = rows[0].position.x + rows[0].width - parent.position.x;
  const limit = Math.min(phone ? .53 : .72, (box.width - 2 * margin) / width);
  if (limit <= 0) return null;
  const count = Math.max(2, Math.min(rows.length, Math.ceil(box.height / (stride * limit))));
  const base = rows.reduce((best, row, i) =>
    Math.abs(row.position.y - parent.position.y) < Math.abs(rows[best].position.y - parent.position.y)
      ? i : best, 0);
  const middle = Math.floor((target + base + 1 - count) / 2);
  const start = Math.max(0, Math.min(rows.length - count, target, Math.max(target - count + 1, middle)));
  const first = rows[start];
  const zoom = Math.min(limit, box.height / (stride * count));
  return {
    zoom,
    x: (box.width - (parent.position.x + first.position.x + first.width) * zoom) / 2,
    y: -(first.position.y - (stride - first.height) / 2) * zoom,
  };
}

// Read the selected column in context. A request to see the full graph
// always wins, even if it puts the reader below the compact-card threshold.
export function readingFit(nodes, selected, area, phone, vertical, sheet, full, viewportHeight = globalThis.innerHeight ?? area.height) {
  const picked = nodes.find(n => n.id === selected);
  if (!picked || area.width <= 0 || area.height < 50) return null;
  const box = readingBox(area, phone, sheet, viewportHeight);
  const margin = phone ? 14 : box.width < 600 ? 16 : 32;
  const column = n => Math.round(n.position[vertical ? 'y' : 'x']);
  const fit = cards => fitLevel(cards.map(n => ({
    x: n.position.x + n.width / 2, y: n.position.y + n.height / 2, w: n.width, h: n.height,
  })), box, 1, margin);
  if (full) return fit(nodes);
  const cols = [...new Set(nodes.map(column))].sort((a, b) => a - b);
  const mid = cols.indexOf(column(picked));
  if (cols.length === 2 && nodes.length > 6 && nodes.filter(n => column(n) === cols[0]).length === 1) {
    const parent = nodes.find(n => column(n) === cols[0]);
    const across = vertical ? 'x' : 'y';
    const rows = nodes.filter(n => column(n) === cols[1]).sort((a, b) => a.position[across] - b.position[across]);
    const target = picked === parent ? Math.floor(rows.length / 2) : rows.indexOf(picked);
    if (!vertical && sheet === 'closed' && picked !== parent) {
      // The standalone canvas reserves 42 px for the floating controls.
      const camera = stackFit(parent, rows, target, { ...box, height: box.height + 42 }, margin, phone);
      if (camera) return camera;
    }
    if (picked !== parent) {
      const start = Math.max(0, Math.min(rows.length - 3, target - 1));
      return fit(rows.slice(start, start + 3));
    }
  }
  const extent = vertical ? box.height : box.width;
  const wanted = extent >= (vertical ? 540 : 790) ? 3 : 2;
  for (let count = Math.min(cols.length, wanted); count > 0; --count) {
    const start = Math.max(0, Math.min(cols.length - count, mid - Math.floor(count / 2)));
    const offered = nodes.filter(n => column(n) >= cols[start] && column(n) <= cols[start + count - 1]);
    const camera = fit(offered);
    if (camera && camera.zoom >= (phone ? .387 : .49)) return camera;
  }
  return fit([picked]);
}
