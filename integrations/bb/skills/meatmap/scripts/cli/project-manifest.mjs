// A portable fingerprint of the actual source bytes. Opening a project never
// consults this module's Git reader unless --commit was explicitly requested.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { devNull } from 'node:os';
import { hash, parseProject } from '../shared/core/documents.mjs';
import { projectFiles } from '../adapters/project-files.mjs';

function matchesCommit(dir, files, commit) {
  const cwd = realpathSync(dir);
  function git(...args) {
    try {
      return execFileSync('git', ['--no-replace-objects', ...args], {
        cwd,
        env: {
          PATH: process.env.PATH,
          GIT_CONFIG_GLOBAL: devNull,
          GIT_CONFIG_NOSYSTEM: '1',
          GIT_ALLOW_PROTOCOL: '',
          GIT_NO_LAZY_FETCH: '1',
          GIT_OPTIONAL_LOCKS: '0',
          GIT_TERMINAL_PROMPT: '0',
        },
        stdio: 'pipe',
        maxBuffer: 2 * 1024 * 1024,
        timeout: 10000,
      }).toString('utf8');
    } catch {
      throw Error('Cannot read the local Git commit for this project.');
    }
  }
  if (git('rev-parse', '--show-toplevel').trimEnd() !== cwd)
    throw Error('--commit requires a dedicated project repository root');
  const head = () => git('rev-parse', '--verify', 'HEAD^{commit}').trim();
  if (head() !== commit) return false;
  // Inspect the entire tree, including paths the reader normally ignores.
  // Compare Git blob IDs without checking out files or invoking filters.
  const rows = git('ls-tree', '-r', '-z', '--full-tree', commit).split('\0');
  if (rows.pop() !== '' || rows.length !== files.size) return false;
  const remaining = new Set(files.keys());
  for (const row of rows) {
    const match = /^100644 blob ([a-f0-9]+)\t(.+)$/.exec(row);
    if (!match || !remaining.delete(match[2])) return false;
    const text = files.get(match[2]);
    const oid = createHash(commit.length === 40 ? 'sha1' : 'sha256')
      .update('blob ' + Buffer.byteLength(text) + '\0')
      .update(text)
      .digest('hex');
    if (oid !== match[1]) return false;
  }
  return head() === commit;
}

export function sourceManifest(sources) {
  const files = [...sources.keys()].sort().map((path) => ({
    path,
    sha256: hash(sources.get(path)),
  }));
  const digest = hash(JSON.stringify(['meatmap/manifest-1', files]));
  return { digest, files };
}

export function projectManifest(dir, expected, commit) {
  if (expected !== undefined && !/^[0-9a-f]{64}$/.test(expected)) throw Error('Expected a SHA-256 digest');
  if (commit !== undefined && !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(commit))
    throw Error('Expected a full Git commit ID');
  const sources = projectFiles(dir);
  const { key } = parseProject(sources);
  const { digest, files } = sourceManifest(sources);
  return {
    project: key,
    digest,
    files,
    matches: expected === undefined ? undefined : digest === expected,
    commit,
    committed: commit === undefined ? undefined : matchesCommit(dir, sources, commit),
  };
}
