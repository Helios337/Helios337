// Turns GitHub data into books. No page or 3D code here: the library, the
// hourly workflow and the tests all use this file.
import { toGuide } from './guide.js';

export const OWNER = 'Helios337';
export const LIBRARY_URL = 'https://helios337.github.io/Helios337/';
export const REPOS_URL = `https://github.com/${OWNER}?tab=repositories`;

/** Forks are other people's work, so they get no book. Set to true to add them. */
const INCLUDE_FORKS = false;

/** Above this many entries, folders deeper than three levels are only counted. */
const BIG_TREE = 1500;

export const isBook = (repo) =>
  !repo.private && (INCLUDE_FORKS || !repo.fork) && repo.name.toLowerCase() !== OWNER.toLowerCase();

export const repoUrl = (name) => `https://github.com/${OWNER}/${encodeURIComponent(name)}`;

const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/');

export const pathUrl = (book, path, folder) =>
  `${repoUrl(book.name)}/${folder ? 'tree' : 'blob'}/${encodePath(book.branch)}/${encodePath(path)}`;

/** Where an entry of the index leads. */
export const entryUrl = (book, path, entry) =>
  (typeof entry[1] === 'string' ? entry[1] || repoUrl(book.name) : pathUrl(book, path, isFolder(entry)));

/** What stands at the end of an entry's line. */
export const entryNote = (entry) =>
  (isFolder(entry) ? countFiles(entry[2]) : typeof entry[1] === 'string' ? 'linked repository' : fileSize(entry[1]));

export function toBook(repo) {
  return {
    name: repo.name,
    about: (repo.description ?? '').trim(),
    language: repo.language ?? '',
    licence: repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : '',
    created: repo.created_at,
    pushed: repo.pushed_at,
    branch: repo.default_branch,
  };
}

// ---- The index ----
// A file is [name, bytes]. A folder is [name, entries, number of files], where
// entries is null when the folder was only counted. A repository linked inside
// this one (a Git submodule) is [name, its address].

export const isFolder = (entry) => entry.length === 3;

const order = (a, b) => isFolder(b) - isFolder(a) || a[0].localeCompare(b[0], 'en', { sensitivity: 'base', numeric: true });

/** Builds the nested index from the flat list in GitHub's git/trees answer. */
export function toIndex(entries, links = {}) {
  const root = ['', [], 0];
  const folders = new Map([['', root]]);
  const folder = (path) => {
    if (folders.has(path)) return folders.get(path);
    const cut = path.lastIndexOf('/');
    const made = [path.slice(cut + 1), [], 0];
    folders.set(path, made);
    folder(path.slice(0, Math.max(cut, 0)))[1].push(made);
    return made;
  };
  for (const { path, type, size } of entries) {
    if (type === 'tree') folder(path);
    else {
      const cut = path.lastIndexOf('/');
      folder(path.slice(0, Math.max(cut, 0)))[1].push([path.slice(cut + 1), type === 'commit' ? links[path] ?? '' : size ?? 0]);
    }
  }
  const settle = (entry, depth) => {
    entry[1].sort(order);
    entry[2] = entry[1].reduce((n, e) => n + (isFolder(e) ? settle(e, depth + 1) : 1), 0);
    if (entries.length > BIG_TREE && depth > 3) entry[1] = null;
    return entry[2];
  };
  settle(root, 0);
  return root;
}

/** Reads the web addresses of linked repositories from a .gitmodules file. */
export function readLinks(text) {
  const links = {};
  for (const block of text.split(/^\s*\[submodule .*$/m).slice(1)) {
    const value = (key) => block.match(new RegExp(`^\\s*${key}\\s*=\\s*(.+?)\\s*$`, 'm'))?.[1];
    const url = value('url')?.replace(/^(?:ssh:\/\/)?git@([^:/]+)[:/]/, 'https://$1/').replace(/\.git$/, '');
    if (value('path') && /^https:\/\/[\w.-]+\/[\w./~-]+$/.test(url ?? '')) links[value('path')] = url;
  }
  return links;
}

export function entryAt(index, path) {
  return path ? path.split('/').reduce((at, name) => at?.[1]?.find((e) => isFolder(e) && e[0] === name), index) : index;
}

export const countFiles = (n) => (n === 1 ? '1 file' : `${n.toLocaleString('en')} files`);

export function fileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

const KINDS = [
  ['Code', /\.(py|js|mjs|cjs|jsx|ts|tsx|java|kt|go|rs|rb|php|c|h|cc|cpp|hpp|cs|swift|m|r|jl|scala|sh|bat|ps1|sql|html|css|scss|vue|svelte|lua|dart)$/i],
  ['Notebooks', /\.ipynb$/i],
  ['Pictures', /\.(png|jpe?g|gif|webp|svg|ico|bmp|tiff?)$/i],
  ['Data', /\.(csv|tsv|parquet|xlsx?|db|sqlite3?|npz|npy|pkl|mat|h5|jsonl|geojson)$/i],
  ['Models', /\.(pt|pth|onnx|joblib|safetensors|ckpt)$/i],
  ['Writing', /\.(md|markdown|txt|rst|pdf|docx?|pptx?)$/i],
];

/** Counts the files of each kind, as [name, number], most first. */
export function kindsOf(index) {
  const counts = new Map();
  const count = (entry) => {
    if (isFolder(entry)) { if (entry[1]) entry[1].forEach(count); return; }
    const kind = KINDS.find(([, form]) => form.test(entry[0]))?.[0] ?? 'Settings and other';
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  };
  if (index) count(index);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/** Where the README is. GitHub looks in the same three places, in this order. */
export function readmePath(index) {
  for (const folder of ['.github', '', 'docs']) {
    const file = entryAt(index, folder)?.[1]?.find((e) => !isFolder(e) && /^readme\.(md|markdown)$/i.test(e[0]));
    if (file) return folder ? `${folder}/${file[0]}` : file[0];
  }
  return '';
}

// ---- Words about the book ----

/** The first real paragraph of a README as plain text, for a repository without a description. */
export function firstParagraph(markdown, limit = 240) {
  const text = markdown
    .replace(/\r/g, '')
    .replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, '');
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter((l) => l && !/^(#|[-=]{3,}|\||>|!\[|\[!|[-*+] |\d+\. )/.test(l));
    const plain = lines.join(' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/(\*\*|__|`)/g, '')
      .replace(/(^|\W)[*_](\S[^*_]*)[*_](?=\W|$)/g, '$1$2')
      .replace(/\s+/g, ' ')
      .trim();
    if (plain.length >= 25) return shorten(plain, limit);
  }
  return '';
}

/** Cuts at the end of a sentence where one fits, else at a word. */
export function shorten(text, limit) {
  if (text.length <= limit) return text;
  const part = text.slice(0, limit);
  const sentence = part.search(/[.!?](?=[^.!?]*$)\s/);
  if (sentence > limit * 0.4) return part.slice(0, sentence + 1);
  return `${part.slice(0, part.lastIndexOf(' ')).replace(/[,;:\s-]+$/, '')}...`;
}

// ---- How the book looks ----

/** A steady number from 0 to 1 for a book, so it always gets the same binding. */
export function chance(book, salt) {
  let h = 2166136261;
  for (const c of `${salt}/${book.name}`) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const LEATHERS = {
  Python: ['#8a5128', '#6d2f1c', '#9c6630', '#5b3219', '#7b231f'],
  TypeScript: ['#28452f', '#3b5236', '#1f3a34'],
  JavaScript: ['#a5762c', '#8f6420'],
  'Jupyter Notebook': ['#233a58', '#2f4a63'],
  HTML: ['#6a2c4a'],
};
const OTHER_LEATHERS = ['#4a3a5c', '#355560', '#70402a', '#5c5a2c'];
const LABELS = ['#6b1713', '#1c3527', '#17120f', '#1f2c47'];

/** Raised bands on a spine, as parts of its height. The title sits between the middle two. */
const BANDS = [0.135, 0.245, 0.735, 0.845];

export function binding(book) {
  const leathers = book.language ? LEATHERS[book.language] ?? [OTHER_LEATHERS[Math.floor(hashOf(book.language) * 4)]] : ['#cbb58a'];
  const leather = leathers[Math.floor(chance(book, 'leather') * leathers.length)];
  const labels = LABELS.filter((c) => contrast(c, leather) > 22);
  const files = book.index?.[2] ?? 0;
  return {
    leather,
    label: labels[Math.floor(chance(book, 'label') * labels.length)],
    tool: Math.floor(chance(book, 'tool') * 4),
    bands: BANDS,
    marbled: chance(book, 'sides') > 0.45,
    // Units are 10 cm. More files make a thicker book.
    thickness: 0.44 + 0.4 * Math.min(1, Math.log10(files + 1) / 2.7),
    height: 2.24 + 0.5 * chance(book, 'height'),
    width: 1.62 + 0.22 * chance(book, 'width'),
  };
}

const hashOf = (text) => chance({ name: text }, 'language');
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const contrast = (a, b) => Math.hypot(...channels(a).map((v, i) => v - channels(b)[i])) / 2;

// ---- Order on the shelf ----

const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

export const ARRANGE = {
  newest: (a, b) => b.pushed.localeCompare(a.pushed) || byName(a, b),
  name: byName,
  language: (a, b) => (a.language || '~').localeCompare(b.language || '~') || byName(a, b),
  size: (a, b) => (b.index?.[2] ?? 0) - (a.index?.[2] ?? 0) || byName(a, b),
};

// ---- Asking GitHub ----

const API = 'https://api.github.com';

async function ask(path, options) {
  const answer = await fetch(API + path, { headers: { Accept: 'application/vnd.github+json', ...options?.headers }, signal: options?.signal });
  if (!answer.ok) throw Object.assign(new Error(`GitHub answered ${answer.status} for ${path}`), { status: answer.status });
  return answer.json();
}

export async function fetchRepos(options) {
  const all = [];
  for (let page = 1; ; page += 1) {
    const part = await ask(`/users/${OWNER}/repos?type=owner&sort=pushed&per_page=100&page=${page}`, options);
    all.push(...part);
    if (part.length < 100) return all.filter(isBook);
  }
}

export const fetchOwner = (options) => ask(`/users/${OWNER}`, options);

/**
 * The book's index, or an empty one for a repository without commits, and the
 * version of the files it describes.
 */
export async function fetchIndex(book, options) {
  try {
    const { tree, sha: version } = await ask(`/repos/${OWNER}/${encodeURIComponent(book.name)}/git/trees/${encodeURIComponent(book.branch)}?recursive=1`, options);
    const linked = tree.some((entry) => entry.type === 'commit');
    const links = linked ? await fetchText(book, '.gitmodules', version).then(readLinks, () => ({})) : {};
    return { index: toIndex(tree, links), version };
  } catch (error) {
    if (error.status === 409 || error.status === 404) return { index: toIndex([]) };
    throw error;
  }
}

/**
 * A public file as text, or nothing when it does not exist. Its host is not the
 * API, so it never gets the token. That host may send a copy that is some
 * minutes old, but never for an address that names the version of the files.
 */
async function fetchText(book, path, version = book.branch) {
  const answer = await fetch(`https://raw.githubusercontent.com/${OWNER}/${encodeURIComponent(book.name)}/${encodePath(version)}/${encodePath(path)}`);
  if (!answer.ok && answer.status !== 404) throw new Error(`GitHub answered ${answer.status} for ${path}`);
  return answer.ok ? answer.text() : '';
}

/**
 * Reads the README once and takes two things from it: the guide, and the words
 * about the book when the repository has no description. `sizeOf` returns
 * the [width, height] of a picture.
 */
export async function fetchGuide(book, version, sizeOf) {
  const path = readmePath(book.index);
  const text = path ? await fetchText(book, path, version) : '';
  const guide = toGuide(text, { owner: OWNER, name: book.name, branch: book.branch, folder: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '' });
  await Promise.all(guide.chapters.flatMap((c) => c.blocks).filter((b) => b.type === 'img').map(async (b) => { [b.w, b.h] = await sizeOf(b.src).catch(() => [0, 0]); }));
  // Icons and pictures that are gone are left out.
  for (const chapter of guide.chapters) chapter.blocks = chapter.blocks.filter((b) => b.type !== 'img' || b.w >= 100);
  guide.chapters = guide.chapters.filter((c) => c.blocks.length);
  return { guide, about: firstParagraph(text) };
}

/**
 * The desk has room for PLACES books. The repositories worked on last get the
 * places, and `others` says how many are left out.
 */
export const PLACES = 26;
export function fillShelf(repos) {
  const newest = [...repos].sort((a, b) => (b.pushed_at ?? '').localeCompare(a.pushed_at ?? ''));
  return { repos: newest.slice(0, PLACES), others: Math.max(0, repos.length - PLACES) };
}

/**
 * The live list of repositories decides which books exist. The saved copy fills
 * in the index and the text of each book that has not changed since.
 */
export function mergeBooks(saved, repos) {
  const known = new Map(saved.map((book) => [book.name, book]));
  return repos.map((repo) => {
    const book = toBook(repo);
    const old = known.get(book.name);
    if (!old) return { ...book, noDescription: !book.about, isNew: true };
    return { ...old, ...book, about: book.about || old.about, noDescription: !book.about, stale: old.pushed !== book.pushed };
  });
}
