// Search, the mobile menu, copy buttons and the offline copy. No dependencies, no outside requests.
'use strict';
const root = document.documentElement;
root.classList.add('js');

/* ---------- menu ---------- */
const menu = document.getElementById('menu');
const side = document.getElementById('side');
const setMenu = (open) => {
  menu.setAttribute('aria-expanded', String(open));
  side.classList.toggle('open', open);
};
menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
side.addEventListener('click', (event) => {
  if (event.target.closest('a')) setMenu(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && side.classList.contains('open')) {
    setMenu(false);
    menu.focus();
  }
});
const current = side.querySelector('[aria-current]');
if (current && side.scrollHeight > side.clientHeight) side.scrollTop = current.offsetTop - side.clientHeight / 3;

/* ---------- on this page: open beside the text on wide screens ---------- */
const toc = document.querySelector('.toc');
if (toc && matchMedia('(min-width: 82rem)').matches) toc.open = true;

/* ---------- copy buttons ---------- */
for (const pre of document.querySelectorAll('pre')) {
  const wrap = document.createElement('div');
  wrap.className = 'code';
  pre.before(wrap);
  wrap.append(pre);
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Copy';
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      button.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(pre);
      button.textContent = 'Selected';
    }
    setTimeout(() => (button.textContent = 'Copy'), 2000);
  });
  wrap.append(button);
}

/* ---------- search ---------- */
const box = document.getElementById('q');
const clear = document.getElementById('clear');
const panel = document.querySelector('.search .panel');
const list = document.getElementById('results');
const status = document.getElementById('status');
const LIMIT = 20;
let entries = null;
let loading = null;
let selected = -1;

// One character in, one character out, so positions found here fit the original text.
const fold = (text) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
const wordsOf = (query) => [...new Set(fold(query).split(/\s+/).filter(Boolean))];

function load() {
  loading ??= fetch(document.body.dataset.index)
    .then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    })
    .then((data) => {
      entries = data.map((e, order) => ({
        ...e,
        order,
        title: fold(e.t),
        head: fold(e.h),
        body: fold(e.x),
        code: fold(e.c),
      }));
      render();
    })
    .catch(() => {
      loading = null;
      status.textContent = 'Search could not load. Check the connection and try again.';
    });
  return loading;
}

const startsWord = (text, word) => {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1])) return true;
  }
  return false;
};

// Every word must appear somewhere. A heading counts most, then the page title, then the text.
function find(words, phrase) {
  const found = [];
  for (const e of entries) {
    let score = 0;
    let all = true;
    for (const word of words) {
      let points = 0;
      if (e.head.includes(word)) points += startsWord(e.head, word) ? 100 : 60;
      if (e.title.includes(word)) points += startsWord(e.title, word) ? 30 : 20;
      const inBody = e.body.split(word).length - 1;
      if (inBody) points += Math.min(inBody, 5) + (startsWord(e.body, word) ? 4 : 1);
      if (e.code.includes(word)) points += 3;
      if (!points) {
        all = false;
        break;
      }
      score += points;
    }
    if (!all) continue;
    if (words.length > 1) {
      if (e.head.includes(phrase)) score += 200;
      else if (e.body.includes(phrase)) score += 15;
    }
    found.push({ e, score });
  }
  return found.sort((a, b) => b.score - a.score || a.e.order - b.e.order);
}

// Adds text to `parent` with the words marked. Only text nodes: nothing is ever parsed as HTML.
function mark(parent, text, words) {
  const low = fold(text);
  let at = 0;
  while (at < text.length) {
    let next = -1;
    let length = 0;
    for (const word of words) {
      const i = low.indexOf(word, at);
      if (i >= 0 && (next < 0 || i < next || (i === next && word.length > length))) {
        next = i;
        length = word.length;
      }
    }
    if (next < 0) break;
    parent.append(text.slice(at, next));
    const hit = document.createElement('mark');
    hit.textContent = text.slice(next, next + length);
    parent.append(hit);
    at = next + length;
  }
  parent.append(text.slice(at));
}

function snippet(e, words) {
  const first = (low) => Math.min(...words.map((w) => low.indexOf(w)).filter((i) => i >= 0), Infinity);
  let text = e.x;
  let at = first(e.body);
  if (at === Infinity && first(e.code) !== Infinity) {
    text = e.c;
    at = first(e.code);
  }
  if (at === Infinity) at = 0;
  let from = Math.max(0, at - 50);
  if (from) from = text.indexOf(' ', from) + 1 || from;
  const to = Math.min(text.length, from + 150);
  return (from ? '…' : '') + text.slice(from, to) + (to < text.length ? '…' : '');
}

const show = (open) => {
  panel.hidden = !open;
  box.setAttribute('aria-expanded', String(open));
  if (!open) select(-1);
};

function select(index) {
  const options = list.children;
  selected = options.length && index >= 0 ? index % options.length : -1;
  [...options].forEach((option, i) => option.setAttribute('aria-selected', String(i === selected)));
  if (selected >= 0) {
    box.setAttribute('aria-activedescendant', options[selected].id);
    options[selected].scrollIntoView({ block: 'nearest' });
  } else box.removeAttribute('aria-activedescendant');
}

function render() {
  const words = wordsOf(box.value);
  clear.hidden = !box.value;
  list.replaceChildren();
  selected = -1;
  box.removeAttribute('aria-activedescendant');
  if (!words.length) return show(false);
  show(true);
  if (!entries) {
    status.textContent = 'Loading…';
    return;
  }
  const found = find(words, fold(box.value).trim().replace(/\s+/g, ' '));
  status.textContent = !found.length
    ? 'No results. Try fewer or shorter words.'
    : found.length > LIMIT
      ? `The best ${LIMIT} of ${found.length} results`
      : `${found.length} ${found.length === 1 ? 'result' : 'results'}`;
  found.slice(0, LIMIT).forEach(({ e }, i) => {
    const link = document.createElement('a');
    link.id = `result-${i}`;
    link.href = e.a ? `${e.p}#${e.a}` : e.p;
    link.setAttribute('role', 'option');
    link.setAttribute('aria-selected', 'false');
    link.tabIndex = -1;
    const title = document.createElement('small');
    mark(title, e.t, words);
    const head = document.createElement('b');
    mark(head, e.h, words);
    const text = document.createElement('span');
    mark(text, snippet(e, words), words);
    link.append(title, head, text);
    list.append(link);
  });
}

box.addEventListener('focus', () => {
  load();
  render();
});
box.addEventListener('input', () => {
  load();
  render();
});
box.addEventListener('keydown', (event) => {
  const count = list.children.length;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (panel.hidden) return render();
    const down = event.key === 'ArrowDown';
    if (count) select(down ? selected + 1 : selected <= 0 ? count - 1 : selected - 1);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    (list.children[selected] ?? list.children[0])?.click();
  } else if (event.key === 'Escape') {
    // First closes the results, then empties the field.
    event.preventDefault();
    if (!panel.hidden) show(false);
    else {
      box.value = '';
      render();
    }
  }
});
clear.addEventListener('click', () => {
  box.value = '';
  render();
  box.focus();
});
list.addEventListener('click', (event) => {
  if (event.target.closest('a')) {
    show(false);
    box.blur();
  }
});
document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.search')) show(false);
});
box.closest('.search').addEventListener('focusout', (event) => {
  if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) show(false);
});
document.addEventListener('keydown', (event) => {
  const typing = event.target.closest?.('input, textarea, select, [contenteditable]');
  const slash = event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey;
  const ctrlK = event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey) && !event.altKey;
  if (!slash && !ctrlK) return;
  event.preventDefault();
  box.focus();
  box.select();
});

/* ---------- offline copy ---------- */
if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
