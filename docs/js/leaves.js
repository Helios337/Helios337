// Sets the guide of a book (see guide.js) in pages of the right size. A long
// text, list, table or set of commands is divided where a page ends, and a
// picture that does not fit any more moves to the top of the next page.
import { el, breakable, outside } from './dom.js';
import { engrave } from './engraving.js';
import { flat } from './markdown.js';
import { repoUrl } from './shelf.js';

/** Printed quotation marks instead of typed ones. */
const curl = (text) => text.replace(/(^|[\s([{-])"/g, '$1\u201c').replace(/"/g, '\u201d').replace(/(^|[\s([{\u201c])'/g, '$1\u2018').replace(/'/g, '\u2019');

const say = (words) => words.map((w, i) => {
  // A mark right after a piece in italics or code closes the quotation.
  if (typeof w === 'string') return i ? curl(`\u2060${w}`).slice(1) : curl(w);
  const [kind, text, href] = w;
  if (kind === 'a') return el('a', { href, ...outside }, ...breakable(text));
  return el({ b: 'strong', i: 'em', c: 'code' }[kind], {}, ...(kind === 'c' ? breakable(text) : [curl(text)]));
});

// ---- Dividing a block in two ----

const atoms = (words) => words.flatMap((w) => {
  const [kind, text, href] = typeof w === 'string' ? ['', w] : w;
  return text.split(/(?<= )/).map((part) => [kind, part, href]);
});
const join = (list) => {
  const out = [];
  for (const [kind, text, href] of list) {
    const last = out.at(-1);
    if (last && last[0] === kind && last[2] === href) last[1] += text; else out.push([kind, text, href]);
  }
  return out.map(([kind, text, href]) => (kind ? [kind, text, href] : text));
};

/** Cuts a list after n words. An item is only divided when enough words stand on both sides. */
function cutList(block, n) {
  let at = 0, left = n;
  while (at < block.items.length && left >= atoms(block.items[at]).length) { left -= atoms(block.items[at]).length; at += 1; }
  const item = atoms(block.items[at] ?? []);
  left = Math.min(left, item.length - 10);
  const divide = left >= 14;
  return [
    { ...block, items: [...block.items.slice(0, at), ...(divide ? [join(item.slice(0, left))] : [])] },
    { ...block, items: [...(divide ? [join(item.slice(left))] : [block.items[at]].filter(Boolean)), ...block.items.slice(at + 1)], start: (block.start ?? 1) + at, goesOn: divide || (!at && block.goesOn) },
  ];
}

/** For each kind: how many parts it has, the fewest that may stand alone at either side, and the cut itself. */
const DIVIDE = {
  p: [(b) => atoms(b.words).length, 12, 10, (b, n) => [{ ...b, words: join(atoms(b.words).slice(0, n)) }, { ...b, words: join(atoms(b.words).slice(n)), goesOn: true }]],
  ul: [(b) => b.items.reduce((n, words) => n + atoms(words).length, 0), 1, 1, cutList],
  code: [(b) => b.text.split('\n').length, 2, 2, (b, n) => {
    const lines = b.text.split('\n'), all = b.all ?? b.text;
    return [{ ...b, all, text: lines.slice(0, n).join('\n') }, { ...b, all, text: lines.slice(n).join('\n') }];
  }],
  table: [(b) => b.rows.length - 1, 2, 1, (b, n) => [{ ...b, rows: b.rows.slice(0, n + 1) }, { ...b, rows: [b.rows[0], ...b.rows.slice(n + 1)] }]],
};
DIVIDE.quote = DIVIDE.p;
DIVIDE.ol = DIVIDE.ul;

// ---- Drawing a block ----

/** A line of commands breaks between words. Only a long address may break inside, after a slash. */
const commandLine = (line, most) => el('div', {}, ...(line.match(/^\s*\S+|\s+\S+/g) ?? [' ']).flatMap((word) => {
  const [, space, rest] = word.match(/^(\s*)(.*)$/);
  return [space, rest.length < most * 0.62 ? el('span', {}, rest) : el('span', { class: 'far' }, ...rest.split(/(?<=\w\/)(?=\w)/).flatMap((part, i) => (i ? [el('wbr'), part] : [part])))];
}));

/** A remark at the end of a line that is too long goes above it. */
function commandLines(text, most) {
  const lines = text.split('\n');
  const remark = /^(\s*)(\S.*?)\s+#\s+(.+)$/;
  if (!lines.some((line) => line.length > most && remark.test(line) && !line.trim().startsWith('#'))) return lines;
  return lines.flatMap((line) => { const found = !line.trim().startsWith('#') && line.match(remark); return found ? [`${found[1]}# ${found[3]}`, found[1] + found[2]] : [line]; });
}

function code(block, { width, size }) {
  const most = Math.floor((width - size * 1.4) / (size * 0.82 * 0.6));
  const button = el('button', { type: 'button', class: 'copy', onclick: async () => {
    const done = await navigator.clipboard.writeText(block.all ?? block.text).then(() => true, () => false);
    button.textContent = done ? 'Copied' : 'Select the text to copy it';
    setTimeout(() => { button.textContent = 'Copy'; }, 1800);
  } }, 'Copy');
  return el('div', { class: 'commands' }, el('pre', {}, ...commandLines(block.text, most).map((line) => commandLine(line, most))), button);
}

function asList({ rows: [names, ...rows] }) {
  return el('ul', { class: 'rows' }, ...rows.map(([first, ...rest]) => el('li', {},
    el('strong', {}, ...say(first ?? [])),
    ...rest.flatMap((words, i) => (flat(words).trim() ? [i ? '; ' : ' ', ...(rest.length > 1 && flat(names[i + 1] ?? []) ? [el('em', {}, `${flat(names[i + 1])}: `)] : []), ...say(words)] : [])))));
}

function table(block, { width, host }) {
  const [names, ...rows] = block.rows;
  const named = names.some((words) => flat(words).trim());
  const grid = el('table', {}, named && el('thead', {}, el('tr', {}, ...names.map((c) => el('th', { scope: 'col' }, ...say(c))))), el('tbody', {}, ...rows.map((row) => el('tr', {}, ...row.map((c) => el('td', { class: flat(c).length < 15 ? 'whole' : '' }, ...say(c)))))));
  const list = asList(block);
  if (!block.form) {
    // Narrow columns make tall rows. Then the same facts read better as a list.
    host.append(grid, list);
    block.form = grid.offsetWidth <= width + 1 && grid.offsetHeight <= list.offsetHeight * (names.length > 2 ? 1.12 : 1.45) ? 'grid' : 'list';
    grid.remove(); list.remove();
  }
  return block.form === 'grid' ? grid : list;
}

function picture(block, { width, left, height, enlarge }, force) {
  // Of a very tall picture, such as a whole web page, the page shows the top.
  const shape = Math.max(block.w / block.h, 0.78);
  const natural = Math.min(width - 10, block.w) / shape;
  const caption = /\.\w{3,4}$/.test(block.alt) || block.alt.length < 4 ? '' : block.alt;
  const most = Math.min(natural, height * (block.beside ? 0.4 : 0.62));
  const room = left - 26 - (caption ? 22 * Math.ceil(caption.length / 48) : 0);
  if (!force && room < most * 0.8) return null;
  const high = Math.max(40, Math.min(most, room)), wide = high * shape;
  const image = el('img', { src: block.src, alt: block.alt, width: Math.round(wide), height: Math.round(high), decoding: 'async', style: `aspect-ratio:${Math.round(wide)}/${Math.round(high)}` });
  return el('figure', { class: 'plate' }, el('button', { type: 'button', ariaLabel: `Look closer: ${block.alt || 'picture'}`, title: 'Look closer', onclick: () => enlarge(block) }, image), caption && el('figcaption', {}, caption));
}

function chart(block, { width, left, size, enlarge }, force) {
  const svg = engrave(block, { width, height: Math.max(80, left - 14), size });
  if (!svg || (!force && svg.dataset.letters < size * 0.68)) return null;
  return el('figure', { class: 'chart' }, el('button', { type: 'button', title: 'Look closer', onclick: () => enlarge(block) }, svg));
}

/** Shows what a project is made of, for a README that has no diagram or picture. */
function parts(block) {
  const most = Math.max(...block.kinds.map(([, n]) => n));
  return el('figure', { class: 'parts' }, el('figcaption', {}, 'What it is made of'),
    ...block.kinds.map(([name, n]) => el('p', {}, el('span', {}, name), el('i', { style: `--part:${Math.max(0.02, n / most)}` }), el('b', {}, n.toLocaleString('en')))));
}

const DRAW = {
  p: (b) => el('p', { class: b.goesOn ? 'on' : '' }, ...say(b.words)),
  quote: (b) => el('blockquote', {}, ...say(b.words)),
  h: (b) => el('h4', {}, ...breakable(b.text)),
  ul: (b) => el('ul', { class: b.goesOn ? 'on' : '' }, ...b.items.map((words) => el('li', {}, ...say(words)))),
  ol: (b) => el('ol', { class: b.goesOn ? 'on' : '', start: b.start ?? 1 }, ...b.items.map((words) => el('li', {}, ...say(words)))),
  more: (b, { book }) => el('p', { class: 'more' }, el('a', { href: `${repoUrl(book.name)}#readme`, ...outside }, 'The README has more on this')),
  code, table, parts, img: picture, flow: chart,
};

// ---- Filling the pages ----

/** The largest beginning of a block that still fits, and the rest of it. */
function divide(block, draw, text, left, force) {
  const [count, before, after, cut] = DIVIDE[block.type] ?? [() => 0, 1, 1];
  const none = (part) => part.items?.length === 0;
  const fits = (n) => {
    const [here] = cut(block, n);
    if (none(here)) return true;
    const part = draw(here);
    text.append(part);
    const good = left() >= 0;
    part.remove();
    return good;
  };
  let low = 0, high = count(block) - after;
  while (low < high) { const n = Math.ceil((low + high) / 2); if (fits(n)) low = n; else high = n - 1; }
  if (!low || (low < before && !force)) return [];
  const [here, rest] = cut(block, low);
  return none(here) ? [] : [here, rest];
}

/** The first words of a page. */
const opening = (text) => (text.firstChild?.querySelector('pre div, li, td') ?? text.firstChild)?.textContent.trim().split(/\s+/).slice(0, 2).join(' ') ?? '';

const leadsIn = (block, next) => block.type === 'h' || (block.type === 'p' && /:$/.test(flat(block.words).trim()) && ['ul', 'ol', 'code', 'table'].includes(next?.type));

/**
 * Returns the pages of a guide as [{ starts, node, word }], where `starts` lists
 * the chapters that begin on the page. `host` is an element with the width of a
 * page's text and `height` the space on a page.
 */
export function setLeaves(chapters, { host, width, height, size, book, enlarge, ornament }) {
  const leaves = [];
  let leaf = null;
  const left = () => height - leaf.head.offsetHeight - leaf.text.offsetHeight;
  const open = (key, title, first) => {
    const head = first ? el('header', {}, el('h3', {}, title)) : el('header', { class: 'running' }, el('p', {}, `${title}, continued`));
    const text = el('div', { class: 'text' });
    leaf = { head, text, node: el('section', { class: `guide ${key}${first ? ' opens' : ''}` }, head, text), starts: [], runsOn: !first };
    host.replaceChildren(leaf.node);
    leaves.push(leaf);
  };
  /** Puts as many blocks as fit on the open page. Returns the blocks that are left, and whether any went in. */
  const fill = (blocks, alone) => {
    const { text } = leaf, placed = [], held = [];
    let queue = [...blocks];
    const draw = (block, force) => DRAW[block.type](block, { width, height, size, book, enlarge, host: text, left: left() }, force);
    while (queue.length) {
      const block = queue.shift(), force = alone && !placed.length;
      const drawn = draw(block, force);
      if (!drawn) {
        // A picture waits for the next page, and the text goes on here.
        if (placed.length && queue.length && !['h', 'more'].includes(queue[0].type) && held.length < 2) { held.push(block); continue; }
        if (!force) { queue.unshift(block); break; }
        continue; // it cannot be drawn at all
      }
      text.append(drawn);
      if (left() >= 0) { placed.push([block, drawn]); continue; }
      drawn.remove();
      const [here, rest] = divide(block, draw, text, left, force);
      if (here) { const part = draw(here); text.append(part); placed.push([here, part]); queue.unshift(rest); }
      else if (force) { text.append(drawn); placed.push([block, drawn]); }
      else queue.unshift(block);
      break;
    }
    queue = [...held, ...queue];
    // A heading, or a line that introduces a list, never stands alone at the foot of a page.
    while (queue.length && placed.length > (alone ? 1 : 0) && leadsIn(placed.at(-1)[0], queue[0])) { const [block, drawn] = placed.pop(); drawn.remove(); queue.unshift(block); }
    return [queue, placed.length > 0];
  };
  const finish = () => { if (leaf && left() > size * 9) leaf.text.append(el('div', { class: 'device' }, ornament())); };

  for (const { key, title, blocks, more } of chapters) {
    // Two pictures in a row are drawn a little smaller, so that both fit on one page.
    const beside = (i) => blocks[i]?.type === 'img';
    let rest = [...blocks.map((b, i) => (b.type === 'img' ? { ...b, beside: beside(i - 1) || beside(i + 1) } : b)), ...(more ? [{ type: 'more' }] : [])], started = false;
    // When a chapter ends high on its last page, the next one starts below it.
    if (leaf?.runsOn && left() > height * 0.5) {
      const heading = el('header', { class: 'next' }, el('h3', {}, title));
      leaf.text.append(heading);
      [rest, started] = fill(rest, false);
      if (started) leaf.starts.push({ key, title }); else heading.remove();
    }
    if (!started) finish();
    while (rest.length) {
      open(key, title, !started);
      [rest] = fill(rest, true);
      if (!started) leaf.starts.push({ key, title });
      started = true;
    }
  }
  finish();
  for (const page of leaves) page.word = page.runsOn ? opening(page.text) : page.starts[0].title;
  host.replaceChildren();
  return leaves;
}
