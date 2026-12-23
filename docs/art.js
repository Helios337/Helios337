// SVG drawing shared by the game and the README images.
import { ORBITS, PAD, SUN } from './engine.js';
import { WORLDS } from './worlds.js';

export const INK = '#2B0F3A';
export const SKY = '#FFB31A';
export const PAPER = '#FFF3D1';
export const FIRE = '#E2341D';
const ORBIT_LINE = '#D98200';

const n = (v) => +v.toFixed(2);

/** Pale bands around the sun, then the six orbits. */
export function chart() {
  const bands = [
    [440, '#FFBC33'],
    [285, '#FFC64F'],
    [150, '#FFD272'],
  ].map(([r, c]) => `<circle r="${r}" fill="${c}"/>`);
  const orbits = ORBITS.map(
    (o) => `<circle r="${o.r}" fill="none" stroke="${ORBIT_LINE}" stroke-width="1.5"/>`,
  );
  return bands.join('') + orbits.join('');
}

export function sun(animated = '') {
  let rays = '';
  for (let i = 0; i < 20; i++) {
    rays += `<path d="M-5 -51L0 -65L5 -51Z" transform="rotate(${i * 18})"/>`;
  }
  return `<g fill="${FIRE}"><g>${rays}${animated}</g><circle r="${SUN.radius}"/></g>`;
}

/** Each planet carries a mark that hints at its project. */
export function planet(i) {
  const s = ORBITS[i].size;
  const c = WORLDS[i].color;
  const k = (v) => n(v * s);
  const line = `fill="none" stroke="${PAPER}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${k(0.17)}"`;
  const marks = [
    // Goal Portal: a target
    `<circle r="${k(0.55)}" ${line}/><circle r="${k(0.18)}" fill="${PAPER}"/>`,
    // Live Market: a price line
    `<path d="M${k(-0.6)} ${k(0.3)}L${k(-0.2)} ${k(-0.15)}L${k(0.12)} ${k(0.15)}L${k(0.58)} ${k(-0.4)}" ${line}/>`,
    // Prediction Market: yes or no
    `<path d="M0 ${k(-1)}A${s} ${s} 0 0 1 0 ${k(1)}Z" fill="${PAPER}"/><circle cx="${k(-0.45)}" r="${k(0.17)}" fill="${PAPER}"/><circle cx="${k(0.45)}" r="${k(0.17)}" fill="${c}"/>`,
    // LLM Observability: an eye
    `<path d="M${k(-0.7)} 0Q0 ${k(-0.8)} ${k(0.7)} 0Q0 ${k(0.8)} ${k(-0.7)} 0Z" fill="${PAPER}"/><circle r="${k(0.25)}" fill="${c}"/>`,
    // Power Market: a bolt
    `<path d="M${k(0.15)} ${k(-0.7)}L${k(-0.4)} ${k(0.12)}H${k(0)}L${k(-0.15)} ${k(0.7)}L${k(0.4)} ${k(-0.12)}H${k(0)}Z" fill="${PAPER}"/>`,
    // FinFlow: ledger rows that match
    `<path d="M${k(-0.55)} ${k(-0.35)}H${k(0.55)}M${k(-0.55)} 0H${k(0.2)}M${k(-0.55)} ${k(0.35)}H${k(0.55)}" ${line}/>`,
  ];
  return `<circle r="${s}" fill="${c}"/>${marks[i]}<circle r="${s}" fill="none" stroke="${INK}" stroke-width="2"/>`;
}

export function pad() {
  return `<g transform="translate(${PAD.x} ${PAD.y})"><circle r="17" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/></g>`;
}

export function probe() {
  return `<circle r="9" fill="${PAPER}" stroke="${INK}" stroke-width="4"/>`;
}

export const pathOf = (points) => `M${points.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}`;

/** Stays around a planet once it has been visited. */
export const halo = (i, extra = '') =>
  `<circle r="${ORBITS[i].size + 5}" fill="none" stroke="${PAPER}" stroke-width="5"${extra}`;

/** Where the label sits, relative to its planet. */
export const labelOffset = (i) => ORBITS[i].size + 12;
