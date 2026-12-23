import test from 'node:test';
import assert from 'node:assert/strict';
import { mapFragment, parseMapLink, questionTopic, sectionLinks, shareAddress } from '../src/map-link.js';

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
