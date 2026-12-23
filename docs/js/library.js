// The 3D library: light, camera, shelving, and taking books out and opening them.
import * as THREE from './three.module.min.js';
import { ARRANGE, chance } from './shelf.js';
import { Book, Leaf } from './book.js';
import { makeCandle, makeDesk, makeGlobe, makeLetter, makeQuill, makeWall, SHELF } from './furniture.js';
import { makeMaterials, texture } from './materials.js';

const FOV = 28;
const CONTROLS = 78; // pixels at the bottom of the window kept free under an open letter
const ROW = 3.0; // clear height of a shelf
const GAP = 0.012;
const PILE = 4; // books lying on the desk
const LEAN = 0.13;
const CREASED = [0.045, 0.04, 0.055]; // an unfolded letter never lies quite flat again: head, foot, sides

const basis = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const STANDING = basis(v(0, 0, -1), v(0, 1, 0), v(1, 0, 0));
export const LYING = basis(v(0, 0, -1), v(-1, 0, 0), v(0, 1, 0));
const READING = basis(v(1, 0, 0), v(0, 0, -1), v(0, 1, 0));
const LOOK_DOWN = basis(v(1, 0, 0), v(0, 0, -1), v(0, 1, 0));
const turnedBy = (axis, angle, q) => new THREE.Quaternion().setFromAxisAngle(axis, angle).multiply(q);
const UP = v(0, 1, 0), OUT = v(0, 0, 1);

const smooth = (t) => t * t * (3 - 2 * t);
const smoother = (t) => t * t * t * (t * (6 * t - 15) + 10);
const part = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from)));

export class Library {
  constructor(canvas, art, { owner, still = false }) {
    this.canvas = canvas;
    this.art = art;
    this.owner = owner;
    this.still = still; // no flying and no flicker
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: still });
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#140a05');
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 80);
    this.materials = makeMaterials(art);
    this.books = new Map();
    this.order = 'newest';
    this.tweens = new Set();
    this.raised = null;
    this.reading = null;
    this.pointer = v(0, 0, 0);
    this.drift = v(0, 0, 0);
    this.home = { position: v(0, 5, 20), target: v(0, 4, 0) };
    this.held = 0; // 1 while the letter is held up to be read
    this.lift = 0; // the letter rises a little when it is pointed at
    this.view = 0; // 0 looks at the shelves, 1 looks down at the open book
    this.lit = 1;
    this.clock = 0;
    this.light();
    this.furnish();
    this.leaves = [0, 1, 2].map(() => new Leaf(this.materials.leaf));
  }

  // ---- Light ----

  light() {
    const { scene } = this;
    scene.environment = candlelight(this.renderer);
    scene.environmentIntensity = 0.62;

    const sun = new THREE.SpotLight('#ffdca6', 1500, 0, 0.6, 0.5, 2);
    sun.position.set(-8.5, 11.5, 13.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 6; sun.shadow.camera.far = 34;
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
    sun.map = texture(panes());
    this.sun = sun;
    this.sky = new THREE.HemisphereLight('#ffe2ba', '#3a1c0c', 0.85);
    // A soft light over the reader's shoulder, only while a book is open.
    this.lamp = new THREE.PointLight('#fff0dc', 0, 0, 1.6);
    scene.add(sun, sun.target, this.sky, this.lamp);
  }

  // ---- Shelving ----

  /** Puts books in rows no wider than `inside`. Returns null when they need more rows. */
  fill(list, inside, rows) {
    const lines = [[]];
    let used = 0;
    for (const book of list) {
      const t = book.look.thickness + GAP;
      if (used + t > inside - 0.06) {
        if (lines.length === rows) return null;
        lines.push([]); used = 0;
      }
      lines.at(-1).push(book); used += t;
    }
    return lines;
  }

  arranged(order = this.order) {
    return [...this.books.values()].sort((a, b) => ARRANGE[order](a.data, b.data));
  }

  /** The number of rows and the width that make the books as large as the window allows. */
  plan() {
    const { aspect } = this;
    const wide = aspect > 1.05;
    this.margin = wide ? 2.95 : 0.3;
    const pile = Math.min(wide ? PILE : 3, Math.max(0, this.books.size - 3));
    const orders = Object.keys(ARRANGE).map((name) => this.arranged(name).slice(pile));
    let best;
    for (let rows = 1; rows <= 12; rows += 1) {
      let low = wide ? 4.6 : 3.9, high = 60;
      while (high - low > 0.05) {
        const middle = (low + high) / 2;
        if (orders.every((list) => this.fill(list, middle, rows))) high = middle; else low = middle;
      }
      const w = high + 0.68 + 0.5 + this.margin * 2;
      const h = 1.01 + rows * (ROW + SHELF) + 1.24 + (wide ? 1.5 : 1.9);
      const size = Math.min(aspect / w, 1 / h);
      if (!best || size > best.size) best = { rows, inside: high, size };
    }
    return { ...best, wide, pile };
  }

  furnish() {
    const { materials: m, scene } = this;
    this.candle = makeCandle(m);
    this.globe = makeGlobe(m);
    this.quill = makeQuill(m);
    this.letter = makeLetter(m);
    this.candle.group.traverse((o) => { o.userData.prop = 'candle'; });
    this.globe.group.traverse((o) => { o.userData.prop = 'globe'; });
    this.letter.group.traverse((o) => { o.userData.prop = 'letter'; });
    // Darkens the room behind the letter while it is read.
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: '#0c0501', transparent: true, depthWrite: false }));
    this.veil.visible = false;
    this.wall = makeWall(this.renderer, 46, 24);
    this.wall.position.set(0, 7.5, -9);
    this.dust = motes();
    scene.add(this.candle.group, this.globe.group, this.quill.group, this.letter.group, this.veil, this.wall, this.dust);
  }

  /** Builds the desk for the window and gives each book its place. */
  arrangeRoom({ rebuild = false } = {}) {
    const plan = this.plan();
    const old = this.layout;
    if (rebuild || !old || old.rows !== plan.rows || Math.abs(old.inside - plan.inside) > 0.02 || old.wide !== plan.wide) {
      if (this.desk) { this.scene.remove(this.desk.group); this.desk.group.traverse((o) => o.geometry?.dispose()); }
      this.desk = makeDesk(this.materials, this.art, {
        inside: plan.inside, rows: plan.rows, rowHeight: ROW, owner: this.owner, deskWidth: plan.inside + 0.7 + Math.max(this.margin, 1.2) * 2 + 3,
      });
      this.scene.add(this.desk.group);
      this.place(plan);
    }
    this.layout = plan;
    this.slots();
    this.frame();
    this.renderer.shadowMap.needsUpdate = true;
  }

  place({ inside, wide }) {
    const side = inside / 2 + 0.34;
    const put = (thing, x, y, z, turn = 0, scale = 1) => { thing.position.set(x, y, z); thing.rotation.y = turn; thing.scale.setScalar(scale); };
    this.globe.group.visible = this.quill.group.visible = wide;
    this.shapeLetter();
    if (wide) {
      put(this.candle.group, side + 0.72, 0, 1.55);
      put(this.globe.group, side + 2.05, 0, -0.35, -0.5, 0.92);
      put(this.quill.group, -side - 0.72, 0, 0.75, 0.1);
      this.letterSpot = { at: v(3.05, 0.008, 3.0), turn: turnedBy(UP, -0.32, new THREE.Quaternion()) };
    } else {
      put(this.candle.group, side - 0.35, 0, 3.0, 0, 0.72);
      this.letterSpot = { at: v(0.92, 0.008, 3.35), turn: turnedBy(UP, -0.2, new THREE.Quaternion()) };
    }
    this.poseLetter();
    this.sun.target.position.set(0.4, this.desk.height * 0.36, 0.6);
    this.sun.position.set(-8.5, this.desk.height * 0.62 + 6.5, 13.5);
  }

  slots() {
    const { inside, rows, wide, pile } = this.layout;
    const list = this.arranged();
    // On the desk: the first few, lying in a pile with the first on top.
    const lying = list.slice(0, pile);
    const x0 = wide ? -(inside / 2 + 0.34 + 1.62) : -(inside / 2) + 1.15;
    let y = 0.01;
    for (const book of [...lying].reverse()) {
      const { thickness: t } = book.look;
      const sway = chance(book.data, 'sway') - 0.5;
      book.slot = {
        position: v(x0 + sway * 0.22, y + t / 2, (wide ? 2.5 : 3.6) + sway * 0.16),
        rotation: turnedBy(UP, sway * 0.2 + (wide ? 0.1 : 0.04), LYING), out: v(0.1, 0, 0.42), lying: true,
      };
      y += t + 0.004;
    }
    this.pileTop = y;
    // On the shelves, from the top left as you would read them.
    const lines = this.fill(list.slice(pile), inside, rows) ?? [];
    lines.forEach((line, row) => {
      const level = this.desk.levels[rows - 1 - row];
      let x = -inside / 2 + 0.03;
      const spare = inside - 0.06 - line.reduce((n, b) => n + b.look.thickness + GAP, 0);
      line.forEach((book, i) => {
        const { thickness: t, height: h } = book.look;
        const last = i === line.length - 1;
        const angle = last && line.length > 1 && spare > h * Math.sin(LEAN) + 0.1 ? LEAN : 0;
        const back = -0.16 - chance(book.data, 'depth') * 0.1;
        // A leaning book rests its top corner on its neighbour.
        const px = angle ? x + h * Math.sin(angle) + (t / 2) * Math.cos(angle) - (h / 2) * Math.sin(angle) : x + t / 2;
        const py = level + (h / 2) * Math.cos(angle) + (t / 2) * Math.sin(angle);
        book.slot = { position: v(px, py, back), rotation: turnedBy(OUT, angle, STANDING), out: v(0, 0.05, 0.8), lying: false };
        x += t + GAP;
      });
    });
  }

  settle(book) {
    book.group.position.copy(book.slot.position);
    book.group.quaternion.copy(book.slot.rotation);
  }

  setBooks(list) {
    const wanted = new Map(list.map((data) => [data.name, data]));
    const fresh = [];
    for (const [name, book] of this.books) if (!wanted.has(name)) { book.dispose(); this.books.delete(name); }
    for (const [name, data] of wanted) {
      const old = this.books.get(name);
      if (old) { old.data = data; continue; }
      const book = new Book(data, this.art, this.materials);
      book.pull = 0;
      this.books.set(name, book);
      this.scene.add(book.group);
      fresh.push(book);
    }
    const first = !this.layout;
    this.arrangeRoom();
    if (first || this.still) for (const book of this.books.values()) this.settle(book);
    else {
      for (const book of fresh) { book.group.position.set(book.slot.position.x, book.slot.position.y + 1, 9); book.group.quaternion.copy(book.slot.rotation); }
      this.reshelve();
    }
  }

  /** Every book flies to its place. */
  reshelve() {
    const list = this.arranged();
    if (this.still) { list.forEach((b) => this.settle(b)); this.renderer.shadowMap.needsUpdate = true; return Promise.resolve(); }
    this.moving = true;
    return Promise.all(list.map((book, i) => {
      if (book === this.reading) return null;
      const from = book.group.position.clone(), turn = book.group.quaternion.clone();
      const { position, rotation } = book.slot;
      const far = Math.min(1, from.distanceTo(position) / 5);
      if (far < 0.01) { this.settle(book); return null; }
      return this.tween(620 + 420 * far, (t) => {
        if (book === this.reading) return; // somebody took it out on the way
        const s = smoother(t);
        book.group.position.lerpVectors(from, position, s);
        book.group.position.z += Math.sin(Math.PI * t) * (0.7 + 1.3 * far + 0.5 * chance(book.data, 'arc'));
        book.group.quaternion.slerpQuaternions(turn, rotation, s);
      }, i * 16);
    })).then(() => { this.moving = false; });
  }

  arrange(order) {
    this.order = order;
    this.raise(null);
    this.slots();
    return this.reshelve();
  }

  // ---- Camera ----

  resize(width, height, ratio) {
    this.width = width; this.height = height;
    this.aspect = width / height;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    if (this.books.size) {
      this.arrangeRoom();
      for (const book of this.books.values()) if (book !== this.reading) this.settle(book);
      if (this.reading) this.lay(this.reading, 1);
      this.shapeLetter();
      this.poseLetter();
    }
  }

  /** Steps back until the desk fits, leaving the lower edge free for the controls. */
  frame() {
    const { inside, wide } = this.layout;
    const side = inside / 2 + 0.34 + 0.25 + this.margin, high = this.desk.height + 0.04;
    const corners = [v(-side, high, 0.4), v(side, high, 0.4), v(-side, -0.1, 2.6), v(side, -0.1, 2.6), v(0, 0, wide ? 3.7 : 4.6)];
    const pitch = wide ? 0.13 : 0.19;
    const eye = new THREE.PerspectiveCamera(FOV, this.aspect, 0.5, 200);
    const spot = v(0, high / 2, 0);
    let away = 20;
    const foot = Math.min(0.24, (this.controls ?? (wide ? 84 : 118)) / this.height) * 2; // the controls' share of the height
    for (let i = 0; i < 24; i += 1) {
      eye.position.set(0, spot.y + Math.sin(pitch) * away, Math.cos(pitch) * away);
      eye.lookAt(spot);
      eye.updateMatrixWorld();
      const seen = corners.map((c) => c.clone().project(eye));
      const top = Math.max(...seen.map((s) => s.y)), low = Math.min(...seen.map((s) => s.y)), wideBy = Math.max(...seen.map((s) => Math.abs(s.x)));
      const roof = 0.975, floor = -1 + foot;
      spot.y += ((top + low) / 2 - (roof + floor) / 2) * away * Math.tan((FOV / 2) * (Math.PI / 180));
      away *= 1 + (Math.max((top - low) / (roof - floor), wideBy) - 1) * 0.7;
    }
    this.home.position.set(0, spot.y + Math.sin(pitch) * away, Math.cos(pitch) * away);
    this.home.target.copy(spot);
    eye.position.copy(this.home.position); eye.lookAt(spot);
    this.home.rotation = eye.quaternion.clone();
    this.home.away = away;
  }

  /** Where the camera hangs over an open book, square to its pages. */
  over(book) {
    const { width: w, height: h, thickness: t } = book.look;
    this.single = this.aspect < 1.12;
    const tan = Math.tan((FOV / 2) * (Math.PI / 180));
    const bar = 74 / this.height; // room for the controls under the book
    const high = (h + 0.3) / (1 - bar);
    const wide = this.single ? w + 0.16 : 2 * w + 0.5;
    const away = Math.max(high / 2 / tan, wide / 2 / tan / this.aspect);
    const at = this.bookSpot(book);
    const seen = away * tan * 2;
    return v(this.single ? w / 2 - 0.01 : 0, at.y + away, at.z + (seen * bar) / 2);
  }

  bookSpot(book) {
    const lift = this.layout.wide ? 0 : this.pileTop + 0.2;
    return v(0, lift + book.look.thickness / 2 + 0.012, 2.6);
  }

  /** Lays the book on the desk, open by the given amount, with its fold in the middle. */
  lay(book, amount) {
    const spot = this.bookSpot(book);
    book.open(amount);
    book.group.position.set(spot.x - (book.look.width / 2) * (1 - smooth(amount)), spot.y, spot.z);
    book.group.quaternion.copy(READING);
  }

  /** The two open pages in window pixels, for the text that lies on them. */
  pages() {
    const book = this.reading;
    const eye = this.camera.clone();
    eye.position.copy(this.over(book)); eye.quaternion.copy(LOOK_DOWN); eye.updateMatrixWorld();
    const spot = this.bookSpot(book);
    const at = (x, y) => {
      const p = v(spot.x + x, spot.y + 0.02, spot.z - y).project(eye);
      return [((p.x + 1) / 2) * this.width, ((1 - p.y) / 2) * this.height];
    };
    const [left, top] = at(-book.pageWidth, book.pageHeight / 2);
    const [middle] = at(0, 0);
    const [right, bottom] = at(book.pageWidth, -book.pageHeight / 2);
    return { left, middle, right, top, bottom, single: this.single };
  }

  // ---- Movement ----

  tween(ms, step, delay = 0) {
    return new Promise((done) => {
      if (this.still) { step(1); this.renderer.shadowMap.needsUpdate = true; done(); return; }
      step(0);
      this.tweens.add({ at: -delay, ms, step, done });
    });
  }

  raise(name) {
    this.raised = name ? this.books.get(name) ?? null : null;
  }

  async openBook(name) {
    const book = this.books.get(name);
    if (!book || this.reading) return false;
    this.reading = book;
    this.raise(null);
    book.dressCover();
    const from = book.group.position.clone(), turn = book.group.quaternion.clone();
    const spot = this.bookSpot(book);
    const closed = v(spot.x - book.look.width / 2, spot.y, spot.z);
    const out = from.clone().add(v(0, book.slot.lying ? 1.1 : 0.1, book.slot.lying ? 0.5 : 1.9));
    const above = v(closed.x * 0.6, Math.max(out.y, spot.y) + 1.2, 3.4);
    const path = new THREE.CatmullRomCurve3([from, out, above, closed], false, 'centripetal');
    for (const leaf of this.leaves) { leaf.size(book.pageWidth, book.pageHeight); book.group.add(leaf.mesh); }
    this.pullBack = book.pull; book.pull = 0;
    this.camera.updateMatrixWorld();

    await this.tween(2500, (t) => {
      const fly = smooth(part(t, 0, 0.56));
      const open = part(t, 0.5, 0.92);
      if (open === 0) {
        book.open(0);
        book.group.position.copy(path.getPoint(fly));
        book.group.quaternion.slerpQuaternions(turn, READING, smooth(part(t, 0.14, 0.52)));
      } else this.lay(book, open);
      this.view = smoother(part(t, 0.1, 0.66));
      // Loose leaves follow the cover over.
      this.leaves.forEach((leaf, i) => {
        const way = part(t, 0.62 + i * 0.055, 0.88 + i * 0.055);
        leaf.mesh.visible = way > 0 && way < 1;
        if (leaf.mesh.visible) leaf.turn(way, 0.014 + i * 0.004);
      });
    });
    this.lay(book, 1);
    this.view = 1;
    return true;
  }

  /** Turns one leaf. `half` runs when it stands upright and hides neither page. */
  async turnLeaf(forward, half) {
    const leaf = this.leaves[0];
    if (this.still) { half(); return; }
    let told = false;
    leaf.mesh.visible = true;
    await this.tween(760, (t) => {
      const way = forward ? t : 1 - t;
      leaf.turn(smooth(way), 0.014);
      if (!told && t >= 0.5) { told = true; half(); }
    });
    leaf.mesh.visible = false;
  }

  async closeBook() {
    const book = this.reading;
    if (!book) return;
    const { position, rotation } = book.slot;
    const spot = this.bookSpot(book);
    const closed = v(spot.x - book.look.width / 2, spot.y, spot.z);
    const out = position.clone().add(v(0, book.slot.lying ? 1 : 0.1, book.slot.lying ? 0.4 : 1.8));
    const above = v(closed.x * 0.6, Math.max(out.y, spot.y) + 0.9, 3.4);
    const path = new THREE.CatmullRomCurve3([closed, above, out, position.clone()], false, 'centripetal');
    await this.tween(1700, (t) => {
      const shut = part(t, 0, 0.4);
      if (shut < 1) this.lay(book, 1 - shut);
      else {
        book.open(0);
        book.group.position.copy(path.getPoint(smooth(part(t, 0.38, 1))));
        book.group.quaternion.slerpQuaternions(READING, rotation, smooth(part(t, 0.44, 0.86)));
      }
      this.view = 1 - smoother(part(t, 0.16, 0.86));
    });
    book.open(0);
    this.settle(book);
    this.view = 0;
    for (const leaf of this.leaves) leaf.mesh.removeFromParent();
    this.reading = null;
  }

  // ---- The letter ----

  /** Gives the open letter the shape of the window: narrow on a phone, wide on a phone held sideways. */
  shapeLetter() {
    const room = (this.letter.high * this.width) / (this.height - CONTROLS);
    this.letter.shape(Math.max(0, Math.min(this.height < 600 ? 0.7 : 0.4, room / 2 - 0.78)));
  }

  /** Where the open letter hangs in front of the eye, as far away as fills the window but for the controls. */
  letterHeld() {
    const { wide, high, centre } = this.letter;
    const tan = Math.tan((FOV / 2) * (Math.PI / 180)), bar = CONTROLS / this.height;
    const away = Math.max((high + 0.1) / 2 / tan / (1 - bar), (wide + 0.06) / 2 / tan / this.aspect);
    const { position, rotation } = this.home;
    const at = (y) => v(0, y + away * tan * bar, -away).applyQuaternion(rotation).add(position);
    return { at: at(-centre), folded: at(0), turn: rotation.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), Math.PI / 2)), away };
  }

  /** Puts the letter where it belongs, on the desk or in the hand. */
  poseLetter() {
    const { group } = this.letter;
    if (this.held) { const { at, turn } = this.letterHeld(); group.position.copy(at); group.quaternion.copy(turn); return; }
    const { at, turn } = this.letterSpot;
    group.position.copy(at).add(v(0, 0.16 * this.lift, 0.05 * this.lift));
    group.quaternion.copy(turnedBy(v(1, 0, 0), 0.2 * this.lift, turn));
  }

  /** Lifts the letter off the desk, breaks the seal and unfolds the sheet. */
  async openLetter() {
    const { letter, letterSpot: spot } = this;
    const { group } = letter;
    const from = group.position.clone(), start = group.quaternion.clone();
    const crisp = this.broken ? 1 : 0;
    this.pointer.set(0, 0, 0);
    await this.tween(this.broken ? 2300 : 2900, (t) => {
      const { at, folded, turn } = this.letterHeld();
      const fly = smooth(part(t, 0, 0.42)), wide = smooth(part(t, 0.56, 0.98));
      const goal = folded.clone().lerp(at, wide);
      const bend = spot.at.clone().lerp(goal, 0.4).add(v(0, 1.3, 0));
      group.position.copy(from.clone().lerp(bend, fly).lerp(bend.clone().lerp(goal, fly), fly));
      group.quaternion.slerpQuaternions(start, turn, smooth(part(t, 0.04, 0.4)));
      if (!crisp) {
        // The wax gives way with a jerk.
        const strain = part(t, 0.42, 0.5);
        if (strain > 0 && strain < 1) group.position.add(v(0.012 * Math.sin(strain * 40) * strain, 0, 0));
        letter.snap(part(t, 0.5, 0.74));
      }
      letter.fold(...[[0.52, 0.8], [0.62, 0.88], [0.74, 1]].map((when, i) => 1 - (1 - CREASED[i]) * smoother(part(t, ...when))));
      this.held = smooth(part(t, 0.05, 0.5));
    });
    this.broken = true;
    this.held = 1;
  }

  async closeLetter() {
    const { letter } = this;
    const { group } = letter;
    this.lift = 0;
    await this.tween(1500, (t) => {
      const { at, folded, turn } = this.letterHeld(), { letterSpot: spot } = this;
      const fly = smooth(part(t, 0.42, 1));
      letter.fold(...[[0.24, 0.6], [0.12, 0.48], [0, 0.32]].map((when, i) => CREASED[i] + (1 - CREASED[i]) * smoother(part(t, ...when))));
      const goal = at.clone().lerp(folded, smooth(part(t, 0, 0.5)));
      const bend = spot.at.clone().lerp(goal, 0.4).add(v(0, 1.3, 0));
      group.position.copy(goal.clone().lerp(bend, fly).lerp(bend.clone().lerp(spot.at, fly), fly));
      group.quaternion.slerpQuaternions(turn, spot.turn, smooth(part(t, 0.46, 0.94)));
      this.held = 1 - smooth(part(t, 0.45, 0.95));
    });
    this.held = 0;
    this.poseLetter();
  }

  /** The open letter in window pixels, for the words that stand on it. */
  letterPage() {
    const { wide, high } = this.letter, { away } = this.letterHeld();
    const unit = this.height / 2 / Math.tan((FOV / 2) * (Math.PI / 180)) / away, bar = CONTROLS / this.height;
    const middle = (this.height * (1 - bar)) / 2;
    return { left: this.width / 2 - (wide / 2) * unit, width: wide * unit, top: middle - (high / 2) * unit, height: high * unit };
  }

  // ---- Things to play with ----

  toggleCandle() {
    this.candleOn = !(this.candleOn ?? true);
    if (!this.candleOn) this.smokeAge = 0;
    if (this.still) this.lit = this.candleOn ? 1 : 0;
    return this.candleOn;
  }

  spinGlobe(push = 5) { this.spin = Math.min(14, (this.spin ?? 0) + push); }

  /** What is under a point of the window: a book, a prop or nothing. */
  pick(x, y) {
    if (this.view > 0) return null;
    this.caster ??= new THREE.Raycaster();
    this.caster.setFromCamera(new THREE.Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera);
    const targets = [...this.books.values()].map((b) => b.target);
    for (const prop of [this.candle.group, this.globe.group, this.letter.group]) if (prop.visible) targets.push(prop);
    const [hit] = this.caster.intersectObjects(targets, true).filter((h) => !h.object.isSprite);
    if (!hit) return null;
    const { book, prop } = hit.object.userData;
    return book ? { book: book.data.name } : { prop };
  }

  /** The middle of a book's top edge in window pixels, for its label. */
  above(name) {
    const book = this.books.get(name);
    if (!book) return null;
    const { height, thickness } = book.look;
    const p = book.slot.lying ? v(-0.04, 0, thickness / 2) : v(-0.04, height / 2, 0);
    book.group.updateMatrixWorld();
    p.applyMatrix4(book.group.matrixWorld).project(this.camera);
    return [((p.x + 1) / 2) * this.width, ((1 - p.y) / 2) * this.height];
  }

  /** The top of the letter in window pixels, for its label. */
  aboveLetter() {
    const p = v(0, 0.05, -0.5).applyMatrix4(this.letter.group.matrixWorld).project(this.camera);
    return [((p.x + 1) / 2) * this.width, ((1 - p.y) / 2) * this.height];
  }

  // ---- Each frame ----

  tick(seconds) {
    const dt = Math.min(seconds, 0.05);
    this.clock += dt;
    const shadows = this.tweens.size > 0;
    // Movements keep to the clock even when a slow machine skips frames.
    const passed = Math.min(seconds, 0.4) * 1000;
    for (const tween of this.tweens) {
      tween.at += passed;
      if (tween.at < 0) continue;
      const t = Math.min(1, tween.at / tween.ms);
      tween.step(t);
      if (t === 1) { this.tweens.delete(tween); tween.done(); }
    }
    let nudged = false;
    if (!this.moving) {
      for (const book of this.books.values()) {
        if (book === this.reading) continue;
        const goal = book === this.raised ? 1 : 0;
        if (Math.abs(goal - book.pull) < 0.001) { if (book.pull !== goal) { book.pull = goal; this.pullOut(book); nudged = true; } continue; }
        book.pull = this.still ? goal : book.pull + (goal - book.pull) * (1 - Math.exp(-dt * 13));
        this.pullOut(book);
        nudged = true;
      }
    }

    const lift = this.pointedAt && !this.held ? 1 : 0;
    if (Math.abs(lift - this.lift) > 0.002 && !this.held) {
      this.lift = this.still ? lift : this.lift + (lift - this.lift) * (1 - Math.exp(-dt * 11));
      this.poseLetter();
      nudged = true;
    }

    // Camera
    const ease = 1 - Math.exp(-dt * 3.2);
    this.drift.lerp(this.still ? v(0, 0, 0) : this.pointer, ease);
    const { camera, home } = this;
    const eye = home.position.clone().add(v(this.drift.x * home.away * 0.045, this.drift.y * home.away * 0.02, 0));
    const look = new THREE.PerspectiveCamera();
    look.position.copy(eye); look.lookAt(home.target);
    if (this.view > 0 && this.reading) {
      const over = this.over(this.reading), k = this.view;
      const bend = v(0, Math.max(eye.y, over.y) + 0.8, Math.min(eye.z, 9));
      const a = eye.clone().lerp(bend, k), b = bend.clone().lerp(over, k);
      camera.position.copy(a.lerp(b, k));
      // Look at the book all the way, while "up" tips over to the top of its pages.
      camera.up.set(0, 1 - k, -k).normalize();
      const { group, look: { width } } = this.reading;
      const book = v(width / 2, 0, 0).applyQuaternion(group.quaternion).add(group.position);
      const aim = book.lerp(v(over.x, this.bookSpot(this.reading).y, over.z), smooth(part(k, 0.55, 1)));
      camera.lookAt(home.target.clone().lerp(aim, smooth(Math.min(1, k * 1.5))));
      camera.up.set(0, 1, 0);
      if (k === 1) camera.quaternion.copy(LOOK_DOWN);
    } else { camera.position.copy(eye); camera.quaternion.copy(look.quaternion); }

    // Candle: the flame leans and dips, never at a steady beat.
    const T = this.clock;
    this.lit += ((this.candleOn ?? true ? 1 : 0) - this.lit) * (1 - Math.exp(-dt * 7));
    const flick = this.still ? 1 : 0.9 + 0.06 * Math.sin(T * 11.3) * Math.sin(T * 3.1) + 0.05 * Math.sin(T * 23.7 + 2 * Math.sin(T * 1.7)) + 0.04 * Math.sin(T * 1.3);
    const { flame, glow, light, smoke, group } = this.candle;
    flame.visible = glow.visible = this.lit > 0.02;
    flame.scale.set(0.92 + 0.08 * flick, this.lit * (0.72 + 0.34 * flick), 1);
    flame.rotation.set(0, Math.atan2(camera.position.x - group.position.x, camera.position.z - group.position.z), this.still ? 0 : 0.05 * Math.sin(T * 2.1) + 0.03 * Math.sin(T * 5.3));
    glow.material.opacity = this.lit * flick * (1 - 0.7 * Math.max(this.view, this.held));
    light.intensity = 30 * this.lit * flick;
    if (this.smokeAge !== undefined && this.smokeAge < 3.2) {
      this.smokeAge += dt;
      const a = this.smokeAge / 3.2;
      smoke.position.set(Math.sin(a * 7) * 0.12 * a, 2.9 + a * 2.1, 0);
      smoke.scale.set(0.16 + a * 0.6, 0.5 + a * 1.5, 1);
      smoke.material.opacity = 0.5 * Math.sin(Math.PI * Math.min(1, a * 1.02));
    }
    this.lamp.intensity = 13 * this.view + 33 * this.held;
    this.sun.intensity = 1500 - 850 * this.view - 1150 * this.held;
    this.veil.visible = this.held > 0;
    if (this.held) {
      this.lamp.position.copy(v(-1.3, 1.6, 0.4).applyQuaternion(home.rotation).add(home.position));
      this.veil.material.opacity = 0.74 * this.held;
      this.veil.quaternion.copy(home.rotation);
      this.veil.position.copy(v(0, 0, -this.letterHeld().away - 1.7).applyQuaternion(home.rotation).add(home.position));
    }
    if (this.reading) this.lamp.position.set(-1.6, this.bookSpot(this.reading).y + 4.2, 4.2);

    if (this.spin) {
      this.globe.ball.rotation.y += this.spin * dt;
      this.spin *= Math.exp(-dt * 0.75);
      if (this.spin < 0.02) this.spin = 0;
    }
    this.dust.visible = this.view === 0;
    if (!this.still) this.dust.drift(T);
    if (shadows || nudged) this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, camera);
  }

  pullOut(book) {
    this.settle(book);
    const { out, rotation, lying } = book.slot;
    book.group.position.addScaledVector(out, book.pull);
    if (!lying) book.group.quaternion.copy(turnedBy(v(1, 0, 0), 0.09 * book.pull, rotation));
  }

  /** True when nothing moves except the flame and the dust. */
  get calm() { return !this.tweens.size && !this.spin && this.pointer.distanceTo(this.drift) < 0.01; }
}

/** What brass and gold reflect: a dark room, a tall window and a candle. */
export function candlelight(renderer) {
  const room = new THREE.Scene();
  const glow = (colour, power, w, h, x, y, z) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), side: THREE.DoubleSide }));
    panel.position.set(x, y, z); panel.lookAt(0, 0, 0); room.add(panel);
  };
  room.add(new THREE.Mesh(new THREE.BoxGeometry(40, 24, 40), new THREE.MeshBasicMaterial({ color: '#2a1709', side: THREE.BackSide })));
  glow('#ffd79a', 9, 7, 12, -16, 5, 9);
  glow('#ff9a48', 7, 3, 3, 12, 1, 10);
  glow('#f3cfa0', 1.6, 26, 8, 0, 11, 6);
  const maker = new THREE.PMREMGenerator(renderer);
  const { texture: map } = maker.fromScene(room, 0.03);
  maker.dispose();
  return map;
}

/** The sun through the panes of a tall window. */
function panes() {
  const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 });
  const g = c.getContext('2d');
  g.fillStyle = '#4a4038'; g.fillRect(0, 0, 512, 512);
  g.filter = 'blur(9px)';
  g.fillStyle = '#fff';
  for (let x = 0; x < 4; x += 1) for (let y = 0; y < 5; y += 1) g.fillRect(24 + x * 118, 14 + y * 98, 104, 86);
  return c;
}

/** Dust that shows in the sunlight. */
function motes() {
  const count = 150;
  const start = new Float32Array(count * 3);
  let seed = 99;
  const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < count; i += 1) start.set([(next() - 0.5) * 20, next() * 9, 1 + next() * 7], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(start.slice(), 3));
  const c = Object.assign(document.createElement('canvas'), { width: 32, height: 32 });
  const x = c.getContext('2d');
  const f = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  f.addColorStop(0, 'rgba(255,226,170,1)'); f.addColorStop(1, 'rgba(255,226,170,0)');
  x.fillStyle = f; x.fillRect(0, 0, 32, 32);
  const dust = new THREE.Points(g, new THREE.PointsMaterial({ map: texture(c), size: 0.05, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  dust.frustumCulled = false;
  dust.drift = (t) => {
    const p = g.attributes.position;
    for (let i = 0; i < count; i += 1) {
      const [a, b, d] = [start[i * 3], start[i * 3 + 1], start[i * 3 + 2]];
      p.setXYZ(i, a + Math.sin(t * 0.13 + i) * 0.7, ((b + t * 0.05 * (1 + (i % 3))) % 9), d + Math.cos(t * 0.11 + i * 2) * 0.5);
    }
    p.needsUpdate = true;
  };
  return dust;
}
