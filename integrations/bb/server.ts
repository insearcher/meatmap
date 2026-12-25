import { posix, win32 } from 'node:path';
import { createHash } from 'node:crypto';
import { defineRpcContract, cliCommand, defineCli, type BbPluginApi } from '@get-bb/plugin-sdk';
import { z } from 'zod';
import { projects } from './projects';
import { operatorPanel } from './operator';
import { okfPanel, okfState, okfContract, type OkfBinding } from './okf-panel';
import { hostContract, projectInput, projectOutput, requestInput, searchInput, searchOutput } from './project-contract';
import {
  allowedFile,
  allowedIndex,
  articleLimit,
  articlePath,
  articleTitle,
  channel,
  extract,
  extractIndex,
  fileDigest,
  fileLimit,
  filePath,
  limit,
  parseIndex,
  pictureLimit,
  pictureType,
} from './snapshot';

const thread = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/);
const input = z.strictObject({ threadId: thread, file: z.string().regex(allowedFile) });
const output = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('ready'),
    snapshot: z.string().max(limit),
    edited: z.number().nullable(),
  }),
  z.strictObject({ status: z.enum(['invalid', 'unavailable', 'large']) }),
]);
const slug = z.string().regex(/^[a-z][a-z0-9_-]{0,80}$/);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const documentInput = z.strictObject({
  threadId: thread,
  file: z.string().regex(allowedIndex),
  project: slug,
  frame: z.number().int().min(0).max(30),
  id: slug,
  revision: digest,
  article: digest,
});
const documentOutput = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('ready'), body: z.string().max(articleLimit) }),
  z.strictObject({ status: z.enum(['invalid', 'unavailable', 'large', 'stale']) }),
]);
const fileInput = documentInput.pick({ threadId: true, file: true, project: true, frame: true })
  .extend({ path: z.string().min(1).max(1024) });
const failed = z.strictObject({ status: z.enum(['invalid', 'unavailable', 'large', 'stale']) });
export const rpcContract = defineRpcContract({
  ...okfContract,
  projectMap: { input: projectInput, output: z.union([projectOutput, okfState,
    z.strictObject({ status: z.literal('cycle') })]) },
  requestMap: { input: requestInput, output: z.strictObject({ sent: z.boolean() }) },
  readMap: { input, output },
  searchDocuments: { input: searchInput, output: searchOutput },
  readDocument: { input: documentInput, output: documentOutput },
  checkDocument: {
    input: documentInput,
    output: z.strictObject({ status: z.enum(['ready', 'invalid', 'unavailable', 'large', 'stale']) }),
  },
  checkFile: {
    input: fileInput,
    output: z.union([failed, z.strictObject({ status: z.literal('ready'), target: z.string() })]),
  },
  readPicture: {
    input: fileInput,
    output: z.union([failed, z.strictObject({ status: z.literal('ready'), type: z.string(), data: z.string() })]),
  },
});
export type Result = z.infer<typeof output>;
export type ArticleResult = z.infer<typeof documentOutput>;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export default async function plugin(bb: BbPluginApi) {
  return registerPanel(bb);
}

export async function registerPanel(bb: BbPluginApi, approved?: OkfBinding) {
  const project = projects(bb);
  const okf = approved ? okfPanel(bb, approved) : operatorPanel(bb, project.matches);
  const host = bb.hosts.experimental_client({ contract: hostContract });
  async function storage(threadId: string, signal?: AbortSignal) {
    const { hostId, storageRootPath: rootPath } = await bb.sdk.threads.storageLocation({ threadId, signal });
    const paths = posix.isAbsolute(rootPath) ? posix : win32;
    if (!hostId || !paths.isAbsolute(rootPath) || paths.parse(rootPath).root === rootPath)
      throw Error('unavailable');
    return (file: string) => {
      const path = paths.join(rootPath, ...file.split('/'));
      return bb.sdk.files.read({ hostId, path, rootPath, signal });
    };
  }
  async function load(args: z.infer<typeof input>, signal?: AbortSignal): Promise<Result> {
    const { threadId, file } = input.parse(args);
    try {
      const read = await storage(threadId, signal);
      const r = await read(file);
      if (r.sizeBytes > limit || r.content.length > limit) return { status: 'large' };
      if (r.contentEncoding !== 'utf8') return { status: 'invalid' };
      try {
        const snapshot = allowedIndex.test(file) ? extractIndex(r.content) : extract(r.content, sha);
        if (Buffer.byteLength(snapshot) > limit) return { status: 'large' };
        return { status: 'ready', snapshot, edited: r.modifiedAtMs ?? null };
      } catch {
        return { status: 'invalid' };
      }
    } catch {
      // Paths, host ids and provider details do not belong in the message.
      return { status: 'unavailable' };
    }
  }
  async function readDocument(
    args: z.infer<typeof documentInput>,
    signal: AbortSignal,
  ): Promise<ArticleResult> {
    const { threadId, file, article } = args;
    try {
      // Recheck the live index, including on a refresh that dropped an old
      // revision. Never resolve a reference against the working tree or Git.
      const read = await storage(threadId, signal);
      const index = await read(file);
      if (index.sizeBytes > limit || index.content.length > limit) return { status: 'large' };
      if (index.contentEncoding !== 'utf8') return { status: 'invalid' };
      const title = articleTitle(parseIndex(index.content), args);
      if (!title) return { status: 'stale' };
      const r = await read(articlePath(file, article));
      if (r.sizeBytes > articleLimit || Buffer.byteLength(r.content) > articleLimit)
        return { status: 'large' };
      if (
        r.contentEncoding !== 'utf8' ||
        !r.content.startsWith('# ' + title + '\n') ||
        sha(r.content) !== article
      )
        return { status: 'invalid' };
      return { status: 'ready', body: r.content };
    } catch {
      return { status: 'unavailable' };
    }
  }
  // The index names each linked file and its digest. A path that the current
  // index does not list is stale, even when an older copy is still in storage.
  async function linkedFile(args: z.infer<typeof fileInput>, max: number, signal: AbortSignal) {
    const { threadId, file, path } = args;
    try {
      const read = await storage(threadId, signal);
      const index = await read(file);
      if (index.sizeBytes > limit || index.content.length > limit) return { status: 'large' as const };
      if (index.contentEncoding !== 'utf8') return { status: 'invalid' as const };
      const digest = fileDigest(parseIndex(index.content), args);
      if (!digest) return { status: 'stale' as const };
      const target = filePath(file, path, digest);
      const r = await read(target);
      if (r.sizeBytes > max) return { status: 'large' as const };
      const bytes = Buffer.from(r.content, r.contentEncoding === 'utf8' ? 'utf8' : 'base64');
      if (createHash('sha256').update(bytes).digest('hex') !== digest) return { status: 'invalid' as const };
      return { status: 'ready' as const, target, bytes };
    } catch {
      return { status: 'unavailable' as const };
    }
  }
  bb.rpc.register(rpcContract, {
    projectMap: async (args, ctx) => (await okf.status(args, ctx.experimental_signal)) ??
      project.status(args, ctx.experimental_signal),
    okfIndex: (args, ctx) => okf.index(args, ctx.experimental_signal),
    okfDocument: (args, ctx) => okf.document(args, ctx.experimental_signal),
    okfSearch: (args, ctx) => okf.search(args, ctx.experimental_signal),
    requestMap: (args, ctx) => ctx.experimental_caller.kind === 'client'
      ? project.request(args, ctx.experimental_signal) : { sent: false },
    readMap: (args, ctx) => load(args, ctx.experimental_signal),
    searchDocuments: async ({ threadId, ...args }, ctx) => {
      try {
        const signal = ctx.experimental_signal;
        const { hostId, storageRootPath: storage } = await bb.sdk.threads.storageLocation({ threadId, signal });
        if (hostId) return await host.call('search', { ...args, storage }, { hostId, signal });
      } catch {
        // The metadata search remains usable without the storage host.
      }
      return { status: 'unavailable' as const };
    },
    readDocument: (args, ctx) => readDocument(args, ctx.experimental_signal),
    // BB opens the checked file itself. Keep its body out of the webview.
    checkDocument: async (args, ctx) => {
      const { status } = await readDocument(args, ctx.experimental_signal);
      return { status };
    },
    checkFile: async (args, ctx) => {
      const result = await linkedFile(args, fileLimit, ctx.experimental_signal);
      return result.status === 'ready' ? { status: result.status, target: result.target } : result;
    },
    readPicture: async (args, ctx) => {
      const type = pictureType(args.path);
      if (!type) return { status: 'invalid' as const };
      const result = await linkedFile(args, pictureLimit, ctx.experimental_signal);
      return result.status === 'ready' ? { status: result.status, type, data: result.bytes.toString('base64') } : result;
    },
  });
  bb.cli.register(
    defineCli({
      name: 'meatmap',
      summary: 'Connect the Meat Map side tab or check a saved snapshot',
      commands: {
        connect: project.connect,
        disconnect: project.disconnect,
        show: cliCommand({
          summary: 'Validate the saved snapshot and refresh matching open snapshot tabs',
          options: {
            name: { type: 'string', description: 'Named report, as in meatmap bb --name release' },
            lazy: { type: 'boolean', description: 'Read an on-demand document index' },
          },
          async run({ options }, ctx) {
            if (!ctx.threadId || !thread.safeParse(ctx.threadId).success)
              return { exitCode: 1, stderr: 'Run inside the current BB thread.' };
            const stem = options.name === undefined ? 'meatmap' : 'meatmap-' + options.name;
            const file = 'reports/' + stem + (options.lazy ? '.json' : '.html');
            if (!allowedFile.test(file)) return { exitCode: 1, stderr: 'Invalid report name.' };
            const data = await load({ threadId: ctx.threadId, file }, ctx.signal);
            if (data.status !== 'ready')
              return {
                exitCode: 1,
                stderr:
                  data.status === 'unavailable'
                    ? 'No readable map. Run meatmap bb <notes> in this thread.'
                    : data.status === 'large'
                      ? 'Map exceeds 5 MiB.'
                      : 'Invalid Meat Map snapshot.',
              };
            bb.realtime.publish(channel, { threadId: ctx.threadId, file });
            return { exitCode: 0, stdout: 'Verified ' + file + '\n' };
          },
        }),
        demo: cliCommand({
          summary: 'Explain where to find the bundled example',
          async run() {
            return { exitCode: 0, stdout: 'Choose Open demo in an empty Map snapshot tab. The Meat Map tab follows the connected project.\n' };
          },
        }),
      },
    }),
  );
}
