import { norm } from './model.mjs';

export const queryLimit = 160;

// Only text that the Markdown reader displays is searchable. In particular,
// a link's destination, HTML comments and reference definitions are not text.
export function articleText(tokens) {
  const inline = (t) => t.tokens ? articleText(t.tokens) : t.text || '';
  return tokens.map((t) => {
    switch (t.type) {
      case 'text':
      case 'escape':
      case 'strong':
      case 'em':
      case 'del':
      case 'link':
        return inline(t);
      case 'heading':
      case 'paragraph':
      case 'blockquote':
        return inline(t) + '\n';
      case 'image':
      case 'codespan':
        return t.text;
      case 'code':
        return t.text + '\n';
      case 'list':
        return t.items.map(inline).join('\n') + '\n';
      case 'table':
        return [t.header, ...t.rows].flatMap((cells) => cells.map(inline)).join('\n') + '\n';
      case 'br':
      case 'hr':
      case 'space':
        return '\n';
      default:
        return '';
    }
  }).join('');
}

// The slice is already limited to the current frame and reconstructed stage.
// Keep its cache local. Never enumerate a shared article table or read past
// frames to find more matches for the same document ID.
export function documentSearch(model, slice, lexer) {
  const labels = new Map(slice.docs.map((d) => [d.id, new Set([d.short, d.tiny])]));
  for (const view of slice.views) {
    if (!view) continue;
    for (const cell of view.ns) labels.get(cell.id)?.add(cell.short).add(cell.tiny);
  }
  const rows = slice.docs.map((doc) => ({
    doc,
    title: norm(doc.title),
    id: norm(doc.id),
    labels: [...labels.get(doc.id)].filter(Boolean).map((text) => ({ text, value: norm(text) })),
  }));
  const bodies = new Map();
  function body(doc) {
    if (model.storage === 'bb') return '';
    if (!bodies.has(doc.id)) {
      const md = model.version === 4 ? model.articles?.[doc.article] : doc.body;
      bodies.set(doc.id, md ? norm(articleText(lexer(md))) : '');
    }
    return bodies.get(doc.id);
  }

  // A blank query means "show the existing list", distinct from zero hits.
  // Match document IDs once, even when a group cover and its own article
  // have different captions or a host returns repeated or out-of-scope IDs.
  function find(query, extraIds = []) {
    const raw = query.slice(0, queryLimit).trim();
    if (!raw) return null;
    const term = norm(raw);
    if (!term) return [];
    const extra = new Set(extraIds);
    const requestedNumber = /^\d+$/.test(term) ? Number(term) : null;
    const hits = [];
    for (const { doc, title, labels, id } of rows) {
      const caption = labels.find((label) => label.value.includes(term));
      if (requestedNumber === doc.no || title.includes(term)) hits.push({ doc, rank: 0 });
      else if (caption) hits.push({ doc, rank: 1, caption: caption.text });
      else if (id.includes(term)) hits.push({ doc, rank: 2, caption: doc.id });
      else if (extra.has(doc.id) || body(doc).includes(term)) hits.push({ doc, rank: 3, inText: true });
    }
    return hits.sort((a, b) => a.rank - b.rank);
  }

  // The reader can fill this cache in short, cancellable batches on the
  // first search. Synchronous clients can call find directly.
  function* indexBodies() {
    if (model.storage === 'bb' || bodies.size === rows.length) return;
    for (const { doc } of rows) {
      body(doc);
      yield doc.id;
    }
  }
  return { find, indexBodies };
}
