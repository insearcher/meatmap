// The host owns the files. A viewer can request an exact snapshot and article,
// never a path, a replacement transport or another thread.
export function articleTarget(frames, frame, { id, revision, article }) {
  return { project: frames[frame].key, frame, id, revision, article };
}

export function previewArticle({ project, frame, id, revision, article }) {
  window.parent.postMessage({ type: 'mm.preview', project, frame, id, revision, article }, '*');
}

// Each request owns its reply port. Leaving an article cancels it silently.
// Aborting a search settles its promise even when the host never replies.
function request(message, receive, signal) {
  const { port1, port2 } = new MessageChannel();
  const fail = () => finish(null);
  const timer = setTimeout(fail, 15000);
  let open = true;
  function dispose() {
    open = false;
    clearTimeout(timer);
    signal?.removeEventListener('abort', fail);
    port1.onmessage = port1.onmessageerror = null;
    port1.close();
  }
  function finish(data) {
    if (!open) return;
    dispose();
    receive(data);
  }
  port1.onmessage = ({ data }) => finish(data);
  port1.onmessageerror = fail;
  signal?.addEventListener('abort', fail, { once: true });
  try {
    window.parent.postMessage(message, '*', [port2]);
  } catch {
    port2.close();
    fail();
  }
  return dispose;
}

export function requestArticle({ project, frame, id, revision, article }, title, receive) {
  if (!document.documentElement.hasAttribute('data-mm-bb') || typeof MessageChannel === 'undefined') {
    receive({ status: 'unavailable' });
    return;
  }
  return request({ type: 'mm.document', project, frame, id, revision, article }, (data) => {
    if (data?.status === 'ready' && typeof data.body === 'string' && data.body.startsWith('# ' + title + '\n'))
      receive({ body: data.body });
    else receive({ status: data?.status === 'stale' ? 'stale' : 'unavailable' });
  });
}

// Files of the same commit that a page links to. The index lists the paths.
export function previewFile(target) {
  window.parent.postMessage({ type: 'mm.file', ...target }, '*');
}

export function requestPicture(target, receive) {
  if (typeof MessageChannel === 'undefined') return receive(null);
  return request({ type: 'mm.picture', ...target }, (data) => receive(
    data?.status === 'ready' && /^image\/(?:jpeg|png|webp|gif)$/.test(data.type) && typeof data.data === 'string'
      ? 'data:' + data.type + ';base64,' + data.data : null));
}

export function searchBB({ project, frame, step, query, signal }) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    request({ type: 'mm.search', project, frame, step, query }, (data) => {
      if (data?.status === 'ready' && Array.isArray(data.ids)) resolve(data.ids);
      else reject(Error('Document search unavailable'));
    }, signal);
  });
}

const embedded = () => window.parent !== window && typeof MessageChannel !== 'undefined';

export function searchProvider() {
  if (embedded() && document.documentElement.hasAttribute('data-mm-search')) return searchBB;
}

// Only the fixed panel can supply a replacement index through the original
// reply channel. Keep the current map on a broken or unrelated message.
export function subscribePanel(model, render, say = () => {}) {
  if (!embedded() || model.storage !== 'bb' || !document.documentElement.hasAttribute('data-mm-panel')) return;
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = ({ data }) => {
    if (data && typeof data === 'object' && 'note' in data) {
      const { text, title } = data.note ?? {};
      return say(typeof text === 'string' && typeof title === 'string' ? { text, title } : null);
    }
    let next;
    try {
      next = JSON.parse(data);
    } catch {
      return;
    }
    if (next?.version === 4 && next.storage === 'bb' && next.format === 'documents' && next.frames?.length)
      render(next);
  };
  try {
    window.parent.postMessage({ type: 'mm.live' }, '*', [port2]);
  } catch {
    port1.close();
    port2.close();
    return;
  }
  window.addEventListener('pagehide', () => port1.close(), { once: true });
}
