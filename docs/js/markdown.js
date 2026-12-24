// Reads the parts of Markdown that READMEs use and returns plain data. Nothing
// here is ever turned into HTML, so a README cannot put code into the library.
//
// Blocks:  { type: 'h', level, text } { type: 'p', words } { type: 'quote', words }
//          { type: 'ul' | 'ol', items: [words] } { type: 'code', lang, text }
//          { type: 'table', rows: [[words]] } { type: 'img', src, alt }
// Words:   a string, or [kind, text, href] where kind is b, i, c (code) or a (link).

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', rarr: '→', larr: '←', mdash: '-', ndash: '-', hellip: '...', copy: '©', times: '×' };
const decode = (text) => text.replace(/&(#x?[\da-f]+|\w+);/gi, (all, name) => {
  if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? all;
  const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 31 && code < 0x110000 ? String.fromCodePoint(code) : '';
});

const attribute = (tag, name) => decode(tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))?.slice(2).find((v) => v !== undefined) ?? '');

const IMAGE = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*["'])?\s*\)/;
const LINKED_IMAGE = new RegExp(`\\[\\s*${IMAGE.source}\\s*\\]\\([^)]*\\)`, 'g');
const PIECE = /(`+)([\s\S]*?[^`])\1(?!`)|\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*["'])?\s*\)|<(https?:\/\/[^>\s]+)>|\*\*([\s\S]+?)\*\*|(?<![\w])__([\s\S]+?)__(?!\w)|\*([^\s*](?:[^*]*[^\s*])?)\*|(?<![\w])_([^\s_](?:[^_]*[^\s_])?)_(?!\w)|\bhttps?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/;

// Code words come first, so that `<your-site>` is not taken for a tag.
const TAG = /(`+)[\s\S]*?[^`]\1(?!`)|<br\s*\/?>|<(?!https?:)\/?[a-z][^>]*>/gi;

/** Splits a line of text into words and marked pieces. */
export function inline(source) {
  const text = source.replace(TAG, (all, code) => (code ? all : /^<br/i.test(all) ? ' ' : ''));
  const out = [];
  const plain = (part) => {
    const clean = decode(part.replace(/\\([\\`*_{}[\]()#+\-.!|<>~])/g, '$1').replace(/~~/g, ''));
    if (!clean) return;
    if (typeof out.at(-1) === 'string') out[out.length - 1] += clean; else out.push(clean);
  };
  let rest = text;
  for (let found = rest.match(PIECE); found; found = rest.match(PIECE)) {
    const [all, , code, label, href, bare, bold, bold2, slant, slant2] = found;
    // A backslash in front means the mark is meant as an ordinary character.
    if (rest[found.index - 1] === '\\') { plain(rest.slice(0, found.index + 1)); rest = rest.slice(found.index + 1); continue; }
    plain(rest.slice(0, found.index));
    rest = rest.slice(found.index + all.length);
    if (code !== undefined) out.push(['c', code.trim()]);
    else if (label !== undefined) { const words = flat(inline(label)); if (words) out.push(['a', words, href]); }
    else if (bold ?? bold2) { const inner = inline(bold ?? bold2); if (inner.length === 1 && Array.isArray(inner[0])) out.push(inner[0]); else out.push(['b', flat(inner)]); }
    else if (slant ?? slant2) out.push(['i', flat(inline(slant ?? slant2))]);
    else out.push(['a', bare ?? all, bare ?? all]);
  }
  plain(rest);
  const words = out.map((w) => (typeof w === 'string' ? w.replace(/\s+/g, ' ') : w));
  if (typeof words[0] === 'string') words[0] = words[0].trimStart();
  if (typeof words.at(-1) === 'string') words[words.length - 1] = words.at(-1).trimEnd();
  return words.filter((w) => w !== '');
}

/** The words without their marks. */
export const flat = (words) => words.map((w) => (typeof w === 'string' ? w : w[1])).join('');

const ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const DIVIDER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((cell) => inline(cell.trim().replace(/\\\|/g, '|')));

export function parse(markdown) {
  const lines = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/<!--[\s\S]*?-->/g, '').split('\n');
  const blocks = [];
  const images = (text) => {
    // Pictures leave the text and become blocks of their own.
    const found = [];
    const keep = (alt, src) => { found.push({ type: 'img', src, alt: alt.trim() }); return ' '; };
    const left = text
      .replace(LINKED_IMAGE, (all, alt, src) => keep(alt, src))
      .replace(new RegExp(IMAGE.source, 'g'), (all, alt, src) => keep(alt, src))
      .replace(/<img\b[^>]*>/gi, (tag) => keep(attribute(tag, 'alt'), attribute(tag, 'src')));
    return [left, found];
  };
  const paragraph = (raw, type = 'p') => {
    const [text, found] = images(raw);
    const words = inline(text);
    if (/[\p{L}\p{N}]/u.test(flat(words))) blocks.push({ type, words });
    blocks.push(...found);
  };

  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }

    const fence = line.match(/^(\s*)(`{3,}|~{3,})\s*([\w+-]*)/);
    if (fence) {
      const [, indent, mark, lang] = fence;
      const body = [];
      for (i += 1; i < lines.length && !new RegExp(`^\\s*${mark[0]}{${mark.length},}\\s*$`).test(lines[i]); i += 1) body.push(lines[i].slice(Math.min(indent.length, lines[i].search(/\S|$/))));
      i += 1;
      if (body.join('').trim()) blocks.push({ type: 'code', lang: lang.toLowerCase(), text: body.join('\n').replace(/^\n+|\s+$/g, '') });
      continue;
    }

    const heading = line.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) { blocks.push({ type: 'h', level: heading[1].length, text: flat(inline(images(heading[2])[0])).trim() }); i += 1; continue; }
    const html = line.match(/^\s*<h([1-6])\b[^>]*>(.*?)<\/h\1>\s*$/i);
    if (html) { blocks.push({ type: 'h', level: Number(html[1]), text: flat(inline(images(html[2])[0])).trim() }); i += 1; continue; }
    if (/^ {0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { i += 1; continue; }

    if (line.includes('|') && DIVIDER.test(lines[i + 1] ?? '') && cells(line).length === cells(lines[i + 1]).length) {
      const rows = [cells(line)];
      for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i += 1) rows.push(cells(lines[i]).slice(0, rows[0].length));
      blocks.push({ type: 'table', rows });
      continue;
    }

    if (/^\s*>/.test(line)) {
      const body = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i += 1) body.push(lines[i].replace(/^\s*>\s?/, '').replace(/^\[!(\w)(\w+)\]\s*$/, (_, first, rest) => `**${first.toUpperCase()}${rest.toLowerCase()}:**`));
      paragraph(body.join(' '), 'quote');
      continue;
    }

    const item = line.match(ITEM);
    if (item) {
      const base = item[1].length;
      const list = { type: /\d/.test(item[2]) ? 'ol' : 'ul', items: [] };
      const inside = [];
      let text = null;
      const finish = () => { if (text !== null) { const [clean, found] = images(text); list.items.push(inline(clean)); inside.push(...found); } text = null; };
      const put = () => { finish(); if (list.items.length) blocks.push({ ...list, items: list.items.filter((words) => words.length) }); blocks.push(...inside); list.items = []; inside.length = 0; };
      let number = 0;
      for (; i < lines.length; i += 1) {
        const at = lines[i], next = at.match(ITEM);
        if (!at.trim()) {
          // A list goes on after an empty line only with another item or indented text.
          const after = lines.slice(i + 1).find((l) => l.trim()) ?? '';
          if (!(after.match(ITEM)?.[1].length >= base && Boolean(/\d/.test(after.match(ITEM)[2])) === (list.type === 'ol')) && !(after.search(/\S/) > base)) break;
        } else if (/^\s*(`{3,}|~{3,})/.test(at)) {
          if (at.search(/\S/) <= base) break;
          put();
          const mark = at.trim().match(/^[`~]+/)[0], depth = at.search(/\S/), body = [];
          for (i += 1; i < lines.length && !lines[i].trim().startsWith(mark); i += 1) body.push(lines[i].slice(Math.min(depth, lines[i].search(/\S|$/))));
          if (body.join('').trim()) blocks.push({ type: 'code', lang: at.trim().slice(mark.length).trim().toLowerCase(), text: body.join('\n').trimEnd() });
          list.start = number + 1;
        } else if (next && next[1].length <= base + 1) {
          if (/\d/.test(next[2]) !== (list.type === 'ol')) break;
          finish(); number += 1; text = next[3].replace(/^\[[ xX]\]\s+/, '');
        } else if (next) { text = text === null ? next[3] : `${text}${/[.:;,!?]$/.test(text.trim()) ? '' : ';'} ${next[3]}`; } // an inner list joins its item
        else if (at.search(/\S/) > base || text !== null && !/^\s*(#|\||>|<)/.test(at)) text = text === null ? at.trim() : `${text} ${at.trim()}`;
        else break;
      }
      put();
      continue;
    }

    const body = [];
    for (; i < lines.length && lines[i].trim() && !(body.length && (/^ {0,3}(#{1,6}\s|>|`{3,}|~{3,})/.test(lines[i]) || ITEM.test(lines[i]) || /^\s*<h[1-6]\b/i.test(lines[i]) || (/^\s*\|/.test(lines[i]) && !/^\s*\|/.test(body[0])))); i += 1) {
      if (body.length && /^ {0,3}(=+|-{2,})\s*$/.test(lines[i])) { blocks.push({ type: 'h', level: lines[i].includes('=') ? 1 : 2, text: flat(inline(body.join(' '))) }); body.length = 0; i += 1; break; }
      body.push(lines[i]);
    }
    if (body.length) paragraph(body.join(' '));
  }
  return blocks;
}
