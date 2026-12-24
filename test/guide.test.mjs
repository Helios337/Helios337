import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { readFlow, toGuide } from '../docs/js/guide.js';
import { flat, inline, parse } from '../docs/js/markdown.js';
import { kindsOf, readmePath, toIndex } from '../docs/js/shelf.js';
import { dimensions } from '../scripts/picture.mjs';

const about = { owner: 'Helios337', name: 'x', branch: 'main' };
const guide = (text, more) => toGuide(text, { ...about, ...more });
const chapter = (text, key) => guide(text).chapters.find((c) => c.key === key);

test('marks inside a line are read, and names with _ stay whole', () => {
  assert.deepEqual(inline('a **b** `c_d` and _e_ in snake_case_name'), ['a ', ['b', 'b'], ' ', ['c', 'c_d'], ' and ', ['i', 'e'], ' in snake_case_name']);
  assert.deepEqual(inline('see [the `docs`](docs/A.md). https://a.b/c_d.'), ['see ', ['a', 'the docs', 'docs/A.md'], '. ', ['a', 'https://a.b/c_d', 'https://a.b/c_d'], '.']);
  assert.equal(flat(inline('3 < 4 &amp; 5 &#62; 4, \\*not\\* bold')), '3 < 4 & 5 > 4, *not* bold');
});

test('tags leave the text, but code words keep what stands in < >', () => {
  assert.deepEqual(inline('<b>Set</b> `<your-site>`<br>and `?key=<API_KEY>` <kbd>Enter</kbd>'), ['Set ', ['c', '<your-site>'], ' and ', ['c', '?key=<API_KEY>'], ' Enter']);
  assert.equal(flat(inline('one ` tick and <i>a tag</i>')), 'one ` tick and a tag');
});

test('lists, tables, code and pictures become blocks', () => {
  const blocks = parse('- one\n  goes on\n- two\n\n1. first\n\n   ```sh\n   run me\n   ```\n2. second\n\n| A | B |\n|---|:-:|\n| 1 | `x\\|y` |\n\nText ![shot](docs/a.png) more\n\n    indented');
  assert.deepEqual(blocks.map((b) => b.type), ['ul', 'ol', 'code', 'ol', 'table', 'p', 'img', 'p']);
  assert.equal(flat(blocks[0].items[0]), 'one goes on');
  assert.equal(blocks[2].text, 'run me');
  assert.equal(blocks[3].start, 2);
  assert.equal(flat(blocks[4].rows[1][1]), 'x|y');
});

test('odd or broken Markdown never stops the reader', () => {
  for (const text of ['', '```', '|', '| a |\n|', '- ', '1.', '> ', '# ', '[a](', '![', '<img', '**', '`', '***\n---', '\\', '<!--', '|a|\n|-|', '- a\n\n\n', '&#99999999;', '```mermaid\n```']) assert.ok(Array.isArray(guide(text).chapters), text);
});

test('a README cannot add code, foreign pictures or odd links', () => {
  const text = JSON.stringify(guide('# T\n\n<script>alert(1)</script> <img src=x onerror=alert(1)> [a](javascript:alert(1)) [b](data:text/html,x) [c](//evil.example)\n\n![x](https://evil.example/a.png) ![b](https://img.shields.io/x.svg) ![up](../../../../other/a.png)'));
  assert.ok(!/<script|onerror|javascript:|data:text|evil\.example|shields/.test(text), text);
  assert.ok(text.includes('https://raw.githubusercontent.com/Helios337/x/main/other/a.png'));
});

test('links and pictures lead into the repository, also from a README in a folder', () => {
  const { chapters: [{ blocks }] } = guide('Read [this](a%20b.md#top), [that](/c.md) and [top](#x).\n\n![p](../img/a.png?raw=true)\n\n![q](https://github.com/Helios337/x/blob/main/img/b.png)', { folder: 'docs', branch: 'feat/a' });
  assert.deepEqual(blocks[0].words.filter(Array.isArray).map((w) => w[2]), ['https://github.com/Helios337/x/blob/feat/a/docs/a%20b.md', 'https://github.com/Helios337/x/blob/feat/a/c.md', 'https://github.com/Helios337/x#x']);
  assert.deepEqual(blocks.slice(1).map((b) => b.src), ['https://raw.githubusercontent.com/Helios337/x/feat/a/img/a.png', 'https://raw.githubusercontent.com/Helios337/x/feat/a/img/b.png']);
});

test('headings decide the chapters', () => {
  const text = '# Tool\n\nIt helps.\n\n## Architecture\n\nParts.\n\n## Quick start\n\n```bash\nmake\n```\n\n### Run the tests\n\n```bash\nmake test\n```\n\n## Project structure\n\nNot shown.\n\n## Results\n\nGood.\n\n## License\n\nMIT text';
  assert.deepEqual(guide(text).chapters.map((c) => [c.key, c.blocks.map((b) => b.text ?? flat(b.words))]), [
    ['what', ['It helps.']], ['how', ['Parts.']], ['run', ['make']], ['test', ['make test']], ['found', ['Good.']],
  ]);
});

test('a long chapter is cut and says so, without a heading or an announcement at its end', () => {
  const cut = chapter(`# T\n\n## Usage\n\n${'Word '.repeat(330)}\n\n### Next\n\nThese are the steps:\n\n- ${'step '.repeat(200)}`, 'run');
  assert.equal(cut.more, true);
  assert.equal(cut.blocks.length, 1);
});

test('folder drawings and typed diagrams are left out, commands stay', () => {
  const blocks = (code, lang = '') => chapter(`# T\n\n## Setup\n\nText.\n\n\`\`\`${lang}\n${code}\n\`\`\``, 'run').blocks.map((b) => b.type);
  assert.deepEqual(blocks('src/\n├── a.py\n└── b.py'), ['p']);
  assert.deepEqual(blocks('┌───┐\n│ a │\n└───┘\n  ▼'), ['p']);
  assert.deepEqual(blocks('npm install\nnpm test -- --watch', 'bash'), ['p', 'code']);
});

test('a flowchart is read with its shapes, labels, chains and return arrows', () => {
  const flow = readFlow('flowchart LR\n  subgraph one\n  a["First<br/>small"] --> b[(Store)]\n  end\n  b -->|"yes, go"| c{Choice?} --> d([End])\n  c -- no --> a\n  d & c --> e\n  b --> a\n  style a fill:#fff');
  assert.deepEqual(flow.nodes, [['a', 'First\nsmall', 'box'], ['b', 'Store', 'store'], ['c', 'Choice?', 'choice'], ['d', 'End', 'round'], ['e', 'e', 'box']]);
  assert.deepEqual(flow.edges, [['a', 'b', '', true], ['b', 'c', 'yes, go', false], ['c', 'd', '', false], ['c', 'a', 'no', false], ['d', 'e', '', false], ['c', 'e', '', false]]);
  assert.equal(readFlow('sequenceDiagram\n  a->>b: hi'), null);
});

test('the README is found where GitHub looks for it', () => {
  const index = (...paths) => toIndex(paths.map((path) => ({ path, type: 'blob', size: 1 })));
  assert.equal(readmePath(index('README.md', 'docs/README.md')), 'README.md');
  assert.equal(readmePath(index('docs/readme.markdown', 'src/README.md')), 'docs/readme.markdown');
  assert.equal(readmePath(index('.github/README.md', 'README.md')), '.github/README.md');
  assert.equal(readmePath(index('src/README.md')), '');
  assert.deepEqual(kindsOf(index('a.py', 'b/c.ts', 'd.png', 'LICENSE')), [['Code', 2], ['Pictures', 1], ['Settings and other', 1]]);
});

test('pictures are measured from their first bytes', async () => {
  assert.deepEqual(dimensions(await readFile(new URL('../docs/preview.jpg', import.meta.url))), [1200, 630]);
  assert.deepEqual(dimensions(Buffer.from('<svg xmlns="x" viewBox="0 0 640 320">')), [640, 320]);
  const png = Buffer.alloc(24); png.write('\x89PNG', 0, 'latin1'); png.writeUInt32BE(300, 16); png.writeUInt32BE(200, 20);
  assert.deepEqual(dimensions(png), [300, 200]);
  assert.throws(() => dimensions(Buffer.from('<html>not found')));
});

test('the saved guides belong to the books, and every chapter has something to read', async () => {
  const { books } = JSON.parse(await readFile(new URL('../docs/catalogue.json', import.meta.url), 'utf8'));
  const files = await readdir(new URL('../docs/guides/', import.meta.url));
  assert.deepEqual(files.sort(), books.filter((b) => b.guide).map((b) => `${b.name}.json`).sort());
  for (const file of files) {
    const { chapters } = JSON.parse(await readFile(new URL(`../docs/guides/${file}`, import.meta.url), 'utf8'));
    assert.ok(chapters.length && chapters.every((c) => c.blocks.length && c.blocks.at(-1).type !== 'h'), file);
    assert.ok(chapters.flatMap((c) => c.blocks).every((b) => b.type !== 'img' || (b.w >= 100 && b.h > 0)), file);
  }
});
