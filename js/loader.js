// Oz 2026-12-10: the loading screen, the Hooligans Studios house ident (Time's Up's spray-can open), then "presents", the AFTERHOURS logo and a
// neon bar. Runs right after its markup, before style.css and game.js. game.js drives it: AHLoader.prog(0..1) fills the bar, AHLoader.logo(url)
// swaps in the logo art, AHLoader.done() says the game is set up; the ident then fades (never before the reveal has played, ~1.55 s) and
// fires 'ah:shown', which is when the splash cards pop in. QA links (?debug ?seed ?nosplash ?splash ?noident) skip it, so the tests run as before.
(function () {
  var L = document.getElementById('hld'); if (!L) return;
  var Q = new URLSearchParams(location.search);
  var now = function () { return performance.now(); };
  var gone = false, t0 = 0, ready = false, shown = 0, slow = false, start = now();
  var fill = L.querySelector('.hld-fill'), say = L.querySelector('.hld-say');
  function hide() {
    if (gone) return; gone = true; clearInterval(timer);
    if (fill) fill.style.transform = 'scaleX(1)';
    L.classList.add('out'); L.setAttribute('aria-hidden', 'true'); L.removeAttribute('role');
    removeEventListener('keydown', keys, true);
    try { dispatchEvent(new Event('ah:shown')); } catch (e) {}
    setTimeout(function () { if (L.parentNode) L.parentNode.removeChild(L); }, 650);
  }
  window.AHLoader = {
    up: function () { return !gone; },
    prog: function (f) { if (gone || !(f > shown)) return; shown = Math.min(ready ? 1 : 0.98, f); if (fill) fill.style.transform = 'scaleX(' + shown.toFixed(3) + ')'; },
    logo: function (url) { var s = L.querySelector('.hld-sign'); if (!s || !url) return; var i = new Image(); i.alt = 'AFTERHOURS'; i.draggable = false;
      i.onload = function () { s.innerHTML = ''; s.appendChild(i); }; i.src = url; },
    done: function () { if (ready) return; ready = true; this.prog(1); L.classList.add('ready'); if (say) say.textContent = 'Ready';
      calm(goWhenIn); },
    fail: function (msg) { if (say) say.textContent = msg; },
    hide: hide
  };
  if (['debug', 'seed', 'nosplash', 'splash', 'noident'].some(function (k) { return Q.has(k); })) { gone = true; L.parentNode.removeChild(L); return; }
  // wait for the page to settle (no frame gap over 100 ms for 250 ms, at most 0.7 s) so the first paint of the game behind does not eat the sweep
  function calm(cb) { var t = now(), last = t, from = t; (function f() { var n = now(); if (n - last > 100) from = n; last = n;
    if (n - from >= 250 || n - t >= 700) cb(); else requestAnimationFrame(f); })(); }
  function go() { if (t0 || gone) return; t0 = now(); L.classList.add('go'); }
  // the spray plays once the game is set up: its loading blocks the page for a second or two at a time (art decode, the rigs warming), which
  // froze the spray mid-sweep. While it loads the ghost logo and the bar show; then the can sprays, presents, the logo, the fade.
  var logo = L.querySelector('.hld-strip.t img');
  function goWhenIn() { if (!logo || (logo.complete && logo.naturalWidth)) go(); else { logo.addEventListener('load', go); logo.addEventListener('error', go); setTimeout(go, 1200); } }
  // the ident is seen whole: it fades only once the logo has popped in (its animation ended) and held 0.8 s, so a busy first second
  // (the game decoding its art) can delay the spray but never cut it. A 7 s fallback if the animation never reports.
  var REVEAL = 1250, HOLD = 800, signAt = 0;
  L.addEventListener('animationend', function (e) { if (e.animationName === 'hldPop' && !signAt) signAt = now(); });
  var seen = function () { return signAt ? now() - signAt >= HOLD : t0 && now() - t0 >= 7000; };
  function tick() {
    if (gone) return;
    if (!ready && !slow && now() - start > 25000) { slow = true; if (say) say.textContent = 'Slow connection. Tap to retry'; }
    if (ready && seen()) hide();
  }
  // no key reaches the game while the ident is up; Space / Enter skip the rest once everything is in
  function keys(e) {
    if (gone) return;
    if (e.key === ' ' || e.key === 'Enter' || e.code === 'Space') { e.preventDefault(); e.stopImmediatePropagation(); if (ready && signAt) hide(); }
  }
  addEventListener('keydown', keys, true);
  L.addEventListener('click', function () { if (slow && !ready) location.reload(); else if (ready && signAt) hide(); });
  var timer = setInterval(tick, 100);
})();
