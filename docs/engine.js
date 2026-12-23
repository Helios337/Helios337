// Grand Tour physics. Shared by the browser game, the README images and the
// workflow that checks posted flights, so all three must agree exactly.
// Only + - * / and Math.sqrt run inside the loop: those are exact in IEEE 754,
// while Math.sin and Math.cos may differ between JavaScript engines.

export const STEP = 1 / 120;
export const MAX_TIME = 40;
export const SUN = { radius: 44, gm: 2.9e6 };
export const EDGE = 640;
export const PAD = { x: -430, y: 150 };
export const POWER = { min: 1, max: 100 };

// r: orbit radius, start: degrees at launch, size: drawn radius, gm: pull.
export const ORBITS = [
  { r: 104, start: 200, size: 15, gm: 2.0e4 },
  { r: 150, start: 75, size: 18, gm: 3.0e4 },
  { r: 200, start: 310, size: 20, gm: 4.0e4 },
  { r: 254, start: 150, size: 23, gm: 6.0e4 },
  { r: 310, start: 20, size: 21, gm: 5.0e4 },
  { r: 368, start: 255, size: 26, gm: 8.0e4 },
];
const FLYBY_MARGIN = 13;

const exact = (n) => Math.round(n * 1e12) / 1e12;
const rad = (deg) => (deg * Math.PI) / 180;

export const speedOf = (power) => 24 + power * 0.96;
export const periodOf = (r) => 2 * Math.PI * Math.sqrt((r * r * r) / SUN.gm);

/** Angles are in half degrees, 0 is right and 90 is up. Power is a whole number. */
export function normalise(angle, power) {
  const a = (((Math.round(angle * 2) / 2) % 360) + 360) % 360;
  const p = Math.min(POWER.max, Math.max(POWER.min, Math.round(power)));
  return { angle: a, power: p };
}

export function createFlight(angle, power) {
  const input = normalise(angle, power);
  const v = speedOf(input.power);
  const planets = ORBITS.map((o) => {
    const turn = STEP / Math.sqrt((o.r * o.r * o.r) / SUN.gm);
    return {
      x: o.r * exact(Math.cos(rad(o.start))),
      y: -o.r * exact(Math.sin(rad(o.start))),
      cos: exact(Math.cos(turn)),
      sin: -exact(Math.sin(turn)),
    };
  });
  return {
    ...input,
    x: PAD.x,
    y: PAD.y,
    vx: v * exact(Math.cos(rad(input.angle))),
    vy: -v * exact(Math.sin(rad(input.angle))),
    step: 0,
    time: 0,
    planets,
    visits: [], // [{ world, time }]
    end: null, // 'sun' | 'lost' | 'battery' | 'tour'
  };
}

function pull(f) {
  let d2 = f.x * f.x + f.y * f.y;
  let k = -SUN.gm / (d2 * Math.sqrt(d2));
  let ax = f.x * k;
  let ay = f.y * k;
  for (let i = 0; i < ORBITS.length; i++) {
    const dx = f.planets[i].x - f.x;
    const dy = f.planets[i].y - f.y;
    d2 = dx * dx + dy * dy + 400;
    k = ORBITS[i].gm / (d2 * Math.sqrt(d2));
    ax += dx * k;
    ay += dy * k;
  }
  return [ax, ay];
}

/** Advance one fixed step (kick, drift, kick). */
export function advance(f) {
  if (f.end) return f;
  let [ax, ay] = pull(f);
  f.vx += ax * STEP * 0.5;
  f.vy += ay * STEP * 0.5;
  f.x += f.vx * STEP;
  f.y += f.vy * STEP;
  for (const p of f.planets) {
    const x = p.x * p.cos - p.y * p.sin;
    p.y = p.x * p.sin + p.y * p.cos;
    p.x = x;
  }
  [ax, ay] = pull(f);
  f.vx += ax * STEP * 0.5;
  f.vy += ay * STEP * 0.5;
  f.step += 1;
  f.time = f.step * STEP;

  const d2 = f.x * f.x + f.y * f.y;
  if (d2 < SUN.radius * SUN.radius) f.end = 'sun';
  else if (d2 > EDGE * EDGE) f.end = 'lost';
  for (let i = 0; i < ORBITS.length && f.end !== 'sun'; i++) {
    const dx = f.planets[i].x - f.x;
    const dy = f.planets[i].y - f.y;
    const reach = ORBITS[i].size + FLYBY_MARGIN;
    if (dx * dx + dy * dy < reach * reach && !f.visits.some((v) => v.world === i)) {
      f.visits.push({ world: i, time: f.time });
    }
  }
  if (!f.end && f.visits.length === ORBITS.length) f.end = 'tour';
  if (!f.end && f.time >= MAX_TIME) f.end = 'battery';
  return f;
}

/** Fly to the end. With `every`, also record a point each that many steps. */
export function fly(angle, power, every = 0) {
  const f = createFlight(angle, power);
  const path = every ? [[f.x, f.y]] : [];
  while (!f.end) {
    advance(f);
    if (every && (f.step % every === 0 || f.end)) path.push([f.x, f.y]);
  }
  return { ...f, path };
}

/** More worlds first, then the earlier final visit. */
export function compare(a, b) {
  return b.worlds - a.worlds || a.time - b.time;
}

export function score(f) {
  return {
    worlds: f.visits.length,
    time: f.visits.length ? Math.round(f.visits.at(-1).time * 100) / 100 : 0,
  };
}
