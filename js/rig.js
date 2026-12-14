// AFTERHOURS characters: Nate and the hostess as Rigby2D rigs, played by Rigby's own PixiJS runtime (rigby2d-pixi 0.6.1).
// Self-contained ES module. Usage (see assets/rig/INTEGRATION.md):
//   import './js/rig.js';            or <script type="module" src="js/rig.js"></script>
//   await AHRig.mount(el, 'nate');   el = the box the character stands in (feet on its bottom edge, centred, fit by height)
//   AHRig.play('nate', 'cheer');     idle | cheer | point | toast | bigwin   (point takes a hold in ms: play('nate','point',1800))
// If PixiJS or a rig fails to load, mount() puts the still (assets/<who>.png) in the box instead and play() does nothing.
// The canvas overhangs the box (sides and top) so a pointing arm or a raised glass is never clipped; it never takes clicks.
// Rig sources: rigby-projects/afterhours-nate and afterhours-hostess (layers, build.py, .rigby work files).
const BASE = new URL('..', import.meta.url).href;   // build/proto/
const RIG_H = 1200;                                  // both rigs share their still's canvas: 1200 high, origin = bottom centre
const RIG_W = { nate: 418, hostess: 441 };
const STILL = { nate: 'assets/nate.png', hostess: 'assets/hostess.png' };
const MOVES = {   // game hook -> animation (a character without that move plays its cheer)
  nate: { idle: 'idle', cheer: 'cheer', bigwin: 'bigwin', point: 'point', toast: 'cheer', jump: 'cheer' },
  hostess: { idle: 'idle', cheer: 'cheer', bigwin: 'bigwin', toast: 'toast', point: 'point', jump: 'jump' },   // v3: she leads every win (Oz: "shes the main one to jump on wins")
};
const RANK = { idle: 0, cheer: 1, jump: 1, point: 2, toast: 2, bigwin: 3 };
const OVER = { side: 0.75, top: 0.12 };   // canvas overhang, as a share of the box height

let runtime = null;
function loadScript(src) {
  return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('load ' + src)); document.head.appendChild(s); });
}
async function getRuntime() {
  if (!runtime) runtime = (async () => {
    if (!window.PIXI) await loadScript(BASE + 'js/vendor/pixi-8.23.0.min.js');
    const { rigbyPixi } = await import('./vendor/rigby2d-pixi-0.6.1.js');
    return { PIXI: window.PIXI, ...rigbyPixi(window.PIXI) };
  })();
  return runtime;
}

// 70-rigby-pixi-stale-triangles: rigby2d-pixi 0.6.1 merges neighbouring slots that share texture, blend and colour into one batched
// PixiJS mesh and rewrites that mesh's buffers every update. When an attachment swap leaves the merged mesh with the same vertex and
// index counts but different triangles, PixiJS 8 keeps its old packed indices (it re-packs a batched mesh only when the counts change),
// so the new vertices are drawn with the old triangles: a hatch of one part's texture across another. After every update this guard
// hashes each mesh's indices and, when they changed, marks the render group for a rebuild so the next render packs them again.
// Our code only; the vendor file is untouched. window.__ahNoRigGuard = true turns it off (QA before/after only).
function guardIndices(sk) {
  const up = sk.update;
  sk.update = function (dt) {
    const r = up.call(this, dt);
    if (!window.__ahNoRigGuard) for (const m of this._view.children) {
      const ix = m.geometry && m.geometry.indices; if (!ix) continue;
      let h = ix.length | 0; for (let i = 0; i < ix.length; i++) h = (Math.imul(h, 31) + ix[i]) | 0;
      if (m.__ahIx !== undefined && m.__ahIx !== h) { const g = m.parentRenderGroup || m.renderGroup; if (g) g.structureDidChange = true; }
      m.__ahIx = h;
    }
    return r;
  };
  return sk;
}

const chars = {};
let speed = 1;
// 66-preload-rigs: start the download early (PixiJS, the runtime, the rig json and atlas); mount() reuses it. A failed load is forgotten.
const dataP = {};
function preload(who) {
  if (!dataP[who]) dataP[who] = getRuntime().then(rt => rt.loadRigby(BASE + 'assets/rig/' + who + '.json', BASE + 'assets/rig/' + who + '.atlas'));
  dataP[who].catch(() => { delete dataP[who]; });
  return dataP[who];
}

function fallback(el, who, err) {
  if (err) console.warn('[AHRig] ' + who + ': still shown instead of the rig:', err.message || err);
  el.querySelectorAll('canvas.ahrig').forEach(c => c.remove());
  if (!el.querySelector('img.ahrig-still')) {
    const im = document.createElement('img'); im.className = 'ahrig-still'; im.alt = who; im.src = BASE + STILL[who];
    im.style.cssText = 'position:absolute;left:50%;bottom:0;height:100%;width:auto;max-width:100%;object-fit:contain;object-position:bottom;transform:translateX(-50%);pointer-events:none';
    el.appendChild(im);
  }
  delete chars[who];
  return false;
}

async function mount(el, who) {
  if (!el || !RIG_W[who]) throw new Error('AHRig.mount(el, "nate" | "hostess")');
  if (chars[who]) unmount(who);
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  try {
    const { PIXI, loadRigby, RigbySkeleton } = await getRuntime();
    const canvas = document.createElement('canvas'); canvas.className = 'ahrig';
    canvas.style.cssText = 'position:absolute;pointer-events:none;background:transparent';
    el.appendChild(canvas);
    const app = new PIXI.Application();
    await app.init({ canvas, backgroundAlpha: 0, antialias: true, width: 8, height: 8, preference: 'webgl', resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true });
    app.renderer.background.alpha = 0;
    const data = await preload(who);
    const sk = guardIndices(new RigbySkeleton(data, { animation: 'idle', loop: true, ticker: app.ticker }));
    app.stage.addChild(sk);
    const c = chars[who] = { el, app, sk, canvas, names: data.animationNames, durs: Object.fromEntries(data.skeleton.animations.map(a => [a.name, a.duration])), until: 0, rank: 0, timer: 0, key: '' };
    // phone 12-14: the ResizeObserver also lays out (a stopped ticker cannot), so a rig that comes back on screen restarts at once
    const ro = new ResizeObserver(() => { c.key = ''; layout(c); }); ro.observe(el); c.ro = ro;
    // Olly v5 (12-13): measure only when the box changed (the ResizeObserver clears c.key); reading clientWidth every frame forced a style
    // and layout flush per frame and cost phones about two thirds of their frames
    app.ticker.add(() => { if (!c.key) layout(c); sk.timeScale = speed; });
    layout(c); warm(c); el.querySelectorAll('img.ahrig-still').forEach(i => i.remove());
    return true;
  } catch (e) { return fallback(el, who, e); }
}

// warm (66-preload-rigs): one hidden render of every animation (start, middle, end) right after mount, so the atlas is on the GPU and every
// mesh has its buffers before the first cheer, point or big win plays. Drawn even when the box has no size yet (sk forced visible), then
// back to idle at time 0 and laid out again; the canvas shows the idle frame on the next tick.
function warm(c) {
  const vis = c.sk.visible, ts = c.sk.timeScale; c.sk.visible = true; c.sk.timeScale = 1;
  try {
    for (const a of c.sk.data.skeleton.animations) for (const t of [0, a.duration * 0.5, a.duration * 0.95]) { c.sk.play(a.name, false, 0); c.sk.update(t); c.app.render(); }
  } catch (e) { console.warn('[AHRig] warm:', e.message || e); }
  c.sk.play('idle', true, 0); c.sk.update(0); c.sk.timeScale = ts; c.sk.visible = vis; c.key = ''; layout(c); c.app.render();
  c.warm = true;
}

// fit the still's 1200-high canvas into the box by height (and width), feet on the bottom edge, centred
function layout(c) {
  const w = c.el.clientWidth, h = c.el.clientHeight, k = w + 'x' + h;
  if (k === c.key) return; c.key = k;
  // phone 12-14: a hidden rig (no box: phones hide both characters) stops its ticker. Any running rAF loop makes Blink recalc the style of
  // every running CSS animation each frame (about 85 loops here), which was most of the phone's frame budget at idle
  if (!w || !h) { c.sk.visible = false; if (c.app.ticker.started) c.app.ticker.stop(); syncSystemTicker(); return; }
  if (!c.app.ticker.started) c.app.ticker.start();
  syncSystemTicker();
  const who = c === chars.nate ? 'nate' : 'hostess';
  const s = Math.min(h / RIG_H, w / RIG_W[who]);
  const ox = Math.round(h * OVER.side), oy = Math.round(h * OVER.top);
  const cw = w + 2 * ox, ch = h + oy;
  Object.assign(c.canvas.style, { left: -ox + 'px', top: -oy + 'px', width: cw + 'px', height: ch + 'px' });
  c.app.renderer.resize(cw, ch);
  c.sk.visible = true; c.sk.scale.set(s); c.sk.position.set(cw / 2, ch);
}

// Pixi's own system ticker (pointer and housekeeping) runs a rAF loop of its own: it runs only while some rig is on screen
function syncSystemTicker() {
  const T = window.PIXI && window.PIXI.Ticker && window.PIXI.Ticker.system; if (!T) return;
  const on = Object.values(chars).some(c => c.app.ticker.started);
  if (on && !T.started) T.start(); else if (!on && T.started) T.stop();
}

function play(who, anim = 'idle', holdMs) {
  const c = chars[who]; if (!c) return false;
  let name = MOVES[who][anim] || anim;
  if (!c.names.includes(name)) name = 'cheer';
  const now = performance.now(), rank = RANK[anim] ?? 1;
  if (name !== 'idle' && now < c.until && rank < c.rank) return true;   // a bigger move is never cut short by a smaller one
  clearTimeout(c.timer);
  // a rig with a point_end (Nate's repainted pointing arm, 2026-12-03) swings the arm back down to the hip before idle,
  // so the pointing arm is never cut straight to the hand on the hip
  const back = () => { if (c.pointing && c.names.includes('point_end')) { c.sk.play('point_end', false, 0.1); c.sk.queue('idle', true, 0.2); } else c.sk.play('idle', true, 0.25); c.pointing = false; };
  if (name === 'idle') { back(); c.until = 0; c.rank = 0; return true; }
  if (name === 'point') {   // swing out and point at the board, hold with small jabs, then back to idle
    const hold = Math.max(700, holdMs || 1200);
    c.sk.play('point', false, 0.08); c.sk.queue('point_hold', true, 0.05); c.pointing = true;
    c.timer = setTimeout(() => { back(); c.until = 0; }, hold);
    c.until = now + hold; c.rank = rank; return true;
  }
  c.pointing = false;
  c.sk.play(name, false, 0.1); c.sk.queue('idle', true, 0.2);
  c.until = now + (c.durs[name] || 1.5) * 1000 / speed; c.rank = rank; return true;
}

function unmount(who) {
  const c = chars[who]; if (!c) return;
  clearTimeout(c.timer); c.ro.disconnect(); c.app.destroy(true, { children: true }); c.canvas.remove(); delete chars[who];
}
// tests and captures: freeze a character on one pose (seconds), then resume() for live play
function seek(who, anim, t) { const c = chars[who]; if (!c) return false; c.sk.autoUpdate = false; c.sk.play(anim, false, 0); c.sk.update(t); c.app.render(); return true; }
function resume(who) { for (const k of who ? [who] : Object.keys(chars)) { const c = chars[k]; c.sk.play('idle', true, 0); c.sk.autoUpdate = true; } }
function setSpeed(x) { speed = x > 0 ? x : 1; }   // turbo: 1.35, super turbo: 1.8 (every move still reads)

window.AHRig = { preload, mount, play, unmount, seek, resume, setSpeed, chars, MOVES };
export default window.AHRig;
