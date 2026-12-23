// The operator approves exact references outside the input wiki. A document
// cannot select a repository, disclose a snippet or declare a successful match.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { devNull } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { readPlain } from '../adapters/project-files.mjs';
import { parseUniqueJSON } from '../core/documents.mjs';
import { check, fields, text } from '../core/fields.mjs';

const env = {
  PATH: process.env.PATH, LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0', GIT_NO_REPLACE_OBJECTS: '1',
  GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '', GIT_TERMINAL_PROMPT: '0',
  GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1',
};
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function store(repo) {
  function git(...args) {
    return execFileSync('git', ['--no-pager', '--literal-pathspecs', '-C', repo, ...args],
      { env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000, maxBuffer: 8 * 1024 * 1024 });
  }
  const bare = git('rev-parse', '--is-bare-repository').toString().trim() === 'true';
  const root = git('rev-parse', bare ? '--absolute-git-dir' : '--show-toplevel').toString().trimEnd();
  check(realpathSync(root) === repo && git('rev-parse', '--show-object-format').toString().trim() === 'sha1',
    'Expected the root of a SHA-1 repository');
  const keys = git('config', '--local', '--name-only', '--list').toString();
  check(!/^(extensions\.partialclone|remote\..*\.promisor)$/mi.test(keys), 'Incomplete Git store');
  return git;
}

function object(git, type, id) {
  const data = git('cat-file', type, id);
  const actual = createHash('sha1').update(type + ' ' + data.length + '\0').update(data).digest('hex');
  check(actual === id, 'Object mismatch');
  return data;
}

function confirm(git, ref, { github, includeLines }) {
  // Qualified SWHIDs for regular files. The line selector counts LF endings.
  const [content, ...parts] = ref.split(';');
  const blob = /^swh:1:cnt:([a-f0-9]{40})$/.exec(content)?.[1];
  const q = new Map();
  for (const pair of parts) {
    const m = /^(anchor|path|lines)=(.+)$/.exec(pair);
    check(m && !q.has(m[1]), 'Invalid citation qualifier');
    q.set(m[1], m[2]);
  }
  const commit = /^swh:1:rev:([a-f0-9]{40})$/.exec(q.get('anchor'))?.[1];
  const path = q.get('path');
  check(blob && commit && path?.startsWith('/') && !/[ ?#]/.test(path), 'Expected a pinned reference');
  const file = decodeURIComponent(path.slice(1));
  check(!/[\0-\x1f\x7f\\]/.test(file) && file.split('/').every(p => p && !['.', '..', '.git'].includes(p)),
    'Expected a regular file');
  object(git, 'commit', commit);
  const entry = utf8.decode(git('ls-tree', '-z', '--full-tree', commit, '--', file));
  check(['100644', '100755'].some(mode => entry === mode + ' blob ' + blob + '\t' + file + '\0'),
    'File does not match the cited version');
  const bytes = object(git, 'blob', blob);
  const result = { file, commit };
  let suffix = '';
  if (q.has('lines')) {
    const span = /^([1-9]\d{0,8})(?:-([1-9]\d{0,8}))?$/.exec(q.get('lines'));
    check(span && !bytes.includes(0), 'Invalid line selection');
    const first = Number(span[1]), last = Number(span[2] || span[1]);
    check(first <= last, 'Invalid line range');
    let start = 0, end = -1;
    for (let n = 1; n <= last; n++) {
      if (n === first) start = end + 1;
      end = bytes.indexOf(10, end + 1);
      check(end !== -1, 'Line unavailable');
    }
    result.lines = q.get('lines');
    suffix = (/\.md$/i.test(file) ? '?plain=1' : '') + '#L' + first + (last > first ? '-L' + last : '');
    if (includeLines) {
      check(end - start <= 4096 && last - first < 20, 'Excerpt too large');
      result.excerpt = utf8.decode(bytes.subarray(start, end));
    }
  }
  if (github) {
    const urlPath = file.split('/').map(encodeURIComponent).join('/');
    result.href = 'https://github.com/' + github + '/blob/' + commit + '/' + urlPath + suffix;
  }
  return result;
}

export function matchCitations(nodes, policy) {
  const requested = new Set(nodes.flatMap(n => (n.citations || []).map(c => c.resource))
    .filter(r => /^swh:/i.test(r)));
  const matches = new Map();
  try {
    const bindings = parseUniqueJSON(readPlain(dirname(policy), basename(policy)));
    check(Array.isArray(bindings) && bindings.length > 0, 'Missing bindings');
    for (const binding of bindings) {
      fields(binding, ['repo', 'references', 'includeLines', 'github']);
      const { repo, references, github, includeLines } = binding;
      check(text(repo) && Array.isArray(references) && references.length, 'Empty binding');
      check(includeLines === undefined || typeof includeLines === 'boolean', 'Invalid excerpt option');
      check(github === undefined || (text(github) && /^[a-z\d][\w-]*\/[\w.-]+$/i.test(github)
        && !/\/\.{1,2}$/.test(github)), 'Invalid public repository');
      const git = store(realpathSync(resolve(dirname(policy), repo)));
      for (const ref of references) {
        check(requested.delete(ref), 'Duplicate or unused reference');
        matches.set(ref, confirm(git, ref, binding));
      }
    }
    check(!requested.size, 'Unapproved citation');
  } catch {
    // Subprocess, JSON and filesystem errors may disclose private locations or source bytes.
    throw Error('Cannot verify citations. Check the policy, exact references and local Git objects.');
  }
  for (const n of nodes) {
    for (const c of n.citations || []) if (matches.has(c.resource)) c.match = matches.get(c.resource);
  }
}
