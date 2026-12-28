// Bundle one offline reader page. The standalone viewer and the BB plugin
// share this build, its fonts, icon and content policy.
import { execFileSync } from 'node:child_process';
import { readFileSync as read } from 'node:fs';
import { graphData } from '../cli/html.mjs';
import { credits } from './credits.mjs';

const esbuild = args => execFileSync('esbuild', args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
const escapeScript = text => text.replace(/<\/script/gi, '<\\/script');
// The plugin folder has packages of its own. Always bundle the locked ones.
const packages = ['react', 'react-dom', 'lucide-react', 'marked/lib/marked.esm.js']
  .map(path => '--alias:' + path.split('/')[0] + '=./node_modules/' + path);

export const sharedStyles = ['src/viewer.css', 'src/documents.css', 'src/controls.css', 'src/map-outline.css',
  'src/mobile-sheet.css', 'src/rails.css', 'src/reading.css', 'src/goals.css', 'src/branches.css', 'src/stories.css'];

// Run from the repository root.
export function readerPage({ entry, styles = sharedStyles, generator, data }) {
  if (esbuild(['--version']).trim() !== '0.28.2') throw Error('Expected esbuild 0.28.2 on PATH');
  const license = credits();
  const distribution = ['LICENSE', 'NOTICE.md'].map(f => read(f, 'utf8')).join('\n');
  const code = esbuild([
    entry, '--bundle', '--minify', '--platform=browser', '--target=es2020', '--format=iife',
    '--charset=utf8', '--legal-comments=inline', '--loader:.svg=text', '--define:process.env.NODE_ENV="production"',
    '--alias:@xyflow/react=./node_modules/@xyflow/react/dist/umd/index.js', ...packages,
  ]);
  const inter = 'node_modules/@fontsource-variable/inter/';
  const ranges = JSON.parse(read(inter + 'unicode.json', 'utf8'));
  const fonts = ['latin', 'cyrillic'].map(subset => {
    const font = read(inter + 'files/inter-' + subset + '-wght-normal.woff2', 'base64');
    return '@font-face{font-family:"Inter Variable";font-weight:100 900;font-display:swap;unicode-range:' +
      ranges[subset] + ';src:url(data:font/woff2;base64,' + font + ') format("woff2")}';
  });
  const css = ['node_modules/@xyflow/react/dist/style.css', ...styles].map(f => read(f, 'utf8'));
  const html = [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="referrer" content="no-referrer">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'">',
    generator, '<title>Meat Map</title>',
    '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(read('brand/mm-icon.svg', 'utf8')) + '">',
    '<style>', ...fonts, ...css, '</style></head><body>',
    '<div id="app"></div>', graphData(data),
    '<script>' + escapeScript(code) + '</script>',
    '<script type="text/plain" id="notices">', escapeScript(distribution + '\n' + license), '</script></body></html>',
  ].join('\n');
  return { html, license };
}
