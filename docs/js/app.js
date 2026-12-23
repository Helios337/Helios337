// Puts the library together: the 3D room, the open book's text, the controls
// and the live list of repositories.
import { ARRANGE, fetchGuide, fetchIndex, fetchRepos, fillShelf, mergeBooks, REPOS_URL, shorten } from './shelf.js';
import { el } from './dom.js';
import { engrave } from './engraving.js';
import { Pages, facts } from './pages.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const canHover = matchMedia('(hover: hover)');

const room = $('room'), reader = $('reader'), label = $('label'), catalogue = $('catalogue');
const pages = new Pages($('left'), $('right'), { go: (to) => turnTo(to), enlarge });

let library = null; // the 3D room, or null when the browser cannot draw it
let books = [];
let owner = '';
let busy = false;
let others = 0; // repositories that found no place on the shelf
let open = null; // the book being read
let mail = false; // true while the letter is read
let order = 'newest';
let cameFrom = null; // gets the focus back when the book closes

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const pause = (ms) => wait(still.matches ? 0 : ms);
const bookNamed = (name) => books.find((b) => b.name.toLowerCase() === name.toLowerCase());

// ---- Start ----

const saved = await fetch('catalogue.json').then((answer) => answer.json());
owner = saved.owner;
books = saved.books;
others = saved.others ?? 0;

try {
  const [{ Library }, { loadArt }] = await Promise.all([import('./library.js'), import('./materials.js')]);
  const [art] = await Promise.all([
    loadArt(),
    // The spines are painted once, so the lettering must be ready first.
    Promise.race([Promise.all(['40px "IM Fell Double Pica"', '20px "IM Fell English"', 'italic 20px "IM Fell English"'].map((f) => document.fonts.load(f))), pause(4000)]),
  ]);
  library = new Library(room, art, { owner, still: still.matches });
  library.resize(innerWidth, innerHeight, ratio());
  library.setBooks(books);
  room.addEventListener('webglcontextlost', () => location.reload());
} catch (error) {
  console.warn('Showing the list of books instead of the 3D room:', error);
  library = null;
  root.classList.add('flat');
  catalogue.show();
}
listBooks();

if (library) {
  still.addEventListener('change', () => { library.still = still.matches; });
  $('bar').hidden = false;
  let last = performance.now(), skip = false;
  const slow = [];
  const frame = (now) => {
    requestAnimationFrame(frame);
    // While only the flame moves, every second frame is enough.
    skip = library.calm && !skip;
    if (skip) return;
    library.tick((now - last) / 1000);
    watchSpeed(slow, now - last);
    last = now;
    if (library.raised || library.pointedAt) placeLabel();
  };
  requestAnimationFrame(frame);
}
$('opening').textContent = '';
root.classList.add('ready');
window.libraryReady = true;
// For the commands in the guides and for the letter.
for (const font of ['16px "Courier Prime"', '16px "Pinyon Script"']) document.fonts.load(font).catch(() => {});

// An address may name a book, and a chapter of its guide: #FinFlow or #FinFlow/run
const address = () => location.hash.slice(1).split('/').map((part) => { try { return decodeURIComponent(part); } catch { return ''; } });
const [asked, askedChapter] = address();
if (asked && bookNamed(asked)) openBook(asked, { remember: false, chapter: askedChapter });
else if (askedChapter === 'letter') openLetter({ remember: false });
else if (library) { $('hint').hidden = false; setTimeout(() => { $('hint').hidden = true; }, 7000); }

// The saved copy is on screen. Now ask GitHub what has changed since, and ask
// again when somebody comes back to a page that has been open for a while.
let checked = 0;
async function check() {
  checked = Date.now();
  try {
    const live = await fetchRepos();
    if (!live.length) return;
    const shelf = fillShelf(live), { repos } = shelf;
    others = shelf.others;
    const before = new Map(books.map((b) => [b.name, b]));
    const merged = mergeBooks(books, repos);
    const changed = merged.length !== books.length || merged.some((b) => b.isNew || (b.stale && !before.get(b.name).stale));
    books = merged;
    if (changed && library && !open && !mail) library.setBooks(books);
    else if (changed && library) library.waiting = true; // after the book or the letter is closed
    listBooks();
  } catch (error) { console.info('GitHub could not be asked, so the saved copy is shown.', error.message); }
}
check().then(() => { if (asked && !open && !mail && bookNamed(asked)?.isNew) openBook(asked, { remember: false, chapter: askedChapter }); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - checked > 5 * 60_000) check(); });

function ratio() {
  const most = Math.sqrt(5.2e6 / (innerWidth * innerHeight));
  return Math.max(1, Math.min(devicePixelRatio, 2, most)) * (library?.eased ?? 1);
}

/** Draws fewer pixels on a machine that cannot keep up. */
function watchSpeed(slow, ms) {
  if (ms > 250 || library.calm) return;
  slow.push(ms);
  if (slow.length < 50) return;
  const middle = slow.sort((a, b) => a - b)[25];
  slow.length = 0;
  if (middle > 34 && (library.eased ?? 1) > 0.5) {
    library.eased = (library.eased ?? 1) * 0.75;
    library.renderer.setPixelRatio(ratio());
  }
}

// ---- Lists of books ----

function sorted() { return [...books].sort(ARRANGE[order]); }

function listBooks() {
  const held = $('shelf').contains(document.activeElement) ? document.activeElement.dataset.book : null;
  $('shelf').replaceChildren(...sorted().map((book) => el('li', {}, el('button', {
    type: 'button',
    onclick: () => openBook(book.name),
    onfocus: () => raise(book.name),
    onblur: () => raise(null),
  }, `${book.name}. ${facts(book)}`))));
  for (const [i, book] of sorted().entries()) $('shelf').children[i].firstChild.dataset.book = book.name;
  // A keyboard user keeps their place when the list is written again.
  if (held) [...$('shelf').querySelectorAll('button')].find((b) => b.dataset.book === held)?.focus();
  showCards();
}

function showCards() {
  const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = [...books].sort(ARRANGE.name).filter((b) => {
    const text = `${b.name} ${b.language} ${b.about}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  $('cards').replaceChildren(...found.map((book) => el('li', {}, el('button', {
    type: 'button', onclick: () => { if (library) catalogue.close(); openBook(book.name); },
  }, el('strong', {}, book.name), el('span', {}, book.language || 'Notes')))));
  $('none').hidden = found.length > 0;
  $('cards').hidden = !found.length;
  $('others').hidden = !others;
  $('others').replaceChildren('The shelf is full. You can find ', el('a', { href: REPOS_URL }, others === 1 ? 'one more project' : `${others} more projects`), ' on my GitHub profile.');
}

$('shelf').addEventListener('keydown', (event) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const all = [...$('shelf').querySelectorAll('button')];
  all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
});

$('find').addEventListener('click', () => { $('search').value = ''; showCards(); catalogue.showModal(); });
$('shut').addEventListener('click', () => catalogue.close());
$('shut').hidden = !library;
$('search').addEventListener('input', showCards);
$('search').addEventListener('keydown', (event) => { if (event.key === 'Enter') $('cards').querySelector('button')?.click(); });
for (const box of [catalogue, $('plate')]) box.addEventListener('click', (event) => { if (event.target === box) box.close(); });

$('arrange').addEventListener('change', (event) => {
  order = event.target.value;
  $('hint').hidden = true;
  raise(null);
  listBooks();
  library.arrange(order);
});
$('surprise').addEventListener('click', () => {
  const others = books.filter((b) => b.name !== $('surprise').last);
  const { name } = others[Math.floor(Math.random() * others.length)];
  $('surprise').last = name;
  openBook(name);
});

// ---- Pointing at things ----

function raise(name) {
  if (!library || busy || open || mail) return;
  library.raise(name);
  library.pointedAt = false;
  if (name) { const book = bookNamed(name); setLabel(book.name, book.about, facts(book)); } else setLabel('');
}

function pointAtLetter() {
  if (!library || busy || open || mail || library.pointedAt) return;
  library.raise(null);
  library.pointedAt = true;
  setLabel('A sealed letter', `From ${owner} to you`, library.broken ? 'Open it again' : 'Break the seal to read it');
}

function setLabel(title, about = '', small = '') {
  label.hidden = !title;
  room.classList.toggle('can', Boolean(title));
  if (!title) return;
  label.querySelector('strong').textContent = title;
  label.querySelector('.about').textContent = about;
  label.querySelector('.facts').textContent = small;
  placeLabel();
}

function placeLabel() {
  const [x, y] = library.pointedAt ? library.aboveLetter() : library.above(library.raised.data.name);
  const { width, height } = label.getBoundingClientRect();
  const left = Math.min(innerWidth - width - 12, Math.max(12, x - width / 2));
  const top = y - height - 14 > 8 ? y - height - 14 : 8;
  label.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

const point = (event) => {
  if (!library || busy || open || mail) return null;
  library.pointer.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2, 0);
  return library.pick(event.clientX, event.clientY);
};

room.addEventListener('pointermove', (event) => {
  if (event.pointerType === 'touch' || !canHover.matches) return;
  const hit = point(event);
  if (hit?.prop === 'letter') pointAtLetter();
  else if (library?.pointedAt || (hit?.book ?? null) !== (library?.raised?.data.name ?? null)) raise(hit?.book ?? null);
  room.classList.toggle('can', Boolean(hit));
});
room.addEventListener('pointerleave', () => raise(null));
room.addEventListener('click', (event) => {
  if (open) { closeBook(); return; }
  if (mail) { closeLetter(); return; }
  const hit = point(event);
  if (hit?.book) openBook(hit.book);
  else if (hit?.prop === 'candle') library.toggleCandle();
  else if (hit?.prop === 'globe') library.spinGlobe();
  else if (hit?.prop === 'letter') openLetter();
});
$('seal').addEventListener('focus', pointAtLetter);
$('seal').addEventListener('blur', () => raise(null));
$('seal').addEventListener('click', () => openLetter());
$('post').addEventListener('click', () => openLetter());
$('post').hidden = Boolean(library);

// ---- Reading ----

const wayOut = $('leave').getAttribute('href');

/** The Back link leads one step back: from a book or the letter to the desk, from the desk to GitHub. */
function setReading(reading) {
  root.classList.toggle('reading', reading);
  $('leave').lastElementChild.textContent = reading ? 'Back to the desk' : 'Back to GitHub';
  $('leave').setAttribute('href', reading ? './' : wayOut);
}
$('leave').addEventListener('click', (event) => {
  if ((!open && !mail) || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  if (open) closeBook(); else closeLetter();
});

function show(...sides) { for (const side of [pages.left, pages.right]) side.classList.toggle('shown', sides.includes(side)); }

function flatPages() {
  const single = innerWidth < 900;
  const height = Math.min(innerHeight - 110, 820), width = Math.min(single ? innerWidth - 24 : (innerWidth - 60) / 2, height * 0.72);
  const top = (innerHeight - 76 - height) / 2;
  const middle = single ? (innerWidth - width) / 2 : innerWidth / 2;
  return { single, top, bottom: top + height, middle, right: middle + width, left: middle - width };
}

const place = () => pages.fit(library ? library.pages() : flatPages());

function controls() {
  $('back').disabled = !pages.hasBack;
  $('next').disabled = !pages.hasNext;
}

async function openBook(name, { remember = true, chapter = '' } = {}) {
  const book = bookNamed(name);
  if (!book || busy || open || mail) return;
  raise(null);
  busy = true; open = book;
  cameFrom = document.activeElement;
  $('hint').hidden = true;
  document.title = `${book.name} - The Library of ${owner}`;
  if (remember) history.pushState({ book: book.name }, '', `#${encodeURIComponent(book.name)}`);
  setReading(true);

  // A new or changed repository needs a fresh index and guide. Ask while the book flies.
  const fresh = book.index && !book.stale ? null : freshen(book);
  const guide = fresh ? fresh.then(() => book.read) : guideOf(book);
  pages.start(book, fresh ? 'loading' : 'ready');
  // The guide is nearly always here before the book has landed.
  const early = guide.then((found) => { pages.guide = found; });
  if (library) await library.openBook(book.name);
  if (!fresh) await Promise.race([early, wait(700)]);
  reader.hidden = false;
  reader.setAttribute('aria-label', `${book.name}, open book`);
  place();
  if (chapter && !fresh) pages.sheet = pages.sheetOf(chapter);
  pages.set(); controls();
  void reader.offsetWidth;
  show(pages.left, pages.right);
  reader.classList.add('settled');
  reader.focus({ preventScroll: true });
  busy = false;
  const had = pages.guide;
  const state = await fresh;
  await early;
  if (open !== book || (!fresh && pages.guide === had)) return;
  while (busy) await wait(60);
  if (open !== book) return;
  if (state) pages.state = state;
  if (chapter && pages.sheet === 0 && pages.path === '') pages.sheet = pages.sheetOf(chapter);
  pages.set(); controls();
}

/** The guide of a book: the saved one, or one made here from the README when that has changed. */
async function guideOf(book) {
  if (book.guide && !book.read) book.read = await fetch(`guides/${encodeURIComponent(book.name)}.json`).then((answer) => (answer.ok ? answer.json() : null)).catch(() => null);
  return book.read ?? null;
}

const sizeOf = (src) => new Promise((done, fail) => {
  const image = new Image();
  image.onload = () => done([image.naturalWidth, image.naturalHeight]);
  image.onerror = fail;
  image.src = src;
});

async function freshen(book) {
  let version;
  try {
    ({ index: book.index, version } = await fetchIndex(book));
  } catch {
    await guideOf(book);
    return book.index ? 'ready' : 'failed';
  }
  try {
    const { guide, about } = await fetchGuide(book, version, sizeOf);
    book.read = guide;
    if (book.noDescription) book.about = about;
    book.stale = book.isNew = false;
  } catch { await guideOf(book); }
  return 'ready';
}

/** Shows a picture or a diagram of the guide as large as the window allows. */
function enlarge(block) {
  const width = Math.min(innerWidth - 48, 1500), height = innerHeight - 130;
  const seen = block.type === 'img'
    ? el('img', { src: block.src, alt: block.alt, style: `aspect-ratio:${block.w}/${block.h};width:${Math.round(Math.min(width, block.w * 1.5, block.h > block.w * 1.6 ? width : height * block.w / block.h))}px` })
    : engrave(block, { width: Math.min(width - 40, 760), height: height - 40, size: 21 });
  $('plate').firstElementChild.replaceChildren(seen);
  $('plate').classList.toggle('drawn', block.type !== 'img');
  $('plate').showModal();
}

async function closeBook({ remember = true } = {}) {
  if (!open || busy) return;
  busy = true;
  show();
  reader.classList.remove('settled');
  await pause(160);
  reader.hidden = true;
  if (remember) history.pushState({}, '', location.pathname + location.search);
  if (library) await library.closeBook();
  open = null;
  backAtTheDesk();
}

/** Tidies up after a book or the letter, and gives the focus back. */
function backAtTheDesk() {
  document.title = `The Library of ${owner}`;
  setReading(false);
  busy = false;
  if (library?.waiting) { library.waiting = false; library.setBooks(books); listBooks(); }
  const back = cameFrom?.isConnected ? cameFrom : [...$('shelf').querySelectorAll('button')].find((b) => b.dataset.book === cameFrom?.dataset?.book);
  if (back && back !== document.body) back.focus({ preventScroll: true });
}

// ---- The letter ----

function writeLetter() {
  const hour = new Date().getHours();
  $('greeting').textContent = `Good ${hour < 5 || hour > 17 ? 'evening' : hour < 12 ? 'morning' : 'afternoon'}, dear visitor,`;
  const count = new Map();
  for (const { language } of books) if (language) count.set(language, (count.get(language) ?? 0) + 1);
  const [first, second] = [...count].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  $('count').textContent = `There are ${books.length} books here today${second ? `, most of them in ${first} and ${second}` : ''}. These are the ones I worked on last:`;
  $('rest').textContent = others ? 'The shelf is full, so my other projects are on my GitHub profile. ' : '';
  $('latest').replaceChildren(...[...books].sort(ARRANGE.newest).slice(0, 3).map((book) => el('li', {},
    el('a', { href: `#${encodeURIComponent(book.name)}`, onclick: async (event) => { event.preventDefault(); await closeLetter(); openBook(book.name); } }, book.name),
    book.about && `: ${shorten(book.about, 92)}`)));
}

function placeLetter() {
  const sheet = $('letter').firstElementChild;
  const wide = Math.min(innerWidth - 24, 640), high = innerHeight - 96;
  const at = library ? library.letterPage() : { left: (innerWidth - wide) / 2, top: 14, width: wide, height: high };
  let size = Math.max(13, Math.min(at.height / 33, at.width / 25, 23));
  const set = () => { sheet.style.cssText = `left:${at.left}px;top:${at.top}px;width:${at.width}px;height:${at.height}px;--size:${size}px`; };
  // The words shrink until they fit. On a very small window the letter scrolls.
  sheet.classList.remove('long');
  const long = () => sheet.scrollHeight > sheet.clientHeight;
  for (set(); size > 13 && long(); set()) size = Math.max(13, size - 0.25);
  sheet.classList.toggle('long', long());
  sheet.scrollTop = 0;
}

async function openLetter({ remember = true } = {}) {
  if (busy || open || mail) return;
  raise(null);
  busy = mail = true;
  cameFrom = document.activeElement;
  $('hint').hidden = true;
  document.title = `A letter from ${owner}`;
  if (remember) history.pushState({}, '', '#/letter');
  setReading(true);
  writeLetter();
  if (library) await library.openLetter();
  const letter = $('letter');
  letter.hidden = false;
  placeLetter();
  void letter.offsetWidth;
  letter.classList.add('settled');
  letter.focus({ preventScroll: true });
  busy = false;
}

async function closeLetter({ remember = true } = {}) {
  if (!mail || busy) return;
  busy = true;
  $('letter').classList.remove('settled');
  await pause(200);
  $('letter').hidden = true;
  if (remember) history.pushState({}, '', location.pathname + location.search);
  if (library) await library.closeLetter();
  mail = false;
  backAtTheDesk();
}

$('fold').addEventListener('click', () => closeLetter());
$('letter').addEventListener('click', (event) => { if (event.target === $('letter')) closeLetter(); });

// ---- Turning pages ----

/** Turns to another sheet or folder of the open book. */
async function turnTo({ path, sheet, forward }) {
  if (busy || !open) return;
  busy = true;
  const write = () => { pages.path = path; pages.sheet = sheet; pages.set(); controls(); };
  const [near, far] = forward ? [pages.right, pages.left] : [pages.left, pages.right];
  if (!library || still.matches) { show(); await pause(120); write(); show(near, far); }
  else {
    // The leaf lifts off one page, uncovers it, and lands on the other.
    show(far);
    await pause(110);
    await library.turnLeaf(forward, () => { show(); write(); setTimeout(() => show(near), 60); });
    show(near, far);
  }
  busy = false;
  reader.focus({ preventScroll: true });
}

const nextPage = () => pages.hasNext && turnTo({ path: pages.path, sheet: pages.sheet + 1, forward: true });
function previousPage() {
  if (pages.sheet > 0) turnTo({ path: pages.path, sheet: pages.sheet - 1, forward: false });
  else if (pages.path) turnTo({ path: pages.path.includes('/') ? pages.path.slice(0, pages.path.lastIndexOf('/')) : '', sheet: 0, forward: false });
}

$('close').addEventListener('click', () => closeBook());
$('next').addEventListener('click', nextPage);
$('back').addEventListener('click', previousPage);
reader.addEventListener('click', (event) => { if (event.target === reader) closeBook(); });
addEventListener('keydown', (event) => {
  if (mail && event.key === 'Escape') closeLetter();
  if (!open || $('plate').open || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'Escape') closeBook();
  else if (event.key === 'ArrowRight' || event.key === 'PageDown') nextPage();
  else if (event.key === 'ArrowLeft' || event.key === 'PageUp') previousPage();
});
let touchX = null;
reader.addEventListener('touchstart', (event) => { touchX = event.touches[0].clientX; }, { passive: true });
reader.addEventListener('touchend', (event) => {
  const moved = event.changedTouches[0].clientX - touchX;
  if (Math.abs(moved) > 60) (moved < 0 ? nextPage : previousPage)();
}, { passive: true });

addEventListener('popstate', async () => {
  const [name, chapter] = address();
  if (open && open.name !== name) await closeBook({ remember: false });
  if (mail && chapter !== 'letter') await closeLetter({ remember: false });
  if (name) openBook(name, { remember: false, chapter });
  else if (chapter === 'letter') openLetter({ remember: false });
});

let resizing;
addEventListener('resize', () => {
  clearTimeout(resizing);
  resizing = setTimeout(async () => {
    while (busy) await wait(80);
    library?.resize(innerWidth, innerHeight, ratio());
    if (mail) placeLetter();
    if (open) {
      const chapter = pages.state === 'ready' && !pages.path && pages.sheet ? pages.chapter : '';
      place();
      if (pages.state === 'ready') pages.sheet = Math.min(chapter ? pages.sheetOf(chapter) : pages.sheet, pages.spread().sheets - 1);
      pages.set(); controls();
    }
  }, 120);
});
