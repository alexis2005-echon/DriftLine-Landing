// The ordinary section of each chapter. Numbers and names come from data/game.json, links from config.js.
import { esc } from './util.js';

const list = (a, f) => a.map(f).join('');
const tile = (span, cls, html) => `<div class="${cls}" style="--s:${span}">${html}</div>`;
const MODE_SPAN = [4, 2, 3, 3, 3, 3];
const safeUrl = u => /^https?:\/\//i.test(u) ? u : '';

export const version = (game, cfg) => cfg.apkVersion || game.version;
export const sizeMB = (game, cfg) => cfg.apkSizeMB || game.apkMB;

export function contacts(cfg) {
  const c = cfg.contact || {};
  return `<ul class="contact">${list([['Email', c.email && `mailto:${c.email}`], ['Facebook', safeUrl(c.facebook || '')], ['Discord', safeUrl(c.discord || '')], ['GitHub', safeUrl(c.github || '')]],
    ([name, url]) => `<li>${url ? `<a href="${esc(url)}" rel="noopener">${name}</a>` : `<span>${name}: coming soon</span>`}</li>`)}</ul>`;
}

export const SECTIONS = {
  cars: {
    head: () => 'Start small, build it up',
    lead: () => 'Every car can be painted, badged and tuned.',
    body: ({ cars, parts }) => `<div class="bento">${tile(4, 'main n', `<b>${cars.count}</b><p>cars in ${cars.tiers} tiers</p>`)}${tile(2, 'n', `<b>${cars.kits}</b><p>body kits for every car</p>`)}${tile(2, 'n', `<b>${cars.decals}</b><p>brand decals</p>`)}${list(parts, (p, i) => tile([4, 3, 3, 2, 2, 2][i] || 2, i ? '' : 'lite', `<h3>${esc(p[0])}</h3><p>${esc(p[1])}</p>`))}</div>`,
  },
  modes: {
    head: g => `${g.modesWord} ways to race`,
    lead: () => 'Story events mix all of them, on tarmac and on dirt.',
    body: g => `<div class="bento">${list(g.modes, (m, i) => tile(MODE_SPAN[i] || 3, i === 0 ? 'main' : i === 5 ? 'lite' : '', `<h3>${esc(m[0])}</h3><p>${esc(m[1])}</p>`))}</div>
      <h3 class="sub">The story: ${g.chaptersWord.toLowerCase()} Kings, ${g.chaptersWord.toLowerCase()} plates</h3>
      <ol class="kings">${list(g.chapters, c => `<li><b>${esc(c.name)}</b><span>${esc(c.who)}, tier ${esc(c.tier)}</span></li>`)}</ol>`,
  },
  maps: {
    head: g => `${g.mapsWord} maps, ${g.seasonsWord} seasons`,
    lead: g => `${g.rainLine} ${g.fogLine}`,
    body: (g, cfg, st) => `<div class="mapg">${list(g.mapList, m => `<figure><button type="button" data-go="${m.id}"><img src="assets/maps/${m.id}.jpg" width="620" height="860" alt="" loading="lazy"><figcaption>${esc(m.name)}</figcaption></button></figure>`)}</div>
      <h3 class="sub">Change the weather in the panel above</h3>
      <div class="swap">${list(['Clear', 'Rain', 'Snow', 'Fog'], w => `<button type="button" data-w="${w}" aria-pressed="${w === st.weather}">${w}</button>`)}</div>`,
  },
  trailer: {
    head: () => 'See it in motion',
    lead: (g, cfg) => cfg.trailerUrl ? 'DriftLine on the road.' : 'The trailer is on its way.',
    body: (g, cfg) => `<div class="trailer"><button type="button" aria-label="Play trailer"><svg viewBox="0 0 24 24" width="32" aria-hidden="true"><path d="M7 4l14 8-14 8z" fill="currentColor"/></svg></button><p>${cfg.trailerUrl ? 'Play the trailer' : 'Trailer coming soon'}</p></div>`,
  },
  install: {
    head: () => 'Get it on your phone',
    lead: () => 'Three steps, then the tutorial starts.',
    body: (g, cfg) => {
      const mb = sizeMB(g, cfg);
      return `<div class="cols"><div><ol class="steps"><li><h3>Download the APK</h3><p>${mb ? `About ${esc(mb)} MB.` : 'Size coming soon.'}${cfg.apkUrl ? '' : ' Download link coming soon.'}</p></li><li><h3>Allow the install</h3><p>Android asks once if your browser may install apps. Turn it on, then go back.</p></li><li><h3>Tap Install, then open DriftLine</h3><p>The tutorial starts on the first run.</p></li></ol><p class="need">${cfg.minAndroid ? `Android ${esc(cfg.minAndroid)} or newer, 64-bit.` : 'Android, 64-bit.'} No internet needed to play. Not on iPhone.</p></div>
      <div><h3>Version ${esc(version(g, cfg))}</h3><ul class="dots">${list(cfg.whatsNew || [], t => `<li>${esc(t)}</li>`)}</ul><h3>Next</h3><ul class="dots">${list(cfg.comingNext || [], t => `<li>${esc(t)}</li>`)}</ul></div></div>`;
    },
  },
  feedback: {
    head: () => 'Now it is your turn to talk',
    lead: () => 'Bugs, ideas, or how you beat him. No name needed.',
    body: (g, cfg) => {
      const off = cfg.feedbackUrl ? '' : ' disabled';
      return `<form class="fb"><fieldset${off}><legend>What is it about?</legend>${list(['Bug', 'Idea', 'Comment'], (t, i) => `<label><input type="radio" name="kind" value="${t}" ${i === 2 ? 'checked' : ''}><span>${t}</span></label>`)}</fieldset><label class="ta" for="msg">Your message</label><textarea id="msg" name="message" rows="3" maxlength="300" required${off}></textarea><div class="row"><button class="btn" type="submit"${off}>Post anonymously</button><small>No name, email or account.</small></div></form>
      ${off ? '<p class="note" style="margin-top:12px">Comments open soon.</p>' : ''}<h3 class="ch">Comments</h3><ul class="comments"></ul><p class="sample">New comments appear after they are approved.</p><h3 class="sub">Contact</h3>${contacts(cfg)}`;
    },
  },
};
