// The two commands that write source files live outside the read-only adapters.
import { closeSync, lstatSync, mkdirSync, openSync, readdirSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { pack, parseProject } from '../shared/core/documents.mjs';
import { check } from '../shared/core/fields.mjs';
import { confirmed } from '../core/graph.mjs';
import { messageRef } from '../shared/core/materials.mjs';
import { MAX_NOTE, readDirectory } from '../adapters/notes.mjs';
import { marker } from '../adapters/project-files.mjs';

export function review(folder, id, ticket, evidence) {
  const dir = realpathSync(folder),
    guard = join(dir, '.session-map.lock');
  const lock = openSync(guard, 'wx', 0o600);
  try {
    const { files } = readDirectory(dir);
    const { file, text, before } = confirmed(files, id, ticket, evidence);
    const dest = join(dir, file),
      temp = join(dir, '.review-' + randomUUID());
    const mode = lstatSync(dest).mode & 0o777;
    writeFileSync(temp, text, { flag: 'wx', mode });
    try {
      // Serialize our writers. Recheck both the target and its prerequisites.
      const latest = readDirectory(dir);
      check(
        latest.files.get(file) === before && latest.graph.queue.find((q) => q.id === id)?.ticket === ticket,
        'files changed during review, try again',
      );
      renameSync(temp, dest);
    } catch (e) {
      try {
        unlinkSync(temp);
      } catch {}
      throw e;
    }
    return file;
  } finally {
    closeSync(lock);
    unlinkSync(guard);
  }
}

// No automatic Git setup. Initialize only a separate, empty directory.
export function initProject(folder, id, title, goal, message) {
  const target = resolve(folder);
  if (message !== undefined && (typeof message !== 'string' || !messageRef.test(message)))
    throw Error('Expected an exact BB message reference');
  if (
    !title?.trim() ||
    title.length > 200 ||
    /[\r\n\0]/.test(title) ||
    !id ||
    !/^[a-z][a-z0-9_-]{0,80}$/.test(id) ||
    (goal !== undefined && !goal.trim())
  )
    throw Error('init requires --id project-id --title "Project title" [--goal "Question"]');
  const files = new Map([
    [marker, pack({ schema: 'meatmap/1', id }, '# ' + title)],
    [
      'docs/start.md',
      pack(
        {
          id: 'start', role: 'topic', by: 'meatmap', sources: [],
          ...(message && { materials: [{ kind: 'message', ref: message, label: 'Starting message' }] }),
        },
        '# ' + title + '\n\n' + (goal || 'What question should we explore?'),
      ),
    ],
  ]);
  if ([...files.values()].some((s) => Buffer.byteLength(s) > MAX_NOTE))
    throw Error('project description too long');
  parseProject(files);
  if (realpathSync(dirname(target)) !== dirname(target)) throw Error('choose a real parent directory');
  const stat = lstatSync(target, { throwIfNoEntry: false });
  if (stat && (!stat.isDirectory() || readdirSync(target).length))
    throw Error('choose a new or empty project folder');
  if (!stat) mkdirSync(target, { mode: 0o700 });
  mkdirSync(join(target, 'docs'), { mode: 0o700 });
  for (const [file, text] of files) writeFileSync(join(target, file), text, { flag: 'wx', mode: 0o600 });
}
