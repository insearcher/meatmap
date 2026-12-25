import { record, text } from './fields.mjs';

// Keep BB addresses opaque outside BB. The host resolves them only on a
// trusted click and only if the address is in the snapshot's source list.
export const messageRef = /^@thread:(thr_[a-z0-9]{1,64})#msg=([1-9][0-9]{0,12})$/;
const messages = new Set(['prompt', 'reply', 'message']);
const kinds = new Set([...messages, 'meeting', 'transcript', 'document', 'commit', 'link']);

export function materialUrl(ref) {
  if (!text(ref) || /[\s\u0000-\u001f\\]/.test(ref) || !/^https:\/\/[^/]/i.test(ref)) return null;
  try {
    const url = new URL(ref);
    return url.username || url.password ? null : url.href;
  } catch {
    return null;
  }
}

// The first entry is the primary original. Do not fetch, embed or infer
// additional addresses from its label, the article or an older revision.
export function validMaterials(items) {
  if (!Array.isArray(items) || !items.length || items.length > 100) return false;
  const seen = new Set();
  for (const item of items) {
    if (!record(item) || Object.keys(item).length !== 3) return false;
    const { kind, label, ref } = item;
    if (!kinds.has(kind) || !text(label) || /[\r\n]/.test(label) || !text(ref) || seen.has(ref)) return false;
    if (messageRef.test(ref) ? !messages.has(kind) : !materialUrl(ref)) return false;
    seen.add(ref);
  }
  return true;
}
