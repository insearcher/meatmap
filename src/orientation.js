// Rank the graph once in its canonical left-to-right coordinates. Transpose
// card centers and route points together, scaling by the card aspect ratio.
// The forward clearance at every port is then at least the original clearance
// in card lengths, even for an authored bend just outside a card.
export function screenAxes(vertical, width, height, dx, dy) {
  const across = (dy * width) / height;
  const down = Math.max(height + 40, (dx * height) / width);
  const point = vertical
    ? (x, y) => [y * across, x * down]
    : (x, y) => [x * dx, y * dy];
  // The flat reader's existing camera takes bounds in horizontal grid units.
  const bounds = vertical
    ? ([l, t, r, b]) => [t * across / dx, l * down / dy, b * across / dx, r * down / dy]
    : (box) => box;
  return { vertical, point, bounds };
}

export function topicCurve(x, y, X, Y, via, vertical) {
  let path = 'M ' + x + ' ' + y;
  for (const [nx, ny] of [...via, [X, Y]]) {
    const u = vertical ? 0 : (nx - x) * 0.47;
    const v = vertical ? (ny - y) * 0.47 : 0;
    path += ' C ' + (x + u) + ' ' + (y + v) + ' ' + (nx - u) + ' ' + (ny - v) + ' ' + nx + ' ' + ny;
    x = nx;
    y = ny;
  }
  return path;
}
