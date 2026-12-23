// Writes the books into README.md, between the "books" marks. Everything else
// in the README is written by hand and stays as it is.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { flat } from '../docs/js/markdown.js';
import { ARRANGE, LIBRARY_URL, REPOS_URL, countFiles, entryNote, entryUrl, isFolder, pathUrl, repoUrl } from '../docs/js/shelf.js';

const FIRST = 12; // books shown before "more books"
const LINES = 26; // lines of an index before it is cut short
const COMMANDS = 10; // lines of commands before they are cut short

export const escape = (text) => escapeLine(text).replace(/\s+/g, ' ');

const escapeLine = (text) => String(text)
  .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  // Stop Markdown, @mentions and #references inside names and descriptions.
  .replace(/[\\`*_{}[\]()#+!|~@:]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The top of the repository's structure, with one level inside each folder. */
export function tree(book) {
  const top = book.index[1];
  // Open the folders one by one while the whole index still fits.
  let room = LINES - top.length;
  const lines = [];
  top.forEach((entry, i) => {
    const last = i === top.length - 1;
    lines.push({ lead: last ? '└── ' : '├── ', entry, path: entry[0] });
    if (!isFolder(entry) || !entry[1]?.length) return;
    const show = entry[1].length <= 7 ? entry[1] : entry[1].slice(0, 6);
    if (show.length + 1 > room) return;
    room -= show.length + (show.length < entry[1].length);
    const bar = last ? '    ' : '│   ';
    show.forEach((child, k) => {
      const end = k === show.length - 1 && show.length === entry[1].length;
      lines.push({ lead: bar + (end ? '└── ' : '├── '), entry: child, path: `${entry[0]}/${child[0]}` });
    });
    if (show.length < entry[1].length) lines.push({ lead: `${bar}└── `, more: entry[1].length - show.length, path: entry[0] });
  });
  const shown = lines.slice(0, LINES + 4);
  if (shown.length < lines.length) shown.push({ lead: '└── ', more: lines.length - shown.length, path: '' });
  const label = (line) => (line.more ? `${line.more} more` : line.entry[0] + (isFolder(line.entry) ? '/' : ''));
  const wide = Math.min(44, Math.max(...shown.map((line) => [...line.lead + label(line)].length)));
  return shown.map((line) => {
    const words = label(line);
    const url = line.more ? (line.path ? pathUrl(book, line.path, true) : repoUrl(book.name)) : entryUrl(book, line.path, line.entry);
    const much = line.more ? '' : entryNote(line.entry);
    const gap = ' '.repeat(Math.max(2, wide + 3 - [...line.lead + words].length));
    return `${line.lead}<a href="${escape(url).replaceAll('&#58;', ':').replaceAll('&#95;', '_')}">${escape(words)}</a>${much ? gap + much : ''}`;
  }).join('\n');
}

/** The warning a README gives, such as that the project cannot be run yet. */
export function warning(guide) {
  const found = guide?.chapters.flatMap((c) => c.blocks).find((b) => b.type === 'quote' && b.words[0]?.[1] === 'Warning:');
  return found ? `<p><b>Warning:</b> ${escape(flat(found.words.slice(1)).trim())}</p>\n` : '';
}

/** The first commands of a chapter of the guide, such as how to run the project. */
export function commands(guide, key, title) {
  const lines = [];
  for (const { type, text } of guide?.chapters.find((c) => c.key === key)?.blocks ?? []) {
    if (type !== 'code') continue;
    const more = text.split('\n');
    if (lines.length && lines.length + more.length > COMMANDS) break;
    lines.push(...more);
  }
  if (!lines.length) return '';
  const shown = lines.length > COMMANDS + 2 ? [...lines.slice(0, COMMANDS), '...'] : lines;
  return `<b>${title}</b>\n<pre>\n${shown.map(escapeLine).join('\n')}\n</pre>\n`;
}

export function bookBlock(book, guide) {
  const name = escape(book.name);
  const facts = [book.language, countFiles(book.index[2])].filter(Boolean).map(escape).join(', ');
  return [
    '<details name="book">',
    `<summary><picture><img src="assets/books/${encodeURIComponent(book.name)}.webp" width="560" align="middle" alt="${name}"></picture></summary>`,
    '<br>',
    '',
    `<h3><a href="${repoUrl(book.name)}">${name}</a></h3>`,
    '',
    book.about ? `${escape(book.about)}<br>\n<sub>${facts}</sub>` : `<sub>${facts}</sub>`,
    '',
    book.index[1].length ? `<pre>\n${tree(book)}\n</pre>` : '<p><i>The pages are blank. Nothing has been added to this repository yet.</i></p>',
    '',
    warning(guide),
    commands(guide, 'run', 'How to run it'),
    commands(guide, 'test', 'How to test it'),
    guide ? `<a href="${LIBRARY_URL}#${encodeURIComponent(book.name)}/${guide.chapters[0].key}">Read its illustrated guide on the desk</a>`
      : `<a href="${LIBRARY_URL}#${encodeURIComponent(book.name)}">Open it on the desk</a>`,
    '',
    '</details>',
  ].join('\n');
}

/** All books, newest first. `guides` holds the guide of each book by name, `others` counts the repositories without a book. */
export function allBooks(books, guides = {}, others = 0) {
  const block = (book) => bookBlock(book, guides[book.name]);
  const sorted = [...books].sort(ARRANGE.newest);
  const rest = sorted.slice(FIRST);
  return [
    ...sorted.slice(0, FIRST).map(block),
    ...(rest.length ? [`<details>\n<summary><b>${rest.length} more ${rest.length === 1 ? 'book' : 'books'}</b></summary>\n<br>\n\n${rest.map(block).join('\n')}\n\n</details>`] : []),
    ...(others ? [`\nThe shelf is full. You can find ${others === 1 ? 'one more project' : `${others} more projects`} [on my profile](${REPOS_URL}).\n`] : []),
  ].join('\n');
}

export function between(text, mark, content) {
  const [start, end] = [`<!-- ${mark}:start -->`, `<!-- ${mark}:end -->`];
  const from = text.indexOf(start), to = text.indexOf(end);
  if (from < 0 || to < from) throw new Error(`README.md has lost its "${mark}" marks`);
  return `${text.slice(0, from + start.length)}\n${content}\n${text.slice(to)}`;
}

/** Reads the saved guides of the books that have one. */
export async function readGuides(books) {
  const read = async ({ name }) => [name, JSON.parse(await readFile(new URL(`../docs/guides/${encodeURIComponent(name)}.json`, import.meta.url), 'utf8'))];
  return Object.fromEntries(await Promise.all(books.filter((book) => book.guide).map(read)));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = new URL('../README.md', import.meta.url);
  const { books, others } = JSON.parse(await readFile(new URL('../docs/catalogue.json', import.meta.url), 'utf8'));
  await writeFile(file, between(await readFile(file, 'utf8'), 'books', allBooks(books, await readGuides(books), others)));
}
