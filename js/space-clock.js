// Space bar rule (Oz): a press never skips anything. It runs the one game clock fast for THIS spin only, the way Time's Up does.
// Must be the first script in the page: it wraps timers, frames and audio before the game reads them.
// The game registers: __SC.game = { state: () => 'idle'|'busy'|'wait'|'blocked', spin(), disabled?() }
//   busy = a round (or a count) is playing, wait = a screen that needs the player, blocked = a panel or loader owns the keys.
(() => {
  'use strict';
  const FAST = 6, CLIP = 3, ARM = 450, HOLD = 400, QUIET = 700;   // QUIET: after a press that sped a spin up, the next spin needs 700 ms of rest (slow spam of 100-500 ms never starts a round)
  const P = performance, rNow = P.now.bind(P), rDate = Date.now;
  const rSet = window.setTimeout.bind(window), rClear = window.clearTimeout.bind(window);
  const rRaf = window.requestAnimationFrame.bind(window);
  let speed = 1, rBase = rNow(), vBase = rBase, last = rBase;
  const toV = r => { const v = vBase + (r - rBase) * speed; if (v > last) last = v; return last; };
  const vNow = () => toV(rNow());
  const dateBase = rDate() - rNow();
  P.now = vNow;
  Date.now = () => Math.round(dateBase + vNow());
  window.requestAnimationFrame = cb => rRaf(t => cb(toV(t)));

  // timers, kept in virtual time so a press shortens pauses that are already running
  const timers = new Map(); let nextId = 1e9;
  const arm = t => { t.real = rSet(() => fire(t), Math.max(0, (t.due - vNow()) / speed)); };
  function fire(t) {
    if (!timers.has(t.id)) return;
    if (t.every == null) timers.delete(t.id); else { t.due = Math.max(t.due + t.every, vNow()); arm(t); }
    if (typeof t.fn === 'function') t.fn(...t.args); else (0, eval)(String(t.fn));
  }
  const add = (fn, ms, every, args) => { const d = Math.max(0, +ms || 0), t = { id: nextId++, fn, args, due: vNow() + d, every: every ? Math.max(4, d) : null }; timers.set(t.id, t); arm(t); return t.id; };
  const del = id => { const t = timers.get(id); if (t) { rClear(t.real); timers.delete(id); } else rClear(id); };
  window.setTimeout = (fn, ms, ...a) => add(fn, ms, false, a);
  window.setInterval = (fn, ms, ...a) => add(fn, ms, true, a);
  window.clearTimeout = window.clearInterval = del;

  // sounds: every cue still starts. While fast, a later start comes sooner and a long one is faded out.
  const sources = new Set(), tails = new WeakMap(), ctxs = new Set(), starts = [];
  if (window.AudioNode && window.AudioBufferSourceNode) {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      if (!(this instanceof AudioBufferSourceNode)) return connect.call(this, dest, ...rest);
      let g = tails.get(this);
      if (!g) { g = this.context.createGain(); connect.call(this, g); tails.set(this, g); }
      connect.call(g, dest, ...rest); return dest;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
      const c = this.context; ctxs.add(c);
      if (speed > 1 && when > c.currentTime && !api.keepSchedule) when = c.currentTime + (when - c.currentTime) / speed;
      if (this.buffer && !this.loop) {
        starts.push(this.buffer.duration.toFixed(3));
        const s = { src: this, at: Math.max(when, c.currentTime), len: this.buffer.duration / (this.playbackRate.value || 1), cut: false };
        sources.add(s); this.addEventListener('ended', () => sources.delete(s));
        const r = start.call(this, when, ...rest);
        if (speed > 1) shorten(s);
        return r;
      }
      return start.call(this, when, ...rest);
    };
  }
  function shorten(s) {
    if (s.cut || s.len <= .9) return;
    const c = s.src.context, g = tails.get(s.src), from = Math.max(c.currentTime, s.at) + .45;
    if (!g) return;
    s.cut = true;
    g.gain.setValueAtTime(1, from); g.gain.linearRampToValueAtTime(0, from + .25);
    try { s.src.stop(from + .26); } catch (e) { /* already ended */ }   // ended for the game too, so it never holds back the next cue
  }

  // clips and CSS / WAAPI motion follow the same clock
  const touched = new Map();
  function hurry() {
    if (document.getAnimations) for (const a of document.getAnimations()) {
      if (touched.has(a) || !a.effect || a.effect.getTiming().iterations === Infinity) continue;
      touched.set(a, a.playbackRate); a.updatePlaybackRate(a.playbackRate * speed);
    }
    for (const m of document.querySelectorAll('video,audio')) media(m);
  }
  function media(m) {
    if (touched.has(m) || (m.tagName === 'AUDIO' && m.loop)) return;
    touched.set(m, m.playbackRate); m.playbackRate = Math.min(16, m.playbackRate * (m.tagName === 'VIDEO' ? CLIP : 2));
  }
  function calm() {
    for (const [x, r] of touched) { if (x.updatePlaybackRate) x.updatePlaybackRate(r); else x.playbackRate = r; }
    touched.clear();
  }
  const rPlay = window.HTMLMediaElement && HTMLMediaElement.prototype.play;
  if (rPlay) HTMLMediaElement.prototype.play = function () { if (speed > 1) media(this); return rPlay.call(this); };

  function setSpeed(n) {
    if (n === speed) return;
    const r = rNow(); vBase = toV(r); rBase = r; speed = n;
    for (const t of [...timers.values()].sort((a, b) => a.due - b.due)) { rClear(t.real); arm(t); }
    if (n > 1) { sources.forEach(shorten); hurry(); } else calm();
  }

  let quiet = 0, skipped = false, slam = false, hold = false, holdT = 0, armedAt = 0, was = 'blocked', down = false;
  const api = window.__SC = {
    game: null, keepSchedule: false, starts, beats: [], presses: 0,
    beat(n) { api.beats.push(String(n)); },
    slam() { slam = true; sync(); },
    get fast() { return speed > 1; },
    get speed() { return speed; },
    state: () => { try { return api.game ? api.game.state() : 'blocked'; } catch (e) { return 'blocked'; } },
  };
  function sync() {
    const s = api.state();
    if (s !== was) {
      if (s === 'wait') { slam = false; armedAt = rNow() + ARM; endHold(); }
      else if (s === 'idle') slam = false;
      else if (s === 'blocked' && was !== 'idle') { slam = false; endHold(); }
      was = s;
    }
    setSpeed((slam || hold) && s !== 'wait' && s !== 'blocked' && !(s === 'idle' && !hold) ? FAST : 1);
    return s;
  }
  function endHold() { rClear(holdT); hold = false; }
  let idleSince = 0, tried = false;
  (function tick() {
    const s = sync();
    if (speed > 1) hurry();
    if (s === 'busy' || !hold) tried = false;
    if (hold && s === 'idle') { if (!idleSince) idleSince = rNow(); else if (rNow() - idleSince > 250) { idleSince = 0; if (tried) endHold(); else { tried = true; api.game.spin(); } } }   // a refused spin ends the hold
    else idleSince = 0;
    rRaf(tick);
  })();

  const eat = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  window.addEventListener('keydown', e => {
    if (e.code !== 'Space' || !api.game) return;
    if (api.game.disabled && api.game.disabled()) return;
    const t = e.target;
    if (t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable)) return;
    const s = sync();
    if (s === 'blocked') return;
    if (!e.repeat && !down) {
      down = true; api.presses++;
      if (api.game.hold !== false) { rClear(holdT); holdT = rSet(() => { const n = api.state(); if (down && (n === 'idle' || n === 'busy')) { hold = true; sync(); } }, HOLD); }
    }
    // as today: the hand that was speeding a spin up does not start the next one; the key must rest 260 ms first
    if (s === 'busy' || s === 'wait') skipped = true;   // a press that speeds up OR moves on a card also rests the key before the next spin
    else if (s === 'idle' && rNow() < quiet) { skipped = true; eat(e); return; }
    if (s === 'busy') { eat(e); if (t && t.tagName === 'BUTTON') t.blur(); api.slam(); return; }
    if (s === 'wait' && (rNow() < armedAt || e.repeat)) { eat(e); return; }
    if (e.repeat) eat(e);
  }, true);
  window.addEventListener('keyup', e => { if (e.code === 'Space') { if (skipped) { quiet = rNow() + QUIET; skipped = false; } down = false; endHold(); sync(); if (api.state() === 'busy') e.preventDefault(); } }, true);
  // Mouse and touch follow the same rule as Space: a press on a running round or a card is never the start of the next paid round.
  // After one, the pointer must rest QUIET ms before an idle press may start a spin, and a card ignores the first ARM ms after it appears.
  const ptr = e => {
    if (!api.game || (api.game.disabled && api.game.disabled())) return;
    const s = sync(), t = rNow();
    if (s === 'blocked') return;
    if (e.type === 'pointerdown' || e.type === 'touchstart' || e.type === 'mousedown') {
      if (s === 'busy' || s === 'wait') quiet = t + QUIET;
      else if (s === 'idle' && t < quiet) quiet = t + QUIET;
    }
    if ((s === 'idle' && t < quiet) || (s === 'wait' && t < armedAt)) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  for (const n of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) window.addEventListener(n, ptr, { capture: true, passive: false });
  const off = () => { down = false; endHold(); };
  window.addEventListener('blur', off);
  document.addEventListener('visibilitychange', () => { if (document.hidden) off(); });
})();
