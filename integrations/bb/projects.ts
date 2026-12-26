import { createHash } from 'node:crypto';
import { cliCommand, type BbPluginApi } from '@get-bb/plugin-sdk';
import { z } from 'zod';
import { binding, checkoutDigest, hostContract, type ProjectState, projectInput, requestInput } from './project-contract';

const prompts = {
  initialize: 'I requested Initialize Meat Map for this project. Read the meatmap skill and its references/project.md, then check the project rules and existing memory. Reuse an existing map if found. For a new project suggest a private GitHub <project>-memory repository with an OKF base and ask me for its goals. For an existing project offer a start from today or a separate reconstruction from a chosen BB message, with no automatic migration. Confirm the scope and obtain the required permissions before reading history, creating, cloning, writing, connecting or pushing anything.',
  connect: 'I requested Connect Meat Map for this project. Read the meatmap skill and its references/project.md. Check the current connection and project rules before suggesting changes. Never overwrite a local connection or bypass a .meatmap marker. Do not initialize another map or migrate history. Obtain the required permissions before cloning, writing or connecting anything.',
};

export function projects(bb: BbPluginApi) {
  const host = bb.hosts.experimental_client({ contract: hostContract });
  async function workspace(threadId: string, signal?: AbortSignal, expected?: string) {
    const thread = await bb.sdk.threads.get({ threadId, signal });
    const environmentId = thread.environmentId;
    if (!environmentId || thread.id !== threadId || (expected && expected !== environmentId))
      throw Error('No matching environment');
    const env = await bb.sdk.environments.get({ environmentId, signal });
    const { hostId, path: root, projectId } = env;
    if (!root || !hostId || !projectId || projectId !== thread.projectId || environmentId !== env.id)
      throw Error('No project folder');
    // A project may have several checkouts with different versions of the marker.
    const scope = createHash('sha256').update(JSON.stringify([hostId, projectId, root])).digest('hex');
    return { root, hostId, scope, key: 'project:v1:' + scope };
  }
  async function build(ws: Awaited<ReturnType<typeof workspace>>, record: z.infer<typeof binding>, signal?: AbortSignal) {
    const { root, hostId, scope } = ws;
    const loc = await bb.sdk.threads.storageLocation({ threadId: record.owner, signal });
    if (loc.hostId !== hostId) throw Error('Storage host changed');
    return host.call('refresh', { ...record, root, storage: loc.storageRootPath, scope }, { hostId, signal });
  }
  async function status({ threadId, environmentId }: z.infer<typeof projectInput>, signal?: AbortSignal): Promise<ProjectState> {
    try {
      const ws = await workspace(threadId, signal, environmentId);
      const pointer = await host.call('inspect', { root: ws.root }, { hostId: ws.hostId, signal });
      if (pointer.status !== 'linked' && pointer.status !== 'missing') return pointer;
      const stored = await bb.storage.kv.get(ws.key);
      if (!stored) return { status: pointer.status === 'linked' ? 'unlinked' : 'missing' };
      const record = binding.parse(stored);
      if (record.local ? pointer.status !== 'missing' :
          pointer.status !== 'linked' || pointer.link !== record.link) return { status: 'mismatch' };
      return await build(ws, record, signal);
    } catch {
      return { status: 'unavailable' };
    }
  }

  // This is a user action, never a side effect of discovery or a retry loop.
  const sending = new Set<string>();
  async function request(args: z.infer<typeof requestInput>, signal: AbortSignal) {
    const { threadId, intent } = args;
    if (sending.has(threadId)) return { sent: false };
    sending.add(threadId);
    try {
      const current = await status(args, signal);
      if (signal.aborted || (intent === 'initialize' ? current.status !== 'missing' :
          current.status !== 'unlinked' && current.status !== 'mismatch')) return { sent: false };
      const result = await bb.sdk.threads.send({
        threadId, mode: 'queue-if-active',
        input: [{ type: 'text', text: prompts[intent], mentions: [] }],
      });
      return { sent: result.ok };
    } catch {
      return { sent: false };
    } finally {
      sending.delete(threadId);
    }
  }

  const changing = new Set<string>();
  const busy = { exitCode: 1, stderr: 'A connection change is already in progress.' };
  const connect = cliCommand({
    summary: 'Connect an approved local memory checkout to this BB project folder',
    options: {
      folder: { type: 'string', description: 'Absolute path to the approved Markdown checkout' },
      local: { type: 'boolean', description: 'Connect without a .meatmap file. Requires --repository and --branch' },
      repository: { type: 'string', description: 'For --local only, https://github.com/OWNER/REPOSITORY' },
      branch: { type: 'string', description: 'Exact approved branch for --local' },
      standalone: { type: 'boolean', description: 'With --local, read the standalone map in docs/index.html at HEAD' },
      okf: { type: 'boolean', description: 'With --local, read the OKF pages named in map.json at HEAD' },
      history: { type: 'string', description: 'Include 1 to 30 approved private revisions (default current only)' },
    },
    async run({ options }, ctx) {
      const fail = (stderr: string) => ({ exitCode: 1, stderr });
      if (!ctx.threadId || !options.folder) return fail('Run in the project thread with --folder ABSOLUTE_PATH.');
      if (options.standalone && (!options.local || options.history !== undefined))
        return fail('Use --standalone with --local and without --history.');
      if (options.okf && (!options.local || options.standalone || options.history !== undefined))
        return fail('Use --okf with --local and without --standalone or --history.');
      if (options.history !== undefined && !/^([1-9]|[12][0-9]|30)$/.test(options.history))
        return fail('Choose 1 to 30 revisions or omit --history.');
      let localLink: string | undefined;
      if (options.local) {
        try {
          localLink = checkoutDigest(options.repository ?? '', options.branch ?? '');
        } catch {
          return fail('Use --local with --repository https://github.com/OWNER/REPOSITORY and --branch BRANCH.');
        }
      } else if (options.repository !== undefined || options.branch !== undefined) {
        return fail('Use --repository and --branch only with --local.');
      }
      let key: string | undefined;
      try {
        const ws = await workspace(ctx.threadId, ctx.signal);
        if (changing.has(ws.key)) return busy;
        changing.add(ws.key);
        key = ws.key;
        const previous = await bb.storage.kv.get(ws.key);
        if (previous && (localLink || binding.parse(previous).local))
          return fail('This folder already has a connection. Check it before disconnecting.');
        const point = await host.call('inspect', { root: ws.root }, { hostId: ws.hostId, signal: ctx.signal });
        if (localLink && point.status !== 'missing') return fail('Local mode needs a project folder without .meatmap.');
        const link = localLink ?? (point.status === 'linked' ? point.link : undefined);
        if (!link) return fail('Check .meatmap in the project folder or use an approved --local connection.');
        const record = binding.parse({
          owner: ctx.threadId, folder: options.folder, link, history: Number(options.history || 0),
          ...(localLink && { local: true }),
          ...(options.standalone && { standalone: true }),
          ...(options.okf && { okf: true }),
        });
        const result = await build(ws, record, ctx.signal);
        if (result.status !== 'ready') return fail(result.status === 'mismatch'
          ? 'Check the absolute checkout path, origin, branch and initial commit.'
          : options.standalone ? 'Check the committed standalone Meat Map export in docs/index.html.'
          : options.okf ? 'Check map.json and its pages at HEAD, and Python 3 with PyYAML on this machine.'
          : 'Check the document project and its BB index. Try the current version without --history.');
        if (ctx.signal?.aborted) return fail('Connection cancelled.');
        await bb.storage.kv.set(ws.key, record);
        return { exitCode: 0, stdout: 'Connected. Open Meat Map in the thread panel.\n' };
      } catch {
        return fail('Could not connect the checkout in this BB environment.');
      } finally {
        if (key) changing.delete(key);
      }
    },
  });
  const disconnect = cliCommand({
    summary: 'Forget the project folder connection on this host, keeping all files',
    async run(_args, ctx) {
      try {
        if (!ctx.threadId) throw Error('No thread');
        const ws = await workspace(ctx.threadId, ctx.signal);
        if (changing.has(ws.key)) return busy;
        changing.add(ws.key);
        try {
          await bb.storage.kv.delete(ws.key);
        } finally {
          changing.delete(ws.key);
        }
        return { exitCode: 0, stdout: 'Disconnected. No files were removed.\n' };
      } catch {
        return { exitCode: 1, stderr: 'Could not disconnect the current project folder.' };
      }
    },
  });
  // Check the existing connection even on direct article and search requests.
  // Never follow a grant into another checkout after a reconnect or a move.
  async function matches(input: z.infer<typeof projectInput>, ref: string, link: string, signal?: AbortSignal) {
    const ws = await workspace(input.threadId, signal, input.environmentId);
    const record = binding.parse(await bb.storage.kv.get(ws.key));
    return record.owner === input.threadId && record.link === link &&
      await host.call('matches', { ...record, root: ws.root, ref }, { hostId: ws.hostId, signal });
  }
  return { status, request, connect, disconnect, matches };
}
