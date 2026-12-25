// Trusted local tool or test harness only. Do not import Node fs into the UI.
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, parse } from 'node:path';
import { createOkfReader, type Approval } from './okf-reader';

export function openLocalOkf(folder: string, approval: Approval) {
  if (!isAbsolute(folder) || folder === parse(folder).root) throw Error('Expected an absolute snapshot directory');
  return createOkfReader(approval, async (relative, max, signal) => {
    const path = join(folder, relative);
    if (await realpath(dirname(path)) !== dirname(path)) throw Error('Non-canonical directory');
    const before = await lstat(path);
    if (!before.isFile() || before.nlink !== 1) throw Error('Not a regular file');
    const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const current = await fd.stat();
      if (!current.isFile() || current.nlink !== 1 || current.ino !== before.ino || current.dev !== before.dev)
        throw Error('File changed');
      const buf = Buffer.alloc(Math.min(max, current.size) + 1);
      let offset = 0;
      while (offset < buf.length) {
        signal?.throwIfAborted();
        const { bytesRead } = await fd.read(buf, offset, buf.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      if (offset > max) return buf;
      if (offset !== current.size) throw Error('File changed');
      return buf.subarray(0, offset);
    } finally { await fd.close(); }
  });
}
