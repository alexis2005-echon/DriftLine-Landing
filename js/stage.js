// One renderer for the whole site: it draws the table, the blur behind a chosen map and the chapter panels.
import { THREE } from './lib3d.js';
import { $, still, ptr, parallax, damp, clamp } from './util.js';
import { createTable } from './table.js';
import { createPanel } from './panel.js';

export async function startStage(app, fail) {
  const data = await (await fetch('data/table.json')).json();
  const cv = $('#c'), bg = $('#bg'), bx = bg.getContext('2d'), mapCanvas = $('.map canvas'), mx = mapCanvas.getContext('2d');
  const R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
  let ratio = Math.min(devicePixelRatio || 1, 1.5);
  R.setPixelRatio(ratio); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.toneMapping = THREE.NoToneMapping;
  const table = await createTable(app, data), panel = createPanel(app);

  let vw = 1, vh = 1;
  function size() { const b = cv.parentElement; vw = b.clientWidth; vh = b.clientHeight; if (vw && vh) R.setSize(vw, vh, false); }
  addEventListener('resize', size); size();

  /* what is on screen: nothing is drawn for parts that are not */
  const seen = new Map();
  const watch = new IntersectionObserver(list => list.forEach(e => seen.set(e.target, e.isIntersecting)));
  for (const q of ['#wall', '.shot', '.map']) watch.observe($(q));
  const onScreen = q => seen.get($(q)) !== false;

  // The free space the table has between the title and the text box, or beside the card
  function room() {
    const card = $('.look'), wall = $('#wall').getBoundingClientRect(), { hero, free } = table;
    if (card.hidden) {
      if (app.focus) return;
      const title = $('.behind h1'), top = $('.behind').offsetTop, strap = $('.strap').offsetHeight ? $('.strap').offsetTop : $('.pick').offsetTop;
      hero.y0 = top + title.offsetHeight * (innerWidth > 760 ? innerHeight < 761 ? .62 : .8 : 1.02);
      hero.y1 = strap - (innerWidth > 760 ? 36 : 24);
      return;
    }
    const r = card.getBoundingClientRect(), side = innerWidth > 760, tally = $('.tally');
    // on phones the plate counter sits under the header, so the map starts below it
    const top = side || getComputedStyle(tally).visibility === 'hidden' ? $('header').offsetHeight : tally.getBoundingClientRect().bottom;
    const x1 = side ? r.left - wall.left : vw, y1 = side ? vh - (parseFloat(getComputedStyle(document.body).getPropertyValue('--pk')) || 78) : r.top - wall.top;
    free.x = x1 / 2; free.y = (top + y1) / 2; free.w = x1 - 24; free.h = Math.max(90, y1 - top - 12);
  }

  /* dragging turns the model; a tap on a map or plate opens it */
  let drag = null, moved = 0;
  for (const el of [cv, mapCanvas]) {
    el.addEventListener('pointerdown', e => { drag = e.clientX; moved = 0; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', e => {
      if (drag !== null) { const d = e.clientX - drag; app.ang += d * .009; moved += Math.abs(d); drag = e.clientX; }
      else if (el === cv && app.cur < 0) { const { id } = table.at(e, cv); table.hover(id); cv.style.cursor = id ? 'pointer' : 'grab'; }
    });
    el.addEventListener('pointerleave', () => { if (el === cv) table.hover(null); });
    el.addEventListener('pointercancel', () => drag = null);
    el.addEventListener('pointerup', e => {
      drag = null;
      if (el !== cv || moved > 6 || app.cur >= 0 || app.busy) return;
      const hit = table.at(e, cv);
      if (hit.plate >= 0) app.open({ ch: hit.plate });
      else if (hit.id) app.open({ map: hit.id });
      else if (app.focus) app.open({});
    });
  }

  const pv = new THREE.Vector3(), lift = new THREE.Vector3();
  let soft = 0, near = null, tick = 0, last = performance.now(), slow = 16, since = last, count = 0;
  const stats = new URLSearchParams(location.search).has('stats');
  if (stats) R.info.autoReset = false;

  function drawTable(dt, T) {
    room(); table.frame(dt, T, vw, vh, false);
    R.setClearColor(0, 0);
    if (app.focus) near = app.focus;
    soft = still ? +!!app.focus : damp(soft, app.focus ? 1 : 0, 6, dt);
    if (soft < .02 || !near) { bg.style.visibility = 'hidden'; R.render(table.S, table.cam); }
    else { // 1: the whole table onto the blurred canvas. 2: only the chosen map, sharp. 3: a plate on its way to the camera
      if (table.moving() || drag !== null || soft < .98 || !(tick++ % 8)) {
        R.render(table.S, table.cam);
        const w = vw * .6 | 0, h = vh * .6 | 0;
        if (bg.width !== w || bg.height !== h) { bg.width = w; bg.height = h; } else bx.clearRect(0, 0, w, h);
        bx.drawImage(cv, 0, 0, w, h); bg.style.visibility = 'visible';
      }
      bg.style.filter = `blur(${(soft * 9).toFixed(1)}px)`; bg.style.transform = `scale(${1 + soft * .03})`;
      R.clippingPlanes = table.only(near); table.floor.visible = false;
      const halo = table.halo.visible; table.halo.visible = false;
      R.render(table.S, table.cam);
      R.clippingPlanes = []; table.floor.visible = true; table.halo.visible = halo;
      if (table.plates.some(p => p.lift > .002)) { R.autoClear = false; R.clearDepth(); table.cam.layers.set(1); R.render(table.S, table.cam); table.cam.layers.set(0); R.autoClear = true; }
    }
    const bubble = $('.say2');
    if (app.focus && !bubble.hidden) {
      const m = table.model(app.focus);
      pv.copy(m.pos).add(lift.set(0, .7, m.L.H / 2 + .1)).project(table.cam);
      bubble.style.left = `${clamp((pv.x + 1) / 2 * vw, vw > 760 ? 215 : 60, vw - 190)}px`;
      bubble.style.top = `${Math.max((1 - pv.y) / 2 * vh - 40, 190)}px`;
    }
  }

  function drawChapter(dt, T) {
    soft = 0;
    if (onScreen('.map') && !(slow > 26 && count % 2)) { // half rate on a slow phone
      const r = mapCanvas.getBoundingClientRect(), k = Math.min(1, vw / r.width, vh / r.height), w = r.width * k | 0, h = r.height * k | 0, q = R.getPixelRatio();
      if (w && h) {
        table.frame(slow > 26 ? dt * 2 : dt, T, w, h, true);
        R.setViewport(0, 0, w, h); R.setScissor(0, 0, w, h); R.setScissorTest(true); R.setClearColor(app.game.chapters[app.cur].color, 1); R.clear(); R.render(table.S, table.cam);
        const W = w * q | 0, H = h * q | 0;
        if (mapCanvas.width !== W || mapCanvas.height !== H) { mapCanvas.width = W; mapCanvas.height = H; }
        mx.drawImage(cv, 0, cv.height - H, W, H, 0, 0, W, H);
        R.setScissorTest(false); R.setViewport(0, 0, vw, vh);
      }
    }
    if (onScreen('.shot')) { panel.frame(dt, T, vw, vh); R.render(panel.S, panel.cam); }
  }

  R.setAnimationLoop(now => {
    const ms = now - last, dt = clamp(ms / 1000, 0, .05); last = now; count++;
    if (document.hidden) return;
    if (app.cur < 0 && !onScreen('#wall')) return;
    if (ms < 250) slow += (ms - slow) * .05;
    if (now - since > 2500 && slow > 34 && ratio > .75) { ratio -= .25; R.setPixelRatio(ratio); size(); since = now; slow = 24; } // slow phone: fewer pixels
    parallax(dt);
    if (stats) R.info.reset();
    if (app.cur < 0) drawTable(dt, now / 1000); else drawChapter(dt, now / 1000);
    // open the page with ?stats to read draw calls and triangles of the last frame
    if (stats) document.body.dataset.stats = `calls ${R.info.render.calls}, triangles ${R.info.render.triangles}, frame ${count}`;
  });
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); R.setAnimationLoop(null); fail(); });

  return {
    focus: id => table.focus(id),
    options: () => table.options(),
    lift: i => table.lift(i),
    resetPlates: () => table.reset(),
    chapter(i) {
      const c = app.game.chapters[i];
      $('.shot').prepend(cv); size(); table.focus(c.map); table.reset(); panel.scene(c).catch(console.error);
    },
    table() { $('#bg').after(cv); size(); table.snap(); },
  };
}
