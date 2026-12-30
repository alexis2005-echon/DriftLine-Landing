// The table: every game map as a drawn model, each King's with his plate. Still parts are merged so the
// first screen stays light; a chosen map is swapped for its full-detail model.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE, INK, toon, flat, inkLine, ink, glowMap, canvasTexture, loadCar, relief } from './lib3d.js';
import { still, ptr, damp, clamp, lerp, ease, rng } from './util.js';

const SIDE = { dirt_rally: 0xb0623c, ironhook_port: 0x8c929b, city: 0x9c948c, midnight_bayline: 0x7d879c };
const SEASON = { Spring: ['#8fd06a', .22, ['#f3b6cd', '#eaa0bf', '#8fca66']], Summer: ['#ffffff', 0, null], Autumn: ['#c98f3a', .5, ['#e07a29', '#c4521f', '#e8b53b']], Winter: ['#f2f6fb', .86, ['#eef4fa', '#dfe9f2', '#6e8478']] };
const LEAF = { coastal: '#5fae4e', maple_switchbacks: '#dd6a26', suburban: '#6dbb58' };
const HOUSE = { suburban: ['#e8754f', '#f4e9d5', '#d9583f'], coastal: ['#ffffff', '#f3d9b0', '#ee7b54'], ironhook_port: ['#c94f3a', '#3a78b8', '#e3b23c'], prairie_junction: ['#b8402f', '#ffffff', '#c7b08a'] };
const PLAIN = ['#ffffff', '#dfe3ea', '#c9d0db'];
const UP = new THREE.Vector3(0, 1, 0), GONE = -60;

export async function createTable(app, data) {
  const { game } = app, CH = game.chapters, maps = data.maps, N = maps.length;
  const kingOf = maps.map(m => CH.findIndex(c => c.map === m.id));
  const index = Object.fromEntries(maps.map((m, i) => [m.id, i]));
  const kings = CH.map(c => index[c.map]), others = maps.map((_, i) => i).filter(i => kingOf[i] < 0);
  const loader = new THREE.TextureLoader();
  const picture = url => loader.loadAsync(url).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
  const [sheet] = await Promise.all([picture('assets/atlas.jpg'),
    ...['400 60px "Dela Gothic One"', '700 40px Overpass', '700 40px "Comic Neue"'].map(f => document.fonts.load(f).catch(() => { }))]);

  const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 200);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffe9a8, 1.5), sun = new THREE.DirectionalLight(0xffffff, 2.5);
  S.add(hemi, sun, sun.target);
  sun.castShadow = true; const res = matchMedia('(pointer:coarse)').matches ? 1024 : 2048;
  sun.shadow.mapSize.set(res, res); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02;
  sun.shadow.autoUpdate = false; // redrawn only when something has moved
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 120), new THREE.ShadowMaterial({ color: INK, opacity: .92 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);

  /* ---------- Materials ---------- */
  const tint = { uT: { value: new THREE.Color(1, 1, 1) }, uA: { value: 0 } };
  const offsets = () => ({ value: maps.map(() => new THREE.Vector3()) });
  const baseOff = offsets(), landOff = offsets(); // where each map sits; land drops away while its full model shows
  const colorLand = s => {
    Object.assign(s.uniforms, tint);
    s.fragmentShader = 'uniform vec3 uT;uniform float uA;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float wtr=smoothstep(.05,.2,diffuseColor.b-diffuseColor.r),lo=min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b)),rd=smoothstep(.66,.8,lo);
      diffuseColor.rgb=mix(diffuseColor.rgb,uT,uA*(1.-wtr)*(1.-rd));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.21,.24),rd);`);
  };
  const moved = (material, off, extra) => {
    material.onBeforeCompile = s => {
      s.uniforms.uOff = off;
      s.vertexShader = `attribute float mi;uniform vec3 uOff[${N}];\n` + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed+=uOff[int(mi+.5)];');
      extra?.(s);
    };
    material.customProgramCacheKey = () => extra ? 'moved-land' : 'moved';
    return material;
  };
  const stamp = (g, i, color) => {
    const n = g.attributes.position.count;
    g.setAttribute('mi', new THREE.BufferAttribute(new Float32Array(n).fill(i), 1));
    if (color !== undefined) { const c = new THREE.Color(color), a = new Float32Array(n * 3); for (let k = 0; k < n; k++) c.toArray(a, k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); }
    return g;
  };
  const merged = (list, material, off, cast) => {
    const mesh = new THREE.Mesh(mergeGeometries(list), material);
    mesh.castShadow = cast; mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.customDepthMaterial = moved(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), off);
    S.add(mesh); return mesh;
  };

  /* ---------- The maps ---------- */
  const solid = [], land = [], sides = [], lines = [], water = [], tags = [], rims = [], proxies = [];
  let solidCount = 0;
  const addSolid = g => { solid.push(g); solidCount += g.attributes.position.count; };
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const tagSheet = canvasTexture(600, 120 * Math.max(1, others.length), x => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, 600, x.canvas.height); x.fillStyle = '#17130a'; x.font = '700 66px Overpass, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    others.forEach((i, row) => x.fillText(maps[i].name, 300, row * 120 + 64, 570));
  });
  const sizeOf = m => Math.min(3, 2.3 * Math.max(m.w, m.h) / m.w);
  const models = maps.map((m, i) => {
    const L = relief(m, sizeOf(m)), { cols, rows } = data.atlas, uv = L.top.attributes.uv, col = i % cols, row = i / cols | 0, pad = .006;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (col + pad + uv.getX(k) * (1 - 2 * pad)) / cols, (rows - 1 - row + pad + uv.getY(k) * (1 - 2 * pad)) / rows);
    land.push(stamp(L.top, i));
    sides.push(stamp(L.side, i, SIDE[m.id] ?? 0x8a6a48));
    lines.push(stamp(new THREE.EdgesGeometry(L.side, 40), i));
    const rim = stamp(box(L.W + .46, .1, L.H + .46, 0, .05, 0), i, INK);
    rims[i] = [solidCount, rim.attributes.position.count]; addSolid(rim);
    addSolid(stamp(box(L.W + .3, .13, L.H + .3, 0, .07, 0), i, 0xffffff));
    if (m.lo < -1) water.push(stamp(box(L.W * .998, .02, L.H * .998, 0, L.sea - .008, 0), i));
    const row2 = others.indexOf(i);
    if (row2 >= 0) {
      const g = new THREE.PlaneGeometry(1.5, .3), t = g.attributes.uv;
      for (let k = 0; k < t.count; k++) t.setY(k, (others.length - 1 - row2 + t.getY(k)) / others.length);
      tags.push(stamp(g.rotateX(-Math.PI / 2.6).translate(0, .13, L.H / 2 + .3), i));
      addSolid(stamp(box(1.5, .02, .3, 0, .03, L.H / 2 + .33), i, 0xffffff));
    }
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(L.W, L.peak, L.H)); proxy.userData.id = m.id; proxies.push(proxy);
    return { m, L, pos: new THREE.Vector3(), king: kingOf[i], proxy };
  });
  const solidMat = () => moved(toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide }), baseOff);
  const rimMesh = merged(solid, solidMat(), baseOff, false);
  merged(sides, moved(toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide }), landOff), landOff, true);
  merged(land, moved(toon(0xffffff, { map: sheet }), landOff, colorLand), landOff, true);
  if (water.length) merged(water, moved(toon(0x3f9fd6, { transparent: true, opacity: .8 }), baseOff), baseOff, false);
  if (tags.length) merged(tags, moved(flat(0xffffff, { map: tagSheet }), baseOff), baseOff, false).receiveShadow = false;
  const inkMoved = moved(new THREE.LineBasicMaterial({ color: INK }), landOff);
  const outline = new THREE.LineSegments(mergeGeometries(lines), inkMoved); outline.frustumCulled = false; S.add(outline);

  /* ---------- Trees and houses ---------- */
  const treeGeo = { pine: new THREE.ConeGeometry(.036, .12, 5, 1, true).translate(0, .06, 0), leaf: new THREE.OctahedronGeometry(.042, 0).translate(0, .042, 0) };
  const houseGeo = new THREE.BoxGeometry(1, 1, 1);
  const treeMat = toon(0xffffff), homeMat = toon(0xffffff, { emissive: 0xffb84a, emissiveIntensity: 0 });
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), O = new THREE.Vector3();
  const roll = rng(4);
  function place(entry, id, L, source) { // turn map data into things standing on the relief L
    const kind = source.biome ?? models[index[id]].m.biome;
    for (const [u, w] of source.trees) {
      const p = L.at(u, w);
      if (models[index[id]].m.lo < -1 && p.y < L.sea + .015) continue;
      entry[kind === 'pine' ? 'pine' : 'leaf'].push([index[id], p, .75 + roll() * .6]);
    }
    source.b.forEach((b, k) => {
      const p = L.at(b[0], b[1]), h = Math.max(.035, b[4] * 3.4 * L.s * 1.5);
      entry.home.push([index[id], p.setY(p.y + h / 2 - .01), b[2] * L.s, h, b[3] * L.s, b[5] * Math.PI / 180, HOUSE[id]?.[k % 3] ?? PLAIN[k % 3]]);
    });
  }
  function props(entry, cast, parent) {
    const inst = (geo, mat, n) => { const i = new THREE.InstancedMesh(geo, mat, n); i.castShadow = cast; i.receiveShadow = true; i.frustumCulled = false; i.visible = n > 0; parent.add(i); return i; };
    const pine = inst(treeGeo.pine, treeMat, entry.pine.length), leaf = inst(treeGeo.leaf, treeMat, entry.leaf.length), home = inst(houseGeo, homeMat, entry.home.length);
    const col = new THREE.Color();
    entry.home.forEach((h, k) => home.setColorAt(k, col.set(h[6])));
    return {
      dress(season) {
        const f = SEASON[season]?.[2], r = rng(9), shade = () => (r() - .5) * .08;
        entry.pine.forEach((t, k) => pine.setColorAt(k, col.set(season === 'Winter' ? '#dfeaf0' : '#2f7a4d').offsetHSL(0, 0, shade())));
        entry.leaf.forEach((t, k) => leaf.setColorAt(k, col.set(f ? f[r() * f.length | 0] : LEAF[maps[t[0]].id] ?? '#6cb04f').offsetHSL(0, 0, shade())));
        for (const m of [pine, leaf]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
      },
      seat(origin) { // origin(i) is where map i sits, or null to hide its props
        const put = (mesh, list) => list.forEach(([i, p, k], n) => { const o = origin(i); if (o) V.copy(p).add(o); mesh.setMatrixAt(n, M4.compose(V, Q.identity(), O.setScalar(o ? k : 0))); });
        put(pine, entry.pine); put(leaf, entry.leaf);
        entry.home.forEach(([i, p, w, h, d, yaw], n) => { const o = origin(i); if (o) V.copy(p).add(o); home.setMatrixAt(n, M4.compose(V, Q.setFromAxisAngle(UP, yaw), o ? O.set(w, h, d) : O.setScalar(0))); });
        for (const m of [pine, leaf, home]) m.instanceMatrix.needsUpdate = true;
      },
    };
  }
  const farEntry = { pine: [], leaf: [], home: [] };
  models.forEach(M => place(farEntry, M.m.id, M.L, M.m));
  const far = props(farEntry, false, S);

  /* ---------- Full detail for the chosen map, fetched when first chosen ---------- */
  const details = {};
  let shown = null, wanted = null, dirty = true;
  async function buildDetail(id) {
    const M = models[index[id]];
    const [full, tex] = await Promise.all([fetch(`data/maps/${id}.json`).then(r => r.json()), picture(`assets/maps/${id}.jpg`)]);
    const L = relief({ ...M.m, ...full }, sizeOf(M.m)), group = new THREE.Group();
    const mat = toon(0xffffff, { map: tex }); mat.onBeforeCompile = colorLand; mat.customProgramCacheKey = () => 'land';
    const top = new THREE.Mesh(L.top, mat), side = new THREE.Mesh(L.side, toon(SIDE[id] ?? 0x8a6a48, { side: THREE.DoubleSide }));
    top.castShadow = top.receiveShadow = side.castShadow = true;
    group.add(top, side, new THREE.LineSegments(new THREE.EdgesGeometry(L.side, 40), inkLine));
    const entry = { pine: [], leaf: [], home: [] };
    place(entry, id, L, { ...full, biome: M.m.biome });
    const set = props(entry, true, group);
    set.seat(() => new THREE.Vector3());
    group.visible = false; S.add(group);
    return { group, set, L, pts: full.pts };
  }
  let toy = null, toyAsked = false;
  function focus(id) {
    wanted = id; dirty = true; // frame() swaps the models: it must still know which map was shown, to put it back
    if (!id) return;
    if (!toyAsked) {
      toyAsked = true;
      loadCar(game.toyCar, (m, n) => toon(n.startsWith('Paint_') ? '#d8232a' : m.color, { name: n })).then(car => { toy = car.root; toy.scale.setScalar(.055); toy.visible = false; S.add(toy); }).catch(console.error);
    }
    if (!details[id]) {
      details[id] = { loading: true };
      buildDetail(id).then(d => { details[id] = d; d.set.dress(season); dirty = true; }).catch(e => { delete details[id]; console.error(e); });
    }
  }

  /* ---------- Weather props ---------- */
  const r = rng(11);
  const cloud = new THREE.Group(), cm = toon(0xffffff);
  [[0, 0, .34], [.34, -.04, .25], [-.36, -.05, .27], [.12, .16, .24], [-.16, .13, .22], [.05, -.02, .3, .2]].forEach(([x, y, q, z = 0]) => { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(q, 2), cm); b.position.set(x, y, z); b.castShadow = true; cloud.add(b); });
  const string = new THREE.Mesh(new THREE.BoxGeometry(.008, 4, .008), toon(INK)); string.position.y = 2.2; cloud.add(string); S.add(cloud); cloud.visible = false;
  const COUNT = 320, wp = new Float32Array(COUNT * 6), wr = Array.from({ length: COUNT }, () => [r() - .5, r(), r() - .5]);
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wp, 3));
  const rain = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x2b7fd0 }));
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
  const flakes = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: .035 }));
  rain.frustumCulled = flakes.frustumCulled = false; rain.visible = flakes.visible = false; S.add(rain, flakes);
  const mist = new THREE.Group();
  {
    const t = canvasTexture(128, 128, x => { const g = x.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
    for (let i = 0; i < 16; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, opacity: .62, depthWrite: false })); s.position.set((r() - .5) * 1.3, .3 + r() * .4, (r() - .5) * 2.6); s.userData.x = s.position.x; s.scale.set(1.1, .55, 1); mist.add(s); }
  }
  mist.visible = false; S.add(mist);
  /* Street lamps: glow dots along the first route of each map */
  const lampG = new THREE.BufferGeometry();
  const lamps = new THREE.Points(lampG, new THREE.PointsMaterial({ color: 0xffd27a, size: .34, map: glowMap(), blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false }));
  lamps.frustumCulled = false; S.add(lamps);

  /* ---------- Plates ---------- */
  function face(c, back, grey) {
    return canvasTexture(1024, 512, x => {
      x.fillStyle = back ? '#e8e8ea' : grey ? '#8d8d93' : c.color; x.fillRect(0, 0, 1024, 512);
      x.strokeStyle = '#0b0b0c'; x.lineWidth = 16; x.beginPath(); x.roundRect(28, 28, 968, 456, 44); x.stroke();
      x.fillStyle = '#0b0b0c'; x.textAlign = 'center';
      if (back) {
        x.font = '400 92px "Dela Gothic One", sans-serif'; x.fillText(c.who, 512, 240, 860);
        x.font = '700 52px Overpass, sans-serif'; x.fillText(`Tier ${c.tier}, drives the ${c.car}`, 512, 350, 860);
      } else {
        x.font = '700 54px Overpass, sans-serif'; x.fillText(c.name, 512, 122, 700);
        let z = 236; x.font = `400 ${z}px "Dela Gothic One", sans-serif`; z = Math.min(z, z * 880 / x.measureText(c.nav).width);
        x.font = `400 ${z}px "Dela Gothic One", sans-serif`; x.fillText(c.nav, 512, 252 + z * .36);
        x.font = '700 62px Overpass, sans-serif'; x.fillText(c.who, 512, 452, 800);
        for (const a of [96, 928]) { x.beginPath(); x.arc(a, 96, 22, 0, 7); x.fill(); }
      }
    });
  }
  const pw = 1.5, ph = .75, pr = .14, shape = new THREE.Shape();
  shape.moveTo(-pw + pr, -ph); shape.lineTo(pw - pr, -ph); shape.quadraticCurveTo(pw, -ph, pw, -ph + pr); shape.lineTo(pw, ph - pr); shape.quadraticCurveTo(pw, ph, pw - pr, ph); shape.lineTo(-pw + pr, ph); shape.quadraticCurveTo(-pw, ph, -pw, ph - pr); shape.lineTo(-pw, -ph + pr); shape.quadraticCurveTo(-pw, -ph, -pw + pr, -ph);
  const faceGeo = new THREE.ShapeGeometry(shape, 6);
  { const p = faceGeo.attributes.position, uv = faceGeo.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, (p.getX(k) + pw) / (2 * pw), (p.getY(k) + ph) / (2 * ph)); }
  const slab = new THREE.ExtrudeGeometry(shape, { depth: .1, bevelEnabled: false, curveSegments: 6 }), slabMat = toon(INK);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowMap(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.renderOrder = 5; S.add(halo);
  const plates = CH.map((c, i) => {
    const g = new THREE.Group(), body = ink(new THREE.Mesh(slab, slabMat));
    body.position.z = -.05; body.scale.set(1.03, 1.06, 1); body.castShadow = true;
    const lit = face(c), dim = face(c, false, true), front = new THREE.Mesh(faceGeo, flat(0xffffff, { map: dim })), rear = new THREE.Mesh(faceGeo, flat(0xffffff, { map: face(c, true) }));
    front.position.z = .053; rear.position.z = -.053; rear.rotation.y = Math.PI; rear.visible = false;
    g.add(body, front, rear); g.traverse(o => o.layers.enable(1)); S.add(g);
    body.userData.id = c.map; body.userData.plate = i;
    return { g, body, front, rear, lit, dim, lift: 0, pick: false };
  });
  const hits = [...proxies, ...plates.map(p => p.body)];

  /* ---------- Layout: King maps in front in chapter order, the rest behind ---------- */
  const order = [...others, ...kings]; // drop order
  let port = null, rows = [], bounds = {}, fall = 0;
  const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
  function lay(portrait) {
    if (portrait === port) return;
    port = portrait;
    const cols = port ? 3 : Math.max(6, kings.length), dx = port ? 2.9 : 2.8, dz = port ? 4.5 : 4.35, shift = port ? 0 : .075;
    rows = [...chunk(others, cols), ...chunk(kings, cols)];
    rows.forEach((row, q) => row.forEach((i, c) => models[i].pos.set((c - (row.length - 1) / 2) * dx, 0, (q - (rows.length - 1) / 2) * dz + shift)));
    const first = -(rows.length - 1) / 2 * dz + shift;
    bounds = { X: (cols - 1) / 2 * dx + 1.35, zb: first - (port ? 1.55 : 1.65), zf: -first + 2 * shift + (port ? 2.25 : 2.35) };
    fall = Math.min(fall, 3); seatAll(); key = '';
  }
  function seatAll() {
    models.forEach((M, i) => {
      const drop = still || fall >= 3 ? 0 : (1 - ease((fall - order.indexOf(i) * .09) / .8)) * 7;
      M.pos.y = drop;
      baseOff.value[i].copy(M.pos); landOff.value[i].copy(M.pos);
      if (shown === M.m.id) landOff.value[i].y = GONE;
      M.proxy.position.set(M.pos.x, M.pos.y + M.L.peak / 2, M.pos.z); M.proxy.updateMatrixWorld();
    });
    far.seat(i => shown === maps[i].id ? null : models[i].pos);
    const a = [];
    for (const M of models) for (const q of M.m.pts) { const v = M.L.at(q[0], q[1]).add(M.pos); a.push(v.x, v.y + .05, v.z); }
    lampG.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
    dirty = true;
  }

  /* ---------- Season, taken plates, picking ---------- */
  let season = app.st.season;
  function options() {
    if (app.st.season !== season) dirty = true;
    season = app.st.season;
    const [t, a] = SEASON[season] ?? SEASON.Summer;
    tint.uT.value.set(t); tint.uA.value = a;
    far.dress(season);
    for (const d of Object.values(details)) d.set?.dress(season);
  }
  options();
  let rimKey = null;
  function paintRims() {
    const k = [...app.taken].join();
    if (k === rimKey) return;
    rimKey = k;
    const a = rimMesh.geometry.attributes.color, col = new THREE.Color();
    models.forEach((M, i) => { const [start, count] = rims[i]; col.set(app.taken.has(M.king) ? CH[M.king].color : INK); for (let n = start; n < start + count; n++) a.setXYZ(n, col.r, col.g, col.b); });
    a.needsUpdate = true;
  }
  const ray = new THREE.Raycaster(), P = new THREE.Vector2();
  function at(e, canvas) { // what is under the pointer: { id, plate }
    const b = canvas.getBoundingClientRect();
    P.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2);
    ray.setFromCamera(P, cam);
    const d = ray.intersectObjects(hits, false)[0]?.object.userData;
    return { id: d?.id ?? null, plate: d?.plate ?? -1 };
  }

  /* ---------- Camera ---------- */
  const hero = { y0: 200, y1: 600 }, free = { x: 0, y: 0, w: 1, h: 1 };
  const cp = new THREE.Vector3(0, 14, 16), ct = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion(), E = new THREE.Euler();
  const tcam = new THREE.PerspectiveCamera(30, 1, .1, 300);
  let key = '', fd = 24, fy = 0, eu = .663, ez = .749, off = [0, 0], snap = true, kN = 0, hover = null, ps = .72, sig = 0;
  // Table view: as large as fits between the title and the black text box, with a gap below the plates
  function fit(w, h) {
    const n = [w, h, port, hero.y0, hero.y1].join();
    if (n === key) return; key = n;
    const { X, zb, zf } = bounds, av = Math.max(120, hero.y1 - hero.y0), el = port ? 1.12 : clamp(1.02 - w / av * .098, .5, .75);
    let lo, hi; eu = Math.sin(el); ez = Math.cos(el); tcam.aspect = w / h; tcam.updateProjectionMatrix();
    for (let q = 0; q < 7; q++) {
      tcam.position.set(0, fd * eu, .35 + fd * ez); tcam.lookAt(0, 0, .35); tcam.updateMatrixWorld();
      lo = 9; hi = -9; let mx = 0;
      for (const [x, y, z] of [[X, 0, zf], [X, 1.05, zf - .5], [X, 0, zb], [X, .85, zb]]) { V.set(x, y, z).project(tcam); lo = Math.min(lo, V.y); hi = Math.max(hi, V.y); mx = Math.max(mx, Math.abs(V.x)); }
      fd *= Math.max((hi - lo) / 2 * h / av, mx * w / (w - 20));
    }
    fy = ((2 - hi - lo) / 4 * h - (hero.y0 + hero.y1) / 2) / h;
  }

  function frame(dt, T, w, h, mini) { // mini: the live map panel inside a chapter
    cam.aspect = w / h;
    if (!mini || port === null) lay(w < h && !mini);
    const full = wanted && details[wanted]?.group ? wanted : null;
    if (full !== shown) {
      shown = full;
      for (const [id, d] of Object.entries(details)) if (d.group) d.group.visible = id === shown;
      seatAll();
    }
    if (fall < 3) { fall += dt; if (still) fall = 3; seatAll(); }
    if (shown) details[shown].group.position.copy(models[index[shown]].pos);
    paintRims();
    const focusId = app.focus, f = models[index[focusId]];
    let o = [0, 0];
    if (f) {
      const c = f.pos, d = mini ? 6.1 : clamp(Math.max(3.5 * h / free.h, 4.3 * h / free.w) / .577, 6.4, 24), a = app.ang + (mini && !still ? T * .16 : .42);
      A.set(c.x + Math.sin(a) * d * .8, d * .72, c.z + Math.cos(a) * d * .8); B.set(c.x, .2, c.z + (mini ? 0 : .3));
      if (!mini) o = [.5 - free.x / w, .5 - free.y / h];
    } else {
      fit(w, h); const sw = clamp(app.ang * .8, -1, 1);
      A.set(sw + ptr.x * .5, fd * eu, .35 + fd * ez); B.set(sw * .5 + ptr.x * .32, 0, .35); o = [0, fy];
    }
    const k = still || snap || mini ? 1 : 1 - Math.exp(-5 * dt);
    if (!mini) snap = false;
    cp.lerp(A, k); ct.lerp(B, k); off = off.map((v, n) => lerp(v, o[n], k));
    cam.position.copy(cp); cam.lookAt(ct); cam.setViewOffset(w, h, off[0] * w, off[1] * h, w, h);
    if (mini) snap = true;

    const e = f ? 3.4 : Math.max(bounds.X, bounds.zf) + 2.6;
    if (f) sun.target.position.set(f.pos.x, 0, f.pos.z); else sun.target.position.set(0, 0, .35);
    sun.position.set(sun.target.position.x - 6, 14, sun.target.position.z + 4);
    if (sun.shadow.camera.right !== e) { Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 50 }); sun.shadow.camera.updateProjectionMatrix(); dirty = true; }

    const night = app.st.time === 'Night', dusk = app.st.time === 'Dusk';
    kN = still ? +night : damp(kN, night ? 1 : 0, 4, dt);
    sun.color.set(dusk ? 0xffc890 : night ? 0xffeccc : 0xffffff);
    sun.intensity = damp(sun.intensity, night ? .9 : 2.5, 4, dt); hemi.intensity = damp(hemi.intensity, night ? .7 : 1.5, 4, dt);
    homeMat.emissiveIntensity = kN * .5; lamps.material.opacity = kN; lamps.visible = kN > .02;
    floor.material.opacity = night ? .6 : .92;

    const weather = app.st.weather;
    if (toy) toy.visible = !!(f && shown);
    cloud.visible = !!f && (weather === 'Rain' || weather === 'Snow'); mist.visible = !!f && weather === 'Fog';
    rain.visible = !!f && weather === 'Rain'; flakes.visible = !!f && weather === 'Snow';
    if (f) {
      const c = f.pos;
      if (toy?.visible) {
        const d = details[shown], q = d.pts, u = (still ? 20 : T * 7) % (q.length - 2), n = u | 0;
        const a = d.L.at(...q[n]).lerp(d.L.at(...q[n + 1]), u - n), b = d.L.at(...q[Math.min(q.length - 1, n + 2)]);
        a.y += .012; b.y += .012; toy.position.copy(a).add(c); b.add(c); toy.lookAt(b);
      }
      cloud.position.set(c.x, 2.5 + (still ? 0 : Math.sin(T) * .04), c.z); cloud.scale.setScalar(1.35);
      mist.position.copy(c); if (!still) mist.children.forEach((s, j) => s.position.x = s.userData.x + Math.sin(T * .4 + j) * .12);
      if (rain.visible || flakes.visible) {
        const speed = still ? 0 : rain.visible ? 2.6 : .5, sa = sg.attributes.position.array;
        wr.forEach((v, j) => {
          v[1] -= speed * dt / 2; if (v[1] < 0) v[1] += 1;
          const x = c.x + v[0] * f.L.W * .8, y = .3 + v[1] * 2, z = c.z + v[2] * f.L.H * .7;
          if (rain.visible) wp.set([x, y, z, x, y + .11, z], j * 6); else sa.set([x + (still ? 0 : Math.sin(T + j) * .04), y, z], j * 3);
        });
        (rain.visible ? wg : sg).attributes.position.needsUpdate = true;
      }
    }

    ps = mini ? .46 : damp(ps, f ? .5 : .72, 5, dt);
    /* plates: one lit at a time, a taken one stays in colour */
    const picked = plates.findIndex(p => p.pick);
    const lit = picked >= 0 ? picked : f ? f.king : hover !== null ? models[index[hover]].king : still ? 0 : (T / 2.4 | 0) % CH.length;
    plates.forEach((p, i) => p.front.material.map = i === lit || app.taken.has(i) ? p.lit : p.dim);
    halo.visible = lit >= 0 && !mini;
    if (lit >= 0) {
      const M = models[kings[lit]];
      halo.position.set(M.pos.x, .03, M.pos.z + M.L.H / 2 + .3); halo.material.color.set(CH[lit].color);
      halo.material.opacity = damp(halo.material.opacity, fall > 1.6 && picked < 0 ? .9 : 0, 5, dt);
    }
    let moving = 0;
    plates.forEach((p, i) => {
      const M = models[kings[i]], c = M.pos, hovered = hover === CH[i].map && !p.pick;
      p.lift = damp(p.lift, p.pick ? 1 : 0, 4.5, dt);
      const L = p.lift;
      p.g.position.set(c.x, c.y + .5 + (hovered ? .07 : 0), c.z + M.L.H / 2 + .42);
      p.g.quaternion.setFromEuler(E.set(-.72, 0, i % 2 ? -.02 : .025)); p.g.scale.setScalar(lerp(ps, .72, L));
      p.rear.visible = L > .01;
      if (L > .002) {
        V.set(0, 0, -5.4).applyQuaternion(cam.quaternion).add(cam.position); p.g.position.lerp(V, L);
        Q2.copy(cam.quaternion).multiply(Q3.setFromAxisAngle(UP, Math.PI * L)); p.g.quaternion.slerp(Q2, Math.min(1, L * 1.6));
      }
      moving += L * 10 + (hovered ? 1 + i : 0);
    });
    if (Math.abs(moving + ps - sig) > .002) { sig = moving + ps; dirty = true; }
    if (dirty) { sun.shadow.needsUpdate = true; dirty = false; }
  }

  const planes = [new THREE.Plane(new THREE.Vector3(1, 0, 0)), new THREE.Plane(new THREE.Vector3(-1, 0, 0)), new THREE.Plane(new THREE.Vector3(0, 0, 1)), new THREE.Plane(new THREE.Vector3(0, 0, -1))];
  function only(id) { // cuts everything but one map, its plate or label
    const M = models[index[id]], c = M.pos, x = Math.max(M.L.W / 2 + .24, .85), z = M.L.H / 2;
    planes[0].constant = -(c.x - x); planes[1].constant = c.x + x; planes[2].constant = -(c.z - z - .24); planes[3].constant = c.z + z + (M.king < 0 ? .56 : 1);
    return planes;
  }

  return {
    S, cam, floor, halo, plates, hero, free, frame, at, only, focus, options,
    model: id => models[index[id]],
    hover: id => hover = id,
    moving: () => cp.distanceToSquared(A) > 2e-4 || fall < 3,
    lift: i => plates[i].pick = true,
    reset: () => plates.forEach(p => { p.pick = false; p.lift = 0; }),
    snap: () => snap = true,
  };
}
