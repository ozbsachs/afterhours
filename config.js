// AFTERHOURS prototype config. Swap the math in ONE line (files live in ./math, refresh them with: node tools/sync-math.js).
// v2 math uses the floorX rule, so it needs the v2 engine (it plays v1 files round for round the same):
//   window.AH_CONFIG = { math: 'math/afterhours-v2.json', engine: 'math/afterhours-engine-v2.js' };
// v2 (locked GATE 3, hash 44c14f156103127d): window.AH_CONFIG = { math: 'math/afterhours-v2.json', engine: 'math/afterhours-engine-v2.js' };
// v3 (live): // window.AH_CONFIG = { math: 'math/afterhours-v3.json', engine: 'math/afterhours-engine-v3.js' };  // v3 Salt Shaker rework (hash f144dbc99043adaa); the v3 engine plays v2 files the same
// v4 draft (dev only): window.AH_CONFIG = { math: 'math/afterhours-v4-draft.json', engine: 'math/afterhours-engine-v4.js' };
// v4 (12-09, hash 1d4221b7399651b9): window.AH_CONFIG = { math: 'math/afterhours-v4.json', engine: 'math/afterhours-engine-v4.js' };
// v5 (12-12): window.AH_CONFIG = { math: 'math/afterhours-v5.json', engine: 'math/afterhours-engine-v5.js' };  // VOLTA v5 (12-12, hash f7f837e430314e2f, 96.50% every mode; wild reel full on first drop, refill wilds 0.086, 1 in 3 roll kept)
// window.AH_CONFIG = { math: 'math/afterhours-v6b.json', engine: 'math/afterhours-engine-v6.js' };  // v6b (12-13, hash 1483b5137c733f54, 96.50% every mode; VOLTA floor 10x, spun-in Beach floor 20x, GUEST 30/50/20, VIP specials even, Spin/HYPE = v5)
// window.AH_CONFIG = { math: 'math/afterhours-v7.json', engine: 'math/afterhours-engine-v7.js' };  // v7 (12-14, hash 1331f718aed92008, Beach = Strobe with 1 wild reel)
window.AH_CONFIG = { math: 'math/afterhours-v7b.json', engine: 'math/afterhours-engine-v7.js' };  // v7b (12-15, hash 11aef44cc63e1bdc, Beach wild reel always arms, floor 15x)
