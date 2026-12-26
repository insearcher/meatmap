import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  definePluginApp,
  useBbNavigate,
  useRealtime,
  useRpc,
  type ExperimentalThreadActionTabProps,
  type ExperimentalThreadTabProps,
} from '@get-bb/plugin-sdk/app';
import type { rpcContract, Result } from './server';
import type { ProjectState } from './project-contract';
import { demo, frameHtml, eventFor } from './frame';
import { Button, EmptyState } from './ui';
import { connectTheme } from './theme';
import { articlePath, request, sources, channel } from './snapshot';
import { forgetMap, savedMap, saveMap, type SavedMap } from './saved-map';

const tab = { id: 'meatmap', context: { kind: 'thread' }, availability: 'action' } as const;
const demoData: Result = { status: 'ready', snapshot: demo, edited: null };
const messages = {
  unavailable: 'No map yet, or the host is unavailable.',
  invalid: 'This file is not a valid Meat Map.',
  large: 'This map exceeds 5 MiB. Include fewer snapshots.',
};

type Note = { text: string; title: string } | null;
function MapFrame({ snapshot, threadId, file = '', panel = false, okf, note = null }: {
  snapshot: string; threadId: string; file?: string; panel?: boolean; note?: Note;
  okf?: { environmentId: string; stamp: string };
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const rpc = useRpc<typeof rpcContract>();
  const [height, resize] = useState(780);
  const [error, setError] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const navigate = useBbNavigate();
  const refs = useMemo(() => sources(snapshot), [snapshot]);
  const index = useMemo(() => (okf || file.endsWith('.json') ? JSON.parse(snapshot) : null), [file, snapshot, okf]);
  const filePreview = !okf && !!index && typeof navigate.experimental_openFilePreview === 'function';
  // Keep the live canvas mounted. Only the original sandbox receives updates
  // through its private port. No document text is included in the live index.
  const initial = useRef(snapshot);
  const start = panel ? initial.current : snapshot;
  const document = useMemo(() => frameHtml(start, filePreview, panel, !!okf), [start, filePreview, panel, okf]);
  useLayoutEffect(() => {
    if (frame.current) return connectTheme(frame.current);
  }, [document, error]);
  const updates = useRef<MessagePort | null>(null);
  useLayoutEffect(() => () => { updates.current?.close(); updates.current = null; }, []);
  useLayoutEffect(() => { updates.current?.postMessage(snapshot); }, [snapshot]);
  // The reader shows a short note beside the title of the map.
  const said = useRef(note);
  useLayoutEffect(() => { said.current = note; updates.current?.postMessage({ note }); }, [note]);
  useLayoutEffect(() => {
    setError(false);
    setPreviewError('');
    let latest = 0;
    let active = true;
    let stamp: Promise<string> | undefined;
    const listen = (e: MessageEvent) => {
      if (panel && e.source && e.source === frame.current?.contentWindow && e.origin === 'null' &&
          e.data?.type === 'mm.live' && e.ports?.length === 1) {
        updates.current?.close();
        updates.current = e.ports[0];
        if (snapshot !== start) updates.current.postMessage(snapshot);
        if (said.current) updates.current.postMessage({ note: said.current });
        return;
      }
      const action = eventFor(e, frame.current?.contentWindow, refs, index, okf && index.okf.history);
      if (!action) return;
      if (action.failed) setError(true);
      else if (action.height) resize(action.height);
      else if (action.threadId) navigate.toThread(action.threadId, { messageSeq: action.messageSeq });
      else if (action.url) navigate.openUrl(action.url);
      else if (action.preview && filePreview) {
        const key = action.preview;
        const ticket = ++latest;
        const current = () => ticket === latest && frame.current?.contentWindow === e.source;
        setPreviewError('');
        rpc.call('checkDocument', { threadId, file, ...key }).then(({ status }) => {
          if (!current()) return;
          if (status === 'stale') {
            setPreviewError('This edition is no longer in the map. Refresh the map to see available editions.');
          } else if (status !== 'ready') {
            setPreviewError('This document could not be verified. Select it again to retry.');
          } else if (!navigate.experimental_openFilePreview({
            target: { kind: 'thread-storage', threadId, path: articlePath(file, key.article) },
            location: null,
          })) {
            setPreviewError('BB could not open this document. Select it again to retry.');
          }
        }).catch(() => {
          if (current()) setPreviewError('This document is unavailable. Select it again to retry.');
        });
      } else if (action.linked && filePreview) {
        const ticket = ++latest;
        const current = () => ticket === latest && frame.current?.contentWindow === e.source;
        setPreviewError('');
        rpc.call('checkFile', { threadId, file, ...action.linked }).then((result) => {
          if (!current()) return;
          if (result.status === 'stale') {
            setPreviewError('This file is no longer in the map. Refresh the map to see the current links.');
          } else if (result.status !== 'ready') {
            setPreviewError('This file could not be verified. Select it again to retry.');
          } else if (!navigate.experimental_openFilePreview({
            target: { kind: 'thread-storage', threadId, path: result.target }, location: null,
          })) {
            setPreviewError('BB could not open this file. Select it again to retry.');
          }
        }).catch(() => {
          if (current()) setPreviewError('This file is unavailable. Select it again to retry.');
        });
      } else if (action.picture) {
        const { picture, port } = action;
        const child = e.source;
        rpc.call('readPicture', { threadId, file, ...picture })
          .catch(() => ({ status: 'unavailable' }))
          .then((result) => { if (active && frame.current?.contentWindow === child) port.postMessage(result); })
          .finally(() => port.close());
      } else if (action.search && index) {
        const { search, port } = action;
        // Bind the reply to the exact index displayed, including live edits
        // with the same project, frame number and document IDs.
        const send = (result: unknown) => {
          if (active && frame.current?.contentWindow === e.source) port.postMessage(result);
        };
        (async () => {
          if (okf) return send(await rpc.call('okfSearch', { threadId, ...okf, ...search }));
          stamp ??= crypto.subtle.digest('SHA-256', new TextEncoder().encode(snapshot))
            .then((buffer) => Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join(''));
          send(await rpc.call('searchDocuments', { threadId, file, ...search, stamp: await stamp }));
        })().catch(() => send({ status: 'unavailable' })).finally(() => port.close());
      } else if (action.key) {
        // The reply port belongs to the calling document, even across iframe
        // navigations. A replacement frame cannot receive an in-flight reply.
        const { key, port } = action;
        const child = e.source;
        const reply = okf ? rpc.call('okfDocument', { threadId, ...okf, ...key, frame: 0 }) :
          rpc.call('readDocument', { threadId, file, ...key });
        reply.then(
            (result) => {
              if (active && frame.current?.contentWindow === child) port.postMessage(result);
            },
            () => {
              if (active && frame.current?.contentWindow === child) port.postMessage({ status: 'unavailable' });
            },
          )
          .finally(() => port.close());
      }
    };
    window.addEventListener('message', listen);
    return () => {
      latest++;
      active = false;
      window.removeEventListener('message', listen);
    };
  }, [navigate, refs, rpc, index, threadId, file, filePreview, panel, snapshot, start, okf]);
  return error ? (
    <p role="alert">Check the map data and refresh the snapshot.</p>
  ) : (
    <>
      <iframe
        title="Meat Map"
        ref={frame}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        srcDoc={document}
        style={{ display: 'block', width: '100%', height: panel ? '100%' : height, minHeight: 0, border: 0, colorScheme: 'inherit' }}
      />
      {previewError && <p role="alert">{previewError}</p>}
    </>
  );
}

function MapReader({
  threadId,
  file,
  example,
}: {
  threadId: string;
  file: string;
  example: boolean;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const [preview, setPreview] = useState(example);
  const [value, setValue] = useState<Result | null>(null);
  const [version, refresh] = useState(0);
  useEffect(() => {
    if (preview) return;
    let active = true;
    setValue(null);
    rpc.call('readMap', { threadId, file }).then(
      (v) => {
        if (active) setValue(v);
      },
      () => {
        if (active) setValue({ status: 'unavailable' });
      },
    );
    return () => {
      active = false;
    };
  }, [rpc, threadId, file, version, preview]);
  useRealtime(channel, (event) => {
    if (
      !preview &&
      typeof event === 'object' &&
      event &&
      'threadId' in event &&
      'file' in event &&
      event.threadId === threadId &&
      event.file === file
    )
      refresh((x) => x + 1);
  });
  const result = preview ? demoData : value;
  const documents = useMemo(
    () => result?.status === 'ready' && JSON.parse(result.snapshot).format === 'documents',
    [result],
  );
  const stamp =
    result?.status === 'ready' && result.edited
      ? new Date(result.edited).toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short' })
      : '';
  return (
    <section
      aria-label="Meat Map"
      className="flex min-w-0 w-full flex-col gap-2 text-sm text-foreground wrap-anywhere p-3"
    >
      <div className={'flex flex-wrap items-center gap-1' + (documents ? ' order-last justify-end' : '')}>
        {!documents && (
          <span className="mr-auto text-xs text-muted-foreground">
            {preview ? 'Example map' : stamp ? 'Snapshot · ' + stamp : 'Thread map'}
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
          {!preview && (
            <Button
              icon="ArrowReloadHorizontal"
              title={documents && stamp ? 'Snapshot · ' + stamp : undefined}
              onClick={() => refresh((x) => x + 1)}
            >
              Refresh
            </Button>
          )}
          {preview && !example && (
            <Button icon="ArrowLeft" onClick={() => setPreview(false)}>
              Back to thread map
            </Button>
          )}
        </div>
      </div>
      {!result ? (
        <p role="status">Loading map…</p>
      ) : result.status === 'ready' ? (
        <MapFrame snapshot={result.snapshot} threadId={threadId} file={file} />
      ) : (
        <EmptyState title={messages[result.status]} message={'Ask the agent to build a map in this thread at ' + file + '.'}>
          <Button variant="outline" onClick={() => setPreview(true)}>
            Open demo
          </Button>
        </EmptyState>
      )}
    </section>
  );
}
function Panel({ threadId, params }: ExperimentalThreadActionTabProps) {
  const result = request(params);
  if (!result) return <p role="alert">Choose a Meat Map snapshot from the reports folder for this thread.</p>;
  return (
    <MapReader
      key={threadId + ':' + result.file + ':' + result.demo}
      file={result.file}
      example={result.demo}
      threadId={threadId}
    />
  );
}
const explanations = {
  missing: "Agents scale. Meat doesn't.",
  unlinked: 'This project has a .meatmap link. Connect its memory on this machine.',
  mismatch: 'The link, repository or branch changed. Check the connection before continuing.',
  invalid: 'Check the version, repository and branch in .meatmap.',
  unavailable: 'The project folder is unavailable. Reconnect this environment to try again.',
  broken: 'The latest documents could not be loaded. Check the project and its links.',
  cycle: 'Cannot display the map because its input dependencies form a cycle.',
};
// A quick check needs no note.
const patience = 600;
const waiting = { text: 'Updating…', title: 'This is the last map saved in this browser. A newer one replaces it in place.' };
function lost(at: number) {
  const day = new Date(at).toDateString() === new Date().toDateString() ? {} : { day: 'numeric', month: 'short' } as const;
  const time = new Date(at).toLocaleString('en-GB', { ...day, hour: '2-digit', minute: '2-digit' });
  return { text: 'Saved ' + time, title: 'The project folder is unavailable. This is the last map saved in this browser.' };
}
type Display = { status: 'okf'; stamp: string; snapshot: string } | { status: 'cycle' } |
  Exclude<ProjectState, { status: 'ready' }> |
  (Extract<ProjectState, { status: 'ready' }> & { snapshot: string });

function ProjectMap({ threadId, environmentId }: { threadId: string; environmentId: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const root = useRef<HTMLElement>(null);
  const [view, setView] = useState<Display | null>(null);
  const [looking, setLooking] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [sending, setSending] = useState<'idle' | 'pending' | 'sent' | 'error'>('idle');

  useEffect(() => {
    let disposed = false, running = false, visible = true;
    let timer: ReturnType<typeof setTimeout>;
    let previous: Display | null = null;
    let kept: SavedMap | null = null;
    let slow: ReturnType<typeof setTimeout>;
    const show = (next: Display) => {
      if (disposed || (next.status !== 'ready' && next.status !== 'okf' && previous?.status === next.status)) return;
      if (next.status !== previous?.status) setSending('idle');
      previous = next;
      setView(next);
    };
    const settle = (next: Note = null) => {
      clearTimeout(slow);
      if (!disposed) setNote((now) => now?.text === next?.text ? now : next);
    };
    // Keep the time of the last successful check, but do not rewrite the map every few seconds.
    const save = (map: SavedMap) => { kept = map; void saveMap(environmentId, map); };
    // A lost connection leaves the last map on screen. Any other answer about the project replaces it.
    const fail = (state: Display) => {
      if (state.status === 'unavailable' && previous?.status === 'ready' && kept) return settle(lost(kept.at));
      settle();
      kept = null;
      if (state.status !== 'unavailable') void forgetMap(environmentId);
      show(state);
    };
    void savedMap(environmentId).then((found) => {
      const offline = previous?.status === 'unavailable';
      if (disposed || (previous && !offline)) return;
      if (!found) return setLooking(true);
      kept = found;
      show({ ...found, status: 'ready' });
      if (offline) settle(lost(found.at));
      else slow = setTimeout(() => setNote(waiting), patience);
    });
    const check = async () => {
      if (disposed || running || !visible || document.visibilityState === 'hidden') return;
      clearTimeout(timer);
      running = true;
      try {
        const state = await rpc.call('projectMap', { threadId, environmentId });
        if (disposed) return;
        if (state.status === 'okf') {
          // An operator approves each edition of this map. Never show an earlier one.
          if (kept) { kept = null; settle(); void forgetMap(environmentId); }
          if (previous?.status === 'okf' && previous.stamp === state.stamp) return;
          const result = await rpc.call('okfIndex', { threadId, environmentId, stamp: state.stamp });
          if (result.status === 'ready' && result.stamp === state.stamp)
            return show({ ...state, snapshot: result.snapshot });
          return fail({ status: 'broken' });
        }
        if (state.status !== 'ready') return fail(state);
        if (previous?.status === 'ready' && previous.owner === state.owner &&
            previous.file === state.file && previous.revision === state.revision) {
          settle();
          if (kept && Date.now() - kept.at > 60000) save({ ...kept, at: Date.now() });
          return;
        }
        const result = await rpc.call('readMap', { threadId: state.owner, file: state.file });
        if (result.status !== 'ready') return fail({ status: 'broken' });
        const { owner, file, revision } = state;
        show({ ...state, snapshot: result.snapshot });
        settle();
        save({ owner, file, revision, snapshot: result.snapshot, at: Date.now() });
      } catch {
        fail({ status: 'unavailable' });
      } finally {
        running = false;
        if (!disposed && visible) timer = setTimeout(check, 4000);
      }
    };
    const observer = typeof IntersectionObserver === 'undefined' ? null :
      new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) void check();
      });
    if (observer && root.current) observer.observe(root.current);
    else void check();
    document.addEventListener('visibilitychange', check);
    return () => {
      disposed = true;
      observer?.disconnect();
      clearTimeout(timer);
      clearTimeout(slow);
      document.removeEventListener('visibilitychange', check);
    };
  }, [threadId, environmentId, rpc]);

  const initialize = view?.status === 'missing';
  const ask = async () => {
    setSending('pending');
    try {
      const result = await rpc.call('requestMap', {
        threadId, environmentId, intent: initialize ? 'initialize' : 'connect',
      });
      setSending(result.sent ? 'sent' : 'error');
    } catch { setSending('error'); }
  };
  return (
    <section ref={root} aria-label="Project map" className="flex h-full min-h-0 w-full flex-col justify-center text-foreground">
      {view?.status === 'okf' ? (
        <MapFrame key={view.stamp} snapshot={view.snapshot} threadId={threadId}
          okf={{ environmentId, stamp: view.stamp }} panel />
      ) : view?.status === 'ready' ? (
        <MapFrame key={view.owner + ':' + view.file} snapshot={view.snapshot}
          threadId={view.owner} file={view.file} note={note} panel />
      ) : (view || looking) && (
        <EmptyState title="Meat Map" message={view ? explanations[view.status] : 'Looking for a project map…'}>
          {(initialize || view?.status === 'unlinked' || view?.status === 'mismatch') &&
            (sending === 'sent' ? <p role="status">Request sent to this thread.</p> : <>
              <Button variant="primary" disabled={sending === 'pending'} onClick={ask}>
                {initialize ? 'Initialize Meat Map' : 'Connect Meat Map'}
              </Button>
              <p className="text-xs leading-5 text-muted-foreground">
                Ask the agent in this thread for a plan. You approve any changes in chat.
              </p>
              {sending === 'error' && <p role="alert">Check the thread before trying again.</p>}
            </>)}
        </EmptyState>
      )}
    </section>
  );
}
function ProjectPanel({ threadId, environment }: ExperimentalThreadTabProps) {
  if (!environment) return <p role="status" className="p-4 text-sm text-muted-foreground">Choose a project folder to use Meat Map.</p>;
  return <ProjectMap key={threadId + ':' + environment.id} threadId={threadId} environmentId={environment.id} />;
}
export default definePluginApp((app) => {
  // Keep previously opened snapshot tabs readable. Only the project tab is fixed.
  app.slots.experimental_tab({ ...tab, title: 'Map snapshot', icon: 'meatmap/branches', layout: 'flush', component: Panel });
  app.slots.experimental_tab({
    id: 'project-map', context: { kind: 'thread' }, availability: 'fixed',
    title: 'Meat Map', icon: 'meatmap/branches', layout: 'flush', component: ProjectPanel,
  });
});
