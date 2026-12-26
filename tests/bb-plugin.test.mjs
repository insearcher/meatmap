import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { converter, copies, plugin, sharedFolder } from '../scripts/bb-plugin.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(join(root, file), 'utf8');
const helper = plugin + 'skills/meatmap/scripts/';
const viewer = helper + 'viewer.html';

// Walk local static imports and re-exports, including multi-line declarations.
function dependencies(start) {
  const seen = new Set();
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    if (!/\.(mjs|jsx?)$/.test(file)) return;
    for (const [, path] of read(file).matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)) {
      if (path.startsWith('.')) visit(join(dirname(file), path));
      else if (path.startsWith('node:')) seen.add(path);
    }
  }
  start.forEach(visit);
  return [...seen];
}

// BB installs the plugin folder alone, so it carries copies of shared files.
test('the plugin folder has fresh copies of every shared file and no others', () => {
  for (const [target, source] of copies) assert.ok(read(target) === read(source), 'Run node build.mjs. Stale ' + target);
  const kept = readdirSync(join(root, sharedFolder), { recursive: true }).filter(name => /\.\w+$/.test(name));
  assert.deepEqual(kept.map(name => sharedFolder + name).sort(), [...copies.keys()].filter(name => name.startsWith(sharedFolder)).sort());
  assert.ok(read(plugin + 'assets/okf.json') === converter(), 'Run node build.mjs. Stale OKF converter');
});

// One release covers the reader and the plugin, so a release tag also names a plugin version.
test('the reader and the plugin share one version', () => {
  const { version } = JSON.parse(read('package.json')), lock = JSON.parse(read(plugin + 'package-lock.json'));
  assert.deepEqual([JSON.parse(read(plugin + 'package.json')).version, lock.version, lock.packages[''].version], [version, version, version]);
});

test('the panel and the saved snapshots use the same reader build', () => {
  const page = read(viewer), { head, tail, demo } = JSON.parse(read(plugin + 'assets/reader.json'));
  assert.ok(head.includes(' data-mm-bb>'));
  assert.ok(page === head.replace(' data-mm-bb>', '>') + demo + tail);
  assert.equal(page.match(/url\(data:font\/woff2;base64,/g)?.length, 2);
  assert.doesNotMatch(read('viewer.html'), /session-map\/2/);
});

test('neither reader imports Node tools, and the offline reader has no BB code', () => {
  for (const entry of ['src/index.jsx', 'src/bb/index.jsx']) {
    const files = dependencies([entry]);
    assert.ok(files.includes('src/documents.jsx'), entry);
    for (const file of files) assert.doesNotMatch(file, /^(node:|cli\/|scripts\/)/, entry);
  }
  for (const file of dependencies(['src/index.jsx'])) assert.doesNotMatch(file, /^(src\/bb|integrations)\//);
});

test('the agent helper contains its complete import tree', () => {
  for (const file of dependencies(['project', 'notes', 'make'].map(name => helper + name + '.mjs')))
    if (!file.startsWith('node:')) assert.ok(file.startsWith(helper) && existsSync(join(root, file)), file);
  for (const file of copies.values()) assert.doesNotMatch(file, /^(src|scripts)\//);
});

test('the package points at this repository and carries the mark and licences', () => {
  const pkg = JSON.parse(read(plugin + 'package.json'));
  assert.equal(pkg.repository.url, 'git+https://github.com/insearcher/meatmap.git');
  assert.equal(pkg.repository.directory + '/', plugin);
  assert.equal(pkg.license, JSON.parse(read('package.json')).license);
  assert.ok(read(plugin + 'LICENSE') === read('LICENSE'));
  const paths = file => read(file).match(/<path [^>]+>/g);
  assert.deepEqual(paths(plugin + pkg.bb.branding.icon.slice(2)), paths('brand/mm.svg'));
  assert.equal(pkg.bb.branding.experimental_icons.branches, pkg.bb.branding.icon);
});
