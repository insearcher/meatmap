import {
  readFileSync,
  openSync,
  closeSync,
  constants as F,
  readdirSync,
  lstatSync,
  realpathSync,
  fstatSync,
} from 'node:fs';
import { join } from 'node:path';
import { check } from '../core/fields.mjs';

export const MAX_NOTE = 512 * 1024,
  MAX_READ = 12 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
export function readPlain(dir, name, singleLink = false) {
  const path = join(dir, name);
  const stat = lstatSync(path);
  check(
    stat.isFile() && (!singleLink || stat.nlink === 1) && stat.size <= MAX_NOTE,
    'not a regular note or too large: ' + name,
  );
  const fd = openSync(path, F.O_RDONLY | (F.O_NOFOLLOW || 0));
  try {
    const verified = fstatSync(fd);
    check(
      verified.isFile() && (!singleLink || verified.nlink === 1) && verified.size <= MAX_NOTE,
      'invalid note: ' + name,
    );
    return decoder.decode(readFileSync(fd));
  } finally {
    closeSync(fd);
  }
}


export const marker = 'project.md';
const folders = ['docs', 'views', 'events', 'editions'];
const note = /^[^/.][^/]*\.md$/i;

export function visitProject(dir, take) {
  take(marker);
  for (const name of folders) {
    const path = join(dir, name);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) continue;
    if (!stat.isDirectory() || realpathSync(path) !== path) throw Error('unsafe project directory: ' + name);
    for (const file of readdirSync(path).sort()) {
      if (note.test(file)) take(name + '/' + file);
    }
  }
}

export function projectFiles(folder) {
  const dir = realpathSync(folder);
  const files = new Map();
  let total = 0;
  visitProject(dir, (name) => {
    const text = readPlain(dir, name, true);
    total += Buffer.byteLength(text);
    if (files.size >= 5000 || total > MAX_READ) throw Error('project exceeds the file or byte limit');
    files.set(name, text);
  });
  return files;
}
