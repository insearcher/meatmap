// Prepare the files that the plugin folder needs to work on its own. BB
// installs only this folder and never runs build scripts, so the results are
// committed. Edit their sources and run `node build.mjs` from the root.
import { copyFileSync, mkdirSync, readFileSync as read, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readerPage, sharedStyles } from './reader-page.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const plugin = 'integrations/bb/';
const helper = plugin + 'skills/meatmap/scripts/';
export const sharedFolder = helper + 'shared/';

// The agent helper runs offline with Node alone. Keep the browser code out.
const shared = [
  'adapters/document-view.mjs', 'adapters/project-files.mjs',
  'core/card-data.mjs', 'core/direction.mjs', 'core/document-data.mjs', 'core/document-search.mjs',
  'core/documents.mjs', 'core/fields.mjs', 'core/goals.mjs', 'core/materials.mjs', 'core/model.mjs',
  'core/overview.mjs', 'core/projection.mjs', 'core/reading-paths.mjs',
];
const converterFiles = [plugin + 'okf/convert.py', 'okf/projection.py', 'okf/sources.py'];
export const copies = new Map([
  ...shared.map(file => [sharedFolder + file, file]),
  ...['meatmap-course', 'meatmap-goals'].map(name => [plugin + 'skills/' + name + '/SKILL.md', 'skills/' + name + '/SKILL.md']),
  // Agents check a base with the same converter that the tab uses.
  ...converterFiles.map(file => [sharedFolder + 'okf/' + file.split('/').at(-1), file]),
  [plugin + 'assets/icon.svg', 'brand/mm-icon.svg'],
]);
// The host worker is a single bundled file. Give it the converter as data.
export const converter = () => JSON.stringify(Object.fromEntries(
  converterFiles.map(file => [file.split('/').at(-1), read(root + file, 'utf8')]))) + '\n';

const styles = ['src/bb/notes.css', ...sharedStyles, 'src/bb/panel.css'];
const marker = '<script type="application/json" id="graph-data">';

export function buildPlugin(data) {
  rmSync(root + sharedFolder, { recursive: true, force: true });
  for (const [target, source] of copies) {
    mkdirSync(dirname(root + target), { recursive: true });
    copyFileSync(root + source, root + target);
  }
  writeFileSync(root + plugin + 'assets/okf.json', converter());
  const { html } = readerPage({
    entry: 'src/bb/index.jsx', styles, data,
    generator: '<meta name="generator" content="session-map/2">',
  });
  writeFileSync(root + helper + 'viewer.html', html);
  // The plugin puts its own data between these parts. An HTML file that a
  // reader opens never supplies the code that runs in BB.
  const start = html.indexOf(marker) + marker.length;
  const end = html.indexOf('</script>', start);
  if (start < marker.length || end < start) throw Error('missing reader data');
  writeFileSync(root + plugin + 'assets/reader.json', JSON.stringify({
    head: html.slice(0, start).replace('<html lang="en">', '<html lang="en" data-mm-bb>'),
    tail: html.slice(end),
    demo: html.slice(start, end),
  }) + '\n');
  return Buffer.byteLength(html);
}
