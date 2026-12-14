// AFTERHOURS prototype front end. Runs the REAL engine (math/afterhours-engine.js) in the browser and animates its round record.
// Every number on screen comes from playRound's record; the front end never draws a random number for the game.
// URL flags: ?debug (force panel), ?seed=N (deterministic seeds N, N+1, ...), ?speed=0.3 (animation speed factor), ?turbo
'use strict';
(() => {
  const Q = new URLSearchParams(location.search);
  const $ = s => document.querySelector(s);
  const R = 6, H = 4, WILD = 10, SCAT = 11, BAND = 12, NATE = 13;   // NATE: the Beach collector (bonus v4, _process/75-bonus-v4-spec.md)
  let E, P;                                  // engine module, prepared math
  const MODE_INFO = {
    BASE: ['BASE', 'The night as it comes'],
    HYPE: ['HYPE', 'Bonus 5x as likely'],
    VIP: ['VIP SPIN', 'One spin, a guaranteed special, always pays at least 6x bet, no scatters'],
    GUEST: ['GUEST LIST', 'Sealed envelope: Beach, Warehouse or VOLTA'],
    BEACH: ['BEACH', 'Buy WILD REEL (the 3 VIP PASSES bonus)'],
    WAREHOUSE: ['WAREHOUSE', 'Buy BASS DROP (the 4 VIP PASSES bonus)'],
    VOLTA: ['VOLTA', 'Buy STROBE (the 5 VIP PASSES bonus)'],
    BLACK: ['BLACK CARD', 'Neon wild x100 plus a Salt Shaker, always pays at least 100x bet'],
  };
  const VENUE_INFO = {
    Rooftop: ['ROOFTOP BAR', ''],
    Beach: ['BEACH', 'WILD REEL', 'Winning cells light up. Light a whole reel and it can turn into a wild reel for the rest of the bonus. One wild reel at most.'],
    Warehouse: ['WAREHOUSE', 'BASS DROP', 'The drop never resets. Every drop moves the Bass up one rung, all bonus long.'],
    VOLTA: ['VOLTA', 'STROBE', 'Light a whole reel and roll the lights: 1 in 3 it lands fully WILD from the next spin, or it shorts out and you light it again.'],
    Yacht: ['THE YACHT', 'AFTERPARTY', '6 VIP PASSES. Bass Drop and Strobe together, and the Black Card lands more often.'],
  };
  const SPECIAL_INFO = {
    bouncer: ['BOUNCER', 'Throws out every card symbol'],
    glowstick: ['GLOWSTICK', 'All glowsticks reveal as one symbol'],
    saltShaker: ['SALT SHAKER', 'Every copy of one 3+ symbol turns WILD'],
    laser: ['LASER', 'A full row turns WILD'],
    champagneSpray: ['CHAMPAGNE SPRAY', 'Wild block'],
    neonWild: ['NEON WILD', 'Multiplier wild'],
    blackCard: ['BLACK CARD', 'Pays the max win on the spot'],
  };
  // sound (js/audio.js). A no-op stand-in if the module failed to load, so the game never throws over audio.
  const AU = window.AHAudio || new Proxy({ soundOn: false, bpm: () => 124 }, { get: (o, k) => k in o ? o[k] : () => {} });
  // art (js/assets.js): finished art in assets/final wins, the prototype file or the CSS stand-in otherwise
  const AS = window.AHAssets || { has: () => false, url: () => null, ready: Promise.resolve(), preload: () => Promise.resolve() };
  const BETS = [0.1, 0.2, 0.4, 0.5, 1, 2, 4, 5, 10, 20, 50, 100];
  // win tiers, lowest first: [x bet, key, word, art name]. MAX is added at the cap.
  const TIERS = [[20, 'BIG', 'BIG WIN', 'tier-big'], [50, 'MEGA', 'MEGA WIN', 'tier-mega'], [200, 'EPIC', 'EPIC WIN', 'tier-epic'], [1000, 'LEGENDARY', 'LEGENDARY WIN', 'tier-legendary']];
  // tiers are measured against what the player paid (DIAGNOSIS 4): a spin on its price (BASE 1x, HYPE 3x), a buy on its buy price.
  // A buy celebrates only when it returned more than it cost: BIG at 2x the price, MEGA 5x, EPIC 15x, LEGENDARY 50x.
  const BUY_TIERS = [2, 5, 15, 50];
  function tierSteps(x, paid) {
    const buy = paid > 3, out = TIERS.map((t, i) => [buy ? BUY_TIERS[i] * paid : t[0] * paid, t[1], t[2], t[3]]).filter(t => x >= t[0] - 1e-9);
    if (x >= P.cap) out.push([P.cap, 'MAX', 'MAX WIN', 'tier-max']);
    return out;
  }
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} } };

  // speed: 0 normal, 1 turbo (one bolt), 2 super turbo (two bolts); kept between sessions
  const S = { balance: 10000, betIdx: 4, mode: 'BASE', busy: false, speed: Q.has('turbo') ? 1 : Math.min(2, Math.max(0, +store.get('afterhours.speed') || 0)), sound: AU.soundOn, slam: false,
    seed: Q.has('seed') ? (+Q.get('seed') >>> 0) : null, rounds: 0, lastRound: null, errors: [] };
  Object.defineProperty(S, 'turbo', { get() { return S.speed > 0; }, set(v) { S.speed = v ? 1 : 0; } });
  const SPEED = Q.has('speed') ? Math.max(0.05, +Q.get('speed') || 1) : 1;
  const bet = () => BETS[S.betIdx];
  const fmt = v => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const xb = x => fmt(Math.floor(x * bet() * 100 + 1e-6) / 100);

  // ---------- timing ----------
  const SPEED_K = [1, 0.45, 0.25];
  const T = ms => ms * SPEED * SPEED_K[S.speed] * (S.slam ? 0.3 : 1);
  const wait = ms => new Promise(r => setTimeout(r, T(ms)));
  const anim = (el, kf, ms, opt = {}) => el.animate(kf, Object.assign({ duration: Math.max(1, T(ms)), easing: 'ease-out', fill: 'forwards' }, opt)).finished.catch(() => {});

  // ---------- engine load (CommonJS shim; node crypto stubbed) ----------
  async function loadEngine() {
    const cfg = window.AH_CONFIG;
    const [src, doc] = await Promise.all([fetch(cfg.engine).then(r => r.text()), fetch(cfg.math).then(r => r.json())]);
    const module = { exports: {} };
    const req = n => { if (n === 'crypto') return { createHash: () => ({ update() { return this; }, digest() { return 'browser-no-hash'; } }) }; throw new Error('no module ' + n); };
    new Function('module', 'exports', 'require', src)(module, module.exports, req);
    E = module.exports; P = E.prepare(doc);
    console.log('AFTERHOURS engine loaded:', cfg.engine, cfg.math, 'ver', doc.ver);
  }

  // ---------- symbols ----------
  const sv = v => (v && typeof v === 'object') ? v.s : v;
  const isBand = v => sv(v) === BAND;
  // art tiles cut from the locked symbol sheet (tools/crop-art.py); the name label shows only with ?debug
  const ART = ['model', 'champagne', 'wristbands', 'vinyl', 'shades', 'a', 'k', 'q', 'j', '10'];
  const LBL = ['MODEL', 'SALT', 'BANDS', 'VINYL', 'SHADES', 'A', 'K', 'Q', 'J', '10'];
  // v7: the champagne premium is now the SALT pile (art keeps the file name sym-champagne.png, so the math mapping stays)
  const NAME_FIX = { 1: 'Salt', 2: 'Wristbands', 3: 'Vinyl', 4: 'Shades' };   // fix round 3 (judge 57 fix 11): short display names; the math names stay
  // v7 symbol life (Oz 2026-12-02, Waylanders / Yokai bar): every symbol idles on its own motion, lands by its weight, wins with its own move.
  // Pieces sit in .pc; glints are masked to the symbol's own pixels (--m), so light only ever crosses the object, never the empty cell.
  const CLS = ['model', 'salt', 'wristbands', 'vinyl', 'shades'];
  const tw = (x, y, c = '') => `<i class="tw ${c}" style="left:${x}%;top:${y}%"></i>`;
  const ov = (name, c) => `<img class="ov ${c}" src="${AS.url(name)}" alt="" draggable="false">`;
  const PIECES = {
    model: () => `${ov('sym-model', 'f-wink')}${AS.has('sym-model-glass') ? ov('sym-model-glass', 'f-glass') : ''}${tw(52, 13, 't-sg')}${tw(85.5, 46, 't-gl')}`,
    salt: () => `${AS.has('sym-champagne-spoon') ? ov('sym-champagne-spoon', 'spoon') : ''}${tw(49, 24, 'g1')}${tw(40, 44, 'g2')}${tw(58, 38, 'g3')}${tw(34, 55, 'g4')}${tw(62, 52, 'g5')}${tw(48, 50, 'g6')}`
      + [[-34, -40], [30, -46], [-46, -6], [44, -14], [-12, -54], [16, -30], [0, -62]].map(([x, y], i) => `<i class="gl${i < 3 ? ' gi' : ''}" style="--gx:${x}%;--gy:${y}%;--gd:${i * 30}ms"></i>`).join(''),
    // fix round 4 (judge 60 fix 7, s7 line 5): Wristbands and Shades get a moving part like Model, Salt and Vinyl. The part is the symbol's own
    // art cut by a clip-path (the way the Vinyl label is), so nothing new is drawn: the top band slips on the stack, the lens reflections drift
    wristbands: () => `${ov('sym-wristbands', 'part bandtop')}${tw(59.5, 44, 's1')}${tw(36, 74.6, 's2')}${tw(78, 53, 's3')}${tw(40, 14, 's4')}${tw(66, 88, 's5')}`,
    vinyl: () => `${ov('sym-vinyl', 'lab')}<i class="mk"><i class="wedge"></i></i>`,
    shades: () => `${ov('sym-shades', 'part lensL')}${ov('sym-shades', 'part lensR')}<i class="mk"><i class="sweep"></i></i><i class="lglint gL"></i><i class="lglint gR"></i>${tw(18.6, 36, 'r1')}${tw(88.3, 35.5, 'r2')}${tw(53.7, 61.5, 'r3')}`,
  };
  // yokai symbol pass (2026-12-03): the WILD is its own art cut into pieces (crown, W, I, L, D, swoosh, side sparkles) by clip-paths in style.css,
  // tiled edge to edge so at rest it is the whole picture; each letter rocks on its own clock, the crown lags behind the word
  const wildPieces = () => `<span class="pc wpc">${['wc-crown', 'wc-sw', 'wc-l', 'wc-r', 'wl wl1', 'wl wl2', 'wl wl3', 'wl wl4'].map(c => `<img class="wp ${c}" src="${AS.url('sym-wild')}" alt="${c === 'wc-crown' ? 'WILD' : ''}" draggable="false">`).join('')}</span>`;
  function premium(s) {
    const k = CLS[s], base = k === 'model' && AS.has('sym-model-open') ? 'sym-model-open' : k === 'salt' && AS.has('sym-champagne-base') && AS.has('sym-champagne-spoon') ? 'sym-champagne-base' : 'sym-' + ART[s];
    return `<div class="sym art high high-${ART[s]} p-${k}" style="--m:url(${AS.url('sym-' + ART[s])})"><span class="pc">${img(base, LBL[s])}${PIECES[k]()}</span><b class="lbl dbg">${LBL[s]}</b></div>`;
  }
  // each symbol's own colour: its win glow and its pop particles. Colours are the palette vars in style.css :root (one place), never hex here.
  const COL = ['var(--pink)', 'var(--gold)', 'var(--teal)', 'var(--mag)', 'var(--cyan)', 'var(--mag)', 'var(--cyan)', 'var(--yellow)', 'var(--blue)', 'var(--pink)'];
  const colOf = s => s >= 0 && s <= 9 ? COL[s] : s === WILD ? 'var(--cyan)' : s === SCAT ? 'var(--gold)' : s === BAND ? 'var(--mag)' : s === NATE ? 'var(--gold)' : s === 'glow' ? 'var(--teal)' : 'var(--gold)';
  const img = (name, alt) => `<img src="${AS.url(name)}" alt="${alt}" draggable="false">`;
  const art = (name, lbl, cls, extra = '') => `<div class="sym art ${cls}">${img(name, lbl)}<b class="lbl dbg">${lbl}</b>${extra}</div>`;
  function symHTML(v) {
    const s = sv(v);
    if (s === 'blank') return '<div class="sym blank"></div>';
    if (s === 'glow') return AS.has('sym-glowstick') ? art('sym-glowstick', 'GLOWSTICK', 'glow img') : '<div class="sym glow"><span class="glyph">GLOW<br>STICK</span></div>';
    if (s === 'black') return AS.has('sym-blackcard') ? art('sym-blackcard', 'BLACK CARD', 'blackcard img', '<b class="val">69,420x</b>') : '<div class="sym blackcard"><span class="glyph">BLACK<br>CARD</span><b class="lbl">69,420x</b></div>';
    if (s >= 0 && s <= 4) return premium(s);
    if (s >= 5 && s <= 9) return art('sym-' + ART[s], LBL[s], 'low low-' + ART[s], '<i class="mk fl"></i>').replace('<div class="sym art', `<div style="--m:url(${AS.url('sym-' + ART[s])})" class="sym art`);
    if (s === WILD) { const m = v && v.mult ? `<span class="mult">x${v.mult}</span>` : ''; return art('sym-wild', m ? 'NEON WILD' : 'WILD', 'wild', '<i class="mk fl"></i>' + m).replace('<div class="sym art', `<div style="--m:url(${AS.url('sym-wild')})" class="sym art`).replace(/<img [^>]*>/, wildPieces); }
    if (s === SCAT) return AS.has('sym-scatter') ? art('sym-scatter', 'VIP PASS', 'scat img') : '<div class="sym scat"><span class="glyph">VIP<br>PASS</span></div>';
    // the cash value is drawn by code over the band art
    if (s === BAND) return AS.has('sym-band') ? art('sym-band', 'CASH BAND', 'band img', `<span class="val">${xb(v.value)}</span>`) : `<div class="sym band"><span class="glyph">CASH BAND</span><span class="val">${xb(v.value)}</span></div>`;
    if (s === NATE) return AS.has('sym-nate') ? art('sym-nate', 'NATE', 'nate img') : '<div class="sym nate"><span class="glyph">NATE<br>x2</span></div>';
    return `<div class="sym neon"><span class="glyph">?</span></div>`;
  }
  const key = v => JSON.stringify(v);
  // VOLTA / Yacht wild reels: every cell on a wild reel shows WILD (VIP PASSES stay), whatever the record grid holds there (DIAGNOSIS 9)
  const WREELS = new Set();
  // Oz 2026-12-10 ("if I get first and second it should always hit"): the board now shows exactly what the math holds. The math lands a wild reel
  // full WILD on each spin's first drop, and its wilds pop and refill like any wild when they win; forcing every cell to WILD kept showing wild
  // reels the math was no longer counting. The reel's frame dims (.spent) while its cells are not all wild, and lights again on the next landing.
  const shown = (v, r) => v;
  function wreelState() { for (const r of WREELS) { const f = document.getElementById('wr' + r); if (!f || !G[r]) continue;
    f.classList.toggle('spent', G[r].some(v => { const s = sv(v); return s !== WILD && s !== SCAT; })); } }

  // ---------- board ----------
  const board = $('#board');
  let cells = [], G = [];
  function place(el, r, h) { el.style.left = `calc(var(--cell) * ${r})`; el.style.top = `calc(var(--cell) * ${h})`; }
  function paint(el, v) { el.innerHTML = symHTML(v); el.dataset.k = key(v); const s = sv(v); el.classList.toggle('scatter', s === SCAT); el.style.setProperty('--c', colOf(s)); }
  function makeCell(v, r, h) {
    const el = document.createElement('div'); el.className = 'cell'; paint(el, shown(v, r));
    el.style.setProperty('--d', (-Math.random() * 6).toFixed(2) + 's');   // idle loops start out of step, so no two cells sync
    place(el, r, h); board.insertBefore(el, $('#dark')); return el;
  }
  function setCell(r, h, v) {
    const el = cells[r][h], was = sv(shown(G[r] && G[r][h], r)), d = shown(v, r);
    if (el.dataset.k !== key(d)) { paint(el, d); if (sv(d) === WILD && was !== WILD) buzzOn(el); }
    G[r][h] = v;
    if (WREELS.has(r)) wreelState();
  }
  // the neon wild buzzes on (tube flicker), and a multiplier badge pops in after it
  function buzzOn(el) {
    const ims = el.querySelectorAll('.sym.wild img'); if (!ims.length) return;
    for (const im of ims) im.animate([{ opacity: 0.3, easing: 'steps(1, end)' }, { opacity: 1, offset: 0.12, easing: 'steps(1, end)' }, { opacity: 0.45, offset: 0.2, easing: 'steps(1, end)' }, { opacity: 1, offset: 0.32, easing: 'steps(1, end)' }, { opacity: 0.6, offset: 0.4, easing: 'steps(1, end)' }, { opacity: 1, offset: 0.55 }, { opacity: 1 }], { duration: T(520), easing: 'linear' });   // per-keyframe steps (a steps() easing on the whole effect held the wild at 10% for all of it: the ghost WILDs)
    const m = el.querySelector('.mult'); if (m) m.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(0)', opacity: 0, offset: 0.35 }, { transform: 'scale(1.7)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: T(560), easing: 'ease-out' });
  }
  // a small burst of particles in the symbol's colour where a winner pops
  function sparks(r, h, col, n = 7) {
    const fx = $('#fx'), cs = CELL;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i'); p.className = 'spark'; p.style.left = ((r + 0.5) * cs) + 'px'; p.style.top = ((h + 0.5) * cs) + 'px'; p.style.background = col; p.style.color = col;
      fx.appendChild(p);
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.6, d = cs * (0.35 + Math.random() * 0.3), sz = 0.6 + Math.random() * 0.8;
      p.animate([{ transform: `translate(-50%,-50%) scale(${sz})`, opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(0.2)`, opacity: 0 }],
        { duration: T(420 + Math.random() * 160), easing: 'cubic-bezier(.2,.7,.4,1)' }).finished.catch(() => {}).then(() => p.remove());
    }
  }
  function initBoard() {
    const slots = $('#slots'); slots.innerHTML = '';
    for (let r = 0; r < R; r++) for (let h = 0; h < H; h++) { const s = document.createElement('div'); s.className = 'slot'; s.id = `slot${r}${h}`; place(s, r, h); slots.appendChild(s); }
    const g = [[0, 5, 6, 1], [2, 7, 0, 8], [3, 9, 4, 5], [6, 1, 8, 2], [7, 3, 5, 9], [4, 0, 6, 7]];
    cells = []; G = [];
    for (let r = 0; r < R; r++) { cells.push([]); G.push([]); for (let h = 0; h < H; h++) { cells[r].push(makeCell(g[r][h], r, h)); G[r].push(g[r][h]); } }
  }
  function syncBoard(grid) { for (let r = 0; r < R; r++) for (let h = 0; h < H; h++) setCell(r, h, grid[r][h]); }

  // whole board (or some reels) drops out and the new grid drops in; fixed wristbands stay put
  // scatN: scatters already on the board (an Encore counts the held ones), so each landing chime climbs one step
  // the land: a squash on impact, a small rebound, settle (cells scale from their bottom edge)
  // v7: the land has weight. Premiums and specials hit hard (deep squash, a high rebound, a second small bounce); lows and the wild land light.
  const WEIGHT = v => { const s = sv(v); return s >= 0 && s <= 4 ? 2 : (s >= 5 && s <= 9) || s === WILD ? 0 : 1; };
  const LAND = (from, ease, w = 1) => w === 2 ? [{ transform: `translateY(${from}%)`, easing: ease }, { transform: 'translateY(0) scale(1.12, 0.8)', offset: 0.7, easing: 'ease-out' },
    { transform: 'translateY(-9%) scale(0.95, 1.07)', offset: 0.83, easing: 'ease-in' }, { transform: 'translateY(0) scale(1.04, 0.95)', offset: 0.92, easing: 'ease-out' }, { transform: 'translateY(0) scale(1, 1)' }]
    : w === 0 ? [{ transform: `translateY(${from}%)`, easing: ease }, { transform: 'translateY(0) scale(1.04, 0.92)', offset: 0.8, easing: 'ease-out' },
    { transform: 'translateY(-3%) scale(0.99, 1.02)', offset: 0.9, easing: 'ease-in-out' }, { transform: 'translateY(0) scale(1, 1)' }]
    : [{ transform: `translateY(${from}%)`, easing: ease }, { transform: 'translateY(0) scale(1.07, 0.86)', offset: 0.76, easing: 'ease-out' },
    { transform: 'translateY(-5%) scale(0.97, 1.05)', offset: 0.88, easing: 'ease-in-out' }, { transform: 'translateY(0) scale(1, 1)' }];
  // a premium's own land beat, on the reel stop: the hostess winks, the salt pile flashes its glitter
  // yokai symbol pass (2026-12-03): land is its own state (idle = small, land = medium, win = large). The wink stays an idle beat; on land the
  // hostess's head lifts toward you and settles; the loose part of each object lags the impact and settles after it; the wild's word goes quiet
  // and its crown bounces on its own. Parts add to their idle transform (composite add), so idle picks up with no jump.
  const LB = (el, sel, kf, ms, delay = 0, comp = 'add') => el.querySelectorAll(sel).forEach((p, i) => p.animate(kf, { duration: T(ms), delay: T(delay + i * 70), easing: 'cubic-bezier(.3,.7,.4,1)', composite: comp }));
  function symLand(el) {
    LB(el, '.p-model .pc', [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-4%) scale(1.05) rotate(-2deg)', offset: 0.3 }, { transform: 'translateY(1%) scale(0.99) rotate(0.8deg)', offset: 0.62 }, { transform: 'translateY(-0.4%) scale(1) rotate(-0.3deg)', offset: 0.82 }, { transform: 'translateY(0) scale(1)' }], 760, 40);
    LB(el, '.p-salt .spoon', [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-8deg) translateY(-4%)', offset: 0.28 }, { transform: 'rotate(3deg)', offset: 0.55 }, { transform: 'rotate(-1deg)', offset: 0.78 }, { transform: 'rotate(0deg)' }], 700, 90);
    el.querySelectorAll('.p-salt .tw').forEach((t, i) => i < 3 && t.animate([{ transform: 'scale(0) rotate(0deg)', opacity: 0 }, { transform: 'scale(1) rotate(45deg)', opacity: 1, offset: 0.4 }, { transform: 'scale(0) rotate(90deg)', opacity: 0 }], { duration: T(460), delay: T(160 + i * 60), easing: 'ease-out' }));
    LB(el, '.p-wristbands .bandtop', [{ transform: 'translateY(0) rotate(0deg)' }, { transform: 'translateY(-6%) rotate(-3deg)', offset: 0.3 }, { transform: 'translateY(1%) rotate(1deg)', offset: 0.58 }, { transform: 'translateY(-0.6%) rotate(-0.4deg)', offset: 0.8 }, { transform: 'translateY(0) rotate(0deg)' }], 720, 70);
    LB(el, '.p-vinyl .lab', [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-38deg)', offset: 0.35 }, { transform: 'rotate(8deg)', offset: 0.7 }, { transform: 'rotate(0deg)' }], 680, 50);
    LB(el, '.p-shades .part', [{ transform: 'translateY(0)' }, { transform: 'translateY(5%)', offset: 0.3 }, { transform: 'translateY(-1.5%)', offset: 0.6 }, { transform: 'translateY(0)' }], 620, 60);
    LB(el, '.wpc .wc-crown', [{ transform: 'translateY(0) rotate(0deg)' }, { transform: 'translateY(-7%) rotate(-4deg)', offset: 0.3 }, { transform: 'translateY(1.5%) rotate(2deg)', offset: 0.6 }, { transform: 'translateY(-0.5%) rotate(-0.6deg)', offset: 0.82 }, { transform: 'translateY(0) rotate(0deg)' }], 760, 80);
  }
  // QA (yokai symbol pass): fill the board with one symbol and play one event on every cell. 'land' drops each reel in with its weight and its land
  // beat; 'win' swells row 2 like a winner and plays its win act (no burst); anything else leaves the board idle
  function symQA(v, ev) {
    board.classList.remove('showwin');
    for (let r = 0; r < R; r++) for (let h = 0; h < H; h++) { const el = cells[r][h]; el.getAnimations().forEach(a => a.cancel()); el.classList.remove('act'); delete el.dataset.sw; el.style.transform = ''; el.style.zIndex = ''; setCell(r, h, v); }
    if (ev === 'land') for (let r = 0; r < R; r++) for (let h = 0; h < H; h++) { const el = cells[r][h], d = T(r * 90);
      el.animate(LAND(-480, 'cubic-bezier(.5,0,.9,.55)', WEIGHT(v)), { duration: T(420), delay: d, fill: 'forwards' });
      setTimeout(() => sv(v) === WILD ? buzzOn(el) : symLand(el), d + T(420) * 0.7); }
    if (ev === 'win') for (let r = 0; r < R; r++) { const el = cells[r][1]; setTimeout(() => { passFlash(el); swell(el, colOf(sv(v))); }, T(r * 70)); }
  }
  // anything that a tap or Space may cut short registers here (the drop-in, a tease)
  const skippers = new Set();
  function skipNow() { for (const f of [...skippers]) { try { f(); } catch (e) {} } }
  let teaseHits = 0;   // anticipation runs this session (the QA reads it)

  // whole board (or some reels) drops out and the new grid drops in; fixed wristbands stay put
  // scatN: scatters already on the board (an Encore counts the held ones), so each landing chime climbs one step.
  // Anticipation: once 2 VIP PASSES are down and reels are still to land, each of those reels waits, spins as a lit streak and lands slow.
  async function dropIn(grid, reels = [0, 1, 2, 3, 4, 5], scatN = 0, respin = false) {
    const live = [], timers = [], fxEls = [];
    const intro = board.classList.contains('intro');   // the venue intro dimmed the old board: it leaves dim
    if (intro) { for (const r of reels) for (let h = 0; h < H; h++) if (!(isBand(G[r][h]) && isBand(grid[r][h]))) cells[r][h].style.opacity = '0.12'; board.classList.remove('intro'); }
    board.classList.remove('showwin');
    // the landing plan: when each reel starts and stops (ms, already scaled)
    const plan = []; let seen = scatN, extra = 0, k = 0;
    let TEASE = respin ? 260 : reels.length === R ? 900 : 600;   // an ENCORE respin teases briskly (it was 600 ms a reel, 14 s rounds)
    { let sn = scatN, nt = 0; for (const r of reels) { if (sn >= 2 && sn < 6) nt++; if (grid[r].some(v => sv(v) === SCAT)) sn++; } if (nt) TEASE = Math.min(TEASE, Math.round(2500 / nt)); }   // roast 12-08 item 7: all the teased reels together wait about 2.5 s at most (a 4-reel tease ran 12.9 s for $1.80)
    reels.forEach((r, ri) => {
      const tease = seen >= 2 && seen < 6;
      if (tease) { extra += TEASE; k++; }
      const start = T(120 + ri * 70 + extra), dur = T(tease ? (respin ? 560 : 700) : 420);
      plan.push({ r, ri, tease, k: tease ? k : 0, start, dur, land: start + T(H * 18) + dur * 0.8, scat: grid[r].some(v => sv(v) === SCAT) });
      if (grid[r].some(v => sv(v) === SCAT)) seen++;
    });
    const nTease = k, firstTease = plan.find(p => p.tease);
    if (firstTease) teaseHits++;
    const at = (ms, f) => timers.push(setTimeout(f, ms));
    plan.forEach((p, i) => {
      at(p.land, () => {   // the reel stops: sound, chime, wild buzz-on, badge pop, the scatter flares
        AU.cue(i === plan.length - 1 && reels.length === R ? 'reel-stop-last' : 'reel-stop', p.r);
        if (p.scat) { AU.scatter(++scatN); const h = grid[p.r].findIndex(v => sv(v) === SCAT); if (h >= 0) { scatFlare(cells[p.r][h]); if ($('#dark').classList.contains('tdim')) cells[p.r][h].classList.add('traise'); } }
        for (let h = 0; h < H; h++) { if (sv(grid[p.r][h]) === WILD) buzzOn(cells[p.r][h]); else symLand(cells[p.r][h]); }
        if (p.tease) { AU.teaseEnd(p.k === nTease); const c = document.getElementById('tz' + p.r); if (c) c.classList.add('off'); }
      });
      if (p.tease) {   // every reel still to land spins as a streak; each one runs hot when the reel before it stops
        const prev = plan[i - 1], from = prev ? prev.land : 0;
        at(from, () => {
          if (p.k === 1) {
            for (const q of plan) if (q.tease) { const c = fxEl('tease', cellRect(q.r, 0, 1, H)); c.id = 'tz' + q.r; c.innerHTML = '<i></i>'; fxEls.push(c); }
            react('nate', 'point', Math.min(4000, (plan[plan.length - 1].land - from))); $('#machine').classList.add('teasing'); dimBoard(true);   // fix round 3: the board dims, the passes stay lit
          }
          const c = document.getElementById('tz' + p.r); if (c) c.classList.add('hot');
          AU.tease(p.k, p.k === nTease);
        });
      }
    });
    reels.forEach((r, ri) => {
      const p = plan[ri];
      for (let h = 0; h < H; h++) {
        if (isBand(G[r][h]) && isBand(grid[r][h])) { setCell(r, h, grid[r][h]); continue; }
        const old = cells[r][h];
        // wind-up: the old symbol lifts a touch, then drops out
        const a = old.animate([{ transform: 'translateY(0)', opacity: 1, easing: 'ease-out' }, { transform: 'translateY(-9%)', opacity: 1, offset: 0.28, easing: 'cubic-bezier(.55,0,1,.45)' }, { transform: 'translateY(460%)', opacity: 0.3 }],
          { duration: T(340), delay: T(ri * 40), fill: 'forwards' });
        live.push(a); a.finished.catch(() => {}).then(() => old.remove());
        const el = makeCell(grid[r][h], r, h); el.style.transform = 'translateY(-480%)';
        const b = el.animate(LAND(-480, p.tease ? 'cubic-bezier(.15,.55,.45,1)' : 'cubic-bezier(.5,0,.9,.55)', WEIGHT(grid[r][h])), { duration: p.dur, delay: p.start + T((H - h) * 18), fill: 'forwards' });
        live.push(b);
        cells[r][h] = el; G[r][h] = grid[r][h];
      }
    });
    // a tap or Space lands everything now
    const skip = () => { live.forEach(a => { try { a.finish(); } catch (e) {} }); timers.forEach(clearTimeout); timers.length = 0; fxEls.forEach(e => e.remove());
      if (nTease) AU.teaseEnd(true); AU.cue('reel-stop-last'); };
    skippers.add(skip);
    await Promise.all(live.map(a => a.finished.catch(() => {})));
    skippers.delete(skip);
    // let the last land timer run before cleaning up
    await new Promise(r => setTimeout(r, Math.max(0, plan.length ? plan[plan.length - 1].land - (plan[plan.length - 1].start + plan[plan.length - 1].dur + T(H * 18)) : 0) + 20));
    fxEls.forEach(e => e.remove()); if ($('#machine').classList.contains('teasing')) dimBoard(false); $('#machine').classList.remove('teasing');
    live.forEach(a => a.cancel());
    for (const r of reels) for (let h = 0; h < H; h++) cells[r][h].style.transform = '';
  }
  function scatFlare(el) {
    if (!el) return;
    el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: 0.3 }, { transform: 'scale(0.96)', offset: 0.65 }, { transform: 'scale(1)' }], { duration: T(520), easing: 'ease-out', composite: 'add' });
    const r = document.createElement('i'); r.className = 'ring'; el.appendChild(r);
    r.animate([{ transform: 'scale(0.4)', opacity: 1 }, { transform: 'scale(1.6)', opacity: 0 }], { duration: T(600), easing: 'ease-out' }).finished.catch(() => {}).then(() => r.remove());
  }

  // winners pop (with sparks in their colour), survivors fall, refills drop in (mirrors the engine's refill: fixed wristband cells never move)
  // v8: a winner the comet swelled (1.25x, winShow) bursts from there: it punches out and blows apart (expands and fades), a ring and sparks in its line colour; a left to right ripple
  // between(popDone): runs after the bursts, before the refill (the Encore's lights cut, a new wild reel's moment)
  async function tumbleTo(next, popped, between) {
    const pop = new Set(popped.map(([r, h]) => r * H + h));
    if (pop.size) { AU.cue('tumble-pop', tumbleN); if (liveTags.length || [...pop].some(i => cells[(i / H) | 0][i % H].dataset.sw)) AU.cue('win-pop', tumbleN); }
    const per = pop.size > 14 ? 5 : 9;
    if (liveTags.length) clearTags(300);
    let lastD = 0;
    const popDone = Promise.all([...pop].map(i => { const r = (i / H) | 0, h = i % H, el = cells[r][h];
      if (el.dataset.sw) {
        const col = el.dataset.lc || el.style.getPropertyValue('--c') || 'var(--text)', d = S.speed > 1 ? 0 : T(r * 22); lastD = Math.max(lastD, d);
        setTimeout(() => { sparks(r, h, col, per); const ring = fxEl('popring', cellRect(r, h)); ring.style.setProperty('--c', col);
          anim(ring, [{ transform: 'scale(0.5)', opacity: 0.95 }, { transform: 'scale(1.4)', opacity: 0 }], 260, { easing: 'cubic-bezier(.2,.7,.4,1)' }).then(() => ring.remove()); }, d + T(40));
        return anim(el, [{ transform: 'scale(1.25)', opacity: 1 }, { transform: 'scale(1.45)', opacity: 1, offset: 0.3 }, { transform: 'scale(1.85)', opacity: 0 }], 230, { delay: d, easing: 'cubic-bezier(.3,.6,.5,1)' }).then(() => el.remove());
      }
      setTimeout(() => sparks(r, h, el.style.getPropertyValue('--c') || 'var(--text)', per), T(110));
      return anim(el, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.32)', opacity: 1, offset: 0.35 }, { transform: 'scale(0)', opacity: 0 }], 320).then(() => el.remove()); }));
    // the refill starts while the last bursts are still fading (no empty beat between the pop and the drop)
    await Promise.race([popDone, new Promise(r => setTimeout(r, lastD + T(180)))]);
    if (between) await between(popDone);
    const jobs = [];
    for (let r = 0; r < R; r++) {
      let any = false; for (let h = 0; h < H; h++) if (pop.has(r * H + h)) any = true;
      if (!any) { for (let h = 0; h < H; h++) setCell(r, h, next[r][h]); continue; }
      const surv = [], targ = [];
      for (let h = H - 1; h >= 0; h--) { if (isBand(G[r][h])) continue; targ.push(h); if (!pop.has(r * H + h)) surv.push(h); }
      const nNew = targ.length - surv.length, col = cells[r].slice();
      targ.forEach((t, k) => {
        let el, from;
        if (k < surv.length) { el = cells[r][surv[k]]; from = -(t - surv[k]) * 100; place(el, r, t);
          const nv = shown(next[r][t], r); if (el.dataset.k !== key(nv)) { el.innerHTML = symHTML(nv); el.dataset.k = key(nv); } el.classList.toggle('scatter', sv(nv) === SCAT); }
        else { el = makeCell(next[r][t], r, t); from = -(nNew * 100 + 30); }
        col[t] = el; el.classList.remove('win', 'mark');
        if (from) { el.style.transform = `translateY(${from}%)`; jobs.push(anim(el, LAND(from, 'cubic-bezier(.5,0,.9,.55)', WEIGHT(next[r][t])), 320 + Math.abs(from) * 0.6, { easing: 'linear', delay: T(r * 30) })); }
      });
      cells[r] = col; G[r] = next[r].slice();
    }
    await Promise.all(jobs); await popDone;
    if (jobs.length) AU.cue('symbol-land');
    for (let r = 0; r < R; r++) for (let h = 0; h < H; h++) cells[r][h].style.transform = '';
  }
  let tumbleN = 0;   // the step the current tumble belongs to (pitch for tumble-pop)
  function cellRect(r, h, w = 1, hh = 1) { return { left: `calc(var(--cell) * ${r})`, top: `calc(var(--cell) * ${h})`, width: `calc(var(--cell) * ${w})`, height: `calc(var(--cell) * ${hh})` }; }
  function fxEl(cls, rect) { const d = document.createElement('div'); d.className = cls; Object.assign(d.style, rect); $('#fx').appendChild(d); return d; }

  // ---------- meter, banners, flash (flash peaks are capped low: no full-screen white-outs, s7 line 16) ----------
  function setMeter(n) { document.querySelectorAll('.seg').forEach(s => s.classList.toggle('on', +s.dataset.i <= n));
    for (const f of [$('#frame'), $('#cab')]) { f.classList.remove('build1', 'build2', 'build3'); if (n >= 1 && n <= 3) f.classList.add('build' + n); } }   // the marquee bulbs quicken with the build
  function setDropVal(text, cls) { const d = $('#dropVal'); d.textContent = text; d.className = cls || ''; }
  function resetMeter(bass) { setMeter(0); $('#frame').classList.remove('dropLive'); if (bass) setDropVal('BASS x' + bass, 'bass'); else setDropVal('', 'idle'); }   // idle: a dark display, no placeholder text
  // fix round 4 (judge 60 fix 4): a long title (THE PARTY MOVES, CHAMPAGNE SPRAY...) never runs off a phone. The plate is measured untransformed
  // (offsetWidth) and its title shrinks until the whole banner, at the flicker's 1.03 peak, fits the window with 8 px each side
  function fitBanner(b) {
    const t = b.querySelector('.t'); t.style.fontSize = ''; b.style.marginLeft = '';
    const avail = innerWidth - 16;
    for (let i = 0; i < 4; i++) { const w = b.offsetWidth * 1.03; if (w <= avail || !t.offsetWidth) break; t.style.fontSize = (parseFloat(getComputedStyle(t).fontSize) * Math.max(0.4, (avail / w) * 0.98)) + 'px'; }
    // the banner centres on its container: if that is off the window centre, nudge it back inside
    const host = b.offsetParent && b.offsetParent.getBoundingClientRect(); if (!host) return;
    const cx = host.left + host.width * 0.5, half = Math.min(b.offsetWidth * 1.03, avail) / 2;
    const dx = Math.max(8 + half - cx, 0) + Math.min(innerWidth - 8 - half - cx, 0); if (dx) b.style.marginLeft = dx + 'px';
  }
  // turbo sweep 12-08: on short screens a centre banner sat on the reels' WILD REEL tags; the tags step out while any banner is up and fade back after
  let bannersUp = 0;
  async function banner(...a) { bannersUp++; $('#app').classList.add('bannerUp');
    try { return await banner0(...a); } finally { if (--bannersUp <= 0) { bannersUp = 0; $('#app').classList.remove('bannerUp'); } } }
  async function banner0(t, s, ms = 900, cls = '', icon = null) {
    const b = $('#banner'); b.className = cls; b.querySelector('.t').textContent = t;
    const ic = b.querySelector('.ic'); ic.innerHTML = icon && AS.has(icon) ? img(icon, t) : ''; b.classList.toggle('hasic', !!ic.innerHTML);
    b.classList.toggle('artword', !!ic.innerHTML && /^tier-/.test(icon));   // a word drawn as art replaces the typed title
    b.querySelector('.s').textContent = s || ''; b.querySelector('.s').style.display = s ? '' : 'none';   // (this line sat inside the comment above in v4, so subtitles never showed)
    fitBanner(b);
    // fix round 2 (judge 55 item 8): a special's neon sign flickers on fast, holds, and snaps off (style.css #banner.special)
    // fix round 3 (judge 57 fix 3): the WILD REEL, trigger, retrigger, upgrade and ENCORE lines are neon signs too (#banner.neon)
    if (/\b(special|neon)\b/.test(cls)) { const C = 'translate(-50%,-50%)'; await anim(b, [{ opacity: 0, transform: C + ' scale(0.92)' }, { opacity: 1, transform: C + ' scale(1.03)', offset: 0.06 }, { opacity: 0.25, offset: 0.09 }, { opacity: 1, transform: C + ' scale(1)', offset: 0.12 }, { opacity: 0.55, offset: 0.15 }, { opacity: 1, offset: 0.18 }, { opacity: 1, transform: C + ' scale(1)', offset: 0.88 }, { opacity: 0, transform: C + ' scale(0.96)' }], ms, { easing: 'linear' }); return; }
    await anim(b, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(0.5)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1.08)', offset: 0.25 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.86 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(1.08)' }], ms, { easing: 'ease-out' });   // roast 12-08 item 10: a short clean exit, no large ghost over the next tumble
  }
  function flash(color = 'var(--text)', ms = 500, peak = 0.35) { const f = $('#flash'); f.style.background = color; return anim(f, [{ opacity: peak }, { opacity: 0 }], ms); }
  function shake(ms = 600, px = 14) { px = Math.min(9, px * 0.6 * Math.min(1, CELL / 110)); const kf = []; for (let i = 0; i < 10; i++) kf.push({ transform: `translate(${(Math.random() - 0.5) * px * 2}px, ${(Math.random() - 0.5) * px * 2}px)` }); kf.push({ transform: 'translate(0,0)' });
    return anim($('#board'), kf, ms, { easing: 'linear', fill: 'none' }); }   // the reels shake inside the stone frame: the frame, HUD and header never move or cross
  // turbo overlap sweep 12-08: under the board there is no free room on phones (MAX WIN plaque, then the bonus bar), so the pill never floats
  // there during a bonus: the message shows INSIDE the bonus bar (its chips step back for the moment, the bar keeps its size). Outside a bonus,
  // when the pill's own spot would touch the board (phone portrait) it takes the MAX WIN plaque's place for its life.
  let popTok = 0;
  function popup(html, ms = 900) {
    const tok = ++popTok, bb = $('#bonusbar'), pl = null;   // Oz 12-14: the MAX WIN plaque is gone; the pill that used to take its place now takes the bar's (below)
    if (bb.classList.contains('on')) { const m = $('#bbMsg'); m.innerHTML = html; bb.classList.add('msg');
      return anim(m, [{ opacity: 0, transform: 'translate(-50%, -50%) scale(0.85)' }, { opacity: 1, transform: 'translate(-50%, -50%) scale(1.05)', offset: 0.18 }, { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.85 }, { opacity: 0, transform: 'translate(-50%, -50%) scale(1)' }], ms)
        .then(() => { if (tok === popTok) { bb.classList.remove('msg'); if (pl) pl.style.opacity = ''; } }); }
    const p = $('#popup'); p.innerHTML = html; p.style.top = ''; if (pl) pl.style.opacity = '';
    const br = $('#board').getBoundingClientRect(), host = p.offsetParent && p.offsetParent.getBoundingClientRect();
    p.getAnimations().forEach(a => a.cancel()); const pr = p.getBoundingClientRect();
    if (host && pr.top < br.bottom + 2) p.style.top = (br.bottom + 3 - host.top) + 'px';   // phone portrait: the pill's own spot would touch the board, so it drops just under it
    // bugfix 2026-12-08 (review 4 item 5): it used to rise 30 px into the bottom row over a wristband value; now it grows from its top edge and drifts down
    return anim(p, [{ opacity: 0, transform: 'translate(-50%, -4px) scale(0.8)' }, { opacity: 1, transform: 'translate(-50%, 0) scale(1.08)', offset: 0.2 }, { opacity: 1, transform: 'translate(-50%, 2px) scale(1)', offset: 0.8 }, { opacity: 0, transform: 'translate(-50%, 8px)' }], ms).then(() => { if (tok === popTok && pl) pl.style.opacity = ''; }); }
  let cardResolve = null;
  function card(html, ms, cls = '') {
    return new Promise(res => { const c = $('#card'), b = c.querySelector('.cardbox'); b.className = 'cardbox ' + cls; b.innerHTML = html + '<div class="tap">TAP TO CONTINUE</div>'; c.classList.add('on');
      let done = false; const end = () => { if (done) return; done = true; c.classList.remove('on'); cardResolve = null; lockInput(); res(); };
      cardResolve = end; setTimeout(end, T(ms)); });
  }
  $('#card').addEventListener('click', () => cardResolve && cardResolve());

  // ---------- input lockout: after any overlay closes, presses are swallowed for a moment, so a press meant to skip never spins ----------
  let lockUntil = 0;
  const lockInput = (ms = 600) => { lockUntil = Math.max(lockUntil, performance.now() + ms); };
  const inputLocked = () => performance.now() < lockUntil;
  const overlayUp = () => ['#scene', '#tier', '#card', '#modeMenu', '#info', '#autoMenu', '#splash'].some(q => $(q) && $(q).classList.contains('on'));   // #splash: fix round 2
  // autoplay: BASE and HYPE only; stops on any bonus, a buy mode, or a short balance
  const AUTO = { n: 0 };

  // ---------- HUD ----------
  const BOLT = '<svg viewBox="0 0 12 20" aria-hidden="true"><path d="M7.5 0 0 11.5h4.6L3.2 20 12 7.6H7.1z"/></svg>';
  let winShown = 0;
  // roast 12-08 item 3: when a base spin ends on a tier card, the WIN box holds its old value through the tumbles so the card's count is the reveal
  let holdWin = false;
  function setWin(x) { winShown = x; if (!holdWin) $('#win').textContent = xb(x); }
  function hud() {
    $('#balance').textContent = fmt(S.balance); $('#bet').textContent = fmt(bet());
    const price = P.cfg.prices[S.mode];
    $('#modeName').textContent = S.mode === 'BASE' ? '' : MODE_INFO[S.mode][0]; $('#modeBtn').classList.toggle('armed', S.mode !== 'BASE');
    // the mode name in the cost line hides on phones (style.css .cn): the armed mode's chip on the buy slab already names it, and the
    // name widened the bet block into the WIN number (judge 55 item 2)
    $('#cost').innerHTML = price === 1 ? '' : `<span class="cn">${MODE_INFO[S.mode][0]} </span>${fmt(bet() * price)}`; $('#cost').classList.toggle('long', $('#cost').textContent.length > 14);
    $('#spin').disabled = S.busy && S.slam; $('#spin').classList.toggle('busy', S.busy); $('#app').classList.toggle('spinbusy', S.busy);
    const sp = $('#turbo'); sp.classList.toggle('on', S.speed > 0); sp.dataset.speed = S.speed;
    sp.setAttribute('aria-label', 'Speed: ' + ['normal', 'turbo', 'super turbo'][S.speed]);
    $('#sound').classList.toggle('off', !S.sound); $('#sound').setAttribute('aria-label', S.sound ? 'Sound on' : 'Sound off');
    $('#betDown').disabled = $('#betUp').disabled = S.busy || AUTO.n > 0;
    $('#modeBtn').disabled = S.busy || AUTO.n > 0;
    $('#autoBtn').classList.toggle('on', AUTO.n > 0); $('#autoN').textContent = AUTO.n > 0 ? AUTO.n : '';
    betRows();
  }
  // Oz 12-14: the bet can be changed inside the FEATURES menu and on the CONFIRM card too. One code path for all three places: stepBet moves S.betIdx
  // along BETS (the same ladder as the HUD buttons), repaints the HUD, and refreshes the open menu's prices. Never while a round is playing.
  function betRows() {
    const lock = S.busy || AUTO.n > 0;
    for (const [d, v, u] of [['#mmBetDown', '#mmBetVal', '#mmBetUp'], ['#cBetDown', '#cBetVal', '#cBetUp']]) {
      const D = $(d), V = $(v), U = $(u); if (!D || !V || !U) continue;
      V.textContent = fmt(bet()); D.disabled = lock || S.betIdx <= 0; U.disabled = lock || S.betIdx >= BETS.length - 1;
    }
  }
  function stepBet(dir) {
    if (S.busy || AUTO.n > 0) return false;
    const i = Math.min(BETS.length - 1, Math.max(0, S.betIdx + dir)); if (i === S.betIdx) return false;
    S.betIdx = i; hud();
    if ($('#modeMenu').classList.contains('on')) buildModeMenu();   // every price in the menu follows the bet
    return true;
  }
  const MODE_ART = { HYPE: [null, 'sym-scatter'], VIP: [null, 'sym-spray'], GUEST: [null, 'env-closed'], BEACH: ['cover-beach', 'sym-wild'], WAREHOUSE: ['cover-warehouse', 'sym-vinyl'], VOLTA: ['cover-volta', 'sym-wild'], BLACK: [null, 'sym-blackcard'] };
  // FEATURES menu (Oz 2026-12-10, Time's Up layout): SPINS = modes that stay on and change every spin; BONUS BUYS = one-shot buys.
  // Oz 12-14: everything is a toggle, like Time's Up. A buy asks CONFIRM / CANCEL the first time; on CONFIRM it is ARMED (S.mode stays on, the menu
  // closes) and every SPIN plays it at its price until it is tapped off (no confirm) or HYPE / another buy is armed. Only one mode is on at a time.
  const SPIN_MODES = ['BASE', 'HYPE'];
  const BUY_MODES = ['VIP', 'GUEST', 'BEACH', 'WAREHOUSE', 'VOLTA', 'BLACK'];
  function closeModeMenu() { $('#modeMenu').classList.remove('on'); lockInput(300); }
  async function buyFromMenu(m) {
    if (S.busy || confirmOpen) return;
    if (S.mode === m) { S.mode = 'BASE'; confirmedKey = ''; closeModeMenu(); hud(); return; }   // armed: tap again switches it off
    if (P.cfg.prices[m] * bet() > S.balance) return;
    const prev = S.mode; $('#modeMenu').classList.remove('on');
    S.mode = m; hud();
    const ok = await confirmBuy(m);
    if (!ok) { S.mode = prev; hud(); return; }
    confirmedKey = m + '@' + S.betIdx;   // armed: SPIN does not ask again at this bet
    hud();
  }
  function buildModeMenu() {
    const list = $('#modeList'); list.innerHTML = '';
    const sec = (title, cls) => { const s = document.createElement('section'); s.className = 'mmSec ' + cls; s.innerHTML = `<h3 class="mmSign">${title}</h3>`; const g = document.createElement('div'); g.className = 'mmGrid'; s.appendChild(g); list.appendChild(s); return g; };
    const buys = sec('BONUS BUYS', 'mmBuys'), spins = sec('SPINS', 'mmSpins');   // Oz 12-14: buys first, then spins
    for (const m of E.MODES) {
      const price = P.cfg.prices[m], isSpin = SPIN_MODES.includes(m), cost = price * bet();
      const MA = MODE_ART[m] || [], bgU = MA[0] && AS.has(MA[0]) ? AS.url(MA[0]) : '', icU = MA[1] && AS.has(MA[1]) ? AS.url(MA[1]) : '';
      const mult = price.toLocaleString('en-US') + 'x';
      if (isSpin) {
        const on = m === S.mode, b = document.createElement('button'); b.className = 'mmRow m-' + m + (on ? ' sel' : ''); b.dataset.mode = m;
        b.innerHTML = (icU ? `<img class="mi" src="${icU}" alt="" draggable="false">` : '<span class="mi"></span>') + `<span class="tx"><b>${MODE_INFO[m][0]}</b><small>${MODE_INFO[m][1]}</small></span><span class="px">${price === 1 ? 'normal bet' : mult + ' &middot; ' + fmt(cost)}</span><span class="tg">${on ? 'ON' : 'OFF'}</span>`;
        b.onclick = () => { S.mode = on && m !== 'BASE' ? 'BASE' : m; confirmedKey = ''; closeModeMenu(); hud(); };   // Oz 12-14: HYPE is a one-tap toggle; arming it turns a buy off
        spins.appendChild(b);
      } else {
        const on = m === S.mode, can = cost <= S.balance || on, c = document.createElement('div'); c.className = 'mmCard m-' + m + (can ? '' : ' off') + (on ? ' sel' : ''); c.dataset.mode = m;
        if (bgU) { c.style.setProperty('--mbg', `url("${bgU}")`); c.classList.add('hasbg'); }
        c.innerHTML = (icU ? `<img class="mi" src="${icU}" alt="" draggable="false">` : '') + `<b>${MODE_INFO[m][0]}</b><div class="pr"><span class="big">${fmt(cost)}</span><span class="mx">${mult}</span></div><small>${MODE_INFO[m][1]}</small><button class="mmBuy tg" type="button"${can ? '' : ' disabled'}>${on ? 'ON' : 'OFF'}</button>`;
        c.onclick = () => { if (can) buyFromMenu(m); };
        buys.appendChild(c);
      }
    }
    betRows();
  }

  // ---------- specials ----------
  // the cells a special acted on (for the bouncer: none, it changes the whole board)
  function specialCells(sp) {
    if (sp.special === 'glowstick' || sp.special === 'saltShaker') return sp.cells;
    if (sp.special === 'laser') return Array.from({ length: R }, (_, r) => [r, sp.row]);
    if (sp.special === 'champagneSpray') { const o = []; for (let r = sp.reel; r < sp.reel + sp.size; r++) for (let h = sp.row; h < sp.row + sp.size; h++) o.push([r, h]); return o; }
    if (sp.special === 'neonWild') return sp.wilds.map(w => [w.reel, w.row]);
    return [];
  }
  // did this special make a win on this spin? Read from the round record: the first tumble's winning cells.
  // The bouncer counts when the board it leaves pays; the others when one of their cells is in a winning way.
  function specialWins(sp, sr) {
    if (sp.special === 'blackCard') return true;
    const st = sr && sr.steps && sr.steps[0]; if (!st || st.phase === 'encore' || !st.popped || !st.popped.length) return false;
    if (sp.special === 'bouncer') return true;
    const won = new Set(st.popped.map(([r, h]) => r * H + h));
    return specialCells(sp).some(([r, h]) => won.has(r * H + h));
  }
  // a special that changes nothing gets a quiet cue: a short glow on its cells and its own sound, no banner
  function quietCue(sp) {
    const at = sp.special === 'bouncer' ? sp.removed : specialCells(sp);
    for (const [r, h] of at) { const el = cells[r] && cells[r][h]; if (el) { el.classList.remove('spcue'); void el.offsetWidth; el.classList.add('spcue'); setTimeout(() => el.classList.remove('spcue'), T(900)); } }
  }
  async function showSpecial(sp, sr) {
    const [title, sub] = SPECIAL_INFO[sp.special];
    if (sp.special === 'blackCard') {
      const el = cells[sp.reel][sp.row]; el.innerHTML = symHTML('black'); el.dataset.k = 'black'; AU.blackCard();
      await anim(el, [{ transform: 'scale(0) rotate(-30deg)' }, { transform: 'scale(1.4) rotate(5deg)', offset: 0.6 }, { transform: 'scale(1)' }], 600);
      flash('var(--gold)', 900, 0.4); shake(900, 20);
      react('hostess', 'bigwin'); react('nate', 'cheer');
      // bugfix 2026-12-08 (review 4 item 4): the plate used to sit on the board's middle, over the card it announces. The card itself is the
      // picture now (no icon), and the plate centres on the half of the board the card is not in
      const bn = $('#banner'), br = $('#board').getBoundingClientRect(), hr = bn.offsetParent ? bn.offsetParent.getBoundingClientRect() : { top: 0 };
      const cy = br.top + br.height * (sp.row < H / 2 ? 0.75 : 0.25) - hr.top; bn.style.top = cy + 'px';
      try { await banner('BLACK CARD', 'MAX WIN 69,420x', 2400, 'neon nc-gold black', null); } finally { bn.style.top = ''; }
      return;
    }
    const ICON = { bouncer: 'sym-bouncer', glowstick: 'sym-glowstick', saltShaker: 'sym-salt', laser: 'sym-laser', champagneSpray: 'sym-spray', neonWild: 'sym-wild' };
    const loud = specialWins(sp, sr);   // the full-board banner only when this special makes a win this spin
    let lbl = loud && sp.special !== 'bouncer' ? banner(title, sub, 1100, 'special sp-' + sp.special, ICON[sp.special]) : Promise.resolve();   // the bouncer is his own announcement
    const wildAt = (r, h) => { const v = G[r][h]; if (isBand(v) || sv(v) === SCAT) return; if (sv(v) === WILD) return; setCell(r, h, WILD); };
    if (sp.special === 'bouncer') {
      // the bouncer barges in and punches and kicks the cards off the board (js/bouncer.js, Oz 2026-12-02); the old banner, marks, thump and pause if his rig is missing
      // 66-preload-rigs: he is warmed on the loading screen; if a very slow line kept him past the 12 s cap, give him 1.5 s, then the old
      // banner (a spin never freezes on his download; he plays from the next Bouncer on)
      const bReady = !!window.AHBouncer && (AHBouncer.warmed || await Promise.race([AHBouncer.warm(), new Promise(r => setTimeout(() => r(false), 1500))]));
      const thrown = bReady ? await AHBouncer.play({ board: $('#board'), machine: $('#machine'), cells: sp.removed.map(([r, h]) => ({ el: cells[r][h], r, h })),
        k: () => T(1000) / 1000, slam: () => S.slam, sfx: n => AU.cue(n), shake: (ms, px) => shake(ms, px) }).catch(() => false) : false;
      if (!thrown) { if (loud) lbl = banner(title, sub, 1100, 'special sp-bouncer', ICON[sp.special]); sp.removed.forEach(([r, h]) => cells[r][h].classList.add('mark')); AU.cue('bouncer-thump'); await wait(500); }
      await lbl; await tumbleTo(sp.grid, sp.removed);
    } else if (sp.special === 'glowstick') {
      AU.cue('glowstick-crack', 'land');
      sp.cells.forEach(([r, h]) => { const el = cells[r][h]; el.innerHTML = symHTML('glow'); el.dataset.k = 'glow'; anim(el, [{ transform: 'scale(0.4)' }, { transform: 'scale(1)' }], 260); });
      await wait(700); AU.cue('glowstick-crack', 'reveal');
      await Promise.all(sp.cells.map(([r, h]) => anim(cells[r][h], [{ transform: 'rotateY(0)' }, { transform: 'rotateY(90deg)' }], 160).then(() => { setCell(r, h, sp.reveal); return anim(cells[r][h], [{ transform: 'rotateY(90deg)' }, { transform: 'rotateY(0)' }], 160); })));
      await lbl;
    } else if (sp.special === 'saltShaker') {
      AU.cue('salt-shaker-rattle'); await wait(350);
      for (const [r, h] of sp.cells) { setCell(r, h, WILD); anim(cells[r][h], [{ filter: 'brightness(3)', transform: 'scale(1.2)' }, { filter: 'brightness(1)', transform: 'scale(1)' }], 350); await wait(60); }
      await lbl;
    } else if (sp.special === 'laser') {
      const b = fxEl('beam', cellRect(0, sp.row, 6, 1)); AU.cue('laser-zap');
      await anim(b, [{ transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(1)', opacity: 1 }], 350);
      for (let r = 0; r < R; r++) wildAt(r, sp.row);
      await anim(b, [{ opacity: 1 }, { opacity: 0 }], 400); b.remove(); await lbl;
    } else if (sp.special === 'champagneSpray') {
      const b = fxEl('burst', cellRect(sp.reel, sp.row, sp.size, sp.size));
      AU.cue('champagne-pop'); if (sp.golden) { if (loud) banner('GOLDEN SPRAY', '3x3 wild block', 900, 'special sp-champagneSpray'); AU.cue('glass-clink'); }
      await anim(b, [{ transform: 'scale(0.2)', opacity: 1 }, { transform: 'scale(1.3)', opacity: 0.9 }], 380);
      for (let r = sp.reel; r < sp.reel + sp.size; r++) for (let h = sp.row; h < sp.row + sp.size; h++) wildAt(r, h);
      await anim(b, [{ opacity: 0.9 }, { opacity: 0 }], 350); b.remove(); await lbl;
    } else if (sp.special === 'neonWild') {
      for (const w of sp.wilds) { setCell(w.reel, w.row, { s: WILD, mult: w.mult }); buzzOn(cells[w.reel][w.row]); AU.cue('neon-buzz-on', w.mult);
        await anim(cells[w.reel][w.row], [{ transform: 'scale(0)' }, { transform: 'scale(1.35)', offset: 0.7 }, { transform: 'scale(1)' }], 420);
        if (w.mult >= 25 && loud) flash('var(--mag)', 300); }
      await lbl;
    }
    if (!loud) { S.quietSpecials = (S.quietSpecials || 0) + 1; if (sp.special !== 'bouncer') { quietCue(sp); await wait(450); } }
    else S.loudSpecials = (S.loudSpecials || 0) + 1;
  }

  // ---------- one step of the tumble: meter, the DROP, win flash ----------
  async function playStep(st, ctx) {
    setMeter(Math.min(st.step, 4)); tumbleN = st.step;
    if (st.drop && st.drop.hit) await dropMoment(st.drop.value, ctx.bass);
    else if (st.step <= 3) AU.step(st.step);   // the build: hats, filter, snare (audio/MUSIC-BRIEF.md)
    if (st.bassLevel) {
      if (ctx.bassShown && st.bassLevel > ctx.bassShown) AU.cue('bass-level-up', st.bassLevel);
      ctx.bassShown = st.bassLevel; setDropVal('BASS x' + st.bassLevel, 'bass'); liveBuild(ctx);
    }
    const win = st.popped.length ? st.popped : [];
    // win show v8 (Oz 2026-12-02, Sleigh Showdown reference + "the whole line cant show at once, it needs to be a trail"):
    // no dimming, no glow boxes. A comet per winning symbol runs left to right through its winning cells (heads split where ways fork),
    // each symbol flashes as the head passes, the pay tag sits where the head starts, and at the last reel the symbols swell to 1.25x and hold.
    // The burst (the pop) is the tumble's removal (tumbleTo).
    let tags = [];
    if (win.length) {
      tags = await winShow(st, win, ctx);
    } else {
      ctx.spinWin += st.pay; setWin(ctx.base + ctx.spinWin); liveBonusTotal(ctx); if (st.pay > 0) winReact(st.pay);
    }
    if (st.lit && st.lit.length) { st.lit.forEach(([r, h]) => $(`#slot${r}${h}`).classList.add('lit')); AU.cue('strobe-click', st.lit.length); }
    if (!tags.length && st.pay > 0) popup(`${xb(st.pay)}${st.mult > 1 ? `<span class="x">x${st.mult}</span>` : ''}`, 1000);
    liveBuild(ctx);
  }
  // a new wild reel (VOLTA / Yacht) lands after its step's winners have popped (fix 2026-12-02: its banner used to play over the still-swelled winners).
  // The reel turns WILD with its flash and banner as the burst ends, and the refill drops in under the banner.
  async function wildReelMoment(reels, ctx) {
    for (const r of reels) { addWildReel(r); liveBuild(ctx); reelFlash(r); AU.cue('strobe-click', 'reel'); AU.cue('crowd-cheer'); if (matchMedia('(max-aspect-ratio: 4/5)').matches) await wait(700); else await banner('WILD REEL', 'Reel ' + (r + 1) + ' is WILD for the rest of the bonus', 1100, 'neon', 'sym-wild'); }   // roast 12-08 item 11: on a phone the reel's own WILD REEL tag says it; the centre banner covered rows 2 to 4 on top of it
  }

  // ---------- win comets: canvas 2D over the board, additive glow, a tapered tail sampled behind the head ----------
  const winfx = document.createElement('canvas'); winfx.id = 'winfx'; $('#fx').appendChild(winfx);
  const wctx = winfx.getContext('2d');
  const RGB = {};   // palette triples read once from style.css :root (--x-rgb), so the canvas uses the same colours as the CSS
  function rgbOf(col) { const n = (/--([\w-]+)/.exec(col) || [, 'text'])[1]; if (!RGB[n]) RGB[n] = (getComputedStyle(document.documentElement).getPropertyValue('--' + n + '-rgb').trim() || '247 242 255').split(/\s+/).join(','); return RGB[n]; }
  const WSPERF = window.__wsPerf = { ticks: 0, ms: 0, max: 0 };   // comet draw cost (QA reads it)
  let liveTags = [];   // the step's pay tags: they stay up through the pop and leave with it (tumbleTo)
  function clearTags(ms = 200) { const t = liveTags; liveTags = []; t.forEach(d => anim(d, [{ opacity: 1 }, { opacity: 0 }], ms, { composite: 'replace' }).then(() => d.remove())); }
  // the cells one winning symbol pays on, reel by reel (that symbol or WILD, among the popped cells), and the comet's edges through them.
  // Edges join each cell to the nearest winning cell on the next reel (and every cell on the next reel to its nearest on this one),
  // so a ways win forks into separate heads where a reel holds more than one winner, without a crossing lattice.
  // A reel that turns wild on this step (newReels) keeps its winning cells (the engine clears their pop marks), so they count without popping.
  function wayGraph(sym, count, popSet, newReels) {
    const nodes = [];
    for (let r = 0; r < count; r++) { const n = []; for (let h = 0; h < H; h++) { const s = sv(shown(G[r][h], r)); if ((s === sym || s === WILD) && (popSet.has(r * H + h) || (newReels && newReels.includes(r)))) n.push(h); } if (!n.length) return null; nodes.push(n); }
    const ED = [], LEAD = 0.42, near = (arr, h) => arr.reduce((b, x) => Math.abs(x - h) < Math.abs(b - h) ? x : b, arr[0]);
    for (const h of nodes[0]) ED.push([0.5 - LEAD, h + 0.5, 0.5, h + 0.5]);
    for (let r = 0; r + 1 < count; r++) {
      const a = nodes[r], b = nodes[r + 1], seen = new Set();
      const add = (ha, hb) => { const k = ha * 8 + hb; if (seen.has(k)) return; seen.add(k); ED.push([r + 0.5, ha + 0.5, r + 1.5, hb + 0.5]); };
      for (const hb of b) add(near(a, hb), hb);
      for (const ha of a) if (![...seen].some(k => ((k / 8) | 0) === ha)) add(ha, near(b, ha));
    }
    const last = count - 1; for (const h of nodes[last]) ED.push([last + 0.5, h + 0.5, last + 0.5 + LEAD * 0.7, h + 0.5]);
    return { nodes, edges: ED, x0: 0.5 - LEAD, x1: last + 0.5 + LEAD * 0.7 };
  }
  // one frame of every live comet. x is in cells; the tail is the last TAIL cells of path behind the head. Alpha falls along x (a horizontal
  // gradient per pass, so it holds on any edge angle) and the width tapers by drawing the wide passes over a shorter stretch behind the head.
  const TAIL = 1.3;
  const PASSES = [[0.44, 0.34, 0.5], [0.18, 0.7, 0.8], [0.085, 0.95, 1], [0.034, 1, 1]];   // [width in cells, peak alpha, share of the tail]
  function drawComets(list) {
    const c = CELL, dpr = winfx._dpr; wctx.setTransform(dpr, 0, 0, dpr, 0, 0); wctx.clearRect(0, 0, R * c, H * c);
    wctx.globalCompositeOperation = 'lighter'; wctx.lineCap = 'round'; wctx.lineJoin = 'round';
    for (const k of list) {
      const hx = k.hx; if (hx === null) continue;
      const rgb = k.rgb, end = Math.min(hx, k.g.x1);
      PASSES.forEach(([wk, al, share], pi) => {
        const lo = hx - TAIL * share; if (end <= lo) return;
        const gr = wctx.createLinearGradient(lo * c, 0, hx * c, 0), col = pi === 3 ? '255,255,255' : rgb;
        gr.addColorStop(0, `rgba(${col},0)`); gr.addColorStop(0.6, `rgba(${col},${al * 0.45})`); gr.addColorStop(1, `rgba(${col},${al})`);
        wctx.strokeStyle = gr; wctx.lineWidth = c * wk; wctx.beginPath();
        for (const [x1, y1, x2, y2] of k.g.edges) {
          const a = Math.max(x1, lo), b = Math.min(x2, end); if (b <= a) continue;
          const dx = x2 - x1, Y = x => y1 + (y2 - y1) * (dx ? (x - x1) / dx : 0);
          wctx.moveTo(a * c, Y(a) * c); wctx.lineTo(b * c, Y(b) * c);
        }
        wctx.stroke();
      });
      if (hx <= k.g.x1) for (const [x1, y1, x2, y2] of k.g.edges) if (hx >= x1 && hx < x2) {   // the head: a hot white core in a coloured bloom, one per fork
        const py = (y1 + (y2 - y1) * (hx - x1) / (x2 - x1)) * c, px = hx * c, rr = c * 0.36, gr = wctx.createRadialGradient(px, py, 0, px, py, rr);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.4, `rgba(${rgb},0.65)`); gr.addColorStop(1, `rgba(${rgb},0)`);
        wctx.fillStyle = gr; wctx.beginPath(); wctx.arc(px, py, rr, 0, Math.PI * 2); wctx.fill();
      }
    }
  }
  function sizeWinfx() { const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(R * CELL * dpr), h = Math.round(H * CELL * dpr);
    if (winfx.width !== w || winfx.height !== h) { winfx.width = w; winfx.height = h; } winfx._dpr = dpr; }
  // the quick pulse on a symbol as the head passes it (on .sym, so the cell's own transform stays free for the swell; transform only, no filter repaints)
  function passFlash(el) { const s = el && el.querySelector('.sym'); if (!s) return;
    s.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.14)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: Math.max(90, T(240)), easing: 'ease-out' }); }
  // swell: 1.25x with a small overshoot over 0.15 s, held until the burst in tumbleTo
  function swell(el, col) { if (!el || el.dataset.sw) return; el.dataset.sw = '1'; el.dataset.lc = col; el.style.transformOrigin = '50% 50%'; el.style.zIndex = '4'; el.classList.add('act');   // yokai pass: the symbol's win act
    el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.33)', offset: 0.65 }, { transform: 'scale(1.25)' }], { duration: Math.max(50, T(150)), easing: 'cubic-bezier(.3,.8,.4,1)', fill: 'forwards' }); }
  async function winShow(st, win, ctx) {
    const popSet = new Set(win.map(([r, h]) => r * H + h));
    // one comet per winning symbol, biggest pay first
    const by = new Map();
    for (const w of (st.wins || [])) { const e = by.get(w.symbol) || { sym: w.symbol, count: 0, pay: 0 }; e.count = Math.max(e.count, w.count); e.pay += w.pay; by.set(w.symbol, e); }
    const list = [...by.values()].sort((a, b) => b.pay - a.pay).map(e => ({ ...e, g: wayGraph(e.sym, e.count, popSet, st.newWildReels), col: colOf(e.sym) })).filter(e => e.g);
    const together = S.speed > 0, stagger = together ? 0 : T(120);
    const v = 6.84 / Math.max(60, T(470));   // cells per ms: about 0.47 s across 6 reels on base
    sizeWinfx();
    // pay tags at the start of each line: a compact pill in the seam under reel 1's topmost winning cell (over it on the bottom row), left-aligned
    // where the comet enters (fix 2026-12-02: it used to sit inside the cell and cover its lower third on phones). The seam is the empty margin of
    // both cells (cell padding plus the art's own transparent edge, about 0.1 cell each side), so the pill covers no symbol. A second tag takes
    // the cell's other seam; when that is taken too it sits to the right of the first on the same seam.
    // fix round 1 (judge 55 item 13): tags never overlap. Each tag is a box in board px with a gap round it (its glow); it takes the
    // nearest free seam (under its way's first cell, then over it, then the other seams), left-aligned, or the first free spot to the
    // right of the tags already on that seam. No free spot: no tag (the WIN box still counts the money). Leftover tags from the step
    // before leave at once, so two steps' tags never share the board.
    document.querySelectorAll('#fx .paytag').forEach(e => { if (!liveTags.includes(e)) e.remove(); });
    const placed = []; liveTags = [];
    ctx.spinWin += st.pay; setWin(ctx.base + ctx.spinWin); liveBonusTotal(ctx); if (st.pay > 0) winReact(st.pay);
    const t0 = performance.now(), ks = list.map((e, i) => ({ ...e, rgb: rgbOf(e.col), start: i * stagger, hx: null, passed: new Set(), swelled: false, tag: false }));
    const placeTag = k => {
      if (liveTags.length >= 3) return;   // roast 12-08 item 12: the 3 biggest ways get a tag (5 in a row read as a price list over the symbols)
      const h = k.g.nodes[0][0], GAP = Math.max(6, Math.round(CELL * 0.06)), X0 = Math.max(2, Math.round(CELL * 0.04));
      const t = fxEl('paytag', {});
      t.style.setProperty('--c', k.col);
      t.innerHTML = `<em>${xb(k.pay)}</em>${st.mult > 1 ? `<span class="x">x${st.mult}</span>` : ''}`;
      const w = t.offsetWidth, th = t.offsetHeight;   // one layout read per tag, at its start
      const hits = (x, yc) => placed.some(p => x < p.r + GAP && p.l < x + w + GAP && yc - th / 2 < p.b + GAP / 2 && p.t < yc + th / 2 + GAP / 2);
      const rank = y => y === h + 1 ? 0 : y === h ? 1 : 2 + Math.abs(y - h);
      let spot = null;
      for (const y of [1, 2, 3].filter(y => y < H).sort((a, b) => rank(a) - rank(b))) {
        const yc = y * CELL, xs = [X0, ...placed.filter(p => Math.abs((p.t + p.b) / 2 - yc) < th + GAP).map(p => p.r + GAP)].sort((a, b) => a - b);
        const x = xs.find(x => x + w <= R * CELL - 2 && !hits(x, yc)); if (x !== undefined) { spot = { x, yc, y }; break; }
      }
      if (!spot) { t.remove(); return; }
      t.style.left = spot.x + 'px'; t.style.top = `calc(var(--cell) * ${spot.y})`;
      placed.push({ l: spot.x, r: spot.x + w, t: spot.yc - th / 2, b: spot.yc + th / 2 });
      t.animate([{ opacity: 0, transform: 'translate(0, -50%) scale(0.4)' }, { opacity: 1, transform: 'translate(0, -50%) scale(1.05)', offset: 0.7 }, { opacity: 1, transform: 'translate(0, -50%) scale(1)' }], { duration: Math.max(60, T(200)), fill: 'forwards', easing: 'ease-out' });
      liveTags.push(t);
    };
    if (ks.length) AU.cue('line-draw', ks.length);
    await new Promise(done => {
      const tick = () => {
        const now = performance.now() - t0; let live = false;
        for (const k of ks) {
          if (now < k.start) { live = true; continue; }
          if (!k.tag) { k.tag = true; placeTag(k); if (k.start > 0) AU.cue('line-draw', 'next'); }
          k.hx = k.g.x0 + (now - k.start) * v;
          for (let r = 0; r < k.count; r++) if (k.hx >= r + 0.5 && !k.passed.has(r)) { k.passed.add(r); for (const h of k.g.nodes[r]) passFlash(cells[r][h]); }
          if (!k.swelled && k.hx >= k.count - 0.5) { k.swelled = true; for (let r = 0; r < k.count; r++) for (const h of k.g.nodes[r]) if (popSet.has(r * H + h)) swell(cells[r][h], k.col); }
          if (k.hx < k.g.x1 + TAIL) live = true; else k.hx = null;
        }
        const tq = performance.now(); drawComets(ks); WSPERF.ticks++; WSPERF.ms += performance.now() - tq; WSPERF.max = Math.max(WSPERF.max, performance.now() - tq);
        if (live) requestAnimationFrame(tick); else { wctx.setTransform(1, 0, 0, 1, 0, 0); wctx.clearRect(0, 0, winfx.width, winfx.height); done(); }
      };
      requestAnimationFrame(tick);
    });
    // anything popped that no comet reached (a cell outside every way read) still swells, so every winner leaves the same way
    for (const [r, h] of win) swell(cells[r][h], cells[r][h].style.getPropertyValue('--c') || 'var(--text)');
    if (!ks.length) await wait(150);
    // the hold before the pop: a beat on base, longer for the DROP and for a big step, none on super turbo
    const big = st.pay >= 10 || st.step >= 4;
    if (S.speed < 2) await wait(big ? 380 : 200);
    return liveTags;
  }

  // ---------- characters: CSS on the stills until the rig lands; feet stay planted (every move is from the bottom centre) ----------
  const CH = { nate: $('.char.nate .act'), hostess: $('.char.hostess .act') };
  const LEAN = { nate: 1, hostess: -1 };   // toward the board
  // the hostess leads every win (Oz 2026-12-02); Nate only joins on bigger ones
  function winReact(x) {   // x = the step's pay in x bet
    react('hostess', x >= 5 ? 'jump' : 'cheer'); if (x >= 5) react('nate', 'cheer'); }
  function react(who, kind, ms) {
    if (who === 'both') { react('nate', kind, ms); react('hostess', kind, ms); return; }
    if (window.AHRig && AHRig.chars[who]) { AHRig.play(who, kind, ms); return; }   // the Rigby rigs (js/rig.js, assets/rig/INTEGRATION.md) when they mounted
    if (kind === 'bigwin') kind = 'cheer';   // the CSS stand-in has one celebration
    const el = CH[who]; if (!el) return; const d = LEAN[who];
    let kf, dur;
    if (kind === 'cheer') {   // squash, stretch up with a tilt, settle: a jump that never leaves the floor
      kf = [{ transform: 'none' }, { transform: 'scale(1.05, 0.93)', offset: 0.16 }, { transform: `scale(0.96, 1.07) rotate(${-2.5 * d}deg)`, offset: 0.36 },
        { transform: 'scale(1.03, 0.96)', offset: 0.56 }, { transform: `scale(0.99, 1.03) rotate(${0.8 * d}deg)`, offset: 0.74 }, { transform: 'none' }]; dur = 900;
    } else if (kind === 'toast') {   // the hostess lifts her glass: stretch up, lean back, the glass catches the light
      kf = [{ transform: 'none' }, { transform: `scale(0.99, 1.04) rotate(${-2.5 * d}deg)`, offset: 0.3 }, { transform: `scale(0.99, 1.04) rotate(${-2.5 * d}deg)`, offset: 0.75 }, { transform: 'none' }]; dur = 1500;
      const g = el.querySelector('.glint'); if (g) g.animate([{ transform: 'scale(0) rotate(0)', opacity: 0 }, { transform: 'scale(1.3) rotate(45deg)', opacity: 1, offset: 0.4 }, { transform: 'scale(0.6) rotate(90deg)', opacity: 0 }], { duration: T(900), delay: T(380), easing: 'ease-out' });
    } else if (kind === 'point') {   // Nate leans in toward the board and holds it while the reels tease
      const hold = Math.max(700, ms || 1200);
      kf = [{ transform: 'none' }, { transform: `rotate(${1.2 * d}deg) skewX(${-1.5 * d}deg) scale(1.02)`, offset: Math.min(0.3, 250 / hold) }, { transform: `rotate(${1.2 * d}deg) skewX(${-1.5 * d}deg) scale(1.02)`, offset: 0.85 }, { transform: 'none' }]; dur = hold;
      const p = el.querySelector('.point-ring'); if (p) p.animate([{ transform: 'scale(0.3)', opacity: 0.9 }, { transform: 'scale(1.6)', opacity: 0 }], { duration: 650, iterations: Math.max(1, Math.round(hold / 650)) });
      return el.animate(kf, { duration: hold, easing: 'ease-in-out' });
    } else return;
    return el.animate(kf, { duration: T(dur), easing: 'ease-out' });
  }

  // the bonus bar's running total follows the WIN box tumble by tumble (it used to jump only at the end of a spin)
  function liveBuild(ctx) {   // the bar's build (Bass, lit cells, wild reels) follows the board inside the spin too
    if (!ctx.inBonus) return; const v = $('#app').dataset.venue; if (v === 'Rooftop') return;
    $('#bbBuild').textContent = buildText({ litCells: [...document.querySelectorAll('.slot.lit')], wildReels: [...document.querySelectorAll('.wreel'), ...document.querySelectorAll('.armTag')], bassLevel: ctx.bassShown }, v);
  }
  function liveBonusTotal(ctx) { if (ctx.inBonus) $('#bbTotal').textContent = 'TOTAL WIN ' + xb(ctx.base + ctx.spinWin - (ctx.roundStart || 0)); }
  async function dropMoment(value, bass) {
    // one beat of silence (the music cuts), lights out with it; the picture hits when the track slams back in
    const beat = 60000 / AU.bpm();
    setMeter(4); AU.drop(T(beat) / 1000, value);
    const dk = $('#dark'); dk.classList.add('cut', 'on');
    await wait(beat);
    dk.classList.remove('on'); setTimeout(() => dk.classList.remove('cut'), 120);
    $('#frame').classList.add('dropLive');
    flash('var(--mag)', 650, 0.28); shake(700, 18); react('hostess', 'jump'); react('nate', 'cheer');   // s7 line 16: a soft accent bloom, never a black-to-white strobe
    if (bass) setDropVal('BASS x' + value, 'bass'); else setDropVal('DROP x' + value, 'live');
    await banner('DROP!', bass ? 'BASS x' + value : 'x' + value, 1500, 'drop', 'tier-drop');
  }

  // ---------- wild reels and lit cells (VOLTA / Yacht) ----------
  // polish-away (s7 line 19): the WILD REEL tag sat over the crown and top of the reel's first WILD for the rest of the bonus. It now announces the
  // reel (shown when the reel turns, about 2.6 s, then fades); the lit reel itself and the bar's WILD REELS count carry it after that.
  function addWildReel(r) { const fresh = !WREELS.has(r);
    if (fresh) { WREELS.add(r); for (let h = 0; h < H; h++) if (cells[r] && cells[r][h]) setCell(r, h, G[r][h]); }
    if (document.getElementById('wr' + r)) return;
    const d = document.createElement('div'); d.className = 'wreel'; d.id = 'wr' + r; d.style.left = `calc(var(--cell) * ${r})`; $('#slots').appendChild(d);
    if (!fresh) return;
    const t = document.createElement('div'); t.className = 'wreelTag'; t.id = 'wrt' + r; t.textContent = 'WILD REEL'; t.style.left = `calc(var(--cell) * ${r})`; $('#fx').appendChild(t); fitTag(t);
    setTimeout(() => { if (!t.isConnected) return; t.classList.add('out'); setTimeout(() => t.remove(), 420); }, Math.max(900, T(2600))); }
  // fix round 5 (phone landscape, 844x390): two wild reels side by side drew their WILD REEL tags over each other (the pill was wider than a reel).
  // Each tag now keeps inside its own reel: CSS caps it at the reel width less 6 px, its font shrinks to fit on one line down to 9 px, and below
  // that it breaks onto two lines (WILD over REEL) at the largest size that fits (down to 7 px). Refit on every layout.
  function fitTag(t) {
    if (!t || !t.isConnected) return; t.style.fontSize = ''; t.classList.remove('two');
    const avail = CELL - 6; if (!t.offsetWidth || avail <= 0) return;
    const shrink = min => { let fs = parseFloat(getComputedStyle(t).fontSize);
      for (let i = 0; i < 10 && t.scrollWidth > avail + 0.5 && fs > min; i++) { fs = Math.max(min, Math.floor(fs * avail / t.scrollWidth * 10) / 10 - 0.2); t.style.fontSize = fs + 'px'; } };
    shrink(9); if (t.scrollWidth <= avail + 0.5) return;   // one line while it reads at 9 px or more
    t.style.fontSize = ''; t.classList.add('two'); shrink(7);   // else two lines, as large as REEL allows
  }
  function fitTags() { document.querySelectorAll('.wreelTag').forEach(fitTag); }
  // the wild-reel moment lights that reel only (it used to wash the whole screen cyan)
  function reelFlash(r) { const f = fxEl('reelflash', cellRect(r, 0, 1, H));
    anim(f, [{ opacity: 0.95 }, { opacity: 0.6, offset: 0.3 }, { opacity: 0 }], 700).then(() => f.remove()); }
  function clearBuild() { document.querySelectorAll('.slot.lit').forEach(s => s.classList.remove('lit')); document.querySelectorAll('.wreel, .wreelTag').forEach(e => e.remove());
    if (WREELS.size) { const was = [...WREELS]; WREELS.clear(); for (const r of was) for (let h = 0; h < H; h++) if (cells[r] && cells[r][h]) setCell(r, h, G[r][h]); } }
  function syncBuild(sr) {
    if (sr.litCells) { document.querySelectorAll('.slot.lit').forEach(s => s.classList.remove('lit')); sr.litCells.forEach(([r, h]) => $(`#slot${r}${h}`).classList.add('lit')); }
    if (sr.wildReels) { document.querySelectorAll('.wreel').forEach(e => e.remove()); sr.wildReels.forEach(addWildReel); }   // an announcing tag finishes its own fade
    if (sr.wildReelsNext) { document.querySelectorAll('.armTag').forEach(e => { if (!sr.wildReelsNext.includes(+e.dataset.r)) e.remove(); }); sr.wildReelsNext.forEach(armReel); }
  }
  // math v5 (Oz 2026-12-10): a reel that wins its strobe roll is armed; it drops in as a full WILD reel on the first drop of the next spin.
  // Until then it keeps its lights and a WILD NEXT SPIN tag.
  function armReel(r) { if (document.getElementById('wra' + r)) return; const t = document.createElement('div'); t.className = 'wreelTag armTag'; t.id = 'wra' + r; t.dataset.r = r;
    t.textContent = 'WILD NEXT SPIN'; t.style.left = `calc(var(--cell) * ${r})`; $('#fx').appendChild(t); fitTag(t); }

  // ---------- one spin record ----------
  async function playSpin(sr, ctx) {
    ctx.spinWin = 0; ctx.bass = sr.bassLevel !== undefined;
    const bassStart = ctx.bass ? (sr.steps && sr.steps.length && sr.steps[0].bassLevel) || ctx.bassNow || sr.bassLevel : null;
    ctx.bassShown = bassStart || null;
    resetMeter(bassStart);
    AU.spinStart();
    await dropIn(sr.grid);
    if (sr.wildReelsIn && sr.wildReelsIn.length) { for (const r of sr.wildReelsIn) { const a = document.getElementById('wra' + r); if (a) a.remove(); reelFlash(r); }
      AU.cue('strobe-click', 'roll'); sr.wildReelsIn.forEach(addWildReel); await wait(T(500)); }
    const friendSet = new Set((sr.friends || []).map(c => c.reel * H + c.row));
    if (sr.wristbands) { const nw = sr.wristbands.filter(b => b.new && !friendSet.has(b.reel * H + b.row)); if (nw.length) AU.cue('wristband-snap', nw.length);
      for (const b of nw) anim(cells[b.reel][b.row], [{ transform: 'scale(1.5)', filter: 'brightness(2)' }, { transform: 'scale(1)', filter: 'brightness(1)' }], 500);
      if (nw.length) await wait(500); }
    if (sr.friends && sr.friends.length) await friendsMoment(sr.friends);
    if (sr.bandUp) await bandUpMoment(sr.bandUp);
    if (sr.nate && !sr.nate.lastCall && cells[sr.nate.reel]) { const c = cells[sr.nate.reel][sr.nate.row]; AU.cue('glass-clink', 'nate'); react('nate', 'point');
      await anim(c, [{ transform: 'scale(0.3) rotate(-12deg)', filter: 'brightness(2.2)' }, { transform: 'scale(1.18) rotate(4deg)', filter: 'brightness(1.5)', offset: 0.6 }, { transform: 'scale(1)', filter: 'brightness(1)' }], 560); }
    for (const sp of sr.specials) await showSpecial(sp, sr);
    if (sr.black) { ctx.spinWin = P.cap; return; }
    if (sr.gridAfterSpecials) syncBoard(sr.gridAfterSpecials);
    let encDone = false;
    const steps = sr.steps || [];
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      if (st.phase === 'encore' && !encDone) { await encore(sr.encore); encDone = true; }
      await playStep(st, ctx);
      if (st.strobeRolls) for (const ro of st.strobeRolls) await strobeRoll(ro, ctx);
      if (st.armedWildReels) { st.armedWildReels.forEach(armReel); liveBuild(ctx); }
      const nx = steps[i + 1];
      let next, cut = false, wrShow = null;
      if (nx && nx.phase === st.phase) next = nx.grid;
      else if (st.phase === 'spin' && sr.encore) {   // the board between the last tumble and the Encore is not in the record:
        // the pay tags stay up through the pop like every other win, then the lights cut before the refill,
        // so the respun reels' gaps (hidden blanks) fall in the dark, never on a lit board
        next = sr.encore.grid.map((col, r) => sr.encore.reels.includes(r) ? fillBlank(r, st.popped) : col.slice());
        cut = true;
      } else next = sr.finalGrid;
      const wr = st.newWildReels && st.newWildReels.length ? st.newWildReels : null;
      await tumbleTo(next, st.popped, (cut || wr) ? async popDone => {
        if (cut) { await popDone; await lightsOff(); }
        if (wr) { await popDone; wrShow = wildReelMoment(wr, ctx); }
      } : null);
      if (wrShow) await wrShow;
      if ($('#dark').classList.contains('on')) document.querySelectorAll('.cell.scatter').forEach(c => c.classList.add('raised'));
    }
    if (sr.encore && !encDone) await encore(sr.encore);
    AU.spinEnd();
    syncBoard(sr.finalGrid);
    syncBuild(sr);
    if (ctx.onSync) ctx.onSync(sr);
    if (sr.bassLevel) { ctx.bassNow = sr.bassLevel; setDropVal('BASS x' + sr.bassLevel, 'bass'); }
    const nateAmt = sr.nate ? sr.nate.collected : 0;
    if (sr.nate && nateAmt > 0) await nateCollect(sr.nate, ctx, true);
    else if (!sr.nate && sr.collected > 0) {
      ctx.spinWin += sr.collected;
      document.querySelectorAll('.sym.band').forEach(e => anim(e.parentElement, [{ transform: 'scale(1)' }, { transform: 'scale(1.25)', filter: 'brightness(2)' }, { transform: 'scale(1)' }], 600));
      setWin(ctx.base + ctx.spinWin); liveBonusTotal(ctx); AU.cue('glass-clink', 'collect');
      await popup(`NATE COLLECTS <em>${xb(sr.collected)}</em>`, 1100);   // at the board's foot: never covers a row
    }
  }
  // ---------- Beach v4 moments (Oz 2026-12-09: wristbands get collected; Nate x2, the Bouncer bumps one, the girls bring more) ----------
  // a ghost copy of a cell flies from one board rect to another (fx layer, so it never moves the real cell)
  function flyCell(fromEl, toRect, ms, delay = 0) {
    const a = fromEl.getBoundingClientRect(), fx = $('#fx'), fr = fx.getBoundingClientRect(), g = fromEl.cloneNode(true);
    g.className = 'cell flyghost'; Object.assign(g.style, { position: 'absolute', left: (a.left - fr.left) + 'px', top: (a.top - fr.top) + 'px', width: a.width + 'px', height: a.height + 'px', margin: 0, zIndex: 30, pointerEvents: 'none' });
    fx.appendChild(g); const dx = toRect.left + toRect.width / 2 - (a.left + a.width / 2), dy = toRect.top + toRect.height / 2 - (a.top + a.height / 2);
    return anim(g, [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 30}px) scale(0.8)`, opacity: 1, offset: 0.5 }, { transform: `translate(${dx}px,${dy}px) scale(0.35)`, opacity: 0.2 }], ms, { delay, easing: 'ease-in' }).then(() => g.remove());
  }
  async function nateCollect(n, ctx, add) {
    if (n.lastCall) await banner('LAST CALL', 'Nate collects every wristband', 1300, 'neon nc-gold', 'sym-nate');
    react('nate', 'point'); react('hostess', 'cheer');
    const bands = [...document.querySelectorAll('.sym.band')].map(e => e.parentElement);
    const tgtEl = (n.reel != null && cells[n.reel]) ? cells[n.reel][n.row] : document.querySelector('.char.nate') || $('#board');
    const tr = tgtEl.getBoundingClientRect(), ms = 620;
    bands.forEach(b => anim(b, [{ filter: 'brightness(1)' }, { filter: 'brightness(2.2)' }, { filter: 'brightness(1)' }], ms));
    await Promise.all(bands.map((b, k) => flyCell(b, tr, ms, T(Math.min(k * 45, 400)))));
    if (n.reel != null && cells[n.reel]) anim(cells[n.reel][n.row], [{ transform: 'scale(1)' }, { transform: 'scale(1.3)', filter: 'brightness(2)' }, { transform: 'scale(1)' }], 420);
    if (add) { ctx.spinWin += n.collected; setWin(ctx.base + ctx.spinWin); liveBonusTotal(ctx); }
    AU.cue('glass-clink', 'collect'); AU.cue('crowd-cheer');
    await popup(`NATE COLLECTS<span class="x">x${n.x || 2}</span> <em>${xb(n.collected)}</em>`, 1200);
  }
  // the hostess waves her friends in: 2 to 4 wristbands slide in from her side of the board
  async function friendsMoment(fr) {
    react('hostess', 'toast'); AU.cue('crowd-cheer');
    const pl = popup(`SHE BROUGHT HER FRIENDS <em>+${fr.length}</em>`, 1200);
    const off = $('#board').getBoundingClientRect().width * 0.9;
    await Promise.all(fr.map((c, k) => { const el = cells[c.reel] && cells[c.reel][c.row]; if (!el) return null; AU.cue('wristband-snap', 1);
      return anim(el, [{ transform: `translateX(${off}px) rotate(18deg)`, opacity: 0 }, { transform: 'translateX(-6%) rotate(-4deg)', opacity: 1, offset: 0.75 }, { transform: 'translateX(0) rotate(0deg)', opacity: 1 }], 520, { delay: T(110) * k, easing: 'ease-out' }); }));
    await pl;
  }
  // the Bouncer steps up to one wristband and flicks it up a value
  async function bandUpMoment(u) {
    const el = cells[u.reel] && cells[u.reel][u.row]; if (!el) return;
    setCell(u.reel, u.row, { s: BAND, value: u.from });
    const c = cells[u.reel][u.row], r = c.getBoundingClientRect(), fx = $('#fx'), fr = fx.getBoundingClientRect();
    const b = document.createElement('img'); b.className = 'bandBouncer'; b.alt = ''; b.src = AS.url('splash-bouncer');
    const fromLeft = u.reel >= 3, h = r.height * 1.5;
    Object.assign(b.style, { position: 'absolute', height: h + 'px', top: (r.top - fr.top + r.height - h) + 'px', left: (fromLeft ? r.left - fr.left - h * 0.82 : r.right - fr.left - h * 0.12) + 'px', zIndex: 31, pointerEvents: 'none', transform: fromLeft ? 'scaleX(-1)' : '' });
    fx.appendChild(b); const sx = fromLeft ? 'scaleX(-1) ' : '', d = (fromLeft ? -1 : 1) * h;
    await anim(b, [{ transform: sx + `translateX(${d * 0.6}px)`, opacity: 0 }, { transform: sx + 'translateX(0)', opacity: 1 }], 300, { easing: 'ease-out' });
    AU.cue('bouncer-thump'); shake(160, 5);
    await anim(c, [{ transform: 'rotateY(0deg) scale(1)' }, { transform: 'rotateY(90deg) scale(1.15)' }], 170);
    setCell(u.reel, u.row, { s: BAND, value: u.to });
    const c2 = cells[u.reel][u.row];
    await anim(c2, [{ transform: 'rotateY(-90deg) scale(1.15)', filter: 'brightness(2)' }, { transform: 'rotateY(0deg) scale(1)', filter: 'brightness(1)' }], 220);
    const pl = popup(`BOUNCER <em>${xb(u.from)} &rarr; ${xb(u.to)}</em>`, 1100);
    await wait(650);
    await anim(b, [{ transform: sx + 'translateX(0)', opacity: 1 }, { transform: sx + `translateX(${d * 0.6}px)`, opacity: 0 }], 300, { easing: 'ease-in' }); b.remove();
    await pl;
  }
  // VOLTA v4: a fully lit reel rolls (1 in 3). Hit: the WILD REEL moment follows after the pop (newWildReels). Miss: the reel shorts out and goes dark.
  async function strobeRoll(ro, ctx) {
    const slots = [0, 1, 2, 3].map(h => $(`#slot${ro.reel}${h}`)).filter(Boolean), ms = 150;
    AU.cue('strobe-click', 'roll');
    for (let k = 0; k < 3; k++) { slots.forEach(e => e.classList.remove('lit')); await wait(ms * 0.45); slots.forEach(e => e.classList.add('lit')); await wait(ms); }
    if (ro.hit) return;
    // Oz 2026-12-10 ("make a visible blackout effect that shows they didn't go live"): a power surge (the reel flashes white, sparks jump off
    // its top), then the reel's lights fail: the column flickers and drops to black with a dead-bulb SHORTED in it, holds, and the power
    // comes back with the lights off.
    AU.cue('bouncer-thump'); slots.forEach(e => { e.classList.remove('lit'); e.classList.add('short'); setTimeout(() => e.classList.remove('short'), Math.max(500, T(900))); });
    const bo = document.createElement('div'); bo.className = 'blackout'; bo.style.left = `calc(var(--cell) * ${ro.reel})`;
    bo.innerHTML = '<b>SHORTED</b>' + Array.from({ length: 7 }, (_, i) => `<i style="--sx:${((i - 3) * 14 + (Math.random() * 10 - 5)).toFixed(0)}px;--sy:${(-30 - Math.random() * 40).toFixed(0)}px;--sd:${(Math.random() * 0.08).toFixed(2)}s"></i>`).join('');
    $('#fx').appendChild(bo);

    anim(bo, [{ opacity: 0, background: 'rgb(255 255 255 / 0.55)' }, { opacity: 1, background: 'rgb(255 255 255 / 0.55)', offset: 0.06 },
      { opacity: 1, background: 'rgb(6 4 10 / 0.9)', offset: 0.14 }, { opacity: 0.35, background: 'rgb(6 4 10 / 0.9)', offset: 0.2 },
      { opacity: 1, background: 'rgb(6 4 10 / 0.9)', offset: 0.26 }, { opacity: 0.55, background: 'rgb(6 4 10 / 0.9)', offset: 0.31 },
      { opacity: 1, background: 'rgb(6 4 10 / 0.92)', offset: 0.36 }, { opacity: 1, background: 'rgb(6 4 10 / 0.92)', offset: 0.82 },
      { opacity: 0, background: 'rgb(6 4 10 / 0.92)' }], 1600).then(() => bo.remove());
    shake(140, 4);
    liveBuild(ctx); await wait(Math.max(380, T(700)));
  }
  function fillBlank(r, popped) {   // survivors of reel r compacted down, gaps as blanks
    const pop = new Set(popped.filter(p => p[0] === r).map(p => p[1])); const surv = [];
    for (let h = H - 1; h >= 0; h--) if (!pop.has(h)) surv.push(G[r][h]);
    const col = new Array(H).fill('blank'); let k = 0; for (let h = H - 1; h >= 0 && k < surv.length; h--) col[h] = surv[k++];
    return col;
  }
  // fix round 3 (judge 57 fix 10): a softer dim (#dark.tdim) for the tease and the trigger; the landed VIP PASSES sit above it (.traise).
  // Kept apart from #dark.on, which ENCORE and the DROP own.
  function dimBoard(on) {
    $('#dark').classList.toggle('tdim', on);
    if (on) document.querySelectorAll('.cell.scatter').forEach(c => c.classList.add('traise'));
    else document.querySelectorAll('.cell.traise').forEach(c => c.classList.remove('traise'));
  }
  async function lightsOff() {   // ENCORE: the lights cut, only the two VIP passes stay lit
    if ($('#dark').classList.contains('on')) return;
    document.querySelectorAll('.cell.scatter').forEach(c => c.classList.add('raised'));
    clearTags(); $('#dark').classList.add('on'); AU.cue('encore-hum'); await wait(400);
  }
  async function encore(enc) {
    await lightsOff();
    document.querySelectorAll('.cell.scatter').forEach(c => c.classList.add('raised'));
    await banner('ENCORE', 'Run it back', 1000, 'neon nc-mag');
    AU.cue('record-scratch', 'encore');
    const held = G.filter((col, r) => !enc.reels.includes(r) && col.some(v => sv(v) === SCAT)).length;
    await dropIn(enc.grid, enc.reels, held, true);
    document.querySelectorAll('.cell.scatter').forEach(c => c.classList.add('raised'));
    await wait(250);
    $('#dark').classList.remove('on'); document.querySelectorAll('.cell.raised').forEach(c => c.classList.remove('raised'));
    if (enc.bonus) { AU.cue('crowd-cheer', 'encore'); await banner('ENCORE HIT', enc.scatters + ' VIP PASSES', 1100, 'neon nc-gold', 'sym-scatter'); }   // a missed ENCORE ends quietly (Oz 12-14: no crowd "aww")
  }

  // ---------- bonus ----------
  // the venue background: two layers crossfade, so a venue change never shows a seam
  const bgL = [$('#bgA'), $('#bgB')]; let bgI = 0, bgUrl = '';
  function setBg(url) { if (!url || url === bgUrl) return; bgUrl = url; const nx = bgL[1 - bgI]; nx.style.backgroundImage = `url("${url}")`; nx.classList.add('on'); bgL[bgI].classList.remove('on'); bgI = 1 - bgI; }
  const venueArt = v => 'bg-' + v.toLowerCase();
  const venueBg = v => AS.url(AS.has(venueArt(v)) ? venueArt(v) : 'bg-rooftop');
  function setVenue(v) {
    const app = $('#app'); app.dataset.venue = v; $('#venueName').textContent = VENUE_INFO[v][0];   /* Oz 12-14: just the venue name, no STROBE after it */ if (app.classList.contains('cast')) layout();
    app.classList.toggle('ownbg', v !== 'Rooftop' && AS.has(venueArt(v))); app.classList.toggle('artbg', AS.has(venueArt(v))); setBg(venueBg(v));
  }
  const TITLE_ART = { Beach: null /* v7: no title art, the intro shows the text title WILD REEL */, Warehouse: 'title-bassdrop', VOLTA: 'title-strobe', Yacht: 'title-afterparty' };
  function buildText(sr, v) {
    if (v === 'Beach') { const w = ((sr && sr.wildReels) ? sr.wildReels.length : 0) + ((sr && sr.wildReelsNext) ? sr.wildReelsNext.length : 0); return w >= 1 ? 'WILD REELS 1/1 · MAXED' : 'WILD REELS 0/1'; }   // v7 (12-14): the Beach bonus is a weaker Strobe, one wild reel at most
    if (v === 'Warehouse') return (sr && sr.bassLevel) ? 'BASS x' + sr.bassLevel : 'BASS BUILDS';
    // roast 12-08 item 9: only reels 2 and 3 can turn WILD, so the chip counts to 2 and says MAXED once both are (it sat at LIT 24/24 for 7 spins)
    if (v === 'VOLTA') { const w = ((sr && sr.wildReels) ? sr.wildReels.length : 0) + ((sr && sr.wildReelsNext) ? sr.wildReelsNext.length : 0); return w >= 2 ? 'WILD REELS 2/2 · MAXED' : `WILD REELS ${w}/2`; }   // Oz 12-14: the LIT x/24 count left the bar
    if (v === 'Yacht') return `${(sr && sr.bassLevel) ? 'BASS x' + sr.bassLevel : 'BASS BUILDS'} · WILD REELS ${(sr && sr.wildReels) ? sr.wildReels.length : 0}`;
    return '';
  }
  // a full-screen scene (bonus intro, bonus end). press: waits for a tap, Space or Enter. onTap returns true to keep it open (skip a count first).
  let sceneResolve = null;
  function scene(cls, html, { press = false, auto = 0, onTap = null, onClose = null, bg = null } = {}) {
    return new Promise(res => {
      const sc = $('#scene'), body = sc.querySelector('.sbody'), sbg = sc.querySelector('.sbg');
      sc.getAnimations().forEach(a => a.cancel());
      sbg.style.backgroundImage = bg ? `url("${bg}")` : '';
      body.innerHTML = html; sc.className = 'on ' + cls;
      sc.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T(450), easing: 'ease-out' });
      body.animate([{ transform: 'scale(0.86)', opacity: 0 }, { transform: 'scale(1.03)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: T(620), delay: T(120), easing: 'ease-out', fill: 'backwards' });
      let done = false, tm = 0;
      const end = () => {
        if (done) return; if (onTap && onTap()) return; done = true; sceneResolve = null; clearTimeout(tm); lockInput(900);
        if (onClose) onClose();
        sc.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T(480), easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {}).then(() => { sc.className = ''; sc.getAnimations().forEach(a => a.cancel()); res(); });
      };
      const t0 = performance.now(); sceneResolve = () => { if (performance.now() - t0 < 1000) return; end(); };   // a press in the first 1 s (meant for the card before) never closes it
      if (auto) tm = setTimeout(() => { onTap = null; end(); }, T(auto));
      else if (press && window.AH && AH.autoStart) tm = setTimeout(() => { onTap = null; end(); }, AH.autoStart);
    });
  }
  $('#scene').addEventListener('click', () => sceneResolve && sceneResolve());
  async function venueIntro(v, how, spinsTxt = '10 FREE SPINS') {
    const [name, bonus, rule] = VENUE_INFO[v];
    // fix round 3 (judge 57 fix 6): a full-screen neon burst in the venue's colour covers the swap (board dims, venue art and the scene come in
    // under it), then opens on the intro. The envelope raises the cover before its card closes, so the bare board never shows.
    await coverIn(v);
    $('#dark').classList.remove('tdim'); document.querySelectorAll('.cell.traise').forEach(c => c.classList.remove('traise'));
    board.classList.add('intro'); setVenue(v);
    AU.bonusIntro(v); react('hostess', 'toast'); react('nate', 'cheer');
    const t = TITLE_ART[v];
    const sp = scene('intro', `<div class="how">${how}</div><div class="vname">${name}</div>
      ${AS.has(t) ? `<img class="title" src="${AS.url(t)}" alt="${bonus}">` : `<div class="title txt">${bonus}</div>`}
      <p class="rule">${rule}</p><div class="spins">${spinsTxt}</div><div class="smax">WIN UP TO ${P.cap.toLocaleString('en-US')}x</div><button class="press">PRESS TO START</button>
      <img class="scn-char" src="${AS.url('nate')}" alt="">`, { press: true, bg: venueBg(v) });
    await wait(260); coverOut();
    await sp;
  }
  // the cover: #wipe (style.css fix round 3). coverIn resolves once the screen is covered; a second call while it is up resolves at once.
  // judge round 3 fix 6: each bonus venue has its own drawn cover (Recraft, assets/final/cover-<venue>.webp): a tunnel of neon frames rushing to
  // the venue's neon sign (Beach palm and sunset, Warehouse subwoofer, VOLTA bolt, Yacht wheel and coupes). Same timings as fix round 3:
  // it opens from the centre over 0.28 s while the art zooms in out of a white flash, the swap happens under it, then it fades over 0.42 s
  // while the art keeps pushing in. A venue with no art (or art not decoded yet) still gets the CSS burst in its colour.
  const VENUE_COL = { Beach: 'var(--pink)', Warehouse: 'var(--blue)', VOLTA: 'var(--cyan)', Yacht: 'var(--gold)', Rooftop: 'var(--mag)' };
  const COVER_ART = { Beach: 'cover-beach', Warehouse: 'cover-warehouse', VOLTA: 'cover-volta', Yacht: 'cover-yacht' };
  let coverUp = false;
  function wipeEl() { let w = document.getElementById('wipe'); if (!w) { w = document.createElement('div'); w.id = 'wipe'; w.innerHTML = '<img class="wart" alt="" decoding="async"><i></i><i></i><i></i>'; $('#app').appendChild(w); } return w; }
  async function coverIn(v) {
    if (coverUp) return; coverUp = true;
    // 66-preload-rigs: the cover and the venue background were moved to the front of the decode line when the round began (playRoundUI); on a
    // very slow line give them up to 1.2 s more, then go on (no cover art = the CSS burst; a late background crossfades in when it lands)
    const need = [COVER_ART[v], venueArt(v)].filter(n => n && AS.has(n) && !AS.decoded(n));
    if (need.length) await Promise.race([AS.preload(need), new Promise(r => setTimeout(r, 1200))]);
    const w = wipeEl(), img = w.querySelector('.wart'), art = COVER_ART[v], drawn = !!art && AS.has(art) && AS.decoded(art);
    w.getAnimations({ subtree: true }).forEach(a => a.cancel()); w.style.setProperty('--wc', VENUE_COL[v] || 'var(--mag)');
    w.classList.toggle('art', drawn); if (drawn) { if (img.getAttribute('src') !== AS.url(art)) img.src = AS.url(art); } else img.removeAttribute('src');
    w.classList.add('on');
    if (drawn) img.animate([{ transform: 'scale(1.24)', filter: 'brightness(2.2) saturate(0.6)' }, { transform: 'scale(1.03)', filter: 'brightness(1) saturate(1)' }], { duration: Math.max(1, T(280)), easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
    else w.querySelectorAll('i').forEach((b, i) => b.animate([{ transform: getComputedStyle(b).transform + ' scaleX(0.05)', opacity: 0 }, { transform: getComputedStyle(b).transform + ' scaleX(1)', opacity: 0.9 }], { duration: T(300), delay: T(i * 40), easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'both' }));
    AU.cue('strobe-click', 'reel');
    await anim(w, [{ opacity: 0, clipPath: 'circle(0% at 50% 50%)' }, { opacity: 1, clipPath: 'circle(30% at 50% 50%)', offset: 0.35 }, { opacity: 1, clipPath: 'circle(80% at 50% 50%)' }], 280, { easing: 'ease-in', fill: 'forwards' });
  }
  function coverOut() {
    if (!coverUp) return; coverUp = false;
    const w = wipeEl(), img = w.querySelector('.wart');
    if (w.classList.contains('art')) img.animate([{ transform: 'scale(1.03)' }, { transform: 'scale(1.12)' }], { duration: Math.max(1, T(420)), easing: 'ease-in', fill: 'forwards' });
    anim(w, [{ opacity: 1, clipPath: 'circle(80% at 50% 50%)', filter: 'brightness(1.4)' }, { opacity: 0, clipPath: 'circle(80% at 50% 50%)', filter: 'brightness(1)' }], 420, { easing: 'ease-out', fill: 'forwards' })
      .then(() => { if (!coverUp) { w.classList.remove('on'); w.getAnimations({ subtree: true }).forEach(a => a.cancel()); } });
  }
  // count up to x in el, landing on the exact total; .finish() jumps to it
  function counter(el, x, ms, ease = p => 1 - Math.pow(1 - p, 2), onVal = null) {
    const c = { done: false }; let stop = false, last = '';
    c.promise = new Promise(res => {
      const t0 = performance.now(), dur = Math.max(1, T(ms));
      const land = () => { el.textContent = xb(x); c.done = true; if (onVal) onVal(x); AU.cue('count-end-slam'); res(); };
      const f = () => { if (stop) return; const p = Math.min(1, (performance.now() - t0) / dur);
        if (p >= 1) return land();
        const v = x * ease(p), s = xb(v); if (s !== last) { el.textContent = s; last = s; } if (onVal) onVal(v); AU.cue('count-tick', p); requestAnimationFrame(f); };
      c.finish = () => { if (c.done) return; stop = true; land(); };
      requestAnimationFrame(f);
    });
    return c;
  }
  async function bonusEnd(venue, bonusWin, played, best, paid = 1, onBack = null) {
    const [name, bonus] = VENUE_INFO[venue];
    let cnt = null;
    const p = scene('end', `<div class="how">${name} &middot; ${bonus}</div>
      ${AS.has('title-partysover') ? `<img class="title" src="${AS.url('title-partysover')}" alt="PARTY'S OVER">` : `<div class="title txt">PARTY'S OVER</div>`}
      <div class="etier"></div><div class="efx"></div>
      <div class="total"></div><div class="totx"></div>
      <div class="stats"><div><small>SPINS PLAYED</small><b>${played}</b></div><div><small>BEST SPIN</small><b>${xb(best)}</b></div></div>
      <button class="press">BACK TO THE ROOFTOP</button>
      <img class="scn-char" src="${AS.url('nate')}" alt="">`,   // roast 12-08 item 14: Nate stands on the end card too (where the intro shows him)
      { auto: 2200 + Math.min(4000, 1200 + bonusWin * 6) + 3200, bg: venueBg(venue),
        onTap: () => { if (cnt && !cnt.done) { cnt.finish(); return true; } return false; },
        // the return: the rooftop crossfades in under the card as it fades
        onClose: () => { setVenue('Rooftop'); AU.bonusExit(); if (onBack) onBack(); } });   // onBack: the base board is repainted while the card still covers it
    await wait(450);
    // the one celebration of a bonus: the tier word climbs BIG, MEGA, EPIC... inside this card as the count passes each line
    // (the separate tier card no longer fires after a bonus)
    const steps = tierSteps(bonusWin, paid);
    let cur = -1;
    const showTier = v => {
      let i = cur; while (i + 1 < steps.length && v >= steps[i + 1][0] - 1e-9) i++;
      if (i === cur) return; cur = i; const t = steps[i], w = $('#scene .etier'), fx = $('#scene .efx'); if (!w) return;
      w.innerHTML = AS.has(t[3]) ? img(t[3], t[2]) : `<span>${t[2]}</span>`; w.dataset.t = t[1]; S.endTiers = (S.endTiers || []).concat(t[1]);
      w.animate([{ transform: 'scale(0.2) rotate(-6deg)', opacity: 0 }, { transform: 'scale(1.18) rotate(2deg)', opacity: 1, offset: 0.55 }, { transform: 'scale(1)', opacity: 1 }], { duration: 520, easing: 'ease-out' });
      AU.tier(t[1]); react('hostess', 'bigwin'); react('nate', 'cheer');
      const ch = $('#scene .scn-char'); if (ch) ch.animate([{ translate: '0 0' }, { translate: '0 -5%', offset: 0.35 }, { translate: '0 0.8%', offset: 0.7 }, { translate: '0 0' }], { duration: 520, easing: 'ease-out' });   // he hops on each tier step if (fx) confetti(fx, Math.min(40, 18 + i * 8));
    };
    S.endTiers = [];
    cnt = counter($('#scene .total'), bonusWin, Math.min(4000, 1200 + bonusWin * 6), undefined, showTier);
    // review round 4: the "x your bet / x the buy price" line lands with the count (as on the tier card), never ahead of it
    const totx = paid > 3 ? (+(bonusWin / paid).toFixed(2)).toLocaleString('en-US') + 'x the buy price' : (+bonusWin.toFixed(2)).toLocaleString('en-US') + 'x your bet';
    cnt.promise.then(() => { const t = $('#scene .total'), tx = $('#scene .totx'); if (tx) { tx.textContent = totx; tx.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 }); }
      if (t) t.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 380 }); });
    await p;
  }
  // fix round 1 (judge 55 item 1): the bonus board never stays on the rooftop reels. The base board from before the bonus is kept
  // (in base-only symbols: VIP PASSES, cash bands, specials and multiplier wilds become card symbols on a fixed pattern, no RNG),
  // repainted under the PARTY'S OVER card as it starts to fade, and settles in reel by reel once the card is gone.
  const BASE_FILL = [5, 8, 6, 9, 7, 5, 9, 6];
  function baseLook(g) { return g.map((col, r) => col.map((v, h) => { const s = sv(v); return (typeof s === 'number' && s >= 0 && s <= 9) || s === WILD ? s : BASE_FILL[(r * H + h) % BASE_FILL.length]; })); }
  function restoreBase(g) {
    clearBuild(); clearTags(0); $('#dark').classList.remove('on', 'cut'); $('#bonusbar').classList.remove('on'); resetMeter(null);
    for (let r = 0; r < R; r++) for (let h = 0; h < H; h++) {
      const el = cells[r][h]; el.getAnimations().forEach(a => a.cancel()); el.classList.remove('win', 'mark', 'raised', 'spcue', 'act'); delete el.dataset.sw; delete el.dataset.lc;
      el.style.opacity = ''; el.style.transform = ''; el.style.zIndex = ''; setCell(r, h, g[r][h]);
    }
    document.querySelectorAll('#fx .paytag, #fx .stamp, #fx .tease, #fx .popring').forEach(e => e.remove());
  }
  function settleIn() {   // the rooftop board drops softly into place, left to right (transform and opacity on .sym only)
    for (let r = 0; r < R; r++) for (let h = 0; h < H; h++) { const s = cells[r][h] && cells[r][h].querySelector('.sym'); if (!s) continue;
      s.animate([{ opacity: 0, transform: 'translateY(-22%) scale(0.92)' }, { opacity: 1, transform: 'translateY(3%) scale(1.02)', offset: 0.7 }, { opacity: 1, transform: 'none' }],
        { duration: T(420), delay: T(r * 55 + (H - h) * 18), easing: 'ease-out', fill: 'backwards' }); }
  }
  // v6 floor (math/V6-RESUME.md): a guaranteed minimum is never a changed roll, it is one extra { kind: 'floor' } entry after the last spin.
  // It shows as its own moment, the guarantee topping the win up, so the payout always matches the screen.
  async function showFloor(fl, ctx) {
    if (!fl || !(fl.topUp > 0)) return;
    flash('var(--gold)', 420, 0.25); AU.cue('count-tick', 1); react('nate', 'cheer');
    await banner('FLOOR +' + xb(fl.topUp), 'Guaranteed ' + (+fl.floor).toLocaleString('en-US') + 'x minimum', 1500, 'neon nc-gold');
    setWin(fl.total);
    if (ctx && ctx.inBonus) $('#bbTotal').textContent = 'TOTAL WIN ' + xb(fl.total - (ctx.roundStart || 0));
  }
  async function playBonus(spins, ctx, how) {
    const floorRec = spins.length && spins[spins.length - 1].kind === 'floor' ? spins[spins.length - 1] : null;
    if (floorRec) spins = spins.slice(0, -1);
    S.bonuses = (S.bonuses || 0) + 1;
    let venue = spins[0].venue;
    const baseBoard = baseLook(G);   // the rooftop board the player left (item 1)
    clearBuild();
    await venueIntro(venue, how);
    const bb = $('#bonusbar'); bb.classList.add('on');
    let best = 0, prevTotal = ctx.roundStart || 0;
    ctx.bassNow = null; ctx.inBonus = true;
    ctx.onSync = sr => { $('#bbBuild').textContent = buildText(sr, venue); };
    $('#bbBuild').textContent = buildText(null, venue); $('#bbTotal').textContent = 'TOTAL WIN ' + xb(0);
    for (const sr of spins) {
      $('#bbSpins').textContent = `SPIN ${sr.spin} · ${sr.spinsLeft} LEFT`;
      ctx.base = prevTotal;
      S.slam = false; hud();   // Oz 12-14: a slam only speeds the spin it was pressed on; every bonus spin starts at the base game speed
      await playSpin(sr, ctx);
      prevTotal = sr.total;
      best = Math.max(best, sr.pay);
      // roast 12-08 item 3: a big bonus spin (20x and up) gets its own moment, a short gold plate and the BIG sting, not only a character reaction
      if (sr.pay >= 20 && !sr.black) { AU.tier('BIG'); react('hostess', 'bigwin'); react('nate', 'cheer'); await banner('BIG HIT', xb(sr.pay) + ' · ' + (+sr.pay.toFixed(1)).toLocaleString('en-US') + 'x', 1300, 'neon nc-gold'); }
      setWin(sr.total);
      $('#bbTotal').textContent = 'TOTAL WIN ' + xb(sr.total - (ctx.roundStart || 0));
      $('#bbBuild').textContent = buildText(sr, venue);
      $('#bbBuild').classList.toggle('hot', true);
      if (sr.black) break;
      if (sr.retrigger) { flash('var(--gold)', 400); AU.retrigger(sr.retrigger.add); react('hostess', 'toast'); await banner('+' + sr.retrigger.add + ' SPINS', 'VIP PASSES', 1200, 'neon nc-gold', 'sym-scatter'); }
      if (sr.venueChange) {
        if (sr.venueChange.collected > 0) await nateCollect({ reel: null, row: null, collected: sr.venueChange.collected, x: 2, lastCall: false }, ctx, false);
        flash('var(--accent)', 600, 0.3); shake(500, 10); AU.upgrade(sr.venueChange.to); react('both', 'cheer');
        await banner('THE PARTY MOVES', VENUE_INFO[sr.venueChange.to][0] + ' · ' + VENUE_INFO[sr.venueChange.to][1], 1800, 'neon ' + ({ Beach: 'nc-pink', Warehouse: 'nc-blue', VOLTA: 'nc-cyan', Yacht: 'nc-gold' }[sr.venueChange.to] || ''));
        venue = sr.venueChange.to; resetMeter(null);
        if (sr.venueChange.from === 'Beach' || venue === 'VOLTA') clearBuild();
        if (venue === 'Warehouse' || venue === 'Yacht') { ctx.bassNow = null; }
        $('#bbBuild').textContent = buildText(null, venue);
        await venueIntro(venue, 'VENUE UPGRADE', sr.spinsLeft + ' SPINS LEFT');
      }
      await wait(250);
    }
    S.slam = false; hud();
    await showFloor(floorRec, ctx);
    const last = floorRec || spins[spins.length - 1];
    const bonusWin = last.total - (ctx.roundStart || 0);
    board.classList.add('intro');
    await bonusEnd(venue, bonusWin, last.spin, best, ctx.paid || 1, () => restoreBase(baseBoard));
    ctx.celebrated = true;   // the end card carried the tier: no second card after it
    board.classList.remove('intro'); settleIn(); lockInput(T(820));   // roast 12-08 item 8: SPIN waits until the rooftop board has settled in
    ctx.onSync = null; ctx.inBonus = false; bb.classList.remove('on'); clearBuild(); resetMeter(null);
  }

  // ---------- a full round ----------
  function nextSeed() { if (S.seed !== null) return (S.seed++) >>> 0; const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]; }
  // the VIP PASS trigger moment (pulse, sound, banner), shared by a natural trigger and a bought bonus
  async function passMoment(n, sub) {
    document.querySelectorAll('.cell.scatter').forEach(c => anim(c, [{ transform: 'scale(1)' }, { transform: 'scale(1.3)', filter: 'brightness(1.8)' }, { transform: 'scale(1)' }], 700, { iterations: 2 }));
    flash('var(--gold)', 600); AU.trigger(n); react('hostess', 'toast'); react('nate', 'cheer');
    dimBoard(true);   // fix round 3 (judge 57 fix 10): the board dims under the passes; venueIntro lifts it under the cover
    await banner(n + ' VIP PASSES', sub, 1800, 'neon nc-gold', 'sym-scatter');
  }
  // Oz 12-14: scatter count that picks the venue in the engine (3 Beach, 4 Warehouse, 5 VOLTA)
  const BUY_PASSES = { Beach: 3, Warehouse: 4, VOLTA: 5 };
  // a cosmetic board with n VIP PASSES on distinct reels. No wild, no band, no special; reel 0 and reel 1 share no pay symbol, so no way can pay.
  // It never touches the math, the balance or the round total.
  function passBoard(n) {
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const all = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort(() => Math.random() - 0.5), A = all.slice(0, 5), B = all.slice(5);
    const reels = [0, 1, 2, 3, 4, 5].sort(() => Math.random() - 0.5).slice(0, n);
    return Array.from({ length: R }, (_, r) => {
      const pool = r === 0 ? A : r === 1 ? B : all, col = Array.from({ length: H }, () => pick(pool));
      if (reels.includes(r)) col[Math.floor(Math.random() * H)] = SCAT;
      return col;
    });
  }
  async function passSpin(n, sub, ctx) {
    S.slam = false; hud();
    resetMeter(null); AU.spinStart();
    await dropIn(passBoard(n));   // the same drop-in a fresh base spin uses
    await passMoment(n, sub);
    S.slam = false;
  }
  async function playRoundUI(mode, seed) {
    if (S.busy) return;
    const cost = bet() * P.cfg.prices[mode];
    if (S.balance < cost) { if (S.mode === mode && BUY_MODES.includes(mode)) { S.mode = 'BASE'; confirmedKey = ''; hud(); } await banner('NOT ENOUGH', 'Lower the bet', 1000, 'neon nc-pink'); return; }   // Oz 12-14: an armed buy the balance cannot cover switches off
    S.busy = true; S.slam = false; hud();
    $('#app').classList.toggle('blackRound', mode === 'BLACK');   // roast 12-08 item 6: the BLACK CARD spin plays on a gold-lit board (style.css)
    try {
      S.balance -= cost; setWin(0); hud();
      if (seed === undefined) seed = nextSeed();
      const rec = [];
      // fix round 4 (judge 60 fix 9), debug only: the BLACK mode's Black Card chance is 2e-8 a round, so no seed search can find one. A QA force
      // (dbgBlack, set by force('blackCard') on ?debug / ?seed URLs) lifts that chance to 1 for this one round's sim, then puts it back
      let out;
      if (dbgBlack && mode === 'BLACK') { const sp = P.sets.black.sp, was = sp[6]; dbgBlack = false; sp[6] = 1; try { out = E.playRound(new E.Game(P, seed), P, mode, rec); } finally { sp[6] = was; } }
      else out = E.playRound(new E.Game(P, seed), P, mode, rec);
      S.lastRound = { seed, mode, x: out.x, rec };
      // 66-preload-rigs: the outcome is known now, seconds before it shows: the art it needs (each venue's cover, background and title, the
      // tier words) jumps to the front of the background decode line
      try {
        const vs = new Set(); for (const r of rec) for (const v of [r.venue, r.trigger, r.venueChange && r.venueChange.to]) if (COVER_ART[v]) vs.add(v);
        const need = [...vs].flatMap(v => [COVER_ART[v], venueArt(v), TITLE_ART[v]]).filter(Boolean).concat(tierSteps(out.x, P.cfg.prices[mode]).map(t => t[3]));
        if (need.length) AS.queue(need, true);
      } catch (e) {}
      const ctx = { base: 0, spinWin: 0, roundStart: 0, paid: P.cfg.prices[mode] };
      holdWin = rec[0].kind !== 'envelope' && rec[0].kind !== 'buy' && !rec[0].trigger && tierSteps(out.x, P.cfg.prices[mode]).length > 0;
      let i = 0;
      if (rec[0].kind === 'envelope') {
        // Oz 12-14: a bought bonus lands VIP PASSES first, like a natural trigger (cosmetic board, pays nothing)
        await passSpin(3, 'Your name is on the GUEST LIST', ctx);
        await envelope(rec[0].venue); i = 1;
        await playBonus(rec.slice(1), ctx, 'GUEST LIST');
      } else if (rec[0].kind === 'buy') {
        await passSpin(BUY_PASSES[rec[0].venue] || 3, 'Nate takes you to the ' + VENUE_INFO[rec[0].venue][0], ctx);
        await playBonus(rec.slice(1), ctx, 'BONUS BOUGHT');
      } else {
        await playSpin(rec[0], ctx);
        const sr = rec[0];
        setWin(sr.total !== undefined ? sr.total : ctx.spinWin);
        if (sr.trigger) {
          await passMoment(sr.scatters, 'Nate takes you to the ' + VENUE_INFO[sr.trigger][0]);
          ctx.roundStart = sr.total; ctx.base = sr.total;
          await playBonus(rec.slice(1), ctx, sr.via === 'encore' ? 'ENCORE TRIGGER' : 'BONUS');
        } else if (rec.length > 1 && rec[rec.length - 1].kind === 'floor') await showFloor(rec[rec.length - 1], ctx);   // a one-spin buy (VIP SPIN) with a floor
      }
      setWin(out.x);
      S.balance += Math.floor(out.x * bet() * 100 + 1e-6) / 100;
      hud();
      if (!ctx.celebrated) await bigWin(out.x, P.cfg.prices[mode]);
      if (holdWin) { holdWin = false; setWin(out.x); }
      // roast 12-08 item 4: a one-spin buy (VIP SPIN, BLACK CARD) under the tier line still says what it paid against its price
      const price = P.cfg.prices[mode];
      if (!ctx.celebrated && out.x > 0 && price > 3 && !tierSteps(out.x, price).length && !['GUEST', 'BEACH', 'WAREHOUSE', 'VOLTA'].includes(mode))
        await banner(xb(out.x), (+(out.x / price).toFixed(2)).toLocaleString('en-US') + 'x the buy price', 1500, 'neon nc-gold');
      S.tierCards = (S.tierCards || 0) + (!ctx.celebrated && tierSteps(out.x, P.cfg.prices[mode]).length ? 1 : 0);
      S.rounds++;
      // Oz 12-14: an armed buy stays armed after the round; only a balance that no longer covers it switches it off
      if (BUY_MODES.includes(S.mode) && S.balance < bet() * P.cfg.prices[S.mode]) { S.mode = 'BASE'; confirmedKey = ''; hud(); await banner('NOT ENOUGH', 'Lower the bet', 1000, 'neon nc-pink'); }
    } catch (e) { console.error(e); S.errors.push(String(e)); }
    // fix round 1 (judge 55 item 6): no blanket lock after a round. A plain round takes the next SPIN tap at once; every overlay
    // (card, scene, tier card, confirm) still locks presses as it closes (lockInput in each), so a press meant to skip one never spins.
    // A second tap can never double-spin: playRoundUI returns while S.busy, and a tap while busy is a slam.
    finally { if (holdWin) { holdWin = false; setWin(winShown); } S.busy = false; S.slam = false; hud(); setTimeout(() => { if (!S.busy) { resetMeter(null); $('#app').classList.remove('blackRound'); } }, 900); }   // the meter goes quiet once the round is over
  }
  // fix round 2 (judge 55 item 5): the Guest List reveal. A drawn envelope (Recraft, style/recraft/final/env-*.png) shakes, the seal breaks and the
  // flap tears in two, a card slides out and shuffles BEACH / WAREHOUSE / VOLTA, slowing onto the venue. The venue is the engine's (rec[0].venue,
  // drawn before this runs): the shuffle is a fixed strip built to stop on it, with no random number. About 3.3 s normal, shorter on turbo; a tap skips.
  const ENV_ORDER = ['Beach', 'Warehouse', 'VOLTA'], ENV_COL = { Beach: 'var(--pink)', Warehouse: 'var(--blue)', VOLTA: 'var(--cyan)' };
  async function envelope(venue) {
    if (!AS.has('env-body') || !AS.has('env-flap') || !ENV_ORDER.includes(venue)) return envelopeFlat(venue);
    // 66-preload-rigs: the envelope art is decoded on the loading screen; if it somehow is not, wait up to 1.5 s, else the flat card (never blank art)
    if (!AS.decoded('env-body') || !AS.decoded('env-flap')) { await Promise.race([AS.preload(FIRST_TRIGGER), new Promise(r => setTimeout(r, 1500))]); if (!AS.decoded('env-body') || !AS.decoded('env-flap')) return envelopeFlat(venue); }
    const laps = [3, 2, 1][S.speed], k = laps * 3 + ENV_ORDER.indexOf(venue);   // strip items 0..k, item k is the venue
    const item = v => `<div class="eitem" style="--ic:${ENV_COL[v]}">${AS.has(TITLE_ART[v]) ? img(TITLE_ART[v], VENUE_INFO[v][1]) : ''}<b>${VENUE_INFO[v][0]}</b></div>`;
    let strip = ''; for (let i = 0; i <= k; i++) strip += item(ENV_ORDER[i % 3]);
    const p = card(`${AS.has('title-guestlist') ? `<img class="title" src="${AS.url('title-guestlist')}" alt="GUEST LIST">` : '<h2>GUEST LIST</h2>'}
      <div id="env2"><div class="ewrap"><div class="eback"></div><div class="ecard" id="ecard"><div class="ereel">${strip}</div><i class="eblur"></i></div>
      <img class="ebody" src="${AS.url('env-body')}" alt="" draggable="false"><img class="eflap l" src="${AS.url('env-flap')}" alt="" draggable="false"><img class="eflap r" src="${AS.url('env-flap')}" alt="" draggable="false"></div></div>
      <p id="envSub">Sealed. Who's on the list tonight?</p>`, 60000, 'guest');
    let skipped = false; p.then(() => { skipped = true; });
    const step = ms => Promise.race([wait(ms), p]), race = a => Promise.race([a, p]);
    const W = document.querySelector('#env2 .ewrap'), ec = document.getElementById('ecard'), reel = ec.querySelector('.ereel'), fl = W.querySelectorAll('.eflap');
    const up = -W.offsetHeight * 0.78;
    // 1. in, then the shake builds
    anim(W, [{ transform: 'translateY(-24px) scale(0.86)', opacity: 0 }, { transform: 'none', opacity: 1 }], 280);
    await step(300); if (skipped) return;
    const sk = []; for (let i = 0; i <= 12; i++) { const a = 1 + i / 12 * 6, s = i % 2 ? 1 : -1; sk.push({ transform: `rotate(${s * a}deg) translateX(${s * a * 0.6}px)` }); } sk.push({ transform: 'none' });
    AU.cue('heartbeat'); await race(anim(W, sk, 560, { easing: 'linear', fill: 'none' })); if (skipped) return;
    // 2. the seal breaks, the flap tears in two and flies off
    AU.cue('envelope-tear'); flash('var(--gold)', 360, 0.22);
    anim(fl[0], [{ transform: 'none', opacity: 1 }, { transform: 'translate(-34%, -46%) rotate(-30deg)', opacity: 0 }], 520, { easing: 'cubic-bezier(.2,.7,.4,1)' });
    anim(fl[1], [{ transform: 'none', opacity: 1 }, { transform: 'translate(34%, -46%) rotate(30deg)', opacity: 0 }], 520, { easing: 'cubic-bezier(.2,.7,.4,1)' });
    await step(200); if (skipped) return;
    // 3. the card slides out
    await race(anim(ec, [{ transform: 'translateY(0)' }, { transform: `translateY(${up}px)` }], 380, { easing: 'cubic-bezier(.2,.9,.3,1.12)' })); if (skipped) return;
    // 4. the shuffle: the strip runs fast and slows onto item k; the card's rim takes each venue's colour as it passes
    const ih = reel.firstElementChild.offsetHeight; let last = -1;
    const run = reel.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-k * ih}px)` }], { duration: Math.max(1, T(1300)), easing: 'cubic-bezier(.1,.62,.2,1)', fill: 'forwards' });
    const tick = () => { if (skipped || run.playState === 'finished') return; const y = new DOMMatrixReadOnly(getComputedStyle(reel).transform).m42, i = Math.max(0, Math.min(k, Math.round(-y / ih)));
      if (i !== last) { last = i; ec.style.setProperty('--vc', ENV_COL[ENV_ORDER[i % 3]]); AU.cue('count-tick', i / k); } requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    await race(run.finished.catch(() => {})); if (skipped) return;
    // 5. it lands: the rim and a flash in the venue's colour, a slam, the crowd (and the MC on VOLTA)
    ec.style.setProperty('--vc', ENV_COL[venue]); ec.classList.add('landed'); AU.cue('reel-stop-last'); AU.cue(venue === 'VOLTA' ? 'mc-lets-go' : 'crowd-cheer');
    anim(ec, [{ transform: `translateY(${up}px) scale(1.12)` }, { transform: `translateY(${up}px) scale(1)` }], 380, { easing: 'cubic-bezier(.3,1.6,.5,1)' });
    flash(ENV_COL[venue], 420, 0.28); react('nate', 'cheer');
    document.getElementById('envSub').textContent = 'You are on the list at the ' + VENUE_INFO[venue][0] + ': ' + VENUE_INFO[venue][1];
    await step(750);
    if (!skipped) await coverIn(venue);   // fix round 3: the venue's neon burst covers the screen before the card closes, so the bare board never shows
    if (!skipped && cardResolve) cardResolve();
    await p;
  }
  async function envelopeFlat(venue) {   // the flat CSS card from before fix round 2: the fallback when the envelope art is missing
    const c = $('#card'), b = c.querySelector('.cardbox');
    const p = card(`${AS.has('title-guestlist') ? `<img class="title" src="${AS.url('title-guestlist')}" alt="GUEST LIST">` : '<h2>GUEST LIST</h2>'}<h1>YOUR ENVELOPE</h1><div class="envelope" id="env"><span class="seal"></span><span id="envTxt"></span></div><p id="envSub">Sealed. Who's on the list tonight?</p>`, 3000);
    await wait(900);
    const env = document.getElementById('env'); if (env) { env.classList.add('open'); AU.cue('envelope-tear'); document.getElementById('envTxt').textContent = VENUE_INFO[venue][0];
      document.getElementById('envSub').textContent = 'You are on the list at the ' + VENUE_INFO[venue][0] + ': ' + VENUE_INFO[venue][1]; flash('var(--gold)', 500); }
    await p;
  }
  // ---------- win tiers: one full-screen moment that climbs BIG, MEGA, EPIC, LEGENDARY, MAX as the count passes each line ----------
  // The count never shows the final tier early: each word arrives when the count reaches it, and the count lands on the exact total.
  const CONF = ['var(--mag)', 'var(--cyan)', 'var(--gold)', 'var(--pink)', 'var(--teal)', 'var(--yellow)'];
  function confetti(host, n) {
    const w = innerWidth, h = innerHeight, m = Math.min(w, h);
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i'), coin = i % 3 === 0; p.className = coin ? 'coin' : 'conf'; if (!coin) p.style.background = CONF[i % CONF.length];
      host.appendChild(p);
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.2, sp = (0.3 + Math.random() * 0.5) * m;
      const dx = Math.cos(ang) * sp, dy = Math.sin(ang) * sp, fall = h * (0.5 + Math.random() * 0.3), rot = (Math.random() * 2 - 1) * 720;
      p.animate([{ transform: 'translate(0,0) rotate(0deg) scale(0.5)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) rotate(${rot / 2}deg) scale(1)`, opacity: 1, offset: 0.32, easing: 'cubic-bezier(.5,0,.9,.6)' },
        { transform: `translate(${dx * 1.35}px, ${dy + fall}px) rotate(${rot}deg) scale(0.9)`, opacity: 0 }],
        { duration: 1500 + Math.random() * 800, easing: 'cubic-bezier(.12,.75,.3,1)' }).finished.catch(() => {}).then(() => p.remove());
    }
  }
  let tierTap = null;
  $('#tier').addEventListener('click', () => tierTap && tierTap());
  async function bigWin(x, paid = 1) {
    const steps = tierSteps(x, paid);
    if (!steps.length) return;
    const ov = $('#tier'), word = ov.querySelector('.tword'), amt = ov.querySelector('.tamt'), tx = ov.querySelector('.tx'), tfx = ov.querySelector('.tfx');
    const n = steps.length, total = T(1500 * n + (n > 1 ? 300 : 0));
    let cur = -1, done = false, closing = false, stop = false;
    amt.textContent = xb(0); tx.textContent = ''; word.innerHTML = '';
    ov.className = 'on'; ov.getAnimations().forEach(a => a.cancel()); $('#app').classList.add('tierOn');   // the scene under the card holds still while it is up
    ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T(280), easing: 'ease-out' });
    const show = i => {
      if (i <= cur) return; cur = i; const t = steps[i]; ov.dataset.t = t[1];
      word.innerHTML = AS.has(t[3]) ? img(t[3], t[2]) : `<span class="w1">${t[1]}</span><span class="w2">WIN</span>`;
      // review round 4: on narrow screens the 1.22 peak pushed the word past both window edges; the peak is capped so it stays 8 px inside
      // turbo sweep 12-08: measure the untransformed size (a step can land mid-pop at super turbo) and assume the art's CSS cap while it has no size yet; the 2deg tilt is counted
      word.getAnimations().forEach(an => an.cancel());
      const cap = Math.min(innerWidth * 0.84, 780), sz = [...word.children].map(c => [c.offsetWidth || (c.tagName === 'IMG' ? cap : 0), c.offsetHeight || 0]);
      const ww = Math.max(cap * 0.5, ...sz.map(([w, h]) => w * 0.9994 + h * 0.035)), pk = Math.max(1.0, Math.min(1.22, (innerWidth - 16) / ww));
      word.animate([{ transform: 'scale(0.2) rotate(-6deg)', opacity: 0 }, { transform: `scale(${pk.toFixed(3)}) rotate(2deg)`, opacity: 1, offset: 0.55 }, { transform: 'scale(0.96) rotate(0deg)', offset: 0.8 }, { transform: 'scale(1)', opacity: 1 }], { duration: 560, easing: 'ease-out' });
      flash(t[1] === 'MAX' ? 'var(--gold)' : 'var(--mag)', 420, 0.22); AU.tier(t[1]); confetti(tfx, Math.min(46, 20 + i * 8)); react('hostess', 'bigwin'); react('nate', 'cheer');
      ov.querySelector('.tbody').animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-6px,4px)' }, { transform: 'translate(5px,-5px)' }, { transform: 'translate(-3px,2px)' }, { transform: 'translate(0,0)' }], { duration: 360, easing: 'linear' });
    };
    show(0);
    // where the count sits at progress q (0..1): each tier gets an equal slice of time, the last slice eases out onto x
    const lo = i => i === 0 ? 0 : steps[i][0], hi = i => i + 1 < n ? steps[i + 1][0] : x;
    const valueAt = q => { const f = Math.min(n - 1e-9, q * n), i = Math.floor(f), p = f - i; const e = i === n - 1 ? 1 - Math.pow(1 - p, 2.2) : p; return { i, v: lo(i) + (hi(i) - lo(i)) * e }; };
    let last = '';
    await new Promise(res => {
      const t0 = performance.now();
      const land = () => { done = true; show(n - 1); amt.textContent = xb(x); tx.textContent = paid > 3 ? (+(x / paid).toFixed(2)).toLocaleString('en-US') + 'x the buy price' : (+x.toFixed(2)).toLocaleString('en-US') + 'x your bet';
        { const pk = Math.max(1.0, Math.min(1.2, (innerWidth - 16) / Math.max(1, amt.offsetWidth))); amt.animate([{ transform: 'scale(1)' }, { transform: `scale(${pk.toFixed(3)})` }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' }); } /* turbo sweep 12-09: a long amount on a phone stays 8 px inside the window */ AU.cue('count-end-slam'); res(); };
      const f = () => { if (stop) return; const q = (performance.now() - t0) / total;
        if (q >= 1) return land();
        const { i, v } = valueAt(q); if (i > cur) show(i);
        const s = xb(Math.min(v, x)); if (s !== last) { amt.textContent = s; last = s; } AU.cue('count-tick', q); requestAnimationFrame(f); };
      tierTap = () => { if (!done) { stop = true; land(); } };   // first tap: straight to the total
      requestAnimationFrame(f);
    });
    // hold on the total, then fade (a tap closes it)
    await new Promise(res => { const tm = setTimeout(() => { tierTap = null; res(); }, T(1900) + 400); tierTap = () => { clearTimeout(tm); tierTap = null; res(); }; });
    closing = true;
    await ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T(380), fill: 'forwards' }).finished.catch(() => {});
    ov.className = ''; ov.getAnimations().forEach(a => a.cancel()); tfx.innerHTML = ''; $('#app').classList.remove('tierOn'); lockInput();
    return closing;
  }

  // ---------- debug: find a seed whose round has a feature, then play it (fast sims through the same playRound) ----------
  function findSeed(mode, pred, budgetMs = 4000) {
    const t0 = performance.now(); let s = (Math.random() * 2 ** 31) >>> 0, n = 0;
    const wantRec = pred.length > 1;   // a predicate that reads the round record gets it as its second argument
    while (performance.now() - t0 < budgetMs) { for (let k = 0; k < 200; k++, s++, n++) { const rec = wantRec ? [] : null; const o = E.playRound(new E.Game(P, s), P, mode, rec); if (pred(o, rec)) return { seed: s, tries: n }; } }
    return null;
  }
  const FORCE = {
    drop: ['BASE', o => o.step >= 4 && !o.trig], bigdrop: ['BASE', o => o.step >= 5 && o.x >= 5 && !o.trig],
    bouncer: ['VIP', o => o.mask & 1], glowstick: ['VIP', o => o.mask & 2], saltShaker: ['VIP', o => o.mask & 4], laser: ['VIP', o => o.mask & 8],
    champagneSpray: ['VIP', o => o.mask & 16], neonWild: ['VIP', o => o.mask & 32], blackCard: ['BLACK', o => o.mask & 64],
    encore: ['BASE', o => o.encore === 1], encoreBonus: ['BASE', o => o.encore === 2],
    beach: ['HYPE', o => o.trig === 1 && o.via === 'scat'], warehouse: ['HYPE', o => o.trig === 2], volta: ['HYPE', o => o.trig === 3], yacht: ['HYPE', o => o.trig === 4],
    upgrade: ['BEACH', o => o.upgrades > 0], retrigger: ['BEACH', (o, rec) => rec.some(r => r && r.retrigger)],   // retrigger: fix round 3 QA
    // anticipation: the 2nd VIP PASS lands on reel 2 to 5, so at least one reel is still to land
    tease: ['BASE', (o, rec) => { if (o.trig) return false; const g = rec[0] && rec[0].grid; if (!g) return false; let n = 0; for (let r = 0; r < 5; r++) if (g[r].some(v => sv(v) === SCAT)) { n++; if (n === 2) return true; } return false; }],
    teaseHit: ['HYPE', (o, rec) => { const g = rec[0] && rec[0].grid; if (!g) return false; let n = 0; for (let r = 0; r < 5; r++) if (g[r].some(v => sv(v) === SCAT)) n++; return n === 2 && g[5].some(v => sv(v) === SCAT); }],
    // tier cards are measured on what was paid (tierSteps): base-game rounds for MEGA and EPIC, a Black Card buy that returns 50x its price for LEGENDARY
    mega: ['BASE', o => o.x >= 50 && o.x < 200 && !o.trig], epic: ['BASE', o => o.x >= 200 && o.x < 1000 && !o.trig], legendary: ['BLACK', o => o.x >= 50000 && o.x < P.cap],
  };
  let dbgBlack = false;
  async function force(name) {
    if (S.busy) return null;
    if (name === 'blackCard' && (Q.has('debug') || Q.has('seed'))) {   // fix round 4: a direct path (see playRoundUI), no seed search
      const seed = nextSeed(), msg = document.querySelector('#debug .msg'); if (msg) msg.textContent = 'blackCard: direct (debug), seed ' + seed;
      dbgBlack = true; try { await playRoundUI('BLACK', seed); } finally { dbgBlack = false; } return seed;
    }
    const [mode, pred] = FORCE[name]; const f = findSeed(mode, pred, ['blackCard', 'yacht', 'legendary', 'mega', 'epic'].includes(name) ? 15000 : 5000);
    const msg = document.querySelector('#debug .msg');
    if (!f) { if (msg) msg.textContent = name + ': no seed found in budget'; return null; }
    if (msg) msg.textContent = `${name}: seed ${f.seed} (${f.tries} tries, ${mode})`;
    await playRoundUI(mode, f.seed); return f.seed;
  }
  function buildDebug() {
    const d = $('#debug'); d.hidden = false;
    d.innerHTML = '<button class="dtog">DEBUG</button><div class="msg">force a feature (real seeds, real engine)</div>' + Object.keys(FORCE).map(k => `<button data-f="${k}">${k}</button>`).join('');
    d.querySelectorAll('button[data-f]').forEach(b => b.onclick = () => force(b.dataset.f));
    d.querySelector('.dtog').onclick = () => d.classList.toggle('open');
  }

  // ---------- rigs: Nate and the hostess as Rigby2D rigs (js/rig.js); the stills stay in the layout, hidden, as the size guide and the fallback ----------
  const rigSpeed = () => { if (window.AHRig) AHRig.setSpeed([1, 1.35, 1.8][S.speed]); };
  // rig.js and bouncer.js are modules: they may run a moment after this script (a slow line can hold them for seconds)
  async function waitFor(k, ms) { const end = performance.now() + ms; while (!window[k] && performance.now() < end) await new Promise(r => setTimeout(r, 50)); return window[k] || null; }
  const FIRST_TRIGGER = ['env-body', 'env-flap', 'title-guestlist'];   // 66-preload-rigs: decoded on the loading screen (the Guest List card can open on spin one)
  // 66-preload-rigs: tick() once per character as it lands (mounted and warmed, or fallen back to its still); the loading screen awaits it
  async function mountRigs(tick = () => {}) {
    const R = Q.has('norig') ? null : await waitFor('AHRig', 12000);
    if (!R) { tick(); tick(); return false; }
    try {
      const ok = await Promise.all(['nate', 'hostess'].map(w => R.mount(CH[w], w).then(v => { tick(); return v; })));
      if (ok.every(Boolean)) { $('#app').classList.add('rigged'); rigSpeed(); }
      return ok.every(Boolean);
    } catch (e) { console.warn('rigs not mounted', e); return false; }
  }

  // ---------- layout: size the cells to the space left ----------
  let CELL = 90;
  // the cabinet around the 6x4 board (style.css v9): rail = clamp(10, 0.16 cell, 22) each side, the mixer panel 0.56 cell plus a 0.6 rail gap,
  // the neon outline 5 px, the MAX WIN plaque 12 px under it, and room kept for the bonus bar below
  const RAIL = c => Math.min(22, Math.max(10, c * 0.16));
  const cabW = c => 6 * c + 2 * RAIL(c) + 12;
  const cabH = c => 4 * c + 2 * RAIL(c) + 0.56 * c + 0.6 * RAIL(c) + 10 + 12;
  // fix round 1 (judge 55 item 2): the bonus bar hangs clear of the MAX WIN plaque (half the plaque hangs under the cabinet), so its gap is
  // the plaque's lower half plus 5 px; rows: one on desktop and phone landscape (the bar shrinks its text to fit, fitBar), two in portrait
  // Oz 12-14: the MAX WIN plaque is gone and the bar (bigger now, text 0.165 of a cell = about 2.7% of the board width) sits under the cabinet
  // where the plaque hung; PLQ is the gap between the cabinet and the bar
  const PLQ = c => Math.min(12, Math.max(7, c * 0.06));
  let bbRows = 1;
  const BBF = c => bbRows > 1 ? Math.min(20, Math.max(13, c * 0.22)) : Math.min(34, Math.max(14, c * 0.165));   // portrait (two rows) mirrors the style.css media rule
  const bbH = c => PLQ(c) + bbRows * (BBF(c) * 1.6 + 6) + (bbRows - 1) * 6;
  function layout() {
    const st = $('#stage');
    const portrait = window.matchMedia('(max-aspect-ratio: 4/5)').matches;
    const short = window.matchMedia('(max-height: 500px) and (min-aspect-ratio: 5/4)').matches;   // phone landscape: slab columns either side
    // desktop "cast" layout (Oz 2026-12-02, Sleigh Showdown reference): board centred at full height,
    // one character full height each side tucked behind the cabinet edge, logo top-left, HUD under the board
    const cast = !portrait && !short && innerWidth / innerHeight >= 1.25 && innerHeight > 500;
    const app = $('#app'); app.classList.toggle('cast', cast); app.classList.remove('nochars');
    const w = st.clientWidth, h = st.clientHeight;
    const H = cast ? innerHeight : h, W = cast ? innerWidth : w;
    bbRows = portrait ? 2 : 1;
    // cast (item 9): the three HUD clusters sit together under the board, so the characters' feet stay clear; the band under the cabinet
    // is the slab height (--big in the cast block of style.css) plus the bottom pad
    const hudRes = cast ? Math.min(116, Math.max(74, H * 0.115)) + 34 : 0;   // Oz 12-10: bigger slabs (--big in the OZ-12-10 LAYOUT block) and their gap
    // phone landscape (item 4): the logo moved into the left slab column, so the board takes the stage height; the characters keep a
    // small side each, and step out when keeping them would cost the board more than 12% of its size
    const sideOf = noChars => short ? (noChars ? 0 : Math.max(128, w * 0.22)) : portrait ? 0 : cast ? Math.max(2 * 220, W * 0.38) : Math.max(220, w * 0.42);
    const availH = cast ? H - 10 - hudRes : h - (portrait ? Math.min(h * 0.2, innerHeight * 0.13) : short ? 20 : 6);   // landscape: the corner caps stay on screen
    const fit = sideW => { const availW = W - (portrait ? 12 : 16) - sideW; let c = cast ? 190 : 150;
      while (c > (short ? 28 : 36) && (cabW(c) > availW || cabH(c) + bbH(c) > availH)) c--; return c; };
    let cell = fit(sideOf(false));
    if (short) { const c2 = fit(sideOf(true)); if (c2 > cell * 1.12 || (w - cabW(cell)) / 2 < 64) { cell = c2; app.classList.add('nochars'); } }
    document.documentElement.style.setProperty('--cell', cell + 'px'); CELL = cell;
    // polish-away (s7 line 5): idle part moves are written in % of the cell, so on a phone cell (57 px) they fell under a pixel and the premiums
    // read still; --amp grows them back to about the pixel travel of a desktop cell (1 at 160 px cells and up, at most 2.6)
    document.documentElement.style.setProperty('--amp', Math.min(2.6, Math.max(1, 160 / cell)).toFixed(2));
    document.documentElement.style.setProperty('--machW', Math.round(cabW(cell)) + 'px');
    document.documentElement.style.setProperty('--bbGap', Math.round(PLQ(cell)) + 'px');
    if (cast) {
      const gap = (W - cabW(cell)) / 2, tuck = Math.min(46, gap * 0.14);
      const set = (k, v) => document.documentElement.style.setProperty(k, Math.round(v) + 'px');
      set('--castW', gap + tuck);                                       // each character's box: the side gap plus a tuck behind the cabinet
      set('--logoW', gap - 32);                                        // the logo fills its corner, never reaching the cabinet
      fitText($('#venueName'), $('#top'), 10);
      const logoB = $('#top').getBoundingClientRect().bottom;   // sign plus the venue line when a bonus venue shows it
      set('--nateH', Math.min(H * 0.9, H - logoB - 16));                 // Nate stands under the logo
      // hostess audit 12-08: her drawn width is 0.368 of her height and her shades hand is her left edge. The cast box tucked 46 px behind the
      // cabinet, so at 1440x900 and 1280x800 the hand sat 21 to 25 px behind it. Her box now starts 4 px right of the cabinet and her height
      // is capped so the whole drawing (plus 14 px of slack for her reach in the moves) fits between the cabinet and the window edge.
      set('--hostW', gap - 4);
      set('--hostH', Math.min(H * 0.93, (gap - 4 - 14) / 0.368));
    }
    fitAll();
    // Oz 2026-12-10 ("center the slot so it is in the middle of all screen types"): desktop, the cabinet (with room kept for the bonus bar, so
    // nothing jumps when a bonus starts) and the HUD under it are one block, centred top to bottom in the window
    const R = document.documentElement.style;
    if (cast) {
      const hudH = $('#hud').offsetHeight || hudRes, gapH = Math.round(Math.max(10, H * 0.014)), blockH = cabH(cell) + bbH(cell) + gapH + hudH;
      const top = Math.max(8, Math.round((H - blockH) / 2));
      R.setProperty('--machTop', top + 'px'); R.setProperty('--hudTop', Math.round(top + cabH(cell) + bbH(cell) + gapH) + 'px');
    } else { R.removeProperty('--machTop'); R.removeProperty('--hudTop'); }
    placeCues();
  }
  // shrink-to-fit (fix round 1, items 2 and 9): a one-line text that would overflow its box shrinks its font (never below min px)
  function fitText(el, box, min = 9) {
    if (!el || !box) return; el.style.fontSize = '';
    if (!el.offsetWidth) return;
    const cs = getComputedStyle(box), avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    let fs = parseFloat(getComputedStyle(el).fontSize);
    for (let i = 0; i < 10 && el.scrollWidth > avail + 0.5 && fs > min; i++) { fs = Math.max(min, Math.floor(fs * avail / el.scrollWidth * 10) / 10 - 0.2); el.style.fontSize = fs + 'px'; }
  }
  // the bonus bar stays one row where it can: its text shrinks to fit the cabinet width, down to 10 px, then it may wrap
  function fitBar() {
    const bar = $('#bonusbar'); if (!bar || !bar.classList.contains('on')) return;
    bar.style.fontSize = ''; bar.style.flexWrap = bbRows > 1 ? 'wrap' : 'nowrap'; if (bbRows > 1) return;   // portrait keeps room for two rows at full size
    const sp = [...bar.children].filter(s => s.offsetWidth), gap = parseFloat(getComputedStyle(bar).columnGap) || 8, avail = bar.clientWidth;
    const need = () => sp.reduce((a, s) => a + s.offsetWidth, 0) + gap * Math.max(0, sp.length - 1);
    let fs = parseFloat(getComputedStyle(bar).fontSize);
    for (let i = 0; i < 6 && need() > avail + 0.5 && fs > 10; i++) { fs = Math.max(10, Math.floor(fs * avail / need() * 10) / 10 - 0.2); bar.style.fontSize = fs + 'px'; }
    if (need() > avail + 0.5) bar.style.flexWrap = 'wrap';
  }
  function fitAll() { for (const id of ['win', 'balance', 'bet']) { const e = document.getElementById(id); if (e) fitText(e, e.closest('.val'), 10); }
    const c = $('#cost'); if (c) fitText(c, c.closest('.bv'), 8);
    if (!$('#app').classList.contains('cast')) fitText($('#venueName'), $('#top'), 9);
    fitBar(); fitTags(); }
  // refit whenever a read-out's text changes (the WIN counts up mid-bonus, the bar's counters tick)
  let fitQ = 0;
  // Olly v5 (12-13): refit only when a read-out's text length, the bar or the venue name changed. The WIN count-up changes digits every
  // frame but rarely its length, and every fitAll forced a layout per frame on phones
  let fitSig = '';
  const fitKey = () => { const L = id => { const e = document.getElementById(id); return e ? e.textContent.length : -1; }; const bb = $('#bonusbar'), vn = $('#venueName');
    return [L('win'), L('balance'), L('bet'), L('cost'), bb ? bb.className + bb.textContent.length : '', vn ? vn.textContent : ''].join('|'); };
  const fitSoon = () => { if (!fitQ) fitQ = requestAnimationFrame(() => { fitQ = 0; const k = fitKey(); if (k === fitSig) return; fitSig = k; fitAll(); }); };
  new MutationObserver(fitSoon).observe($('#hud'), { childList: true, characterData: true, subtree: true });
  new MutationObserver(fitSoon).observe($('#bonusbar'), { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => { fitSoon(); if ($('#app').classList.contains('cast')) requestAnimationFrame(layout); }).observe($('#venueName'), { childList: true, characterData: true, subtree: true });
  // the glint sits on the hostess's glass and the ring on Nate's pointing hand (fractions of each still)
  const CUE_AT = () => AS.has('nate') ? { hostess: ['.glint', 0.90, 0.22], nate: ['.point-ring', 0.74, 0.17] } : { hostess: ['.glint', 0.88, 0.25], nate: ['.point-ring', 0.70, 0.32] };
  function placeCues() {
    const at = CUE_AT();
    for (const who of Object.keys(at)) {
      const act = CH[who], im = act && act.querySelector('img'), [sel, fx, fy] = at[who], cue = act && act.querySelector(sel);
      if (!cue || !im || !im.offsetWidth) continue;
      cue.style.left = (im.offsetLeft + im.offsetWidth * fx) + 'px'; cue.style.top = (im.offsetTop + im.offsetHeight * fy) + 'px';
    }
  }
  window.addEventListener('resize', layout);

  // ---------- INFO: paytable and rules, read from the loaded math json ----------
  const MODE_RULE = {
    BASE: 'The night as it comes. Every feature in the game can land.',
    HYPE: 'Base game with the bonus 5x as likely.',
    VIP: 'One spin with a guaranteed base special. No scatters land. Always pays at least 6x your bet.',
    GUEST: 'A sealed envelope reveals one venue bonus at random.',
    BEACH: 'Buys the Beach bonus: WILD REEL, 10 spins.',
    WAREHOUSE: 'Buys the Warehouse bonus: BASS DROP, 10 spins.',
    VOLTA: 'Buys the VOLTA bonus: STROBE, 10 spins. Always pays at least 10x your bet.',
    BLACK: 'One spin with a guaranteed x100 Neon Multiplier Wild on reels 1 to 3 plus a Salt Shaker on a premium. Always pays at least 100x your bet.',
  };
  // the rules page only (the bonus intro cards keep the short VENUE_INFO line)
  const VENUE_RULE = {
    Beach: 'Every winning cell lights and stays lit for the whole bonus. Light all 4 cells of reel 2, 3 or 4 and the lights roll: 1 in 3 that reel becomes a wild reel for the rest of the bonus: from the next spin on it drops in as 4 WILDs on the first drop of every spin. Otherwise it shorts out, goes dark and can be lit again. At most one wild reel. 10 spins. 4 or more VIP PASSES move the party up to the Warehouse, and the lights and the wild reel clear. A Beach you spin in (3 VIP PASSES) always pays at least 20x your bet.',
    Warehouse: 'The Bass multiplier starts at x3 and multiplies every win in the bonus. Every drop moves it up one rung (x4, x5, x10, x15 and on up to x250). It never resets.',
    VOLTA: 'Winning cells stay lit for the whole bonus. Light all 4 cells of reel 2, 3, 4 or 5 and the lights roll: 1 in 3 that reel becomes a wild reel: from the next spin on it drops in as 4 WILDs on the first drop of every spin, and on the tumbles after it more wilds drop into it than into the other reels. Otherwise it shorts out, goes dark and can be lit again. Up to 2 wild reels. Every VOLTA bonus pays at least 10x your bet.',
    Yacht: '6 VIP PASSES, or move up from VOLTA. Bass Drop (from x2) and Strobe (with the VOLTA roll) together, and the Black Card lands more often. Never sold.',
  };
  const SPECIAL_RULE = [
    ['BOUNCER', 'Throws every card symbol (A, K, Q, J, 10) off the board; the gaps refill from above.', 'sym-bouncer'],
    ['GLOWSTICK', 'Mystery: every Glowstick reveals as the same random pay symbol.', 'sym-glowstick'],
    ['SALT SHAKER', 'Picks a random pay symbol that shows 3 or more times, and every copy of it turns WILD. In BLACK CARD it picks a premium.', 'sym-salt'],
    ['LASER', 'A whole row turns WILD.', 'sym-laser'],
    ['CHAMPAGNE SPRAY', 'A 2x2 block of WILDs; the golden spray makes it 3x3.', 'sym-spray'],
    ['NEON MULTIPLIER WILD', 'A WILD with a multiplier from x2 to x250. Multipliers on one way add together.'],
    ['BLACK CARD', 'Pays the max win, 69,420x, on the spot and ends the round.', 'sym-blackcard'],
  ];
  function infoHTML() {
    const pay = P.cfg.pay, names = E.NAMES.map((n, i) => NAME_FIX[i] || n), cap = P.cap.toLocaleString('en-US');
    const px = v => (+v).toLocaleString('en-US', { maximumFractionDigits: 2 }) + 'x';
    const rows = pay.map((p, i) => `<tr><td><div class="pt-s"><div class="pt-sym">${symHTML(i)}</div><span>${names[i]}</span></div></td>${p.map(v => `<td>${px(v)}</td>`).join('')}</tr>`).join('');
    const split = (P.cal && P.cal.guest && P.cal.guest.split) || null;
    const guestOdds = split ? ` Odds: Beach ${(split[0] * 100).toFixed(0)}%, Warehouse ${(split[1] * 100).toFixed(0)}%, VOLTA ${(split[2] * 100).toFixed(0)}%.` : '';
    const modes = E.MODES.map(m => `<tr><td><b>${MODE_INFO[m][0]}</b></td><td class="num">${P.cfg.prices[m].toLocaleString('en-US')}x</td><td>${MODE_RULE[m]}${m === 'GUEST' ? guestOdds : ''}</td></tr>`).join('');
    const venues = ['Beach', 'Warehouse', 'VOLTA', 'Yacht'].map((v, i) => `<tr><td class="num">${i + 3}</td><td><b>${VENUE_INFO[v][0]}</b><br><small>${VENUE_INFO[v][1]}</small></td><td>${VENUE_RULE[v] || VENUE_INFO[v][2]}</td></tr>`).join('');
    return `<h2>PAYTABLE</h2>
      <p class="note">Pays in x your total bet, per way. At your bet of ${fmt(bet())}, 1x = ${fmt(bet())}.</p>
      <table class="pt"><thead><tr><th>Symbol</th><th>3</th><th>4</th><th>5</th><th>6</th></tr></thead><tbody>${rows}</tbody></table>
      <p><b>WILD</b> stands in for every pay symbol, never the VIP PASS. A way made only of WILDs pays as the ${names[0]}.</p>
      <p><b>VIP PASS</b> (scatter) pays nothing itself. At most one per reel. 3 or more pick a venue bonus.</p>
      <h2>HOW IT PAYS</h2>
      <p>6 reels, 4 rows, 4,096 ways. A way pays left to right from reel 1 on 3 to 6 adjacent reels. Winning symbols pop, the rest fall and new ones drop in (a tumble), until no win is left.</p>
      <h2>THE DROP</h2>
      <p>Every win in a row in one spin is one step of the build: HATS, FILTER, SNARE. The 4th win in a row is the DROP: that win and every later win in the same spin is multiplied by the drop multiplier (x2 to x250). Before the Drop the refills are mostly card symbols; from the Drop on they bring far more premium symbols. An ENCORE carries on the same meter. The meter resets every spin. In the Warehouse and the Yacht the Bass multiplier takes its place.</p>
      <h2>SPECIALS</h2>
      <p class="note">They fire on the landed board before wins count, in this order.</p>
      <ul class="sp">${SPECIAL_RULE.map(([t, d, a]) => `<li>${a && AS.has(a) ? `<img class="sp-ic" src="${AS.url(a)}" alt="">` : ''}<b>${t}</b> ${d}</li>`).join('')}</ul>
      <h2>ENCORE</h2>
      <p>Exactly 2 VIP PASSES after the last tumble (base game and HYPE): the lights cut, and every reel without a VIP PASS respins once, then tumbles again. 3 or more VIP PASSES after that trigger the bonus.</p>
      <h2>VENUE BONUSES</h2>
      <table class="vt"><thead><tr><th>Passes</th><th>Venue</th><th>What builds</th></tr></thead><tbody>${venues}</tbody></table>
      <p>10 free spins each. 3 VIP PASSES in a bonus add 5 spins. 4 or more in Beach, Warehouse or VOLTA move the party up one venue (spins left are kept); in the Yacht they add 5 spins. The Yacht is never sold: it comes only from 6 VIP PASSES or an upgrade.</p>
      <h2>BET MODES</h2>
      <table class="mt"><thead><tr><th>Mode</th><th>Price</th><th>What it does</th></tr></thead><tbody>${modes}</tbody></table>
      <p class="note">Price is in x your bet. Bought bonuses and one-spin modes play real spins on the same paytable.</p>
      <h2>RTP AND MAX WIN</h2>
      <p><b>RTP 96.50%</b> in every mode. <b>Max win ${cap}x</b> your bet: a round that reaches it pays exactly ${cap}x and ends. A round's total win is rounded down to 0.01x your bet.</p>
      <h2>DISCLAIMER</h2>
      <p>Malfunction voids all wins and plays. A consistent internet connection is required. In the event of a disconnection, reload the game to finish any uncompleted rounds. The expected return is calculated over many plays. The game display is not representative of any physical device and is for illustrative purposes only. Winnings are settled according to the amount received from the Remote Game Server and not from events within the web browser. TM and &copy; 2026 Engine.</p>`;
  }
  function openInfo() { if (!P) return; $('#infoBody').innerHTML = infoHTML(); $('#infoBody').scrollTop = 0; $('#info').classList.add('on'); }

  // ---------- controls ----------
  // Engine: any mode over 2x asks first (price, what it buys, CONFIRM / CANCEL). One-shot buys ask every time;
  // a mode that stays on (HYPE) asks once per mode and bet.
  let confirmOpen = null;
  function confirmBuy(m) {
    return new Promise(res => {
      const c = $('#card'), b = c.querySelector('.cardbox'), price = P.cfg.prices[m];
      b.className = 'cardbox confirm';
      b.innerHTML = `<h2>CONFIRM</h2><h1>${MODE_INFO[m][0]}</h1><div class="big">${fmt(price * bet())}</div>
        <p class="cprice">${price.toLocaleString('en-US')}x your bet of ${fmt(bet())}${['HYPE'].includes(m) ? ' per spin' : ''}</p><p>${MODE_RULE[m]}</p>
        <div class="betrow" id="cBetRow"><span class="bl">BET</span><button id="cBetDown" class="slab bx" type="button" aria-label="Bet down"><img src="assets/ui/minus.webp" alt="" draggable="false"></button><b id="cBetVal">${fmt(bet())}</b><button id="cBetUp" class="slab bx" type="button" aria-label="Bet up"><img src="assets/ui/plus.webp" alt="" draggable="false"></button></div>
        <div class="cbtns"><button class="cbtn no" id="cCancel">CANCEL</button><button class="cbtn yes" id="cOk">CONFIRM</button></div>`;
      c.classList.add('on');
      // Oz 12-14: the bet changes right here; the price and the "Nx your bet of $y" line follow it (same stepBet as the HUD buttons)
      const paint = () => { b.querySelector('.big').textContent = fmt(price * bet()); b.querySelector('.cprice').textContent = `${price.toLocaleString('en-US')}x your bet of ${fmt(bet())}${['HYPE'].includes(m) ? ' per spin' : ''}`;
        const ok = b.querySelector('#cOk'); ok.disabled = price * bet() > S.balance + 1e-9; betRows(); };
      for (const [id, dir] of [['#cBetDown', -1], ['#cBetUp', 1]]) b.querySelector(id).onclick = e => { e.stopPropagation(); stepBet(dir); paint(); };
      paint();
      const end = ok => { if (!confirmOpen) return; if (ok && price * bet() > S.balance + 1e-9) return; confirmOpen = null; c.classList.remove('on'); lockInput(400); res(ok); };
      confirmOpen = end;
      b.querySelector('#cOk').onclick = e => { e.stopPropagation(); end(true); };
      b.querySelector('#cCancel').onclick = e => { e.stopPropagation(); end(false); };
    });
  }
  let confirmedKey = '';
  // Oz 12-14: a tap that closes a card or lands on an overlay or banner is not a slam. A slam (T() x0.3) only speeds the spin it was pressed on.
  const tapIsOverlay = () => overlayUp() || inputLocked() || bannersUp > 0;
  async function onSpin() {
    if (AUTO.n > 0) { AUTO.n = 0; hud(); if (S.busy && !tapIsOverlay()) { S.slam = true; skipNow(); } return; }   // the spin slab stops autoplay
    if (S.busy) { if (!tapIsOverlay()) { S.slam = true; skipNow(); hud(); } return; }
    if (confirmOpen || inputLocked() || overlayUp()) return;
    const m = S.mode, k = m + '@' + S.betIdx;
    if (P.cfg.prices[m] > 2 && S.balance >= bet() * P.cfg.prices[m] && confirmedKey !== k) {
      if (!(await confirmBuy(m))) return;
      confirmedKey = m + '@' + S.betIdx;   // a mode that stays on (HYPE or an armed buy) asks once per mode and bet (Oz 12-14: the bet may have changed on the card, so read it now)
    }
    playRoundUI(m);
  }
  $('#spin').onclick = () => onSpin();
  // tap the board (or press Space) to skip: lands the reels, cuts a tease short
  $('#board').addEventListener('click', () => { if (S.busy && !tapIsOverlay()) { S.slam = true; skipNow(); hud(); } });
  window.addEventListener('keydown', e => {
    const key = e.code === 'Space' || e.code === 'Enter';
    if (key) e.preventDefault();
    if (e.code === 'Escape') { for (const q of ['#info', '#modeMenu', '#autoMenu']) if ($(q).classList.contains('on')) { $(q).classList.remove('on'); lockInput(300); return; } }
    if (confirmOpen) { if (e.code === 'Escape') confirmOpen(false); else if (e.code === 'Enter' && !inputLocked()) confirmOpen(true); return; }
    if (!key || e.repeat) return;
    if (inputLocked()) return;
    // only the topmost overlay hears the press; a press never falls through to a spin while anything is up
    if (sceneResolve) return sceneResolve();
    if (tierTap) return tierTap();
    if (cardResolve) return cardResolve();
    if (overlayUp()) return;
    if (e.code === 'Enter') return;
    onSpin(); });
  $('#betUp').onclick = () => { stepBet(1); };
  $('#betDown').onclick = () => { stepBet(-1); };
  $('#mmBetUp').onclick = e => { e.stopPropagation(); stepBet(1); };
  $('#mmBetDown').onclick = e => { e.stopPropagation(); stepBet(-1); };
  $('#turbo').onclick = () => { S.speed = (S.speed + 1) % 3; store.set('afterhours.speed', S.speed); rigSpeed(); hud(); };   // normal, turbo, super turbo
  $('#sound').onclick = () => { AU.setSound(!AU.soundOn); S.sound = AU.soundOn; hud(); };
  // autoplay picker
  function buildAutoMenu() { const l = $('#autoList'); l.innerHTML = '';
    for (const n of [10, 25, 50, 100]) { const b = document.createElement('button'); b.className = 'pbtn big'; b.textContent = n + ' SPINS'; b.onclick = () => { $('#autoMenu').classList.remove('on'); lockInput(300); startAuto(n); }; l.appendChild(b); } }
  async function startAuto(n) {
    if (S.busy || !['BASE', 'HYPE'].includes(S.mode)) return;
    AUTO.n = n; hud();
    while (AUTO.n > 0) {
      const cost = bet() * P.cfg.prices[S.mode]; if (S.balance < cost || !['BASE', 'HYPE'].includes(S.mode)) break;
      const r0 = S.rounds, bonus0 = S.bonuses || 0; AUTO.n--; hud();
      await playRoundUI(S.mode);
      if (S.rounds === r0 || (S.bonuses || 0) > bonus0) break;   // a round that did not run, or a bonus, ends autoplay
      await new Promise(r => setTimeout(r, T(350)));
    }
    AUTO.n = 0; hud(); }
  $('#autoBtn').onclick = () => { if (AUTO.n > 0) { AUTO.n = 0; hud(); return; } if (S.busy || inputLocked()) return; if (!['BASE', 'HYPE'].includes(S.mode)) { S.mode = 'BASE'; hud(); } buildAutoMenu(); $('#autoMenu').classList.add('on'); };
  $('#autoClose').onclick = () => { $('#autoMenu').classList.remove('on'); lockInput(300); };
  $('#autoMenu').addEventListener('click', e => { if (e.target.id === 'autoMenu') { $('#autoMenu').classList.remove('on'); lockInput(300); } });   // one switch over music and effects, remembered
  $('#infoBtn').onclick = openInfo;
  $('#info').addEventListener('click', e => { if (e.target.id === 'info' || e.target.id === 'infoClose') { $('#info').classList.remove('on'); lockInput(300); } });
  $('#modeBtn').onclick = () => { if (S.busy) return; buildModeMenu(); $('#modeMenu').classList.add('on'); };
  $('#modeClose').onclick = () => { $('#modeMenu').classList.remove('on'); lockInput(300); };
  $('#modeMenu').addEventListener('click', e => { if (e.target.id === 'modeMenu') { $('#modeMenu').classList.remove('on'); lockInput(300); } });

  // test hook
  window.AH = { S, setCell: (r, h, v) => setCell(r, h, v), syms: { WILD, SCAT, BAND }, symQA: (v, ev) => symQA(v, ev),   // setCell, symQA: QA only (paint one board cell; one symbol's idle / land / win)
    get busy() { return S.busy; }, get E() { return E; }, get P() { return P; }, openInfo, spin: () => playRoundUI(S.mode), play: (m, seed) => playRoundUI(m, seed), force, setMode: m => { S.mode = m; hud(); },
    findSeed: (m, k) => findSeed(m, FORCE[k][1]), get teaseHits() { return teaseHits; }, bigWin: x => bigWin(x), react, assets: AS, autoStart: 0,
    banner: (t, s, ms, cls, icon) => banner(t, s, ms, cls, icon),   // fix round 4: QA (sizes.js shows the longest neon banner at every size)
    wildReels: rs => { document.querySelectorAll('.wreel, .wreelTag').forEach(e => e.remove()); WREELS.clear(); rs.forEach(addWildReel); } };   // fix round 5: QA (sizes.js forces adjacent wild reels)

  // ---------- fix round 2 (lobby checklist row 18): the splash. A load bar until the game is ready, then CONTINUE. It shows on the public page;
  // "Don't show again" (localStorage) skips it, and QA URLs (?debug, ?seed, ?nosplash) skip it unless ?splash asks for it. AH.ready is set when the
  // game is ready, as before; AH.splashUp says the splash still covers it, AH.continue() closes it. ----------
  const SPLASH_KEY = 'afterhours.nosplash', SP = $('#splash');
  const splashWanted = Q.has('splash') || (store.get(SPLASH_KEY) !== '1' && !['debug', 'seed', 'nosplash'].some(k => Q.has(k)));
  if (SP && splashWanted) SP.classList.add('on');
  const spOn = () => !!SP && SP.classList.contains('on');
  function splashProg(f) { try { window.AHLoader && window.AHLoader.prog(f); } catch (e) {} const i = spOn() && SP.querySelector('.spbar i'); if (i) i.style.width = Math.round(Math.min(1, f) * 100) + '%'; }
  function splashArt() {
    try { AS.has('logo') && window.AHLoader && window.AHLoader.logo(AS.url('logo')); } catch (e) {}
    if (!spOn()) return;
    if (AS.url('bg-rooftop')) SP.querySelector('.spbg').style.backgroundImage = `url("${AS.url('bg-rooftop')}")`;
    SP.querySelectorAll('img[data-sp]').forEach(i => { const u = AS.url(i.dataset.sp); if (u) i.src = u; else i.remove(); });
    if (AS.has('logo')) SP.querySelector('.splogo').innerHTML = `<img src="${AS.url('logo')}" alt="AFTERHOURS">`;
  }
  function splashReady() { try { window.AHLoader && window.AHLoader.done(); } catch (e) {} if (!spOn()) return; splashProg(1); SP.classList.add('ready');
    const go = SP.querySelector('.go'); go.disabled = false; try { go.focus({ preventScroll: true }); } catch (e) {} }
  function splashClose() { if (!spOn() || !SP.classList.contains('ready') || SP.classList.contains('out')) return; lockInput(600); SP.classList.add('out');
    try { AU.logo && AU.logo(); } catch (e) {}   // fix round 4: the logo sting (the motif shared with the trigger and the tier stings)
    setTimeout(() => SP.classList.remove('on', 'out'), 460); }
  if (SP) {
    SP.querySelector('.go').addEventListener('click', e => { e.stopPropagation(); splashClose(); });
    // Oz 2026-12-10: the cards pop in once the Hooligans ident has faded (or at once when there is no ident: QA links)
    const showCards = () => SP.classList.add('shown');
    if (window.AHLoader && window.AHLoader.up()) addEventListener('ah:shown', showCards, { once: true }); else showCards();
    // the cards are interactive (Time's Up splash): they tilt toward the pointer, and a tap or click pops them; a tap anywhere else continues
    SP.querySelectorAll('.spcard').forEach(c => {
      c.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const r = c.getBoundingClientRect();
        c.style.setProperty('--rx', ((0.5 - (e.clientY - r.top) / r.height) * 10).toFixed(2) + 'deg'); c.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 12).toFixed(2) + 'deg'); });
      c.addEventListener('pointerleave', () => { c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); });
      c.addEventListener('click', e => { e.stopPropagation(); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); try { AU.click && AU.click(); } catch (e2) {} });
      c.addEventListener('animationend', e => { if (e.animationName === 'spTapPop') c.classList.remove('pop'); });
    });
    SP.addEventListener('click', e => { if (e.target.closest('.spskip')) return; splashClose(); });
    addEventListener('keydown', e => { if (!spOn() || !SP.classList.contains('ready') || (window.AHLoader && window.AHLoader.up())) return; if (['Tab', 'Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); splashClose(); }, true);
    const cb = SP.querySelector('.spskip input'); cb.checked = store.get(SPLASH_KEY) === '1'; cb.addEventListener('change', () => store.set(SPLASH_KEY, cb.checked ? '1' : '0'));
  }
  Object.defineProperty(window.AH, 'splashUp', { get: spOn }); window.AH.continue = splashClose;

  (async () => {
    await AS.ready;
    splashArt(); splashProg(0.1);
    document.querySelectorAll('img[data-asset]').forEach(i => { i.addEventListener('load', () => placeCues()); i.src = AS.url(i.dataset.asset); });
    if (AS.has('logo')) { const l = $('.logo'); l.classList.add('img'); l.innerHTML = `<img src="${AS.url('logo')}" alt="AFTERHOURS">`; }
    setVenue('Rooftop');
    // decode every symbol and the first scene first, so nothing is blank on the first boards (phone shot 2026-12-01)
    const SYMS = [...ART.map(n => 'sym-' + n), 'sym-wild', 'sym-scatter', 'sym-band', 'sym-nate', 'sym-glowstick', 'sym-blackcard', 'sym-model-open', 'sym-model-glass', 'sym-champagne-base', 'sym-champagne-spoon'];
    // 66-preload-rigs: the three rigs start downloading now, alongside the art (PixiJS, rig json, atlases); they mount and warm after the engine
    const t0 = performance.now();
    if (!Q.has('norig')) waitFor('AHRig', 12000).then(R => R && R.preload && ['nate', 'hostess'].forEach(w => R.preload(w)));
    waitFor('AHBouncer', 12000).then(B => B && B.preload());
    // + the Guest List envelope and its title (66-preload-rigs): a VIP trigger can land on the very first spin, and it opens on that card
    const FIRST = [...SYMS, 'bg-rooftop', 'nate', 'hostess', 'logo', 'tier-drop', 'splash-bouncer', ...FIRST_TRIGGER]; let got = 0;   // fix round 2: + splash art, one tick of the load bar each
    await Promise.all(FIRST.map(n => AS.preload([n]).then(() => splashProg(0.1 + 0.6 * (++got / FIRST.length)))));
    try { await loadEngine(); } catch (e) { $('#loading').textContent = 'ENGINE FAILED TO LOAD: ' + e.message; try { window.AHLoader && window.AHLoader.fail('Engine failed to load'); } catch (e2) {} console.error(e); return; }
    splashProg(0.75);
    initBoard(); layout(); hud(); resetMeter(null);
    // 66-preload-rigs: Nate and the hostess mount and warm (one hidden render of every move), the Bouncer loads and warms (every pose), all
    // before READY, so no character's first move plays cold and the Bouncer never waits on his download mid-spin. The bar ticks 0.75 to 0.95
    // as each lands. A 12 s cap: a rig that has not landed by then never blocks the game (the stills stand in; a late rig still swaps in).
    // the audio context is built here, behind the load bar (suspended until the first tap): building it inside the CONTINUE tap blocked the
    // main thread 0.25 to 0.7 s and froze the cast as the splash faded (66-preload-rigs)
    try { AU.prepare && AU.prepare(); } catch (e) {}
    let ticks = 0; const tick = () => splashProg(0.75 + 0.2 * Math.min(1, ++ticks / 3));
    const cast = Promise.all([mountRigs(tick), waitFor('AHBouncer', 12000).then(B => B ? B.warm() : false).catch(() => false).then(ok => { tick(); return ok; })]);
    const castRes = await Promise.race([cast, new Promise(r => setTimeout(() => r(null), 12000))]);
    window.AH.cast = { ms: Math.round(performance.now() - t0), timedOut: !castRes, rigged: $('#app').classList.contains('rigged'), bouncer: !!(window.AHBouncer && AHBouncer.warmed) };
    if (!castRes) console.warn('[AFTERHOURS] characters not ready after 12 s: the stills stand in until the rigs land');
    if (Q.has('debug')) { document.documentElement.classList.add('dbg'); buildDebug(); }
    $('#loading').classList.add('gone');
    window.AH.ready = true; splashReady();
    // the rest decodes in the background, three at a time: first-trigger art first (bonus covers, venue backgrounds, titles, tier words,
    // special icons), then everything else. Sounds stay deferred (js/audio.js starts them at AH.ready).
    const REST = Object.keys(AS.MAP || {}).filter(n => n !== 'font' && AS.has(n) && !FIRST.includes(n));
    const PRIO = /^(cover-|bg-|title-|tier-|sym-(salt|laser|bouncer|spray)$)/;
    // Oz 2026-12-10: wait for the Hooligans ident to finish first, so the background decode never stutters its spray
    const rest = () => { AS.queue(REST.filter(n => PRIO.test(n))); AS.queue(REST.filter(n => !PRIO.test(n))); };
    if (window.AHLoader && AHLoader.up()) addEventListener('ah:shown', () => setTimeout(rest, 400), { once: true }); else rest();
  })();
})();
