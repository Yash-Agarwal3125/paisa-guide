"""Builds the guide: content/*.html fragments + img/*.webp + static/ -> docs/. Usage: python build.py

docs/ is deleted first. It fails (exit 1) on dead links or anchors, missing pictures, duplicate ids or
routes, unbalanced tags, and pages missing from the navigation or the search index.
"""
import hashlib, html, json, re, shutil, sys
from html.parser import HTMLParser
from pathlib import Path
from PIL import Image

W = Path(__file__).parent
S = W / 'docs'

# The navigation. Every file in content/ (NN-name.html -> name.html) must be listed exactly once.
GROUPS = [
    ('use', 'Using the app', ['start', 'overview', 'transactions', 'accounts', 'budgets', 'recurring',
        'goals', 'debts', 'purchases-documents', 'reports', 'backup', 'settings', 'troubleshooting']),
    ('vault', 'Desktop Vault', ['vault', 'vault-use', 'vault-cleanup', 'vault-recovery']),
    ('how', 'How it works underneath', ['architecture', 'data', 'encryption', 'threat-model',
        'backup-format', 'calculations', 'offline-hosting']),
    ('dev', 'For developers', ['developer', 'release', 'disaster']),
]

CSP = ("default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; "
       "base-uri 'none'; form-action 'none'")
VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
FORBIDDEN = {'script', 'style', 'iframe', 'h1', 'html', 'head', 'body', 'link', 'meta', 'svg', 'form', 'input'}
BLOCK = {'p', 'li', 'td', 'th', 'tr', 'div', 'h2', 'h3', 'h4', 'summary', 'details', 'figcaption',
         'figure', 'pre', 'br', 'ul', 'ol', 'table', 'dt', 'dd'}

E = html.escape
problems = []


class Scan(HTMLParser):
    """Checks one fragment and collects its ids, links, pictures and searchable text."""

    def __init__(self, name):
        super().__init__(convert_charrefs=True)
        self.name, self.stack, self.ids, self.links, self.imgs = name, [], [], [], []
        self.text, self.code = [], []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in FORBIDDEN or any(k == 'style' or k.startswith('on') for k in a):
            problems.append(f'{self.name}: not allowed <{tag} {" ".join(a)}>')
        parent = self.stack[-1] if self.stack else None
        if tag in ('p', 'div', 'h3', 'details') and parent in ('table', 'thead', 'tbody', 'tr', 'ul', 'ol'):
            problems.append(f'{self.name}: line {self.getpos()[0]}: <{tag}> directly inside <{parent}>')
        if 'id' in a:
            self.ids.append(a['id'])
        if 'href' in a:
            self.links.append(a['href'] or '')
        if tag == 'img':
            self.imgs.append(a.get('src') or '')
            if not a.get('alt'):
                problems.append(f'{self.name}: picture without alt text {a.get("src")}')
            self.text.append(f' {a.get("alt", "")} ')
        if tag in BLOCK:
            self.text.append(' ')
        if tag not in VOID:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag in BLOCK:
            self.text.append(' ')
        if tag in VOID:
            return
        if not self.stack or self.stack[-1] != tag:
            problems.append(f'{self.name}: line {self.getpos()[0]}: </{tag}> does not close <{self.stack[-1] if self.stack else "nothing"}>')
            if tag in self.stack:
                del self.stack[len(self.stack) - 1 - self.stack[::-1].index(tag):]
            return
        self.stack.pop()

    def handle_data(self, data):
        self.text.append(data)
        if 'code' in self.stack or 'pre' in self.stack:
            self.code.append(data + ' ')


def scan(name, fragment):
    s = Scan(name)
    s.feed(fragment)
    s.close()
    return s


squash = lambda parts: ' '.join(''.join(parts).split())
plain = lambda fragment: squash(scan('heading', fragment).text)
slug = lambda text: re.sub(r'[^a-z0-9]+', '-', text.lower().replace('’', '').replace("'", '')).strip('-')


def add_h3_ids(body):
    """Gives every h3 without an id one made from its section and its words."""
    used = set(re.findall(r'\bid="([^"]+)"', body))
    section = ''

    def give(m):
        nonlocal section
        level, attrs, inner = m[1], m[2], m[3]
        found = re.search(r'\bid="([^"]+)"', attrs)
        if level == '2':
            section = found[1] if found else ''
            return m[0]
        if found:
            return m[0]
        base = '-'.join(x for x in (section, slug(plain(inner))[:48].strip('-')) if x)
        new, n = base, 1
        while new in used:
            n += 1
            new = f'{base}-{n}'
        used.add(new)
        return f'<h3 id="{new}"{attrs}>{inner}</h3>'

    return re.sub(r'<h([23])([^>]*)>(.*?)</h\1>', give, body, flags=re.S)


# ---------------------------------------------------------------- read and check the chapters
pages = {}
for f in sorted((W / 'content').glob('*.html')):
    raw = f.read_text(encoding='utf8').strip()
    head = re.match(r'<!--\s*title:\s*(.*?)\s*\|\s*summary:\s*(.*?)\s*-->', raw)
    if not head:
        problems.append(f'{f.name}: no title line')
        continue
    route = re.sub(r'^\d+-', '', f.stem)
    if route in pages or route == 'index':
        problems.append(f'{f.name}: duplicate route {route}.html')
        continue
    body = add_h3_ids(raw[head.end():])
    s = scan(f.name, body)
    if s.stack:
        problems.append(f'{f.name}: never closed {s.stack}')
    for i in sorted({i for i in s.ids if s.ids.count(i) > 1}):
        problems.append(f'{f.name}: duplicate id {i}')
    for i in {'q', 'side', 'menu', 'main', 'results', 'clear', 'status'} & set(s.ids):
        problems.append(f'{f.name}: id "{i}" is used by the page frame')
    for h in re.findall(r'<h2(?![^>]*\bid=)[^>]*>', body):
        problems.append(f'{f.name}: h2 without id')
    pages[route] = dict(file=f'{route}.html', source=f.name, title=html.unescape(head[1]),
                        summary=html.unescape(head[2]), body=body, ids=set(s.ids), links=s.links, imgs=s.imgs)

listed = [r for _, _, routes in GROUPS for r in routes]
for r in sorted(set(pages) - set(listed)):
    problems.append(f'{pages[r]["source"]}: page is missing from the navigation (GROUPS)')
for r in sorted(set(listed) - set(pages)):
    problems.append(f'navigation lists {r}, but there is no such chapter')
for r in sorted({r for r in listed if listed.count(r) > 1}):
    problems.append(f'navigation lists {r} twice')

# Links and anchors, across pages.
for r, p in pages.items():
    for h in p['links']:
        if re.match(r'(https?:)?//|mailto:', h):
            if not h.startswith('https://'):
                problems.append(f'{p["source"]}: link must be https: {h}')
            continue
        target, _, anchor = h.partition('#')
        if target in ('', './', 'index.html'):
            if target == '' and anchor not in p['ids']:
                problems.append(f'{p["source"]}: dead anchor #{anchor}')
            elif target and anchor and anchor not in {g for g, _, _ in GROUPS}:
                problems.append(f'{p["source"]}: dead anchor {h}')
            continue
        other = pages.get(target[:-5]) if target.endswith('.html') else None
        if not other:
            problems.append(f'{p["source"]}: dead link {h}')
        elif anchor and anchor not in other['ids']:
            problems.append(f'{p["source"]}: dead anchor {h}')
    for src in p['imgs']:
        m = re.fullmatch(r'img/([\w-]+)\.webp', src)
        if not m or not (W / 'img' / f'{m[1]}.webp').exists():
            problems.append(f'{p["source"]}: missing picture {src}')

# ---------------------------------------------------------------- search index: one entry per section
index = []
for r in listed:
    if r not in pages:
        continue
    p = pages[r]
    for part in re.split(r'(?=<h[23][\s>])', p['body']):
        m = re.match(r'<h[23][^>]*\bid="([^"]+)"[^>]*>(.*?)</h[23]>', part, re.S)
        s = scan(p['source'], part[m.end():] if m else part)
        s_text, s_code = squash(s.text), squash(s.code)
        if m:
            index.append(dict(p=p['file'], t=p['title'], h=plain(m[2]), a=m[1], x=s_text, c=s_code))
        else:  # the words before the first heading, with the summary
            index.append(dict(p=p['file'], t=p['title'], h=p['title'], a='', x=f'{p["summary"]} {s_text}'.strip(), c=s_code))
for r in listed:
    if r in pages and not any(e['p'] == pages[r]['file'] for e in index):
        problems.append(f'{r}: page is missing from the search index')

# ---------------------------------------------------------------- write
if S.exists():
    shutil.rmtree(S)
(S / 'img').mkdir(parents=True)


def write(name, text):
    (S / name).write_text(text, encoding='utf8', newline='\n')


read = lambda path: (W / path).read_text(encoding='utf8')
index_json = json.dumps(index, ensure_ascii=False, separators=(',', ':'))
css, js = read('style.css'), read('static/site.js')
V = hashlib.sha256((css + js + index_json).encode('utf8')).hexdigest()[:10]
write('style.css', css)
write('site.js', js)
write('search-index.json', index_json)

SEARCH_ICON = ('<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" '
               'stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>')


def sidebar(current):
    here = ' aria-current="page"'
    out = [f'<nav id="side" class="side" aria-label="All pages"><a href="./"{here if current is None else ""}>Contents</a>']
    for key, title, routes in GROUPS:
        out.append(f'<p>{E(title)}</p><ul>')
        for r in routes:
            if r in pages:
                out.append(f'<li><a href="{pages[r]["file"]}"{here if r == current else ""}>{E(pages[r]["title"])}</a></li>')
        out.append('</ul>')
    return ''.join(out) + '</nav>'


def page(title, main, desc, current):
    return f'''<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="{CSP}">
<title>{E(title)}</title>
<meta name="description" content="{E(desc)}">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta name="format-detection" content="telephone=no">
<meta name="apple-mobile-web-app-title" content="Paisa guide">
<meta name="theme-color" content="#f5f2ea" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#101210" media="(prefers-color-scheme: dark)">
<link rel="stylesheet" href="style.css?v={V}">
<script src="site.js?v={V}" defer></script>
</head>
<body data-index="search-index.json?v={V}">
<a class="skip" href="#main">Skip to content</a>
<header class="bar">
<button type="button" id="menu" class="menu" aria-expanded="false" aria-controls="side">Menu</button>
<a class="brand" href="./">Paisa guide</a>
<div class="search" role="search">
{SEARCH_ICON}
<input id="q" type="search" placeholder="Search Paisa documentation..." aria-label="Search Paisa documentation" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" role="combobox" aria-expanded="false" aria-controls="results" aria-autocomplete="list">
<button type="button" id="clear" aria-label="Clear search" hidden>×</button>
<div class="panel" hidden><p id="status" role="status"></p><div id="results" role="listbox" aria-label="Search results"></div></div>
</div>
</header>
<div class="layout">
{sidebar(current)}
<main id="main">
{main}
</main>
</div>
</body>
</html>
'''


used_imgs = set()


def finish_body(body):
    def img(t):
        n = re.search(r'src="img/([\w-]+)\.webp"', t[0])
        if not n or not (W / 'img' / f'{n[1]}.webp').exists():
            return ''
        w, h = Image.open(W / 'img' / f'{n[1]}.webp').size
        used_imgs.add(n[1])
        shutil.copyfile(W / 'img' / f'{n[1]}.webp', S / 'img' / f'{n[1]}.webp')
        return t[0].replace('<img ', f'<img width="{w}" height="{h}" loading="lazy" decoding="async"' + (' class="wide" ' if w > h else ' '))

    body = re.sub(r'<img [^>]*>', img, body)
    return body.replace('<table>', '<div class="scroll" tabindex="0"><table>').replace('</table>', '</table></div>')


order = [r for r in listed if r in pages]
for k, r in enumerate(order):
    c = pages[r]
    group = next((key, title) for key, title, routes in GROUPS if r in routes)
    toc = ''.join(f'<li><a href="#{e["a"]}">{E(e["h"])}</a></li>' for e in index
                  if e['p'] == c['file'] and e['a'] and re.search(rf'<h2[^>]*id="{re.escape(e["a"])}"', c['body']))
    prev = pages[order[k - 1]] if k else None
    nxt = pages[order[k + 1]] if k + 1 < len(order) else None
    nav = ((f'<a class="prev" href="{prev["file"]}"><small>Previous</small>{E(prev["title"])}</a>' if prev else '')
           + (f'<a class="nxt" href="{nxt["file"]}"><small>Next</small>{E(nxt["title"])}</a>' if nxt else ''))
    write(c['file'], page(f'{c["title"]} – Paisa guide', f'''<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="./">Contents</a></li><li><a href="./#{group[0]}">{E(group[1])}</a></li><li aria-current="page">{E(c["title"])}</li></ol></nav>
<h1>{E(c["title"])}</h1>
<p class="lead">{E(c["summary"])}</p>
<details class="toc"><summary>On this page</summary><ol>{toc}</ol></details>
{finish_body(c["body"])}
<nav class="next" aria-label="Chapters">{nav}</nav>''', c['summary'], r))


def listing(routes):
    out = ['<ul class="chapters">']
    for r in routes:
        if r not in pages:
            continue
        c = pages[r]
        heads = [(i, plain(t)) for i, t in re.findall(r'<h2[^>]*\bid="([^"]+)"[^>]*>(.*?)</h2>', c['body'], re.S)]
        rows = ''.join(f'<li><a href="{c["file"]}#{i}">{E(t)}</a></li>' for i, t in heads)
        out.append(f'<li><a href="{c["file"]}">{E(c["title"])}<small>{E(c["summary"])}</small></a><details><summary>{len(heads)} sections</summary><ul>{rows}</ul></details></li>')
    return ''.join(out) + '</ul>'


sections = ''.join(f'<h2 id="{key}">{E(title)}</h2>\n{listing(routes)}\n' for key, title, routes in GROUPS)
write('index.html', page('Paisa guide', f'''<div class="cover"><h1>Paisa guide</h1><p>Every feature with pictures, then how it all works underneath. All names and figures shown are invented.</p></div>
{sections}''', 'How to use Paisa and how it works.', None))
write('.nojekyll', '')

# The service worker: precaches everything, under a name that changes with the content.
files = sorted(p.relative_to(S).as_posix() for p in S.rglob('*') if p.is_file() and p.name != '.nojekyll')
digest = hashlib.sha256()
for name in files:
    digest.update(name.encode() + b'\0' + (S / name).read_bytes() + b'\0')
versioned = {'style.css', 'site.js', 'search-index.json'}
urls = ['./'] + [f'{n}?v={V}' if n in versioned else n for n in files]
worker = read('static/sw.js')
digest.update(worker.encode('utf8'))
write('sw.js', worker.replace('__VERSION__', digest.hexdigest()[:12]).replace('__FILES__', json.dumps(urls)))

words = len(' '.join(e['h'] + ' ' + e['x'] for e in index).split())
unused = sorted({p.stem for p in (W / 'img').glob('*.webp')} - used_imgs)
size = lambda names: sum((S / n).stat().st_size for n in names)
print(f'{len(pages)} chapters, {len(index)} sections, {words} words, {len(used_imgs)} pictures; unused: {unused}')
print(f'search index {(S / "search-index.json").stat().st_size / 1024:.0f} KiB; offline copy {size(files) / 1048576:.1f} MiB in {len(urls)} requests')
print('\n'.join(problems) or 'no problems')
sys.exit(bool(problems))
