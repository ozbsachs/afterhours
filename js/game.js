// AFTERHOURS prototype front end. Runs the REAL engine (math/afterhours-engine.js) in the browser and animates its round record.
// Every number on screen comes from playRound's record; the front end never draws a random number for the game.
// URL flags: ?debug (force panel), ?seed=N (deterministic seeds N, N+1, ...), ?speed=0.3 (animation speed factor), ?turbo
'use strict';
(() => {
  const Q = new URLSearchParams(location.search);
  const $ = s => document.querySelector(s);
  const R = 6, H = 4, WILD = 10, SCAT = 11, BAND = 12;
  let E, P;                                  // engine module, prepared math
  const MODE_INFO = {
    BASE: ['BASE', 'The night as it comes'],
    HYPE: ['HYPE', 'Bonus 5x as likely'],
    VIP: ['VIP SPIN', 'One spin, a guaranteed special, always pays at least 6x bet, no scatters'],
    GUEST: ['GUEST LIST', 'Sealed envelope: Beach, Warehouse or VOLTA'],
    BEACH: ['BEACH', 'Buy WRISTBANDS (3-scatter bonus)'],
    WAREHOUSE: ['WAREHOUSE', 'Buy BASS DROP (4-scatter bonus)'],
    VOLTA: ['VOLTA', 'Buy STROBE (5-scatter bonus)'],
    BLACK: ['BLACK CARD', 'Neon wild x100+ plus a Salt Shaker, always pays at least 100x bet'],
  };
  const VENUE_INFO = {
    Rooftop: ['ROOFTOP BAR', ''],
    Beach: ['BEACH', 'WRISTBANDS', 'Cash wristbands stick where they land. Nate collects every one at the end of every spin.'],
    Warehouse: ['WAREHOUSE', 'BASS DROP', 'The drop never resets. Every drop moves the Bass up one rung, all bonus long.'],
    VOLTA: ['VOLTA', 'STROBE', 'Winning cells light up. Light a whole reel and it turns WILD for the rest of the bonus.'],
    Yacht: ['THE YACHT', 'AFTERPARTY', 'Bass Drop and Strobe together, and the Black Card lands more often.'],
  };
  const SPECIAL_INFO = {
    bouncer: ['BOUNCER', 'Throws out every card symbol'],
    glowstick: ['GLOWSTICK', 'All glowsticks reveal as one symbol'],
    saltShaker: ['SALT SHAKER', 'Every copy of one symbol turns WILD'],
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
  const NAME_FIX = { 1: 'Salt' };
  // v7 symbol life (Oz 2026-12-02, Waylanders / Yokai bar): every symbol idles on its own motion, lands by its weight, wins with its own move.
  // Pieces sit in .pc; glints are masked to the symbol's own pixels (--m), so light only ever crosses the object, never the empty cell.
  const CLS = ['model', 'salt', 'wristbands', 'vinyl', 'shades'];
  const tw = (x, y, c = '') => `<i class="tw ${c}" style="left:${x}%;top:${y}%"></i>`;
  const ov = (name, c) => `<img class="ov ${c}" src="${AS.url(name)}" alt="" draggable="false">`;
  const PIECES = {
    model: () => `${ov('sym-model', 'f-wink')}${AS.has('sym-model-glass') ? ov('sym-model-glass', 'f-glass') : ''}${tw(52, 13, 't-sg')}${tw(85.5, 46, 't-gl')}`,
    salt: () => `${AS.has('sym-champagne-spoon') ? ov('sym-champagne-spoon', 'spoon') : ''}${tw(49, 24, 'g1')}${tw(40, 44, 'g2')}${tw(58, 38, 'g3')}${tw(34, 55, 'g4')}${tw(62, 52, 'g5')}${tw(48, 50, 'g6')}`
      + [[-34, -40], [30, -46], [-46, -6], [44, -14], [-12, -54], [16, -30], [0, -62]].map(([x, y], i) => `<i class="gl" style="--gx:${x}%;--gy:${y}%;--gd:${i * 30}ms"></i>`).join(''),
    wristbands: () => `${tw(59.5, 44, 's1')}${tw(36, 74.6, 's2')}${tw(78, 53, 's3')}${tw(40, 14, 's4')}${tw(66, 88, 's5')}`,
    vinyl: () => `${ov('sym-vinyl', 'lab')}<i class="mk"><i class="wedge"></i></i>`,
    shades: () => `<i class="mk"><i class="sweep"></i></i>`,
  };
  function premium(s) {
    const k = CLS[s], base = k === 'model' && AS.has('sym-model-open') ? 'sym-model-open' : k === 'salt' && AS.has('sym-champagne-base') && AS.has('sym-champagne-spoon') ? 'sym-champagne-base' : 'sym-' + ART[s];
    return `<div class="sym art high high-${ART[s]} p-${k}" style="--m:url(${AS.url('sym-' + ART[s])})"><span class="pc">${img(base, LBL[s])}${PIECES[k]()}</span><b class="lbl dbg">${LBL[s]}</b></div>`;
  }
  // each symbol's own colour: its win glow and its pop particles. Colours are the palette vars in style.css :root (one place), never hex here.
  const COL = ['var(--pink)', 'var(--gold)', 'var(--teal)', 'var(--mag)', 'var(--cyan)', 'var(--mag)', 'var(--cyan)', 'var(--yellow)', 'var(--blue)', 'var(--pink)'];
  const colOf = s => s >= 0 && s <= 9 ? COL[s] : s === WILD ? 'var(--cyan)' : s === SCAT ? 'var(--gold)' : s === BAND ? 'var(--mag)' : s === 'glow' ? 'var(--teal)' : 'var(--gold)';
  const img = (name, alt) => `<img src="${AS.url(name)}" alt="${alt}" draggable="false">`;
  const art = (name, lbl, cls, extra = '') => `<div class="sym art ${cls}">${img(name, lbl)}<b class="lbl dbg">${lbl}</b>${extra}</div>`;
  function symHTML(v) {
    const s = sv(v);
    if (s === 'blank') return '<div class="sym blank"></div>';
    if (s === 'glow') return AS.has('sym-glowstick') ? art('sym-glowstick', 'GLOWSTICK', 'glow img') : '<div class="sym glow"><span class="glyph">GLOW<br>STICK</span></div>';
    if (s === 'black') return AS.has('sym-blackcard') ? art('sym-blackcard', 'BLACK CARD', 'blackcard img', '<b class="val">69,420x</b>') : '<div class="sym blackcard"><span class="glyph">BLACK<br>CARD</span><b class="lbl">69,420x</b></div>';
    if (s >= 0 && s <= 4) return premium(s);
    if (s >= 5 && s <= 9) return art('sym-' + ART[s], LBL[s], 'low low-' + ART[s], '<i class="mk fl"></i>').replace('<div class="sym art', `<div style="--m:url(${AS.url('sym-' + ART[s])})" class="sym art`);
    if (s === WILD) { const m = v && v.mult ? `<span class="mult">x${v.mult}</span>` : ''; return art('sym-wild', m ? 'NEON WILD' : 'WILD', 'wild', '<i class="mk fl"></i>' + m).replace('<div class="sym art', `<div style="--m:url(${AS.url('sym-wild')})" class="sym art`); }
    if (s === SCAT) return AS.has('sym-scatter') ? art('sym-scatter', 'VIP PASS', 'scat img') : '<div class="sym scat"><span class="glyph">VIP<br>PASS</span></div>';
    // the cash value is drawn by code over the band art
    if (s === BAND) return AS.has('sym-band') ? art('sym-band', 'CASH BAND', 'band img', `<span class="val">${xb(v.value)}</span>`) : `<div class="sym band"><span class="glyph">CASH BAND</span><span class="val">${xb(v.value)}</span></div>`;
    return `<div class="sym neon"><span class="glyph">?</span></div>`;
  }
  const key = v => JSON.stringify(v);
  // VOLTA / Yacht wild reels: every cell on a wild reel shows WILD (VIP PASSES stay), whatever the record grid holds there (DIAGNOSIS 9)
  const WREELS = new Set();
  const shown = (v, r) => { if (!WREELS.has(r)) return v; const s = sv(v); return (s === SCAT || s === BAND || s === 'blank' || s === WILD) ? v : WILD; };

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
  }
  // the neon wild buzzes on (tube flicker), and a multiplier badge pops in after it
  function buzzOn(el) {
    const im = el.querySelector('.sym.wild img'); if (!im) return;
    im.animate([{ opacity: 0.3, easing: 'steps(1, end)' }, { opacity: 1, offset: 0.12, easing: 'steps(1, end)' }, { opacity: 0.45, offset: 0.2, easing: 'steps(1, end)' }, { opacity: 1, offset: 0.32, easing: 'steps(1, end)' }, { opacity: 0.6, offset: 0.4, easing: 'steps(1, end)' }, { opacity: 1, offset: 0.55 }, { opacity: 1 }], { duration: T(520), easing: 'linear' });   // per-keyframe steps (a steps() easing on the whole effect held the wild at 10% for all of it: the ghost WILDs)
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
  function symLand(el) {
    const w = el.querySelector('.p-model .f-wink'); if (w) w.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: T(700), easing: 'linear' });
    el.querySelectorAll('.p-salt .tw').forEach((t, i) => t.animate([{ transform: 'scale(0) rotate(0deg)', opacity: 0 }, { transform: 'scale(1.3) rotate(45deg)', opacity: 1, offset: 0.4 }, { transform: 'scale(0) rotate(90deg)', opacity: 0 }], { duration: T(520), delay: T(i * 40), easing: 'ease-out' }));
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
    const TEASE = respin ? 260 : reels.length === R ? 900 : 600;   // an ENCORE respin teases briskly (it was 600 ms a reel, 14 s rounds)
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
        if (p.scat) { AU.scatter(++scatN); const h = grid[p.r].findIndex(v => sv(v) === SCAT); if (h >= 0) scatFlare(cells[p.r][h]); }
        for (let h = 0; h < H; h++) { if (sv(grid[p.r][h]) === WILD) buzzOn(cells[p.r][h]); else symLand(cells[p.r][h]); }
        if (p.tease) { AU.teaseEnd(p.k === nTease); const c = document.getElementById('tz' + p.r); if (c) c.classList.add('off'); }
      });
      if (p.tease) {   // every reel still to land spins as a streak; each one runs hot when the reel before it stops
        const prev = plan[i - 1], from = prev ? prev.land : 0;
        at(from, () => {
          if (p.k === 1) {
            for (const q of plan) if (q.tease) { const c = fxEl('tease', cellRect(q.r, 0, 1, H)); c.id = 'tz' + q.r; c.innerHTML = '<i></i>'; fxEls.push(c); }
            react('nate', 'point', Math.min(4000, (plan[plan.length - 1].land - from))); $('#machine').classList.add('teasing');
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
    fxEls.forEach(e => e.remove()); $('#machine').classList.remove('teasing');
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
  async function tumbleTo(next, popped) {
    const pop = new Set(popped.map(([r, h]) => r * H + h));
    if (pop.size) AU.cue('tumble-pop', tumbleN);
    const per = pop.size > 14 ? 4 : 7;
    await Promise.all([...pop].map(i => { const r = (i / H) | 0, h = i % H, el = cells[r][h];
      setTimeout(() => sparks(r, h, el.style.getPropertyValue('--c') || 'var(--text)', per), T(110));
      return anim(el, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.32)', opacity: 1, offset: 0.35 }, { transform: 'scale(0)', opacity: 0 }], 320).then(() => el.remove()); }));
    board.classList.remove('showwin');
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
    await Promise.all(jobs);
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
  async function banner(t, s, ms = 900, cls = '', icon = null) {
    const b = $('#banner'); b.className = cls; b.querySelector('.t').textContent = t;
    const ic = b.querySelector('.ic'); ic.innerHTML = icon && AS.has(icon) ? img(icon, t) : ''; b.classList.toggle('hasic', !!ic.innerHTML);
    b.classList.toggle('artword', !!ic.innerHTML && /^tier-/.test(icon));   // a word drawn as art replaces the typed title
    b.querySelector('.s').textContent = s || ''; b.querySelector('.s').style.display = s ? '' : 'none';   // (this line sat inside the comment above in v4, so subtitles never showed)
    await anim(b, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(0.5)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1.08)', offset: 0.25 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.8 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(1.2)' }], ms, { easing: 'ease-out' });
  }
  function flash(color = 'var(--text)', ms = 500, peak = 0.35) { const f = $('#flash'); f.style.background = color; return anim(f, [{ opacity: peak }, { opacity: 0 }], ms); }
  function shake(ms = 600, px = 14) { px = Math.min(9, px * 0.6 * Math.min(1, CELL / 110)); const kf = []; for (let i = 0; i < 10; i++) kf.push({ transform: `translate(${(Math.random() - 0.5) * px * 2}px, ${(Math.random() - 0.5) * px * 2}px)` }); kf.push({ transform: 'translate(0,0)' });
    return anim($('#board'), kf, ms, { easing: 'linear', fill: 'none' }); }   // the reels shake inside the stone frame: the frame, HUD and header never move or cross
  function popup(html, ms = 900) { const p = $('#popup'); p.innerHTML = html;
    return anim(p, [{ opacity: 0, transform: 'translate(-50%, 20px) scale(0.8)' }, { opacity: 1, transform: 'translate(-50%, 0) scale(1.1)', offset: 0.2 }, { opacity: 1, transform: 'translate(-50%, -10px) scale(1)', offset: 0.8 }, { opacity: 0, transform: 'translate(-50%, -30px)' }], ms); }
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
  const overlayUp = () => ['#scene', '#tier', '#card', '#modeMenu', '#info', '#autoMenu'].some(q => $(q).classList.contains('on'));
  // autoplay: BASE and HYPE only; stops on any bonus, a buy mode, or a short balance
  const AUTO = { n: 0 };

  // ---------- HUD ----------
  const BOLT = '<svg viewBox="0 0 12 20" aria-hidden="true"><path d="M7.5 0 0 11.5h4.6L3.2 20 12 7.6H7.1z"/></svg>';
  let winShown = 0;
  function setWin(x) { winShown = x; $('#win').textContent = xb(x); }
  function hud() {
    $('#balance').textContent = fmt(S.balance); $('#bet').textContent = fmt(bet());
    const price = P.cfg.prices[S.mode];
    $('#modeName').textContent = S.mode === 'BASE' ? '' : MODE_INFO[S.mode][0]; $('#modeBtn').classList.toggle('armed', S.mode !== 'BASE');
    $('#cost').textContent = price === 1 ? '' : MODE_INFO[S.mode][0] + ' ' + fmt(bet() * price); $('#cost').classList.toggle('long', $('#cost').textContent.length > 14);
    $('#spin').disabled = S.busy && S.slam; $('#spin').classList.toggle('busy', S.busy);
    const sp = $('#turbo'); sp.classList.toggle('on', S.speed > 0); sp.dataset.speed = S.speed;
    sp.setAttribute('aria-label', 'Speed: ' + ['normal', 'turbo', 'super turbo'][S.speed]);
    $('#sound').classList.toggle('off', !S.sound); $('#sound').setAttribute('aria-label', S.sound ? 'Sound on' : 'Sound off');
    $('#betDown').disabled = $('#betUp').disabled = S.busy || AUTO.n > 0;
    $('#modeBtn').disabled = S.busy || AUTO.n > 0;
    $('#autoBtn').classList.toggle('on', AUTO.n > 0); $('#autoN').textContent = AUTO.n > 0 ? AUTO.n : '';
  }
  function buildModeMenu() {
    const list = $('#modeList'); list.innerHTML = '';
    for (const m of E.MODES) {
      const b = document.createElement('button'); b.className = 'modeItem' + (m === S.mode ? ' sel' : ''); b.dataset.mode = m;
      b.innerHTML = `<b>${MODE_INFO[m][0]}</b><span class="px">${P.cfg.prices[m]}x &middot; ${fmt(P.cfg.prices[m] * bet())}</span><small>${MODE_INFO[m][1]}</small>`;
      b.onclick = () => { S.mode = m; confirmedKey = ''; $('#modeMenu').classList.remove('on'); lockInput(300); hud(); };
      list.appendChild(b);
    }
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
      react('both', 'cheer');
      await banner('BLACK CARD', 'MAX WIN 69,420x', 2400, 'black', 'sym-blackcard');
      return;
    }
    const ICON = { bouncer: 'sym-bouncer', glowstick: 'sym-glowstick', saltShaker: 'sym-salt', laser: 'sym-laser', champagneSpray: 'sym-spray', neonWild: 'sym-wild' };
    const loud = specialWins(sp, sr);   // the full-board banner only when this special makes a win this spin
    const lbl = loud ? banner(title, sub, 1100, 'special', ICON[sp.special]) : Promise.resolve();
    const wildAt = (r, h) => { const v = G[r][h]; if (isBand(v) || sv(v) === SCAT) return; if (sv(v) === WILD) return; setCell(r, h, WILD); };
    if (sp.special === 'bouncer') {
      sp.removed.forEach(([r, h]) => cells[r][h].classList.add('mark')); AU.cue('bouncer-thump');
      await wait(500); await lbl; await tumbleTo(sp.grid, sp.removed);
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
      AU.cue('champagne-pop'); if (sp.golden) { if (loud) banner('GOLDEN SPRAY', '3x3 wild block', 900); AU.cue('glass-clink'); }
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
    // win show (Oz 2026-12-02, like FRIES): the winners pop once over 0.3 s, then each way gets a pay tag on its last reel: pay, then the multiplier
    board.style.setProperty('--popT', Math.max(60, T(300)) + 'ms'); board.style.setProperty('--winT', Math.max(160, T(920)) + 'ms');   // v7: each premium's own win move
    win.forEach(([r, h]) => cells[r][h].classList.add('win'));
    if (win.length) { board.classList.add('showwin'); await wait(300); }
    const tags = win.length ? payTags(st, win) : [];
    if (st.lit && st.lit.length) { st.lit.forEach(([r, h]) => $(`#slot${r}${h}`).classList.add('lit')); AU.cue('strobe-click', st.lit.length); }
    ctx.spinWin += st.pay; setWin(ctx.base + ctx.spinWin); liveBonusTotal(ctx);
    if (!tags.length && st.pay > 0) popup(`${xb(st.pay)}${st.mult > 1 ? `<span class="x">x${st.mult}</span>` : ''}`, 1000);
    await wait(st.step >= 4 ? 800 : 620);
    tags.forEach(d => d.remove());
    liveBuild(ctx);
    if (st.newWildReels) for (const r of st.newWildReels) { addWildReel(r); liveBuild(ctx); reelFlash(r); AU.cue('strobe-click', 'reel'); AU.cue('crowd-cheer'); await banner('WILD REEL', 'Reel ' + (r + 1) + ' is WILD for the rest of the bonus', 1100); }
  }
  // one pay tag per cell: the ways that end on the same last-reel cell are added into one tag (DIAGNOSIS 5), set on the cell's lower edge so the symbol stays in view
  function payTags(st, win) {
    if (!st.wins || !st.wins.length) return [];
    const all = new Set(win.map(([r, h]) => r * H + h)), at = new Map(), out = [];
    for (const w of st.wins.slice().sort((a, b) => b.pay - a.pay)) {
      const r = w.count - 1; let row = -1;
      for (let h = 0; h < H; h++) { const sy = sv(shown(G[r][h], r)); if ((sy === w.symbol || sy === WILD) && all.has(r * H + h)) { if (row < 0) row = h; if (at.has(r * H + h) && at.get(r * H + h).sym === w.symbol) { row = h; break; } } }
      if (row < 0) continue;
      const k = r * H + row; const e = at.get(k) || { r, row, pay: 0, sym: w.symbol, n: 0 }; e.pay += w.pay; e.n++; at.set(k, e);
    }
    for (const e of [...at.values()].sort((a, b) => b.pay - a.pay).slice(0, 6)) {
      const t = fxEl('paytag', { left: `calc(var(--cell) * ${e.r + 0.5})`, top: `calc(var(--cell) * ${e.row + 0.84})` });
      t.style.setProperty('--c', colOf(e.sym));
      t.innerHTML = `<em>${xb(e.pay)}</em>${st.mult > 1 ? `<span class="x">x${st.mult}</span>` : ''}`;
      t.animate([{ opacity: 0, transform: 'translate(-50%, -50%) scale(0.4)' }, { opacity: 1, transform: 'translate(-50%, -50%) scale(1.15)', offset: 0.7 }, { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' }], { duration: Math.max(60, T(220)), fill: 'forwards', easing: 'ease-out' });
      out.push(t);
    }
    return out;
  }

  // ---------- characters: CSS on the stills until the rig lands; feet stay planted (every move is from the bottom centre) ----------
  const CH = { nate: $('.char.nate .act'), hostess: $('.char.hostess .act') };
  const LEAN = { nate: 1, hostess: -1 };   // toward the board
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
    if (!ctx.inBonus) return; const v = $('#app').dataset.venue; if (v === 'Beach' || v === 'Rooftop') return;
    $('#bbBuild').textContent = buildText({ litCells: [...document.querySelectorAll('.slot.lit')], wildReels: [...document.querySelectorAll('.wreel')], bassLevel: ctx.bassShown }, v);
  }
  function liveBonusTotal(ctx) { if (ctx.inBonus) $('#bbTotal').textContent = 'BONUS ' + xb(ctx.base + ctx.spinWin - (ctx.roundStart || 0)); }
  async function dropMoment(value, bass) {
    // one beat of silence (the music cuts), lights out with it; the picture hits when the track slams back in
    const beat = 60000 / AU.bpm();
    setMeter(4); AU.drop(T(beat) / 1000, value);
    const dk = $('#dark'); dk.classList.add('cut', 'on');
    await wait(beat);
    dk.classList.remove('on'); setTimeout(() => dk.classList.remove('cut'), 120);
    $('#frame').classList.add('dropLive');
    flash('var(--mag)', 650, 0.28); shake(700, 18); react('both', 'cheer');   // s7 line 16: a soft accent bloom, never a black-to-white strobe
    if (bass) setDropVal('BASS x' + value, 'bass'); else setDropVal('DROP x' + value, 'live');
    await banner('DROP!', bass ? 'BASS x' + value : 'x' + value, 1500, 'drop', 'tier-drop');
  }

  // ---------- wild reels and lit cells (VOLTA / Yacht) ----------
  function addWildReel(r) { if (!WREELS.has(r)) { WREELS.add(r); for (let h = 0; h < H; h++) if (cells[r] && cells[r][h]) setCell(r, h, G[r][h]); }
    if (document.getElementById('wr' + r)) return;
    const d = document.createElement('div'); d.className = 'wreel'; d.id = 'wr' + r; d.style.left = `calc(var(--cell) * ${r})`; $('#slots').appendChild(d);
    const t = document.createElement('div'); t.className = 'wreelTag'; t.id = 'wrt' + r; t.textContent = 'WILD REEL'; t.style.left = `calc(var(--cell) * ${r})`; $('#fx').appendChild(t); }
  // the wild-reel moment lights that reel only (it used to wash the whole screen cyan)
  function reelFlash(r) { const f = fxEl('reelflash', cellRect(r, 0, 1, H));
    anim(f, [{ opacity: 0.95 }, { opacity: 0.6, offset: 0.3 }, { opacity: 0 }], 700).then(() => f.remove()); }
  function clearBuild() { document.querySelectorAll('.slot.lit').forEach(s => s.classList.remove('lit')); document.querySelectorAll('.wreel, .wreelTag').forEach(e => e.remove());
    if (WREELS.size) { const was = [...WREELS]; WREELS.clear(); for (const r of was) for (let h = 0; h < H; h++) if (cells[r] && cells[r][h]) setCell(r, h, G[r][h]); } }
  function syncBuild(sr) {
    if (sr.litCells) { document.querySelectorAll('.slot.lit').forEach(s => s.classList.remove('lit')); sr.litCells.forEach(([r, h]) => $(`#slot${r}${h}`).classList.add('lit')); }
    if (sr.wildReels) { document.querySelectorAll('.wreel, .wreelTag').forEach(e => e.remove()); sr.wildReels.forEach(addWildReel); }
  }

  // ---------- one spin record ----------
  async function playSpin(sr, ctx) {
    ctx.spinWin = 0; ctx.bass = sr.bassLevel !== undefined;
    const bassStart = ctx.bass ? (sr.steps && sr.steps.length && sr.steps[0].bassLevel) || ctx.bassNow || sr.bassLevel : null;
    ctx.bassShown = bassStart || null;
    resetMeter(bassStart);
    AU.spinStart();
    await dropIn(sr.grid);
    if (sr.wristbands) { const nw = sr.wristbands.filter(b => b.new); if (nw.length) AU.cue('wristband-snap', nw.length);
      for (const b of nw) anim(cells[b.reel][b.row], [{ transform: 'scale(1.5)', filter: 'brightness(2)' }, { transform: 'scale(1)', filter: 'brightness(1)' }], 500);
      if (nw.length) await wait(500); }
    for (const sp of sr.specials) await showSpecial(sp, sr);
    if (sr.black) { ctx.spinWin = P.cap; return; }
    if (sr.gridAfterSpecials) syncBoard(sr.gridAfterSpecials);
    let encDone = false;
    const steps = sr.steps || [];
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      if (st.phase === 'encore' && !encDone) { await encore(sr.encore); encDone = true; }
      await playStep(st, ctx);
      const nx = steps[i + 1];
      let next;
      if (nx && nx.phase === st.phase) next = nx.grid;
      else if (st.phase === 'spin' && sr.encore) {   // the board between the last tumble and the Encore is not in the record:
        // the lights go out first, so the respun reels' gaps (hidden blanks) fall in the dark, never on a lit board
        next = sr.encore.grid.map((col, r) => sr.encore.reels.includes(r) ? fillBlank(r, st.popped) : col.slice());
        await lightsOff();
      } else next = sr.finalGrid;
      await tumbleTo(next, st.popped);
      if ($('#dark').classList.contains('on')) document.querySelectorAll('.cell.scatter').forEach(c => c.classList.add('raised'));
    }
    if (sr.encore && !encDone) await encore(sr.encore);
    AU.spinEnd();
    syncBoard(sr.finalGrid);
    syncBuild(sr);
    if (ctx.onSync) ctx.onSync(sr);
    if (sr.bassLevel) { ctx.bassNow = sr.bassLevel; setDropVal('BASS x' + sr.bassLevel, 'bass'); }
    if (sr.collected > 0) {
      ctx.spinWin += sr.collected;
      document.querySelectorAll('.sym.band').forEach(e => anim(e.parentElement, [{ transform: 'scale(1)' }, { transform: 'scale(1.25)', filter: 'brightness(2)' }, { transform: 'scale(1)' }], 600));
      setWin(ctx.base + ctx.spinWin); liveBonusTotal(ctx); AU.cue('glass-clink', 'collect');
      await popup(`NATE COLLECTS <em>${xb(sr.collected)}</em>`, 1100);   // at the board's foot: never covers a row
    }
  }
  function fillBlank(r, popped) {   // survivors of reel r compacted down, gaps as blanks
    const pop = new Set(popped.filter(p => p[0] === r).map(p => p[1])); const surv = [];
    for (let h = H - 1; h >= 0; h--) if (!pop.has(h)) surv.push(G[r][h]);
    const col = new Array(H).fill('blank'); let k = 0; for (let h = H - 1; h >= 0 && k < surv.length; h--) col[h] = surv[k++];
    return col;
  }
  async function lightsOff() {   // ENCORE: the lights cut, only the two VIP passes stay lit
    if ($('#dark').classList.contains('on')) return;
    document.querySelectorAll('.cell.scatter').forEach(c => c.classList.add('raised'));
    $('#dark').classList.add('on'); AU.cue('encore-hum'); await wait(400);
  }
  async function encore(enc) {
    await lightsOff();
    document.querySelectorAll('.cell.scatter').forEach(c => c.classList.add('raised'));
    await banner('ENCORE', 'Run it back', 1000);
    AU.cue('record-scratch', 'encore');
    const held = G.filter((col, r) => !enc.reels.includes(r) && col.some(v => sv(v) === SCAT)).length;
    await dropIn(enc.grid, enc.reels, held, true);
    document.querySelectorAll('.cell.scatter').forEach(c => c.classList.add('raised'));
    await wait(250);
    $('#dark').classList.remove('on'); document.querySelectorAll('.cell.raised').forEach(c => c.classList.remove('raised'));
    if (enc.bonus) { AU.cue('crowd-cheer', 'encore'); await banner('ENCORE HIT', enc.scatters + ' VIP PASSES', 1100); }
    else AU.cue('crowd-ohhh');
  }

  // ---------- bonus ----------
  // the venue background: two layers crossfade, so a venue change never shows a seam
  const bgL = [$('#bgA'), $('#bgB')]; let bgI = 0, bgUrl = '';
  function setBg(url) { if (!url || url === bgUrl) return; bgUrl = url; const nx = bgL[1 - bgI]; nx.style.backgroundImage = `url("${url}")`; nx.classList.add('on'); bgL[bgI].classList.remove('on'); bgI = 1 - bgI; }
  const venueArt = v => 'bg-' + v.toLowerCase();
  const venueBg = v => AS.url(AS.has(venueArt(v)) ? venueArt(v) : 'bg-rooftop');
  function setVenue(v) {
    const app = $('#app'); app.dataset.venue = v; $('#venueName').textContent = VENUE_INFO[v][0] + (VENUE_INFO[v][1] ? ' · ' + VENUE_INFO[v][1] : ''); if (app.classList.contains('cast')) layout();
    app.classList.toggle('ownbg', v !== 'Rooftop' && AS.has(venueArt(v))); app.classList.toggle('artbg', AS.has(venueArt(v))); setBg(venueBg(v));
  }
  const TITLE_ART = { Beach: 'title-wristbands', Warehouse: 'title-bassdrop', VOLTA: 'title-strobe', Yacht: 'title-afterparty' };
  function buildText(sr, v) {
    if (v === 'Beach') { const n = (sr && sr.wristbands) ? sr.wristbands.length : 0, t = n ? sr.wristbands.reduce((a, b) => a + b.value, 0) : 0; return `WRISTBANDS ${n} · ${xb(t)}/SPIN`; }
    if (v === 'Warehouse') return (sr && sr.bassLevel) ? 'BASS x' + sr.bassLevel : 'BASS BUILDS';
    if (v === 'VOLTA') return `LIT ${(sr && sr.litCells) ? sr.litCells.length : 0}/24 · WILD REELS ${(sr && sr.wildReels) ? sr.wildReels.length : 0}`;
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
    // seamless: the old board dims, the venue background crossfades in behind it, then the scene rises over it
    board.classList.add('intro'); setVenue(v); await wait(380);
    AU.bonusIntro(v); react('hostess', 'toast'); react('nate', 'cheer');
    const t = TITLE_ART[v];
    await scene('intro', `<div class="how">${how}</div><div class="vname">${name}</div>
      ${AS.has(t) ? `<img class="title" src="${AS.url(t)}" alt="${bonus}">` : `<div class="title txt">${bonus}</div>`}
      <p class="rule">${rule}</p><div class="spins">${spinsTxt}</div><div class="smax">WIN UP TO ${P.cap.toLocaleString('en-US')}x</div><button class="press">PRESS TO START</button>
      <img class="scn-char" src="${AS.url('nate')}" alt="">`, { press: true, bg: venueBg(v) });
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
  async function bonusEnd(venue, bonusWin, played, best, paid = 1) {
    const [name, bonus] = VENUE_INFO[venue];
    let cnt = null;
    const p = scene('end', `<div class="how">${name} &middot; ${bonus}</div>
      ${AS.has('title-partysover') ? `<img class="title" src="${AS.url('title-partysover')}" alt="PARTY'S OVER">` : `<div class="title txt">PARTY'S OVER</div>`}
      <div class="etier"></div><div class="efx"></div>
      <div class="total"></div><div class="totx">${paid > 3 ? (+(bonusWin / paid).toFixed(2)).toLocaleString('en-US') + 'x the buy price' : (+bonusWin.toFixed(2)).toLocaleString('en-US') + 'x your bet'}</div>
      <div class="stats"><div><small>SPINS PLAYED</small><b>${played}</b></div><div><small>BEST SPIN</small><b>${xb(best)}</b></div></div>
      <button class="press">BACK TO THE ROOFTOP</button>`,
      { auto: 2200 + Math.min(4000, 1200 + bonusWin * 6) + 3200, bg: venueBg(venue),
        onTap: () => { if (cnt && !cnt.done) { cnt.finish(); return true; } return false; },
        // the return: the rooftop crossfades in under the card as it fades
        onClose: () => { setVenue('Rooftop'); AU.bonusExit(); } });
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
      AU.tier(t[1]); react('both', 'bigwin'); if (fx) confetti(fx, Math.min(40, 18 + i * 8));
    };
    S.endTiers = [];
    cnt = counter($('#scene .total'), bonusWin, Math.min(4000, 1200 + bonusWin * 6), undefined, showTier);
    cnt.promise.then(() => { const t = $('#scene .total'); if (t) t.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 380 }); });
    await p;
  }
  async function playBonus(spins, ctx, how) {
    S.bonuses = (S.bonuses || 0) + 1;
    let venue = spins[0].venue;
    clearBuild();
    await venueIntro(venue, how);
    const bb = $('#bonusbar'); bb.classList.add('on');
    let best = 0, prevTotal = ctx.roundStart || 0;
    ctx.bassNow = null; ctx.inBonus = true;
    ctx.onSync = sr => { $('#bbBuild').textContent = buildText(sr, venue); };
    $('#bbVenue').textContent = VENUE_INFO[venue][1]; $('#bbBuild').textContent = buildText(null, venue); $('#bbTotal').textContent = 'BONUS ' + xb(0);
    for (const sr of spins) {
      $('#bbSpins').textContent = `SPIN ${sr.spin} · ${sr.spinsLeft} LEFT`;
      ctx.base = prevTotal;
      await playSpin(sr, ctx);
      prevTotal = sr.total;
      best = Math.max(best, sr.pay);
      setWin(sr.total);
      $('#bbTotal').textContent = 'BONUS ' + xb(sr.total - (ctx.roundStart || 0));
      $('#bbBuild').textContent = buildText(sr, venue);
      $('#bbBuild').classList.toggle('hot', venue !== 'Beach');
      if (sr.black) break;
      if (sr.retrigger) { flash('var(--gold)', 400); AU.retrigger(sr.retrigger.add); react('hostess', 'toast'); await banner('+' + sr.retrigger.add + ' SPINS', 'VIP PASSES', 1200); }
      if (sr.venueChange) {
        flash('var(--accent)', 600, 0.3); shake(500, 10); AU.upgrade(sr.venueChange.to); react('both', 'cheer');
        await banner('THE PARTY MOVES', VENUE_INFO[sr.venueChange.to][0] + ' · ' + VENUE_INFO[sr.venueChange.to][1], 1800);
        venue = sr.venueChange.to; resetMeter(null);
        if (sr.venueChange.from === 'Beach' || venue === 'VOLTA') clearBuild();
        if (venue === 'Warehouse' || venue === 'Yacht') { ctx.bassNow = null; }
        $('#bbVenue').textContent = VENUE_INFO[venue][1]; $('#bbBuild').textContent = buildText(null, venue);
        await venueIntro(venue, 'VENUE UPGRADE', sr.spinsLeft + ' SPINS LEFT');
      }
      await wait(250);
    }
    const last = spins[spins.length - 1];
    const bonusWin = last.total - (ctx.roundStart || 0);
    board.classList.add('intro');
    await bonusEnd(venue, bonusWin, last.spin, best, ctx.paid || 1);
    ctx.celebrated = true;   // the end card carried the tier: no second card after it
    board.classList.remove('intro');
    ctx.onSync = null; ctx.inBonus = false; bb.classList.remove('on'); clearBuild(); resetMeter(null);
  }

  // ---------- a full round ----------
  function nextSeed() { if (S.seed !== null) return (S.seed++) >>> 0; const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]; }
  async function playRoundUI(mode, seed) {
    if (S.busy) return;
    const cost = bet() * P.cfg.prices[mode];
    if (S.balance < cost) { await banner('NOT ENOUGH', 'Lower the bet', 1000); return; }
    S.busy = true; S.slam = false; hud();
    try {
      S.balance -= cost; setWin(0); hud();
      if (seed === undefined) seed = nextSeed();
      const rec = [];
      const out = E.playRound(new E.Game(P, seed), P, mode, rec);
      S.lastRound = { seed, mode, x: out.x, rec };
      const ctx = { base: 0, spinWin: 0, roundStart: 0, paid: P.cfg.prices[mode] };
      let i = 0;
      if (rec[0].kind === 'envelope') {
        await envelope(rec[0].venue); i = 1;
        await playBonus(rec.slice(1), ctx, 'GUEST LIST');
      } else if (rec[0].kind === 'buy') {
        await playBonus(rec.slice(1), ctx, 'BONUS BOUGHT');
      } else {
        await playSpin(rec[0], ctx);
        const sr = rec[0];
        setWin(sr.total !== undefined ? sr.total : ctx.spinWin);
        if (sr.trigger) {
          document.querySelectorAll('.cell.scatter').forEach(c => anim(c, [{ transform: 'scale(1)' }, { transform: 'scale(1.3)', filter: 'brightness(1.8)' }, { transform: 'scale(1)' }], 700, { iterations: 2 }));
          flash('var(--gold)', 600); AU.trigger(sr.scatters); react('hostess', 'toast'); react('nate', 'cheer');
          await banner(sr.scatters + ' VIP PASSES', 'Nate takes you to the ' + VENUE_INFO[sr.trigger][0], 1800);
          ctx.roundStart = sr.total; ctx.base = sr.total;
          await playBonus(rec.slice(1), ctx, sr.via === 'encore' ? 'ENCORE TRIGGER' : 'BONUS');
        }
      }
      setWin(out.x);
      S.balance += Math.floor(out.x * bet() * 100 + 1e-6) / 100;
      hud();
      if (!ctx.celebrated) await bigWin(out.x, P.cfg.prices[mode]);
      S.tierCards = (S.tierCards || 0) + (!ctx.celebrated && tierSteps(out.x, P.cfg.prices[mode]).length ? 1 : 0);
      S.rounds++;
      if (['GUEST', 'BEACH', 'WAREHOUSE', 'VOLTA', 'VIP', 'BLACK'].includes(mode)) S.mode = 'BASE';
    } catch (e) { console.error(e); S.errors.push(String(e)); }
    finally { S.busy = false; S.slam = false; lockInput(450); hud(); setTimeout(() => { if (!S.busy) resetMeter(null); }, 900); }   // the meter goes quiet once the round is over
  }
  async function envelope(venue) {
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
      word.animate([{ transform: 'scale(0.2) rotate(-6deg)', opacity: 0 }, { transform: 'scale(1.22) rotate(2deg)', opacity: 1, offset: 0.55 }, { transform: 'scale(0.96) rotate(0deg)', offset: 0.8 }, { transform: 'scale(1)', opacity: 1 }], { duration: 560, easing: 'ease-out' });
      flash(t[1] === 'MAX' ? 'var(--gold)' : 'var(--mag)', 420, 0.22); AU.tier(t[1]); confetti(tfx, Math.min(46, 20 + i * 8)); react('both', 'bigwin');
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
        amt.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.2)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' }); AU.cue('count-end-slam'); res(); };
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
    upgrade: ['BEACH', o => o.upgrades > 0],
    // anticipation: the 2nd VIP PASS lands on reel 2 to 5, so at least one reel is still to land
    tease: ['BASE', (o, rec) => { if (o.trig) return false; const g = rec[0] && rec[0].grid; if (!g) return false; let n = 0; for (let r = 0; r < 5; r++) if (g[r].some(v => sv(v) === SCAT)) { n++; if (n === 2) return true; } return false; }],
    teaseHit: ['HYPE', (o, rec) => { const g = rec[0] && rec[0].grid; if (!g) return false; let n = 0; for (let r = 0; r < 5; r++) if (g[r].some(v => sv(v) === SCAT)) n++; return n === 2 && g[5].some(v => sv(v) === SCAT); }],
    // tier cards are measured on what was paid (tierSteps): base-game rounds for MEGA and EPIC, a Black Card buy that returns 50x its price for LEGENDARY
    mega: ['BASE', o => o.x >= 50 && o.x < 200 && !o.trig], epic: ['BASE', o => o.x >= 200 && o.x < 1000 && !o.trig], legendary: ['BLACK', o => o.x >= 50000 && o.x < P.cap],
  };
  async function force(name) {
    if (S.busy) return null;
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
  async function mountRigs() {
    for (let i = 0; i < 60 && !window.AHRig; i++) await new Promise(r => setTimeout(r, 50));   // rig.js is a module: it may run a moment after this script
    if (!window.AHRig || Q.has('norig')) return;
    try {
      const ok = await Promise.all([AHRig.mount(CH.nate, 'nate'), AHRig.mount(CH.hostess, 'hostess')]);
      if (ok.every(Boolean)) { $('#app').classList.add('rigged'); rigSpeed(); }
    } catch (e) { console.warn('rigs not mounted', e); }
  }

  // ---------- layout: size the cells to the space left ----------
  let CELL = 90;
  // the cabinet around the 6x4 board (style.css v9): rail = clamp(10, 0.16 cell, 22) each side, the mixer panel 0.56 cell plus a 0.6 rail gap,
  // the neon outline 5 px, the MAX WIN plaque 12 px under it, and room kept for the bonus bar below
  const RAIL = c => Math.min(22, Math.max(10, c * 0.16));
  const cabW = c => 6 * c + 2 * RAIL(c) + 12;
  const cabH = c => 4 * c + 2 * RAIL(c) + 0.56 * c + 0.6 * RAIL(c) + 10 + 12;
  const bbH = c => RAIL(c) * 0.7 + 8 + Math.max(24, c * 0.3);
  function layout() {
    const st = $('#stage'), w = st.clientWidth, h = st.clientHeight;
    const portrait = window.matchMedia('(max-aspect-ratio: 4/5)').matches;
    const short = window.matchMedia('(max-height: 500px) and (min-aspect-ratio: 5/4)').matches;   // phone landscape: slab columns either side
    // desktop "cast" layout (Oz 2026-12-02, Sleigh Showdown reference): board centred at full height,
    // one character full height each side tucked behind the cabinet edge, logo top-left, HUD over the bottom
    const cast = !portrait && !short && innerWidth / innerHeight >= 1.25 && innerHeight > 500;
    const app = $('#app'); app.classList.toggle('cast', cast);
    const H = cast ? innerHeight : h, W = cast ? innerWidth : w;
    const hudRes = cast ? Math.max(58, Math.min(86, H * 0.085)) : 0;   // room under the cabinet for the WIN read-out
    const sideW = short ? Math.max(150, w * 0.34) : portrait ? 0 : cast ? Math.max(2 * 220, W * 0.33) : Math.max(220, w * 0.42);
    const availW = W - (portrait ? 12 : 16) - sideW, availH = cast ? H - 10 - hudRes : h - (portrait ? Math.min(h * 0.2, innerHeight * 0.13) : 6);
    let cell = cast ? 190 : 150;
    while (cell > (short ? 28 : 36) && (cabW(cell) > availW || cabH(cell) + bbH(cell) > availH)) cell--;
    document.documentElement.style.setProperty('--cell', cell + 'px'); CELL = cell;
    document.documentElement.style.setProperty('--machW', Math.round(cabW(cell)) + 'px');
    if (cast) {
      const gap = (W - cabW(cell)) / 2, tuck = Math.min(46, gap * 0.14);
      const logoB = $('#top').getBoundingClientRect().bottom;   // sign plus the venue line when a bonus venue shows it
      const set = (k, v) => document.documentElement.style.setProperty(k, Math.round(v) + 'px');
      set('--castW', gap + tuck);                                       // each character's box: the side gap plus a tuck behind the cabinet
      set('--logoW', gap - 30);                                         // the logo never reaches the cabinet
      set('--nateH', Math.min(H * 0.9, H - logoB - 16));                 // Nate stands under the logo
      set('--hostH', H * 0.93);
    }
    placeCues();
  }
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
    VIP: 'One spin with a guaranteed base special. No scatters land.',
    GUEST: 'A sealed envelope reveals one venue bonus at random.',
    BEACH: 'Buys the Beach bonus: WRISTBANDS, 10 spins.',
    WAREHOUSE: 'Buys the Warehouse bonus: BASS DROP, 10 spins.',
    VOLTA: 'Buys the VOLTA bonus: STROBE, 10 spins.',
    BLACK: 'One spin with a guaranteed Neon Multiplier Wild of x100 or more plus a Salt Shaker.',
  };
  const SPECIAL_RULE = [
    ['BOUNCER', 'Throws every card symbol (A, K, Q, J, 10) off the board; the gaps refill from above.', 'sym-bouncer'],
    ['GLOWSTICK', 'Mystery: every Glowstick reveals as the same random pay symbol.', 'sym-glowstick'],
    ['SALT SHAKER', 'Every copy of one random pay symbol turns WILD.', 'sym-salt'],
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
    const venues = ['Beach', 'Warehouse', 'VOLTA', 'Yacht'].map((v, i) => `<tr><td class="num">${i + 3}</td><td><b>${VENUE_INFO[v][0]}</b><br><small>${VENUE_INFO[v][1]}</small></td><td>${VENUE_INFO[v][2]}</td></tr>`).join('');
    return `<h2>PAYTABLE</h2>
      <p class="note">Pays in x your total bet, per way. At your bet of ${fmt(bet())}, 1x = ${fmt(bet())}.</p>
      <table class="pt"><thead><tr><th>Symbol</th><th>3</th><th>4</th><th>5</th><th>6</th></tr></thead><tbody>${rows}</tbody></table>
      <p><b>WILD</b> stands in for every pay symbol, never the VIP PASS. A way made only of WILDs pays as the ${names[0]}.</p>
      <p><b>VIP PASS</b> (scatter) pays nothing itself. At most one per reel. 3 or more pick a venue bonus.</p>
      <h2>HOW IT PAYS</h2>
      <p>6 reels, 4 rows, 4,096 ways. A way pays left to right from reel 1 on 3 to 6 adjacent reels. Winning symbols pop, the rest fall and new ones drop in (a tumble), until no win is left.</p>
      <h2>THE DROP</h2>
      <p>Every tumble in a spin is one step of the build: HATS, FILTER, SNARE. The 4th tumble is the DROP: that win and every later win in the same spin is multiplied by the drop multiplier (x2 to x250). The meter resets every spin.</p>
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
      <p class="note">Price is in x your bet. Bought bonuses and lottery-style modes play real spins.</p>
      <h2>RTP AND MAX WIN</h2>
      <p><b>RTP 97.80%</b> in every mode. <b>Max win ${cap}x</b> your bet: a round that reaches it pays exactly ${cap}x and ends.</p>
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
        <div class="cbtns"><button class="cbtn no" id="cCancel">CANCEL</button><button class="cbtn yes" id="cOk">CONFIRM</button></div>`;
      c.classList.add('on');
      const end = ok => { if (!confirmOpen) return; confirmOpen = null; c.classList.remove('on'); lockInput(400); res(ok); };
      confirmOpen = end;
      b.querySelector('#cOk').onclick = e => { e.stopPropagation(); end(true); };
      b.querySelector('#cCancel').onclick = e => { e.stopPropagation(); end(false); };
    });
  }
  let confirmedKey = '';
  async function onSpin() {
    if (AUTO.n > 0) { AUTO.n = 0; hud(); if (S.busy) { S.slam = true; skipNow(); } return; }   // the spin slab stops autoplay
    if (S.busy) { S.slam = true; skipNow(); hud(); return; }
    if (confirmOpen || inputLocked() || overlayUp()) return;
    const m = S.mode, k = m + '@' + S.betIdx;
    if (P.cfg.prices[m] > 2 && S.balance >= bet() * P.cfg.prices[m] && confirmedKey !== k) {
      if (!(await confirmBuy(m))) return;
      if (m === 'HYPE') confirmedKey = k;
    }
    playRoundUI(m);
  }
  $('#spin').onclick = () => onSpin();
  // tap the board (or press Space) to skip: lands the reels, cuts a tease short
  $('#board').addEventListener('click', () => { if (S.busy) { S.slam = true; skipNow(); hud(); } });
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
  $('#betUp').onclick = () => { if (!S.busy && S.betIdx < BETS.length - 1) { S.betIdx++; hud(); } };
  $('#betDown').onclick = () => { if (!S.busy && S.betIdx > 0) { S.betIdx--; hud(); } };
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
  window.AH = { S, setCell: (r, h, v) => setCell(r, h, v), syms: { WILD, SCAT, BAND },   // setCell: QA only (paint one board cell)
    get busy() { return S.busy; }, get E() { return E; }, get P() { return P; }, openInfo, spin: () => playRoundUI(S.mode), play: (m, seed) => playRoundUI(m, seed), force, setMode: m => { S.mode = m; hud(); },
    findSeed: (m, k) => findSeed(m, FORCE[k][1]), get teaseHits() { return teaseHits; }, bigWin: x => bigWin(x), react, assets: AS, autoStart: 0 };

  (async () => {
    await AS.ready;
    document.querySelectorAll('img[data-asset]').forEach(i => { i.addEventListener('load', () => placeCues()); i.src = AS.url(i.dataset.asset); });
    if (AS.has('logo')) { const l = $('.logo'); l.classList.add('img'); l.innerHTML = `<img src="${AS.url('logo')}" alt="AFTERHOURS">`; }
    setVenue('Rooftop');
    // decode every symbol and the first scene first, so nothing is blank on the first boards (phone shot 2026-12-01)
    const SYMS = [...ART.map(n => 'sym-' + n), 'sym-wild', 'sym-scatter', 'sym-band', 'sym-glowstick', 'sym-blackcard', 'sym-model-open', 'sym-model-glass', 'sym-champagne-base', 'sym-champagne-spoon'];
    await AS.preload([...SYMS, 'bg-rooftop', 'nate', 'hostess', 'logo']);
    try { await loadEngine(); } catch (e) { $('#loading').textContent = 'ENGINE FAILED TO LOAD: ' + e.message; console.error(e); return; }
    initBoard(); layout(); hud(); resetMeter(null);
    mountRigs();
    if (Q.has('debug')) { document.documentElement.classList.add('dbg'); buildDebug(); }
    $('#loading').classList.add('gone');
    window.AH.ready = true;
    // the rest (venue backgrounds, tier words, titles, special icons) decode in the background
    AS.preload(Object.keys(AS.MAP || {}).filter(n => n !== 'font' && AS.has(n) && !SYMS.includes(n)));
  })();
})();
