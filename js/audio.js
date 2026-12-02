// AFTERHOURS sound (prototype). Classic script: exposes window.AHAudio (and window.__ahAudio for tests).
// Pattern from HUBRIS (hubris-fe-sound/src/js/audio.js): one Sound switch over music and effects (remembered), unlock on the
// first tap (iPhone: a silent buffer inside the tap), decode from an ArrayBuffer fetched from local files (never a blob: URL),
// two decodes at a time with the base track first, a synth stand-in for every cue until its file exists, and a log of every cue
// on window.__ahAudio.log whether or not it is heard (tests run with --mute-audio and read the log).
//
// Graph:  music track (file loop or synth) -> track gain (crossfades) -> low-pass BiquadFilter -> music gain (duck / cut) -> master
//         effects -> sfx bus -> master;  master -> compressor -> speakers.
// THE DROP (audio/MUSIC-BRIEF.md): idle filter 900 Hz. Tumble 1 opens to 2.5 kHz plus the hi-hat loop. Tumble 2 to 6 kHz plus a
// sweep. Tumble 3 a snare-roll riser and the music ducks 3 dB. Tumble 4: one beat of silence, then the full open track plus the
// impact plus an MC shout. It stays open for the rest of the spin, then eases back behind the filter over 2 bars.
//
// Files: audio/music/<venue>.mp3 and audio/sfx/<cue>.mp3, listed in audio/manifest.json (node tools/audio-manifest.js rebuilds it)
// so a missing file never 404s in the console. Cue names: audio/CUES.md.
'use strict';
(() => {
  const MASTER_VOL = 0.7, SFX_GAIN = 0.6, MUSIC_GAIN = 0.9, XF = 0.9;
  const KEY = 'afterhours.sound';
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} },
  };
  const FILTER = { idle: 900, hats: 2500, open1: 6000, full: 20000 };
  const DUCK3 = Math.pow(10, -3 / 20);   // 3 dB down
  // One track per venue. bpm from the brief; the rest shapes the synth stand-in (kick, bass, hats, a chord stab) so the filter trick is audible.
  // bass: semitones over root per 16th (null = rest); hat: velocity per 16th; clap: 16th steps; kick: 16th steps.
  const _ = null;
  const VENUES = {
    rooftop:   { bpm: 124, root: 55.0,  bassType: 'triangle', kick: [0, 4, 8, 12], clap: [4, 12], hat: [0, 0, .5, .25, 0, 0, .5, .25, 0, 0, .5, .25, 0, 0, .5, .4], bass: [_, _, 0, _, _, _, 12, _, _, _, 0, _, _, 3, 7, _], chord: [0, 3, 7, 10], chordType: 'triangle', chordAt: [6, 22] },
    beach:     { bpm: 122, root: 65.41, bassType: 'square',   kick: [0, 4, 8, 12], clap: [4, 12], hat: [.2, 0, .6, 0, .2, 0, .6, .3, .2, 0, .6, 0, .2, 0, .6, .3], bass: [_, _, 0, _, _, 7, _, 12, _, _, 0, _, 5, _, 7, _], chord: [12, 16, 19], chordType: 'sine', chordAt: [3, 7, 11, 19, 27] },
    warehouse: { bpm: 130, root: 43.65, bassType: 'sawtooth', kick: [0, 4, 8, 10, 12], clap: [4, 12], hat: [.3, .2, .6, .2, .3, .2, .6, .2, .3, .2, .6, .2, .3, .2, .6, .5], bass: [0, 0, 12, 0, 0, 13, 0, 12, 0, 0, 15, 0, 12, 0, 10, 12], acid: true, chord: [0, 6, 12], chordType: 'sawtooth', chordAt: [0, 16] },
    volta:     { bpm: 126, root: 49.0,  bassType: 'sawtooth', kick: [0, 4, 8, 12], clap: [4, 12], hat: [0, .2, .7, .2, 0, .2, .7, .2, 0, .2, .7, .2, 0, .2, .7, .2], bass: [_, _, 0, 0, _, _, 0, 12, _, _, 0, 0, _, 10, 12, _], chord: [0, 3, 7, 12], chordType: 'square', chordAt: [2, 10, 18, 26] },
    yacht:     { bpm: 128, root: 73.42, bassType: 'triangle', kick: [0, 4, 8, 12], clap: [4, 12], hat: [0, 0, .6, .2, 0, 0, .6, .2, 0, 0, .6, .2, 0, 0, .6, .2], bass: [_, _, 0, _, _, _, 0, _, _, _, -2, _, _, _, -4, _], chord: [0, 4, 7, 11, 14], chordType: 'sawtooth', chordAt: [0, 8, 16, 24], pad: true },
  };
  const VENUE_KEY = { Rooftop: 'rooftop', Beach: 'beach', Warehouse: 'warehouse', VOLTA: 'volta', Yacht: 'yacht' };
  // every effects cue (kebab case). audio/CUES.md lists what each one is and where the game fires it.
  const SFX = ['spin-start', 'reel-stop', 'reel-stop-last', 'tumble-pop', 'symbol-land', 'hi-hat-loop', 'sweep-riser', 'snare-roll-riser',
    'drop-impact', 'sub-boom', 'crowd-cheer', 'crowd-ohhh', 'air-horn', 'champagne-pop', 'glass-clink', 'neon-buzz-on', 'laser-zap',
    'bouncer-thump', 'salt-shaker-rattle', 'glowstick-crack', 'black-card-slap', 'vault-open', 'encore-hum', 'record-scratch',
    'vip-pass-chime', 'envelope-tear', 'wristband-snap', 'bass-level-up', 'strobe-click', 'yacht-horn', 'count-tick', 'count-end-slam',
    'sting-big', 'sting-mega', 'sting-epic', 'sting-legendary',
    'mc-drop', 'mc-lets-go', 'mc-afterhours', 'mc-big-win', 'mc-welcome-yacht', 'anticipation-riser', 'heartbeat'];
  const DROP_SHOUTS = ['mc-drop', 'mc-lets-go', 'mc-afterhours'];

  const A = {
    ctx: null, master: null, sfxBus: null, musicFilter: null, musicGain: null, noise: null,
    soundOn: store.get(KEY) !== '0', unlocked: false,
    src: {}, buf: {}, busy: {}, q: [], run: 0, have: new Set(),
    tracks: [], cur: null, want: 'rooftop', timer: null,
    dropState: { step: 0, live: false }, hatStop: null, shoutI: 0,
    log: [], fallbacks: {}, errors: [], VENUES, SFX,
  };
  window.AHAudio = A; window.__ahAudio = A;
  const now = () => Math.round(performance.now());
  function note(cue, arg) { A.log.push({ t: now(), cue, arg: arg === undefined ? null : arg }); if (A.log.length > 2000) A.log.shift(); }

  // ---------- files ----------
  function loadFiles(base = 'audio/') {
    fetch(base + 'manifest.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).catch(() => ({})).then(j => {
      const music = (j && j.music) || [], sfx = (j && j.sfx) || [];
      // base track first, short sounds next, bonus tracks last
      const order = [...music.filter(n => n === 'rooftop').map(n => 'music/' + n), ...sfx.map(n => 'sfx/' + n), ...music.filter(n => n !== 'rooftop').map(n => 'music/' + n)];
      for (const n of order) {
        A.have.add(n);
        fetch(base + n + '.mp3').then(r => r.ok ? r.arrayBuffer() : null).then(ab => { if (ab) { A.src[n] = ab; if (A.ctx) decode(n); } }).catch(() => {});
      }
    });
  }
  function decode(n) { if (A.buf[n] || A.busy[n] || !A.src[n]) return; if (!A.q.includes(n)) { if (n === 'music/rooftop') A.q.unshift(n); else A.q.push(n); } pump(); }
  function pump() {
    while (A.run < 2 && A.q.length) {
      const n = A.q.shift(); if (A.buf[n] || A.busy[n]) continue;
      A.run++; A.busy[n] = true;
      const ab = A.src[n].slice(0);
      new Promise((ok, no) => { const p = A.ctx.decodeAudioData(ab, ok, no); if (p && p.catch) p.catch(no); })
        .then(b => { A.buf[n] = b; if (n.startsWith('music/') && A.cur && A.cur.synth && 'music/' + A.cur.venue === n) { fadeOut(A.cur); A.cur = null; musicSync(); } })
        .catch(e => A.errors.push(n + ': ' + String(e && (e.message || e)).slice(0, 100)))
        .then(() => { A.busy[n] = false; A.run--; pump(); });
    }
  }

  // ---------- setup and unlock ----------
  function start() {
    if (A.ctx) { if (A.ctx.state !== 'running') A.ctx.resume().then(musicSync).catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      const c = A.ctx = new AC();
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4; comp.connect(c.destination);
      A.master = c.createGain(); A.master.gain.value = A.soundOn ? MASTER_VOL : 0; A.master.connect(comp);
      A.sfxBus = c.createGain(); A.sfxBus.gain.value = SFX_GAIN; A.sfxBus.connect(A.master);
      A.musicGain = c.createGain(); A.musicGain.gain.value = MUSIC_GAIN; A.musicGain.connect(A.master);
      A.musicFilter = c.createBiquadFilter(); A.musicFilter.type = 'lowpass'; A.musicFilter.Q.value = 0.9; A.musicFilter.frequency.value = FILTER.idle;
      A.musicFilter.connect(A.musicGain);
      const len = c.sampleRate | 0, nb = A.noise = c.createBuffer(1, len, c.sampleRate), d = nb.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // iPhone: a silent buffer started inside the tap unlocks output
      const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, c.sampleRate); s.connect(c.destination); s.start(0);
      if (c.state !== 'running') c.resume().then(musicSync).catch(() => {}); else musicSync();
      Object.keys(A.src).forEach(decode);
      A.timer = setInterval(schedule, 40);
    } catch (e) { A.ctx = null; A.errors.push('ctx: ' + (e && e.message)); }
  }
  function unlock() { if (A.unlocked && A.ctx && A.ctx.state === 'running') return; start(); if (!A.unlocked) { A.unlocked = true; note('unlock'); } }
  window.addEventListener('pointerup', unlock, true); window.addEventListener('keydown', unlock, true); window.addEventListener('touchend', unlock, true);
  document.addEventListener('visibilitychange', () => { if (!A.ctx) return; if (document.hidden) A.ctx.suspend().catch(() => {}); else A.ctx.resume().then(musicSync).catch(() => {}); });

  // ---------- the Sound switch ----------
  function ramp(p, v, s = 0.05) { if (!p || !A.ctx) return; const t = A.ctx.currentTime; p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(v, t + s); }
  function setSound(on) { A.soundOn = !!on; store.set(KEY, on ? '1' : '0'); ramp(A.master && A.master.gain, A.soundOn ? MASTER_VOL : 0, 0.15); musicSync(); note('sound', A.soundOn); }
  const ok = () => !!(A.ctx && A.ctx.state === 'running' && A.soundOn);

  // ---------- playing a file (false when the file is not in: the caller plays the synth) ----------
  function play(n, { rate = 1, vol = 1, at = 0, vary = false } = {}) {
    if (!ok()) return true;
    const b = A.buf['sfx/' + n]; if (!b) { A.fallbacks[n] = (A.fallbacks[n] || 0) + 1; return false; }
    if (vary) { rate *= 1 + (Math.random() - 0.5) * 0.06; vol *= 0.85 + Math.random() * 0.15; }
    const c = A.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g); g.connect(A.sfxBus); s.start(c.currentTime + at);
    s.onended = () => { try { s.disconnect(); g.disconnect(); } catch (e) {} };
    return { s, g };
  }
  // one cue: logged always, file if in, synth otherwise
  function fx(n, arg, opts) { note(n, arg); if (!ok()) return; if (!play(n, opts || {}) && SYN[n]) SYN[n](arg); }

  // ---------- synth building blocks ----------
  function tone(f, dur, { type = 'sine', vol = 0.2, at = 0, to = null, attack = 0.005, dest = null, t0 = null } = {}) {
    if (!A.ctx) return; const c = A.ctx, t = (t0 !== null ? t0 : c.currentTime) + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || A.sfxBus); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, { vol = 0.2, at = 0, type = 'bandpass', f = 1200, to = null, q = 1, dest = null, t0 = null, attack = 0 } = {}) {
    if (!A.ctx) return; const c = A.ctx, t = (t0 !== null ? t0 : c.currentTime) + at, s = c.createBufferSource(), g = c.createGain(), fl = c.createBiquadFilter();
    s.buffer = A.noise; s.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t); if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
    if (attack) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); } else g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(fl); fl.connect(g); g.connect(dest || A.sfxBus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  const semi = n => Math.pow(2, n / 12);
  // a rough "shout": two formant-ish saw blips (stand-in until the MC files exist)
  function shout(f, n = 2, gap = 0.16) { for (let i = 0; i < n; i++) { tone(f * (i ? 0.84 : 1), 0.18, { type: 'sawtooth', vol: 0.12, at: i * gap, to: f * 0.7, attack: 0.02 }); noise(0.14, { vol: 0.08, at: i * gap, f: 1400, q: 4 }); } }
  const SYN = {
    'spin-start': () => noise(0.35, { vol: 0.2, f: 500, to: 2600, q: 2 }),
    'reel-stop': () => { tone(150, 0.1, { type: 'triangle', vol: 0.25, to: 70 }); noise(0.04, { vol: 0.06, f: 3000 }); },
    'reel-stop-last': () => { tone(110, 0.16, { type: 'triangle', vol: 0.4, to: 50 }); noise(0.06, { vol: 0.1, f: 2500 }); },
    'tumble-pop': n => tone(520 * semi(Math.min(12, (n | 0) * 2)), 0.09, { type: 'square', vol: 0.06, to: 900 }),
    'symbol-land': () => tone(120, 0.08, { type: 'sine', vol: 0.2, to: 60 }),
    'hi-hat-loop': () => {},   // the synth hat layer is scheduled with the track (see schedule)
    'sweep-riser': () => noise(1.4, { vol: 0.14, f: 400, to: 7000, q: 3, attack: 0.6 }),
    'snare-roll-riser': () => { const b = 60 / bpm(); for (let i = 0; i < 16; i++) noise(0.05, { vol: 0.05 + i * 0.012, at: i < 8 ? i * b / 4 : 2 * b + (i - 8) * b / 8, f: 1800 + i * 120, q: 0.8 }); tone(200, b * 3, { type: 'sawtooth', vol: 0.03, to: 800, attack: b * 2 }); },
    'drop-impact': () => { noise(0.9, { vol: 0.5, type: 'lowpass', f: 5000, to: 200 }); tone(65, 0.5, { vol: 0.7, to: 35 }); },
    'sub-boom': () => tone(48, 1.4, { vol: 0.8, to: 28, attack: 0.01 }),
    'crowd-cheer': () => noise(1.6, { vol: 0.12, f: 1400, q: 0.5, attack: 0.25 }),
    'crowd-ohhh': () => { tone(220, 0.9, { type: 'sawtooth', vol: 0.05, to: 160, attack: 0.2 }); noise(0.9, { vol: 0.06, f: 600, q: 1, attack: 0.2 }); },
    'air-horn': () => [0, 0.22, 0.44].forEach(at => { tone(466, 0.2, { type: 'sawtooth', vol: 0.09, at }); tone(587, 0.2, { type: 'sawtooth', vol: 0.06, at }); }),
    'champagne-pop': () => { tone(900, 0.05, { type: 'square', vol: 0.15, to: 300 }); noise(0.6, { vol: 0.12, type: 'highpass', f: 5000, attack: 0.05 }); },
    'glass-clink': () => { tone(2600, 0.5, { type: 'sine', vol: 0.1 }); tone(3900, 0.4, { type: 'sine', vol: 0.05 }); },
    'neon-buzz-on': m => { const k = 1 + Math.min(1, (m || 1) / 100); noise(0.25, { vol: 0.08, f: 120 * k, q: 8 }); tone(110 * k, 0.3, { type: 'sawtooth', vol: 0.05 }); tone(880 * k, 0.25, { type: 'triangle', vol: 0.06, at: 0.08 }); },
    'laser-zap': () => tone(2400, 0.35, { type: 'sawtooth', vol: 0.1, to: 120 }),
    'bouncer-thump': () => { tone(70, 0.25, { vol: 0.6, to: 40 }); noise(0.08, { vol: 0.15, f: 800 }); tone(1800, 0.08, { type: 'square', vol: 0.04, at: 0.1 }); },
    'salt-shaker-rattle': () => { for (let i = 0; i < 8; i++) noise(0.03, { vol: 0.08, at: i * 0.045, type: 'highpass', f: 6000 }); },
    'glowstick-crack': () => { noise(0.05, { vol: 0.25, f: 3000, q: 2 }); tone(1200, 0.5, { type: 'sine', vol: 0.06, to: 2400, at: 0.05 }); },
    'black-card-slap': () => { noise(0.08, { vol: 0.4, f: 2000, q: 1 }); tone(90, 0.2, { vol: 0.5, to: 50 }); },
    'vault-open': () => { tone(60, 1.6, { type: 'sawtooth', vol: 0.08, to: 120, attack: 0.3 }); [523, 659, 784, 1047].forEach((f, i) => tone(f, 1.2, { type: 'triangle', vol: 0.06, at: 0.6 + i * 0.08 })); },
    'encore-hum': () => { tone(55, 1.4, { type: 'sawtooth', vol: 0.05, attack: 0.1 }); tone(110, 1.4, { type: 'sine', vol: 0.05 }); },
    'record-scratch': () => { noise(0.18, { vol: 0.2, f: 900, to: 3000, q: 3 }); noise(0.2, { vol: 0.2, at: 0.18, f: 3000, to: 600, q: 3 }); },
    'vip-pass-chime': n => { const k = semi(((n | 0) - 1) * 3); tone(880 * k, 0.6, { type: 'triangle', vol: 0.12 }); tone(1320 * k, 0.5, { type: 'sine', vol: 0.06, at: 0.04 }); },
    'envelope-tear': () => noise(0.4, { vol: 0.18, f: 2500, to: 5000, q: 1 }),
    'wristband-snap': () => { noise(0.04, { vol: 0.2, f: 3500, q: 2 }); tone(700, 0.1, { type: 'square', vol: 0.05 }); },
    'bass-level-up': () => { tone(55, 0.6, { vol: 0.7, to: 40 }); tone(110, 0.3, { type: 'sawtooth', vol: 0.05, to: 220 }); },
    'strobe-click': () => { noise(0.02, { vol: 0.2, type: 'highpass', f: 4000 }); tone(3000, 0.03, { type: 'square', vol: 0.04 }); },
    'yacht-horn': () => { tone(98, 1.2, { type: 'sawtooth', vol: 0.12, attack: 0.08 }); tone(147, 1.2, { type: 'sawtooth', vol: 0.06, attack: 0.08 }); },
    'count-tick': p => tone(1400 * (1 + Math.min(0.6, (+p || 0) * 0.6)), 0.03, { type: 'square', vol: 0.03 }),
    'count-end-slam': () => { tone(73, 0.6, { vol: 0.6, to: 40 }); noise(0.3, { vol: 0.2, f: 3000 }); },
    'sting-big': () => stab(1, 3), 'sting-mega': () => stab(semi(2), 4), 'sting-epic': () => stab(semi(4), 6), 'sting-legendary': () => stab(semi(7), 8),
    'mc-drop': () => shout(420, 2), 'mc-lets-go': () => shout(460, 2, 0.13), 'mc-afterhours': () => shout(400, 3, 0.15),
    'mc-big-win': () => shout(440, 2, 0.2), 'mc-welcome-yacht': () => shout(380, 4, 0.14),
    'anticipation-riser': k => { const r = semi(((k | 0) - 1) * 3); noise(0.9, { vol: 0.16, f: 500 * r, to: 6000 * r, q: 4, attack: 0.5 }); tone(220 * r, 0.9, { type: 'sawtooth', vol: 0.04, to: 440 * r, attack: 0.6 }); },
    'heartbeat': () => [0, 0.22, 0.75, 0.97].forEach((at, i) => tone(i % 2 ? 48 : 55, 0.16, { vol: 0.6, at, to: 34 })),
  };
  function stab(k, n) { const ch = [0, 4, 7, 12]; for (let i = 0; i < n; i++) ch.forEach(s => tone(262 * k * semi(s), 0.22, { type: 'sawtooth', vol: 0.035, at: i * 0.12 })); tone(65 * k, 0.8, { vol: 0.5, to: 40 }); }

  // ---------- music: one track per venue, crossfaded; synth stand-in until the file is in ----------
  const bpm = () => VENUES[(A.cur && A.cur.venue) || A.want || 'rooftop'].bpm;
  function fadeOut(tr) {
    if (!tr || tr.ending) return; tr.ending = true; const e = A.ctx.currentTime;
    tr.gain.gain.cancelScheduledValues(e); tr.gain.gain.setValueAtTime(tr.gain.gain.value, e); tr.gain.gain.linearRampToValueAtTime(0, e + XF);
    if (tr.src) tr.src.stop(e + XF + 0.05);
    setTimeout(() => { A.tracks = A.tracks.filter(t => t !== tr); try { tr.gain.disconnect(); } catch (er) {} }, (XF + 0.3) * 1000);
  }
  function musicSync() {
    if (!A.ctx || A.ctx.state !== 'running') return;
    const want = A.soundOn ? A.want : null;
    if (A.cur && A.cur.venue === want) return;
    const c = A.ctx, e = c.currentTime, had = !!A.cur;
    if (A.cur) { fadeOut(A.cur); A.cur = null; }
    if (!want) return;
    const tr = { venue: want, gain: c.createGain(), step: 0, next: e + 0.06, synth: false };
    tr.gain.gain.setValueAtTime(0, e); tr.gain.gain.linearRampToValueAtTime(1, e + (had ? XF : 1.2)); tr.gain.connect(A.musicFilter);
    const b = A.buf['music/' + want];
    if (b) { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(tr.gain); s.start(e); tr.src = s; }
    else { tr.synth = true; A.fallbacks['music/' + want] = (A.fallbacks['music/' + want] || 0) + 1; }
    A.tracks.push(tr); A.cur = tr;
  }
  function music(venue) { const v = VENUE_KEY[venue] || venue; if (!VENUES[v] || A.want === v) return; A.want = v; note('music', v); musicSync(); }
  // the synth scheduler: 16th steps a quarter second ahead, into each live synth track (and the hat layer onto the sfx bus)
  function schedule() {
    if (!ok()) return; const c = A.ctx;
    for (const tr of A.tracks) {
      if (!tr.synth) continue;
      const V = VENUES[tr.venue], sx = 60 / V.bpm / 4;
      if (tr.next < c.currentTime - 0.2) tr.next = c.currentTime + 0.02;   // after a suspend: catch up, do not burst
      while (tr.next < c.currentTime + 0.25) { voice(tr, V, tr.step, tr.next, sx); tr.next += sx; tr.step = (tr.step + 1) % 32; }
    }
    // tumble 1 on: the hi-hat loop layer (sfx bus, unfiltered, on the current track's grid) while its file is not in
    if (A.hatSynth) {
      const sx = 60 / bpm() / 4;
      if (!A.hatNext || A.hatNext < c.currentTime - 0.2) { A.hatNext = c.currentTime + 0.02; A.hatI = 0; }
      while (A.hatNext < c.currentTime + 0.25) { noise(0.035, { vol: A.hatI % 2 ? 0.06 : 0.11, type: 'highpass', f: 9000, t0: A.hatNext }); A.hatNext += sx; A.hatI++; }
    } else A.hatNext = 0;
  }
  function voice(tr, V, s, t, sx) {
    const d = tr.gain, s16 = s % 16;
    if (V.kick.includes(s16)) { tone(150, 0.28, { vol: 0.9, to: 42, t0: t, dest: d }); }
    if (V.clap.includes(s16)) noise(0.16, { vol: 0.28, f: 1600, q: 1.2, t0: t, dest: d });
    const hv = V.hat[s16]; if (hv) noise(0.045, { vol: 0.16 * hv, type: 'highpass', f: 7500, t0: t + (s16 % 2 ? sx * 0.1 : 0), dest: d });
    const bn = V.bass[s16];
    if (bn !== null && bn !== undefined) {
      const f = V.root * semi(bn) * 2;
      if (V.acid) { const o = A.ctx.createOscillator(), g = A.ctx.createGain(), fl = A.ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; fl.type = 'lowpass'; fl.Q.value = 12;
        fl.frequency.setValueAtTime(2400, t); fl.frequency.exponentialRampToValueAtTime(220, t + sx * 0.9); g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.0001, t + sx * 0.95);
        o.connect(fl); fl.connect(g); g.connect(d); o.start(t); o.stop(t + sx); }
      else tone(f, sx * 1.6, { type: V.bassType, vol: 0.22, t0: t, dest: d });
    }
    if (V.chordAt.includes(s)) V.chord.forEach(n => tone(V.root * 4 * semi(n), V.pad ? sx * 7 : sx * 1.5, { type: V.chordType, vol: V.pad ? 0.025 : 0.04, t0: t, dest: d, attack: V.pad ? 0.08 : 0.005 }));
  }

  // ---------- THE DROP chain ----------
  function filterTo(f, sec, exp = true) {
    if (!A.musicFilter) return; const p = A.musicFilter.frequency, t = A.ctx.currentTime;
    p.cancelScheduledValues(t); p.setValueAtTime(p.value, t);
    if (sec <= 0) p.setValueAtTime(f, t); else if (exp) p.exponentialRampToValueAtTime(f, t + sec); else p.linearRampToValueAtTime(f, t + sec);
  }
  function gainTo(v, sec) { if (A.musicGain) ramp(A.musicGain.gain, v * MUSIC_GAIN, Math.max(0.005, sec)); }
  function hats(on) {
    if (on) {
      if (A.hatStop || A.hatSynth) return; note('hi-hat-loop', 'start');
      const b = A.buf['sfx/hi-hat-loop'];
      if (b && ok()) { const c = A.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0.8; s.connect(g); g.connect(A.sfxBus); s.start();
        A.hatStop = () => { const e = c.currentTime; g.gain.setValueAtTime(g.gain.value, e); g.gain.linearRampToValueAtTime(0, e + 0.15); s.stop(e + 0.2); }; }
      else { A.fallbacks['hi-hat-loop'] = (A.fallbacks['hi-hat-loop'] || 0) + 1; A.hatSynth = true; }
    } else {
      if (!A.hatStop && !A.hatSynth) return; note('hi-hat-loop', 'stop');
      if (A.hatStop) A.hatStop(); A.hatStop = null; A.hatSynth = false;
    }
  }
  // a new spin: a clean meter (the ease from the last drop may still be running; the next tumble picks up from where it is)
  function spinStart() { A.dropState = { step: 0, live: false }; fx('spin-start', null, { vary: true }); }
  // tumble step n (1..3) in the current spin. Step 4 is drop().
  function step(n) {
    const D = A.dropState; if (D.live || n <= D.step) return; D.step = n;
    note('drop-step', n);
    if (!A.ctx) return;
    if (n === 1) { note('filter', FILTER.hats); filterTo(FILTER.hats, 0.35); hats(true); }
    else if (n === 2) { note('filter', FILTER.open1); filterTo(FILTER.open1, 0.35); fx('sweep-riser'); }
    else if (n === 3) { fx('snare-roll-riser'); note('duck', -3); gainTo(DUCK3, 0.08); }
  }
  // tumble 4: hard cut, one beat of silence (gap seconds, the game waits the same), then the full open track, impact and MC shout
  function drop(gap, value) {
    const D = A.dropState; D.step = 4; D.live = true;
    if (gap === undefined) gap = 60 / bpm();
    note('drop-cut', { gap: +gap.toFixed(3), value });
    if (A.ctx) gainTo(0, 0.01);
    hats(false);
    clearTimeout(A.slamT);
    A.slamT = setTimeout(() => {
      note('drop-slam', value);
      if (A.ctx) { filterTo(FILTER.full, 0, false); note('filter', FILTER.full); gainTo(1, 0.015); }
      fx('drop-impact'); fx('sub-boom');
      const sh = DROP_SHOUTS[A.shoutI++ % DROP_SHOUTS.length]; fx(sh, 'drop');
      fx('crowd-cheer', null, { vol: 0.6 });
    }, Math.max(0, gap * 1000));
  }
  // the spin is over: after a drop, ease back behind the filter over 2 bars; a build that never dropped closes faster
  function spinEnd() {
    const D = A.dropState; if (!D.step) return;
    const bar = 4 * 60 / bpm(), sec = D.live ? 2 * bar : 0.6;
    note('drop-ease', { sec: +sec.toFixed(2), dropped: D.live });
    hats(false);
    if (A.ctx) { filterTo(FILTER.idle, sec); gainTo(1, D.live ? 0.05 : 0.3); }
    A.dropState = { step: 0, live: false };
  }
  // a big moment pushes the music down so the stinger owns the room (does not touch the drop chain's filter)
  function duck(sec, lo = 0.25) {
    if (!A.musicGain || !A.ctx) return; const t = A.ctx.currentTime, g = A.musicGain.gain, L = MUSIC_GAIN;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(L * lo, t + 0.08); g.setValueAtTime(L * lo, t + sec); g.linearRampToValueAtTime(L, t + sec + 0.8);
  }

  // ---------- composite moments the game calls ----------
  let lastTick = 0;
  function cue(n, arg, opts) {
    if (n === 'count-tick') { const t = performance.now(); if (t - lastTick < 60) return; lastTick = t; }
    fx(n, arg, opts);
  }
  function scatter(n) { fx('vip-pass-chime', n, { rate: semi(((n | 0) - 1) * 3), vol: 0.9 }); }
  function trigger(n) { note('trigger', n); fx('air-horn'); fx('crowd-cheer'); fx('mc-lets-go', 'trigger'); duck(2.2, 0.3); }
  function bonusIntro(venue) {
    note('bonus-intro', venue); music(venue);
    fx('neon-buzz-on'); fx('crowd-cheer');
    if (venue === 'Yacht') { fx('yacht-horn'); fx('mc-welcome-yacht', 'intro'); } else fx('mc-afterhours', 'intro');
  }
  function retrigger(add) { note('retrigger', add); fx('vip-pass-chime', 6, { rate: semi(15) }); fx('air-horn'); }
  function upgrade(to) { note('upgrade', to); fx('record-scratch'); fx('crowd-cheer'); if (to === 'Yacht') fx('yacht-horn'); music(to); }
  function bonusExit() { note('bonus-exit'); music('Rooftop'); }
  function tier(name) {   // BIG / MEGA / EPIC / LEGENDARY / MAX
    const n = { BIG: 'sting-big', MEGA: 'sting-mega', EPIC: 'sting-epic', LEGENDARY: 'sting-legendary', MAX: 'sting-legendary' }[name] || 'sting-big';
    note('tier', name); fx(n); fx('mc-big-win', name); fx('crowd-cheer');
    if (name !== 'BIG') fx('air-horn'); if (name === 'MAX') { fx('champagne-pop'); fx('glass-clink'); }
    duck({ BIG: 2.4, MEGA: 3, EPIC: 3.6, LEGENDARY: 4.2, MAX: 5 }[name] || 2.4, 0.2);
  }
  // anticipation: 2 VIP PASSES are down and reel k (1, 2, ...) of the remaining ones is spinning slow. Riser climbs per reel, a heartbeat under the last.
  function tease(k, last) { note('tease', { k, last: !!last }); fx('anticipation-riser', k, { rate: semi(((k | 0) - 1) * 2) }); if (last) fx('heartbeat'); if (k === 1) duck(0.8 * k + 1.2, 0.45); }
  function teaseEnd(final) { note('tease-end', !!final); }
  function blackCard() { note('black-card'); fx('black-card-slap'); fx('vault-open'); fx('air-horn'); fx('crowd-cheer'); duck(3, 0.2); }

  Object.assign(A, { setSound, cue, scatter, trigger, bonusIntro, retrigger, upgrade, bonusExit, tier, blackCard, spinStart, step, drop, spinEnd, music, duck, bpm, start, tease, teaseEnd });
  loadFiles();
})();
