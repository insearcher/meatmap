import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extract, sources } from '../snapshot.ts';
import { notes } from './notes-fixture.mts';

const reader = JSON.parse(readFileSync(new URL('../assets/reader.json', import.meta.url), 'utf8'));
const data = notes;
const target = data.frames.at(-1).nodes[0].id;
const commit = { sha: 'b'.repeat(40), nodes: [target] };
const repo = {
  name: 'engine', base: 'a'.repeat(40), head: commit.sha,
  complete: true, reason: null, commits: [commit],
  worktree: { staged: 0, unstaged: 3, untracked: 1 },
};
function snapshot(projects: unknown[], frame = -1, checkedAt = '2026-03-02T00:00:00.000Z') {
  const map = structuredClone(data);
  map.frames.at(frame).git = { checkedAt, repositories: projects };
  return extract(reader.head + JSON.stringify(map) + reader.tail);
}

test('Git coverage is optional, limited to the last frame and cannot add BB navigation targets', () => {
  const s = snapshot([repo]);
  assert.deepEqual(JSON.parse(s).frames.at(-1).git.repositories, [repo]);
  assert.deepEqual(sources(s), sources(JSON.stringify(notes)));
  assert.doesNotThrow(() => snapshot([{ ...repo, head: repo.base, commits: [] }]));
  assert.doesNotThrow(() => snapshot([{
    ...repo, head: null, complete: false, reason: 'Git unavailable', worktree: null, commits: [],
  }]));
  assert.throws(() => snapshot([repo], 0), /invalid/);
  assert.throws(() => snapshot([repo], -1, '2026-02-31T12:00:00Z'), /invalid/);
  for (const projects of [
    [], [repo, repo], [{ ...repo, path: 'unexpected' }], [{ ...repo, name: '../secret' }],
    [{ ...repo, base: 'main' }], [{ ...repo, worktree: null }],
    [{ ...repo, worktree: { ...repo.worktree, staged: -1 } }],
    [{ ...repo, commits: [commit, commit] }],
    [{ ...repo, commits: [] }],
    [{ ...repo, head: 'c'.repeat(40) }],
    [{ ...repo, commits: [commit, { sha: repo.base, nodes: [] }] }],
    [{ ...repo, commits: [{ ...commit, author: 'private' }] }],
    [{ ...repo, commits: [{ ...commit, nodes: ['unknown-node'] }] }],
    [{ ...repo, commits: [{ ...commit, nodes: [target, target] }] }],
    [{ ...repo, commits: [{ ...commit, sha: 'invalid' }] }],
    [{ ...repo, commits: Array.from({ length: 201 }, (_, i) => ({ sha: i.toString(16).padStart(40, '0'), nodes: [] })) }],
  ]) assert.throws(() => snapshot(projects), /invalid/);
});
