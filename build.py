"""Builds the guide: content/*.html fragments + img/*.webp -> site/. Usage: python build.py"""
import html, re, shutil, sys
from pathlib import Path
from PIL import Image
W = Path(__file__).parent; S = W / 'docs'; problems = []
if S.exists(): shutil.rmtree(S)
(S / 'img').mkdir(parents=True); shutil.copy(W / 'style.css', S)
CSP = "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'"
def page(title, body, desc):
    return f'''<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="{CSP}">
<title>{html.escape(title)}</title>
<meta name="description" content="{html.escape(desc)}">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta name="format-detection" content="telephone=no">
<meta name="apple-mobile-web-app-title" content="Paisa guide">
<meta name="theme-color" content="#f5f2ea" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#101210" media="(prefers-color-scheme: dark)">
<link rel="stylesheet" href="style.css">
</head>
<body>
{body}
</body>
</html>
'''
plain = lambda s: html.unescape(re.sub(r'<[^>]+>', '', s)).strip()
chapters = []
for f in sorted((W / 'content').glob('*.html')):
    raw = f.read_text(encoding='utf8').strip(); m = re.match(r'<!--\s*title:\s*(.*?)\s*\|\s*summary:\s*(.*?)\s*-->', raw)
    if not m: problems.append(f'{f.name}: no title line'); continue
    body = raw[m.end():]
    for bad in re.findall(r'<(script|style|iframe|h1|html|body|link|svg)\b|\s(on\w+|style)=', body): problems.append(f'{f.name}: not allowed {bad}')
    ids = re.findall(r'\bid="([^"]+)"', body)
    if len(ids) != len(set(ids)): problems.append(f'{f.name}: repeated id')
    for h in re.findall(r'href="([^"]+)"', body):
        if h.startswith('#') and h[1:] not in ids: problems.append(f'{f.name}: dead link {h}')
    for tag in ('div', 'ol', 'ul', 'li', 'table', 'details', 'figure', 'p', 'b', 'strong', 'code', 'h2', 'h3'):
        if len(re.findall(rf'<{tag}[\s>]', body)) != body.count(f'</{tag}>'): problems.append(f'{f.name}: unbalanced <{tag}>')
    def img(t):
        n = re.search(r'src="img/([\w-]+)\.webp"', t[0])
        if not n or not (W / f'img/{n[1]}.webp').exists(): problems.append(f'{f.name}: missing picture {t[0][:70]}'); return ''
        w, h = Image.open(W / f'img/{n[1]}.webp').size; shutil.copy(W / f'img/{n[1]}.webp', S / 'img')
        return t[0].replace('<img ', f'<img width="{w}" height="{h}" loading="lazy" decoding="async"' + (' class="wide" ' if w > h else ' '))
    body = re.sub(r'<img [^>]*>', img, body)
    body = body.replace('<table>', '<div class="scroll"><table>').replace('</table>', '</table></div>')
    chapters.append(dict(file=f.name[3:], n=int(f.name[:2]), title=html.unescape(m[1]), summary=html.unescape(m[2]), body=body,
        heads=[(i, plain(t)) for i, t in re.findall(r'<h2 id="([^"]+)">(.*?)</h2>', body, re.S)]))
E = html.escape
for k, c in enumerate(chapters):
    toc = ''.join(f'<li><a href="#{i}">{E(t)}</a></li>' for i, t in c['heads'])
    prev, nxt = (chapters[k - 1] if k else None), (chapters[k + 1] if k + 1 < len(chapters) else None)
    nav = (f'<a href="{prev["file"]}"><small>Previous</small>{E(prev["title"])}</a>' if prev else '') + (f'<a href="{nxt["file"]}"><small>Next</small>{E(nxt["title"])}</a>' if nxt else '')
    (S / c['file']).write_text(page(f'{c["title"]} – Paisa guide', f'''<nav class="bar" aria-label="Guide"><a href="./">‹ Contents</a><span>{E(c["title"])}</span></nav>
<main>
<h1>{E(c["title"])}</h1>
<p class="lead">{E(c["summary"])}</p>
<details class="toc"><summary>On this page</summary><ol>{toc}</ol></details>
{c["body"]}
<nav class="next" aria-label="Chapters">{nav}</nav>
</main>''', c['summary']), encoding='utf8')
def listing(items):
    return '<ul class="chapters">' + ''.join(f'<li><a href="{c["file"]}">{E(c["title"])}<small>{E(c["summary"])}</small></a><details><summary>{len(c["heads"])} sections</summary><ul>' + ''.join(f'<li><a href="{c["file"]}#{i}">{E(t)}</a></li>' for i, t in c['heads']) + '</ul></details></li>' for c in items) + '</ul>'
use, how = [c for c in chapters if c['n'] < 20], [c for c in chapters if c['n'] >= 20]
(S / 'index.html').write_text(page('Paisa guide', f'''<main>
<div class="cover"><h1>Paisa guide</h1><p>Every feature with pictures, then how it all works underneath. All names and figures shown are invented.</p></div>
<label for="q"><strong>Find a topic</strong></label>
<input id="q" type="search" placeholder="refund, backup, encryption" autocomplete="off">
<p id="none" hidden>No section title matches. Try a shorter word.</p>
<h2 id="use">Using the app</h2>
{listing(use)}
<h2 id="how">How it works underneath</h2>
{listing(how)}
</main>
<script src="find.js" defer></script>''', 'How to use Paisa and how it works.'), encoding='utf8')
(S / 'find.js').write_text('''// Filters the contents by chapter title, summary and section titles.
const box = document.getElementById('q');
const chapters = [...document.querySelectorAll('.chapters > li')];
box.addEventListener('input', () => {
  const words = box.value.toLowerCase().split(/\\s+/).filter(Boolean);
  const has = (text) => words.every((word) => text.toLowerCase().includes(word));
  let found = 0;
  for (const chapter of chapters) {
    const own = has(chapter.querySelector('a').textContent);
    let inside = 0;
    for (const row of chapter.querySelectorAll('details li')) {
      row.hidden = words.length > 0 && !own && !has(row.textContent);
      if (!row.hidden) inside += 1;
    }
    chapter.hidden = !own && inside === 0;
    chapter.querySelector('details').open = words.length > 0 && !own;
    if (!chapter.hidden) found += 1;
  }
  document.getElementById('none').hidden = found > 0;
});
''', encoding='utf8')
(S / '.nojekyll').write_text('')
text = ' '.join(p.read_text(encoding='utf8') for p in S.glob('*.html'))
used = set(re.findall(r'img/([\w-]+)\.webp', text)); allp = {p.stem for p in (W / 'img').glob('*.webp')}
print(len(chapters), 'chapters,', len(re.sub(r'<[^>]+>', ' ', text).split()), 'words,', len(used), 'pictures; unused:', sorted(allp - used))
print('\n'.join(problems) or 'no problems'); sys.exit(bool(problems))
