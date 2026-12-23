// Sets the text of an open book: a title page, the index of the repository,
// then the guide made from its README. A folder opens as a chapter of its own.
import { countFiles, entryAt, entryNote, entryUrl, isFolder, kindsOf, pathUrl, repoUrl } from './shelf.js';
import { paintOrnament } from './binding.js';
import { breakable, el, outside } from './dom.js';
import { setLeaves } from './leaves.js';

const INK = '#2b1709';

const date = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const facts = (book) => [book.language, book.index ? countFiles(book.index[2]) : ''].filter(Boolean).join(', ');

export class Pages {
  /**
   * `go` is called with { path, sheet, forward } when the reader follows a link
   * inside the book, and `enlarge` with a picture or diagram to look at closely.
   */
  constructor(left, right, { go, enlarge }) {
    this.left = left; this.right = right; this.go = go; this.enlarge = enlarge;
  }

  start(book, state = 'ready') {
    this.book = book; this.state = state; this.path = ''; this.sheet = 0; this.guide = null; this.bound = null;
  }

  /** Fits the text to the pages, in window pixels. */
  fit(at) {
    this.single = at.single;
    const width = at.right - at.middle, height = at.bottom - at.top;
    const size = Math.max(at.single ? 15 : 13, Math.min(width / 24, height / 36));
    this.size = size;
    this.row = Math.max(size * 1.62, at.single ? 34 : 24);
    for (const [page, x] of [[this.left, at.left], [this.right, at.middle]]) {
      page.style.cssText = `left:${x}px;top:${at.top}px;width:${width}px;height:${height}px;--size:${size}px;--row:${this.row}px`;
    }
    this.left.hidden = at.single;
    this.room = height - size * (height < 400 ? 2.4 : 4);
  }

  /** How the current folder's entries fall over pages, two pages to a sheet. */
  spread() {
    const folder = entryAt(this.book.index, this.path) ?? this.book.index;
    const all = folder[1] ?? [];
    const { size, row, room, single } = this;
    const foot = size * 1.9;
    const head = this.measure(folder);
    const plain = Math.floor((room - foot - size * 0.4) / row);
    let headed = Math.floor((room - foot - head) / row);
    // One or two lines more on the first page are better than a page with only those.
    const closer = all.length > headed && all.length <= headed + 2 && (room - foot - head) / all.length;
    this.close = closer && closer >= Math.max(size * 1.42, single ? 32 : 22) ? closer : 0;
    if (this.close) headed = all.length;
    const pages = [];
    let from = 0;
    while (from < all.length || !pages.length) {
      const take = Math.max(3, pages.length ? plain : headed);
      pages.push(all.slice(from, from + take));
      from += take;
    }
    // On the first sheet of the book the left page is the title page.
    const slots = this.path ? pages : [...(single ? [] : [null]), ...pages, ...this.leaves()];
    return { folder, slots, sheets: Math.ceil(slots.length / (single ? 1 : 2)) };
  }

  /** The pages of the guide, set again only when the page size or the guide has changed. */
  leaves() {
    const { book, guide, right, room, size } = this;
    if (!guide?.chapters.length) return [];
    const key = [right.clientWidth, right.clientHeight, size].join();
    if (this.bound?.guide === guide && this.bound.key === key) return this.bound.leaves;
    const host = el('div', {});
    const probe = el('div', { class: 'probe' }, host);
    right.append(probe);
    const width = Math.floor(host.clientWidth);
    const leaves = setLeaves(this.chapters(), { host, width, height: room - size * 2.3, size, book, enlarge: this.enlarge, ornament: () => paintOrnament(book, 220, INK) });
    probe.remove();
    this.bound = { guide, key, leaves };
    return leaves;
  }

  /** Every guide shows at least one picture: without any, it shows what the project is made of. */
  chapters() {
    const { chapters } = this.guide;
    const kinds = kindsOf(this.book.index);
    if (kinds.length < 2 || chapters.some((c) => c.blocks.some((b) => b.type === 'img' || b.type === 'flow'))) return chapters;
    const at = chapters.find((c) => c.key === 'how') ?? chapters.find((c) => c.key === 'what') ?? chapters[0];
    return chapters.map((c) => (c === at ? { ...c, blocks: [...c.blocks, { type: 'parts', kinds }] } : c));
  }

  /** What the book holds, as [title, number of the page, the sheet it is on]. */
  contents() {
    if (this.state !== 'ready') return [];
    const { path } = this;
    this.path = '';
    const { slots } = this.spread();
    this.path = path;
    const front = slots[0] === null ? 1 : 0, per = this.single ? 1 : 2;
    return slots.flatMap((slot, i) => (slot?.starts ? slot.starts.map(({ key, title }) => [title, i + 1 - front, Math.floor(i / per), key]) : i === front ? [['Index', 1, 0, 'index']] : []));
  }

  /** The sheet where a chapter starts, or 0. */
  sheetOf(key) { return this.contents().find((line) => line[3] === key)?.[2] ?? 0; }

  /** The chapter that is open now, so that it can be found again after the pages change size. */
  get chapter() {
    const { slots } = this.spread();
    return slots.slice(0, (this.sheet + 1) * (this.single ? 1 : 2)).findLast((slot) => slot?.starts?.length)?.starts[0].key ?? 'index';
  }

  /** The height of the heading above the first entries, measured on the page itself. */
  measure(folder) {
    const probe = el('div', { class: 'index' }, this.head(folder));
    probe.style.cssText = 'position:absolute;visibility:hidden;inset:0;padding:inherit';
    this.right.append(probe);
    const { height } = probe.firstChild.getBoundingClientRect();
    probe.remove();
    return height;
  }

  get hasNext() { return this.state === 'ready' && this.sheet < this.spread().sheets - 1; }
  get hasBack() { return this.sheet > 0 || this.path !== ''; }

  /** Writes both pages. */
  set() {
    const { left, right, single } = this;
    if (this.state !== 'ready') {
      left.replaceChildren(this.titlePage());
      right.replaceChildren(...(single ? [this.shortTitle()] : []), this.note());
      return;
    }
    const { folder, slots } = this.spread();
    const per = single ? 1 : 2;
    const at = this.sheet * per;
    const write = (page, slot) => {
      if (slot >= slots.length) page.replaceChildren(el('div', { class: 'device' }, paintOrnament(this.book, 260, INK)));
      else if (slots[slot] === null) {
        const title = this.titlePage();
        page.replaceChildren(title);
        // Long titles and descriptions need the room of the ornament.
        const full = () => title.scrollHeight > title.clientHeight;
        if (full()) title.querySelector('canvas').remove();
        for (let lines = 6; lines > 1 && full(); lines -= 1) {
          title.classList.add('long');
          title.querySelector('.about')?.style.setProperty('-webkit-line-clamp', lines);
        }
      } else if (slots[slot].node) page.replaceChildren(slots[slot].node, this.foot(slots, slot));
      else page.replaceChildren(this.indexPage(folder, slots, slot));
    };
    if (single) write(right, at); else { write(left, at); write(right, at + 1); }
  }

  heading() {
    return el('h2', {}, el('a', { href: repoUrl(this.book.name), title: 'Open the repository on GitHub', ...outside }, ...breakable(this.book.name)));
  }

  shortTitle() { return el('div', { class: 'title' }, this.heading()); }

  titlePage() {
    const { book } = this;
    const lines = [
      book.language && `Written in ${book.language}`,
      `Begun ${date(book.created)}`,
      `Last changed ${date(book.pushed)}`,
      book.licence && `${book.licence} licence`,
    ].filter(Boolean);
    const contents = this.contents();
    return el('div', { class: `title${book.about.length > 150 ? ' long' : ''}` },
      el('div', {}, this.heading(), book.about ? el('p', { class: 'about' }, book.about) : ''),
      paintOrnament(book, 220, INK),
      contents.length > 1 ? el('nav', { class: 'contents', ariaLabel: 'Contents' }, el('ol', {}, ...contents.map(([name, page, sheet]) => el('li', {},
        el('button', { type: 'button', class: 'entry', onclick: () => sheet && this.go({ path: '', sheet, forward: true }) },
          el('span', { class: 'name' }, name), el('span', { class: 'dots' }), el('span', { class: 'much' }, page)))))) : '',
      el('div', {},
        el('ul', { class: 'facts' }, ...lines.map((line) => el('li', {}, line))),
        el('a', { class: 'go', href: repoUrl(book.name), ...outside }, 'Open on GitHub')));
  }

  note() {
    const { book, state } = this;
    const words = {
      loading: ['Asking GitHub for the index...'],
      failed: ['GitHub did not send the index. ', el('a', { href: repoUrl(book.name), ...outside }, 'Open the repository'), ' to see its files.'],
    }[state];
    return el('p', { class: 'blank', role: 'status' }, ...words);
  }

  head(folder) {
    const { book, path, single } = this;
    const front = single && !path; // one page at a time has no title page
    return el('header', {},
      front ? this.heading() : '',
      front && book.about ? el('p', { class: 'about' }, book.about) : '',
      front && this.guide?.chapters.length ? el('button', { type: 'button', class: 'go', onclick: () => this.go({ path: '', sheet: this.contents()[1][2], forward: true }) }, 'Read the guide') : '',
      el('h3', {}, ...(path ? breakable(path) : ['Index'])),
      el('p', {}, countFiles(folder[2])));
  }

  indexPage(folder, slots, slot) {
    const { book, path } = this;
    const first = slot === (slots[0] === null ? 1 : 0);
    const entries = slots[slot];
    const page = el('div', { class: 'index' });
    if (first) page.append(this.head(folder));
    if (!entries.length) {
      page.append(el('p', { class: 'blank' }, folder[1] === null
        ? el('a', { href: pathUrl(book, path, true), ...outside }, 'Open this folder on GitHub')
        : 'The pages are blank. Nothing has been added to this repository yet.'));
    } else page.append(el('ol', this.close ? { style: `--row:${this.close}px` } : {}, ...entries.map((entry) => el('li', {}, this.entry(entry)))));
    page.append(this.foot(slots, slot, first));
    return page;
  }

  /** The foot of a page: the way back, the page number, and the first word of the next page, as old books printed it. */
  foot(slots, slot, first) {
    const { path, single } = this;
    const next = slots[slot + 1];
    const foot = el('footer', {});
    if (path && first) {
      const up = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
      foot.append(el('button', { type: 'button', class: 'up', onclick: () => this.go({ path: up, sheet: 0, forward: false }) }, up ? `Back to ${up.split('/').at(-1)}` : 'Back to the index'));
    }
    if (!path) foot.append(el('span', { class: 'number' }, slot + (slots[0] === null ? 0 : 1)));
    if (next && (next.node || next.length) && (single || slot % 2 === 1)) {
      foot.append(el('button', { type: 'button', class: 'catchword', ariaLabel: 'Next page', onclick: () => this.go({ path, sheet: this.sheet + 1, forward: true }) }, next.node ? next.word : next[0][0]));
    }
    return foot;
  }

  entry(entry) {
    const { book } = this;
    const [name] = entry;
    const path = this.path ? `${this.path}/${name}` : name;
    const parts = (label, much) => [el('span', { class: 'name' }, label), el('span', { class: 'dots' }), el('span', { class: 'much' }, much)];
    if (!isFolder(entry)) return el('a', { class: 'entry', href: entryUrl(book, path, entry), title: name, ...outside }, ...parts(name, entryNote(entry)));
    return el('button', { type: 'button', class: 'entry folder', title: name, onclick: () => this.go({ path, sheet: 0, forward: true }) }, ...parts(`${name}/`, entryNote(entry)));
  }
}
