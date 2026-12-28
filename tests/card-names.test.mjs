import test from 'node:test';
import assert from 'node:assert/strict';
import { articleNames, fitText, headNames } from '../src/card-names.js';

// Every letter is 0.6 of the size wide.
const measure = (word) => word.length * .6;
function lines(name, width, size) {
  let count = 1, at = 0;
  for (const word of name.split(' ')) {
    const w = measure(word) * size, space = at ? measure(' ') * size : 0;
    if (at && at + space + w > width) { count++; at = w; } else at += space + w;
  }
  return count;
}
const box = { width: 262, height: 104 };
const short = ['Ferry timetable', 'Night crossing', 'Ticket prices', 'Winter storage', 'Deck repairs', 'Crew rota', 'Harbour fees'];
const long = 'Checking the spare engine for winter';
// The size the style sheet gives a name.
const shown = (at, fit) => Math.min(at.size, 42, Math.max(fit, at.least));

test('a long article name stays whole from afar', () => {
  const all = [...short, long], fits = all.map((name) => fitText(name, box.width, box.height, 42, measure));
  const names = articleNames(fits, box.height);
  for (const scale of [.24, .3, .41]) {
    const at = names(scale);
    all.forEach((name, i) => {
      const size = shown(at, fits[i]), count = lines(name, box.width, size);
      assert.ok(count <= at.lines, `${name} takes ${count} of ${at.lines} lines at ${scale}`);
      assert.ok(count * size * 1.12 <= box.height, `${name} is taller than its card at ${scale}`);
    });
  }
});

test('short article names share a size, and one long name does not shrink them', () => {
  const fits = [...short, long].map((name) => fitText(name, box.width, box.height, 42, measure));
  const at = articleNames(fits, box.height)(.3), sizes = fits.map((fit) => shown(at, fit));
  assert.equal(new Set(sizes.slice(0, short.length)).size, 1);
  assert.ok(sizes.at(-1) < sizes[0]);
  assert.ok(sizes[0] * .3 >= 8);
});

test('an article name never gets too small to read', () => {
  const name = Array(12).fill('maintenance').join(' '), fit = fitText(name, box.width, box.height, 42, measure);
  for (const scale of [.21, .3, .41]) assert.ok(shown(articleNames([fit], box.height)(scale), fit) * scale >= 6.29);
});

test('a long name in a row of the contents gets smaller and stays whole', () => {
  const card = { width: 248, height: 162 };
  const row = [...short, 'Agreements between neighbouring harbour authorities'].map((name) => ({ name, ...card }));
  const sizes = headNames(row, measure).map((size) => size(.35));
  assert.ok(sizes.at(-1) < sizes[0]);
  row.forEach(({ name }, i) => {
    assert.ok(lines(name, card.width, sizes[i]) * sizes[i] * 1.18 <= card.height + .1, name);
    for (const word of name.split(' ')) assert.ok(measure(word) * sizes[i] <= card.width + .1, word);
  });
});
