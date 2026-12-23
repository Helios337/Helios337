// Paints a book's leather, gold tooling and lettering onto canvases.
// Each painting has two layers: the colour, and where it is gold.
import { binding, chance } from './shelf.js';

export const TITLE_FONT = '"IM Fell Double Pica", "IM Fell English", "Hoefler Text", Baskerville, Georgia, serif';
const GOLD = '#e2b04e';
const DARK_GOLD = '#8c5a1c'; // on pale vellum, where bright gold would vanish

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });

/** Draws on the colour layer and the gold layer with the same strokes. */
class Painting {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.colour = canvas(w, h);
    this.shine = canvas(w, h); // green: roughness, blue: metal
    this.c = this.colour.getContext('2d');
    this.s = this.shine.getContext('2d');
    this.s.fillStyle = 'rgb(255,158,0)';
    this.s.fillRect(0, 0, w, h);
    this.leaf = GOLD;
  }

  leather(hex, wear, seed) {
    const { c, w, h } = this;
    if (parseInt(hex.slice(1, 3), 16) > 180) this.leaf = DARK_GOLD;
    c.fillStyle = hex;
    c.fillRect(0, 0, w, h);
    c.save();
    // 200 in the wear texture means "unchanged", so lift it with a screen pass.
    c.globalCompositeOperation = 'multiply';
    c.translate(-seed * wear.width, -seed * 0.7 * wear.height);
    const pattern = c.createPattern(wear, 'repeat');
    c.fillStyle = pattern;
    c.fillRect(0, 0, w + wear.width, h + wear.height);
    c.restore();
    c.fillStyle = 'rgba(255,214,160,.10)';
    c.fillRect(0, 0, w, h);
  }

  shade(x0, y0, x1, y1, stops) {
    const g = this.c.createLinearGradient(x0, y0, x1, y1);
    for (const [at, colour] of stops) g.addColorStop(at, colour);
    this.c.fillStyle = g;
    this.c.fillRect(0, 0, this.w, this.h);
  }

  /** Runs a drawing on both layers. */
  gold(draw) {
    this.c.save(); this.c.fillStyle = this.c.strokeStyle = this.leaf; draw(this.c); this.c.restore();
    this.s.save(); this.s.fillStyle = this.s.strokeStyle = 'rgb(255,96,140)'; draw(this.s); this.s.restore();
  }

  rule(x, y, w, h, line) {
    this.gold((c) => { c.lineWidth = line; c.strokeRect(x, y, w, h); });
  }
}

// ---- Finishing tools: small ornaments pressed in gold ----

const petals = (c, n, r, wide) => {
  for (let i = 0; i < n; i += 1) {
    c.save(); c.rotate((i / n) * Math.PI * 2); c.beginPath();
    c.ellipse(0, -r * 0.6, r * wide, r * 0.4, 0, 0, Math.PI * 2); c.fill(); c.restore();
  }
};
const dot = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };

const TOOLS = [
  // Rosette
  (c, r) => { petals(c, 8, r, 0.17); dot(c, 0, 0, r * 0.16); },
  // Sun, for Helios
  (c, r) => {
    dot(c, 0, 0, r * 0.36);
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2, long = i % 2 ? 0.72 : 1;
      c.beginPath();
      c.moveTo(Math.cos(a - 0.12) * r * 0.46, Math.sin(a - 0.12) * r * 0.46);
      c.lineTo(Math.cos(a) * r * long, Math.sin(a) * r * long);
      c.lineTo(Math.cos(a + 0.12) * r * 0.46, Math.sin(a + 0.12) * r * 0.46);
      c.fill();
    }
  },
  // Sprig
  (c, r) => {
    c.lineWidth = r * 0.09;
    c.beginPath(); c.moveTo(0, r); c.quadraticCurveTo(r * 0.1, 0, 0, -r * 0.5); c.stroke();
    for (const side of [-1, 1]) for (const [y, s] of [[0.55, 0.42], [0.1, 0.36], [-0.3, 0.26]]) {
      c.save(); c.translate(side * r * s * 0.95, r * (y - 0.14)); c.rotate(side * 0.9); c.beginPath();
      c.ellipse(0, 0, r * 0.13, r * s * 0.72, 0, 0, Math.PI * 2); c.fill(); c.restore();
    }
    c.save(); c.translate(0, -r * 0.7); petals(c, 5, r * 0.34, 0.26); c.restore();
  },
  // Lozenge
  (c, r) => {
    c.lineWidth = r * 0.1;
    c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.72, 0); c.lineTo(0, r); c.lineTo(-r * 0.72, 0); c.closePath(); c.stroke();
    petals(c, 4, r * 0.62, 0.26);
    for (const [x, y] of [[0.62, 0.7], [-0.62, 0.7], [0.62, -0.7], [-0.62, -0.7]]) dot(c, r * x, r * y, r * 0.09);
  },
];

// ---- Lettering ----

/** Splits a repository name into lines only where it already has a - or _ or a new capital. */
export function titleLines(name, count) {
  const parts = name.split(/(?<=[-_])|(?<=[a-z])(?=[A-Z])/);
  if (count > parts.length) return null;
  let best = null;
  const walk = (from, left, lines) => {
    if (left === 1) {
      const all = [...lines, parts.slice(from).join('')];
      const longest = Math.max(...all.map((l) => l.length));
      if (!best || longest < best.longest) best = { longest, all };
      return;
    }
    for (let to = from + 1; to <= parts.length - left + 1; to += 1) walk(to, left - 1, [...lines, parts.slice(from, to).join('')]);
  };
  walk(0, count, []);
  return best.all;
}

/** The largest lettering that fits a box, over one to `most` lines. */
function fitTitle(c, name, width, height, most, cap = Infinity) {
  let best = { size: 0 };
  for (let n = 1; n <= most; n += 1) {
    const lines = titleLines(name, n);
    if (!lines) break;
    c.font = `100px ${TITLE_FONT}`;
    const widest = Math.max(...lines.map((l) => c.measureText(l).width));
    const size = Math.min(cap, (width / widest) * 100, height / (n * 0.98));
    if (size > best.size * 1.04) best = { size, lines };
  }
  return best;
}

function letter(painting, { lines, size }) {
  painting.gold((c) => {
    c.font = `${size}px ${TITLE_FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    const step = size * 0.96;
    lines.forEach((line, i) => c.fillText(line, 0, (i - (lines.length - 1) / 2) * step + size * 0.31));
  });
}

/** Moves both layers, draws, then puts them back. */
function at(painting, x, y, turn, draw) {
  for (const c of [painting.c, painting.s]) { c.save(); c.translate(x, y); c.rotate(turn); }
  draw();
  for (const c of [painting.c, painting.s]) c.restore();
}

function titleLabel(p, x, y, w, h, colour, draw) {
  const leaf = p.leaf;
  p.leaf = GOLD;
  p.c.fillStyle = colour;
  p.c.fillRect(x, y, w, h);
  const line = Math.max(1.4, p.w * 0.012);
  p.rule(x + line * 1.5, y + line * 1.5, w - line * 3, h - line * 3, line);
  p.rule(x + line * 4, y + line * 4, w - line * 8, h - line * 8, line * 0.6);
  draw();
  p.leaf = leaf;
}

/** The spine, unrolled flat. Its shape must match the book's own proportions. */
export function paintSpine(book, { wear }, look = binding(book), height = 900) {
  const { bands } = look;
  const h = height;
  const w = Math.round((look.thickness * 1.12 / look.height) * h);
  const p = new Painting(w, h);
  p.leather(look.leather, wear, chance(book, 'patch'));

  const line = Math.max(1.6, w * 0.014);
  // Gold on each side of a raised band, and a darker hollow against it.
  for (const band of bands) {
    const y = band * h;
    p.c.fillStyle = 'rgba(20,8,2,.34)';
    p.c.fillRect(0, y - h * 0.0125, w, h * 0.025);
    p.gold((c) => {
      c.fillRect(0, y - h * 0.0165, w, line);
      c.fillRect(0, y + h * 0.0165 - line, w, line);
      for (let x = w * 0.05; x < w; x += w * 0.09) c.fillRect(x, y - line * 1.2, line * 1.1, line * 2.4);
    });
  }
  for (const y of [0.02, 0.034, 0.966, 0.98]) p.gold((c) => c.fillRect(0, y * h, w, line));

  const label = { x: w * 0.09, y: (bands[1] + 0.026) * h, w: w * 0.82, h: (bands[2] - bands[1] - 0.052) * h };
  const across = fitTitle(p.c, book.name, label.w * 0.8, label.h * 0.42, 3, w * 0.34);
  const along = fitTitle(p.c, book.name, label.h * 0.88, label.w * 0.74, 2, w * 0.56);
  if (across.size > h * 0.05 && across.size > along.size * 0.62) {
    // Short names read across the spine, as binders set them.
    const boxHeight = Math.max(label.h * 0.36, across.lines.length * across.size * 1.05 + h * 0.04);
    titleLabel(p, label.x, label.y, label.w, boxHeight, look.label, () =>
      at(p, w / 2, label.y + boxHeight / 2, 0, () => letter(p, across)));
    const rest = label.h - boxHeight;
    const r = Math.min(w * 0.2, rest * 0.17);
    for (const part of [0.3, 0.72]) at(p, w / 2, label.y + boxHeight + rest * part, 0, () => p.gold((c) => TOOLS[look.tool](c, r)));
  } else {
    titleLabel(p, label.x, label.y, label.w, label.h, look.label, () =>
      at(p, w / 2, label.y + label.h / 2, Math.PI / 2, () => letter(p, along)));
  }

  const r = Math.min(w * 0.24, h * 0.034, ((bands[1] - bands[0]) / 2 - 0.0185) * h);
  for (const y of [(0.034 + bands[0]) / 2, (bands[0] + bands[1]) / 2, (bands[2] + bands[3]) / 2]) {
    at(p, w / 2, y * h, 0, () => p.gold((c) => TOOLS[look.tool](c, r)));
  }
  // On a book drawn lying down the year reads the same way as the title.
  at(p, w / 2, ((bands[3] + 0.966) / 2) * h, look.lying ? Math.PI / 2 : 0, () => letter(p, { lines: [book.created.slice(0, 4)], size: Math.min(w * 0.3, h * 0.05) }));

  wearDown(p, look, chance(book, 'rub'), label);
  p.shade(0, 0, w, 0, [[0, 'rgba(12,4,0,.55)'], [0.13, 'rgba(12,4,0,.06)'], [0.42, 'rgba(255,220,170,.07)'], [0.87, 'rgba(12,4,0,.08)'], [1, 'rgba(12,4,0,.6)']]);
  p.shade(0, 0, 0, h, [[0, 'rgba(255,210,150,.14)'], [0.03, 'rgba(12,4,0,0)'], [0.95, 'rgba(12,4,0,.05)'], [1, 'rgba(12,4,0,.45)']]);
  return p;
}

/** Rubs small flecks out of the gold, more at the head and tail where hands pull. */
function wearDown(p, look, start, label) {
  let seed = start * 1e6;
  const next = () => { seed = (seed * 16807 + 11) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 90; i += 1) {
    const x = next() * p.w, end = next(), y = (end < 0.4 ? next() * 0.1 : end < 0.6 ? 1 - next() * 0.08 : next()) * p.h;
    const r = (0.4 + next() * 1.3) * p.w * 0.011;
    p.c.fillStyle = y > label.y && y < label.y + label.h ? look.label : look.leather; p.s.fillStyle = 'rgb(255,190,0)';
    for (const c of [p.c, p.s]) { c.globalAlpha = 0.5; dot(c, x, y, r); c.globalAlpha = 1; }
  }
}

/** The front cover: full leather with a gold frame, or marbled paper with leather corners. */
export function paintCover(book, { wear, marble }, height = 1100) {
  const look = binding(book);
  const h = height, w = Math.round((look.width / look.height) * h);
  const p = new Painting(w, h);
  p.leather(look.leather, wear, chance(book, 'cover'));
  const line = Math.max(2, w * 0.004);
  if (look.marbled) {
    const c = p.c, corner = w * 0.2, back = w * 0.2;
    c.save(); c.beginPath();
    c.moveTo(back, 0); c.lineTo(w - corner, 0); c.lineTo(w, corner); c.lineTo(w, h - corner); c.lineTo(w - corner, h); c.lineTo(back, h);
    c.closePath(); c.clip();
    c.scale(0.8, 0.8); c.fillStyle = c.createPattern(marble, 'repeat'); c.fillRect(0, 0, w * 1.3, h * 1.3);
    c.restore();
    p.gold((g) => {
      g.lineWidth = line;
      g.beginPath(); g.moveTo(back, 0); g.lineTo(back, h); g.stroke();
      g.beginPath(); g.moveTo(w - corner, 0); g.lineTo(w, corner); g.moveTo(w, h - corner); g.lineTo(w - corner, h); g.stroke();
    });
    const box = { w: w * 0.5, h: h * 0.2 }, x = back + (w - back - box.w) / 2, y = h * 0.24;
    titleLabel(p, x, y, box.w, box.h, look.label, () =>
      at(p, x + box.w / 2, y + box.h / 2, 0, () => letter(p, fitTitle(p.c, book.name, box.w * 0.8, box.h * 0.62, 3, h * 0.07))));
  } else {
    const m = w * 0.055;
    p.rule(m, m, w - 2 * m, h - 2 * m, line * 1.4);
    p.rule(m + line * 4, m + line * 4, w - 2 * m - line * 8, h - 2 * m - line * 8, line * 0.7);
    const n = w * 0.19;
    p.rule(n, n, w - 2 * n, h - 2 * n, line);
    for (const [x, y] of [[n, n], [w - n, n], [n, h - n], [w - n, h - n]]) at(p, x, y, 0, () => p.gold((c) => TOOLS[look.tool](c, w * 0.075)));
    at(p, w / 2, h * 0.62, 0, () => p.gold((c) => TOOLS[look.tool === 2 ? 1 : look.tool](c, w * 0.13)));
    at(p, w / 2, h * 0.36, 0, () => letter(p, fitTitle(p.c, book.name, w * 0.52, h * 0.17, 3, h * 0.075)));
  }
  p.shade(0, 0, w, h, [[0, 'rgba(255,220,170,.10)'], [0.5, 'rgba(0,0,0,0)'], [1, 'rgba(12,4,0,.30)']]);
  p.shade(0, 0, w * 0.1, 0, [[0, 'rgba(12,4,0,.5)'], [0.5, 'rgba(12,4,0,.1)'], [0.62, 'rgba(12,4,0,.35)'], [0.75, 'rgba(12,4,0,0)'], [1, 'rgba(12,4,0,0)']]);
  return p;
}

/** One finishing tool as a printed ornament for the title page. */
export function paintOrnament(book, size, ink) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  g.fillStyle = g.strokeStyle = ink;
  g.translate(size / 2, size / 2);
  TOOLS[binding(book).tool](g, size * 0.46);
  return c;
}
