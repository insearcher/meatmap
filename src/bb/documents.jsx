import React, { useEffect, useMemo, useState } from 'react';
import { bodyOf, DocumentReader } from '../documents.jsx';
import { readArticle } from '../article.jsx';
import { fileLink } from '../map-link.js';
import { articleTarget, previewArticle, previewFile, requestArticle, requestPicture } from './bridge.mjs';
import { GitBindings, GitReport, summarizeGit } from './git.jsx';
import { OkfLinks } from './okf-links.jsx';
import { Recap, recapTitle } from './recap.jsx';
import { recapIndex } from './recap.js';
import { Receipt } from './traces.jsx';

// Keep the article out of React Flow and load only on explicit navigation.
// Each request gets a private reply channel. Leaving a topic releases its
// text and disconnects late replies, including a previous visit to this id.
function useArticle(model, frame, n, opened) {
  const lazy = model.storage === 'bb';
  const [attempt, retry] = useState(0);
  const [reply, setReply] = useState(null);
  const target = useMemo(
    () =>
      lazy && opened ? articleTarget(model.frames, frame, n) : null,
    [lazy, opened, model, frame, n, attempt],
  );
  useEffect(() => {
    setReply(null);
    if (!target) return;
    return requestArticle(target, n.title, (result) => setReply({ target, ...result }));
  }, [target, n.title]);
  const response = target && reply?.target === target ? reply : null;
  const body = lazy ? response?.body : bodyOf(model, n);
  const article = useMemo(() => (body ? readArticle(body, n) : null), [body, n]);
  if (article) return article;
  if (!target) return { outline: [] };
  if (!response) return { pending: true, outline: [], content: <p role="status">Loading {n.title}…</p> };
  return {
    outline: [],
    content: (
      <div role="alert">
        <p>
          {response.status === 'stale'
            ? 'This edition is no longer in the map. Refresh the map to see available editions.'
            : 'This document could not be loaded. The map is still available.'}
        </p>
        <button className="checkNote" onClick={() => retry((v) => v + 1)}>
          Try again
        </button>
      </div>
    ),
  };
}

// Files of the commit behind this map. The index lists every path that the
// text can open.
function linkedFile(map, frame, href) {
  const file = fileLink(href, map.files);
  if (!file) return null;
  const at = (path) => ({ project: map.key, frame, path });
  return {
    ...file,
    open: (path) => previewFile(at(path)),
    picture: !file.inside && /\.(?:jpe?g|png|webp|gif)$/i.test(file.path) &&
      ((receive) => requestPicture(at(file.path), receive)),
  };
}

const flag = (name) => document.documentElement.hasAttribute('data-mm-' + name);
const git = { summarize: summarizeGit, Report: GitReport, Bindings: GitBindings };

export function BBDocuments({ model, searchIds }) {
  const [{ sha, frame, focus, read }, select] = useState({ focus: null });
  const lazy = model.storage === 'bb';
  const okf = flag('okf') && !!model.okf;
  const host = useMemo(() => {
    const files = lazy && flag('file-preview');
    return {
      lazy, useArticle, git, Address: Receipt,
      searchIds: lazy ? searchIds : undefined,
      Links: okf ? OkfLinks : undefined,
      panel: lazy && flag('panel') ? {
        View: Recap, title: recapTitle, index: (model, frame, slice) => recapIndex(model, frame, slice, okf),
      } : undefined,
      preview: files ? (frames, frame, n) => previewArticle(articleTarget(frames, frame, n)) : undefined,
      file: files ? linkedFile : undefined,
    };
  }, [lazy, okf, searchIds]);
  const changeFrame = ({ frame, ...next }) => select({
    ...next, frame: frame === model.start ? null : frame,
    sha: frame === model.start ? null : model.frames[frame]?.sha,
  });
  const pinned = sha ? model.frames.findIndex((f) => f.sha === sha) : frame ?? -1;
  const index = pinned >= 0 ? pinned : model.start;
  return (
    <DocumentReader key={model.frames[index].key + ':' + (pinned >= 0 ? sha || frame : 'current')}
      model={model} frame={index} focus={focus} read={read} changeFrame={changeFrame} host={host} />
  );
}
