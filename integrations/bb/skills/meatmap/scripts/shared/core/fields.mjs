// Shared validation for Markdown headers and in-memory graph projections.
export const id = (v) =>
  typeof v === 'string' && /^[a-z][a-z0-9_-]{0,80}$/.test(v) && !Object.hasOwn(Object.prototype, v);
export const text = (v) => typeof v === 'string' && !!v.trim() && !v.includes('\0') && v.isWellFormed();
export const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const unique = (list) => Array.isArray(list) && list.length === new Set(list).size;
export const check = (ok, reason) => {
  if (!ok) throw new Error(reason);
};
export function fields(value, keys) {
  check(record(value) && Object.keys(value).every((key) => keys.includes(key)), 'Unknown or invalid field');
}
