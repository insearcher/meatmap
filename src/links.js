// Relative targets, arbitrary schemes and credentials are not rendered as navigable links.
// The reader resolves addresses of other articles itself, see articleTarget in map-link.js.
export function sourceLink(href) {
  if (typeof href !== 'string' || !/^https?:\/\//i.test(href) || /[\u0000-\u0020\\]/.test(href)) return null;
  try {
    const url = new URL(href);
    return url.username || url.password ? null : url.href;
  } catch {
    return null;
  }
}
