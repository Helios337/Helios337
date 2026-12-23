// One leather book. It stands closed on the shelf and opens in the middle, so
// both halves lie level and the pages face straight up.
//
// Closed, in the book's own space: the spine is at x = 0, the pages run to
// x = width, y is up the spine, and the thickness is on z with the front cover
// at +z. The front half turns around the y axis to open.
import * as THREE from './three.module.min.js';
import { binding } from './shelf.js';
import { paintCover, paintSpine } from './binding.js';
import { texture } from './materials.js';

const BOARD = 0.045;
const SQUARE = 0.045; // how far the covers reach past the pages
const COLUMNS = 44;

const ease = (t) => t * t * (3 - 2 * t);

function spineGeometry({ thickness, height, bands }) {
  const across = 18, up = 150;
  const g = new THREE.PlaneGeometry(1, 1, across, up);
  const { position, uv } = g.attributes;
  const half = thickness / 2, bulge = 0.085 + thickness * 0.07;
  for (let i = 0; i < position.count; i += 1) {
    const u = uv.getX(i), v = uv.getY(i);
    const a = (u - 0.5) * 2;
    const down = 1 - v;
    let out = bulge * Math.sqrt(Math.max(0, 1 - a * a)) - 0.006;
    for (const band of bands) out += 0.034 * Math.exp(-(((down - band) * height) ** 2) / 0.0011) * (1 - a ** 6);
    out += 0.022 * (Math.exp(-(v * height) / 0.05) + Math.exp(-(down * height) / 0.05)) * (1 - a * a); // head and tail caps
    position.setXYZ(i, -out, (v - 0.5) * height, a * half);
  }
  // PlaneGeometry faces +z with u along +x. Here u runs along +z, so it faces -x.
  g.computeVertexNormals();
  return g;
}

/** How the open page rises from the fold and settles towards its edge. */
const swell = (x) => 0.045 * Math.exp(-(((x - 0.4) / 0.42) ** 2)) + 0.075 * (1 - Math.exp(-x / 0.07)) - 0.0181;

export class Book {
  constructor(data, art, materials, look = binding(data)) {
    this.data = data;
    this.art = art;
    this.materials = materials;
    this.look = look;
    this.group = new THREE.Group();
    this.group.name = data.name;
    this.opened = 0;
    this.build();
    this.dress();
  }

  build() {
    const { thickness: t, height: h, width: w } = this.look;
    const { materials: m } = this;
    this.pageWidth = w - SQUARE;
    this.pageHeight = h - SQUARE * 2;
    this.leather = new THREE.MeshStandardMaterial({ color: this.look.leather, bumpMap: m.leatherRelief, bumpScale: 0.6, roughness: 0.6 });
    this.spineSkin = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, bumpMap: m.leatherRelief, bumpScale: 0.4 });
    this.coverSkin = this.leather;

    this.spine = new THREE.Mesh(spineGeometry(this.look), this.spineSkin);
    this.front = this.half(1);
    this.back = this.half(-1);
    this.group.add(this.spine, this.front, this.back);
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });

    // One plain box that catches the pointer, larger than it looks.
    this.target = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h, t), new THREE.MeshBasicMaterial({ visible: false }));
    this.target.position.x = w / 2 - 0.06;
    this.target.userData.book = this;
    this.group.add(this.target);
  }

  half(side) {
    const { thickness: t, height: h, width: w } = this.look;
    const { materials: m, pageWidth: pw, pageHeight: ph } = this;
    const part = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, BOARD), [0, 1, 2, 3, 4, 5].map(() => this.leather));
    board.position.set(w / 2, 0, side * (t / 2 - BOARD / 2));
    const deep = t / 2 - BOARD;
    const [upright, level] = m.edges;
    const block = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, deep), [upright, upright, level, level, m.paper, m.paper]);
    block.position.set(pw / 2, 0, (side * deep) / 2);
    part.add(board, block);
    part.board = board;

    // The open page. It is flat inside the closed book and swells as it opens.
    const page = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph, COLUMNS, 1), m.page);
    page.geometry.translate(pw / 2, 0, 0);
    foldShade(page.geometry);
    page.visible = false;
    // The front half is turned over when open, so its page faces -z here.
    if (side > 0) page.geometry.index.array.reverse();
    page.rise = -side;
    part.page = page;
    part.add(page);
    return part;
  }

  /** Paints the spine. The covers wait until somebody takes the book out. */
  dress() {
    const { colour, shine } = paintSpine(this.data, this.art, this.look);
    this.spineSkin.map?.dispose();
    this.spineSkin.roughnessMap?.dispose();
    this.spineSkin.map = texture(colour);
    this.spineSkin.roughnessMap = this.spineSkin.metalnessMap = texture(shine, { colour: false });
    this.spineSkin.needsUpdate = true;
  }

  dressCover() {
    if (this.coverSkin !== this.leather) return;
    const { colour, shine } = paintCover(this.data, this.art);
    const mr = texture(shine, { colour: false });
    this.coverSkin = new THREE.MeshStandardMaterial({
      map: texture(colour), roughnessMap: mr, metalnessMap: mr, roughness: 1, metalness: 1, bumpMap: this.materials.leatherRelief, bumpScale: 0.45,
    });
    this.front.board.material[4] = this.coverSkin; // the +z face
  }

  /** 0 is closed, 1 is open flat. */
  open(amount) {
    this.opened = amount;
    const { thickness: t } = this.look;
    const turn = ease(amount);
    this.front.rotation.y = -Math.PI * turn;
    // The spine stays joined to both covers: it spans the gap between their edges.
    const half = (Math.PI / 2) * turn;
    this.spine.rotation.y = -half;
    this.spine.position.set(-(t / 4) * Math.sin(2 * half), 0, (t / 4) * (Math.cos(2 * half) - 1));
    this.spine.scale.z = Math.max(0.04, Math.cos(half));
    for (const side of [this.front, this.back]) {
      const { page, board } = side;
      page.visible = amount > 0.02;
      const { position } = page.geometry.attributes;
      const rise = Math.max(0, turn * 1.25 - 0.25);
      for (let i = 0; i < position.count; i += 1) position.setZ(i, page.rise * (0.004 + swell(position.getX(i)) * rise));
      position.needsUpdate = true;
      smooth(page.geometry);
      // The covers spread a little, so leather shows around the open pages.
      board.scale.set(1 + 0.05 * rise, 1 + 0.026 * rise, 1);
      board.position.x = (this.look.width / 2) * board.scale.x;
    }
  }

  dispose() {
    for (const skin of [this.spineSkin, this.coverSkin, this.leather]) {
      for (const map of [skin.map, skin.roughnessMap]) map?.dispose();
      skin.dispose();
    }
    this.group.traverse((o) => o.geometry?.dispose());
    this.group.removeFromParent();
  }
}

/** Darkens a page towards the fold, where light does not reach. */
function foldShade(geometry) {
  const { position } = geometry.attributes;
  const tone = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    const x = Math.abs(position.getX(i));
    const k = 1 - 0.6 * Math.exp(-x / 0.07) - 0.2 * Math.exp(-x / 0.26);
    tone.set([k, k * (0.94 + 0.06 * k), k * (0.86 + 0.14 * k)], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(tone, 3));
}

function smooth(geometry) {
  geometry.computeVertexNormals();
  geometry.attributes.normal.needsUpdate = true;
}

/** A single leaf that bends as it turns from the right page to the left. */
export class Leaf {
  constructor(material) {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, COLUMNS, 1), material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  size(width, height) { this.width = width; this.height = height; }

  /** 0 lies on the right page, 1 on the left. `lift` keeps leaves from touching. */
  turn(amount, lift = 0.012) {
    const { position } = this.mesh.geometry.attributes;
    const across = COLUMNS + 1, step = this.width / COLUMNS;
    let x = 0, z = 0;
    const angle = (u) => {
      // The free edge trails behind the fold, which gives the leaf its curl.
      const lag = 0.42 * Math.sin(Math.PI * amount);
      return Math.PI * ease(Math.min(1, Math.max(0, amount * (1 + lag) - lag * u * 0.9)));
    };
    for (let i = 0; i < across; i += 1) {
      const u = i / COLUMNS;
      if (i) { const a = angle(u); x += Math.cos(a) * step; z += Math.sin(a) * step; }
      const rest = Math.max(0, 1 - Math.sin(Math.PI * amount) * 1.4);
      const height = Math.max(z, 0) + swell(Math.abs(x)) * rest + lift;
      position.setXYZ(i, x, this.height / 2, height);
      position.setXYZ(i + across, x, -this.height / 2, height);
    }
    position.needsUpdate = true;
    smooth(this.mesh.geometry);
  }
}
