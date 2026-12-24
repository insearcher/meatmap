// Reserve room for the words in each column. A column of single marks should
// not push the others off a phone screen, while a column of sentences still
// gets enough width to read. Wider tables scroll sideways.
const widest = 134;

// Cells hold Markdown source. Links and emphasis take no room on screen.
const shown = (text) => text.replace(/\]\([^)]*\)/g, ']').replace(/[[\]*`~]/g, '').trim();

export function tableWidth(header, rows) {
  if (header.length <= 3) return 0;
  const width = header.reduce((sum, cell, j) => {
    const length = Math.max(...[cell, ...rows.map((row) => row[j])].map((c) => shown(c?.text ?? '').length));
    return sum + Math.min(widest, 16 + 8 * length);
  }, 0);
  return Math.min(990, width);
}
