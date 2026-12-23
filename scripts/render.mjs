// Draws the pictures for the profile page in Chrome. Only pictures whose books
// look different are drawn again, so an update stays small.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { binding } from '../docs/js/shelf.js';
import { openChrome, serve } from './chrome.mjs';

const at = (path) => new URL(`../${path}`, import.meta.url);
const MARKS = at('assets/drawn.json');
const all = process.argv.includes('--all');

const { owner, books } = JSON.parse(await readFile(at('docs/catalogue.json'), 'utf8'));
const drawn = all ? {} : await readFile(MARKS, 'utf8').then(JSON.parse, () => ({}));

const bookMark = (book) => [binding(book).leather, book.created.slice(0, 4)].join(' ');
const marks = Object.fromEntries(books.map((book) => [book.name, bookMark(book)]));
const room = [owner, ...books.map((book) => `${book.name} ${marks[book.name]} ${binding(book).thickness.toFixed(1)}`).sort()].join('|');

const missing = books.filter((book) => drawn.books?.[book.name] !== marks[book.name]);
const roomChanged = drawn.room !== room;
await mkdir(at('assets/books/'), { recursive: true });

for (const file of await readdir(at('assets/books/'))) {
  if (!Object.hasOwn(marks, file.replace(/\.webp$/, ''))) await rm(at(`assets/books/${encodeURIComponent(file)}`));
}

if (missing.length || roomChanged) {
  const site = await serve();
  // Software drawing, so a computer without a graphics card gives the same result.
  const chrome = await openChrome({ flags: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const save = async (path, code) => writeFile(at(path), Buffer.from(await chrome.run(code), 'base64'));
  try {
    await chrome.open(`${site.url}/scripts/render.html`);
    await chrome.until('window.ready', 60);
    for (const { name } of missing) await save(`assets/books/${encodeURIComponent(name)}.webp`, `drawBook(${JSON.stringify(name)}, 1000, 172)`);
    if (roomChanged) {
      await save('assets/library.webp', 'drawRoom(1720, 1040)');
      await save('assets/library-phone.webp', 'drawRoom(900, 1160)');
      await save('docs/preview.jpg', "drawRoom(1200, 630, 'image/jpeg', 0.86)");
    }
  } catch (error) {
    throw new Error(`${error.message}\n${chrome.messages.join('\n')}`);
  } finally {
    await chrome.close();
    site.close();
  }
}
await writeFile(MARKS, `${JSON.stringify({ room, books: marks }, null, 1)}\n`);
console.log(`Drew ${missing.length} of ${books.length} books${roomChanged ? ' and the desk' : ''}.`);
