import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));

// This test also runs from a release archive without Git. Check the shipped
// reader and examples only. People can read their own wikis in any language.
function shipped(directory) {
  const names = [];
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
    const child = join(directory, entry.name);
    if (entry.isDirectory()) names.push(...shipped(child));
    else if (entry.isFile() && !/\.(pyc|jpg|gif)$/i.test(child)) names.push(child);
  }
  return names;
}

// The plugin folder can also hold installed packages and a local build.
const pluginFolders = ['assets', 'okf', 'skills', 'tests'].map(name => 'integrations/bb/' + name);

function unexpected(text) {
  const decoded = text.replace(/\\u(?:\{([a-f\d]{1,6})\}|([a-f\d]{4}))|&#(?:x([a-f\d]+)|(\d+));/gi,
    (match, a, b, c, d) => {
      const value = d ? Number(d) : parseInt(a || b || c, 16);
      return value <= 0x10ffff ? String.fromCodePoint(value) : match;
    });
  return /\p{Script=Cyrillic}/u.test(decoded);
}

test('shipped labels, instructions, examples and viewer use English', () => {
  const dirs = ['src', 'core', 'adapters', 'cli', 'docs', 'example', 'examples', 'brand', 'scripts', 'skills', 'tests', 'okf', 'licenses', '.github', ...pluginFolders];
  const files = ['viewer.html', 'README.md', 'AGENTS.md', 'CONTRIBUTING.md', 'LICENSE', 'NOTICE.md', 'THIRD_PARTY_NOTICES.txt',
    'package.json', 'bun.lock', 'map.mjs', 'build.mjs', ...dirs.flatMap(shipped),
    ...readdirSync(join(root, 'integrations/bb'), { withFileTypes: true }).filter(f => f.isFile()).map(f => 'integrations/bb/' + f.name)];
  assert.deepEqual(files.filter(f => unexpected(f + '\n' + readFileSync(join(root, f), 'utf8'))), []);
  const page = readFileSync(join(root, 'viewer.html'), 'utf8');
  assert.match(page, /<html lang="en">/);
  for (const text of ['Close article', 'Open article', 'Article sections', 'Expand article', 'Open contents', 'Back to map']) {
    assert.ok(page.includes(text), text);
  }
});

test('release check catches literal, escaped and encoded text', () => {
  const point = 0x410;
  const hex = point.toString(16);
  for (const text of [String.fromCodePoint(point), '\\u0' + hex, '\\u{' + hex + '}',
    '&#' + point + ';', '&#x' + hex + ';']) {
    assert.equal(unexpected(text), true);
  }
  assert.equal(unexpected('Open contents'), false);
});
