import { defineRpcContract } from '@get-bb/plugin-sdk';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { projectLink } from './skills/meatmap/scripts/core/link.mjs';
import { allowedIndex, queryLimit } from './snapshot';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const path = z.string().min(1).max(16384);
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/);
export const projectInput = z.strictObject({ threadId: id, environmentId: id });
export const requestInput = projectInput.extend({ intent: z.enum(['initialize', 'connect']) });
export const binding = z.strictObject({
  owner: id, folder: path, link: digest, history: z.number().int().min(0).max(30),
  local: z.literal(true).optional(),
  standalone: z.literal(true).optional(),
  okf: z.literal(true).optional(),
});

// Keep the v1 marker fingerprint for existing connections. A local connection
// pins the same inputs explicitly, without storing a second copy of the URL.
export function linkDigest(text: string) {
  return createHash('sha256').update(JSON.stringify(projectLink(text))).digest('hex');
}

export function checkoutDigest(repository: string, branch: string) {
  if (!repository || !branch || /\s/.test(repository + branch)) throw Error('Invalid project link');
  return linkDigest(`version: 1\nrepository: ${repository}\nbranch: ${branch}`);
}
export const failure = z.enum(['missing', 'invalid', 'unlinked', 'mismatch', 'broken', 'unavailable']);
export const projectOutput = z.discriminatedUnion('status', [
  z.strictObject({ status: failure }),
  z.strictObject({ status: z.literal('ready'), owner: id, file: z.string(), revision: digest }),
]);
export type ProjectState = z.infer<typeof projectOutput>;
export const searchInput = z.strictObject({
  threadId: id, file: z.string().regex(allowedIndex), stamp: digest,
  project: id, frame: z.number().int().min(0).max(30), step: z.number().int().min(1).max(5000),
  query: z.string().trim().min(1).max(queryLimit),
});
export const searchOutput = z.discriminatedUnion('status', [
  z.strictObject({ status: z.enum(['unavailable', 'stale']) }),
  z.strictObject({ status: z.literal('ready'), ids: z.array(id).max(1000) }),
]);

// Only server-to-host calls carry paths. The UI cannot choose a host, working
// directory, storage location, repository or command.
export const hostContract = defineRpcContract({
  search: { input: searchInput.omit({ threadId: true }).extend({ storage: path }), output: searchOutput },
  inspect: {
    input: z.strictObject({ root: path }),
    output: z.discriminatedUnion('status', [
      z.strictObject({ status: z.enum(['missing', 'invalid', 'unavailable']) }),
      z.strictObject({ status: z.literal('linked'), link: digest }),
    ]),
  },
  matches: {
    input: z.strictObject({ root: path, ...binding.shape, ref: z.string().regex(/^[a-f0-9]{40,64}$/) }),
    output: z.boolean(),
  },
  refresh: {
    input: z.strictObject({ root: path, storage: path, scope: digest, ...binding.shape }),
    output: projectOutput,
  },
});
