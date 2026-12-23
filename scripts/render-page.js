// Runs inside Chrome for scripts/render.mjs and draws the profile's pictures
// with the same code as the library itself.
import * as THREE from '../docs/js/three.module.min.js';
import { Library, LYING, candlelight } from '../docs/js/library.js';
import { Book } from '../docs/js/book.js';
import { binding, chance } from '../docs/js/shelf.js';
import { loadArt, makeMaterials } from '../docs/js/materials.js';

const art = await loadArt();
const faces = await Promise.all(['40px "IM Fell Double Pica"', '20px "IM Fell English"', 'italic 20px "IM Fell English"'].map((f) => document.fonts.load(f)));
if (faces.some((found) => !found.length)) throw new Error('The typeface did not load');
const { owner, books } = await fetch('../docs/catalogue.json').then((answer) => answer.json());

const picture = (canvas, type, quality) => canvas.toDataURL(type, quality).split(',')[1];

/** The whole desk, at the given size. */
window.drawRoom = (width, height, type = 'image/webp', quality = 0.84) => {
  const canvas = document.createElement('canvas');
  const library = new Library(canvas, art, { owner, still: true });
  library.controls = 0;
  library.resize(width, height, 1);
  library.setBooks(books);
  library.tick(0.016);
  const data = picture(canvas, type, quality);
  library.renderer.dispose();
  library.renderer.forceContextLoss();
  return data;
};

/** One book on its side, cut out, with a long spine so its name reads easily. */
let stage;
window.drawBook = (name, width, height) => {
  stage ??= makeStage();
  const { scene, camera, renderer, materials } = stage;
  const data = books.find((book) => book.name === name);
  const length = 6.1 + 0.5 * chance(data, 'length');
  const look = { ...binding(data), thickness: 0.72, height: length, width: 1.9, bands: [0.075, 0.145, 0.805, 0.875], lying: true };
  const book = new Book(data, art, materials, look);
  book.dressCover();
  book.group.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (chance(data, 'turn') - 0.5) * 0.02).multiply(LYING);
  book.group.position.set((chance(data, 'aside') - 0.5) * 0.16, look.thickness / 2, 0);
  scene.add(book.group);
  const half = 3.52;
  Object.assign(camera, { left: -half, right: half, top: (half * height) / width, bottom: (-half * height) / width });
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  renderer.render(scene, camera);
  const result = picture(renderer.domElement, 'image/webp', 0.86);
  book.dispose();
  return result;
};

function makeStage() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  scene.environment = candlelight(renderer);
  scene.environmentIntensity = 0.8;
  const sun = new THREE.DirectionalLight('#ffe4bb', 3.4);
  sun.position.set(-4, 6, 7);
  scene.add(sun, new THREE.HemisphereLight('#ffe8c8', '#4a2814', 1.1));
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  camera.position.set(0, 2.1, 9);
  camera.lookAt(0, 0.41, -0.5);
  return { renderer, scene, camera, materials: makeMaterials(art) };
}

window.ready = true;
