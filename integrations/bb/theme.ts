// Only resolved presentation tokens cross the sandbox boundary. Theme changes
// never replace the iframe, its document channel or the current selection.
export const themeKeys = [
  'background', 'foreground', 'muted-foreground', 'subtle-foreground', 'card',
  'popover', 'border', 'input', 'ring', 'state-hover', 'state-active',
  'surface-recessed-solid', 'surface-raised-solid', 'radius', 'font-sans', 'font-mono',
  'text-xs', 'text-sm', 'timeline-accent', 'success-foreground', 'warning-text',
];

export function connectTheme(frame: HTMLIFrameElement) {
  let port: MessagePort | undefined;
  const root = document.documentElement;
  const mode = window.matchMedia?.('(prefers-color-scheme: dark)');
  const touch = window.matchMedia?.('(pointer: coarse)');
  // BB changes its text scale at this breakpoint. Avoid sampling the entire
  // document for every pixel of a panel drag.
  const media = [mode, touch, window.matchMedia?.('(max-width: 767px)')];
  let last = '';
  const update = () => {
    if (!port) return;
    const style = getComputedStyle(frame);
    const values = themeKeys.map(key => {
      const value = style.getPropertyValue('--' + key).trim();
      if (!value || value.length > 512 || /[;{}<>\\]|(?:url|var|attr)\s*\(/i.test(value)) return '';
      return value;
    });
    const scheme = getComputedStyle(root).colorScheme;
    const theme = {
      values,
      touch: !!touch?.matches,
      scheme: scheme === 'dark' || scheme === 'light' ? scheme : mode?.matches ? 'dark' : 'light',
    };
    const key = JSON.stringify(theme);
    if (key === last) return;
    last = key;
    port.postMessage(theme);
  };
  const observer = new MutationObserver(update);
  const onMessage = (event: MessageEvent) => {
    if (!event.source || event.source !== frame.contentWindow || event.origin !== 'null' ||
        event.data?.type !== 'mm.theme' || event.ports?.length !== 1) return;
    port?.close();
    port = event.ports[0];
    last = '';
    observer.observe(root, { attributes: true });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    for (const query of media) query?.addEventListener('change', update);
    update();
  };
  window.addEventListener('message', onMessage);
  return () => {
    window.removeEventListener('message', onMessage);
    for (const query of media) query?.removeEventListener('change', update);
    observer.disconnect();
    port?.close();
  };
}
