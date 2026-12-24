// Turns a README into the chapters that follow the index of a book: what the
// project does, how it works, how to run it and how to test it. The words, the
// commands and the pictures are the README's own. The library, the hourly
// workflow and the tests all use this file.
import { flat, parse } from './markdown.js';

/** Raise this when guides are made in a new way, so that the saved ones are made again. */
export const GUIDE_FORMAT = 2;

const CHAPTERS = [
  ['what', 'What it does', 1500],
  ['how', 'How it works', 1500],
  ['run', 'How to run it', 1900],
  ['test', 'How to test it', 1000],
  ['found', 'What came of it', 900],
];

// The first rule that fits a heading decides its chapter. A heading that fits none is left to the README.
const RULES = [
  [null, /contents|structure|layout|licen[cs]e|credit|roadmap|future|contribut|acknowledg|reference|citation|changelog|author|contact|deploy|integrity|install link|scopes|documentation/i],
  ['test', /\btest(s|ing)?\b|\bverif(y|ication)\b|\bquality\b|\bproof\b/i],
  ['how', /how .*work|architect|pipeline|how the |how it is organi|under the hood|\bmodels\b|matching|strategy|detection$/i],
  ['run', /\brun\b|running|quick ?start|getting started|set ?up|install|usage|local dev|how to play|prerequisite|requirements|docker|\btraining\b|inference (api|server)|first run|environment|development|launch/i],
  ['what', /what (it|this|works|was|is|the|belongs)|overview|feature|highlight|\bwhy\b|at a glance|problem|about|task \d|introduction/i],
  ['found', /result|finding|screenshot|example|demo|learned|on a real|output|gallery|error analysis/i],
];

const chapterOf = (heading) => (RULES.find(([, words]) => words.test(heading)) ?? [undefined])[0];

const TREE = /^\s*[│|]?\s*(├──|└──|\|--|`--)/m;
const DRAWING = /[┌┐└┘▼▲►]|\+-{3,}|-{2,}>|──/;
const BADGE = /shields\.io|badge|\.svg\?|colab-research|visitor|camo\.githubusercontent/i;

// ---- Mermaid flowcharts ----

const SHAPES = [
  [/^\(\[([\s\S]*)\]\)$/, 'round'], [/^\[\(([\s\S]*)\)\]$/, 'store'], [/^\[\[([\s\S]*)\]\]$/, 'box'], [/^\(\(([\s\S]*)\)\)$/, 'round'],
  [/^\{\{([\s\S]*)\}\}$/, 'choice'], [/^\[[/\\]([\s\S]*)[/\\]\]$/, 'box'], [/^\[([\s\S]*)\]$/, 'box'], [/^\(([\s\S]*)\)$/, 'round'], [/^\{([\s\S]*)\}$/, 'choice'], [/^>([\s\S]*)\]$/, 'box'],
];
const NODE = /^\s*([\p{L}\p{N}_][\p{L}\p{N}_.-]*?)(?=\s|$|[[({>&;]|-[-.]|=|<-|:::)\s*(\(\[[\s\S]*?\]\)|\[\([\s\S]*?\)\]|\[\[[\s\S]*?\]\]|\(\([\s\S]*?\)\)|\{\{[\s\S]*?\}\}|\["[^"]*"\]|\("[^"]*"\)|\{"[^"]*"\}|\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|>[^\]]*\])?(?::::?[\w-]+)?/u;
const LINK = /^\s*(<?(?:--+|==+|-\.+-?)(?:[>xo])?)\s*(?:\|\s*"?([^|"]*)"?\s*\|)?/;
const SPOKEN_LINK = /^\s*<?(?:--|==|-\.)\s+"?([^\s">|-][^"|>]*?)"?\s+(?:--+>|==+>|\.-+>|--+)/;
const clean = (label) => label.trim().replace(/^"|"$/g, '').split(/<br\s*\/?>|\\n|\n/i).map((line) => flat(line ? [line.replace(/<[^>]+>|[*`]/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/#quot;|&quot;/g, '"')] : [])).map((l) => l.trim()).filter(Boolean).join('\n');

/** Reads a Mermaid flowchart as { nodes: [[id, label, shape]], edges: [[from, to, label, both]] }, or null when it is another kind of chart. */
export function readFlow(source) {
  const lines = source.split('\n').map((line) => line.replace(/%%.*$/, '').trim()).filter(Boolean);
  if (!/^(flowchart|graph)\b/i.test(lines[0] ?? '')) return null;
  const nodes = new Map(), edges = [];
  const take = (text) => {
    const found = text.match(NODE);
    if (!found) return null;
    const [all, id, drawn] = found;
    const [match, shape] = SHAPES.map(([form, name]) => [drawn?.match(form), name]).find(([m]) => m) ?? [null, 'box'];
    if (!nodes.has(id)) nodes.set(id, [id, id, 'box']);
    if (match) nodes.set(id, [id, clean(match[1]) || id, shape]);
    return [id, text.slice(all.length)];
  };
  for (const line of lines.slice(1)) {
    if (/^(subgraph|end|direction|classDef|class|style|linkStyle|click|accTitle|accDescr)\b/.test(line)) continue;
    for (const part of line.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
      let rest = part, from = null, label = '', both = false;
      while (rest.trim()) {
        const group = [];
        do { const next = take(rest.replace(/^\s*&/, '')); if (!next) break; group.push(next[0]); rest = next[1]; } while (/^\s*&/.test(rest));
        if (!group.length) break;
        for (const a of from ?? []) for (const b of group) if (a !== b) edges.push([a, b, label, both]);
        const spoken = rest.match(SPOKEN_LINK), link = spoken ?? rest.match(LINK);
        if (!link) break;
        label = clean((spoken ? spoken[1] : link[2]) ?? '').replace(/\n/g, ' ');
        both = /^\s*</.test(link[0]);
        rest = rest.slice(link[0].length);
        from = group;
      }
    }
  }
  if (nodes.size < 2 || nodes.size > 18 || !edges.length) return null;
  // Two arrows between the same two boxes become one arrow with two heads.
  const joined = [];
  for (const [a, b, label, both] of edges) {
    const back = joined.find((e) => e[0] === b && e[1] === a), same = joined.find((e) => e[0] === a && e[1] === b);
    if (same) continue;
    if (back) { back[3] = true; back[2] = [back[2], label].filter(Boolean).join(', '); } else joined.push([a, b, label, both]);
  }
  return { nodes: [...nodes.values()], edges: joined };
}

// ---- Choosing what goes into the book ----

const outside = (address) => /^https?:\/\//i.test(address);
const encodePath = (path) => path.split('/').map((p) => encodeURIComponent(decodeSafe(p))).join('/');
const decodeSafe = (text) => { try { return decodeURIComponent(text); } catch { return text; } };

/** Makes addresses inside a README work outside GitHub, and drops any that are not web addresses. */
function addresses({ owner, name, branch, folder = '' }) {
  const path = (address) => {
    const parts = [];
    for (const part of `${address.startsWith('/') ? '' : folder}/${address.replace(/[?#].*$/, '')}`.split('/')) {
      if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part);
    }
    return encodePath(parts.join('/'));
  };
  const home = `https://github.com/${owner}/${encodeURIComponent(name)}`;
  return {
    link: (address) => {
      if (outside(address)) return address;
      if (address.startsWith('#')) return `${home}${address}`;
      return /^[a-z][\w+.-]*:/i.test(address) || address.startsWith('//') ? '' : `${home}/blob/${encodePath(branch)}/${path(address)}`;
    },
    picture: (address) => {
      const own = address.match(new RegExp(`^https://(?:raw\\.githubusercontent\\.com/${owner}/${name}/|github\\.com/${owner}/${name}/(?:raw|blob)/)(?:refs/heads/)?[^/]+/(.+)$`, 'i'));
      if (outside(address) && !own) return ''; // only the project's own pictures
      const file = own ? encodePath(own[1].replace(/[?#].*$/, '')) : path(address);
      return /\.(png|jpe?g|gif|webp|svg)$/i.test(file) ? `https://raw.githubusercontent.com/${owner}/${encodeURIComponent(name)}/${encodePath(branch)}/${file}` : '';
    },
  };
}

const COST = {
  p: (b) => flat(b.words).length, quote: (b) => flat(b.words).length, h: () => 40,
  ul: (b) => b.items.reduce((n, words) => n + flat(words).length + 12, 0), ol: (b) => b.items.reduce((n, words) => n + flat(words).length + 12, 0),
  code: (b) => b.text.split('\n').reduce((n, line) => n + Math.max(24, line.length), 0),
  table: (b) => b.rows.reduce((n, row) => n + row.reduce((m, words) => m + flat(words).length, 0) + 10, 0),
  img: () => 0, flow: () => 0,
};
const cost = (block) => COST[block.type](block);

/** A heading, or a line such as "The four events:", needs what comes after it. */
const leadsNowhere = (block) => block?.type === 'h' || (block?.type === 'p' && /:$/.test(flat(block.words).trim()));

/** Keeps blocks until the chapter is full. A long list or table is cut between its lines. */
function fill(blocks, limit) {
  const kept = [];
  let used = 0, cut = false;
  for (const block of blocks) {
    const price = cost(block);
    if (used + price <= limit || (!kept.length && block.type === 'p')) { kept.push(block); used += price; continue; }
    if (!cut) while (leadsNowhere(kept.at(-1))) kept.pop();
    cut = true;
    const part = block.items ? 'items' : block.rows ? 'rows' : null;
    if (part && limit - used > 260) {
      const some = { ...block, [part]: [] };
      for (const line of block[part]) { if (used + cost({ ...some, [part]: [...some[part], line] }) > limit) break; some[part].push(line); }
      if (some[part].length > (part === 'rows' ? 2 : 1)) { kept.push(some); }
    }
    // Pictures further on may still come along, but no more text.
    used = limit;
  }
  while (kept.at(-1)?.type === 'h') kept.pop();
  return { kept, cut };
}

const CODE_LINES = 26;

/** The guide of a book: { chapters: [{ key, title, blocks, more }] }. */
export function toGuide(markdown, book) {
  const { link, picture } = addresses(book);
  const words = (list) => list.map((w) => {
    if (typeof w === 'string' || w[0] !== 'a') return w;
    const href = link(w[2]);
    return href ? ['a', w[1], href] : w[1];
  });
  const seen = new Set();
  const tidy = (block) => {
    if (block.words) return { ...block, words: words(block.words) };
    if (block.items) return { ...block, items: block.items.map(words) };
    if (block.rows) return { ...block, rows: block.rows.map((row) => row.map(words)) };
    if (block.type === 'img') {
      const src = BADGE.test(block.src) ? '' : picture(block.src);
      if (!src || seen.has(src)) return null;
      seen.add(src);
      return { type: 'img', src, alt: block.alt };
    }
    if (block.type === 'code') {
      if (block.lang === 'mermaid') { const flow = readFlow(block.text); return flow && { type: 'flow', ...flow }; }
      // The index already shows the folders, and a wide typed drawing cannot be read on a page.
      if (TREE.test(block.text)) return null;
      const all = block.text.split('\n');
      if (DRAWING.test(block.text) && !/^(ba|z)?sh$|^console$|^powershell$/.test(block.lang) && all.length > 3) return null;
      return { type: 'code', text: all.length > CODE_LINES ? `${all.slice(0, CODE_LINES).join('\n')}\n...` : block.text };
    }
    return block;
  };

  const parts = new Map(CHAPTERS.map(([key]) => [key, []]));
  const spare = []; // pictures from sections that have no chapter
  const all = parse(markdown);
  const title = all.findIndex((b) => b.type === 'h');
  // Everything before the first real heading is the introduction.
  let chapter = 'what', depth = 9, section = '', first = true;
  all.forEach((block, i) => {
    if (block.type === 'h') {
      if (i === title && (block.level === 1 || all.filter((b) => b.type === 'h' && b.level === block.level).length === 1)) return;
      const kind = chapterOf(block.text);
      if (block.level <= depth || first) {
        first = false; depth = block.level; chapter = kind ?? null; section = chapter;
        // Several sections in one chapter keep their own headings.
        if (chapter && !plainTitle(chapter, block.text)) parts.get(chapter).push({ type: 'h', text: heading(block.text) });
        return;
      }
      // A smaller heading may belong elsewhere: "Run the tests" inside "Quick start".
      const moved = (section === 'run' && kind === 'test') || (section === null && (kind === 'test' || kind === 'run'));
      chapter = moved ? kind : section;
      if (chapter && !(moved && !parts.get(chapter).length)) parts.get(chapter).push({ type: 'h', text: heading(block.text) });
      return;
    }
    const ready = tidy(block);
    if (!ready) return;
    if (chapter) parts.get(chapter).push(ready);
    else if (ready.type === 'img' || (ready.type === 'flow' && !parts.get('how').some((b) => b.type === 'flow'))) (ready.type === 'flow' ? parts.get('how') : spare).push(ready);
  });
  if (![...parts.values()].flat().some((b) => b.type === 'img')) parts.get(parts.get('found').length ? 'found' : 'what').push(...spare.slice(0, 2));

  const chapters = CHAPTERS.flatMap(([key, name, limit]) => {
    const blocks = parts.get(key).filter((b, i, list) => !(b.type === 'h' && (!list[i + 1] || list[i + 1].type === 'h')));
    let pictures = 0;
    const { kept, cut } = fill(blocks.filter((b) => b.type !== 'img' || (pictures += 1) <= 3), limit);
    // A chapter opens with its diagram.
    const flows = kept.filter((b) => b.type === 'flow').slice(0, 2);
    const order = key === 'how' ? [...flows, ...kept.filter((b) => b.type !== 'flow')] : kept;
    return order.length ? [{ key, title: name, blocks: order, ...(cut || pictures > 3 ? { more: true } : {}) }] : [];
  });
  return { chapters };
}

const plainTitle = (key, text) => ({ what: /^what it does$|^overview$/i, how: /^how (it|this) works$|^architecture$/i, run: /^(how to )?run( it)?( locally)?$|^quick ?start$|^getting started$|^set ?up$|^usage$/i, test: /^(how to )?tests?( it)?$|^testing$|^verification$/i, found: /^results?$/i })[key].test(text);
const heading = (text) => text.replace(/^\d+(\.\d+)*[.)]?\s+/, '').replace(/^[^\p{L}\p{N}(]+/u, '').replace(/\s*:$/, '');
