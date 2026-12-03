// AFTERHOURS prototype config. Swap the math in ONE line (files live in ./math, refresh them with: node tools/sync-math.js).
// v2 math uses the floorX rule, so it needs the v2 engine (it plays v1 files round for round the same):
//   window.AH_CONFIG = { math: 'math/afterhours-v2.json', engine: 'math/afterhours-engine-v2.js' };
// v2 (locked GATE 3, hash 44c14f156103127d): window.AH_CONFIG = { math: 'math/afterhours-v2.json', engine: 'math/afterhours-engine-v2.js' };
window.AH_CONFIG = { math: 'math/afterhours-v3.json', engine: 'math/afterhours-engine-v3.js' };  // v3 Salt Shaker rework (hash f144dbc99043adaa); the v3 engine plays v2 files the same
