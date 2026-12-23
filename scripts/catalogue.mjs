// Asks GitHub for the public repositories and writes docs/catalogue.json, and
// for each of them the guide made from its README in docs/guides/.
// Prints "changed" or "same", which the workflow uses to decide what to do next.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { GUIDE_FORMAT } from '../docs/js/guide.js';
import { fetchGuide, fetchIndex, fetchOwner, fetchRepos, fillShelf, toBook } from '../docs/js/shelf.js';
import { sizeOf } from './picture.mjs';

const FILE = new URL('../docs/catalogue.json', import.meta.url);
const GUIDES = new URL('../docs/guides/', import.meta.url);
const token = process.env.GH_TOKEN;
const headers = token ? { Authorization: `Bearer ${token}` } : {};
const text = (file) => readFile(file, 'utf8').catch(() => '');

const before = await text(FILE);
const saved = before ? JSON.parse(before) : { books: [] };
const known = new Map(saved.books.map((book) => [book.name, book]));
const guideFile = (name) => new URL(`${encodeURIComponent(name)}.json`, GUIDES);

let changed = false;
/** Writes a file only when its text is new. */
async function keep(file, next) {
  if (next === await text(file)) return;
  await writeFile(file, next);
  changed = true;
}

const [owner, all] = await Promise.all([fetchOwner({ headers }), fetchRepos({ headers })]);
const { repos, others } = fillShelf(all);
await mkdir(GUIDES, { recursive: true });
const books = await Promise.all(repos.map(async (repo) => {
  const book = toBook(repo), old = known.get(book.name);
  const same = old?.pushed === book.pushed && old.branch === book.branch;
  const read = same ? { index: old.index } : await fetchIndex(book, { headers });
  book.index = read.index;
  if (same && saved.guides === GUIDE_FORMAT && (!old.guide || await text(guideFile(book.name)))) {
    return { ...book, about: book.about || old.about, guide: old.guide };
  }
  const { guide, about } = await fetchGuide(book, read.version, sizeOf);
  book.about ||= about;
  book.guide = guide.chapters.length > 0;
  if (book.guide) await keep(guideFile(book.name), `${JSON.stringify(guide)}\n`);
  return book;
}));

// A repository that was deleted, renamed, made private or lost its place leaves no guide behind.
const wanted = new Set(books.filter((book) => book.guide).map((book) => `${book.name}.json`));
for (const file of await readdir(GUIDES)) {
  if (wanted.has(file)) continue;
  await rm(new URL(encodeURIComponent(file), GUIDES));
  changed = true;
}

const lines = books.map((book) => JSON.stringify(book)).join(',\n');
await keep(FILE, `{"owner":${JSON.stringify(owner.name || owner.login)},"guides":${GUIDE_FORMAT},"others":${others},"books":[\n${lines}\n]}\n`);
console.log(changed ? 'changed' : 'same');
