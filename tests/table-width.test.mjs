import test from 'node:test';
import assert from 'node:assert/strict';
import { tableWidth } from '../src/table-width.js';

const row = (...cells) => cells.map((text) => ({ text }));

test('a table of single marks fits a phone next to its labels', () => {
  const header = row('Machine and source', '0', '1', '2', '3', '4', '5', '6');
  const rows = [row('oak · metrics', '+', '+', '+', '+', '+', '+', '+')];
  assert.ok(tableWidth(header, rows) <= 350);
});

test('columns of text keep a readable width up to the limit', () => {
  const text = 'The trial measured the interval between two crossings.';
  assert.equal(tableWidth(row('A', 'B', 'C', 'D'), [row(text, text, text, text)]), 4 * 134);
  assert.equal(tableWidth(row(...'ABCDEFGHIJ'), [row(...Array(10).fill(text))]), 990);
});

test('a link address does not widen its column', () => {
  const linked = row('[Log](https://example.org/a/very/long/address.csv)', '1', '2', '3');
  assert.equal(tableWidth(row('A', 'B', 'C', 'D'), [linked]), tableWidth(row('A', 'B', 'C', 'D'), [row('Log', '1', '2', '3')]));
});

test('narrow tables and short rows need no minimum', () => {
  assert.equal(tableWidth(row('A', 'B', 'C'), [row('1', '2', '3')]), 0);
  assert.ok(tableWidth(row('A', 'B', 'C', 'D'), [row('1')]) > 0);
});
