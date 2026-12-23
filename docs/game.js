import {
  MAX_TIME, ORBITS, PAD, advance, compare, createFlight, fly, normalise, periodOf, score,
} from './engine.js';
import { WORLDS } from './worlds.js';
import { FIRE, INK, PAPER, chart, halo, labelOffset, pad, pathOf, planet, probe, sun } from './art.js';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wide = matchMedia('(min-width: 900px)');
const SPEED = 2.4; // simulated seconds per real second
const KEPT_TRAILS = 12;
const FULL_PULL = 520; // chart distance from the pad that means full power
const NEW_ISSUE = 'https://github.com/Helios337/Helios337/issues/new';

const make = (tag, attributes, parent, inner = '') => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
  el.innerHTML = inner;
  parent.append(el);
  return el;
};

// ---- Saved progress ----

const KEY = 'grand-tour';
const saved = { found: [], launches: [], best: null, sound: false };
try {
  const old = JSON.parse(localStorage.getItem(KEY)) ?? {};
  const whole = (v) => Number.isInteger(v) && v >= 0 && v < WORLDS.length;
  if (Array.isArray(old.found)) saved.found = [...new Set(old.found.filter(whole))];
  if (Array.isArray(old.launches)) {
    saved.launches = old.launches
      .filter((l) => Number.isFinite(l?.angle) && Number.isFinite(l?.power))
      .slice(-KEPT_TRAILS).map((l) => normalise(l.angle, l.power));
  }
  if (Number.isFinite(old.best?.angle) && Number.isFinite(old.best?.power)) {
    const input = normalise(old.best.angle, old.best.power);
    saved.best = { ...input, ...score(fly(input.angle, input.power)) };
  }
  saved.sound = old.sound === true;
} catch { /* Private mode or damaged data: start fresh. */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* Not saved. */ } };

// ---- Chart ----

const svg = $('chart');
svg.innerHTML = `${chart()}<g id="burst"></g>${sun().replace('<g>', '<g id="rays">')}<g id="trails" fill="none" stroke-linejoin="round" stroke-linecap="round"></g>`;
const trails = $('trails');
const planets = ORBITS.map((_, i) => {
  const g = make('g', {}, svg, planet(i));
  g.ring = make('g', { opacity: 0 }, g, halo(i, '/>'));
  g.prepend(g.ring);
  return g;
});
const current = make('path', { fill: 'none', stroke: INK, 'stroke-width': 4.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
const guide = make('path', { fill: 'none', stroke: INK, 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-dasharray': '0 15' }, svg);
make('g', {}, svg, pad());
const ship = make('g', {}, svg, probe());
const labels = WORLDS.map((w) => {
  const text = make('text', {}, svg);
  text.textContent = w.short;
  return text;
});

let labelLift = 0;
let zoom = 1;
const view = () => (wide.matches ? { x: -20, w: 480, h: 450 } : { x: -30, w: 430, h: 425 });
const fit = ({ w, h }) => Math.min(svg.clientWidth / (2 * w), svg.clientHeight / (2 * h)) || 1;

function setZoom(value) {
  zoom = value;
  const { x, w, h } = view();
  svg.setAttribute('viewBox', [x - w * zoom, -h * zoom, 2 * w * zoom, 2 * h * zoom].map((v) => v.toFixed(1)).join(' '));
  // Names stay readable at any distance.
  const size = Math.max(19, 12.5 / fit(view())) * zoom;
  svg.style.fontSize = `${size.toFixed(2)}px`;
  labelLift = size * 0.1;
}

/** Pull the camera back when the probe is about to leave the picture. */
function follow(x, y) {
  const box = view();
  const scale = fit(box);
  const needed = Math.max(1,
    (Math.abs(x - box.x) + 40) / (svg.clientWidth / 2 / scale),
    (Math.abs(y) + 40) / (svg.clientHeight / 2 / scale));
  setZoom(Math.abs(needed - zoom) < 0.002 ? needed : zoom + (needed - zoom) * 0.12);
}

function frame() {
  setZoom(zoom);
  placePlanets(clock);
}

let clock = 0;
function placePlanets(time) {
  clock = time;
  ORBITS.forEach((o, i) => {
    const a = ((o.start + (360 * time) / periodOf(o.r)) * Math.PI) / 180;
    const x = o.r * Math.cos(a);
    const y = -o.r * Math.sin(a);
    planets[i].setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    labels[i].setAttribute('x', x.toFixed(2));
    labels[i].setAttribute('y', (y - labelOffset(i) - labelLift).toFixed(2));
  });
}
const placeShip = (x, y) => ship.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);

function drawTrails() {
  trails.innerHTML = saved.launches.map((l, i) => {
    const color = WORLDS[i % WORLDS.length].color;
    return `<path d="${pathOf(fly(l.angle, l.power, 12).path)}" stroke="${color}" stroke-width="1.8" opacity=".45"/>`;
  }).join('');
  $('clear').disabled = !saved.launches.length;
}

// ---- Sound: every project has a note, so every route is a tune ----

const NOTES = [659.25, 587.33, 493.88, 440, 392, 329.63];
let audio;
function tone(frequency, at = 0, length = 0.9, volume = 0.16) {
  if (!saved.sound) return;
  audio ??= new AudioContext();
  audio.resume();
  const start = audio.currentTime + at;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = 'triangle';
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(start);
  osc.stop(start + length);
}
function showSound() {
  $('sound').textContent = saved.sound ? 'Turn sound off' : 'Turn sound on';
  $('sound').setAttribute('aria-pressed', saved.sound);
}

// ---- Panel ----

const items = WORLDS.map((w, i) => {
  const li = document.createElement('li');
  li.innerHTML = `<svg viewBox="-32 -32 64 64" aria-hidden="true">${planet(i)}</svg><div><a target="_blank" rel="noopener"></a><p class="about" hidden></p></div>`;
  li.querySelector('svg').setAttribute('viewBox', [-1.25, -1.25, 2.5, 2.5].map((v) => v * ORBITS[i].size).join(' '));
  const link = li.querySelector('a');
  link.href = w.url;
  link.textContent = w.name;
  li.querySelector('.about').textContent = w.text;
  $('list').append(li);
  return li;
});

function showProgress(fresh = -1) {
  items.forEach((li, i) => {
    li.querySelector('.about').hidden = !saved.found.includes(i);
    li.classList.toggle('new', i === fresh);
  });
  $('tally').textContent = saved.found.length ? `${saved.found.length} of ${WORLDS.length} found` : 'Projects to find';
  $('best').textContent = saved.best?.worlds ? `Best launch: ${saved.best.worlds} of ${WORLDS.length}` : '';
}
const say = (text) => { $('status').textContent = text; };

// ---- Aiming ----

let aim = normalise(10, 47);
let mode = 'ready'; // ready | aiming | flying | rewinding

function setAim(angle, power) {
  aim = normalise(angle, power);
  $('angle').value = aim.angle;
  $('power').value = aim.power;
  $('angle-value').textContent = `${aim.angle}°`;
  $('power-value').textContent = aim.power;
  const f = createFlight(aim.angle, aim.power);
  const dots = [[f.x, f.y]];
  while (!f.end && f.time < 1.6) {
    advance(f);
    if (f.step % 6 === 0) dots.push([f.x, f.y]);
  }
  guide.setAttribute('d', pathOf(dots));
}

function pointAt(event) {
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  const dx = p.x - PAD.x;
  const dy = p.y - PAD.y;
  const distance = Math.hypot(dx, dy);
  if (distance > 24) setAim((Math.atan2(-dy, dx) * 180) / Math.PI, (distance / FULL_PULL) * 100);
  return distance > 24;
}

let before = null;
svg.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || mode !== 'ready') return;
  before = aim;
  mode = 'aiming';
  svg.setPointerCapture(e.pointerId);
  pointAt(e);
});
svg.addEventListener('pointermove', (e) => { if (mode === 'aiming') pointAt(e); });
svg.addEventListener('pointerup', (e) => {
  if (mode !== 'aiming') return;
  mode = 'ready';
  if (pointAt(e)) launch();
});
function cancelAim() {
  if (mode !== 'aiming') return;
  mode = 'ready';
  setAim(before.angle, before.power);
}
svg.addEventListener('pointercancel', cancelAim);
svg.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return cancelAim();
  const big = e.shiftKey ? 10 : 1;
  const move = { ArrowLeft: [0.5, 0], ArrowRight: [-0.5, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (move && mode === 'ready') {
    e.preventDefault();
    setAim(aim.angle + move[0] * big, aim.power + move[1] * big);
  } else if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
    e.preventDefault();
    press();
  }
});
for (const id of ['angle', 'power']) {
  $(id).addEventListener('input', () => setAim(Number($('angle').value), Number($('power').value)));
}

// ---- Flight ----

let flight;
let points;
let last;
let owed;
let completed; // this flight found the last missing project

function lock(flying) {
  for (const id of ['angle', 'power', 'hint']) $(id).disabled = flying;
  $('launch').textContent = flying ? 'Skip to the end' : 'Launch';
  guide.style.display = flying ? 'none' : '';
}

function launch() {
  mode = 'flying';
  flight = createFlight(aim.angle, aim.power);
  points = [[flight.x, flight.y]];
  last = performance.now();
  owed = 0;
  completed = false;
  $('post').hidden = true;
  lock(true);
  planets.forEach((p) => p.ring.setAttribute('opacity', 0));
  current.style.display = '';
  ship.style.display = '';
  say('In flight.');
  tone(196, 0, 0.5, 0.1);
  requestAnimationFrame(tick);
}

function arrive({ world }) {
  planets[world].ring.setAttribute('opacity', 1);
  tone(NOTES[world]);
  const isNew = !saved.found.includes(world);
  if (isNew) saved.found.push(world);
  completed ||= isNew && saved.found.length === WORLDS.length;
  showProgress(isNew ? world : -1);
  if (isNew && wide.matches) {
    const list = document.querySelector('.projects');
    list.scrollTo({ top: items[world].offsetTop - list.offsetTop - 70, behavior: calm.matches ? 'auto' : 'smooth' });
  }
  say(`${WORLDS[world].name}. ${flight.visits.length} of ${WORLDS.length} on this launch.`);
  if (calm.matches) return;
  const size = ORBITS[world].size;
  const ring = make('circle', { r: size, fill: 'none', stroke: FIRE, 'stroke-width': 6 }, planets[world]);
  ring.animate([{ r: `${size}px`, opacity: 1 }, { r: `${size + 60}px`, opacity: 0 }], { duration: 800, easing: 'ease-out' })
    .finished.then(() => ring.remove(), () => ring.remove());
}

function run(steps) {
  for (let i = 0; i < steps && !flight.end; i++) {
    const seen = flight.visits.length;
    advance(flight);
    if (flight.step % 5 === 0 || flight.end) points.push([flight.x, flight.y]);
    for (const v of flight.visits.slice(seen)) arrive(v);
  }
}

function draw() {
  follow(flight.x, flight.y);
  placePlanets(flight.time);
  placeShip(flight.x, flight.y);
  current.setAttribute('d', pathOf(points));
}

function tick(now) {
  if (mode !== 'flying') return;
  // A tab that was in the background picks up where it left off.
  owed += Math.min(0.1, (now - last) / 1000) * SPEED * 120;
  last = now;
  const steps = Math.floor(owed);
  owed -= steps;
  run(steps);
  draw();
  if (flight.end) finish();
  else requestAnimationFrame(tick);
}

const ENDINGS = {
  sun: 'The probe fell into the sun.',
  lost: 'The probe left the system.',
  battery: `The battery ran out after ${MAX_TIME} seconds.`,
};

function finish() {
  const result = { ...aim, ...score(flight) };
  const improved = result.worlds > 0 && (!saved.best || compare(result, saved.best) < 0);
  if (improved) saved.best = result;
  saved.launches = [...saved.launches.filter((l) => l.angle !== aim.angle || l.power !== aim.power), aim].slice(-KEPT_TRAILS);
  save();
  showProgress();

  if (flight.end === 'sun') ship.style.display = 'none';
  if (flight.end === 'tour') {
    say(`Grand Tour! All six in ${result.time.toFixed(2)} seconds.`);
    celebrate();
  } else {
    const reached = result.worlds ? `Reached ${result.worlds} of ${WORLDS.length}.` : '';
    const next = !result.worlds ? 'Change the angle and launch again.'
      : completed ? 'You found every project! Next, try all six in one launch.' : '';
    say([ENDINGS[flight.end], reached, next].filter(Boolean).join(' '));
  }
  if (result.worlds) {
    const query = new URLSearchParams({ title: `launch: ${aim.angle} ${aim.power}`, body: 'Submit this issue to add your flight to the chart.' });
    $('post-link').href = `${NEW_ISSUE}?${query}`;
    $('post').hidden = false;
  }
  rewind();
}

/** Time runs backwards until every planet is where it started. */
function rewind() {
  mode = 'rewinding';
  $('launch').disabled = true;
  $('launch').textContent = 'Launch';
  const from = flight.time;
  const zoomed = zoom;
  const started = performance.now() + (calm.matches ? 0 : 900);
  const length = calm.matches ? 1 : 700;
  const step = (now) => {
    const t = Math.min(1, Math.max(0, (now - started) / length));
    placePlanets(from * (1 - t) ** 3);
    if (now >= started) setZoom(1 + (zoomed - 1) * (1 - t) ** 3);
    if (t < 1) return requestAnimationFrame(step);
    mode = 'ready';
    ship.style.display = '';
    placeShip(PAD.x, PAD.y);
    current.style.display = 'none';
    planets.forEach((p) => p.ring.setAttribute('opacity', 0));
    drawTrails();
    lock(false);
    $('launch').disabled = false;
  };
  requestAnimationFrame(step);
}

function celebrate() {
  flight.visits.forEach((v, i) => tone(NOTES[v.world] * 2, 0.35 + i * 0.13, 1.2, 0.12));
  if (calm.matches) return;
  let rays = '';
  for (let i = 0; i < 20; i++) rays += `<path d="M-22 0L-90 -1100H90L22 0Z" transform="rotate(${i * 18})"/>`;
  const g = make('g', { fill: PAPER }, $('burst'), rays);
  g.animate(
    [{ transform: 'scale(0) rotate(0deg)', opacity: 0.95 }, { transform: 'scale(1) rotate(24deg)', opacity: 0.8, offset: 0.5 }, { transform: 'scale(1) rotate(40deg)', opacity: 0 }],
    { duration: 1900, easing: 'ease-out' },
  ).finished.then(() => g.remove(), () => g.remove());
}

// ---- Buttons ----

function press() {
  if (mode === 'ready') launch();
  else if (mode === 'flying') {
    run(Infinity);
    draw();
    finish();
  }
}
$('launch').addEventListener('click', press);

// Tries random aims until one reaches a project that is still missing.
$('hint').addEventListener('click', () => {
  const all = saved.found.length === WORLDS.length;
  let pick = null;
  for (let i = 0; i < 1500 && !pick; i++) {
    const f = fly(Math.random() * 160 - 60, 10 + Math.random() * 70);
    if (all ? f.visits.length >= 4 : f.visits.some((v) => !saved.found.includes(v.world))) pick = f;
  }
  if (!pick) return say('No route found this time. Try again.');
  setAim(pick.angle, pick.power);
  say(all ? 'This launch reaches at least four projects.' : 'This launch reaches a project you have not found yet.');
});
$('sound').addEventListener('click', () => {
  saved.sound = !saved.sound;
  save();
  showSound();
  tone(NOTES[3]);
});
$('clear').addEventListener('click', () => {
  saved.launches = [];
  save();
  drawTrails();
});

// ---- Start ----

const query = new URLSearchParams(location.search);
const asked = ['angle', 'power'].map((k) => (query.has(k) && query.get(k) !== '' ? Number(query.get(k)) : NaN));
if (asked.every(Number.isFinite)) {
  setAim(...asked);
  say('This flight is aimed and ready. Press Launch to watch it.');
} else {
  setAim(aim.angle, aim.power);
}
placeShip(PAD.x, PAD.y);
new ResizeObserver(frame).observe(svg);
wide.addEventListener('change', frame);
frame();
drawTrails();
showProgress();
showSound();
