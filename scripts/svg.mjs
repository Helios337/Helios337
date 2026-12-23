// Builds the README images. GitHub blocks scripts and web fonts inside images,
// so motion uses SMIL and every word is drawn as an outline.
import { readFileSync } from 'node:fs';
import { ORBITS, fly, periodOf } from '../docs/engine.js';
import { WORLDS } from '../docs/worlds.js';
import { FIRE, INK, PAPER, SKY, chart, halo, labelOffset, pad, pathOf, planet, probe, sun } from '../docs/art.js';

const font = JSON.parse(readFileSync(new URL('./glyphs.json', import.meta.url)));
const n = (v, d = 1) => +v.toFixed(d);

export function measure(text, size) {
  return [...text].reduce((w, c) => w + (font.glyphs[c] ?? font.glyphs['?'])[0], 0) * (size / font.unitsPerEm);
}

// Moves an outline sideways. The font only uses absolute M, L, H, V, Q and Z.
function shiftX(d, dx) {
  return d.replace(/([MLHVQZ])([^MLHVQZ]*)/g, (_, op, args) => {
    const v = (args.match(/-?\d+/g) ?? []).map(Number);
    if (op === 'H') return `H${v.map((x) => x + dx).join(' ')}`;
    if (op === 'V' || op === 'Z') return op + v.join(' ');
    return op + v.map((x, i) => (i % 2 ? x : x + dx)).join(' ');
  });
}

/** Text as one outline. Unknown characters become "?". */
export function words(text, x, y, size, fill = INK, anchor = 'start', extra = '') {
  const k = size / font.unitsPerEm;
  let pen = 0;
  let d = '';
  for (const c of text) {
    const [advance, outline] = font.glyphs[c] ?? font.glyphs['?'];
    d += shiftX(outline, pen);
    pen += advance;
  }
  const shift = anchor === 'end' ? pen * k : anchor === 'middle' ? (pen * k) / 2 : 0;
  return `<path fill="${fill}"${extra} transform="translate(${n(x - shift, 2)} ${n(y, 2)}) scale(${n(k, 5)} ${n(-k, 5)})" d="${d}"/>`;
}

export const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const OUTLINE = '#FFC64F';

/** Planets first, then every label, so no planet hides a name. */
function planetsAt(time, labelSize, visits, moving) {
  const orbiting = (i, content) => {
    const o = ORBITS[i];
    const turn = (t) => n(-o.start - (360 * t) / periodOf(o.r), 2);
    const from = turn(moving ? 0 : time);
    const to = moving ? turn(moving.simulated) : 0;
    const spin = (a, b) =>
      moving ? `<animateTransform attributeName="transform" type="rotate" from="${a}" to="${b}" dur="${moving.dur}s" repeatCount="indefinite"/>` : '';
    return `<g transform="rotate(${from})">${spin(from, to)}<g transform="translate(${o.r})"><g transform="rotate(${-from})">${spin(-from, -to)}${content}</g></g></g>`;
  };
  const seen = (i) => {
    const visit = visits.find((v) => v.world === i);
    if (!visit) return '';
    if (!moving) return halo(i, '/>');
    const at = n(Math.min(0.99, visit.time / moving.simulated), 4);
    return halo(i, ` opacity="0"><animate attributeName="opacity" calcMode="discrete" values="0;1" keyTimes="0;${at}" dur="${moving.dur}s" repeatCount="indefinite"/></circle>`);
  };
  const discs = ORBITS.map((_, i) => orbiting(i, seen(i) + planet(i)));
  const labels = ORBITS.map((_, i) => {
    const stroke = Math.round((8 * font.unitsPerEm) / labelSize);
    const extra = ` stroke="${OUTLINE}" stroke-width="${stroke}" stroke-linejoin="round" paint-order="stroke"`;
    return orbiting(i, words(WORLDS[i].short, 0, -labelOffset(i), labelSize, INK, 'middle', extra));
  });
  return { discs: discs.join(''), labels: labels.join('') };
}

/** One flight, looping. A still of the finished flight is shown for reduced motion. */
export function flightScene(angle, power, { speed = 3, hold = 2.5, labelSize = 21 } = {}) {
  const every = 12;
  const f = fly(angle, power, every);
  const frame = (every / 120) / speed;
  const pause = Math.round(hold / frame);
  const frames = f.path.length + pause;
  const dur = n(frames * frame, 2);
  const simulated = dur * speed;

  const d = pathOf(f.path.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]));
  let run = 0;
  const lengths = f.path.map((p, i) => (i ? (run += Math.hypot(p[0] - f.path[i - 1][0], p[1] - f.path[i - 1][1])) : 0));
  const total = Math.ceil(run) + 1;
  const last = f.path.at(-1);
  const at = [...f.path, ...Array(pause).fill(last)].map((p) => `${n(p[0])} ${n(p[1])}`).join(';');
  const dash = [...lengths, ...Array(pause).fill(total)].map((l) => n(total - l, 0)).join(';');
  const trail = `fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
  const loop = `dur="${dur}s" repeatCount="indefinite"`;

  // A ring opens on each planet the moment the probe passes it.
  const rings = f.visits.map(({ world, time }) => {
    const [x, y] = f.path[Math.min(f.path.length - 1, Math.round((time * 120) / every))];
    const t = Math.min(0.97, time / speed / dur);
    const t2 = Math.min(0.99, t + 0.9 / dur);
    const keys = `keyTimes="0;${n(t, 4)};${n(t, 4)};${n(t2, 4)};1" ${loop}`;
    const s = ORBITS[world].size;
    return `<circle cx="${n(x)}" cy="${n(y)}" r="0" fill="none" stroke="${FIRE}" stroke-width="5" opacity="0"><animate attributeName="r" values="${s};${s};${s};${s + 44};${s + 44}" ${keys}/><animate attributeName="opacity" values="0;0;1;0;0" ${keys}/></circle>`;
  }).join('');

  const crash = f.end === 'sun' ? 0 : 1;
  const live = planetsAt(0, labelSize, f.visits, { dur, simulated });
  const flying = `<g>${probe()}<animateTransform attributeName="transform" type="translate" values="${at}" ${loop}/>${crash ? '' : `<animate attributeName="opacity" calcMode="discrete" values="1;0" keyTimes="0;${n(f.path.length / frames, 4)}" ${loop}/>`}</g>`;
  const moving = `<g class="m">${live.discs}${rings}<path d="${d}" ${trail} stroke-dasharray="${total}" stroke-dashoffset="${total}"><animate attributeName="stroke-dashoffset" values="${dash}" ${loop}/></path>${pad()}${flying}${live.labels}</g>`;
  const end = planetsAt(f.time, labelSize, f.visits);
  const still = `<g class="s">${end.discs}<path d="${d}" ${trail}/>${pad()}${crash ? `<g transform="translate(${n(last[0])} ${n(last[1])})">${probe()}</g>` : ''}${end.labels}</g>`;
  const spin = `<animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="60s" repeatCount="indefinite"/>`;
  return { flight: f, markup: `${chart()}<g class="m">${sun(spin)}</g><g class="s">${sun()}</g>${moving}${still}` };
}

export function page(width, height, label, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escape(label)}"><style>.s{display:none}@media(prefers-reduced-motion:reduce){.m{display:none}.s{display:inline}}</style><clipPath id="c"><rect width="${width}" height="${height}" rx="18"/></clipPath><g clip-path="url(#c)"><rect width="${width}" height="${height}" fill="${SKY}"/>${body}</g></svg>\n`;
}

export function button(text, x, y, size) {
  const w = measure(text, size) + size * 2;
  const h = size * 2.3;
  return `<rect x="${x}" y="${y}" width="${n(w)}" height="${n(h)}" rx="${n(h / 2)}" fill="${INK}"/>${words(text, x + size, y + h / 2 + size * 0.34, size, PAPER)}`;
}

/** Every posted flight on one chart. */
export function skyScene(flights) {
  const trails = flights.map((f, i) => {
    const path = fly(f.angle, f.power, 12).path;
    return `<path d="${pathOf(path)}" fill="none" stroke="${WORLDS[i % WORLDS.length].color}" stroke-width="3" stroke-linejoin="round" opacity=".85"/>`;
  });
  return `${chart()}${trails.join('')}${sun()}${pad()}`;
}
