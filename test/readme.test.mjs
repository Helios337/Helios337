import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { toGuide } from '../docs/js/guide.js';
import { toIndex } from '../docs/js/shelf.js';
import { allBooks, between, bookBlock, escape, readGuides, tree } from '../scripts/readme.mjs';

const book = (name, entries = ['a.txt'], more = {}) => ({
  name, about: 'About it', language: 'Python', licence: '', created: '2026-01-01T00:00:00Z', pushed: '2026-01-01T00:00:00Z', branch: 'main',
  index: toIndex(entries.map((path) => ({ path, type: 'blob', size: 1 }))), ...more,
});

test('names and descriptions cannot add HTML, Markdown or mentions', () => {
  const hostile = '</details><img src=x onerror=alert(1)> [a](b) `c` @someone **d** <!-- books:end -->';
  const text = bookBlock(book('ok', ['<b>.txt', '`x`.md'], { about: hostile }));
  assert.equal(text.match(/<\/details>/g).length, 1);
  assert.ok(!text.includes('<img src=x') && !text.includes('@someone') && !text.includes('[a](b)') && !text.includes('books:end -->'));
  assert.ok(text.includes('&lt;b&gt;.txt'));
});

test('the heading goes to the repository', () => {
  assert.match(bookBlock(book('llm_observability')), /<h3><a href="https:\/\/github\.com\/Helios337\/llm_observability">llm&#95;observability<\/a><\/h3>/);
});

test('a book shows the first commands of its guide, and they stay text', () => {
  const guide = { chapters: [
    { key: 'what', title: 'What it does', blocks: [] },
    { key: 'run', title: 'How to run it', blocks: [{ type: 'code', text: 'npm install\n\n  npm start  # </pre><img src=x>' }, { type: 'code', text: Array(20).fill('more').join('\n') }] },
  ] };
  const text = bookBlock(book('x'), guide);
  assert.ok(text.includes('npm install\n\n  npm start  &#35; &lt;/pre&gt;&lt;img src=x&gt;\n</pre>'));
  assert.ok(!text.includes('more\nmore') && !text.includes('How to test it'));
  assert.ok(text.includes('#x/what">Read its illustrated guide'));
  assert.ok(bookBlock(book('x')).includes('#x">Open it on the desk'));
});

test('a warning in the README is shown above the commands', () => {
  const text = bookBlock(book('x'), toGuide('# X\n\n> [!WARNING]\n> Does not run yet.\n> `a.py` is missing.\n\nWords.\n\n## Usage\n\n```bash\nmake\n```', { owner: 'Helios337', name: 'x', branch: 'main' }));
  assert.ok(text.includes('<b>Warning:</b> Does not run yet. a.py is missing.</p>'), text);
  assert.ok(text.indexOf('Warning:') < text.indexOf('make'));
});

test('an empty repository says so instead of showing an empty index', () => {
  const text = bookBlock(book('empty', []));
  assert.ok(text.includes('The pages are blank') && !text.includes('<pre>'));
});

test('an index is cut short and says how much is left', () => {
  const lines = tree(book('big', Array.from({ length: 90 }, (_, i) => `f${String(i).padStart(2, '0')}.txt`))).split('\n');
  assert.ok(lines.length <= 31);
  assert.match(lines.at(-1), /60 more/);
});

test('every index entry is on its own line, with folders opened inside', () => {
  const text = tree(book('x', ['src/a.js', 'src/b.js', 'z.md'])).replace(/<[^>]+>/g, '');
  assert.deepEqual(text.split('\n').map((line) => line.split(/ {2,}(?=\d)/)), [
    ['├── src/', '2 files'], ['│   ├── a.js', '1 B'], ['│   └── b.js', '1 B'], ['└── z.md', '1 B'],
  ]);
});

test('the newest books come first and the rest are folded away', () => {
  const many = Array.from({ length: 15 }, (_, i) => book(`b${i}`, ['a'], { pushed: `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z` }));
  const text = allBooks(many);
  assert.ok(text.indexOf('>b14<') < text.indexOf('>b3<'));
  assert.ok(text.indexOf('3 more books') > text.indexOf('>b3<') && text.indexOf('3 more books') < text.indexOf('>b2<'));
  assert.ok(!allBooks(many.slice(0, 2)).includes('more book'));
});

test('projects without a book are mentioned only when there are any', () => {
  assert.ok(!allBooks([book('a')]).includes('The shelf is full'));
  assert.match(allBooks([book('a')], {}, 1), /one more project \[on my profile\]\(https:\/\/github\.com\/Helios337\?tab=repositories\)/);
  assert.match(allBooks([book('a')], {}, 4), /4 more projects/);
});

test('only the part between the marks is replaced', () => {
  const text = 'before\n<!-- books:start -->\nold\n<!-- books:end -->\nafter';
  assert.equal(between(text, 'books', 'new'), 'before\n<!-- books:start -->\nnew\n<!-- books:end -->\nafter');
  assert.throws(() => between('nothing', 'books', 'x'), /lost its "books" marks/);
});

test('the README, the pictures and the saved catalogue agree', async () => {
  const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const { books, others } = JSON.parse(await read('docs/catalogue.json'));
  const readme = await read('README.md');
  assert.equal(readme, between(readme, 'books', allBooks(books, await readGuides(books), others)));
  const drawn = JSON.parse(await read('assets/drawn.json'));
  assert.deepEqual(Object.keys(drawn.books).sort(), books.map((b) => b.name).sort());
  for (const { name } of books) await readFile(new URL(`../assets/books/${encodeURIComponent(name)}.webp`, import.meta.url));
  assert.ok(readme.length < 480 * 1024, 'GitHub stops showing a README above 512 KB');
});

test('escape keeps ordinary words readable', () => {
  assert.equal(escape("Energy & price, 2.5 GB, don't"), "Energy &amp; price, 2.5 GB, don't");
});
