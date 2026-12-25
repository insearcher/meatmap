import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceLink } from '../src/links.js';

test('Markdown links support public web references and reject executable, local and credential URLs', () => {
  for (const s of [
    'javascript:evil()',
    'file:///file',
    'data:text/html;base64,QQ==',
    'https://me:password@example.org',
    '//example.org',
    'https://',
    'https://example.org\n',
    'blob:x',
    'https://ex\\ample.org',
    undefined,
  ])
    assert.equal(sourceLink(s), null);
  assert.equal(sourceLink('https://example.org/docs#section'), 'https://example.org/docs#section');
});
