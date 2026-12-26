"""Turn exported OKF pages into a Meat Map project for the BB tab. No network access."""
import json
import os
from pathlib import Path
import posixpath as posix
import re
import sys
from urllib.parse import quote, unquote, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
import projection
from sources import Error, directory, fields, load, need, read_source

# The public converter keeps message addresses out of a page that anyone can
# open. BB resolves them for a reader with access to the original thread.
MESSAGE = re.compile(r'@thread:thr_[a-z0-9]{1,64}#msg=[1-9][0-9]{0,12}')
public = projection.originals


def originals(meta):
    kept, withheld = [], []
    for entry in projection.records(meta, 'x-materials', 'kind label ref'):
        if entry.get('kind') in ('prompt', 'reply', 'message') and MESSAGE.fullmatch(str(entry.get('ref'))):
            kept.append({key: projection.line(entry.get(key)) for key in ('kind', 'label', 'ref')})
            continue
        shown, hidden = public({'x-materials': [entry]})
        kept += shown
        withheld += hidden
    return kept, withheld


def keep_files(roots, tree):
    """Point links that leave the wiki at files of the same commit. Return the files in use.

    The public converter leaves both these links and links within a page as they are.
    """
    used = set()
    normalize = projection.Page.normalize

    def visit(page, url, key):
        address = urlsplit(url)
        # A link to a section of the same page. The reader opens it like any other section.
        if address.fragment and not (address.scheme or address.netloc or address.path or address.query):
            return '#article/'+key+'/?section='+quote(unquote(address.fragment), safe='')
        if address.scheme or address.netloc or not address.path or address.path.startswith('/'):
            return url
        path = posix.normpath(posix.join(posix.dirname(page.path), unquote(address.path)))
        if path in page.src.docs or posix.join(path, 'index.md') in page.src.docs:
            return url
        path = posix.normpath(posix.join(roots[page.src.name], path))
        folder = [] if path in tree else [name for name in tree if name.startswith(path+'/')]
        if path not in tree and not folder:
            return url
        used.update(folder or [path])
        return '#file/'+quote(path)+('/' if folder else '')

    def linked(page, located, warnings):
        page.body = projection.transform(page.body, lambda url: visit(page, url, located[page.src.name, page.path].id))
        normalize(page, located, warnings)

    projection.Page.normalize = linked
    return used


def main(base, out, listing):
    projection.originals = originals
    spec = load(base/'map.json')
    fields(spec, 'format id title sources pages first section_reason parent_reason references views', 'descriptor')
    need(spec.get('format') == 1 and isinstance(spec['sources'], list) and 0 < len(spec['sources']) <= 32,
         'expected format 1 with 1..32 sources')
    need(len({row['name'] for row in spec['sources']}) == len(spec['sources']), 'duplicate source name')
    for row in spec['sources']:
        need('local' in row and directory(row['local']), 'the tab reads only folders of this repository')
    sources = [read_source(row, base, out, None, len(spec['sources']) > 1) for row in spec['sources']]
    used = keep_files({row['name']: row['local'] for row in spec['sources']}, set(json.loads(listing.read_text())))
    info = projection.project(spec, sources, out)
    listing.write_text(json.dumps(sorted(used)))
    return info


if __name__ == '__main__':
    os.umask(0o077)
    try:
        main(*(Path(arg).resolve() for arg in sys.argv[1:4]))
    except (Error, OSError, ValueError, TypeError, KeyError, AttributeError, RecursionError) as exc:
        sys.exit('Build stopped: '+(str(exc) if isinstance(exc, Error) else type(exc).__name__))
