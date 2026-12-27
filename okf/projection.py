"""Generate ordinary Meat Map documents. Editorial choices live in the descriptor."""
from __future__ import annotations

import collections
from datetime import date, datetime, timezone
import graphlib
import json
import posixpath as posix
import re
from urllib.parse import quote, unquote, urlsplit

import yaml

from sources import ID, OID, Error, digest, fields, need, safe


class Header(yaml.SafeLoader):
    def compose_node(self, parent, index):
        need(not self.check_event(yaml.AliasEvent), 'YAML aliases are unsupported')
        return super().compose_node(parent, index)

    def construct_mapping(self, node, deep=False):
        result = super().construct_mapping(node, deep)
        need(len(result) == len(node.value), 'duplicate YAML key')
        return result


ROLES = ('goal', 'question', 'report', 'topic', 'synthesis', 'task', 'decision', 'idea')
STATES = ('active', 'pause', 'cancel', 'done', 'me', 'them', 'idea')
RELATIONS = ('input', 'answers', 'follows', 'reviews', 'supports', 'opposes', 'disputes')
GOAL_STATES = ('active', 'pause', 'done', 'me', 'them')
MARKS = ('turn', 'decision', 'stuck')
EVENTS = ('question', 'report', 'task', 'decision', 'idea')
KINDS = ('meeting', 'transcript', 'document', 'commit', 'link')


def line(text):
    need(isinstance(text, str) and text.strip() and not re.search(r'[\r\n\x00]', text),
         'expected one nonempty line')
    return text.strip()


def attribution(meta):
    """Keep authored references separate from the page's own origin and from Git checks."""
    header = {}
    entries = meta.get('sources', [])
    if entries is None:
        entries = []
    if isinstance(entries, dict):
        entries = [entries]
    need(isinstance(entries, list), 'expected OKF sources')
    citations, ids = [], set()
    for entry in entries:
        need(isinstance(entry, dict), 'invalid OKF source')
        # Do not forward arbitrary extensions, local configuration or claimed verification.
        item = {'resource': line(entry.get('resource'))}
        if 'id' in entry:
            label = entry['id']
            need(type(label) in (str, int) and re.fullmatch(r'[^\s\]]+', str(label)), 'invalid source id')
            item['id'] = str(label)
            need(item['id'] not in ids, 'duplicate source id')
            ids.add(item['id'])
        if 'title' in entry:
            item['title'] = line(entry['title'])
        citations.append(item)
    if citations:
        header['citations'] = citations
    questions = meta.get('x-open-questions', [])
    need(isinstance(questions, list), 'expected a list of open questions')
    for question in questions:
        fields(question, 'id status question reason', 'open question')
        need(question.get('status') == 'source-needed', 'unsupported open question status')
        header.setdefault('openQuestions', []).append({
            k: line(question.get(k)) for k in ('id', 'question', 'reason')
        })
    return header


def records(meta, key, allowed):
    entries = meta.get(key, [])
    need(isinstance(entries, list), 'expected a list in '+key)
    for entry in entries:
        fields(entry, allowed, key)
        for name in ('edition', 'basis'):
            need(name not in entry or re.fullmatch('[0-9a-f]{64}', str(entry[name])), 'invalid '+name+' in '+key)
    return entries


def authored(meta):
    """Read the relationships an author recorded on the receiving page."""
    result = []
    for entry in records(meta, 'x-evidence', 'target role reason edition'):
        need(entry.get('role') in RELATIONS, 'unknown role in x-evidence')
        result.append((line(entry.get('target')), entry['role'], line(entry.get('reason'))))
    return result


def originals(meta):
    """Copy HTTPS addresses. Keep the others aside so that the page can say they exist."""
    public, withheld = [], []
    for entry in records(meta, 'x-materials', 'kind label ref'):
        item = {key: line(entry.get(key)) for key in ('kind', 'label', 'ref')}
        if not re.fullmatch(r'https://[^\s/\\@?#]+(?:[/?#][^\s\\]*)?', item['ref'], re.I):
            withheld.append(item['ref'])
            continue
        if item['kind'] not in KINDS:
            item['kind'] = 'link'
        public.append(item)
    return public, withheld


def parse(raw):
    body = raw.decode('utf-8-sig').replace('\r\n', '\n').replace('\r', '\n').strip()
    meta = {}
    if body.startswith('---\n'):
        m = re.search(r'^---[ \t]*$', body[4:], re.M)
        need(m and m.start() < 131072, 'invalid frontmatter boundary')
        try:
            meta = yaml.load(body[4:4+m.start()], Loader=Header) or {}
        except yaml.YAMLError:
            raise Error('invalid YAML frontmatter') from None
        need(isinstance(meta, dict), 'expected frontmatter mapping')
        body = body[4+m.end():].strip()
    title = None
    if body.startswith('# '):
        title, _, body = body[2:].partition('\n')
    return meta, title, body.strip()


def ident(text):
    line(text)
    if ID.fullmatch(text) and text != 'constructor':
        return text
    stem = re.sub('[^a-z0-9_-]+', '-', text.lower()).strip('-_')
    if not stem or not stem[0].isalpha() or stem == 'constructor':
        stem = 'page-' + stem
    if not text.isascii() or len(stem) > 80 or stem == 'page-':
        stem = stem[:62].rstrip('-') + '-' + digest(text.encode())[:12]
    return stem


def pack(path, fields, body):
    head = ''.join(k + ': ' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) + '\n'
                   for k, v in fields.items())
    path.write_text('---\n'+head+'---\n'+body.strip()+'\n', encoding='utf-8')


# Deliberately narrow inline-link syntax. Never follow URLs or execute input Markdown.
TOKEN = re.compile(r'(`+).*?\1|\]\((<[^<>\n]*>|[^\s)]+)\)')
BLOB = re.compile(r'https://github\.com/([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)/blob/([^/]+)/([^?#]+)(?:[#?].*)?')


def transform(body, visit, check_prose=None):
    def sub(match):
        if not match[2]:
            return match[0]
        href = match[2]
        if href.startswith('<'):
            return '](<' + visit(href[1:-1]) + '>)'
        return '](' + visit(href) + ')'
    out, fence = [], ''
    for row in body.split('\n'):
        marker = re.match(r'^\s*(`{3,}|~{3,})', row)
        if marker:
            if not fence:
                fence = marker[1]
            elif marker[1].startswith(fence) and not row[marker.end():].strip():
                fence = ''
        if marker or fence:
            out.append(row)
            continue
        if check_prose and '[^' in row and not row.startswith(('    ', '\t')):
            check_prose(TOKEN.sub('', row))
        out.append(TOKEN.sub(sub, row))
    return '\n'.join(out)



def slug(path, root):
    name = posix.relpath(path, root or '.')
    return ident(name[:-3].replace('/', '-'))


class Page:
    def __init__(self, src, path, config):
        self.src, self.path, self.config = src, path, config
        fields(config, 'id title short parent why role files origin state textKind links', 'page')
        meta, h1, self.body = parse(src.docs[path])
        self.meta = meta
        self.attribution = attribution(meta)
        self.evidence = authored(meta)
        self.uses = records(meta, 'x-uses', 'id edition basis')
        self.by = line(meta['x-editor']) if 'x-editor' in meta else src.repo or src.name
        self.state = meta.get('x-work-state')
        need(self.state is None or self.state in STATES, 'unknown work state: '+path)
        if 'okf_version' in meta:
            need(meta['okf_version'] == '0.3', 'expected OKF 0.3: '+path)
        self.title = line(config.get('title') or h1 or meta.get('title') or posix.basename(path)[:-3])
        self.short = line(config.get('short') or meta.get('x-nsz-short') or h1 or self.title)
        containing = posix.dirname(path)
        key_root = containing if posix.join(containing, 'index.md') in src.docs else src.root
        self.local_id = ident(meta['x-id']) if 'x-id' in meta else slug(path, key_root)
        self.id = config.get('id', ident(src.prefix+self.local_id))
        need(ID.fullmatch(self.id) and self.id != 'constructor', 'invalid page id')
        kind = str(meta.get('type','')).lower()
        self.role = config.get('role', kind if kind in ROLES else 'topic')
        self.parent, self.section, self.links, self.urls, self.targets = None, None, [], [], []
        self.materials = []
        if src.repo:
            self.materials.append(dict(kind='document', label=src.repo.split('/')[1]+' / '+path,
                                       ref=src.blob(path)))
        extras = config.get('files', [])
        need(isinstance(extras, list), 'expected list of attachments')
        for extra in extras:
            need(extra not in src.docs and src.repo, 'attachments need a public non-page object')
            self.materials.append(dict(kind='link',label=extra,ref=src.blob(extra)))
        recorded, self.withheld = originals(meta)
        for item in recorded:
            if item['ref'] not in {m['ref'] for m in self.materials}:
                self.materials.append(item)
        if not self.body and not self.materials:
            self.body = meta.get('description') or 'This page has only a heading.'

    def normalize(self, located, warnings):
        def visit(url):
            p = urlsplit(url)
            if p.scheme or p.netloc:
                self.urls.append(url)
                return url
            rel = unquote(p.path)
            dest = posix.normpath(posix.join(posix.dirname(self.path),rel)) if rel else self.path
            if rel.startswith('/'):
                dest = posix.normpath(posix.join(self.src.root, rel.lstrip('/')))
            if dest not in self.src.files and posix.join(dest,'index.md') in self.src.docs:
                dest = posix.join(dest,'index.md')
            if dest in self.src.docs and dest != self.path:
                self.targets.append(dest)
                # The reader opens this address as an article on the same map.
                section = '?section='+quote(unquote(p.fragment),safe='') if p.fragment else ''
                return '#article/'+located[self.src.name,dest].id+'/'+section
            if dest not in self.src.files:
                if posix.basename(self.path)=='index.md' and rel.lower().endswith('.md'):
                    raise Error('missing index target '+dest+' in '+self.src.name+'/'+self.path)
                warnings.add(f'unresolved relative link in {self.src.name}/{self.path}: {url}')
                return url
            if not self.src.repo:
                return url
            return self.src.blob(dest)+('?' + p.query if p.query else '')+('#' + p.fragment if p.fragment else '')
        known = {c.get('id') for c in self.attribution.get('citations', [])}
        def check_prose(row):
            for label in re.findall(r'(?<!\\)\[\^([^\]\s]+)\]', row):
                if label not in known:
                    warnings.add(f'missing citation in {self.src.name}/{self.path}: {label}')
        self.body = transform(self.body, visit, check_prose)

    def write(self, folder):
        header = dict(id=self.id, role=self.role, by=self.by, short=self.short,
                      origin=self.config.get('origin',self.meta.get('x-origin','recorded')),links=self.links)
        header.update(self.attribution)
        if self.materials:
            header['materials'] = self.materials
        places = [] if self.src.repo else [self.src.name+'/'+self.path+'@sha256:'+digest(self.src.docs[self.path])]
        if self.withheld:
            places.append('Originals without a public address: '+str(len(self.withheld)))
        if places:
            header['sources'] = places
        # Native validation checks the permitted values before rendering.
        for key, value in (('state',self.state),('textKind',self.meta.get('x-textkind'))):
            value = self.config.get(key, value)
            if value is not None:
                header[key] = value
        pack(folder/'docs'/(self.id+'.md'), header, '# '+self.title+'\n\n'+self.body)


def check_editions(items, warnings):
    """Report an input that changed after use. A new edition with the same basis is still current."""
    known = {(q.src.name,q.meta['x-id']):q for q in items.values() if 'x-id' in q.meta}
    for page in items.values():
        for use in page.uses:
            source = known.get((page.src.name,use.get('id')))
            need(source and source is not page, 'missing used page on '+page.id+': '+str(use.get('id')))
            current = [source.meta.get(key) for key in ('x-record-sha256','x-basis')]
            if None not in current and current[0] != use.get('edition') and current[1] != use.get('basis'):
                warnings.add('input changed since use: '+source.id+' -> '+page.id)


def inputs(page, items):
    located = {(q.src.name,q.path):q for q in items.values()}
    paths = (posix.normpath(posix.join(page.src.root, target if target.endswith('.md') else target+'.md'))
             for target, _, _ in page.evidence)
    return [located[page.src.name,path] for path in paths if (page.src.name,path) in located]


def attach_links(items):
    # Prose and navigation can refer back. The authored chain of evidence cannot.
    evidence = graphlib.TopologicalSorter()
    located = {(q.src.name,q.path):q.id for q in items.values()}
    for page in items.values():
        links = page.config.get('links', [])
        need(isinstance(links, list), 'expected a list of links on '+page.id)
        seen = set()
        for target, relation, why in page.evidence:
            path = posix.normpath(posix.join(page.src.root, target if target.endswith('.md') else target+'.md'))
            source = located.get((page.src.name,path))
            need(source and source != page.id, 'missing evidence on '+page.id+': '+target)
            # Several editions of one input still make one arrow.
            if (source, relation) not in seen:
                seen.add((source, relation))
                evidence.add(page.id, source)
                page.links.append({'from':source, 'rel':relation, 'why':why})
        for link in links:
            fields(link, 'from rel why', 'page link')
            source = line(link.get('from'))
            relation = link.get('rel')
            need(source in items and source != page.id, 'invalid input on '+page.id+': '+source)
            need(relation in ('supports', 'follows'), 'invalid relation on '+page.id)
            need((source, relation) not in seen, 'duplicate link on '+page.id)
            seen.add((source, relation))
            evidence.add(page.id, source)
            page.links.append({'from':source, 'rel':relation, 'why':line(link.get('why'))})
    try:
        evidence.prepare()
    except graphlib.CycleError as exc:
        raise Error('cycle in page links: '+' -> '.join(exc.args[1])) from exc


def attach_references(items, refs, warnings):
    edges = set()

    def add(a, b, why):
        if (a.id,b.id) not in edges:
            need(a.id != b.id, 'self reference')
            b.links.append({'from':a.id, 'rel':'refs', 'why':line(why)})
            edges.add((a.id,b.id))

    public = {(p.src.repo,p.path):p for p in items.values() if p.src.repo}
    for ref in refs:
        fields(ref, 'from to url why', 'reference')
        a, b = items[ref['from']], items[ref['to']]
        url = ref['url']
        m = BLOB.fullmatch(url)
        need(url in a.urls and m and m[1] == b.src.repo and unquote(m[3]) == b.path,
             f'missing or misdirected reference {a.id} -> {b.id}')
        need(m[2] == b.src.sha or m[2] == 'main', 'pinned reference mismatch: '+a.id)
        add(a, b, ref['why'])

    for a in items.values():
        repository = a.meta.get('x-nsz-repository')
        card = a.meta.get('type') == 'Wiki' and repository
        matched = False
        for url in a.urls:
            m = BLOB.fullmatch(url)
            if not m:
                continue
            repo, rev, path = m[1], m[2], unquote(m[3])
            b = public.get((repo,path))
            if card and 'https://github.com/'+repo == repository:
                root = safe(line(a.meta.get('x-nsz-root')).rstrip('/'))
                if path != root+'/index.md':
                    continue
                matched = True
                if b is None:
                    need(not any(k[0]==repo for k in public), 'allowed Wiki root missing: '+a.id)
                    warnings.add('unselected external Wiki (link only): '+a.id)
                    continue
                need(rev in (b.src.sha, 'main') and a.meta.get('x-nsz-commit', b.src.sha)==b.src.sha,
                     'pinned Wiki mismatch: '+a.id)
                add(a,b,'Wiki · '+b.src.repo+' @ '+b.src.sha)
                if rev == 'main':
                    a.body = transform(a.body, lambda href:href.replace('/blob/main/','/blob/'+b.src.sha+'/',1)
                                       if href == url else href)
            elif OID.fullmatch(rev) and repo != a.src.repo:
                if b and rev == b.src.sha and posix.basename(path)=='index.md':
                    add(a,b,'OKF · '+b.src.repo+' @ '+rev)
                elif b and rev != b.src.sha and posix.basename(path)=='index.md':
                    raise Error('pinned index mismatch: '+a.id)
                elif any(k[0] == repo for k in public) and (not b or rev != b.src.sha):
                    warnings.add('other edition or path, link only: '+a.id+' -> '+url)
        need(not card or matched, 'Wiki card has no matching index link: '+a.id)


def moment(value, end=False):
    """Read an ISO date or time. YAML may already have turned it into an object."""
    if isinstance(value, str):
        need(re.fullmatch(r'\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d{3}|\.\d{6})?)?(Z|[+-]\d\d:\d\d))?', value), 'expected an ISO date or time')
        try:
            value = datetime.fromisoformat(value.replace('Z','+00:00')) if 'T' in value else date.fromisoformat(value)
        except ValueError:
            raise Error('expected an ISO date or time') from None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    need(isinstance(value, date), 'expected an ISO date or time')
    return datetime(value.year,value.month,value.day,*((23,59,59) if end else (0,0,0)),tzinfo=timezone.utc)


def written(page):
    """When the page says it was written. This field belongs to OKF, so a gap is not an error."""
    record = page.meta.get('generated')
    try:
        return moment(record.get('at')) if isinstance(record, dict) else None
    except Error:
        return None


def dated(page):
    """Order marks by the time a page records, or by the date in its file name."""
    named = re.match(r'\d{4}-\d\d-\d\d(?=-|\.)', posix.basename(page.path))
    try:
        return written(page) or (moment(named[0]) if named else None)
    except Error:
        return None


def goals(items, warnings):
    """Join the goals on the owner's page with the course checks recorded after them.

    Only checks place articles, so nobody rewrites a finished page to link it to a goal.
    """
    homes = [p for p in items.values() if 'x-goals' in p.meta]
    checks = [p for p in items.values() if 'x-course' in p.meta]
    if len(homes) != 1:
        if homes or checks:
            warnings.add('goals need one page with x-goals, found '+str(len(homes)))
        return None
    home = homes[0]
    located = {q.path:q for q in items.values() if q.src is home.src}

    def find(target):
        target = line(target)
        path = posix.normpath(posix.join(home.src.root, target if target.endswith('.md') else target+'.md'))
        need(path in located, 'missing page in goals or course check: '+target)
        return located[path]

    def several(value, what):
        need(isinstance(value, list), 'expected a list of '+what)
        return value

    spec = home.meta['x-goals']
    fields(spec, 'title current', 'x-goals')
    current = {}
    for entry in several(spec.get('current'), 'current goals'):
        fields(entry, 'id label title done from', 'x-goals')
        key = line(entry.get('id'))
        need(ID.fullmatch(key) and key not in current, 'invalid or duplicate goal: '+key)
        find(entry.get('from'))
        current[key] = dict(id=key, **{k:line(entry.get(k)) for k in ('label','title','done')}, state='active', members=[])

    # A later check may move an article. Its first mention still sets the reading order.
    for page in checks:
        fields(page.meta['x-course'], 'through goals outside marks', 'x-course')
    placed, noted, latest = {}, {}, None
    for page in sorted((p for p in checks if p.src is home.src),
                       key=lambda p:(moment(p.meta['x-course'].get('through'), True), p.path)):
        record = page.meta['x-course']
        marks, results = {}, {}
        for entry in several(record.get('goals'), 'checked goals'):
            fields(entry, 'id state now pages', 'x-course')
            key = line(entry.get('id'))
            need(key not in results, 'goal checked twice on '+page.id+': '+key)
            need(entry.get('state') in GOAL_STATES, 'unknown goal state on '+page.id)
            results[key] = dict(state=entry['state'], now=line(entry.get('now')))
            for target in several(entry.get('pages', []), 'goal pages'):
                marks.setdefault(find(target).id, []).append(key)
        for target in several(record.get('outside', []), 'pages outside goals'):
            key = find(target).id
            need(key not in marks, 'page serves a goal and none on '+page.id+': '+key)
            marks[key] = []
        placed.update(marks)
        latest = page, results, moment(record['through'], True)
        told = {}
        for entry in several(record.get('marks', []), 'marks'):
            fields(entry, 'page kind text', 'x-course')
            target = find(entry.get('page'))
            need(target.id not in told, 'page marked twice on '+page.id+': '+target.id)
            need(entry.get('kind') in MARKS, 'unknown kind of mark on '+page.id)
            told[target.id] = dated(target) or latest[2], entry['kind'], line(entry.get('text'))
        noted.update(told)

    outside = []
    for key, served in placed.items():
        for goal in dict.fromkeys(served):
            if goal in current:
                current[goal]['members'].append(key)
        if not served:
            outside.append(key)
    result = dict(page=home.id, title=line(spec.get('title')), current=list(current.values()), outside=outside)
    if noted:
        result['marks'] = [dict(page=key, kind=kind, text=text, day=when.date().isoformat())
                           for key, (when, kind, text) in sorted(noted.items(), key=lambda item:(item[1][0], item[0]))]
    if latest:
        page, results, through = latest
        for key, found in results.items():
            if key in current:
                current[key].update(found)
            else:
                warnings.add('the latest course check covers a goal that is no longer current: '+key)
        for key in current.keys()-results.keys():
            warnings.add('goal not checked yet: '+key)
        since = sum(q.src is home.src and q.role in EVENTS and 'x-course' not in q.meta
                    and (written(q) or through) > through for q in items.values())
        result['check'] = dict(page=page.id, day=through.date().isoformat(), since=since)
    return result


def contents_pages(items):
    """Overviews under the index, and overviews with pages of their own inside those."""
    filled={p.parent for p in items.values()}
    def listed(p, seen=()):
        above=items.get(p.parent)
        if p.role!='synthesis' or above is None or p.id in seen:
            return False
        return above.parent is None or (p.id in filled and listed(above,(*seen,p.id)))
    return {k for k,p in items.items() if listed(p)}


def linearize(items):
    children = collections.defaultdict(list)
    for k, page in items.items():
        children[page.parent].append(k)
    def walk(k):
        ids, todo = [], [k]
        while todo:
            u = todo.pop()
            ids.append(u)
            todo.extend(reversed(children[u]))
        return ids
    order = [x for r in children[None] for x in walk(r)]
    need(len(order)==len(items), 'cyclic parent hierarchy')
    return order, walk


def project(spec, sources, folder):
    (folder/'docs').mkdir(parents=True)
    (folder/'views').mkdir()
    options = dict(spec.get('pages', {}))
    all_pages, paths, warnings = {}, {}, set()
    for source in sources:
        for path in sorted(source.docs):
            key = source.name+'/'+path
            p = Page(source,path,options.pop(key,{}))
            need(p.id not in all_pages, 'duplicate id: '+p.id)
            all_pages[p.id], paths[source.name,path] = p,p
    for p in all_pages.values():
        p.normalize(paths,warnings)
    need(not options, 'configured page absent from selected sources')
    need(0<len(all_pages)<=1000, 'expected 1..1000 documents')
    items = {}
    for key in spec.get('first', []):
        need(key in all_pages and key not in items, 'invalid first item '+key)
        items[key] = all_pages[key]
    # The first occurrence of a page sets the reading order. Anchors may repeat.
    for p in all_pages.values():
        if posix.basename(p.path)=='index.md':
            items[p.id]=p
            for path in p.targets:
                q=paths[p.src.name,path]
                items[q.id]=q
    items.update(all_pages)
    for k,p in items.items():
        parent = p.config.get('parent')
        declared = p.meta.get('x-nsz-parent')
        if declared is not None:
            declared=line(declared)
            name = declared if declared.endswith('.md') else declared+'.md'
            rel = posix.normpath(posix.join(posix.dirname(p.path),name))
            matches = {q.id for q in items.values() if q.src is p.src and
                       (q.path==rel or q.meta.get('x-id')==declared or declared in (q.local_id,q.id))}
            need(len(matches)==1, 'missing or ambiguous parent '+declared+' of '+k)
            resolved=matches.pop()
            need('parent' not in p.config or parent==resolved, 'configuration contradicts parent: '+k)
            parent=resolved
        elif 'parent' not in p.config:
            d=posix.dirname(p.path)
            while True:
                q=paths.get((p.src.name,posix.join(d,'index.md')))
                if q and q is not p:
                    parent=q.id
                    break
                if not d:
                    break
                d=posix.dirname(d)
        p.parent=parent
        if parent is not None:
            need(parent in items and parent!=k,'unknown parent: '+k)
            names = {'parent': items[parent].short, 'child': p.short}
            pattern = spec.get('section_reason', '“{parent}” includes “{child}”.')
            why = re.sub(r'\{(parent|child)\}', lambda m: names[m[1]], line(pattern))
            if declared:
                why=spec.get('parent_reason','x-nsz-parent → {parent}').replace('{parent}',declared)
            p.section = {'from':parent, 'rel':'section','why':line(p.config.get('why', why))}
    contents=contents_pages(items)
    for p in items.values():
        # An input from the same section already leads here. The index still sets
        # the order. The contents always link to their own areas and topics.
        near = any(q.parent==p.parent or q.id==p.parent for q in inputs(p,items))
        if p.section and ('parent' in p.config or p.id in contents or not near):
            p.links.append(p.section)
    attach_references(items,spec.get('references',[]),warnings)
    attach_links(items)
    check_editions(items,warnings)
    # The author owns the text. Say that it repeats an address the field left out.
    private = {ref for p in items.values() for ref in p.withheld}
    repeated = sum(any(ref in p.body for ref in private) for p in items.values())
    if repeated:
        warnings.add('addresses left out of x-materials remain in the text of pages: '+str(repeated))
    order,walk=linearize(items)
    title=line(spec.get('title') or items[order[0]].title)
    pack(folder/'project.md', {'schema':'meatmap/1','id':spec.get('id','okf')},'# '+title)
    for key in order:
        items[key].write(folder)
    course=goals(items,warnings)
    views=spec.get('views',{'main':{}})
    need('main' in views, 'missing main view')
    for key,view in views.items():
        fields(view,'initial title groups paths','view')
        need(ID.fullmatch(key),'invalid view name')
        start=view.get('initial', order[0] if key=='main' else key)
        need(start in items,'missing initial document')
        visible=order if key=='main' else walk(start)
        listed=view.get('groups',[])
        if listed=='auto':
            # Every topic folds once it has two pages of its own. An area only
            # holds topics, so it stays open above them.
            areas={items[k].parent for k in contents if len(walk(k))>1}
            listed=[k for k in visible if k in contents and k not in areas and len(walk(k))>2]
        groups=[dict(id=g,members=walk(g)[1:]) for g in listed]
        for g in groups:
            need(len(g['members'])>1,'a group needs at least two pages: '+g['id'])
        header=dict(id=key,initial=start,order=visible,groups=groups)
        if 'paths' in view:
            header['paths']=view['paths']
        if key=='main' and course:
            header['goals']=course
        pack(folder/'views'/(key+'.md'),header,'# '+line(view.get('title') or (title if key=='main' else items[start].short)))
    return {'documents':len(items), 'links':sum(len(p.links) for p in items.values()),
            'materials':sum(len(p.materials) for p in items.values()),
            'withheld':sum(len(p.withheld) for p in items.values()),
            'paths':len(views['main'].get('paths',[])), 'view_files':len(views),
            'warnings':sorted(warnings),
            'pages':{key:dict(source=p.src.name,path=p.path,parent=p.parent,sha256=digest(p.src.docs[p.path]))
                     for key,p in items.items()}}
