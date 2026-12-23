// Loads the textures and makes the materials that the desk and the books share.
import * as THREE from './three.module.min.js';

/** The same "random" numbers every time, so the room never changes between visits. */
let seed = 1756;
export const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

const NAMES = ['wood', 'wood-relief', 'leather-relief', 'leather-wear', 'paper', 'marble'];

export async function loadArt() {
  const images = await Promise.all(NAMES.map(async (name) => {
    const image = new Image();
    image.src = new URL(`../textures/${name}.webp`, import.meta.url).href;
    await image.decode();
    return image;
  }));
  const art = Object.fromEntries(NAMES.map((name, i) => [name, images[i]]));
  return { ...art, wear: art['leather-wear'] };
}

export function texture(source, { colour = true, repeat = false, sharp = 8 } = {}) {
  const map = source instanceof HTMLCanvasElement ? new THREE.CanvasTexture(source) : new THREE.Texture(source);
  if (colour) map.colorSpace = THREE.SRGBColorSpace;
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = sharp;
  map.needsUpdate = true;
  return map;
}

export function makeMaterials(art) {
  const woodMap = texture(art.wood, { repeat: true });
  const woodRelief = texture(art['wood-relief'], { colour: false, repeat: true });
  const leatherRelief = texture(art['leather-relief'], { colour: false, repeat: true });
  const wood = (tint, roughness = 0.62) => new THREE.MeshStandardMaterial({
    map: woodMap, bumpMap: woodRelief, bumpScale: 0.7, roughnessMap: woodRelief, color: tint, roughness, metalness: 0,
  });
  const paperMap = texture(art.paper);
  return {
    leatherRelief,
    walnut: wood('#ffffff', 0.72),
    darkWalnut: wood('#7d6a5e', 0.8),
    brass: new THREE.MeshStandardMaterial({ color: '#c99a45', metalness: 1, roughness: 0.32 }),
    oldBrass: new THREE.MeshStandardMaterial({ color: '#8f6a30', metalness: 1, roughness: 0.46 }),
    iron: new THREE.MeshStandardMaterial({ color: '#2a2725', metalness: 0.8, roughness: 0.5 }),
    wax: new THREE.MeshStandardMaterial({ color: '#efe0bd', roughness: 0.55, emissive: '#d98a35', emissiveIntensity: 0.16 }),
    paper: new THREE.MeshStandardMaterial({ map: paperMap, roughness: 0.95 }),
    page: new THREE.MeshStandardMaterial({ map: paperMap, roughness: 0.95, vertexColors: true }),
    leaf: new THREE.MeshStandardMaterial({ map: paperMap, roughness: 0.95, side: THREE.DoubleSide }),
    edges: ['v', 'h'].map((way) => new THREE.MeshStandardMaterial({ map: texture(pageEdges(way)), roughness: 0.95 })),
  };
}

/** The edges of a block of pages: hundreds of thin, uneven lines. */
function pageEdges(way) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let i = 0; i < 256; i += 1) {
    const tone = 150 + 62 * chance() - (chance() > 0.9 ? 60 : 0);
    g.fillStyle = `rgb(${tone + 22},${tone},${tone * 0.7})`;
    if (way === 'v') g.fillRect(i, 0, 1, 256); else g.fillRect(0, i, 256, 1);
  }
  g.globalAlpha = 0.16;
  for (let i = 0; i < 60; i += 1) { // the red sprinkling binders used
    g.fillStyle = '#8c2f1c';
    g.fillRect(chance() * 256, chance() * 256, 2 + chance() * 3, 2 + chance() * 3);
  }
  return c;
}

/**
 * Lays the wood grain at its real size on any shape, along one axis, so a long
 * shelf and a small drawer look cut from the same kind of tree.
 */
export function grain(geometry, along = 'x', scale = 5, shift = chance()) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (!g.attributes.normal || geometry.index) g.computeVertexNormals();
  const { position, normal } = g.attributes;
  const uv = new Float32Array(position.count * 2);
  const axis = { x: 0, y: 1, z: 2 };
  const main = axis[along];
  for (let i = 0; i < position.count; i += 3) {
    const n = [0, 1, 2].map((k) => Math.abs(normal.getComponent(i, k)));
    const face = n.indexOf(Math.max(...n));
    let u = main, v = [0, 1, 2].find((k) => k !== main && k !== face);
    if (face === main) [u, v] = [0, 1, 2].filter((k) => k !== face); // end grain
    for (let k = i; k < i + 3; k += 1) {
      uv[k * 2] = position.getComponent(k, u) / scale + shift;
      uv[k * 2 + 1] = position.getComponent(k, v) / scale + shift * 3.7;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
