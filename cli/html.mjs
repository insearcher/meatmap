import { readFileSync, writeFileSync, lstatSync, renameSync, unlinkSync, realpathSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const template = () => fileURLToPath(new URL('../viewer.html', import.meta.url));

export const generator = '<meta name="generator" content="meat-map/standalone">';
const tag = '<script type="application/json" id="graph-data">';
export const graphData = model => tag + JSON.stringify(model).replaceAll('<', '\\u003c') + '</script>';

export function render(model) {
  const page = readFileSync(template(), 'utf8');
  const start = page.indexOf(tag);
  const end = page.indexOf('</script>', start);
  if (!page.includes(generator) || start < 0 || end < 0 || start !== page.lastIndexOf(tag))
    throw Error('Invalid viewer.html. Restore the original viewer or rebuild it.');
  const html = page.slice(0, start) + graphData(model) + page.slice(end + '</script>'.length);
  if (Buffer.byteLength(html) > 32 * 1024 * 1024) throw Error('Output exceeds 32 MiB');
  return html;
}

export function saveHtml(path, html) {
  const dest = resolve(realpathSync(dirname(path)), basename(path));
  if (!/\.html$/i.test(path) || dest === realpathSync(template()))
    throw Error('choose a separate .html output');
  const before = lstatSync(dest, { throwIfNoEntry: false });
  if (
    before &&
    (!before.isFile() ||
      before.nlink !== 1 ||
      before.size > 32 * 1024 * 1024 ||
      !readFileSync(dest, 'utf8').includes(generator))
  )
    throw Error('will not overwrite an unrelated file or link');
  const temp = dest + '.tmp-' + randomUUID();
  try {
    writeFileSync(temp, html, { mode: 0o600, flag: 'wx' });
    renameSync(temp, dest);
  } catch (e) {
    try {
      unlinkSync(temp);
    } catch {}
    throw e;
  }
  return Buffer.byteLength(html);
}
