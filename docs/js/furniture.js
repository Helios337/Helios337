// The room: a walnut writing desk with shelves, and the things that lie on it.
// Units are 10 cm. The desk top is y = 0 and the shelves' front is z = 0.
import * as THREE from './three.module.min.js';
import { chance, grain, texture } from './materials.js';
import { TITLE_FONT } from './binding.js';

const V = (x, y) => new THREE.Vector2(x, y);
export const SHELF = 0.15; // thickness of a shelf board
const DEPTH = 2.3;

const solid = (geometry, material, x = 0, y = 0, z = 0) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
const board = (w, h, d, material, along = 'x', x = 0, y = 0, z = 0) => solid(grain(new THREE.BoxGeometry(w, h, d), along), material, x, y, z);
const turned = (points, material, sides = 48) => solid(new THREE.LatheGeometry(points.map(([x, y]) => V(x, y)), sides), material);

/** A moulding: one profile (depth, height) pulled along x. */
function moulding(profile, length, material) {
  const shape = new THREE.Shape(profile.map(([d, y]) => V(d, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, curveSegments: 6 });
  g.rotateY(-Math.PI / 2);
  g.translate(length / 2, 0, 0);
  return solid(grain(g, 'x'), material);
}

const canvas = (w, h, draw) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d'), w, h);
  return c;
};

/** Desk and shelves for the given inside width and number of rows. */
export function makeDesk(m, art, { inside, rows, rowHeight, owner, deskWidth }) {
  const desk = new THREE.Group();
  const drawers = 0.86;
  const bottom = drawers + SHELF;
  const top = bottom + rows * (rowHeight + SHELF);
  const outer = inside + 0.68;

  // Carcass
  desk.add(board(outer, top + 0.1, 0.12, m.darkWalnut, 'x', 0, top / 2, -DEPTH + 0.06));
  for (const s of [-1, 1]) {
    desk.add(board(0.16, top, DEPTH - 0.1, m.walnut, 'y', s * (inside / 2 + 0.08), top / 2, -DEPTH / 2 - 0.05));
    desk.add(board(0.34, top, 0.16, m.walnut, 'y', s * (inside / 2 + 0.17), top / 2, -0.03));
    for (const x of [-0.08, 0, 0.08]) { // reeds on the pilaster
      const reed = solid(grain(new THREE.CylinderGeometry(0.033, 0.033, top - drawers - 0.62, 10), 'y'), m.walnut, s * (inside / 2 + 0.17) + x, (top + drawers) / 2, 0.052);
      desk.add(reed);
    }
    desk.add(board(0.4, 0.2, 0.24, m.walnut, 'x', s * (inside / 2 + 0.17), top - 0.12, 0.0));
    desk.add(board(0.4, 0.24, 0.24, m.walnut, 'x', s * (inside / 2 + 0.17), drawers + 0.08, 0.0));
  }
  const levels = [];
  for (let r = 0; r <= rows; r += 1) {
    const y = bottom + r * (rowHeight + SHELF) - SHELF / 2;
    desk.add(board(inside, SHELF, DEPTH - 0.1, m.walnut, 'x', 0, y, -DEPTH / 2 - 0.03));
    if (r < rows) levels.push(y + SHELF / 2);
  }
  // A soft shadow under each board, where light cannot reach.
  const dusk = texture(canvas(8, 128, (g, w, h) => {
    const fall = g.createLinearGradient(0, 0, 0, h);
    fall.addColorStop(0, 'rgba(8,3,0,.92)'); fall.addColorStop(0.35, 'rgba(8,3,0,.62)'); fall.addColorStop(1, 'rgba(8,3,0,.5)');
    g.fillStyle = fall; g.fillRect(0, 0, w, h);
  }));
  for (const y of levels) {
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(inside, rowHeight), new THREE.MeshBasicMaterial({ map: dusk, transparent: true }));
    shade.position.set(0, y + rowHeight / 2, -DEPTH + 0.14);
    desk.add(shade);
  }

  // Drawers with brass pulls
  const count = Math.max(2, Math.round(inside / 3.2));
  desk.add(board(inside, drawers, 0.1, m.darkWalnut, 'x', 0, drawers / 2, -0.12));
  for (let i = 0; i < count; i += 1) {
    const w = inside / count, x = (i + 0.5) * w - inside / 2;
    desk.add(board(w - 0.1, drawers - 0.16, 0.1, m.walnut, 'x', x, drawers / 2 + 0.01, -0.035));
    desk.add(board(w - 0.34, drawers - 0.38, 0.05, m.walnut, 'x', x, drawers / 2 + 0.01, 0.022));
    for (const s of w > 2.4 ? [-1, 1] : [0]) {
      const pull = turned([[0, 0], [0.13, 0], [0.125, 0.018], [0.05, 0.03], [0.036, 0.09], [0.085, 0.13], [0.09, 0.165], [0.05, 0.2], [0, 0.205]], m.brass, 28);
      pull.rotation.x = Math.PI / 2;
      pull.position.set(x + s * w * 0.27, drawers / 2 + 0.01, 0.045);
      desk.add(pull);
    }
  }

  // Frieze with the library's name, then the crown
  const friezeHeight = 0.78;
  desk.add(board(outer, friezeHeight, DEPTH, m.walnut, 'x', 0, top + friezeHeight / 2, -DEPTH / 2 + 0.05));
  desk.add(moulding([[0, 0], [0.07, 0], [0.07, 0.03], [0.03, 0.07], [0, 0.09]], outer + 0.02, m.walnut).translateY(top).translateZ(0.05));
  const crown = moulding([[0, 0], [0.08, 0], [0.08, 0.05], [0.12, 0.07], [0.15, 0.16], [0.26, 0.24], [0.34, 0.27], [0.34, 0.36], [0.4, 0.38], [0.4, 0.46], [0, 0.46]], outer + 0.5, m.walnut);
  crown.position.set(0, top + friezeHeight, 0.03);
  desk.add(crown, board(outer + 0.5, 0.46, DEPTH, m.walnut, 'x', 0, top + friezeHeight + 0.23, -DEPTH / 2 + 0.02));
  desk.add(nameBoard(owner, Math.min(outer * 0.9, 8.4), friezeHeight * 0.8, top + friezeHeight / 2 + 0.03));

  // The writing surface, with an inset of green leather
  const front = 7.6;
  const slab = board(deskWidth, 0.34, front + DEPTH, m.walnut, 'x', 0, -0.17, (front - DEPTH) / 2);
  desk.add(slab);
  const inset = { w: Math.min(deskWidth - 0.5, Math.max(inside * 0.86, 5.2)), d: 4.1 };
  const cloth = canvas(1024, Math.round((1024 * inset.d) / inset.w), (g, w, h) => {
    g.fillStyle = '#23382b'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = g.createPattern(art.wear, 'repeat'); g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(206,160,74,.85)';
    for (const [inch, line] of [[14, 3], [21, 1.2], [44, 1.2]]) { g.lineWidth = line; g.strokeRect(inch, inch, w - 2 * inch, h - 2 * inch); }
    g.fillStyle = 'rgba(206,160,74,.8)';
    const step = 22;
    for (let x = 32; x < w - 20; x += step) for (const y of [32, h - 32]) { g.beginPath(); g.arc(x, y, 3.6, 0, 7); g.fill(); }
    for (let y = 32 + step; y < h - 40; y += step) for (const x of [32, w - 32]) { g.beginPath(); g.arc(x, y, 3.6, 0, 7); g.fill(); }
  });
  const relief = m.leatherRelief.clone();
  relief.repeat.set(inset.w / 1.4, inset.d / 1.4);
  relief.needsUpdate = true;
  const leather = new THREE.Mesh(new THREE.PlaneGeometry(inset.w, inset.d), new THREE.MeshStandardMaterial({ map: texture(cloth), bumpMap: relief, bumpScale: 0.7, roughness: 0.62 }));
  leather.rotation.x = -Math.PI / 2;
  leather.position.set(0, 0.006, 0.45 + inset.d / 2);
  leather.receiveShadow = true;
  desk.add(leather);

  return { group: desk, levels, height: top + friezeHeight + 0.46, inset, front };
}

function nameBoard(owner, width, height, y) {
  const w = 2048, h = Math.round((w * height) / width);
  const words = `The Library of ${owner}`;
  const paint = (fill) => canvas(w, h, (g) => {
    g.font = `100px ${TITLE_FONT}`;
    const size = Math.min((w * 0.86 * 100) / g.measureText(words).width, h * 0.92);
    g.font = `${size}px ${TITLE_FONT}`;
    g.textAlign = 'center'; g.fillStyle = fill;
    g.fillText(words, w / 2, h / 2 + size * 0.3);
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({
    map: texture(paint('#e6b450')), transparent: true, metalness: 0.85, roughness: 0.34, emissive: '#8a5412', emissiveIntensity: 0.6,
  }));
  face.position.set(0, y, 0.062);
  const cut = new THREE.Mesh(face.geometry, new THREE.MeshBasicMaterial({ map: texture(paint('#0c0400')), transparent: true, opacity: 0.8 }));
  cut.position.set(0.012, y - 0.014, 0.057);
  const both = new THREE.Group();
  both.add(cut, face);
  return both;
}

// ---- Things on the desk ----

export function makeCandle(m) {
  const g = new THREE.Group();
  const stick = turned([[0, 0], [0.62, 0], [0.64, 0.04], [0.6, 0.09], [0.4, 0.13], [0.2, 0.2], [0.13, 0.3], [0.2, 0.36], [0.22, 0.42], [0.12, 0.5], [0.09, 0.72], [0.13, 0.98], [0.2, 1.1], [0.14, 1.18], [0.12, 1.24], [0.3, 1.32], [0.32, 1.37], [0.17, 1.38], [0.16, 1.5], [0, 1.5]], m.brass, 56);
  const wax = turned([[0, 0], [0.125, 0], [0.128, 0.5], [0.122, 1.24], [0.135, 1.3], [0.115, 1.33], [0.07, 1.29], [0, 1.28]], m.wax, 30);
  wax.position.y = 1.46;
  for (const [a, len, from] of [[0.4, 0.42, 1.28], [1.7, 0.7, 1.3], [2.3, 0.3, 1.27], [5, 0.52, 1.3]]) {
    const drip = solid(new THREE.CapsuleGeometry(0.026, len, 4, 8), m.wax, Math.cos(a) * 0.123, 1.46 + from - len / 2, Math.sin(a) * 0.123);
    g.add(drip);
  }
  const wick = solid(new THREE.CylinderGeometry(0.011, 0.014, 0.12, 6), m.iron, 0, 2.8, 0);
  wick.rotation.z = 0.2;
  g.add(stick, wax, wick);

  const flame = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.9), new THREE.MeshBasicMaterial({
    map: texture(canvas(128, 256, (c, w, h) => {
      const drop = (cx, base, wide, tall, stops) => {
        const f = c.createRadialGradient(cx, base - tall * 0.28, 0, cx, base - tall * 0.42, tall * 0.62);
        for (const [at, colour] of stops) f.addColorStop(at, colour);
        c.fillStyle = f; c.beginPath(); c.moveTo(cx, base - tall);
        c.bezierCurveTo(cx + wide * 0.3, base - tall * 0.6, cx + wide, base - tall * 0.34, cx + wide * 0.55, base - tall * 0.08);
        c.quadraticCurveTo(cx, base + tall * 0.05, cx - wide * 0.55, base - tall * 0.08);
        c.bezierCurveTo(cx - wide, base - tall * 0.34, cx - wide * 0.3, base - tall * 0.6, cx, base - tall); c.fill();
      };
      c.filter = 'blur(5px)';
      drop(w / 2, h * 0.88, w * 0.34, h * 0.78, [[0, 'rgba(255,244,200,1)'], [0.45, 'rgba(255,196,88,.95)'], [1, 'rgba(255,104,20,.35)']]);
      c.filter = 'blur(3px)';
      drop(w / 2, h * 0.86, w * 0.2, h * 0.5, [[0, 'rgba(255,255,240,1)'], [1, 'rgba(255,226,150,.6)']]);
      c.fillStyle = 'rgba(70,110,220,.35)'; c.beginPath(); c.ellipse(w / 2, h * 0.86, w * 0.1, h * 0.035, 0, 0, 7); c.fill();
    })), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  flame.geometry.translate(0, 0.34, 0);
  flame.position.y = 2.76;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture(canvas(256, 256, (c, w) => {
      const f = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      f.addColorStop(0, 'rgba(255,190,100,.55)'); f.addColorStop(0.18, 'rgba(255,150,60,.22)'); f.addColorStop(0.5, 'rgba(255,120,40,.06)'); f.addColorStop(1, 'rgba(255,110,30,0)');
      c.fillStyle = f; c.fillRect(0, 0, w, w);
    })), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  glow.scale.setScalar(5);
  glow.position.y = 3.05;
  const light = new THREE.PointLight('#ff9d45', 26, 16, 1.7);
  light.position.set(0, 3.2, 0.12);
  g.add(flame, glow, light);
  const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture(canvas(64, 64, (c) => {
    const f = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    f.addColorStop(0, 'rgba(200,190,180,.5)'); f.addColorStop(1, 'rgba(200,190,180,0)');
    c.fillStyle = f; c.fillRect(0, 0, 64, 64);
  })), transparent: true, depthWrite: false, opacity: 0 }));
  g.add(smoke);
  return { group: g, flame, glow, light, smoke };
}

// Stars as [hours, degrees], joined into the figures 18th-century makers engraved.
const FIGURES = [
  { name: 'Orion', at: [[5.92, 7.4], [5.42, 6.3], [5.53, -0.3], [5.6, -1.2], [5.68, -1.9], [5.8, -9.7], [5.24, -8.2]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [4, 5], [2, 6], [5, 6]] },
  { name: 'Ursa Major', at: [[11.06, 61.8], [11.03, 56.4], [11.9, 53.7], [12.26, 57], [12.9, 56], [13.4, 54.9], [13.79, 49.3]], lines: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]] },
  { name: 'Cassiopeia', at: [[0.15, 59.2], [0.68, 56.5], [0.95, 60.7], [1.43, 60.2], [1.9, 63.7]], lines: [[0, 1], [1, 2], [2, 3], [3, 4]] },
  { name: 'Leo', at: [[10.14, 12], [10.12, 16.8], [10.33, 19.8], [10.28, 23.4], [9.76, 23.8], [11.24, 20.5], [11.82, 14.6], [11.24, 15.4]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [5, 6], [6, 7], [7, 0]] },
  { name: 'Cygnus', at: [[20.69, 45.3], [20.37, 40.3], [19.94, 35.1], [19.51, 28], [20.77, 34], [19.75, 45.1]], lines: [[0, 1], [1, 2], [2, 3], [4, 1], [1, 5]] },
  { name: 'Scorpius', at: [[16.09, -19.8], [16, -22.6], [15.98, -26.1], [16.49, -26.4], [16.84, -34.3], [17.2, -43.2], [17.62, -43], [17.56, -37.1]], lines: [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7]] },
  { name: 'Pegasus', at: [[23.08, 15.2], [23.06, 28.1], [0.14, 29.1], [0.22, 15.2], [22.69, 10.8], [21.74, 9.9]], lines: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [4, 5]] },
  { name: 'Taurus', at: [[4.6, 16.5], [4.48, 19.2], [4.33, 15.6], [5.44, 28.6], [5.63, 21.1], [4.01, 12.5]], lines: [[0, 1], [0, 2], [1, 3], [0, 4], [2, 5]] },
  { name: 'Lyra', at: [[18.62, 38.8], [18.83, 33.4], [18.98, 32.7], [18.91, 36.9], [18.75, 37.6]], lines: [[0, 4], [4, 1], [1, 2], [2, 3], [3, 4]] },
];

export function makeGlobe(m) {
  const g = new THREE.Group();
  const r = 1.12;
  const map = canvas(2048, 1024, (c, w, h) => {
    c.fillStyle = '#c9a869'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i += 1) {
      const x = chance() * w, y = chance() * h, s = 20 + chance() * 130;
      const f = c.createRadialGradient(x, y, 0, x, y, s);
      f.addColorStop(0, `rgba(${chance() > 0.5 ? '96,58,20' : '240,214,150'},.10)`); f.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = f; c.fillRect(x - s, y - s, 2 * s, 2 * s);
    }
    const ink = (a) => `rgba(52,26,8,${a})`;
    c.strokeStyle = ink(0.35); c.lineWidth = 1.4;
    for (let i = 0; i < 24; i += 1) { c.beginPath(); c.moveTo((i / 24) * w, 0); c.lineTo((i / 24) * w, h); c.stroke(); }
    for (let i = 1; i < 12; i += 1) { c.beginPath(); c.moveTo(0, (i / 12) * h); c.lineTo(w, (i / 12) * h); c.stroke(); }
    c.strokeStyle = '#8c2a16'; c.lineWidth = 5;
    c.beginPath(); for (let x = 0; x <= w; x += 8) c.lineTo(x, h / 2 - Math.sin((x / w) * Math.PI * 2) * (23.4 / 180) * h); c.stroke(); // ecliptic
    c.lineWidth = 3; c.strokeStyle = ink(0.8); c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke();
    const place = ([ra, dec]) => [w - (ra / 24) * w, h / 2 - (dec / 180) * h];
    for (const { name, at, lines } of FIGURES) {
      const stars = at.map(place);
      c.strokeStyle = ink(0.7); c.lineWidth = 2.6;
      for (const [a, b] of lines) if (Math.abs(stars[a][0] - stars[b][0]) < w / 2) { c.beginPath(); c.moveTo(...stars[a]); c.lineTo(...stars[b]); c.stroke(); }
      c.fillStyle = '#7a2413';
      for (const [x, y] of stars) { c.beginPath(); for (let k = 0; k < 10; k += 1) { const a = (k / 10) * Math.PI * 2, s = k % 2 ? 4 : 10; c.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); } c.fill(); }
      const x = stars.reduce((n, s) => n + s[0], 0) / stars.length, y = Math.max(...stars.map((s) => s[1])) + 34;
      c.fillStyle = ink(0.85); c.font = `italic 30px "IM Fell English", Georgia, serif`; c.textAlign = 'center'; c.fillText(name, x, y);
    }
  });
  const ball = solid(new THREE.SphereGeometry(r, 64, 40), new THREE.MeshPhysicalMaterial({ map: texture(map), roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.3 }));
  const tilt = new THREE.Group();
  tilt.rotation.z = -0.41;
  tilt.add(ball);
  const meridian = solid(new THREE.TorusGeometry(r + 0.09, 0.035, 10, 90), m.brass);
  tilt.add(meridian, solid(new THREE.CylinderGeometry(0.03, 0.03, 2 * r + 0.32, 10), m.brass));
  tilt.position.y = 2.1;
  const ring = turned([[r + 0.12, -0.05], [r + 0.4, -0.05], [r + 0.42, 0], [r + 0.4, 0.05], [r + 0.12, 0.05], [r + 0.12, -0.05]], m.walnut, 80);
  ring.position.y = 2.1;
  g.add(tilt, ring);
  for (const a of [0.8, 2.37, 3.94, 5.5]) {
    const leg = turned([[0, 0], [0.09, 0], [0.12, 0.1], [0.07, 0.2], [0.06, 0.5], [0.1, 0.8], [0.12, 1.1], [0.07, 1.3], [0.06, 1.8], [0.1, 1.95], [0.08, 2.06], [0, 2.06]], m.walnut, 20);
    leg.position.set(Math.cos(a) * (r + 0.26), 0, Math.sin(a) * (r + 0.26));
    g.add(leg);
  }
  for (const a of [0.8, 2.37]) {
    const bar = solid(new THREE.CylinderGeometry(0.05, 0.05, 2 * (r + 0.26), 12), m.walnut, 0, 0.32, 0);
    bar.rotation.set(0, -a, Math.PI / 2, 'YXZ');
    g.add(bar);
  }
  return { group: g, ball };
}

export function makeQuill(m) {
  const g = new THREE.Group();
  const pot = turned([[0, 0], [0.44, 0], [0.46, 0.05], [0.42, 0.1], [0.36, 0.13], [0.36, 0.44], [0.3, 0.53], [0.17, 0.56], [0.16, 0.66], [0.2, 0.69], [0.19, 0.72], [0.13, 0.72], [0.12, 0.6], [0, 0.58]], m.oldBrass, 48);
  g.add(pot);
  // The feather: a curved vane with a split edge, drawn once and bent in 3D.
  const vane = texture(canvas(256, 1024, (c, w, h) => {
    const edge = (y) => { const t = y / h; return Math.sin(Math.min(1, t * 1.5 + 0.03) * Math.PI * 0.5) * (t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.13) : 1); };
    for (let y = 8; y < h * 0.86; y += 1.6) for (const s of [-1, 1]) {
      const wide = edge(y) * w * (s < 0 ? 0.42 : 0.26) * (0.96 + 0.04 * Math.sin(y * 0.7)) * (Math.sin(y * 0.031 + s) > 0.985 ? 0.6 : 1);
      const tone = 226 + 24 * Math.sin(y * 0.9) - 40 * (1 - y / h);
      c.strokeStyle = `rgba(${tone},${tone * 0.95},${tone * 0.86},.95)`; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(w * 0.58, y + 26); c.quadraticCurveTo(w * 0.58 + s * wide * 0.6, y + 10, w * 0.58 + s * wide, y - 18); c.stroke();
    }
    c.strokeStyle = '#e8d7ae'; c.lineWidth = 7; c.beginPath(); c.moveTo(w * 0.58, 10); c.lineTo(w * 0.58, h); c.stroke();
    c.strokeStyle = 'rgba(110,70,30,.6)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(w * 0.595, 10); c.lineTo(w * 0.595, h); c.stroke();
  }));
  const feather = new THREE.PlaneGeometry(0.92, 3.6, 6, 40);
  const { position } = feather.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i) + 1.8, x = position.getX(i);
    position.setXYZ(i, x + 0.05 * y * y * 0.9, y, 0.18 * x * x - 0.02 * y * y);
  }
  feather.computeVertexNormals();
  const quill = solid(feather, new THREE.MeshStandardMaterial({ map: vane, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.85 }));
  quill.position.set(0.04, 0.42, 0);
  quill.rotation.set(-0.12, 0.35, -0.16);
  g.add(quill);
  return { group: g, quill };
}

const SHEET = { half: 0.75, middle: 0.51, top: 0.8, bottom: 0.95 }; // where the letter is folded

/**
 * A letter: one sheet, its sides folded in, then its foot up and its head down,
 * closed with red wax. All of it is drawn from where each point of the flat
 * sheet goes when the folds stand at some angle.
 */
export function makeLetter(m) {
  const group = new THREE.Group(), inner = new THREE.Group();
  inner.rotation.x = -Math.PI / 2; // the sheet is worked out standing up: x right, y up, z out of the paper
  group.add(inner);
  const paper = m.leaf.clone();
  const sheet = new THREE.Mesh(new THREE.BufferGeometry(), paper);
  sheet.castShadow = sheet.receiveShadow = true;
  inner.add(sheet);
  const FULL = Math.PI * 0.988;
  let flat = [], folds = [1, 1, 1];

  /** Where a point of the flat sheet is now. Each fold turns about a line a little above the layers it covers. */
  const place = (x, y, [top, bottom, sides]) => {
    let z = 0;
    const out = Math.abs(x) - SHEET.half;
    if (out > 0) { const a = sides * FULL; x = Math.sign(x) * (SHEET.half + out * Math.cos(a)); z = out * Math.sin(a) + 0.004 * sides; }
    for (const [way, amount, over] of [[1, top, 0.03], [-1, bottom, 0.015]]) {
      const past = y * way - SHEET.middle;
      if (past <= 0) continue;
      const high = over * amount ** 5; // the layers only take up room when they lie on each other
      const a = amount * FULL, h = z - high;
      return [x, way * (SHEET.middle + past * Math.cos(a) - h * Math.sin(a)), high + past * Math.sin(a) + h * Math.cos(a)];
    }
    return [x, y, z];
  };

  const shape = (side) => {
    const { half, middle, top, bottom } = SHEET;
    const columns = side ? [[-half - side, -half], [-half, half], [half, half + side]] : [[-half, half]];
    const rows = [[-middle - bottom, -middle], [-middle, middle], [middle, middle + top]];
    const wide = 2 * (half + side), high = 2 * middle + top + bottom, N = 6;
    const uv = [], index = [];
    flat = [];
    for (const [x0, x1] of columns) for (const [y0, y1] of rows) {
      const first = flat.length;
      // Points just inside the fold belong to this part of the sheet, so every fold stays sharp.
      for (let j = 0; j <= N; j += 1) for (let i = 0; i <= N; i += 1) {
        const x = x0 + (x1 - x0) * Math.min(1 - 1e-6, Math.max(1e-6, i / N)), y = y0 + (y1 - y0) * Math.min(1 - 1e-6, Math.max(1e-6, j / N));
        flat.push([x, y]);
        uv.push(x / wide + 0.5, (y + middle + bottom) / high);
        if (i < N && j < N) { const k = first + j * (N + 1) + i; index.push(k, k + 1, k + N + 2, k, k + N + 2, k + N + 1); }
      }
    }
    sheet.geometry.dispose();
    sheet.geometry = new THREE.BufferGeometry();
    sheet.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(flat.length * 3), 3));
    sheet.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    sheet.geometry.setIndex(index);
    Object.assign(letter, { wide, high, centre: (top - bottom) / 2 });
    fold(...folds);
  };

  // The seal: whole at first, then two halves that go with the flaps they stick to.
  const wax = new THREE.MeshPhysicalMaterial({ color: '#7d120c', roughness: 0.34, clearcoat: 0.4 });
  const crack = [[0.2, -0.004], [0.13, 0.022], [0.075, -0.016], [0.02, 0.014], [-0.045, -0.02], [-0.1, 0.02], [-0.2, 0.002]];
  const rim = (from, to) => Array.from({ length: 33 }, (_, i) => {
    const a = from + ((to - from) * i) / 32, r = 0.172 * (1 + 0.09 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7));
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  const cast = (points, arc) => {
    const g = new THREE.Group();
    const body = new THREE.ExtrudeGeometry(new THREE.Shape(points.map((p) => new THREE.Vector2(...p))), { depth: 0.022, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 4, curveSegments: 1 });
    g.add(solid(body, wax, 0, 0, 0.012), solid(new THREE.TorusGeometry(0.108, 0.012, 8, 40, arc), wax, 0, 0, 0.05), solid(new THREE.TorusGeometry(0.052, 0.009, 8, 28, arc), wax, 0, 0, 0.05));
    inner.add(g);
    return g;
  };
  const whole = cast(rim(0, Math.PI * 2).slice(0, -1), Math.PI * 2);
  const upper = cast([...rim(0.06, Math.PI - 0.06), ...crack.slice(1, -1).reverse()], Math.PI);
  const lower = cast([...rim(Math.PI + 0.06, Math.PI * 2 - 0.06), ...crack.slice(1, -1)], Math.PI);
  lower.children.slice(1).forEach((ring) => { ring.rotation.z = Math.PI; });
  const crumbs = Array.from({ length: 7 }, (_, i) => {
    const crumb = solid(new THREE.DodecahedronGeometry(0.008 + 0.009 * chance()), wax, 0, 0, 0);
    crumb.userData.way = [(i - 3) * 0.13 + (chance() - 0.5) * 0.1, 0.1 + chance() * 0.25, 0.25 + chance() * 0.3];
    inner.add(crumb);
    return crumb;
  });

  const SEAL = -0.23; // its height on the folded letter
  const stick = (half, y, amount, way) => {
    const a = amount * FULL;
    const up = new THREE.Vector3(0, -Math.cos(a), way > 0 ? -Math.sin(a) : Math.sin(a));
    const out = new THREE.Vector3(0, way * Math.sin(a), -Math.cos(a));
    half.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), up, out));
    half.position.set(...place(0, y, folds)).addScaledVector(out, 0.004);
  };

  /** Sets the folds: 1 is folded, 0 is flat. */
  function fold(top, bottom, sides) {
    folds = [top, bottom, sides];
    const { position } = sheet.geometry.attributes;
    flat.forEach(([x, y], i) => position.setXYZ(i, ...place(x, y, folds)));
    position.needsUpdate = true;
    sheet.geometry.computeVertexNormals();
    sheet.geometry.computeBoundingSphere();
    stick(whole, SHEET.middle + SHEET.middle - SEAL, top, 1);
    stick(upper, SHEET.middle + SHEET.middle - SEAL, top, 1);
    stick(lower, -SHEET.middle - SHEET.middle - SEAL, bottom, -1);
  }

  /** Breaks the seal. `t` runs from 0 to 1 while its crumbs fall. */
  function snap(t) {
    whole.visible = t === 0;
    upper.visible = lower.visible = t > 0;
    for (const crumb of crumbs) {
      const [x, y, z] = crumb.userData.way;
      crumb.visible = t > 0 && t < 1;
      crumb.position.set(x * t * 1.6, SEAL + y * t - 1.5 * t * t, 0.07 + z * t);
      crumb.rotation.set(t * 9 * x, t * 7, t * 5 * y);
    }
  }

  const letter = { group, shape, fold, snap };
  shape(0.4);
  snap(0);
  return letter;
}

/**
 * The far wall: wood panels, two old paintings and a tall window. It is drawn once, blurred like
 * an unfocused background, and hung behind the desk as a picture.
 */
export function makeWall(renderer, width, height) {
  const w = 1536, h = Math.round((w * height) / width);
  const sharp = canvas(w, h, (c) => {
    const unit = w / width;
    c.fillStyle = '#24130a'; c.fillRect(0, 0, w, h);
    const box = (x, y, bw, bh, fill) => { c.fillStyle = fill; c.fillRect(x * unit, y * unit, bw * unit, bh * unit); };
    // A raised panel: light on its upper left edges, shadow on the lower right ones.
    const panel = (x, y, bw, bh) => {
      box(x, y, bw, bh, '#0d0603');
      box(x + 0.1, y + 0.1, bw - 0.1, bh - 0.1, '#6b3d1c');
      box(x + 0.22, y + 0.22, bw - 0.32, bh - 0.32, '#3a1f0f');
      box(x + 0.5, y + 0.5, bw - 0.88, bh - 0.88, '#4a2914');
    };
    const wide = 3.5, tall = h / unit, waist = tall - 6.4;
    for (let x = -1.2; x < width; x += wide) {
      panel(x + 0.3, 1.2, wide - 0.6, waist - 2.1);
      panel(x + 0.3, waist + 0.9, wide - 0.6, 4.4);
    }
    box(0, waist, width, 0.16, '#7d4a22'); box(0, waist + 0.16, width, 0.3, '#2b160b');
    // Two dark landscapes in gilt frames
    for (const [x, y, bw, bh] of [[30.4, 11, 4.1, 5.1], [36.6, 11.6, 5.4, 4]]) {
      box(x - 0.1, y + 0.15, bw + 0.4, bh + 0.35, '#0a0502');
      box(x, y, bw, bh, '#a8752f'); box(x + 0.16, y + 0.16, bw - 0.32, bh - 0.32, '#5e3a16'); box(x + 0.3, y + 0.3, bw - 0.6, bh - 0.6, '#c08a3c');
      const view = c.createLinearGradient(0, y * unit, 0, (y + bh) * unit);
      view.addColorStop(0, '#4b4a3a'); view.addColorStop(0.5, '#a5834a'); view.addColorStop(0.56, '#2f3320'); view.addColorStop(1, '#14160d');
      box(x + 0.42, y + 0.42, bw - 0.84, bh - 0.84, view);
    }
    // The window, at the left where the light comes from
    const wx = w * 0.262, ww = unit * 4.4, wy = h * 0.05, wh = h * 0.74;
    const arch = (inch) => { c.beginPath(); c.moveTo(wx - ww / 2 - inch, wy + wh); c.lineTo(wx - ww / 2 - inch, wy + ww / 2); c.arc(wx, wy + ww / 2, ww / 2 + inch, Math.PI, 0); c.lineTo(wx + ww / 2 + inch, wy + wh); c.closePath(); };
    c.fillStyle = '#2b180d'; arch(unit * 0.5); c.fill();
    const sky = c.createLinearGradient(0, wy, 0, wy + wh);
    sky.addColorStop(0, '#d9b57c'); sky.addColorStop(0.55, '#cf9450'); sky.addColorStop(1, '#8a4f22');
    c.fillStyle = sky; arch(0); c.fill();
    c.save(); arch(0); c.clip(); c.fillStyle = '#1e0f06';
    for (let i = 1; i < 3; i += 1) c.fillRect(wx - ww / 2 + (ww * i) / 3 - unit * 0.11, wy, unit * 0.22, wh);
    for (let y = wy + ww / 2; y < wy + wh; y += unit * 1.7) c.fillRect(wx - ww / 2, y, ww, unit * 0.2);
    c.restore();
    const halo = c.createRadialGradient(wx, wy + wh * 0.45, 0, wx, wy + wh * 0.45, w * 0.55);
    halo.addColorStop(0, 'rgba(255,196,110,.42)'); halo.addColorStop(0.4, 'rgba(255,170,80,.13)'); halo.addColorStop(1, 'rgba(255,170,80,0)');
    c.globalCompositeOperation = 'screen'; c.fillStyle = halo; c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'multiply';
    const fade = c.createLinearGradient(0, 0, w, 0);
    fade.addColorStop(0, '#ffffff'); fade.addColorStop(0.35, '#c8b8a8'); fade.addColorStop(1, '#8a766a');
    c.fillStyle = fade; c.fillRect(0, 0, w, h);
  });
  // Shrinking and growing in steps blurs the same way in every browser.
  const small = canvas(w / 7, h / 7, (c, sw, sh) => { c.imageSmoothingQuality = 'high'; c.drawImage(sharp, 0, 0, sw, sh); });
  const soft = canvas(w / 3, h / 3, (c, sw, sh) => {
    c.imageSmoothingQuality = 'high';
    c.drawImage(small, 0, 0, sw, sh);
    c.globalAlpha = 0.25;
    for (const [x, y] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) c.drawImage(small, x, y, sw, sh);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture(soft), color: '#ffffff' }));
}
