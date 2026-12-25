// A local administrator may pin a private OKF snapshot. The checkout, the
// client and the snapshot itself have no authority to approve a new digest.
import type { BbPluginApi } from '@get-bb/plugin-sdk';
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { okfPanel } from './okf-panel';
import { pin } from './okf-reader';
import { projectInput } from './project-contract';

const id = projectInput.shape.threadId;
const grant = projectInput.extend({
  hostId: id, projectId: id, folder: z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/),
  approval: pin, link: z.string().regex(/^[a-f0-9]{64}$/),
});
type Scope = z.infer<typeof projectInput>;
type Panel = ReturnType<typeof okfPanel>;

async function load(dir: string, threadId: string) {
  const path = join(dir, id.parse(threadId) + '.json');
  const uid = process.getuid?.();
  const file = await lstat(path).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return null;
    throw err;
  });
  if (!file) return null;
  const parent = await lstat(dir);
  if (uid === undefined || parent.uid !== uid || (parent.mode & 0o077) ||
      !parent.isDirectory() || await realpath(dir) !== dir ||
      !file.isFile() || file.uid !== uid || file.nlink !== 1 || (file.mode & 0o077) || file.size > 2048)
    throw Error('Invalid local approval');
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await fd.stat();
    if (file.dev !== stat.dev || file.ino !== stat.ino || file.ctimeMs !== stat.ctimeMs)
      throw Error('Approval changed');
    const buf = Buffer.alloc(2049);
    const { bytesRead } = await fd.read(buf);
    if (bytesRead !== file.size) throw Error('Approval changed');
    return buf.toString('utf8', 0, bytesRead);
  } finally { await fd.close(); }
}

export function operatorPanel(bb: BbPluginApi,
  matches: (input: Scope, ref: string, link: string, signal?: AbortSignal) => Promise<boolean>,
  dir = join(homedir(), '.config', 'meatmap', 'okf')): Panel {
  const disabled = okfPanel(bb);
  const cache = new Map<string, Panel>();
  const denied = { status: 'unavailable' as const };

  async function resolve(input: Scope, signal?: AbortSignal) {
    const raw = await load(dir, input.threadId);
    if (raw === null) return disabled;
    const g = grant.parse(JSON.parse(raw));
    if (g.threadId !== input.threadId || g.environmentId !== input.environmentId ||
        !await matches(input, g.approval.ref, g.link, signal)) throw Error('Unbound source');
    let panel = cache.get(raw);
    if (!panel) {
      panel = okfPanel(bb, g);
      if (cache.size >= 8) cache.clear();
      cache.set(raw, panel);
    }
    return panel;
  }

  return {
    status: (q, s) => resolve(q, s).then(p => p.status(q, s)).catch(() => denied),
    index: (q, s) => resolve(q, s).then(p => p.index(q, s)).catch(() => denied),
    document: (q, s) => resolve(q, s).then(p => p.document(q, s)).catch(() => denied),
    search: (q, s) => resolve(q, s).then(p => p.search(q, s)).catch(() => denied),
  };
}
