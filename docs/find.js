// Filters the contents by chapter title, summary and section titles.
const box = document.getElementById('q');
const chapters = [...document.querySelectorAll('.chapters > li')];
box.addEventListener('input', () => {
  const words = box.value.toLowerCase().split(/\s+/).filter(Boolean);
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
