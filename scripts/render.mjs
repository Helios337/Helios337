// Draws the pictures of the desk in Chrome, for the profile page and for links to
// the library. They are drawn again only when the books on the desk look different.
import { readFile, writeFile } from 'node:fs/promises';
import { binding } from '../docs/js/shelf.js';
import { openChrome, serve } from './chrome.mjs';

const at = (path) => new URL(`../${path}`, import.meta.url);
const MARKS = at('assets/drawn.json');
const all = process.argv.includes('--all');

const { owner, books } = JSON.parse(await readFile(at('docs/catalogue.json'), 'utf8'));
const drawn = await readFile(MARKS, 'utf8').then(JSON.parse, () => ({}));
const look = (book) => [book.name, binding(book).leather, book.created.slice(0, 4), binding(book).thickness.toFixed(1)].join(' ');
const room = [owner, ...books.map(look).sort()];
const changed = all || JSON.stringify(drawn) !== JSON.stringify(room);

if (changed) {
  const site = await serve();
  // Software drawing, so a computer without a graphics card gives the same result.
  const chrome = await openChrome({ flags: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const save = async (path, code) => writeFile(at(path), Buffer.from(await chrome.run(code), 'base64'));
  try {
    await chrome.open(`${site.url}/scripts/render.html`);
    await chrome.until('window.ready', 60);
    await save('assets/library.webp', 'drawRoom(1720, 1040)');
    await save('assets/library-phone.webp', 'drawRoom(900, 1160)');
    await save('docs/preview.jpg', "drawRoom(1200, 630, 'image/jpeg', 0.86)");
  } catch (error) {
    throw new Error(`${error.message}\n${chrome.messages.join('\n')}`);
  } finally {
    await chrome.close();
    site.close();
  }
}
await writeFile(MARKS, `${JSON.stringify(room, null, 1)}\n`);
console.log(changed ? 'Drew the desk.' : 'The desk looks the same.');
