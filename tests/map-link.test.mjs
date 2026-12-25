import test from 'node:test';
import assert from 'node:assert/strict';
import { articleTarget, fileLink, findSection, mapFragment, parseMapLink, questionTopic, sectionLinks, shareAddress } from '../src/map-link.js';
import { sourceLink } from '../src/links.js';

test('article links preserve a highlighted question and support existing short addresses', () => {
  const frag = mapFragment('article', 'try', 'two-checks', 'your-assignment');
  assert.equal(frag, '#article/try/?section=your-assignment&question=two-checks');
  assert.deepEqual(parseMapLink(frag), {
    kind: 'article', key: 'try', section: 'your-assignment', question: 'two-checks',
  });
  assert.deepEqual(parseMapLink('#article/try/'), parseMapLink('#article/try'));
  assert.equal(parseMapLink(mapFragment('topic', 'try', 'two-checks')).question, 'two-checks');
  assert.equal(parseMapLink(mapFragment('question', 'two-checks')).question, 'two-checks');
  assert.deepEqual(parseMapLink(''), { kind: 'home' });
});

test('section keys follow titles across paragraph edits and disambiguate duplicate headings', () => {
  const titles = ['Three tests', 'Three tests', 'Three tests 2', 'Café', '...', '試す'];
  const keys = offset => sectionLinks(titles.map((title,i) => ({ title, i: i + offset }))).map(v => v.key);
  assert.deepEqual(keys(0), ['three-tests', 'three-tests-2', 'three-tests-2-2', 'café', 'section', '試す']);
  assert.deepEqual(keys(3), keys(0));
  for (const key of keys(0)) assert.equal(parseMapLink(mapFragment('article', 'note', null, key)).section, key);
});

test('unknown, repeated and conflicting destinations fail closed', () => {
  for (const value of ['#external/try/', '#article/constructor', '#article/../../a', '#topic//',
    '#article/id/?a=b', '#article/id/?question=', '#topic/id/?section=3',
    '#question/try/?question=b', '#article/id/?question=q&question=w', '#article/id/?question=x%23y'])
    assert.equal(parseMapLink(value), null, value);
});

test('text can open an available article and nothing else', () => {
  const available = (key) => key === 'try';
  assert.equal(articleTarget(mapFragment('article', 'try', 'budget', 'cost'), available).section, 'cost');
  for (const href of ['#article/later/', '#topic/try/', '#question/try/', '#cost', '', 'try.md', '../docs/try.md',
    'javascript:alert(1)', 'file:///docs/try.md', 'https://example.org/#article/try/', '#article/try/?next=evil'])
    assert.equal(articleTarget(href, available), null, href);
  assert.equal(sourceLink(mapFragment('article', 'try')), null);
});

test('text can open a listed file or folder and nothing else', () => {
  const files = { 'notes/June prices.csv': 'a', 'data/one.txt': 'b', 'database.txt': 'c' };
  assert.deepEqual(fileLink('#file/notes/June%20prices.csv', files), { path: 'notes/June prices.csv', edition: 'a' });
  assert.deepEqual(fileLink('#file/data/', files), { path: 'data/', inside: ['data/one.txt'] });
  for (const href of ['#file/data', '#file/gone.txt', '#file/', '#file/%', '#file/constructor', '#file/../notes/',
    'notes/June prices.csv', '', undefined]) assert.equal(fileLink(href, files), null, href);
  assert.equal(fileLink('#file/data/one.txt', undefined), null);
});

test('an anchor written for another tool finds the same heading', () => {
  const outline = ['Cost', 'What’s next?', 'Fuel — crew', 'Café, menu'].map((title, i) => ({ title, i }));
  for (const [anchor, i] of [['cost', 0], ['whats-next', 1], ['what-s-next', 1], ['fuel--crew', 2], ['café-menu', 3]])
    assert.equal(findSection(outline, anchor)?.i, i, anchor);
  for (const anchor of ['gone', '', '-', null]) assert.equal(findSection(outline, anchor), undefined);
});

test('sharing omits local paths, private preview URLs and page query parameters', () => {
  const ref = '#topic/example/';
  assert.equal(shareAddress('https://example.org/map/?draft=1#article/old', ref), 'https://example.org/map/' + ref);
  for (const url of ['file:///private/notes.html', 'blob:https://example.org/id', 'about:blank', 'https://user@example.org/'])
    assert.equal(shareAddress(url, ref), ref);
  assert.equal(shareAddress('https://example.org/preview/', ref, true), ref);
});

test('a question opens its deepest common topic or the full map across branches', () => {
  const tree = { entries: new Map([['a',{parents:['group:p','group:child']}],
    ['b',{parents:['group:p','group:child']}], ['c',{parents:['group:p']}], ['d',{parents:[]}]]) };
  assert.equal(questionTopic(tree,['a','b']), 'group:child');
  assert.equal(questionTopic(tree,['a','b','c']), 'group:p');
  assert.equal(questionTopic(tree,['a','d']), undefined);
});
