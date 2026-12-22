"""Read selected OKF trees. The network boundary contains no Markdown parsing."""
from __future__ import annotations

import hashlib
import json
import os
import re
from dataclasses import dataclass
from pathlib import Path
from urllib.error import URLError
from urllib.parse import quote, unquote, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

MAX_DOC = 2 * 1024 * 1024
MAX_TREE = 16 * 1024 * 1024
MAX_TEXT = 32 * 1024 * 1024
OID = re.compile('[0-9a-f]{40}')
REPO = re.compile(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}')
ID = re.compile('[a-z][a-z0-9_-]{0,80}')


class Error(ValueError):
    pass


def need(ok, message):
    if not ok:
        raise Error(message)


def distinct(pairs):
    out = {}
    for key, value in pairs:
        need(key not in out, 'duplicate JSON key')
        out[key] = value
    return out


def load(path):
    need(path.is_file() and path.stat().st_size <= 2 * MAX_TEXT, 'missing or oversized input JSON')
    return json.loads(path.read_bytes(), object_pairs_hook=distinct)


def fields(obj, allowed, context):
    need(isinstance(obj, dict) and set(obj) <= set(allowed.split()), 'invalid fields in ' + context)


def safe(path):
    need(isinstance(path, str) and path and '\\' not in path and
         not re.search(r'[\x00-\x1f\x7f]', path) and
         all(s not in ('', '.', '..', '.git') for s in path.split('/')), 'unsafe relative path')
    return path


def directory(value):
    return '' if value in ('', '.') else safe(value.rstrip('/'))


def repository(name):
    need(isinstance(name, str) and REPO.fullmatch(name) and not name.endswith(('/.', '/..', '.git')),
         'expected GitHub owner/repository')
    return name


def github_input(url):
    u = urlsplit(url)
    need(u.scheme == 'https' and u.netloc == 'github.com' and not u.query and not u.fragment,
         'expected plain https://github.com URL')
    pieces = unquote(u.path[1:].rstrip('/')).split('/')
    spec = {'name': 'source', 'github': repository('/'.join(pieces[:2]))}
    if len(pieces) > 2:
        need(len(pieces) >= 4 and pieces[2] in ('tree', 'blob'), 'use a GitHub tree or index.md URL')
        rev = pieces[3]
        need(OID.fullmatch(rev) or re.fullmatch('[a-zA-Z0-9_-][a-zA-Z0-9._-]*', rev),
             'expected a complete commit or one-component branch')
        if OID.fullmatch(rev):
            spec['commit'] = rev
        else:
            need(not re.fullmatch('[a-fA-F0-9]{7,64}', rev), 'abbreviated commit not allowed')
            spec['ref'] = rev
        parts = pieces[4:]
        if pieces[2] == 'blob':
            need(parts and parts.pop() == 'index.md', 'blob URL must end in index.md')
        if parts or pieces[2] == 'blob':
            spec['root'] = '/'.join(parts) or '.'
    return spec


def digest(b):
    return hashlib.sha256(b).hexdigest()


def git_oid(kind, data):
    return hashlib.sha1(f'{kind} {len(data)}\0'.encode() + data).hexdigest()


def tree_oid(files):
    """Check all tree entries, including objects for which only a link will be rendered."""
    root = {}
    for path, meta in files.items():
        parts = safe(path).split('/')
        need(len(parts) <= 64, 'too many path segments')
        need(isinstance(meta, list) and len(meta) == 3 and OID.fullmatch(meta[0]) and
             meta[2] in ('100644', '100755', '120000', '160000') and
             (type(meta[1]) is int and meta[1] >= 0 or meta[2] == '160000'), 'invalid tree metadata')
        branch = root
        for part in parts[:-1]:
            branch = branch.setdefault(part, {})
            need(isinstance(branch, dict), 'tree path collision')
        need(parts[-1] not in branch, 'tree path collision')
        branch[parts[-1]] = meta

    def fold(branch):
        parts = []
        for name, child in branch.items():
            if isinstance(child, dict):
                mode, obj, sort = '40000', fold(child), name + '/'
            else:
                obj, _, mode = child
                sort = name
            parts.append((sort.encode(), f'{mode} {name}\0'.encode() + bytes.fromhex(obj)))
        return git_oid('tree', b''.join(data for _, data in sorted(parts)))
    return fold(root)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def get(url, maximum=MAX_TREE):
    # No token lookup, redirect, cookies, netrc, ambient proxies, Git commands or link fetching.
    need(urlsplit(url).netloc in ('api.github.com', 'raw.githubusercontent.com') and
         url.startswith('https://'), 'unsupported host')
    req = Request(url, headers={'User-Agent':'okf-map-local', 'Accept-Encoding':'identity'})
    try:
        with build_opener(ProxyHandler({}), NoRedirect()).open(req, timeout=20) as response:
            need(response.status == 200 and response.geturl() == url, 'unexpected response')
            data = response.read(maximum + 1)
    except (OSError, URLError) as exc:
        raise Error(f'public source unavailable ({getattr(exc, "code", "transport")})') from None
    need(len(data) <= maximum, 'response too large')
    return data


def github_tree(repo, ref):
    base = 'https://api.github.com/repos/' + repository(repo)
    rev = json.loads(get(base + '/commits/' + ref))
    sha = rev['sha']
    need(OID.fullmatch(sha) and (not OID.fullmatch(ref) or sha == ref), 'GitHub commit mismatch')
    tree = rev['commit']['tree']['sha']
    need(OID.fullmatch(tree), 'invalid commit tree')
    listing = json.loads(get(base + '/git/trees/' + tree + '?recursive=1'))
    need(listing.get('truncated') is False and listing['sha'] == tree, 'incomplete GitHub tree')
    files = distinct((f['path'], [f['sha'], f.get('size'), f['mode']])
                     for f in listing['tree'] if f['type'] != 'tree')
    return {'sha':sha, 'tree':tree, 'files':files}


def choose_root(paths, requested=None):
    if requested is not None:
        root = directory(requested)
        need((root + '/' if root else '') + 'index.md' in paths, 'missing index.md in selected root')
        return root
    matches = [r for r in ('', 'wiki', 'map', 'library/map') if
               (r + '/' if r else '') + 'index.md' in paths]
    need(len(matches) == 1, 'select one OKF root with --root or source.root')
    return matches[0]


@dataclass
class Source:
    name: str
    repo: str | None
    sha: str | None
    tree: str | None
    root: str
    docs: dict
    files: set
    prefix: str

    def blob(self, path):
        need(self.repo and path in self.files, 'missing material: ' + path)
        return f'https://github.com/{self.repo}/blob/{self.sha}/' + quote(path, safe='/')


def local(spec, base, out):
    folder = base / spec['local']
    need(folder.is_dir() and not folder.is_symlink(), 'unavailable local directory')
    folder = folder.resolve()
    need(not folder.is_relative_to(out), 'output overlaps local source')
    if 'root' in spec:
        root = directory(spec['root'])
    else:
        indexes = [p for p in ('index.md','wiki/index.md','map/index.md','library/map/index.md')
                   if (folder/p).is_file()]
        root = choose_root(indexes)
    selected = folder / root
    need(selected.is_dir() and selected.resolve() == selected and not out.is_relative_to(selected),
         'unsafe root or output overlaps selected input')
    docs, files, size = {}, set(), 0

    def fail(_):
        raise Error('cannot enumerate local source')

    for here, dirs, names in os.walk(selected, onerror=fail):
        dirs[:] = sorted(n for n in dirs if not n.startswith('.'))
        for n in dirs + sorted(n for n in names if not n.startswith('.')):
            path = Path(here)/n
            need(not path.is_symlink(), 'symlinks are not supported')
            if n in dirs:
                continue
            key = safe(path.relative_to(folder).as_posix())
            files.add(key)
            if not n.lower().endswith('.md') or n == 'log.md':
                continue
            length = path.stat().st_size
            size += length
            need(path.is_file() and length <= MAX_DOC and size <= MAX_TEXT, 'invalid or oversized document')
            docs[key] = path.read_bytes()
    need((root + '/' if root else '')+'index.md' in docs, 'missing local index.md')
    return root, docs, files


def read_source(spec, base, out, snapshot, multiple, direct=False):
    fields(spec, 'name github local commit tree root prefix whole' + (' ref' if direct else ''), 'source')
    name = spec['name']
    need(ID.fullmatch(name) and ('github' in spec) != ('local' in spec), 'invalid source specification')
    prefix = spec.get('prefix', name + '-' if multiple else '')
    need(not prefix or ID.fullmatch(prefix), 'invalid source prefix')
    if 'local' in spec:
        need(not any(k in spec for k in ('whole','commit','tree','ref')), 'local inputs use file digests')
        scope, docs, files = local(spec, base, out)
        return Source(name, None, None, None, scope, docs, files, prefix)

    repo = repository(spec['github'])
    pin = spec.get('commit')
    need((pin is not None and OID.fullmatch(pin)) or (direct and pin is None and snapshot is None),
         'public sources require a full lowercase 40-hex commit')
    if snapshot is None:
        obj = github_tree(repo, pin or spec.get('ref', 'HEAD'))
    else:
        obj = snapshot.get(repo)
        if obj is None and spec.get('tree'):
            obj = snapshot.get(repo.split('/')[1])  # compact snapshot, owner supplied by the descriptor
        need(obj is not None, 'selected repository missing in offline snapshot: '+repo)
    sha, tree, files = obj['sha'], obj['tree'], obj['files']
    need(OID.fullmatch(sha) and (pin is None or pin == sha), 'pinned commit mismatch: '+repo)
    need(tree == spec.get('tree', tree) and tree_oid(files) == tree, 'tree mismatch: '+repo)
    whole = spec.get('whole', False)
    need(type(whole) is bool and not (whole and 'root' in spec), 'whole and root are exclusive')
    root = '' if whole else choose_root(files, spec.get('root'))
    scope = root+'/' if root else ''
    docs, selected, size = {}, set(), 0
    for path in sorted(files):
        if not path.startswith(scope):
            continue
        if not whole and any(p.startswith('.') for p in path[len(scope):].split('/')):
            continue
        blob, length, mode = files[path]
        need(mode in ('100644','100755'), 'unsupported symlink or submodule in selected tree')
        selected.add(path)
        if not path.lower().endswith('.md') or (not whole and path.split('/')[-1]=='log.md'):
            continue
        size += length
        need(len(docs) < 1000 and length <= MAX_DOC and size <= MAX_TEXT, 'selected documents too large')
        if snapshot is not None:
            need(path in obj['docs'], 'missing document in snapshot: ' + path)
            raw = obj['docs'][path].encode()
        else:
            raw = get('https://raw.githubusercontent.com/'+repo+'/'+sha+'/'+quote(path), MAX_DOC)
        need(len(raw) == length and git_oid('blob', raw) == blob, 'blob mismatch: ' + path)
        docs[path] = raw
    need(docs, 'no Markdown in selected root')
    return Source(name, repo, sha, tree, root, docs, selected, prefix)
