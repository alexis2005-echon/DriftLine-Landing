// Shared 3D pieces: the drawing style (three flat shades, black ink), game cars and map relief.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, lerp } from './util.js';
export { THREE };

export const INK = 0x0b0b0c;
const steps = new THREE.DataTexture(new Uint8Array([70, 70, 70, 255, 165, 165, 165, 255, 255, 255, 255, 255]), 3, 1);
steps.minFilter = steps.magFilter = THREE.NearestFilter; steps.needsUpdate = true;
export const toon = (color, o) => new THREE.MeshToonMaterial({ color, gradientMap: steps, ...o });
export const flat = (color, o) => new THREE.MeshBasicMaterial({ color, ...o });
export const inkLine = new THREE.LineBasicMaterial({ color: INK });

const edges = new WeakMap();
export function ink(mesh, angle = 32) {
  let g = edges.get(mesh.geometry);
  if (!g) edges.set(mesh.geometry, g = new THREE.EdgesGeometry(mesh.geometry, angle));
  mesh.add(new THREE.LineSegments(g, inkLine));
  return mesh;
}

let dot;
export function glowMap() {
  if (dot) return dot;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, '#fff'); g.addColorStop(.25, '#ffffff8c'); g.addColorStop(.6, '#ffffff22'); g.addColorStop(1, '#fff0');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return dot = new THREE.CanvasTexture(c);
}

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// A game car from its .glb, loaded once: { root, wheels, paint }. make(material) redraws each material.
const gltf = new GLTFLoader(), cars = {};
export async function loadCar(name, make) {
  const file = name.toLowerCase();
  cars[file] ??= gltf.loadAsync(`assets/cars/${file}.glb`).then(g => g.scene);
  const root = (await cars[file]).clone(true), wheels = [], mats = {}, drop = [];
  root.traverse(o => {
    if (/^Wheel_[FR][LR]$/.test(o.name)) wheels.push(o);
    if (!o.isMesh) return;
    const n = o.material.name;
    if (/collision|badge/i.test(n)) { drop.push(o); return; }
    if (!mats[n]) { const m = o.material.clone(); m.vertexColors = false; mats[n] = make(m, n); }
    o.material = mats[n];
  });
  drop.forEach(o => o.removeFromParent());
  return { root, wheels, paint: Object.entries(mats).find(([n]) => n.startsWith('Paint_'))?.[1] };
}

// The relief of a game map, longest side = size, standing on y = 0. m holds the height grid from data/.
export function relief(m, size, base = .22) {
  const s = size / Math.max(m.w, m.h), W = m.w * s, H = m.h * s, z = Uint8Array.from(atob(m.z), c => c.charCodeAt(0));
  const ex = Math.min(2.2, Math.max(1, 260 / (m.hi - m.lo) * .35)), v = [], uv = [], ix = [];
  const y = i => base + z[i] / 255 * (m.hi - m.lo) * s * ex;
  for (let r = 0; r < m.gh; r++) for (let c = 0; c < m.gw; c++) {
    const u = c / (m.gw - 1), w = r / (m.gh - 1);
    v.push((u - .5) * W, y(r * m.gw + c), (w - .5) * H); uv.push(u, 1 - w);
    if (r && c) { const d = r * m.gw + c; ix.push(d, d - m.gw, d - m.gw - 1, d, d - m.gw - 1, d - 1); }
  }
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); top.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  top.setIndex(ix); top.computeVertexNormals();
  // side walls, so it reads as a cut block
  const sv = [], si = [];
  const edge = line => { const o = sv.length / 3; line.forEach((k, n) => { sv.push(v[k * 3], v[k * 3 + 1], v[k * 3 + 2], v[k * 3], 0, v[k * 3 + 2]); if (n) { const a = o + n * 2; si.push(a - 2, a - 1, a, a, a - 1, a + 1); } }); };
  const rows = [...Array(m.gh).keys()], cols = [...Array(m.gw).keys()];
  edge(cols); edge(cols.map(c => (m.gh - 1) * m.gw + c)); edge(rows.map(r => r * m.gw)); edge(rows.map(r => r * m.gw + m.gw - 1));
  const side = new THREE.BufferGeometry();
  side.setAttribute('position', new THREE.Float32BufferAttribute(sv, 3)); side.setIndex(si); side.computeVertexNormals();
  let peak = base;
  const at = (u, w) => {
    const c = clamp(u * (m.gw - 1), 0, m.gw - 1.001), r = clamp(w * (m.gh - 1), 0, m.gh - 1.001), a = c | 0, b = r | 0, p = c - a, q = r - b, i = b * m.gw + a;
    return new THREE.Vector3((u - .5) * W, lerp(lerp(y(i), y(i + 1), p), lerp(y(i + m.gw), y(i + m.gw + 1), p), q), (w - .5) * H);
  };
  for (let i = 0; i < z.length; i++) peak = Math.max(peak, y(i));
  return { top, side, at, W, H, s, peak, sea: base + (m.wl - m.lo) * s * ex };
}
