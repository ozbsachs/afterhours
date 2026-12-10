// AFTERHOURS asset map: ONE place that names every image (and the display font) the game uses.
// Each entry tries assets/final/<name>.<ext> first (the finished Recraft art, copied in by `node tools/pull-art.js`)
// and falls back to the current prototype file, or to null (the game then draws the CSS stand-in).
// What is in assets/final is read from assets/final/manifest.json (written by pull-art.js; serve.js also builds it live),
// so a new file drops in with no code change and a missing one never causes a 404.
// Names match loosely: case, dashes, underscores and the extension are ignored (sym-black-card.png = sym-blackcard.webp).
'use strict';
(function () {
  const S = n => 'assets/sym-' + n + '.png';
  const MAP = {
    // pay symbols (premiums, lows) and the wild
    'sym-model': S('model'), 'sym-champagne': S('champagne'), 'sym-wristbands': S('wristbands'), 'sym-vinyl': S('vinyl'), 'sym-shades': S('shades'),
    // v7 symbol pieces: the hostess frames (eyes open rest, glass raise) and the SALT pile split into tray and spoon (null: the game uses the whole symbol)
    'sym-model-open': null, 'sym-model-glass': null, 'sym-champagne-base': null, 'sym-champagne-spoon': null,
    'sym-a': S('a'), 'sym-k': S('k'), 'sym-q': S('q'), 'sym-j': S('j'), 'sym-10': S('10'), 'sym-wild': S('wild'),
    // specials (null: drawn by CSS until the art is in)
    'sym-scatter': null, 'sym-band': null, 'sym-glowstick': null, 'sym-blackcard': null, 'sym-nate': null,   // bonus v4 12-09: the Beach collector
    'sym-salt': null, 'sym-laser': null, 'sym-bouncer': null, 'sym-spray': null,
    // venue backgrounds (a venue with no art of its own wears the rooftop with its colour tint)
    'bg-rooftop': 'assets/bg-rooftop.jpg', 'bg-beach': null, 'bg-warehouse': null, 'bg-volta': null, 'bg-yacht': null,
    // logo, win tier words, bonus titles
    'logo': null,
    'tier-big': null, 'tier-mega': null, 'tier-epic': null, 'tier-legendary': null, 'tier-max': null, 'tier-drop': null,
    'title-wristbands': null, 'title-bassdrop': null, 'title-strobe': null, 'title-afterparty': null, 'title-guestlist': null, 'title-partysover': null,
    // fix round 2: the Guest List envelope (closed, and cut into flap + body for the tear) and the splash card's bouncer still
    'env-closed': null, 'env-flap': null, 'env-body': null, 'splash-bouncer': null,
    // judge round 3 fix 6: the full-screen cover into each bonus venue (null: the CSS burst in the venue colour)
    'cover-beach': null, 'cover-warehouse': null, 'cover-volta': null, 'cover-yacht': null,
    // characters
    'nate': 'assets/nate.png', 'hostess': 'assets/hostess.png',
    // display font (woff2, woff, ttf or otf)
    'font': null,
  };
  // other names the art might arrive under
  const ALIAS = {
    'sym-vip': 'sym-scatter', 'sym-vippass': 'sym-scatter', 'vip-pass': 'sym-scatter', 'scatter': 'sym-scatter',
    'sym-cashband': 'sym-band', 'sym-cash-band': 'sym-band', 'cash-band': 'sym-band', 'band': 'sym-band',
    'glowstick': 'sym-glowstick', 'black-card': 'sym-blackcard', 'blackcard': 'sym-blackcard',
    'sym-saltshaker': 'sym-salt', 'salt-shaker': 'sym-salt', 'salt': 'sym-salt', 'laser': 'sym-laser', 'bouncer': 'sym-bouncer',
    'sym-champagnespray': 'sym-spray', 'champagne-spray': 'sym-spray', 'spray': 'sym-spray',
    'model': 'sym-model', 'champagne': 'sym-champagne', 'wristbands': 'sym-wristbands', 'vinyl': 'sym-vinyl', 'shades': 'sym-shades',
    'wild': 'sym-wild', 'sym-neonwild': 'sym-wild',
    'background-rooftop': 'bg-rooftop', 'background-beach': 'bg-beach', 'background-warehouse': 'bg-warehouse', 'background-volta': 'bg-volta', 'background-yacht': 'bg-yacht',
    'afterhours-logo': 'logo', 'logo-afterhours': 'logo',
    'big-win': 'tier-big', 'mega-win': 'tier-mega', 'epic-win': 'tier-epic', 'legendary-win': 'tier-legendary', 'max-win': 'tier-max',
    'word-big': 'tier-big', 'word-mega': 'tier-mega', 'word-epic': 'tier-epic', 'word-legendary': 'tier-legendary', 'word-max': 'tier-max',
    'tier-bigwin': 'tier-big', 'tier-megawin': 'tier-mega', 'tier-epicwin': 'tier-epic', 'tier-legendarywin': 'tier-legendary', 'tier-maxwin': 'tier-max',
    'title-bass-drop': 'title-bassdrop', 'title-guest-list': 'title-guestlist', 'title-partys-over': 'title-partysover',
    'wristbands-title': 'title-wristbands', 'bassdrop-title': 'title-bassdrop', 'strobe-title': 'title-strobe', 'afterparty-title': 'title-afterparty',
    'char-nate': 'nate', 'char-hostess': 'hostess',
    'font-display': 'font', 'afterhours-display': 'font', 'afterhours-font': 'font', 'display-font': 'font', 'neon-font': 'font',
  };
  const norm = s => String(s).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]/g, '');
  const INDEX = {};
  for (const k of Object.keys(MAP)) INDEX[norm(k)] = k;
  for (const k of Object.keys(ALIAS)) INDEX[norm(k)] = ALIAS[k];
  const IMG_EXT = ['webp', 'png', 'jpg', 'jpeg', 'avif', 'svg', 'gif'], FONT_EXT = ['woff2', 'woff', 'ttf', 'otf'];
  const extOf = f => (f.match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();

  // match a list of file names to map names: { name: file }. The first, best extension wins.
  function match(files) {
    const out = {}, rank = f => { const e = extOf(f); const i = IMG_EXT.indexOf(e); return i >= 0 ? i : 10 + FONT_EXT.indexOf(e); };
    for (const f of files.slice().sort((a, b) => rank(a) - rank(b))) {
      const e = extOf(f); if (!IMG_EXT.includes(e) && !FONT_EXT.includes(e)) continue;
      const name = INDEX[norm(f)]; if (!name || out[name]) continue;
      if ((name === 'font') !== FONT_EXT.includes(e)) continue;
      out[name] = f;
    }
    return out;
  }

  const api = {
    MAP, ALIAS, match, norm, final: {}, base: 'assets/final/',
    has(name) { return !!api.final[name]; },
    url(name) { return api.final[name] ? api.base + encodeURI(api.final[name]) : (MAP[name] || null); },
    list() { return Object.keys(MAP).map(n => ({ name: n, final: api.final[n] || null, using: api.url(n) })); },
  };

  if (typeof window === 'undefined') { module.exports = api; return; }

  // browser: read the manifest, load the font, decode what the first screen needs
  api.ready = fetch(api.base + 'manifest.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null).then(async j => {
    const files = Array.isArray(j) ? j : ((j && j.files) || []);
    api.final = match(files);
    if (api.final.font && window.FontFace) {
      try {
        const ff = new FontFace('AH Display', 'url("' + api.url('font') + '")'); await ff.load(); document.fonts.add(ff);
        document.documentElement.style.setProperty('--neon', '"AH Display", Impact, sans-serif');   // look pass: the Recraft neon face is kept for art-like words only; labels and numbers use --display (Lilita One)
      } catch (e) { console.warn('AFTERHOURS font did not load', e && e.message); }
    }
    return api;
  });
  // decode a set of images (missing or broken ones resolve, the game falls back)
  // the decoded images are kept, so every new board cell draws from memory and is never blank
  api.keep = {};
  api.preload = names => Promise.all(names.map(n => api.url(n)).filter(Boolean).map(u => { if (api.keep[u]) return api.keep[u].p; const i = new Image(); i.src = u; const k = api.keep[u] = { i, ok: false }; k.p = i.decode().then(() => { k.ok = true; }, () => {}); return k.p; }));
  api.decoded = name => { const u = api.url(name), k = u && api.keep[u]; return !!(k && k.ok); };   // 66-preload-rigs: the first-trigger guards ask this
  // 66-preload-rigs: after the first screen, the rest decodes three at a time in priority order (first-trigger art first); a round whose
  // outcome needs art (its venue cover, background, title, tier words) moves that art to the front of the line the moment the engine decides
  const line = []; let busy = 0;
  const pump = () => { while (busy < 3 && line.length) { const n = line.shift(); busy++; api.preload([n]).then(() => { busy--; pump(); }); } };
  api.queue = (names, front = false) => {
    const add = names.filter(n => api.url(n) && !api.keep[api.url(n)]);
    if (front) { for (const n of add) { const i = line.indexOf(n); if (i >= 0) line.splice(i, 1); } line.unshift(...add); }
    else for (const n of add) if (!line.includes(n)) line.push(n);
    pump();
  };
  window.AHAssets = api;
})();
