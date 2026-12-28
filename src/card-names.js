// How large a card name is on the map of branches. A box is in map units, and
// a size on the screen is that size times the scale.

// From afar, in pixels on the screen. Names of articles share the size at which
// most of them fit. A longer name shrinks to stay whole, and it is cut only when
// it would get smaller than `least`.
const usual = 9.5, even = 8.4, least = 6.3, leastHead = 9;
const line = 1.12; // the line height of an article name from afar

// A line can also break after a hyphen.
const wordsOf = (text) => text.replace(/(\S-)(?=\S)/g, '$1 ').split(/\s+/);
// The largest size at which the wrapped words stay inside the box.
export function fitText(text, width, height, largest, measure) {
  const words = wordsOf(text).map(measure), space = measure(' ');
  let low = 1, high = largest;
  for (let n = 0; n < 12; n++) {
    const size = (low + high) / 2;
    let lines = 1, at = 0;
    for (const word of words) {
      if (at && (at + space + word) * size > width) { lines++; at = 0; }
      at += (at ? space : 0) + word;
    }
    if (Math.max(...words) * size <= width && lines * size * 1.18 <= height) low = size;
    else high = size;
  }
  return low;
}
// The size that fits seven names of ten.
const common = (sizes) => [...sizes].sort((a, b) => a - b)[Math.floor(sizes.length * .3)] ?? 0;

// Cards of the contents in one row share a size. `row` holds the name and the
// box of each card.
export function headNames(row, measure) {
  const fits = row.map(({ name, width, height }) => fitText(name, width, height, 400, measure)), most = common(fits);
  return row.map(({ name, width }, i) => {
    const word = width / Math.max(...wordsOf(name).map(measure));
    return (scale) => Math.min(word, most, Math.max(34, 15 / scale), Math.max(fits[i], leastHead / scale));
  });
}
// The style sheet combines the shared size, the fit of each article and the
// least size, so a card is not drawn again when the scale changes.
export function articleNames(fits, height) {
  const most = common(fits);
  return (scale) => ({
    size: Math.min(Math.max(usual / scale, 26), Math.max(most, even / scale)),
    least: least / scale,
    lines: Math.max(1, Math.floor(height * scale / least / line)),
  });
}
