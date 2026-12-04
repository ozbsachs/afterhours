// AFTERHOURS: the BOUNCER character moment (Oz 2026-12-02: "when bouncer triggers we need to make him a character and have him
// barge in and start punching and kicking the symbols out"). Self-contained ES module, sets window.AHBouncer.
//   await AHBouncer.preload()                       PixiJS + rigby2d-pixi + assets/rig/bouncer.*  (true when the rig is ready)
//   await AHBouncer.warm()                          preload + one hidden render of every pose (the loading screen runs it before READY)
//   await AHBouncer.play(opts)                      resolves true when he steps out (the refill can start), false if the rig failed
//     opts.board   the #board element (cells are measured from it)        opts.cells  [{ el, r, h }]  the card symbols he throws out
//     opts.machine the cabinet (he stands on its top edge when the board fills the width)   opts.k  () => time factor (1 normal, 0.45 turbo...)
//     opts.sfx(name)  play an existing cue      opts.shake(ms, px)  screen nudge      opts.slam()  true once the player slams (fast-forward)
//   AHBouncer.skip()                                 fast-forward to the end of the current moment
//   AHBouncer.prepare(opts) / seek(ms) / clear()     tests and captures: build the moment, freeze it at any time (base ms), tear down
// Pose-to-pose (Peter s4/s5.1, 2026-12-02 lessons): five whole painted poses, each one weighted mesh on its own spine chain
// (rigby-projects/afterhours-bouncer). The rig only breathes, bobs and nods inside a pose; every pose change is a whole-body cut
// on an impact frame, hidden by a bright flash, a smear and a squash. No single limb is ever swapped or bent.
// One fixed canvas over the page (pointer-events none) for the rig and its FX; flying symbols are DOM clones above it.
const BASE = new URL('..', import.meta.url).href;
const CAN = { W: 840, H: 870, HIPX: 320, FEET: 856, FIG: 820 };          // rig canvas: hip x, feet line, figure height (px)
const PT = { punch: [778, 239], kick: [698, 331], windup: [430, 160] };  // fist / boot sole on the rig canvas
const BODY = [330, 420];                                                 // chest centre on the rig canvas (cut flash)
const BACK = 320, FWD = 500;   // fix round 4: widest drawn reach behind / in front of the hip at s = 1, any pose (measured, rounded up)
let RT = null, rig = null, app = null, sk = null, wrap = null, fx = null, flyLayer = null, cmf = null, loadP = null;
let cur = null;   // the moment being played: { tl, t, opts, ... }

function loadScript(src) { return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('load ' + src)); document.head.appendChild(s); }); }
async function preload() {
  if (!loadP) loadP = (async () => {
    if (!window.PIXI) await loadScript(BASE + 'js/vendor/pixi-8.23.0.min.js');
    const { rigbyPixi } = await import('./vendor/rigby2d-pixi-0.6.1.js');
    RT = { PIXI: window.PIXI, ...rigbyPixi(window.PIXI) };
    rig = await RT.loadRigby(BASE + 'assets/rig/bouncer.json', BASE + 'assets/rig/bouncer.atlas');
    return true;
  })().catch(e => { console.warn('[AHBouncer] rig unavailable, the game keeps the old bouncer:', e.message || e); loadP = null; return false; });
  return loadP;
}

// 70-rigby-pixi-stale-triangles: every pose change swaps attachments inside one merged, batched PixiJS mesh; when the swap keeps the
// vertex and index counts, PixiJS 8 keeps the old packed indices and draws stale triangles. Same guard as js/rig.js guardIndices: hash
// each mesh's indices after every update and mark the render group for a rebuild when they change. window.__ahNoRigGuard = true: off (QA).
function guardIndices(s) {
  const up = s.update;
  s.update = function (dt) {
    const r = up.call(this, dt);
    if (!window.__ahNoRigGuard) for (const m of this._view.children) {
      const ix = m.geometry && m.geometry.indices; if (!ix) continue;
      let h = ix.length | 0; for (let i = 0; i < ix.length; i++) h = (Math.imul(h, 31) + ix[i]) | 0;
      if (m.__ahIx !== undefined && m.__ahIx !== h) { const g = m.parentRenderGroup || m.renderGroup; if (g) g.structureDidChange = true; }
      m.__ahIx = h;
    }
    return r;
  };
  return s;
}

// one app, built once: warm() on the loading screen and a play() right after it can both ask for it, so the second waits on the first
let appP = null;
function ensureApp() { if (!appP) appP = buildApp().catch(e => { appP = null; app = null; throw e; }); return appP; }
async function buildApp() {
  const { PIXI, RigbySkeleton } = RT;
  const canvas = document.createElement('canvas'); canvas.id = 'bouncerfx';
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2;display:none;background:transparent';   // fix round 3: z 2 = over the reels and the cast (#stage z 2, earlier in the page), under the HUD (#hud z 3), like Nate
  document.body.appendChild(canvas);
  app = new PIXI.Application();
  await app.init({ canvas, backgroundAlpha: 0, antialias: true, width: innerWidth, height: innerHeight, preference: 'webgl', resolution: Math.min(devicePixelRatio || 1, 2), autoDensity: true, autoStart: false });
  app.renderer.background.alpha = 0;
  wrap = new PIXI.Container();
  sk = guardIndices(new RigbySkeleton(rig, { animation: 'cross', loop: true, autoUpdate: false }));
  sk.position.set(-(CAN.HIPX - CAN.W / 2), -(CAN.FEET - CAN.H));   // rig canvas (HIPX, FEET) on the wrap's origin
  wrap.addChild(sk);
  fx = new PIXI.Graphics(); fx.blendMode = 'add';
  app.stage.addChild(wrap, fx);
  try { if (PIXI.ColorMatrixFilter) { cmf = new PIXI.ColorMatrixFilter(); } } catch (e) { cmf = null; }
  flyLayer = document.createElement('div'); flyLayer.id = 'bouncerfly';
  flyLayer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:61;overflow:hidden';
  document.body.appendChild(flyLayer);
}

// ---------- layout: where he stands, how big ----------
function layout(o) {
  const b = o.board.getBoundingClientRect(), m = (o.machine || o.board).getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
  let s, hipX, feetY, mode;
  if (b.left >= b.height * 0.35) {   // room beside the board: he takes Nate's spot (Nate steps out while he is on), fist reaching into reel 1
    // fix round 3 (judge 57 fix 5): his feet go on Nate's ground line (the bottom of Nate's .act box, where js/rig.js plants Nate's feet), he is
    // sized like the cast (Nate's drawn height: js/rig.js fits a 1200-high still with the figure 1158 high), and he shrinks only as far as he must
    // to keep his head and arms off the logo plate and his boots off the HUD. Measured pose extents (rig px from the hip at s = 1): steady poses
    // reach 300 back and 266 forward at the boots (the barge lands 324 forward for one beat), and stand 826 high.
    mode = 'side';
    const act = document.querySelector('.char.nate .act'), ch = act && act.closest('.char');
    const ar = act && act.getBoundingClientRect(), nateOn = !!(ar && ar.width > 4 && ar.height > 4 && ch && getComputedStyle(ch).display !== 'none');
    const st = document.getElementById('stage'), sb = st ? st.getBoundingClientRect().bottom : vh;
    feetY = nateOn ? ar.bottom : Math.min(vh - 4, sb);
    const castH = nateOn ? 1158 * Math.min(ar.height / 1200, ar.width / 418) : Math.min(vh * 0.82, b.height * 1.12, feetY - 8);
    const logoEl = document.querySelector('#top .sign') || document.querySelector('#top .logo'), lr = logoEl && logoEl.getBoundingClientRect();
    const hb = [...document.querySelectorAll('#hud .hb')].map(e => e.getBoundingClientRect()).filter(q => q.width && q.height);
    const fit = k => {
      const top = feetY - 826 * k, low = feetY - 0.3 * 826 * k;
      // HUD items left of the board at his height (phone landscape puts the balance and buttons in a column there): he stands right of them
      let edge = 0; for (const q of hb) if (q.right <= b.left + 4 && q.bottom > top && q.top < feetY) edge = Math.max(edge, q.right);
      // fix round 4 (judge 60 fix 3): his whole body stays on screen in every pose. Drawn extents measured off the rig's pixels (rig px from the
      // hip at s = 1, all five poses sampled 0 to 1 s): back reach 312 (kick), 301 (windup), 297 (barge); plus 2% for the strike squash. Against a
      // HUD column (phone landscape) the same back reach stays clear of it.
      const hip = edge + BACK * k + 8;
      let ok = top >= 4;
      if (lr && lr.width && lr.right > hip - BACK * k && lr.left < hip + 480 * k && lr.bottom + 6 > top) ok = false;   // head and raised arms off the logo plate
      for (const q of hb) if (q.left >= hip - 40 * k && q.top < feetY && q.bottom > low && q.left < hip + 275 * k + 6) ok = false;   // boots off the HUD (the barge's one landing beat may tuck its toe behind it: the HUD draws on top)
      return { ok, hip };
    };
    s = castH / 826; let f = fit(s);
    for (let i = 0; i < 40 && !f.ok && s > castH * 0.45 / 826; i++) { s *= 0.97; f = fit(s); }
    hipX = f.hip;
  } else {                           // phone portrait: the board fills the width; he stands on the cabinet's top edge, over Nate
    mode = 'above'; feetY = m.top + 6;
    // fix round 3: his head never reaches the logo plate (360x640 put it 6 px into the plate)
    const lg = document.querySelector('#top .sign') || document.querySelector('#top .logo'), lgb = lg && lg.getBoundingClientRect().height ? lg.getBoundingClientRect().bottom : 0;
    const Hh = Math.min(Math.max(120, Math.min(320, feetY - Math.max(60, vh * 0.1))), lgb ? (feetY - lgb - 8) * CAN.FIG / 826 : 1e9);
    s = Hh / CAN.FIG; hipX = Math.min(Math.max(b.left + 90 * s, BACK * s + 8), vw - FWD * s - 8 > BACK * s + 8 ? vw - FWD * s - 8 : vw / 2);   // fix round 4: whole reach on screen
  }
  return { s, hipX, feetY, mode, offX: -(hipX + 520 * s), cell: o.cells.length ? o.cells[0].el.getBoundingClientRect().width : b.width / 6 };
}
const toScreen = (L, p, sx = 1, sy = 1, dx = 0) => [L.hipX + dx + (p[0] - CAN.HIPX) * L.s * sx, L.feetY + (p[1] - CAN.FEET) * L.s * sy];

// ---------- the timeline (base ms; the game's time factor scales it live) ----------
function rnd(seed) { let x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function build(o) {
  const L = layout(o);
  const byCol = new Map();
  for (const c of [...o.cells].sort((a, b) => a.r - b.r || a.h - b.h)) { if (!byCol.has(c.r)) byCol.set(c.r, []); byCol.get(c.r).push(c); }
  const cols = [...byCol.values()];
  const nS = Math.min(3, Math.max(1, cols.length));
  const groups = Array.from({ length: nS }, () => []);
  cols.forEach((g, i) => groups[Math.min(nS - 1, Math.floor(i * nS / cols.length))].push(...g));
  const kinds = groups.map((g, i) => nS === 1 ? (g.length >= 3 ? 'kick' : 'punch') : (i % 2 ? 'kick' : 'punch'));
  const tl = { L, poses: [], cuts: [], strikes: [], hits: [], events: [] };
  const pose = (name, t) => { tl.poses.push({ name, t }); if (t > 0) tl.cuts.push(t); };
  const ENTER = 380;
  pose('barge', 0); tl.events.push({ t: ENTER, kind: 'land' });
  let t = ENTER; pose('windup', t);
  groups.forEach((g, i) => {
    const ts = t + (i === 0 ? 210 : 150);
    pose(kinds[i], ts);
    const st = { t: ts, kind: kinds[i], cells: g }; tl.strikes.push(st);
    g.forEach((c, j) => {
      const rr = c.el.getBoundingClientRect();
      tl.hits.push({ t: ts + 70 + j * 22, c, rect: { x: rr.left, y: rr.top, w: rr.width, h: rr.height }, kind: kinds[i], seed: c.r * 7 + c.h * 13 + 1 });
    });
    tl.events.push({ t: ts, kind: 'strike', strike: st });
    t = ts + 240;
    if (i < groups.length - 1) pose('windup', t);
  });
  t += 30; pose('cross', t); tl.events.push({ t, kind: 'cross' });
  tl.exit = t + 520; tl.end = tl.exit + 300;
  tl.flyEnd = Math.max(tl.end, ...tl.hits.map(h => h.t + 700));
  tl.events.push({ t: tl.exit, kind: 'exit' });
  return tl;
}

// ---------- one frame at time t (pure function of t: seekable, deterministic) ----------
const easeOut = u => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 3);
const springK = (u, amp, f = 3, d = 7) => u < 0 ? 0 : amp * Math.exp(-d * u) * Math.cos(2 * Math.PI * f * u);
function poseAt(tl, t) { let p = tl.poses[0]; for (const q of tl.poses) if (q.t <= t) p = q; return p; }
function frame(t) {
  const tl = cur.tl, L = tl.L, { PIXI } = RT;
  // pose + its own secondary motion (the rig's animation, seeked to the time spent in this pose)
  const p = poseAt(tl, t), lt = Math.max(0, t - p.t) / 1000;
  if (cur.lastPose !== p.name) { cur.lastPose = p.name; (window.__ahBouncerLog = window.__ahBouncerLog || []).push([Math.round(t), p.name, Math.round(performance.now())]); if (__ahBouncerLog.length > 200) __ahBouncerLog.shift(); }   // QA reads it
  // a new pose (or a jump back in time) starts its animation fresh at the time spent in it; otherwise the rig just advances
  if (cur.skPose !== p.name || cur.skAt !== p.t || t < cur.skT) { sk.play(p.name, p.name === 'barge' || p.name === 'cross', 0); sk.update(lt); cur.skPose = p.name; cur.skAt = p.t; }
  else sk.update((t - cur.skT) / 1000);
  cur.skT = t;
  // where he is: charge in, plant, hop out
  let x = L.hipX, y = L.feetY, alpha = 1;
  if (t < 380 && !tl.still) x = L.offX + (L.hipX - L.offX) * easeOut(t / 380);
  if (t > tl.exit) { const u = Math.min(1, (t - tl.exit) / 300); x = L.hipX + (L.offX - L.hipX) * u * u; y = L.feetY - Math.sin(Math.PI * Math.min(1, u * 1.1)) * 50 * L.s * 3; alpha = 1 - Math.max(0, (u - 0.5) / 0.5); }
  // squash on the landing and every strike (volume kept, scaleY led; scaleX stays near 1 so planted soles never slide)
  let sq = 0;
  for (const c of tl.still ? [] : [380, ...tl.strikes.map(s => s.t)]) sq += springK((t - c) / 1000, c === 380 ? -0.08 : -0.035, 3.2, 9);
  if (t > tl.exit - 140 && t < tl.exit) sq += -0.05 * Math.sin(Math.PI * (t - tl.exit + 140) / 140);   // dip before the hop
  wrap.position.set(x, y); wrap.scale.set(L.s * (1 - sq * 0.25), L.s * (1 + sq)); wrap.alpha = alpha;
  // cut flash: the frame of every pose change and the next one burn white, so the swap reads as an impact, never as a pop
  const cutAge = Math.min(...tl.cuts.map(c => (t >= c ? t - c : 1e9)));
  const flash = cutAge < 60 ? 1 - cutAge / 60 : 0;
  if (cmf) { if (flash > 0) { cmf.reset(); cmf.brightness(1 + 1.4 * flash, false); sk.filters = [cmf]; } else sk.filters = null; }
  // FX: smear streaks, fist stars, comets to each cell, cell bursts, landing dust
  const g = fx; g.clear();
  const ring = (cx, cy, r, w, col, a) => { if (a > 0.01) g.circle(cx, cy, r).stroke({ width: w, color: col, alpha: a }); };
  const disc = (cx, cy, r, col, a) => { if (a > 0.01) g.circle(cx, cy, r).fill({ color: col, alpha: a }); };
  const star = (cx, cy, r, col, a, n = 8, rot = 0) => { if (a <= 0.01) return; const pts = []; for (let i = 0; i < n * 2; i++) { const rr = i % 2 ? r * 0.32 : r, an = rot + i * Math.PI / n; pts.push(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); } g.poly(pts).fill({ color: col, alpha: a }); };
  if (flash > 0 && !cmf) { const [bx, by] = toScreen(L, BODY); star(bx, by, 140 * L.s * 3 * flash, 0xffffff, 0.5 * flash); }
  // landing: dust ring at the feet, a burst behind
  { const a = tl.still ? -1 : t - 380; if (a >= 0 && a < 320) { const u = a / 320, fx0 = x, fy0 = L.feetY; g.ellipse(fx0, fy0, (90 + 260 * u) * L.s * 1.6, (14 + 30 * u) * L.s * 1.6).stroke({ width: 10 * L.s * 2 * (1 - u), color: 0xff4fd8, alpha: 0.8 * (1 - u) }); } }
  for (const st of tl.strikes) {
    const a = t - st.t; if (a < -10 || a > 420) continue;
    const [px, py] = toScreen(L, PT[st.kind]); const [ox, oy] = toScreen(L, st.kind === 'kick' ? [330, 470] : [380, 250]);
    if (a >= 0 && a < 110) {   // smear: speed lines from the body to the fist / boot
      const u = a / 110;
      for (let k = -2; k <= 2; k++) { const off = k * 16 * L.s * 2.2; g.moveTo(ox, oy + off).lineTo(px - (px - ox) * 0.15, py + off * 0.4).stroke({ width: (10 - Math.abs(k) * 3) * L.s * 2.2, color: k ? 0xff4fd8 : 0xffffff, alpha: 0.55 * (1 - u) }); }
      star(px, py, (70 + 90 * u) * L.s * 2.2, 0xffffff, 0.95 * (1 - u), 7, a * 0.01);
      ring(px, py, (40 + 160 * u) * L.s * 2.2, 5, 0x5ff2ff, 0.8 * (1 - u));
    }
  }
  for (const h of tl.hits) {
    const st = h.t - 70, a = t - st;   // the comet leaves the fist 70 ms before the hit
    const cx = h.rect.x + h.rect.w / 2, cy = h.rect.y + h.rect.h / 2;
    const [px, py] = toScreen(L, PT[h.kind]);
    if (a >= 0 && a < 70) {
      const u = easeOut(a / 70), hx = px + (cx - px) * u, hy = py + (cy - py) * u, tx = px + (cx - px) * Math.max(0, u - 0.35), ty = py + (cy - py) * Math.max(0, u - 0.35);
      g.moveTo(tx, ty).lineTo(hx, hy).stroke({ width: h.rect.w * 0.16, color: h.kind === 'kick' ? 0xff4fd8 : 0x5ff2ff, alpha: 0.7 });
      g.moveTo(tx, ty).lineTo(hx, hy).stroke({ width: h.rect.w * 0.05, color: 0xffffff, alpha: 0.9 });
      disc(hx, hy, h.rect.w * 0.13, 0xffffff, 0.95);
    }
    const b = t - h.t;
    if (b >= 0 && b < 300) {
      const u = b / 300, us = Math.min(1, b / 150);
      star(cx, cy, h.rect.w * (0.35 + 0.4 * us), h.kind === 'kick' ? 0xffd2f4 : 0xd8fbff, 0.95 * (1 - us) * (1 - us), 8, h.seed);
      ring(cx, cy, h.rect.w * (0.2 + 0.7 * u), h.rect.w * 0.06 * (1 - u), h.kind === 'kick' ? 0xff4fd8 : 0x5ff2ff, 0.9 * (1 - u));
      disc(cx, cy, h.rect.w * 0.5 * (1 - u), 0xffffff, b < 50 ? 0.35 : 0);
    }
  }
  // the symbols: knocked up and away from him, spinning, with a two-ghost trail; gone before they fall back
  for (const h of tl.hits) {
    const u = (t - h.t) / 650, w = h.rect.w, r1 = rnd(h.seed), r2 = rnd(h.seed + 9);
    if (!h.clone) continue;
    if (u < 0) { h.clone.forEach(c => c.style.opacity = 0); continue; }
    h.c.el.style.visibility = 'hidden';
    const dir = cur.tl.L.mode === 'above' ? 1 : 1, kickK = h.kind === 'kick' ? 1.25 : 1;
    const pos = v => { const vv = Math.max(0, v); return { x: dir * w * (2.6 + 1.8 * r1) * kickK * easeOut(vv * 1.1), y: -w * (3.0 + 1.6 * r2) * kickK * vv + w * 6.5 * vv * vv, r: (420 + 360 * r2) * vv * (r1 > 0.25 ? 1 : -1), s: vv < 0.08 ? 1 + 2.5 * vv : 1.2 - 0.5 * vv }; };
    h.clone.forEach((c, i) => {
      const vv = u - i * 0.045, q = pos(vv), op = (i === 0 ? 1 : i === 1 ? 0.4 : 0.18) * (vv < 0 ? 0 : 1) * (1 - Math.max(0, (vv - 0.55) / 0.45));
      c.style.opacity = Math.max(0, op);
      c.style.transform = `translate(${q.x}px, ${q.y}px) rotate(${q.r}deg) scale(${q.s})`;
    });
  }
  app.render();
  if (window.__ahProbe) probe(t);
}

function makeClones(tl) {
  for (const h of tl.hits) {
    const el = h.c.el; h.clone = [];
    const col = getComputedStyle(el).getPropertyValue('--c').trim() || '#ff4fd8';
    for (let i = 2; i >= 0; i--) {
      const d = document.createElement('div'); d.className = 'bfly';
      const im = el.querySelector('img'); d.innerHTML = im ? `<img src="${im.getAttribute('src')}" alt="" draggable="false">` : el.innerHTML;   // the symbol picture only
      d.style.cssText = `position:absolute;left:${h.rect.x}px;top:${h.rect.y}px;width:${h.rect.w}px;height:${h.rect.h}px;opacity:0;will-change:transform,opacity${i ? '' : `;filter:drop-shadow(0 0 ${(h.rect.w * 0.06) | 0}px ${col})`}`;   // the ghosts carry no filter (cheap on phones)
      d.querySelectorAll('*').forEach(n => { n.style.animation = 'none'; });
      const sym = d.firstElementChild; if (sym) { sym.style.width = '100%'; sym.style.height = '100%'; sym.style.objectFit = 'contain'; sym.style.display = 'block'; }
      flyLayer.appendChild(d); h.clone[i] = d;
    }
  }
}

async function prepare(opts) {
  if (!(await preload())) return false;
  await ensureApp();
  clear();
  if (app.renderer.width / app.renderer.resolution !== innerWidth || app.renderer.height / app.renderer.resolution !== innerHeight) app.renderer.resize(innerWidth, innerHeight);
  cur = { opts, tl: build(opts), t: 0, fired: new Set(), fast: false };
  makeClones(cur.tl);
  app.canvas.style.display = 'block'; document.documentElement.classList.add('ah-bouncing');
  return true;
}
function clear(restore = true) {
  if (flyLayer) flyLayer.innerHTML = '';
  if (cur && restore) for (const h of cur.tl.hits) h.c.el.style.visibility = '';
  if (app && fx) { fx.clear(); app.canvas.style.display = 'none'; }
  document.documentElement.classList.remove('ah-bouncing');
  cur = null;
}
// proofs: one pose's own motion at time ms (no FX, no travel), standing at L = { s, hipX, feetY }
async function posePreview(name, ms, L) {
  if (!(await preload())) return false; await ensureApp();
  if (!cur || !cur.tl.still) { clear(); app.renderer.resize(innerWidth, innerHeight); cur = { tl: { still: true, L: { mode: 'side', ...L }, poses: [], cuts: [], strikes: [], hits: [], exit: 1e9, end: 1e9 }, opts: {} }; app.canvas.style.display = 'block'; }
  cur.tl.L = { mode: 'side', ...L }; cur.tl.poses = [{ name, t: 0 }]; frame(ms); return true;
}
function seek(ms) { if (!cur) return false; cur.t = ms; frame(ms); return true; }

function fire(ev) {
  const o = cur.opts, sfx = n => { try { o.sfx && o.sfx(n); } catch (e) {} }, shake = (a, b) => { try { o.shake && o.shake(a, b); } catch (e) {} };
  if (ev.kind === 'land') { sfx('sub-boom'); sfx('bouncer-thump'); shake(260, 12); }
  else if (ev.kind === 'strike') { sfx(ev.strike.kind === 'kick' ? 'black-card-slap' : 'bouncer-thump'); if (ev.strike.kind === 'kick') shake(200, 9); }
  else if (ev.kind === 'hit') sfx('bouncer-thump');
  else if (ev.kind === 'cross') sfx('crowd-ohhh');
}

async function play(opts) {
  try { if (!(await prepare(opts))) return false; } catch (e) { console.warn('[AHBouncer] play failed:', e); clear(); return false; }
  const me = cur, tl = me.tl;
  tl.hits.forEach((h, i) => { if (i % 2 === 1 || tl.hits.length < 4) tl.events.push({ t: h.t, kind: 'hit' }); });   // a thump per hit, thinned on big groups
  return new Promise(res => {
    let last = performance.now(), resolved = false;
    const step = () => {
      if (cur !== me) { if (!resolved) { resolved = true; res(true); } return; }
      const now = performance.now(), dt = Math.min(250, now - last); last = now; me.frames = (me.frames || 0) + 1;
      let k = 1; try { k = Math.max(0.02, opts.k ? opts.k() : 1); } catch (e) {}
      if (k <= 0.26 && k > 0.2) k *= 0.86;   // super turbo: the whole moment in about 0.5 s
      if (me.fast || (opts.slam && opts.slam())) k = Math.min(k, 0.15);
      me.t += dt / k;
      for (const ev of tl.events) if (ev.t <= me.t && !me.fired.has(ev)) { me.fired.add(ev); fire(ev); }
      try { frame(Math.min(me.t, tl.flyEnd)); } catch (e) { console.warn('[AHBouncer] frame failed:', e); clear(); if (!resolved) { resolved = true; res(false); } return; }
      if (!resolved && me.t >= tl.exit) { resolved = true; res(true); }
      if (me.t >= tl.flyEnd) { clear(false); return; }   // the thrown-out cells stay hidden: the game's refill removes them
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
function skip() { if (cur) cur.fast = true; }

// warm: one hidden render of every pose (start, middle, end) uploads the atlas page and builds every mesh's GPU buffers, so the first
// barge-in has no hitch. The game's loading screen awaits preload() then warm() before the splash says READY (js/game.js, 66-preload-rigs).
// No idle timer any more: a player who clicked through the splash could meet the Bouncer before a 4 s idle timer had fired.
let warmed = false;
async function warm() {
  try {
    if (!(await preload())) return false;
    await ensureApp(); if (cur || warmed) return true;
    for (const a of rig.skeleton.animations) for (const t of [0, a.duration * 0.5, a.duration * 0.95]) { sk.play(a.name, false, 0); sk.update(t); app.render(); }
    sk.play('cross', true, 0); sk.update(0); app.render();
    warmed = true; return true;
  } catch (e) { console.warn('[AHBouncer] warm failed:', e); return false; }
}
// QA (tools/test-pages.js cold first-spin check): with window.__ahProbe = { log: [] } set, every played frame reads back the pixels
// under him straight after the render (same task, so the drawing buffer is still there) and logs a checksum
function probe(t) {
  const P = window.__ahProbe; if (!P || !cur || cur.tl.still || P.log.length >= (P.max || 60)) return;
  try {
    const gl = app.renderer.gl, res = app.renderer.resolution, L = cur.tl.L, H = gl.drawingBufferHeight, W = gl.drawingBufferWidth;
    const x0 = Math.max(0, Math.floor((wrap.position.x - BACK * L.s) * res)), x1 = Math.min(W, Math.ceil((wrap.position.x + FWD * L.s) * res));
    const y0 = Math.max(0, Math.floor((L.feetY - 840 * L.s) * res)), y1 = Math.min(H, Math.ceil((L.feetY + 10) * res));
    let sum = 0, lit = 0;
    if (x1 > x0 && y1 > y0) {
      const w = x1 - x0, h = y1 - y0, px = new Uint8Array(w * h * 4);
      gl.readPixels(x0, H - y1, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 0; i < px.length; i += 28) { sum = (sum * 31 + px[i] + px[i + 1] * 3 + px[i + 3] * 7) >>> 0; if (px[i + 3] > 8) lit++; }
    }
    P.log.push({ t: Math.round(t), now: Math.round(performance.now()), sum, lit });
  } catch (e) { P.err = String(e); }
}

window.AHBouncer = { BACK, FWD, preload, warm, get warmed() { return warmed; }, play, skip, prepare, seek, clear, posePreview, get timeline() { return cur && cur.tl; }, get rt() { return app && { app, sk }; }, CAN };   // rt: QA only (70-rigby-pixi-stale-triangles)
export default window.AHBouncer;
