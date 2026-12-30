// The page itself: header, table card, chapters, links and feedback. The 3D (stage.js) joins when it has loaded.
import CONFIG from '../config.js';
import { $, $$, el, still, clamp } from './util.js';
import { SECTIONS, contacts } from './content.js';

const game = await (await fetch('data/game.json')).json();
const CH = game.chapters, MAPS = game.mapList, mapOf = Object.fromEntries(MAPS.map(m => [m.id, m]));
const chapterOfMap = id => CH.findIndex(c => c.map === id);
const ROOM = { Day: ['#ffc60b', '#0b0b0c', '#ffe88f'], Dusk: ['#ef8a00', '#0b0b0c', '#ffc04a'], Night: ['#141416', '#ffffff', '#4a3a00'] };
const OPT = { season: game.seasons, weather: ['Clear', 'Rain', 'Snow', 'Fog'], time: ['Day', 'Dusk', 'Night'] };
const WEATHER_LINE = { Clear: '', Rain: ` ${game.rainLine}`, Snow: ' Snow leaves ice on the road.', Fog: ` ${game.fogLine}` };

/* ---------- Plates taken, remembered in this browser only. Everything works when storage is blocked. ---------- */
const KEY = 'driftline.plates';
const taken = new Set();
try { for (const s of JSON.parse(localStorage.getItem(KEY) || '[]')) { const i = CH.findIndex(c => c.slug === s); if (i >= 0) taken.add(i); } } catch { /* blocked or unreadable */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...taken].map(i => CH[i].slug))); } catch { /* blocked */ } };

const app = {
  game, taken, cur: -1, focus: null, ang: 0, busy: false, stage: null,
  st: { season: game.seasons.includes('Summer') ? 'Summer' : game.seasons[0], weather: 'Clear', time: 'Day' },
};

/* ---------- Toast ---------- */
let toastTimer;
function say(text) { const t = $('.toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200); }

/* ---------- Download ---------- */
for (const a of $$('[data-apk]')) {
  if (CONFIG.apkUrl) { a.href = CONFIG.apkUrl; a.removeAttribute('role'); a.removeAttribute('tabindex'); }
  else { a.append(el('small', 'soon')); a.addEventListener('click', () => say('Download coming soon. The APK does not have a home yet.')); a.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); a.click(); } }); }
}
$('.contacts').innerHTML = contacts(CONFIG);
$('.nita small').textContent = `${game.mechanic}, your mechanic`;
$('.done h2').textContent = `All ${game.chaptersWord.toLowerCase()} plates are yours`;
const shotPicture = el('img', '', { alt: '', width: 620, height: 860 }); // gets its picture when a chapter opens
$('.map').prepend(shotPicture);

/* ---------- Plate counter ---------- */
function tally() {
  const t = $('.tally');
  t.replaceChildren(...CH.map((c, i) => { const b = el('i'); if (taken.has(i)) b.style.background = c.color; return b; }),
    el('span', `${taken.size} of ${CH.length}`, { style: 'padding:3px 0 0 5px' }));
  if (taken.size) {
    const b = el('button', 'Start over', { type: 'button' });
    b.onclick = () => { taken.clear(); save(); tally(); go({}); say('Plates are back on the table.'); };
    t.append(b);
  }
}

/* ---------- Map buttons, season, weather and time ---------- */
const order = [...CH.map(c => c.map), ...MAPS.map(m => m.id).filter(id => chapterOfMap(id) < 0).reverse()];
$('.pick').replaceChildren(...order.map(id => {
  const k = chapterOfMap(id), b = el('button', '', { type: 'button', 'data-id': id, 'aria-pressed': 'false' });
  if (k >= 0) b.append(el('i', '', { style: `--c:${CH[k].color}` }));
  b.append(mapOf[id].name);
  return b;
}));
for (const o of $$('.opt')) {
  const k = o.dataset.o, d = o.querySelector('div');
  d.replaceChildren(...OPT[k].map(v => el('button', v, { type: 'button' })));
  d.onclick = e => { const b = e.target.closest('button'); if (b) { app.st[k] = b.textContent; sync(); } };
}
function sync() {
  const [room, on, halo] = ROOM[app.st.time], s = document.documentElement.style;
  s.setProperty('--room', room); s.setProperty('--on', on); s.setProperty('--halo', halo);
  for (const o of $$('.opt')) for (const b of o.querySelector('div').children) b.setAttribute('aria-pressed', b.textContent === app.st[o.dataset.o]);
  for (const b of $$('[data-w]')) b.setAttribute('aria-pressed', b.dataset.w === app.st.weather);
  if (app.focus && app.cur < 0) { const m = mapOf[app.focus]; $('.look .d').textContent = `${m.line}. ${m.routes} routes.${WEATHER_LINE[app.st.weather]}`; }
  app.stage?.options();
}

/* ---------- The table and its card ---------- */
function look(id) {
  app.focus = id; app.ang = 0;
  document.body.classList.toggle('focus', !!id);
  $('.look').hidden = !id;
  for (const b of $$('.pick button')) {
    const on = b.dataset.id === id;
    b.setAttribute('aria-pressed', on);
    if (on) $('.pick').scrollTo({ left: b.offsetLeft - 80, behavior: still ? 'auto' : 'smooth' });
  }
  const k = id ? chapterOfMap(id) : -1, c = CH[k];
  $('.say2').hidden = !c; $('.take').hidden = !c;
  if (id) { $('.look h2').textContent = mapOf[id].name; $('.look').scrollTop = 0; }
  if (c) {
    $('.say2').textContent = c.quote;
    $('.take').textContent = taken.has(k) ? `Open ${c.nav} again` : `Take the ${c.nav} plate`;
    $('.take').style.setProperty('--kc', c.color);
  }
  app.stage?.focus(id);
  sync();
}

/* ---------- Chapters ---------- */
function fill(i) {
  const c = CH[i], section = SECTIONS[c.section];
  app.cur = i; app.focus = c.map; app.ang = 0;
  taken.add(i); save(); tally();
  document.documentElement.style.setProperty('--k', c.color);
  document.body.classList.remove('focus'); document.body.classList.add('open');
  $('.num h1').textContent = c.name; $('.num p').textContent = `Plate ${c.no} of ${game.chaptersWord}`;
  $('.page .bub').textContent = c.quote;
  $('.who b').textContent = c.who; $('.who span').textContent = `Tier ${c.tier}, ${c.car}`;
  $('.nita span').textContent = c.caption; $('.nita').style.setProperty('--k2', c.color);
  $('.map').style.background = c.color; $('.map p').textContent = mapOf[c.map].name;
  shotPicture.src = `assets/maps/${c.map}.jpg`;
  $('.info h2').textContent = section.head(game, CONFIG);
  $('.info .lead').textContent = section.lead(game, CONFIG);
  $('.info .body').innerHTML = section.body(game, CONFIG, app.st);
  if (c.section === 'feedback') loadComments();
  const next = CH.findIndex((_, k) => !taken.has(k)), btn = $('.next');
  btn.dataset.n = next; btn.hidden = next < 0; btn.textContent = next < 0 ? '' : `Next: ${CH[next].name}`;
  $('.done').hidden = next >= 0;
  for (const [k, b] of $$('nav button').entries()) b.setAttribute('aria-current', k === i);
  $('#menu').value = i;
  app.stage?.chapter(i);
  sync();
  scrollTo(0, 0);
  const page = $('.page'); page.classList.remove('in'); void page.offsetWidth; page.classList.add('in');
}
function back(id) {
  app.cur = -1; document.body.classList.remove('open');
  for (const b of $$('nav button')) b.setAttribute('aria-current', false);
  $('#menu').value = -1;
  app.stage?.table();
  look(id);
  scrollTo(0, 0);
}
function wipe(color, run) {
  if (still) return run();
  const w = $('.wipe'); w.style.background = color; w.classList.remove('go'); void w.offsetWidth; w.classList.add('go');
  setTimeout(run, 330);
}

/* ---------- Links and the Back button ----------
   #salt-air or #maps opens a chapter, #map-coastal opens a map. From the table we add one history step,
   further moves replace it, so Back always returns to the table. */
function parse() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith('map-') && mapOf[h.slice(4)]) return { map: h.slice(4) };
  const i = CH.findIndex(c => c.slug === h || c.section === h);
  return i >= 0 ? { ch: i } : {};
}
const address = d => d.ch >= 0 ? `#${CH[d.ch].slug}` : d.map ? `#map-${d.map}` : location.pathname + location.search;
function go(dest) {
  if (dest.ch === undefined && !dest.map) {
    if (history.state?.deep) return history.back();
    history.replaceState(null, '', address(dest));
  } else if (history.state?.deep) history.replaceState({ deep: true }, '', address(dest));
  else history.pushState({ deep: true }, '', address(dest));
  show(dest);
}
let turn = 0;
function show(dest, instant = false) {
  const n = ++turn, later = run => () => { if (n === turn) { app.busy = false; run(); } };
  app.busy = false; app.stage?.resetPlates();
  if (dest.ch >= 0) {
    if (dest.ch === app.cur) return;
    const open = () => fill(dest.ch), color = CH[dest.ch].color;
    if (instant) return open();
    if (app.cur < 0 && app.stage && !still) { // the plate lifts to the camera first
      app.busy = true; $('.look').hidden = $('.say2').hidden = true; app.stage.lift(dest.ch);
      return void setTimeout(later(() => wipe(color, later(open))), 1000);
    }
    return void wipe(color, later(open));
  }
  if (app.cur < 0 || instant) return look(dest.map ?? null);
  wipe('#0b0b0c', later(() => back(dest.map ?? null)));
}
addEventListener('popstate', () => show(parse()));
history.scrollRestoration = 'manual';

$('nav').onclick = e => { const b = e.target.closest('button'); if (b) go({ ch: +b.dataset.i }); };
$('#menu').onchange = e => { const i = +e.target.value; go(i < 0 ? {} : { ch: i }); };
$('.logo').onclick = $('.wall').onclick = () => go({});
$('.next').onclick = () => go({ ch: +$('.next').dataset.n });
$('.take').onclick = () => go({ ch: chapterOfMap(app.focus) });
$('.look .back').onclick = () => go({});
$('.step').onclick = e => { const b = e.target.closest('button'); if (!b || app.busy) return; const n = order.length; go({ map: order[(order.indexOf(app.focus) + +b.dataset.step + n) % n] }); };
$('.pick').onclick = e => { const b = e.target.closest('button'); if (b && !app.busy) go(b.dataset.id === app.focus ? {} : { map: b.dataset.id }); };
app.open = go;

addEventListener('keydown', e => {
  if (app.busy) return;
  if (e.key === 'Escape' && (app.cur >= 0 || app.focus)) go({});
  if (app.cur < 0 && app.focus && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.target.closest('.pick, select, input, textarea')) app.ang += e.key === 'ArrowLeft' ? -.25 : .25;
});

/* ---------- Inside the chapters ---------- */
document.addEventListener('click', e => {
  const w = e.target.closest('[data-w]'), m = e.target.closest('[data-go]'), play = e.target.closest('.trailer button');
  if (w) { app.st.weather = w.dataset.w; sync(); $('.shot').scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' }); }
  if (m) go({ map: m.dataset.go });
  if (play) playTrailer(play.closest('.trailer'));
});
function playTrailer(box) {
  const url = CONFIG.trailerUrl;
  if (!url) return say('The trailer is coming soon.');
  const id = url.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed)\/)([\w-]{11})/)?.[1];
  const player = id
    ? el('iframe', '', { src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`, title: 'DriftLine trailer', allow: 'autoplay; fullscreen; encrypted-media', allowfullscreen: '' })
    : el('video', '', { src: url, controls: '', autoplay: '', playsinline: '' });
  box.classList.add('playing'); box.replaceChildren(player);
}

/* ---------- Anonymous feedback. Only kind and message are sent, and comments are only ever plain text. ---------- */
const QUIET = { credentials: 'omit', referrerPolicy: 'no-referrer' };
async function loadComments() {
  const list = $('.comments');
  const note = text => list.replaceChildren(el('li', text));
  if (!CONFIG.feedbackUrl) return note('No comments yet.');
  try {
    const r = await fetch(CONFIG.feedbackUrl, QUIET);
    if (!r.ok) throw new Error(r.status);
    const data = await r.json(), items = Array.isArray(data) ? data : data.comments || [];
    if (!items.length) return note('No comments yet.');
    list.replaceChildren(...items.map(c => {
      const li = el('li');
      li.append(el('b', `Anonymous, ${String(c.kind || 'comment').slice(0, 20).toLowerCase()}`), el('p', String(c.message || '').slice(0, 300)));
      return li;
    }));
  } catch { note('Comments could not be loaded. Try again later.'); }
}
document.addEventListener('submit', async e => {
  if (!e.target.matches('.fb')) return;
  e.preventDefault();
  const form = e.target, f = new FormData(form), message = String(f.get('message') || '').trim().slice(0, 300), button = form.querySelector('[type=submit]');
  if (!message || !CONFIG.feedbackUrl) return;
  button.disabled = true;
  try {
    const r = await fetch(CONFIG.feedbackUrl, { ...QUIET, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: f.get('kind'), message }) });
    if (!r.ok) throw new Error(r.status);
    form.reset(); say('Sent. It appears after approval.');
  } catch { say('Could not send. Try again later.'); }
  button.disabled = false;
});

/* ---------- Start ---------- */
tally(); sync();
const first = parse();
if (first.map || first.ch >= 0) { // opened from a link: put the table underneath, so Back goes there
  history.replaceState(null, '', location.pathname + location.search);
  history.pushState({ deep: true }, '', address(first));
  show(first, true);
}

function no3d() {
  app.stage = null;
  document.body.classList.remove('has3d'); document.body.classList.add('no3d');
  $('.loading').hidden = true;
  if (!$('.still')) $('#bg').before(el('img', '', { class: 'still', src: 'assets/share.jpg', alt: "The game's maps on a yellow table" }));
}
async function load3d() {
  if (!document.createElement('canvas').getContext('webgl2')) return no3d();
  const bar = $('.loading'), total = game.load.reduce((s, [, n]) => s + n, 0);
  let got = 0;
  const progress = share => { const p = Math.round(clamp(share, 0, 1) * 100); bar.querySelector('b').textContent = `${p}%`; bar.setAttribute('aria-valuenow', p); bar.style.setProperty('--p', `${p}%`); };
  try {
    await Promise.all(game.load.map(async ([url]) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url} ${r.status}`);
      const reader = r.body.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; got += value.length; progress(got / total * .85); }
    }));
    const { startStage } = await import('./stage.js');
    progress(.9);
    app.stage = await startStage(app, no3d);
    progress(1); bar.hidden = true;
    document.body.classList.add('has3d');
    if (app.cur >= 0) app.stage.chapter(app.cur); else app.stage.focus(app.focus);
    app.stage.options();
  } catch (error) { console.error(error); no3d(); }
}
load3d();
