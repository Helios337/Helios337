// Runs inside Chrome for scripts/render.mjs and draws the profile's pictures
// with the same code as the library itself.
import { Library } from '../docs/js/library.js';
import { loadArt } from '../docs/js/materials.js';

const art = await loadArt();
const faces = await Promise.all(['40px "IM Fell Double Pica"', '20px "IM Fell English"', 'italic 20px "IM Fell English"'].map((f) => document.fonts.load(f)));
if (faces.some((found) => !found.length)) throw new Error('The typeface did not load');
const { owner, books } = await fetch('../docs/catalogue.json').then((answer) => answer.json());

/** The whole desk, at the given size. */
window.drawRoom = (width, height, type = 'image/webp', quality = 0.84) => {
  const canvas = document.createElement('canvas');
  const library = new Library(canvas, art, { owner, still: true });
  library.controls = 0;
  library.resize(width, height, 1);
  library.setBooks(books);
  library.tick(0.016);
  const data = canvas.toDataURL(type, quality).split(',')[1];
  library.renderer.dispose();
  library.renderer.forceContextLoss();
  return data;
};

window.ready = true;
