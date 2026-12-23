import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARRANGE, binding, countFiles, entryAt, entryNote, entryUrl, fileSize, fillShelf, firstParagraph, isBook, isFolder, mergeBooks, PLACES, pathUrl, readLinks, shorten, toBook, toIndex,
} from '../docs/js/shelf.js';

const repo = (name, more = {}) => ({
  name, private: false, fork: false, description: 'A thing', language: 'Python', license: null,
  created_at: '2026-01-02T00:00:00Z', pushed_at: '2026-02-02T00:00:00Z', default_branch: 'main', ...more,
});
const file = (path, size = 10) => ({ path, type: 'blob', size });
const folder = (path) => ({ path, type: 'tree' });

test('only the owner\'s own public repositories become books', () => {
  const repos = [repo('FinFlow'), repo('secret', { private: true }), repo('borrowed', { fork: true }), repo('Helios337')];
  assert.deepEqual(repos.filter(isBook).map((r) => r.name), ['FinFlow']);
});

test('the index nests folders, counts files and puts folders first', () => {
  const index = toIndex([file('b.txt', 5), folder('src'), folder('src/deep'), file('src/deep/x.js'), file('src/a.js'), file('A.md')]);
  assert.deepEqual(index[1].map((e) => e[0]), ['src', 'A.md', 'b.txt']);
  assert.equal(index[2], 4);
  assert.deepEqual(entryAt(index, 'src/deep'), ['deep', [['x.js', 10]], 1]);
  assert.equal(entryAt(index, 'src/none'), undefined);
  assert.ok(isFolder(index[1][0]) && !isFolder(index[1][1]));
});

test('files still find their folder when GitHub lists them before it', () => {
  assert.equal(toIndex([file('a/b/c.txt')])[1][0][0], 'a');
  assert.deepEqual(toIndex([]), ['', [], 0]);
});

test('a linked repository leads to its own address, never to a missing page', () => {
  const links = readLinks('[submodule "One"]\n\tpath = One\n\turl = https://github.com/Helios337/TASK-1.git\n[submodule "b"]\n\tpath = libs/b\n\turl = git@github.com:someone/b.git\n[submodule "c"]\n\tpath = c\n\turl = javascript:alert(1)\n');
  assert.deepEqual(links, { One: 'https://github.com/Helios337/TASK-1', 'libs/b': 'https://github.com/someone/b' });
  const index = toIndex([{ path: 'One', type: 'commit' }, { path: 'c', type: 'commit' }], links);
  const book = { name: 'x', branch: 'main', index };
  assert.equal(entryUrl(book, 'One', index[1][1]), 'https://github.com/Helios337/TASK-1');
  assert.equal(entryUrl(book, 'c', index[1][0]), 'https://github.com/Helios337/x');
  assert.equal(entryNote(index[1][0]), 'linked repository');
});

test('a very large repository keeps its counts but not every file name', () => {
  const index = toIndex(Array.from({ length: 2000 }, (_, i) => file(`a/b/c/d/e/${i}.txt`)));
  assert.equal(index[2], 2000);
  assert.equal(entryAt(index, 'a/b/c/d')[1], null);
});

test('sizes and counts read naturally', () => {
  assert.deepEqual([0, 1023, 1536, 40960, 3.2e6].map(fileSize), ['0 B', '1023 B', '1.5 KB', '40 KB', '3.1 MB']);
  assert.deepEqual([0, 1, 1200].map(countFiles), ['0 files', '1 file', '1,200 files']);
});

test('links survive odd file names', () => {
  assert.equal(pathUrl({ name: 'x', branch: 'feat/a' }, 'my dir/50%#?.md', false), 'https://github.com/Helios337/x/blob/feat/a/my%20dir/50%25%23%3F.md');
});

test('the first README paragraph is found under badges and headings', () => {
  const text = '# Title\n\n[![CI](x)](y)\n\n<p align="center"><img src="a"></p>\n\n```sh\nnpm run a-long-command-here\n```\n\nThis **tool** reads [logs](http://a) and\nkeeps `totals`.\n\nMore.';
  assert.equal(firstParagraph(text), 'This tool reads logs and keeps totals.');
  assert.equal(firstParagraph('# Only a title'), '');
});

test('long text is cut at a sentence or a word', () => {
  assert.equal(shorten('One two three. Four five six seven', 24), 'One two three.');
  assert.equal(shorten('alpha beta gamma delta', 13), 'alpha beta...');
  assert.equal(shorten('short', 10), 'short');
});

test('the shelf has a fixed number of places, and the latest work gets them', () => {
  const many = Array.from({ length: PLACES + 3 }, (_, i) => repo(`r${i}`, { pushed_at: new Date(Date.UTC(2026, 0, i + 1)).toISOString() }));
  const { repos, others } = fillShelf(many);
  assert.equal(repos.length, PLACES);
  assert.equal(others, 3);
  assert.equal(repos[0].name, `r${PLACES + 2}`);
  assert.ok(!repos.some(({ name }) => ['r0', 'r1', 'r2'].includes(name)));
  assert.equal(fillShelf(many.slice(0, 4)).others, 0);
});

test('a new repository becomes a book, a removed one goes, a changed one is marked', () => {
  const index = toIndex([file('a')]);
  const saved = ['stays', 'changed', 'gone'].map((name) => ({ ...toBook(repo(name)), about: 'Saved words', index }));
  const live = [repo('brand-new'), repo('stays', { description: '' }), repo('changed', { pushed_at: '2026-03-03T00:00:00Z' })];
  const books = mergeBooks(saved, live);
  assert.deepEqual(books.map((b) => b.name), ['brand-new', 'stays', 'changed']);
  assert.equal(books[0].isNew, true);
  assert.equal(books[0].index, undefined);
  assert.equal(books[1].stale, false);
  assert.equal(books[1].about, 'Saved words');
  assert.equal(books[1].index, index);
  assert.equal(books[2].stale, true);
});

test('a book always gets the same binding, with a label that stands out', () => {
  for (const language of ['Python', 'TypeScript', 'Rust', '', 'C++']) {
    const book = { ...toBook(repo('x', { language })), index: toIndex([]) };
    assert.deepEqual(binding(book), binding({ ...book }));
    assert.match(binding(book).leather, /^#[0-9a-f]{6}$/);
    assert.match(binding(book).label, /^#[0-9a-f]{6}$/);
  }
});

test('every arrangement copes with books that have no index or language yet', () => {
  const books = [toBook(repo('b')), toBook(repo('a', { language: null })), { ...toBook(repo('c')), index: toIndex([file('x')]) }];
  for (const compare of Object.values(ARRANGE)) assert.equal([...books].sort(compare).length, 3);
  assert.deepEqual([...books].sort(ARRANGE.name).map((b) => b.name), ['a', 'b', 'c']);
  assert.equal([...books].sort(ARRANGE.size)[0].name, 'c');
});
