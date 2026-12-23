import { id } from '../core/fields.mjs';

// A fragment describes a reading destination, not a document edition. Keep
// heading links stable across edits to the paragraphs that precede them.
export function sectionLinks(outline) {
  const seen = new Set();
  return outline.map((item) => {
    const stem = item.title.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '') || 'section';
    let key = stem;
    for (let i = 2; seen.has(key); i++) key = stem + '-' + i;
    seen.add(key);
    return { ...item, key };
  });
}

export function mapFragment(kind, key, question, section) {
  const params = new URLSearchParams();
  if (section) params.set('section', section);
  if (question && kind !== 'question') params.set('question', question);
  return '#' + kind + '/' + key + '/' + (params.size ? '?' + params : '');
}

// A preview URL may contain a private path or a temporary access token.
export function shareAddress(href, fragment, embedded) {
  const url = new URL(href);
  if (embedded || !['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    return fragment;
  return url.origin + url.pathname + fragment;
}

export function parseMapLink(hash) {
  if (!hash) return { kind: 'home' };
  const match = /^#(article|topic|question)\/([^/?#]+)\/?(?:\?([^#]+))?$/.exec(hash);
  if (!match || !id(match[2])) return null;
  const [, kind, key, query] = match;
  const params = new URLSearchParams(query);
  for (const k of params.keys()) {
    if (k !== 'question' && k !== 'section' || params.getAll(k).length !== 1 || !params.get(k)) return null;
  }
  const question = params.get('question');
  const section = params.get('section');
  if (question && (kind === 'question' || !id(question)) || section && kind !== 'article') return null;
  return { kind, key, question: kind === 'question' ? key : question, section };
}

// A question can span multiple branches. Fit the shared topic when one
// exists, otherwise highlight its articles on the full map.
export function questionTopic(tree, members) {
  const paths = members.map(key => tree.entries.get(key)?.parents ?? []);
  return paths[0]?.findLast((key, i) => paths.every(path => path[i] === key));
}

// These are the two published, guided examples. A link always takes priority.
// Preserve the author's own starting view for other maps and older exports.
export function openingLink(map, hash) {
  if (hash) return { hash };
  const path = map.paths?.[0];
  const history = map.key === 'meat-map-story' && path?.id === 'two-checks';
  const review = map.key === 'openspec-codex' && path?.id === 'codex';
  if (!history && !review) return null;
  const first = path.members[0];
  if (!first || !map.nodes.some(n => n.id === first)) return null;
  return { hash: mapFragment('article', first, path.id), overview: history };
}
