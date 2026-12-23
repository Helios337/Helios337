// Draws a flowchart from a README as an engraved plate. The chart always runs
// from top to bottom, because a book page is taller than it is wide.
//
// Lengths are in tenths of the text size, so a letter is 10 high.

const LINE = 11.6, PAD_X = 8, PAD_Y = 5, SPACE = 9, LANE = 7;
const ROMAN = '"IM Fell English", Georgia, serif';
const SVG = 'http://www.w3.org/2000/svg';

let pen = null;
/** The width of a line of text. */
function long(text, italic = false) {
  pen ??= document.createElement('canvas').getContext('2d');
  pen.font = `${italic ? 'italic ' : ''}100px ${ROMAN}`;
  return pen.measureText(text).width / 10;
}

function wrap(text, width, italic) {
  const lines = [];
  // A long name may break after - _ / . so that it stays inside its box.
  for (const word of text.split(' ').flatMap((w, i) => (long(w, italic) > width ? w.split(/(?<=[-_/.])/) : [w]).map((part, j) => (i && !j ? ` ${part}` : part)))) {
    const joined = (lines.at(-1) ?? '') + word;
    if (lines.length && long(joined, italic) <= width) lines[lines.length - 1] = joined;
    else lines.push(word.trim());
  }
  return lines;
}

/** Gives every box a row. An arrow that would run in a circle is turned round for this. */
function rank(nodes, edges) {
  const out = new Map(nodes.map(([id]) => [id, []]));
  for (const edge of edges) out.get(edge.from).push(edge);
  const state = new Map();
  const visit = (id) => {
    state.set(id, 1);
    for (const edge of out.get(id)) {
      if (state.get(edge.to) === 1) edge.turned = true;
      else if (!state.has(edge.to)) visit(edge.to);
    }
    state.set(id, 2);
  };
  const hasParent = new Set(edges.map((e) => e.to));
  for (const [id] of nodes) if (!hasParent.has(id) && !state.has(id)) visit(id);
  for (const [id] of nodes) if (!state.has(id)) visit(id);
  for (const e of edges) [e.a, e.b] = e.turned ? [e.to, e.from] : [e.from, e.to];

  const row = new Map(nodes.map(([id]) => [id, 0]));
  for (let pass = 0; pass < nodes.length; pass += 1) for (const e of edges) row.set(e.b, Math.max(row.get(e.b), row.get(e.a) + 1));
  // A box that nothing leads to stands just above the first box it leads to.
  for (const [id] of nodes) {
    const next = edges.filter((e) => e.a === id).map((e) => row.get(e.b));
    if (next.length && !edges.some((e) => e.b === id)) row.set(id, Math.min(...next) - 1);
  }
  return row;
}

/** The nearest positions to `wish` that keep the order and the distances. */
function settle(items, wide) {
  const offset = [];
  items.forEach((item, i) => offset.push(i ? offset[i - 1] + (items[i - 1].w + item.w) / 2 + (item.lane && items[i - 1].lane ? 3 : SPACE) : 0));
  const blocks = [];
  items.forEach((item, i) => {
    let block = { sum: item.wish - offset[i], n: 1 };
    while (blocks.length && blocks.at(-1).sum / blocks.at(-1).n > block.sum / block.n) {
      const last = blocks.pop();
      block = { sum: last.sum + block.sum, n: last.n + block.n };
    }
    blocks.push(block);
  });
  const low = items[0].w / 2, high = wide - items.at(-1).w / 2 - offset.at(-1);
  let i = 0;
  for (const { sum, n } of blocks) for (let k = 0; k < n; k += 1, i += 1) items[i].x = offset[i] + Math.max(low, Math.min(high, sum / n));
}

function crossings(rows, edges) {
  let count = 0;
  for (let r = 1; r < rows.length; r += 1) {
    const here = edges.filter((s) => s.b.row === r).map((s) => [s.a.at, s.b.at]);
    for (let i = 0; i < here.length; i += 1) for (let j = i + 1; j < here.length; j += 1) if ((here[i][0] - here[j][0]) * (here[i][1] - here[j][1]) < 0) count += 1;
  }
  return count;
}

/** Places everything in a chart of the given width. Returns null when the boxes cannot fit side by side. */
function arrange(flow, wide, tight) {
  const edges = flow.edges.map(([from, to, label, both]) => ({ from, to, label, both }));
  const row = rank(flow.nodes, edges);

  // Rows that hold too many boxes are divided.
  const most = Math.max(2, Math.floor((wide + SPACE) / (58 + SPACE)));
  const rows = [];
  for (let r = 0; r <= Math.max(...row.values()); r += 1) {
    const here = flow.nodes.filter(([id]) => row.get(id) === r);
    const parts = Math.max(1, Math.ceil(here.length / most)), size = Math.ceil(here.length / parts);
    for (let p = 0; p < parts; p += 1) rows.push(here.slice(p * size, (p + 1) * size).map(([id, label, shape]) => ({ id, label, shape })));
  }
  const boxes = new Map(rows.flat().map((box) => [box.id, box]));
  rows.forEach((items, r) => items.forEach((box) => { box.row = r; }));

  // An arrow that passes a row gets a lane there, so it never runs through a box.
  const steps = [];
  for (const edge of edges) {
    let [a, b] = [boxes.get(edge.a), boxes.get(edge.b)];
    if (a.row > b.row) { [a, b] = [b, a]; edge.turned = !edge.turned; }
    edge.steps = [];
    let last = a;
    for (let r = a.row + 1; r < b.row; r += 1) {
      const lane = { lane: true, w: LANE, row: r, h: 0 };
      rows[r].push(lane);
      edge.steps.push({ a: last, b: lane });
      last = lane;
    }
    edge.steps.push({ a: last, b });
    steps.push(...edge.steps);
  }

  // Swap boxes within a row until few arrows cross.
  const number = () => rows.forEach((items) => items.forEach((item, i) => { item.at = i; }));
  const middle = (item, up) => {
    const near = steps.filter((s) => (up ? s.b : s.a) === item).map((s) => (up ? s.a : s.b)).map((n) => (n.at + 0.5) / rows[n.row].length);
    return near.length ? near.reduce((x, y) => x + y) / near.length : (item.at + 0.5) / rows[item.row].length;
  };
  number();
  let best = [crossings(rows, steps), rows.map((items) => [...items])];
  for (let pass = 0; pass < 10 && best[0]; pass += 1) {
    const down = pass % 2 === 0;
    for (const items of down ? rows : [...rows].reverse()) {
      const at = new Map(items.map((item) => [item, middle(item, down)]));
      items.sort((x, y) => at.get(x) - at.get(y));
      items.forEach((item, i) => { item.at = i; });
    }
    const count = crossings(rows, steps);
    if (count < best[0]) best = [count, rows.map((items) => [...items])];
  }
  best[1].forEach((items, r) => { rows[r] = items; });
  number();

  // The words decide the size of each box.
  for (const items of rows) {
    const own = items.filter((item) => !item.lane), lanes = items.length - own.length;
    const room = wide - lanes * LANE - (items.length - 1) * SPACE;
    if (room / own.length < 40) return null;
    for (const box of own) {
      box.side = box.shape === 'choice' ? PAD_X + 6 : PAD_X;
      const [first, ...rest] = box.label.split('\n');
      // A line break inside a sentence is only there to save width.
      const goesOn = box.shape === 'choice' || /(,|:|\b(or|and|of|the|to|a|with))$/i.test(first);
      box.say = goesOn ? [[first, ...rest].join(' '), ''] : [first, rest.join(tight ? ', ' : ' ')];
      const measured = box.say.flatMap((text, i) => text.split(' ').map((word) => long(word, i === 1)));
      box.least = Math.max(34, ...measured.map((n) => n + box.side * 2 + 0.5));
      box.most = Math.max(box.least, ...box.say.map((text, i) => Math.min(200, long(text, i === 1) + box.side * 2 + 0.5)));
    }
    // Each box gets the width of its longest word, and what is left goes to those that need more.
    const least = own.reduce((n, box) => n + box.least, 0), wanted = own.reduce((n, box) => n + box.most - box.least, 0);
    for (const box of own) {
      const share = least > room ? room / own.length : box.least + (wanted ? Math.min(1, (room - least) / wanted) * (box.most - box.least) : 0);
      const [first, second] = box.say, one = tight && second ? `${first}: ${second}` : null, inner = share - box.side * 2 + 0.2;
      if (one && long(one) <= Math.min(200, room / own.length) - box.side * 2) box.lines = [[one, false]];
      else box.lines = [...wrap(first, inner).map((l) => [l, false]), ...(second ? wrap(second, inner, true).map((l) => [l, true]) : [])];
      box.w = Math.max(34, ...box.lines.map(([l, italic]) => long(l, italic) + box.side * 2));
      box.h = box.lines.length * LINE + PAD_Y * 2 + (box.shape === 'store' ? 6 : 0) - (tight ? 2 : 0);
    }
    if (own.reduce((n, box) => n + box.w, 0) > room + 1) return null;
  }

  // Pull boxes towards the ones they are joined to.
  for (const items of rows) items.forEach((item, i) => { item.x = wide * (i + 0.5) / items.length; });
  for (let pass = 0; pass < 40; pass += 1) {
    for (const items of pass % 2 ? [...rows].reverse() : rows) {
      for (const item of items) {
        const near = steps.filter((s) => s.a === item || s.b === item).map((s) => (s.a === item ? s.b.x : s.a.x));
        item.wish = near.length ? near.reduce((x, y) => x + y) / near.length : item.x;
      }
      settle(items, wide);
    }
  }

  // Arrows that share a side of a box stand next to each other.
  const ports = (key, other) => {
    for (const box of boxes.values()) {
      const mine = steps.filter((s) => s[key] === box).sort((s, t) => s[other].x - t[other].x);
      const reach = Math.min(box.w * 0.6, (mine.length - 1) * 15);
      mine.forEach((s, i) => { s[`${key}x`] = box.x + (mine.length > 1 ? reach * (i / (mine.length - 1) - 0.5) : 0); });
    }
  };
  ports('a', 'b'); ports('b', 'a');

  // A label stands where it has the most room: above the box its arrow leads to, or below the box it leaves.
  for (const edge of edges.filter((e) => e.label)) {
    const first = edge.steps[0], last = edge.steps.at(-1);
    const alone = (key, box) => edges.filter((e) => e.label && (key === 'b' ? e.steps.at(-1).b : e.steps[0].a) === box).length === 1;
    const at = alone('b', last.b) ? 'end' : alone('a', first.a) ? 'start' : 'middle';
    const box = at === 'end' ? last.b : first.a;
    const text = wrap(edge.label, Math.max(at === 'middle' ? 46 : box.w, 40), true);
    edge.words = { at, text, step: at === 'end' ? last : first, w: Math.max(...text.map((l) => long(l, true))) * 0.9 };
  }

  let y = 2;
  rows.forEach((items, r) => {
    if (r) {
      const labels = edges.filter((e) => e.words?.step.b.row === r).map((e) => e.words.text.length);
      const across = Math.max(0, ...steps.filter((s) => s.b.row === r).map((s) => Math.abs((s.ax ?? s.a.x) - (s.bx ?? s.b.x))));
      y += (tight ? 11 : 15) + Math.min(9, across / 14) + (labels.length ? Math.max(...labels) * 10 + (tight ? 2 : 5) : 0);
    }
    const h = Math.max(...items.map((item) => item.h));
    for (const item of items) { item.top = y + (h - item.h) / 2; if (item.lane) { item.top = y; item.h = h; } }
    y += h;
  });
  return { boxes: [...boxes.values()], edges, wide, high: y + 4 };
}

const make = (tag, props, ...children) => {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
  node.append(...children);
  return node;
};
const r = (n) => Math.round(n * 10) / 10;

function outline({ shape, x, top, w, h }) {
  const [l, t, e, b] = [x - w / 2, top, x + w / 2, top + h].map(r);
  if (shape === 'store') return `M${l} ${t + 3.5}A${r(w / 2)} 3.5 0 0 1 ${e} ${t + 3.5}V${b - 3.5}A${r(w / 2)} 3.5 0 0 1 ${l} ${b - 3.5}Z`;
  if (shape === 'choice') return `M${l + 7} ${t}H${e - 7}L${e} ${r(top + h / 2)}L${e - 7} ${b}H${l + 7}L${l} ${r(top + h / 2)}Z`;
  const c = shape === 'round' ? Math.min(h / 2, 11) : 1;
  return `M${l + c} ${t}H${e - c}A${c} ${c} 0 0 1 ${e} ${t + c}V${b - c}A${c} ${c} 0 0 1 ${e - c} ${b}H${l + c}A${c} ${c} 0 0 1 ${l} ${b - c}V${t + c}A${c} ${c} 0 0 1 ${l + c} ${t}Z`;
}

/** The chart in words, for people who listen to the page. */
export function describe(flow) {
  const names = new Map(flow.nodes.map(([id, label]) => [id, label.split('\n')[0]]));
  return `Diagram. ${flow.edges.map(([a, b, label, both]) => `${names.get(a)} ${both ? 'and' : 'leads to'} ${names.get(b)}${both ? ' work both ways' : ''}${label ? ` (${label})` : ''}`).join('. ')}.`;
}

let plates = 0;

/**
 * Draws a chart that fits in `width` by `height` window pixels. The letters are
 * as large as the space allows, but never larger than the text of the page.
 */
export function engrave(flow, { width, height, size, largest = 0.94 }) {
  let plan = null, scale = 0;
  for (const letters of [1, 0.92, 0.85, 0.79, 0.73, 0.68].map((part) => part * largest * size)) {
    for (const tight of [false, true]) {
      const tried = arrange(flow, width / letters * 10, tight);
      if (!tried) continue;
      const fits = Math.min(letters / 10, height / tried.high);
      if (fits > scale * 1.02) { plan = tried; scale = fits; }
      if (tried.high * letters / 10 <= height) { plan = tried; scale = letters / 10; break; }
    }
    if (plan && plan.high * scale <= height + 0.5 && scale >= letters / 10 - 1e-6) break;
  }
  if (!plan) return null;

  const id = `hatch${plates += 1}`;
  const svg = make('svg', { viewBox: `-1 0 ${r(plan.wide + 4)} ${r(plan.high)}`, width: r((plan.wide + 4) * scale), height: r(plan.high * scale), role: 'img', 'aria-label': describe(flow) },
    make('defs', {}, make('pattern', { id, width: 1.7, height: 1.7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, make('path', { d: 'M0 0V1.7', stroke: '#2b1709', 'stroke-width': 0.9 }))));

  for (const { steps, turned, both } of plan.edges) {
    let d = '';
    for (const { a, b, ax = a.x, bx = b.x } of steps) {
      const from = a.top + a.h, bend = (b.top - from) * 0.5;
      d += `${d ? 'L' : 'M'}${r(ax)} ${r(from)}C${r(ax)} ${r(from + bend)} ${r(bx)} ${r(b.top - bend)} ${r(bx)} ${r(b.top)}`;
    }
    svg.append(make('path', { d, fill: 'none', stroke: '#2b1709', 'stroke-width': 0.95 }));
    const first = steps[0], last = steps.at(-1);
    const head = (x, y, down) => svg.append(make('path', { d: `M${r(x)} ${r(y)}l-2.9 ${down * -6.4}q2.9 1.5 5.8 0Z`, fill: '#2b1709' }));
    if (!turned || both) head(last.bx ?? last.b.x, last.b.top, 1);
    if (turned || both) head(first.ax ?? first.a.x, first.a.top + first.a.h, -1);
  }
  for (const box of plan.boxes) {
    const d = outline(box);
    svg.append(
      make('path', { d, transform: 'translate(2.2 2.2)', fill: `url(#${id})` }),
      make('path', { d, fill: '#f3e4bf', stroke: '#2b1709', 'stroke-width': 1.05 }));
    if (box.shape === 'store') svg.append(make('path', { d: `M${r(box.x - box.w / 2)} ${r(box.top + 3.5)}A${r(box.w / 2)} 3.5 0 0 0 ${r(box.x + box.w / 2)} ${r(box.top + 3.5)}`, fill: 'none', stroke: '#2b1709', 'stroke-width': 0.8 }));
    const start = box.top + (box.shape === 'store' ? 6 : 0) / 2 + (box.h - box.lines.length * LINE) / 2 + 8.8;
    box.lines.forEach(([line, italic], i) => svg.append(make('text', { x: r(box.x), y: r(start + i * LINE), class: italic ? 'aside' : '' }, line)));
  }
  for (const { words } of plan.edges.filter((e) => e.words)) {
    const { step, at, text } = words;
    const from = step.a.top + step.a.h, to = step.b.top, [ax, bx] = [step.ax ?? step.a.x, step.bx ?? step.b.x];
    const middle = at === 'middle' ? (from + to) / 2 : at === 'end' ? to - 9 - text.length * 5 : from + 4 + text.length * 5;
    const x = at === 'middle' ? (ax + bx) / 2 : at === 'end' ? bx : ax;
    const inside = Math.max(words.w / 2, Math.min(plan.wide - words.w / 2, x));
    text.forEach((line, i) => svg.append(make('text', { x: r(inside), y: r(middle + (i - (text.length - 1) / 2) * 10 + 3), class: 'spoken' }, line)));
  }
  svg.dataset.letters = r(scale * 10);
  return svg;
}
