import type { BbPluginApi } from '@get-bb/plugin-sdk';
import { createHash } from 'node:crypto';
import { posix, win32 } from 'node:path';
import { z } from 'zod';
import { projectInput } from './project-contract';
import { articleLimit, limit } from './snapshot';
import { createOkfReader, documentKey, queryKey, type Approval } from './okf-reader';

// Inject at registration on a trusted local server. No CLI, KV entry or
// message directive can enable this route or change the approved folder.
export type OkfBinding = {
  threadId: string; environmentId: string; projectId: string; hostId: string;
  folder: string; approval: Approval;
};
const stamp = z.string().regex(/^[a-f0-9]{64}$/);
const failed = z.strictObject({ status: z.enum(['invalid','unavailable','stale','large','cycle']) });
export const okfState = z.strictObject({ status: z.literal('okf'), stamp });
export const okfContract = {
  okfIndex: {
    input: projectInput.extend({ stamp }),
    output: z.union([failed, z.strictObject({ status: z.literal('ready'), stamp, snapshot: z.string().max(limit) })]),
  },
  okfDocument: {
    input: projectInput.extend(documentKey.shape),
    output: z.union([failed, z.strictObject({ status: z.literal('ready'), body: z.string().max(articleLimit) })]),
  },
  okfSearch: {
    input: projectInput.extend(queryKey.shape),
    output: z.union([failed, z.strictObject({ status: z.literal('ready'), ids: z.array(z.string()).max(1000) })]),
  },
};
type Scope = z.infer<typeof projectInput>;
const denied = { status: 'unavailable' as const };

export function okfPanel(bb: BbPluginApi, binding?: OkfBinding) {
  const grant = binding && structuredClone(binding);
  if (grant && !/^[a-zA-Z0-9_-]{1,120}$/.test(grant.folder)) throw Error('Invalid snapshot folder');
  const reader = grant && createOkfReader(grant.approval, async (relative, max, signal) => {
    const loc = await bb.sdk.threads.storageLocation({ threadId: grant.threadId, signal });
    const rootPath = loc.storageRootPath;
    const paths = posix.isAbsolute(rootPath) ? posix : win32;
    if (!grant.hostId || loc.hostId !== grant.hostId || !paths.isAbsolute(rootPath) ||
        paths.parse(rootPath).root === rootPath) throw Error('No approved storage');
    const path = paths.join(rootPath, grant.folder, ...relative.split('/'));
    const result = await bb.sdk.files.read({ hostId: grant.hostId, rootPath, path, signal });
    if (result.sizeBytes > max) return new Uint8Array(max + 1);
    if (result.contentEncoding !== 'utf8') throw Error('Expected UTF-8');
    const bytes = Buffer.from(result.content);
    if (bytes.length !== result.sizeBytes || createHash('sha256').update(bytes).digest('hex') !== result.sha256)
      throw Error('Incomplete file');
    return bytes;
  });
  async function allowed(scope: Scope, signal?: AbortSignal) {
    if (!grant || scope.threadId !== grant.threadId || scope.environmentId !== grant.environmentId) return false;
    try {
      const t = await bb.sdk.threads.get({ threadId: grant.threadId, signal });
      if (t.id !== grant.threadId || t.projectId !== grant.projectId || t.environmentId !== grant.environmentId)
        return false;
      const env = await bb.sdk.environments.get({ environmentId: grant.environmentId, signal });
      return env.id === grant.environmentId && env.projectId === grant.projectId && env.hostId === grant.hostId;
    } catch { return false; }
  }
  return {
    async status(scope: Scope, signal?: AbortSignal) {
      // Only a completely unbound thread can use ordinary discovery.
      if (!grant || grant.threadId !== scope.threadId) return null;
      if (!reader || !await allowed(scope, signal)) return denied;
      const result = await reader.index(grant.approval.stamp, signal);
      if (result.status === 'ready') return { status: 'okf' as const, stamp: result.stamp };
      if (result.status === 'cycle') return { status: 'cycle' as const };
      return result.status === 'unavailable' ? denied : { status: 'broken' as const };
    },
    async index(q: z.infer<typeof okfContract.okfIndex.input>, signal?: AbortSignal) {
      return reader && await allowed(q, signal) ? reader.index(q.stamp, signal) : denied;
    },
    async document(q: z.infer<typeof okfContract.okfDocument.input>, signal?: AbortSignal) {
      const { threadId, environmentId, ...key } = q;
      return reader && await allowed({threadId, environmentId}, signal) ? reader.document(key, signal) : denied;
    },
    async search(q: z.infer<typeof okfContract.okfSearch.input>, signal?: AbortSignal) {
      const { threadId, environmentId, ...key } = q;
      return reader && await allowed({threadId, environmentId}, signal) ? reader.search(key, signal) : denied;
    },
  };
}
