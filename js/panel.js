// The drawn car panel of a chapter: the King's car on his road, with scenery, smoke and speed lines.
import { THREE, INK, toon, flat, ink, inkLine, glowMap, loadCar } from './lib3d.js';
import { still, ptr, damp, rng } from './util.js';

export function createPanel(app) {
  const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 200);
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-5, 8, 7); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.001; Object.assign(key.shadow.camera, { left: -9, right: 9, top: 8, bottom: -8, far: 40 });
  S.add(key, new THREE.AmbientLight(0xffffff, .9));
  S.fog = new THREE.Fog('#fff', 9, 60);
  const groundMat = flat(0xffffff), ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), groundMat);
  ground.rotation.x = -Math.PI / 2; S.add(ground);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: INK, opacity: 1 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .01; shadow.receiveShadow = true; S.add(shadow);
  const dash = new THREE.InstancedMesh(new THREE.PlaneGeometry(.28, 3).rotateX(-Math.PI / 2), flat(INK), 24); dash.frustumCulled = false; S.add(dash);
  /* speed lines behind the car */
  const rays = new THREE.Group();
  {
    const r = rng(8), p = [];
    for (let i = 0; i < 70; i++) { const y = .3 + r() * 12, z = -60 + r() * 110, l = 6 + r() * 22, w = .04 + r() * .22; p.push(-26, y, z, -26, y + w, z + l / 2, -26, y, z + l); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    rays.add(new THREE.Mesh(g, flat(INK, { side: THREE.DoubleSide, fog: false })));
  }
  S.add(rays);
  /* ink clouds of smoke: round puffs with an outline */
  const shell = new THREE.IcosahedronGeometry(1.09, 2), ball = new THREE.IcosahedronGeometry(1, 2);
  const shellMat = flat(INK, { side: THREE.BackSide, fog: false }), ballMat = toon(0xffffff, { fog: false });
  const puffs = Array.from({ length: 22 }, () => { const g = new THREE.Group(); g.add(new THREE.Mesh(shell, shellMat), new THREE.Mesh(ball, ballMat)); S.add(g); return g; });

  /* scenery beside the road */
  const scenery = new THREE.Group(); S.add(scenery);
  const mesh = (geo, mat, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; return m; };
  const group = (...c) => { const g = new THREE.Group(); g.add(...c); return g; };
  const PROP = {
    house: () => { const roof = ink(mesh(new THREE.ConeGeometry(3.6, 2, 4), toon(INK), 3.6)); roof.rotation.y = Math.PI / 4; return group(ink(mesh(new THREE.BoxGeometry(4, 2.6, 4), toon(0xffffff), 1.3)), roof); },
    tree: color => group(mesh(new THREE.CylinderGeometry(.18, .26, 2.4, 6), flat(INK), 1.2), ink(mesh(new THREE.IcosahedronGeometry(1.9, 1), toon(color), 3.4))),
    pine: () => group(ink(mesh(new THREE.ConeGeometry(1.5, 5.4, 7), toon(0x55585f), 2.7))),
    tower: i => {
      const h = 8 + (i * 5 % 9), g = group(ink(mesh(new THREE.BoxGeometry(3.6, h, 3.6), toon(0x2a2c33), h / 2)));
      for (let k = 0; k < 10; k++) { const w = mesh(new THREE.PlaneGeometry(.5, .7), flat(0xffffff), 1.4 + (k / 2 | 0) * 1.5); w.position.x = 1.82; w.position.z = (k % 2 - .5) * 1.5; w.rotation.y = Math.PI / 2; g.add(w); }
      return g;
    },
    stand: () => group(...[0, 1, 2, 3].map(k => { const b = ink(mesh(new THREE.BoxGeometry(1.2, .8 + k * .8, 6), toon(k % 2 ? 0xffffff : 0x3a3d44), (.8 + k * .8) / 2)); b.position.x = -k * 1.2; return b; })),
  };
  const KIND = {
    suburban: i => i % 3 ? PROP.tree(0xffffff) : PROP.house(), dirt_rally: () => PROP.pine(), coastal: () => PROP.tree(0xffffff),
    midnight_bayline: i => PROP.tower(i), maple_switchbacks: () => PROP.tree(0xe2661f), closed_circuit: () => PROP.stand(),
  };

  let car = null, loads = 0, chapter = app.game.chapters[0];
  async function scene(c) {
    const n = ++loads, color = new THREE.Color(c.color);
    chapter = c; S.background = color; S.fog.color.copy(color);
    groundMat.color.set(c.map === 'midnight_bayline' ? 0x5a66c9 : 0xffffff);
    scenery.traverse(o => { if (o.geometry) { o.geometry.dispose(); if (o.material !== inkLine) o.material.dispose(); } });
    scenery.clear();
    if (car) { S.remove(car.root); car = null; }
    for (let i = 0; i < 9; i++) { const o = (KIND[c.map] ?? KIND.coastal)(i); o.position.set(-9 - (i % 3) * 2.6, 0, 0); o.userData.z = i * 7.5; scenery.add(o); }
    const m = await loadCar(c.car, (a, name) => toon(a.color.clone().multiplyScalar(1.15), { name }));
    if (n !== loads) return;
    const meshes = [];
    m.root.traverse(o => { if (o.isMesh && o.geometry.index?.count !== 0) meshes.push(o); });
    for (const o of meshes) { o.castShadow = true; ink(o, 38); }
    car = m; S.add(m.root);
  }

  /* weather */
  const WN = 260, wq = (r => Array.from({ length: WN }, () => [r() * 20 - 12, r() * 9, r() * 20 - 10]))(rng(5));
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(WN * 6), 3));
  const rain = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: INK, fog: false }));
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(WN * 3), 3));
  const snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: .2, fog: false }));
  rain.frustumCulled = snow.frustumCulled = false; S.add(rain, snow);
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap(), transparent: true, depthWrite: false, fog: false, opacity: .8 }));
  aura.scale.setScalar(17); aura.position.set(-14, 3.2, -9); S.add(aura);

  const M = new THREE.Matrix4();
  function frame(dt, T, w, h) {
    cam.aspect = w / h; cam.updateProjectionMatrix();
    if (still) T = .4;
    const speed = still ? 0 : T * 17, tall = cam.aspect < 1, weather = app.st.weather;
    cam.position.set((tall ? 8.8 : 6.6) + ptr.x * .35, tall ? 1.7 : 1.25, tall ? 9 : 7.2); cam.lookAt(tall ? 0 : -.15, tall ? 1.15 : 1.05, 0);
    if (car) {
      const y = .62 + (still ? 0 : Math.sin(T * 1.1) * .1);
      car.root.rotation.set(0, y, 0); car.root.position.set(0, still ? 0 : Math.abs(Math.sin(T * 21)) * .012, 0);
      car.wheels.forEach(o => { o.rotation.order = 'YXZ'; o.rotation.x = speed / .32; if (/F[LR]/.test(o.name)) o.rotation.y = -y * .8; });
      puffs.forEach((o, i) => {
        const a = (T * .9 + i / puffs.length) % 1, sd = i % 2 ? .75 : -.75, e = (i * 37 % 11) / 11;
        o.position.set(-Math.sin(y) * 1.4 + Math.cos(y) * sd - a * (1.4 + e * 2.2), .22 + a * (.5 + e * 1.3), -Math.cos(y) * 1.4 - Math.sin(y) * sd - a * (5.5 + e * 4));
        o.scale.setScalar((.16 + a * .95) * (a > .82 ? (1 - a) / .18 : 1));
      });
    }
    puffs.forEach(o => o.visible = !!car);
    for (let i = 0; i < 24; i++) dash.setMatrixAt(i, M.makeTranslation(-3.6, .012, ((i * 6 - speed) % 144 + 144) % 144 - 72));
    dash.instanceMatrix.needsUpdate = true;
    scenery.children.forEach(o => o.position.z = ((o.userData.z - speed) % 67.5 + 67.5) % 67.5 - 48);
    rays.position.z = -(speed * 1.6 % 30);
    S.fog.far = damp(S.fog.far, weather === 'Fog' ? 15 : 60, 4, dt);
    rays.visible = weather !== 'Fog'; rain.visible = weather === 'Rain'; snow.visible = weather === 'Snow';
    if (rain.visible || snow.visible) {
      const a = (rain.visible ? wg : sg).attributes.position;
      wq.forEach((g, i) => {
        const y = ((g[1] - T * (rain.visible ? 16 : 2.4)) % 9 + 9) % 9, z = ((g[2] - T * 6) % 20 + 20) % 20 - 10;
        if (rain.visible) a.array.set([g[0], y, z, g[0], y + .8, z + .25], i * 6); else a.array.set([g[0], y, z], i * 3);
      });
      a.needsUpdate = true;
    }
  }
  return { S, cam, scene, frame };
}
