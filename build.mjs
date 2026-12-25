import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { documentStory } from './adapters/document-view.mjs';
import { generator } from './cli/html.mjs';
import { readerPage } from './scripts/reader-page.mjs';
import { buildPlugin } from './scripts/bb-plugin.mjs';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const data = documentStory('example');
const { html, license } = readerPage({ entry: 'src/index.jsx', generator, data });
writeFileSync('THIRD_PARTY_NOTICES.txt', license);
writeFileSync('viewer.html', html);
console.log('Built viewer.html', Buffer.byteLength(html), 'bytes');
console.log('Built the BB plugin reader', buildPlugin(data), 'bytes');
