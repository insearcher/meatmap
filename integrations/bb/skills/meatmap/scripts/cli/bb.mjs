import {
  mkdirSync,
  realpathSync,
  lstatSync,
  readFileSync,
  writeFileSync,
  renameSync,
  linkSync,
  unlinkSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join, isAbsolute } from 'node:path';
import { render, saveHtml, packArticles, jsonForHtml } from './present.mjs';
import { readPlain, MAX_NOTE } from '../adapters/notes.mjs';

const limit = 5 * 1024 * 1024;
function directory(dir) {
  try {
    mkdirSync(dir, { mode: 0o700 });
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  if (!lstatSync(dir).isDirectory() || realpathSync(dir) !== dir) throw Error('unsafe reports directory');
}

function publishFile(path, text, replace) {
  const temp = path + '.tmp-' + randomUUID();
  try {
    writeFileSync(temp, text, { flag: 'wx', mode: 0o600 });
    if (replace) renameSync(temp, path);
    else linkSync(temp, path);
  } finally {
    try {
      unlinkSync(temp);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
}

// Immutable files first, index last. A failed refresh leaves the previous
// index readable. A removed edition is no longer reachable through its RPC.
function saveIndex(dir, stem, json, articles) {
  const dest = join(dir, stem + '.json');
  const before = lstatSync(dest, { throwIfNoEntry: false });
  if (
    before &&
    (!before.isFile() ||
      before.nlink !== 1 ||
      before.size > limit ||
      !readFileSync(dest, 'utf8').startsWith('{"version":4,"format":"documents","storage":"bb",'))
  )
    throw Error('will not overwrite an unrelated file or link');
  const folder = join(dir, stem + '.articles');
  directory(folder);
  for (const [digest, body] of articles) {
    if (Buffer.byteLength(body) > MAX_NOTE) throw Error('article over 512 KiB');
    const name = digest + '.md';
    const file = join(folder, name);
    if (lstatSync(file, { throwIfNoEntry: false })) {
      if (readPlain(folder, name, true) !== body) throw Error('conflicting article');
    } else {
      publishFile(file, body, false);
    }
  }
  publishFile(dest, json, true);
}

export function writeBB(model, name, storage = process.env.BB_THREAD_STORAGE, { lazy = false } = {}) {
  if (!storage || !isAbsolute(storage)) throw Error('run in a BB thread with BB_THREAD_STORAGE');
  if (name !== undefined && !/^[a-z0-9][a-z0-9-]{0,47}$/.test(name)) throw Error('invalid --name');
  const dir = join(realpathSync(storage), 'reports');
  const stem = 'meatmap' + (name ? '-' + name : '');
  const file = stem + (lazy ? '.json' : '.html');
  const packed = lazy ? packArticles(model, 'bb') : null;
  const data = packed ? jsonForHtml(packed.index) : render(model);
  const bytes = Buffer.byteLength(data);
  if (bytes > limit) throw Error('BB map over 5 MiB. Reduce --history or split the folder');
  directory(dir);
  if (packed) saveIndex(dir, stem, data, packed.articles);
  else saveHtml(join(dir, file), data);
  return {
    bytes,
    file: 'reports/' + file,
  };
}
