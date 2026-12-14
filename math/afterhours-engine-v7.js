// AFTERHOURS engine v7 (2026-12-14, math v7). A copy of afterhours-engine-v6.js with two new set keys, strobe and bands (booleans), whose defaults are the
// v6 rule (strobe = venue 3 or 4, bands = venue 1), so a math file without them plays round for round as on engine v6 (check-v7.js). A Beach set with
// strobe: true, bands: false plays STROBE (lit cells, wild reels, wrRoll / wrMax / wrHold / wrRefillP) with no wristbands, no Nate. Upgrading from a
// set without strobe clears lit cells and wild reels (no carry-over; a no-op on v6 math).
// AFTERHOURS engine v6 (2026-12-13, math v6). A copy of afterhours-engine-v5.js with three new set keys, all off by default, so a math
// file without them plays round for round as on engine v5 (engine-v6-identity.js, logs/engine-v6-identity-v6.log):
//  - bonusFloor (x bet, bonus sets; Oz 2026-12-13): a bonus that STARTS in a set with bonusFloor X pays at least X in total. The floor
//    is a top-up after the last bonus spin, measured on the bonus win (round total minus the triggering spin's pay; for buys and GUEST
//    the trigger pay is 0). It never changes a roll, a draw or a spin. Capped or Black Card bonuses are never topped up. The floor
//    belongs to the starting set, so it holds through upgrades (a natural Beach that upgrades to Warehouse keeps the Beach floor).
//    Record: one extra entry at the end of the round's spins list, after the last bonus spin:
//      { kind: 'floor', venue, floor: X, before, topUp, total }   (before / total = round totals, like spin.total; topUp = total - before)
//  - floorTopUp (true, single-spin sets with floorX; VIP SPIN): instead of replaying a spin under floorX (the v2 floor rule, which skews
//    the specials a player sees), the spin is played once and topped up to floorX. Same record entry as above after the spin record
//    (venue 'Rooftop'). BLACK CARD keeps the v2 replay rule (its specials are fixed, so nothing is skewed).
//  - bouncerW (11 weights, 10 pay symbols + wild): the Bouncer's gaps refill with these weights instead of the landing weights w.
// Bass Drop note (the v0 to v5 comments said "start x2"): bassStart is a LADDER index. Warehouse sets carry bassStart 2 = x3 (what the
// books and the in-game rules show). A set without bassStart (the Yacht) starts at index 1 = x2.
// AFTERHOURS engine v5 (2026-12-10, math v5). A copy of afterhours-engine-v4.js with ONE change behind a new set key, so a math file
// without it plays round for round as on engine v4 (engine-v5-identity.js, logs/engine-v5-identity.log):
//  - wrHold (VOLTA / Yacht, default off). Oz 2026-12-10: "if I get first [and] second it should always hit the first one, and the wilds
//    should never respin in, only on the first drop in of the spin, and we should let all of them turn into wilds".
//    Wild reels land on the FIRST drop of each spin only: the reel drops in as 4 WILDs, they pay and pop with the first win like any
//    winning cell; on the later tumbles of that spin its refills drop in wilds more often than other reels (wrRefillP, point 3).
//    Holding them through the tumbles was tried and rejected: with 2 held wild reels every refill wins again, the tumble never ends.
//    1. (engine v4 already) wild-reel cells pop with the win; engine v4 also turned a reel wild in the middle of a tumble (keeping a
//       scatter cell, so not all 4 cells) and its refills could bring wilds back.
//    2. A reel that wins its strobe roll mid-spin is armed, not turned at once: it becomes a full wild reel (all 4 cells, scatters never
//       land on it) on the FIRST drop of the next spin. Record: step.armedWildReels (the roll hit), spin.wildReelsIn (reels that arrive
//       on this spin's first drop), spin.wildReelsNext (armed, arriving next spin). newWildReels is not used when wrHold is on.
//    3. Oz 2026-12-10 final: "it's only on the first tumble and then higher chance for wilds to drop in". Key wrRefillP (default 0): on a
//       live wild reel each refilled cell drops in a WILD with this chance (other reels use the set's normal refill weights).
//    Oz also kept the 1 in 3 roll (a missed roll shorts out, as v4).
// AFTERHOURS engine v3 (2026-12-02, math v3, Oz delegated the Salt Shaker call). A copy of afterhours-engine-v2.js with ONE change, the
// Salt Shaker pick, behind two new set keys, so a math file without them plays round for round as on the v2 engine
// (engine-v3-identity.js, logs/engine-v3-identity.log):
//  - saltK (default 0) and saltMin (default 1): the symbol is picked with weight saltW[s] * count(s)^saltK among the symbols with at
//    least saltMin copies on the board (count = copies on non-fixed cells, the cells that turn wild). If no symbol with saltW > 0 has
//    saltMin copies, the most common such symbol is taken (ties: weighted by saltW). Defaults = the v2 pick exactly.
//  - Game.saltStat (null by default; stats only, never draws): when set to { cells: Float64Array(25), prem, low, n }, every salt counts.
// Record format unchanged: { special: 'saltShaker', symbol, name, cells }.
// v2 header follows.
// AFTERHOURS engine v2 (2026-12-01, math v2, Oz: "Yes, run v2"). A copy of afterhours-engine.js (v0/v1) with ONE new rule, behind
// its own key, so a math file without the key plays round for round as on the v1 engine (proved in logs/engine-v2-identity.log):
//  - floorX (v2, set key; used by VIP SPIN and BLACK CARD): a single-spin round that would pay under floorX x bet is replayed from
//    scratch (fresh board, fresh specials, the guaranteed special again) until it pays at least floorX; floorTries (default 1000) is
//    the guard. The Black Card draw happens on the first try only, so its rate per round stays exactly the set's rate. The round
//    record carries only the spin that counts, plus floor: { x, rerolls }. Every draw still comes from the round's seeded RNG.
//    Only sets without scatters may carry it (checked in prepare).
// Also used by v2 without a new rule: bassStart (existing key, a LADDER index) = 2 starts Bass Drop at x3.
// v0 header follows.
// AFTERHOURS engine v0 (2026-12-01). 6 reels x 4 rows, ways (4,096), tumbles, THE DROP, 7 base specials, ENCORE, 4 venue bonuses.
// Laid out like the HUBRIS engine (O-output/62-icarus/math/hubris-engine-v1.2.js): prepare(doc) turns the math json into the fast
// shape, Game holds the board, playRound(g, P, mode, rec) plays one round. rec = null simulates (fast), rec = [] records every spin
// for the front end. Sims and the live game both come through playRound, so they cannot drift. Recording only reads state, it never
// draws a random number. Money is in x bet (floats); a round's total is floored to 0.01x and capped at 69,420x.
//
// Rules in one place (AFTERHOURS-RULES.md is the source; the choices the rules leave open are marked CHOICE):
//  - Ways from reel 1, 3 to 6 adjacent reels. A way pays x the SUM of the Neon multiplier wilds on it (none = x1). A way made only
//    of wilds pays once, as the Model. WILD substitutes for every pay symbol, never for the scatter.
//  - Tumbles: every symbol that takes part in a win pops (wilds and Neon wilds too), the rest fall, new symbols drop in from the top.
//    Fixed cells never pop or fall: Beach wristbands. Scatters never pop; they fall with the reel.
//  - THE DROP: each winning evaluation in a spin is one step. At step 4 (cal dropAt) the drop hits: that win and every later win in
//    the same spin is multiplied by the drop value (a ladder value from the set's dropW). Resets every spin.
//    Refills before the drop use the set's tw weights (the build), refills from the drop on use twDrop (the reel set changes on the drop).
//    CHOICE: the Encore respin continues the same spin's step count (the meter does not reset for the Encore).
//  - Specials fire on the landed board, before wins count, in order: Bouncer, Glowstick, Salt Shaker, Laser, Champagne Spray,
//    Neon Multiplier Wild, Black Card. Each is its own draw (cal sp rates). Black Card pays the max win on the spot and ends the round.
//  - ENCORE (base and HYPE): exactly 2 scatters after the last tumble: every reel without a scatter respins (fresh symbols, each such
//    reel can land a scatter with chance qe), then one more full tumble sequence. 3+ scatters then trigger the bonus.
//  - Scatter count after the last tumble picks the venue: 3 Beach, 4 Warehouse, 5 VOLTA, 6 Yacht. At most one scatter per reel.
//  - Bonuses: 10 spins. Beach WRISTBANDS: cash wristbands stick, all collected at the end of every spin. Warehouse BASS DROP:
//    CHOICE: the Bass multiplier is live from the first bonus spin at LADDER[bassStart]: x3 in every Warehouse set (bassStart 2),
//    x2 in the Yacht (no bassStart). Every win in the bonus is multiplied by it, and each drop (a spin reaching step 4) moves it up one
//    rung for the rest of the bonus (x3 -> x4, x5, x10 ... cap x250). VOLTA STROBE: every winning cell lights (by position, for the
//    whole bonus); when all 4 cells of an eligible reel are lit it turns into a wild reel for the rest of the bonus.
//    CHOICE (needed with tumbles): a wild reel turns wild at once and then LANDS WILD at the start of every later spin; inside a spin
//    its wilds pop like any wild when they win. Fixed wild reels would never let a tumble end (reels 2 and 3 wild = every reel-1
//    symbol wins forever).
//    CHOICE: eligible reels are reels 2 and 3 (cal wr). With reels 2 to 5 (or 2 to 4) the wild reels snowball: once reels 2 and 3
//    are wild every reel-1 symbol wins, the next reel lights in a tumble or two, and the bonus runs to thousands (logs/explore-v0.log).
//    Yacht AFTERPARTY: Bass Drop and Strobe at once, plus a Black Card chance per spin.
//  - Retrigger: 3 scatters in a bonus spin = +5 spins. 4+ in Beach, Warehouse or VOLTA = upgrade one venue, spins left kept.
//    CHOICE (carry rule): Beach -> Warehouse clears the wristbands (they were paid every spin); Warehouse -> VOLTA starts Strobe fresh
//    (the Bass level does not apply in VOLTA); VOLTA -> Yacht keeps every lit cell and wild reel, Bass starts at x2 (Yacht);
//    Beach -> Warehouse: Bass starts at x3 (Warehouse bassStart 2).
//    In Yacht 4+ scatters = +5 spins. A bonus never runs more than 100 spins (guard; never reached in sims).
'use strict';

// ---- v4 (2026-12-09, _process/75-bonus-v4-spec.md; Oz: VOLTA 1 in 3 per lit reel, Beach collect with Nate, Bouncer, friends; Yacht shown) ----
//  Beach COLLECT (set key collect: true): wristbands land and stick but no longer pay by themselves. Each spin, in order: bands land ->
//    "she brought her friends" (friendsP: 2 + friendsW extra bands) -> Bouncer band upgrade (bandUpP: one band moves one step up bandV;
//    at or above the top it is x1.5) -> NATE may land (nateP; symbol 13, holds one free cell for this spin only) -> specials, tumbles ->
//    Nate collects every band on the board x nateX (bands stay). LAST CALL (lastCall, default on): a bonus spin that ends the bonus with
//    no Nate gets one collect. Beach -> Warehouse upgrade: one collect, then the bands clear.
//  VOLTA STROBE roll (wrRoll < 1): a fully lit eligible reel rolls; hit = wild reel, miss = its 4 lights go dark (it can light again).
//    wrMax caps live wild reels. wrRoll 1 (the default) = v3 exactly, no RNG drawn.
const R = 6, H = 4, C = 24, NP = 10, WILD = 10, SCAT = 11, BAND = 12, NATE = 13;
const NAMES = ['Model', 'Champagne Bucket', 'VIP Wristband Stack', 'Vinyl Record', 'Neon Sunglasses', 'A', 'K', 'Q', 'J', '10', 'Wild', 'VIP Pass', 'Cash Wristband', 'Nate'];
const LADDER = [1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 75, 100, 250];   // index 0 = plain
const VENUES = ['Rooftop', 'Beach', 'Warehouse', 'VOLTA', 'Yacht'];
const SPECIALS = ['bouncer', 'glowstick', 'saltShaker', 'laser', 'champagneSpray', 'neonWild', 'blackCard'];
const MODES = ['BASE', 'HYPE', 'VIP', 'GUEST', 'BEACH', 'WAREHOUSE', 'VOLTA', 'BLACK'];
const MAXSPINS = 100;

// sfc32 (same seeding as the HUBRIS engine)
function makeRng(seed) {
  let a = seed | 0, b = (seed * 2654435761) | 0, c = 0x9e3779b9 ^ seed, d = 1;
  const f = () => {
    const t = ((a + b | 0) + d) | 0; d = (d + 1) | 0;
    a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 20; i++) f();
  return f;
}
function cdfOf(w) { let s = 0; for (const x of w) s += x; if (!(s > 0)) throw new Error('weights sum to 0'); let a = 0; const c = Float64Array.from(w, x => (a += x / s)); c[c.length - 1] = 1; return c; }
function draw(rng, cdf) { const u = rng(); let i = 0; while (u >= cdf[i]) i++; return i; }
const LUTN = 4096;
function lutOf(cdf) { const t = new Uint8Array(LUTN); let i = 0;
  for (let k = 0; k < LUTN; k++) { const lo = k / LUTN, hi = (k + 1) / LUTN; while (lo >= cdf[i]) i++; t[k] = hi <= cdf[i] ? i : 255; } return t; }
function pick(rng, cdf, lut) { const u = rng(); let i = lut[(u * LUTN) | 0]; if (i === 255) { i = 0; while (u >= cdf[i]) i++; } return i; }

// ---- math json -> fast shape ----
// One settings block per place a board is played. Missing keys inherit from `from`.
function settings(cal, name, seen = {}) {
  const raw = cal.sets[name]; if (!raw) throw new Error('no settings block ' + name);
  if (seen[name]) throw new Error('settings loop at ' + name); seen[name] = 1;
  if (!raw.from) return Object.assign({}, raw);
  return Object.assign(settings(cal, raw.from, seen), raw, { from: undefined });
}
const Z12 = () => [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
function prepSet(s, name) {
  if (s.w.length !== 11 || (s.tw || s.w).length !== 11) throw new Error(name + ': w / tw need 11 weights (10 pay symbols + wild)');
  const tw = s.tw || s.w, noLow = tw.map((x, i) => (i >= 5 && i <= 9) ? 0 : x);
  const k = (s.k || [1]).slice(); while (k.length < 7) k.push(0);
  const sp = (s.sp || []).slice(); while (sp.length < 7) sp.push(0);
  const venue = s.venue || 0;
  const S = {
    name, venue, cdf: cdfOf(s.w), tcdf: cdfOf(tw), ncdf: cdfOf(noLow), st: s.st || 0,
    kOn: k.slice(1).some(x => x > 0), kcdf: cdfOf(k), kRaw: k, qt: s.qt || 0, qe: s.qe || 0, encore: !!s.encore,
    sp, force: s.force ? cdfOf(s.force) : null, forceAll: s.forceAll || [],
    glowN: cdfOf(s.glowN || [0, 0, 0, 1]), glowW: cdfOf(s.glowW || [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]),
    saltW: Float64Array.from(s.saltW || [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]), saltK: s.saltK || 0, saltMin: s.saltMin || 1, gold: s.gold || 0,
    neonN: cdfOf(s.neonN || [0, 1]), neonM: cdfOf(s.neonM || Z12()), neonG: s.neonG ? cdfOf(s.neonG) : null,
    dropAt: s.dropAt || 4, dropW: cdfOf(s.dropW || Z12()),
    bass: venue === 2 || venue === 4, strobe: s.strobe != null ? !!s.strobe : (venue === 3 || venue === 4), bands: s.bands != null ? !!s.bands : venue === 1, bassStart: s.bassStart || 1,
    spins: s.spins || 10, pb: s.pb || 0, b1: s.b1 || 0, bmax: s.bmax || 12, bandV: Float64Array.from(s.bandV || [1]), bandW: cdfOf(s.bandW || [1]),
    floorX: s.floorX || 0, floorTries: s.floorTries || 1000, floorTopUp: !!s.floorTopUp, bonusFloor: s.bonusFloor || 0,
    bouncerW: s.bouncerW ? cdfOf(s.bouncerW) : null,
    collect: venue === 1 && !!s.collect && (s.bands != null ? !!s.bands : true), nateP: s.nateP || 0, nateX: s.nateX || 2, bandUpP: s.bandUpP || 0, friendsP: s.friendsP || 0, friendsW: cdfOf(s.friendsW || [1, 1, 1]), lastCall: s.lastCall !== false,
    wrRoll: s.wrRoll == null ? 1 : s.wrRoll, wrMax: s.wrMax || R, wrHold: !!s.wrHold, wrRefillP: s.wrRefillP || 0,
    bouncerNoLow: !!s.bouncerNoLow, neonR: s.neonReels ? Uint8Array.from([0, 1, 2, 3, 4, 5].map(r => s.neonReels.includes(r) ? 1 : 0)) : null, wr: Uint8Array.from([0, 1, 2, 3, 4, 5].map(r => (s.wr || [1, 2]).includes(r) ? 1 : 0)), next: s.next || null, retrig: s.retrig || 5,
  };
  if (s.bouncerW && s.bouncerW.length !== 11) throw new Error(name + ': bouncerW needs 11 weights');
  if (S.bouncerW) S.blut = lutOf(S.bouncerW);
  S.dcdf = cdfOf(s.twDrop || tw); S.lut = lutOf(S.cdf); S.tlut = lutOf(S.tcdf); S.nlut = lutOf(S.ncdf); S.dlut = lutOf(S.dcdf);
  if (S.neonM.length !== 12 || S.dropW.length !== 12 || (S.neonG && S.neonG.length !== 12)) throw new Error(name + ': ladder weights must cover the 12 steps x2..x250');
  if (S.bandV.length !== S.bandW.length) throw new Error(name + ': bandV / bandW lengths differ');
  if (S.floorX > 0 && (S.kOn || S.encore || S.venue)) throw new Error(name + ': floorX is for single-spin sets without scatters');
  return S;
}
function prepare(doc) {
  const { cfg, cal } = doc;
  if (cfg.pay.length !== NP || cfg.pay.some(r => r.length !== 4)) throw new Error('paytable must be 10 symbols x (3,4,5,6 of a kind)');
  const P = { cfg, cal, cap: cfg.cap, pay: Float64Array.from(cfg.pay.flat()), prices: cfg.prices, sets: {}, natural: cal.natural, buy: cal.buy,
    guest: { cdf: cdfOf(cal.guest.split), sets: cal.guest.sets } };
  for (const n of Object.keys(cal.sets)) P.sets[n] = prepSet(settings(cal, n), n);
  for (const n in P.sets) if (P.sets[n].next && !P.sets[P.sets[n].next]) throw new Error(n + ': next set ' + P.sets[n].next + ' missing');
  return P;
}

class Game {
  constructor(P, seed, rngFn) {
    this.P = P; this.rng = rngFn || makeRng(seed);
    this.sym = new Int8Array(C); this.wm = new Int16Array(C); this.fx = new Uint8Array(C); this.bv = new Float64Array(C);
    this.mk = new Uint8Array(C); this.lit = new Uint8Array(C); this.wreel = new Uint8Array(R); this.wpend = new Uint8Array(R);
    this.cnt = new Int32Array(R * NP); this.W = new Int32Array(R); this.MC = new Int32Array(R); this.MM = new Float64Array(R);
    this.ts = new Int8Array(H); this.tm = new Int16Array(H); this.reels = new Int8Array(R); this.free = new Int8Array(C);
    this.bassLive = false; this.bassIdx = 0;
    this.maxSum = 0;      // largest Neon multiplier sum on a paying way (report)
    this.st = { pay: 0, pre: 0, extra: 0, enc: 0, step: 0, dv: 1, phase: 0, band: 0, mask: 0, black: false, nsc: 0, encore: 0, steps: null, rec: false, drops: 0 };
    this.recOn = false; this.saltStat = null;
  }
  // ---- board fill ----
  fill(S) {
    const rng = this.rng, sym = this.sym, wm = this.wm, fx = this.fx;
    for (let r = 0; r < R; r++) for (let h = 0; h < H; h++) { const i = r * H + h; if (fx[i]) continue;
      if (this.wreel[r]) { sym[i] = WILD; wm[i] = 1; continue; }
      let s;
      if (h > 0 && S.st > 0 && !fx[i - 1] && sym[i - 1] < NP && rng() < S.st) s = sym[i - 1];
      else s = pick(rng, S.cdf, S.lut);
      sym[i] = s; wm[i] = s === WILD ? 1 : 0; }
  }
  // n scatters on n distinct reels (random reels, random free row); reels with no free cell are skipped
  placeScat(n) {
    if (!n) return 0;
    const rng = this.rng, sym = this.sym, fx = this.fx, rl = this.reels, fr = this.free; let placed = 0;
    for (let r = 0; r < R; r++) rl[r] = r;
    for (let j = 0; j < R && placed < n; j++) {
      const t = j + ((rng() * (R - j)) | 0), r = rl[t]; rl[t] = rl[j]; rl[j] = r;
      if (this.wreel[r]) continue;
      let nf = 0; for (let h = 0; h < H; h++) if (!fx[r * H + h]) fr[nf++] = h;
      if (!nf) continue;
      const i = r * H + fr[(rng() * nf) | 0]; sym[i] = SCAT; this.wm[i] = 0; placed++;
    }
    return placed;
  }
  countScat() { let n = 0; for (let i = 0; i < C; i++) if (this.sym[i] === SCAT) n++; return n; }
  // pop the marked cells (never fixed ones), the rest fall, new symbols drop in. cdf/lut: refill weights. scat: refills may land a scatter.
  refill(S, cdf, lut, scat) {
    const rng = this.rng, sym = this.sym, wm = this.wm, fx = this.fx, mk = this.mk, ts = this.ts, tm = this.tm;
    for (let r = 0; r < R; r++) {
      const b = r * H; let any = false;
      for (let h = 0; h < H; h++) if (mk[b + h] && !fx[b + h]) { any = true; break; }
      if (!any) continue;
      let ns = 0, hasSc = false;
      for (let h = H - 1; h >= 0; h--) { const i = b + h; if (fx[i] || mk[i]) continue; ts[ns] = sym[i]; tm[ns] = wm[i]; ns++; if (sym[i] === SCAT) hasSc = true; }
      let k = 0;
      for (let h = H - 1; h >= 0; h--) { const i = b + h; if (fx[i]) continue;
        if (k < ns) { sym[i] = ts[k]; wm[i] = tm[k]; k++; continue; }
        if (scat && S.qt > 0 && !hasSc && rng() < S.qt) { sym[i] = SCAT; wm[i] = 0; hasSc = true; continue; }
        if (S.wrRefillP > 0 && this.wreel[r] && rng() < S.wrRefillP) { sym[i] = WILD; wm[i] = 1; continue; }   // v5: a live wild reel refills wilds more often
        const s = pick(rng, cdf, lut); sym[i] = s; wm[i] = s === WILD ? 1 : 0;
      }
    }
    mk.fill(0);
  }
  // ---- ways pay of the current board (x bet, before the drop). mark: fill mk with the winning cells. detail: receives the wins.
  evaluate(mark, detail) {
    const sym = this.sym, wm = this.wm, cnt = this.cnt, W = this.W, MC = this.MC, MM = this.MM, pay = this.P.pay;
    cnt.fill(0);
    for (let r = 0; r < R; r++) {
      let w = 0, mc = 0, mm = 0; const b = r * H, cb = r * NP;
      for (let h = 0; h < H; h++) { const s = sym[b + h];
        if (s === WILD) { w++; const v = wm[b + h]; if (v > 1) { mc++; mm += v; } } else if (s < NP) cnt[cb + s]++; }
      W[r] = w; MC[r] = mc; MM[r] = mm;
    }
    let tot = 0;
    for (let s = 0; s < NP; s++) {
      let L = 0; while (L < R && cnt[L * NP + s] + W[L] > 0) L++;
      if (L < 3) continue;
      let prod = 1, pp = 1, allW = true;
      for (let r = 0; r < L; r++) { const c = cnt[r * NP + s] + W[r]; prod *= c; pp *= c - MC[r]; if (W[r] === 0) allW = false; }
      let F = pp;
      for (let r = 0; r < L; r++) if (MM[r] > 0) F += MM[r] * prod / (cnt[r * NP + s] + W[r]);
      if (s > 0 && allW) {   // ways made only of wilds pay once, as the Model
        let pw = 1, wp = 1; for (let r = 0; r < L; r++) { pw *= W[r] - MC[r]; wp *= W[r]; }
        let Fw = pw; for (let r = 0; r < L; r++) if (MM[r] > 0) Fw += MM[r] * wp / W[r];
        F -= Fw;
      }
      if (F <= 1e-9) continue;
      const v = pay[s * 4 + L - 3] * F; tot += v;
      if (mark) {
        const mk = this.mk;
        for (let r = 0; r < L; r++) { const b = r * H; for (let h = 0; h < H; h++) { const x = sym[b + h]; if (x === s || x === WILD) mk[b + h] = 1; } }
        let ms = 0; for (let r = 0; r < L; r++) { let mx = 0; for (let h = 0; h < H; h++) { const i = r * H + h; if (sym[i] === WILD && wm[i] > mx) mx = wm[i]; } if (mx > 1) ms += mx; }
        if (ms > this.maxSum) this.maxSum = ms;
      }
      if (detail) detail.push({ symbol: s, name: NAMES[s], count: L, ways: Math.round(prod), factor: +F.toFixed(4), perWay: pay[s * 4 + L - 3], pay: v });
    }
    return tot;
  }
  freeCells(noWild) {   // cells a special may change: not fixed, not a scatter (noWild: not already a wild either)
    const fr = this.free; let n = 0;
    for (let i = 0; i < C; i++) if (!this.fx[i] && this.sym[i] !== SCAT && !(noWild && this.sym[i] === WILD)) fr[n++] = i;
    return n;
  }
  // ---- the 7 specials, in order. Returns the fired mask (bit 6 = Black Card). rs: record list or null.
  specials(S, rs, noBlack) {
    const rng = this.rng, sym = this.sym, wm = this.wm, fx = this.fx, sp = S.sp;
    const forced = S.force ? pick(rng, S.force, lutOrNull(S)) : -1;
    let mask = 0;
    for (let j = 0; j < 7; j++) {
      if (noBlack && j === 6) continue;   // v2 floor rule: a floor reroll never draws the Black Card
      const on = j === forced || S.forceAll.indexOf(j) >= 0 || (sp[j] > 0 && rng() < sp[j]);
      if (!on) continue;
      mask |= 1 << j;
      if (j === 0) {   // Bouncer: every low symbol leaves; the gaps refill from above (landing weights w; bouncerNoLow: no lows in the refill)
        let n = 0; const cells = rs ? [] : null;
        for (let i = 0; i < C; i++) if (!fx[i] && sym[i] >= 5 && sym[i] <= 9) { this.mk[i] = 1; n++; if (cells) cells.push([(i / H) | 0, i % H]); }
        if (S.bouncerW) this.refill(S, S.bouncerW, S.blut, false);   // v6: his own refill weights
        else this.refill(S, S.bouncerNoLow ? S.ncdf : S.cdf, S.bouncerNoLow ? S.nlut : S.lut, false);
        if (rs) rs.push({ special: 'bouncer', removed: cells, grid: grid(this) });
      } else if (j === 1) {   // Glowstick: n glowsticks land, all reveal as one pay symbol
        const want = draw(rng, S.glowN), nf = this.freeCells(true), fr = this.free, n = Math.min(want, nf);
        for (let q = 0; q < n; q++) { const t = q + ((rng() * (nf - q)) | 0), x = fr[t]; fr[t] = fr[q]; fr[q] = x; }
        const s = draw(rng, S.glowW);
        const cells = rs ? [] : null;
        for (let q = 0; q < n; q++) { const i = fr[q]; sym[i] = s; wm[i] = 0; if (cells) cells.push([(i / H) | 0, i % H]); }
        if (rs) rs.push({ special: 'glowstick', cells, reveal: s, name: NAMES[s] });
      } else if (j === 2) {   // Salt Shaker: every copy of one pay symbol on the board turns wild (v3: pick weighted by copies, saltK / saltMin)
        let tot = 0; const seen = new Float64Array(NP), cnt = this.saltCnt || (this.saltCnt = new Int32Array(NP));
        cnt.fill(0); for (let i = 0; i < C; i++) if (!fx[i] && sym[i] < NP) cnt[sym[i]]++;
        let top = 0; for (let s = 0; s < NP; s++) if (S.saltW[s] > 0 && cnt[s] > top) top = cnt[s];
        const need = top >= S.saltMin ? S.saltMin : top;   // nobody has saltMin copies: the most common symbol(s) only
        for (let s = 0; s < NP; s++) if (cnt[s] > 0 && cnt[s] >= need && (need === S.saltMin || cnt[s] === top)) seen[s] = S.saltW[s] * (S.saltK ? Math.pow(cnt[s], S.saltK) : 1);
        for (let s = 0; s < NP; s++) tot += seen[s];
        let s = -1;
        if (tot > 0) { let u = rng() * tot; for (s = 0; s < NP - 1; s++) { u -= seen[s]; if (u < 0) break; } while (seen[s] === 0) s--; }
        const cells = rs ? [] : null;
        if (s >= 0) for (let i = 0; i < C; i++) if (!fx[i] && sym[i] === s) { sym[i] = WILD; wm[i] = 1; if (cells) cells.push([(i / H) | 0, i % H]); }
        if (this.saltStat) { const z = this.saltStat; z.n++; z.cells[s >= 0 ? cnt[s] : 0]++; if (s >= 0 && s < 5) z.prem++; else if (s >= 5) z.low++; let mx = 0; for (let q = 0; q < NP; q++) if (cnt[q] > mx) mx = cnt[q]; if (s >= 0 && cnt[s] === mx) z.top++; }
        if (rs) rs.push({ special: 'saltShaker', symbol: s, name: s >= 0 ? NAMES[s] : null, cells });
      } else if (j === 3) {   // Laser: one row turns wild (scatters stay)
        const row = (rng() * H) | 0;
        for (let r = 0; r < R; r++) { const i = r * H + row; if (!fx[i] && sym[i] !== SCAT) { sym[i] = WILD; if (wm[i] < 1) wm[i] = 1; } }
        if (rs) rs.push({ special: 'laser', row });
      } else if (j === 4) {   // Champagne Spray: 2x2 block of wilds, golden 3x3
        const gold = S.gold > 0 && rng() < S.gold, z = gold ? 3 : 2;
        const r0 = (rng() * (R - z + 1)) | 0, h0 = (rng() * (H - z + 1)) | 0;
        for (let r = r0; r < r0 + z; r++) for (let h = h0; h < h0 + z; h++) { const i = r * H + h; if (!fx[i] && sym[i] !== SCAT) { sym[i] = WILD; if (wm[i] < 1) wm[i] = 1; } }
        if (rs) rs.push({ special: 'champagneSpray', golden: gold, reel: r0, row: h0, size: z });
      } else if (j === 5) {   // Neon Multiplier Wild(s): ladder values; on one way they add. neonReels: the first one lands on these reels only
        const n = draw(rng, S.neonN), cells = rs ? [] : null;
        for (let q = 0; q < n; q++) {
          let nf = this.freeCells(false); if (q === 0 && S.neonR) { let k = 0; for (let t = 0; t < nf; t++) if (S.neonR[(this.free[t] / H) | 0]) this.free[k++] = this.free[t]; if (k) nf = k; else nf = this.freeCells(false); }
          if (!nf) break;
          let i = -1; for (let g = 0; g < 50; g++) { const c = this.free[(rng() * nf) | 0]; if (!(sym[c] === WILD && wm[c] > 1)) { i = c; break; } }
          const m = LADDER[1 + draw(rng, q === 0 && S.neonG ? S.neonG : S.neonM)];
          if (i < 0) continue;
          sym[i] = WILD; wm[i] = m; if (cells) cells.push({ reel: (i / H) | 0, row: i % H, mult: m });
        }
        if (rs) rs.push({ special: 'neonWild', wilds: cells });
      } else {   // Black Card: the max win on the spot
        const nf = this.freeCells(false), i = nf ? this.free[(rng() * nf) | 0] : 0;
        if (rs) rs.push({ special: 'blackCard', reel: (i / H) | 0, row: i % H });
        return mask;
      }
    }
    return mask;
  }
  // ---- one tumble sequence (wins, the Drop, Strobe, refills) until a board does not win. st: spin state.
  tumbles(S, st, scat) {
    const P = this.P;
    for (let guard = 0; guard < 1000; guard++) {
      const det = st.rec ? [] : null;
      const before = st.rec ? grid(this) : null;
      this.mk.fill(0);
      const raw = this.evaluate(true, det);
      if (raw <= 0) return;
      st.step++;
      let dropHit = false;
      if (st.step === S.dropAt) {
        dropHit = true; st.drops++;
        if (S.bass) { if (!this.bassLive) { this.bassLive = true; this.bassIdx = S.bassStart; } else if (this.bassIdx < 12) this.bassIdx++; st.dv = LADDER[this.bassIdx]; }
        else st.dv = LADDER[1 + draw(this.rng, S.dropW)];
      }
      const m = S.bass ? (this.bassLive ? LADDER[this.bassIdx] : 1) : (st.step >= S.dropAt ? st.dv : 1);
      const v = raw * m;
      st.pay += v;
      if (st.phase) st.enc += v; else { st.pre += raw; st.extra += raw * (m - 1); }
      let lit = null, newReels = null, rolls = null, shorted = null, armed = null;
      if (S.strobe) {
        const L = this.lit, mk = this.mk;
        for (let i = 0; i < C; i++) if (mk[i] && !L[i]) { L[i] = 1; if (st.rec) (lit || (lit = [])).push([(i / H) | 0, i % H]); }
        let nw = 0; for (let r = 0; r < R; r++) nw += this.wreel[r] + this.wpend[r];
        for (let r = 0; r < R; r++) if (S.wr[r] && !this.wreel[r] && !this.wpend[r] && nw < S.wrMax && L[r * H] && L[r * H + 1] && L[r * H + 2] && L[r * H + 3]) {
          if (S.wrRoll < 1) { const hit = this.rng() < S.wrRoll; if (st.rec) (rolls || (rolls = [])).push({ reel: r, hit });
            if (!hit) { for (let h = 0; h < H; h++) L[r * H + h] = 0; if (st.rec) (shorted || (shorted = [])).push(r); continue; } }
          if (S.wrHold) { nw++; this.wpend[r] = 1; if (st.rec) (armed || (armed = [])).push(r); continue; }   // v5: wild from the next spin's first drop
          nw++; this.wreel[r] = 1; for (let h = 0; h < H; h++) { const i = r * H + h; this.mk[i] = 0; if (this.sym[i] !== SCAT) { this.sym[i] = WILD; if (this.wm[i] < 1) this.wm[i] = 1; } }
          if (st.rec) (newReels || (newReels = [])).push(r);
        }
      }
      if (st.rec) {
        const popped = []; for (let i = 0; i < C; i++) if (this.mk[i] && !this.fx[i]) popped.push([(i / H) | 0, i % H]);
        st.steps.push({ step: st.step, phase: st.phase ? 'encore' : 'spin', grid: before, wins: det, raw, mult: m, pay: v, drop: dropHit ? { hit: true, value: st.dv } : null,
          dropLive: st.step >= S.dropAt || (S.bass && this.bassLive), bassLevel: S.bass && this.bassLive ? LADDER[this.bassIdx] : null, popped, lit, newWildReels: newReels, ...(rolls ? { strobeRolls: rolls } : {}), ...(shorted ? { shorted } : {}), ...(armed ? { armedWildReels: armed } : {}) });
      }
      if (st.step >= S.dropAt) this.refill(S, S.dcdf, S.dlut, scat); else this.refill(S, S.tcdf, S.tlut, scat);
    }
    throw new Error('tumble guard');
  }
  // ---- one spin with settings S. o.scat: scatters may land; o.first: first spin of a bonus. Fills this.st.
  spin(S, o, rs) {
    const st = this.st, rng = this.rng;
    st.pay = st.pre = st.extra = st.enc = st.band = 0; st.nate = 0; st.nateCell = -1; st.step = 0; st.dv = 1; st.phase = 0; st.mask = 0; st.black = false; st.encore = 0; st.drops = 0;
    st.rec = !!rs; st.steps = rs ? [] : null;
    const k = o.scat && S.kOn ? draw(rng, S.kcdf) : 0;
    let arrived = null;
    if (S.wrHold) for (let r = 0; r < R; r++) if (this.wpend[r]) { this.wpend[r] = 0; this.wreel[r] = 1; (arrived || (arrived = [])).push(r); }
    st.arrived = arrived;
    this.fill(S);
    this.placeScat(k);
    let newBands = null;
    if (S.bands) {   // Beach: cash wristbands land and stick
      let nb = 0; for (let i = 0; i < C; i++) if (this.sym[i] === BAND) nb++;
      let landed = 0;
      for (let i = 0; i < C && nb < S.bmax; i++) if (!this.fx[i] && this.sym[i] !== SCAT && rng() < S.pb) { this.setBand(S, i); nb++; landed++; if (rs) (newBands || (newBands = [])).push(i); }
      if (o.first) while (landed < S.b1 && nb < S.bmax) { const nf = this.freeCells(false); if (!nf) break; const i = this.free[(rng() * nf) | 0]; this.setBand(S, i); nb++; landed++; if (rs) (newBands || (newBands = [])).push(i); }
    }
    let friends = null, bandUp = null;
    if (S.collect) {
      let nb = 0; for (let i = 0; i < C; i++) if (this.sym[i] === BAND) nb++;
      if (S.friendsP > 0 && rng() < S.friendsP) { const n = 2 + draw(rng, S.friendsW); friends = [];
        for (let j = 0; j < n && nb < S.bmax; j++) { const nf = this.freeCells(false); if (!nf) break; const i = this.free[(rng() * nf) | 0]; this.setBand(S, i); nb++; friends.push(i); }
        if (newBands) friends.forEach(i => newBands.push(i)); else if (rs) newBands = friends.slice(); }
      if (S.bandUpP > 0 && nb > 0 && rng() < S.bandUpP) { let k = (rng() * nb) | 0, i = 0; for (; i < C; i++) if (this.sym[i] === BAND && k-- === 0) break;
        const from = this.bv[i]; let to = from * 1.5; for (let j = 0; j < S.bandV.length; j++) if (S.bandV[j] > from + 1e-9) { to = S.bandV[j]; break; }
        this.bv[i] = to; bandUp = { cell: i, from, to }; }
      if (S.nateP > 0 && rng() < S.nateP) { const nf = this.freeCells(false); if (nf) { const i = this.free[(rng() * nf) | 0]; this.sym[i] = NATE; this.wm[i] = 0; this.fx[i] = 1; st.nateCell = i; } }
    }
    const landedGrid = rs ? grid(this) : null;
    const sl = rs ? [] : null;
    st.mask = this.specials(S, sl, !!o.noBlack);
    if (st.mask & 64) { st.black = true; if (rs) rs.push(this.spinRec(S, o, { landed: landedGrid, specials: sl })); return st; }
    const afterSpecials = rs ? grid(this) : null;
    this.tumbles(S, st, o.scat);
    let enc = null;
    let n = this.countScat();
    if (S.encore && o.scat && n === 2) {   // ENCORE: reels without a scatter respin once, then one more tumble sequence
      const reels = [];
      for (let r = 0; r < R; r++) {
        let has = false; for (let h = 0; h < H; h++) if (this.sym[r * H + h] === SCAT) has = true;
        if (has) continue; reels.push(r);
        for (let h = 0; h < H; h++) { const i = r * H + h; if (this.fx[i]) continue; const s = pick(rng, S.cdf, S.lut); this.sym[i] = s; this.wm[i] = s === WILD ? 1 : 0; }
        if (S.qe > 0 && rng() < S.qe) { const i = r * H + ((rng() * H) | 0); if (!this.fx[i]) { this.sym[i] = SCAT; this.wm[i] = 0; } }
      }
      const eg = rs ? grid(this) : null;
      st.phase = 1;
      this.tumbles(S, st, true);
      n = this.countScat();
      st.encore = n >= 3 ? 2 : 1;
      if (rs) enc = { reels, grid: eg, scatters: n, bonus: n >= 3 };
    }
    if (S.bands && !S.collect) { let b = 0; for (let i = 0; i < C; i++) if (this.sym[i] === BAND) b += this.bv[i]; st.band = b; st.pay += b; }
    if (S.collect && st.nateCell >= 0) { st.nate = this.bandSum() * S.nateX; st.pay += st.nate; }
    st.nsc = n;
    if (rs) rs.push(this.spinRec(S, o, { landed: landedGrid, specials: sl, afterSpecials, encore: enc, newBands, friends, bandUp }));
    if (st.nateCell >= 0) { const i = st.nateCell; this.sym[i] = 0; this.fx[i] = 0; }   // Nate holds his cell for this spin only
    return st;
  }
  bandSum() { let b = 0; for (let i = 0; i < C; i++) if (this.sym[i] === BAND) b += this.bv[i]; return b; }
  setBand(S, i) { this.sym[i] = BAND; this.wm[i] = 0; this.fx[i] = 1; this.bv[i] = S.bandV[draw(this.rng, S.bandW)]; }
  spinRec(S, o, x) {
    const st = this.st, bands = [], wilds = [];
    for (let i = 0; i < C; i++) { if (this.sym[i] === BAND) bands.push({ reel: (i / H) | 0, row: i % H, value: this.bv[i], new: !!(x.newBands && x.newBands.includes(i)) }); }
    const lit = []; if (S.strobe) for (let i = 0; i < C; i++) if (this.lit[i]) lit.push([(i / H) | 0, i % H]);
    const out = { kind: o.kind, venue: VENUES[S.venue], grid: x.landed, specials: x.specials, gridAfterSpecials: x.afterSpecials || null,
      steps: st.steps, stepReached: st.step, fullDrop: st.step >= S.dropAt, dropValue: st.step >= S.dropAt ? st.dv : null,
      encore: x.encore || null, scatters: st.black ? 0 : this.countScat(), black: st.black, finalGrid: grid(this) };
    if (S.bands && !S.collect) { out.wristbands = bands; out.collected = st.band; }
    if (S.collect) { const rc = i => ({ reel: (i / H) | 0, row: i % H });
      if (x.bandUp) bands.forEach(b => { if (b.reel * H + b.row === x.bandUp.cell) { b.upgraded = true; b.from = x.bandUp.from; b.to = x.bandUp.to; } });
      out.wristbands = bands; out.collected = st.nate;
      out.friends = x.friends && x.friends.length ? x.friends.map(rc) : null;
      out.bandUp = x.bandUp ? Object.assign(rc(x.bandUp.cell), { from: x.bandUp.from, to: x.bandUp.to }) : null;
      out.nate = st.nateCell >= 0 ? Object.assign(rc(st.nateCell), { collected: st.nate, x: S.nateX, lastCall: false }) : null; }
    if (S.strobe) { out.litCells = lit; out.wildReels = [0, 1, 2, 3, 4, 5].filter(r => this.wreel[r]); if (S.wrHold) { out.wildReelsIn = st.arrived || []; out.wildReelsNext = [0, 1, 2, 3, 4, 5].filter(r => this.wpend[r]); } }
    if (S.bass) out.bassLevel = this.bassLive ? LADDER[this.bassIdx] : null;
    return Object.assign(out, o.extra || {});
  }
}
function lutOrNull(S) { if (!S._flut) S._flut = lutOf(S.force); return S._flut; }
function grid(g) { const out = []; for (let r = 0; r < R; r++) { const col = []; for (let h = 0; h < H; h++) { const i = r * H + h; const s = g.sym[i]; col.push(s === WILD && g.wm[i] > 1 ? { s, mult: g.wm[i] } : s === BAND ? { s, value: g.bv[i] } : s); } out.push(col); } return out; }   // NATE shows as 13

const floor2 = x => Math.floor(x * 100 + 1e-7) / 100;

// a bonus played with settings block `name` (it may upgrade through `next`). start = what the round already won.
// returns { pay (round total), path, venue (final), upgrades, retrigs, spins, bassTop, wildReels, bands, black }
function bonus(g, P, name, start, rec) {
  const cap = P.cap; let S = P.sets[name], tot = start, path = null; const bFloor = S.bonusFloor;
  g.fx.fill(0); g.bv.fill(0); g.lit.fill(0); g.wreel.fill(0); g.wpend.fill(0); g.bassLive = false; g.bassIdx = 0;
  if (S.bass) { g.bassLive = true; g.bassIdx = S.bassStart; }
  let left = S.spins, played = 0, upgrades = 0, retrigs = 0, bassTop = 0, black = false;
  const st = g.st;
  while (left > 0 && played < MAXSPINS) {
    left--; played++;
    const rs = rec ? [] : null;
    g.spin(S, { scat: true, first: played === 1, kind: 'free' }, rs);
    const before = tot;
    if (st.black) { tot = cap; path = 'bonusBlack'; black = true; }
    else { tot += st.pay; if (tot >= cap) { tot = cap; path = 'bonusCap'; } }
    if (g.bassLive && LADDER[g.bassIdx] > bassTop) bassTop = LADDER[g.bassIdx];
    let change = null, add = 0, lastCall = 0, upCollect = 0;
    if (!path) {
      const n = st.nsc;
      if (n >= 4 && S.next) {
        const from = S.venue; if (S.collect) { upCollect = g.bandSum() * S.nateX; tot += upCollect; }
        S = P.sets[S.next]; upgrades++; change = { from: VENUES[from], to: VENUES[S.venue] };
        if (from === 1) { for (let i = 0; i < C; i++) if (g.sym[i] === BAND) { g.fx[i] = 0; g.bv[i] = 0; g.sym[i] = 0; } }   // wristbands paid out, cleared
        if (!S.strobe) { g.lit.fill(0); g.wreel.fill(0); g.wpend.fill(0); }   // v7: a Strobe Beach upgrading to Warehouse carries nothing over (no-op on v6 math: those arrays are already empty)
        if (from === 2) { g.bassLive = false; g.bassIdx = 0; }
        if (S.bass) { g.bassLive = true; g.bassIdx = S.bassStart; }   // Warehouse: Bass starts at x3 (bassStart 2); Yacht at x2 (keeps lit cells and wild reels)
        if (S.venue === 3 && from !== 3) { g.lit.fill(0); g.wreel.fill(0); g.wpend.fill(0); }
      } else if (n >= 3) { left += S.retrig; add = S.retrig; retrigs++; }
      if (S.collect && S.lastCall && left === 0 && !change && st.nateCell < 0) { lastCall = g.bandSum() * S.nateX; tot += lastCall; }
      if (tot >= cap) { tot = cap; path = 'bonusCap'; }
      if (change && upCollect) change.collected = upCollect;
    }
    if (rec) { const sr = rs[0]; Object.assign(sr, { spin: played, spinsLeft: left, pay: floor2(tot) - floor2(before), total: floor2(tot), retrigger: add ? { add } : null, venueChange: change }); if (lastCall) sr.nate = { reel: null, row: null, collected: lastCall, x: S.nateX, lastCall: true }; rec.push(sr); }
    if (path) break;
  }
  let topUp = 0;
  if (bFloor > 0 && !path && tot - start < bFloor - 1e-9) {   // v6 bonusFloor: top up the bonus win to the floor (no roll changes)
    const before = tot; tot = start + bFloor; topUp = +(floor2(tot) - floor2(before)).toFixed(2);
    if (rec) rec.push({ kind: 'floor', venue: VENUES[S.venue], floor: bFloor, before: floor2(before), topUp, total: floor2(tot) });
  }
  let wr = 0; for (let r = 0; r < R; r++) wr += g.wreel[r] + g.wpend[r];   // v5: armed reels count (they won their roll)
  let nb = 0; for (let i = 0; i < C; i++) if (g.sym[i] === BAND) nb++;
  g.fx.fill(0); g.bv.fill(0); g.lit.fill(0); g.wreel.fill(0); g.wpend.fill(0); g.bassLive = false; g.bassIdx = 0;
  return { pay: tot, path, venue: S.venue, upgrades, retrigs, spins: played, bassTop, wildReels: wr, bands: nb, black, topUp };
}

// base / HYPE / VIP / BLACK spin, then the bonus a base or HYPE spin triggers
// out: { x, trig (venue triggered, 0 none), via, path, spin (base spin pay), mask (specials), step, encore, pre, extra, enc, bon, venue, upgrades, nsc }
function baseRound(g, P, S, kind, rec) {
  g.fx.fill(0); g.lit.fill(0); g.wreel.fill(0); g.wpend.fill(0); g.bassLive = false;
  const scat = S.kOn;
  let st, rerolls = 0;
  let floorRec = null;
  if (S.floorX > 0 && S.floorTopUp) {   // v6: one spin, topped up to floorX (no replay, so the specials shown are the specials drawn)
    st = g.spin(S, { scat, first: false, kind }, rec);
    if (!st.black && floor2(st.pay) < S.floorX) { const before = floor2(st.pay); st.pay = S.floorX;
      floorRec = { kind: 'floor', venue: VENUES[S.venue], floor: S.floorX, before, topUp: +(S.floorX - before).toFixed(2), total: S.floorX }; }
  } else if (S.floorX > 0) {   // v2 floor rule: replay the whole spin until it pays at least floorX (Black Card drawn on the first try only)
    for (;;) {
      const tmp = rec ? [] : null;
      st = g.spin(S, { scat, first: false, kind, noBlack: rerolls > 0 }, tmp);
      if (st.black || floor2(st.pay) >= S.floorX || rerolls + 1 >= S.floorTries) { if (rec) { tmp[tmp.length - 1].floor = { x: S.floorX, rerolls }; for (const x of tmp) rec.push(x); } break; }
      rerolls++; g.fx.fill(0); g.lit.fill(0); g.wreel.fill(0); g.wpend.fill(0); g.bassLive = false;
    }
  } else st = g.spin(S, { scat, first: false, kind }, rec);
  const out = { x: 0, trig: 0, via: '', path: null, spin: st.pay, mask: st.mask, step: st.step, encore: st.encore, pre: st.pre, extra: st.extra, enc: st.enc, bon: 0, venue: 0, upgrades: 0, nsc: st.nsc };
  if (st.black) { out.x = P.cap; out.path = 'baseBlack'; out.spin = P.cap; if (rec) Object.assign(rec[rec.length - 1], { pay: P.cap, total: P.cap }); return out; }
  if (st.pay >= P.cap) { out.x = P.cap; out.path = 'baseCap'; if (rec) Object.assign(rec[rec.length - 1], { pay: P.cap, total: P.cap }); return out; }
  const n = scat ? st.nsc : 0, t = n >= 6 ? 4 : n >= 3 ? n - 2 : 0;
  if (rec) Object.assign(rec[rec.length - 1], { pay: floor2(st.pay), total: floor2(st.pay) }, t ? { trigger: VENUES[t], via: st.encore === 2 ? 'encore' : 'scatters' } : {});
  if (rec && floorRec) { Object.assign(rec[rec.length - 1], { pay: floorRec.before, total: floorRec.before }); rec.push(floorRec); }   // v6: the spin shows its own pay, the floor entry the top-up
  if (!t) { out.x = floor2(st.pay); return out; }
  out.trig = t; out.via = st.encore === 2 ? 'encore' : 'scat';
  const b = bonus(g, P, P.natural[t], st.pay, rec);
  out.x = floor2(b.pay); out.path = b.path; out.bon = b.pay - st.pay; out.venue = b.venue; out.upgrades = b.upgrades; out.b = b;
  return out;
}

function playRound(g, P, mode, rec) {
  if (mode === 'BASE') return baseRound(g, P, P.sets.base, 'base', rec);
  if (mode === 'HYPE') return baseRound(g, P, P.sets.hype, 'base', rec);
  if (mode === 'VIP') return baseRound(g, P, P.sets.vip, 'vip', rec);
  if (mode === 'BLACK') return baseRound(g, P, P.sets.black, 'blackCard', rec);
  let name, t, via = 'buy';
  if (mode === 'GUEST') { const v = draw(g.rng, P.guest.cdf); name = P.guest.sets[v]; t = v + 1; via = 'guest'; if (rec) rec.push({ kind: 'envelope', venue: VENUES[t] }); }
  else { t = { BEACH: 1, WAREHOUSE: 2, VOLTA: 3 }[mode]; if (!t) throw new Error('unknown mode ' + mode); name = P.buy[mode]; if (rec) rec.push({ kind: 'buy', venue: VENUES[t] }); }
  const b = bonus(g, P, name, 0, rec);
  return { x: floor2(b.pay), trig: t, via, path: b.path, spin: 0, mask: 0, step: 0, encore: 0, pre: 0, extra: 0, enc: 0, bon: b.pay, venue: b.venue, upgrades: b.upgrades, b };
}

// fingerprint of the math (the same json always gives the same hash)
function mathHash(doc) { return require('crypto').createHash('sha256').update(JSON.stringify({ cfg: doc.cfg, cal: doc.cal })).digest('hex').slice(0, 16); }

module.exports = { Game, prepare, playRound, baseRound, bonus, makeRng, draw, cdfOf, mathHash, floor2, grid,
  R, H, C, NP, WILD, SCAT, BAND, NATE, NAMES, LADDER, VENUES, SPECIALS, MODES };
