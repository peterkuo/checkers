#!/usr/bin/env node
'use strict';

// L1-L6 AI Level Stability Calibration for Checkers (English Draughts).
// Gates:
//   1. Adjacent ladder (L2vL1, L3vL2, L4vL3, L5vL4, L6vL5): score rate 65%-92%
//   2. Tactical blunder floor: L3-L6 immediate win / defense miss = 0%
//   3. Determinism & Eval agreement: L4-L6 100% identical across 5 runs; L6 agrees with evaluatePosition
//   4. Latency: L1-L5 P95 <= 400ms, L6 P95 <= 1000ms

import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
globalThis.CheckersEngine = E;
const AI = require('../ai.js');

const gamesArgIdx = process.argv.indexOf('--games');
const GAMES_PER_PAIR = gamesArgIdx >= 0 ? Math.max(10, Number(process.argv[gamesArgIdx + 1]) || 36) : 36;

// Deterministic PRNG (Mulberry32)
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 18 diverse balanced 3-move openings (color-swapped = 36 games per pair)
const OPENING_STATES = E.THREE_MOVE_BALLOTS.map((_, idx) => E.createThreeMoveState(idx).state);

function playMatch(startState, lvBlack, lvWhite, seed, latencies) {
  const rng = makeRng(seed);
  let st = E.cloneState(startState);
  const posCounts = new Map();
  posCounts.set(E.posKey(st), 1);

  for (let ply = 0; ply < 180; ply++) {
    const gs = E.getGameStatus(st, posCounts);
    if (gs.over) {
      if (gs.winner === E.BLACK) return 1;
      if (gs.winner === E.WHITE) return 0;
      return 0.5;
    }
    const lv = st.turn === E.BLACK ? lvBlack : lvWhite;
    const t0 = performance.now();
    const mv = AI.chooseMove(st, lv, { rng });
    const dt = performance.now() - t0;
    if (latencies[lv]) latencies[lv].push(dt);
    if (!mv) return st.turn === E.BLACK ? 0 : 1;
    st = E.applyMove(st, mv);
    const k = E.posKey(st);
    posCounts.set(k, (posCounts.get(k) || 0) + 1);
  }
  // Adjudicate by material if hitting 180-ply cap
  const sc = AI.evaluate(st.b, st.w, st.k, true);
  if (sc >= 160) return 1;
  if (sc <= -160) return 0;
  return 0.5;
}

// 1. Adjacent Ladder
const pairs = [[2, 1], [3, 2], [4, 3], [5, 4], [6, 5]];
const latencies = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
let ladderPass = true;

console.log(`=== 1. Adjacent Ladder (${GAMES_PER_PAIR} games/pair, color-swapped) ===`);
for (const [hi, lo] of pairs) {
  AI.clearTT();
  let hiPts = 0, wins = 0, draws = 0, losses = 0;
  for (let g = 0; g < GAMES_PER_PAIR; g++) {
    const startSt = OPENING_STATES[g % OPENING_STATES.length];
    const hiIsBlack = (g % 2) === 0;
    const resB = playMatch(startSt, hiIsBlack ? hi : lo, hiIsBlack ? lo : hi, 1000 * hi + 100 * lo + g + 1, latencies);
    const hiRes = hiIsBlack ? resB : (1 - resB);
    hiPts += hiRes;
    if (hiRes === 1) wins++;
    else if (hiRes === 0.5) draws++;
    else losses++;
  }
  const pct = (hiPts / GAMES_PER_PAIR) * 100;
  const ok = pct >= 65 && pct <= 92;
  if (!ok) ladderPass = false;
  console.log(`L${hi} vs L${lo}: ${pct.toFixed(1)}% (W:${wins} D:${draws} L:${losses}) ${ok ? 'PASS' : 'FAIL'}`);
}

// 2. Tactical Blunder Floor (Immediate win & immediate loss prevention)
const TACTICS = [
  { name: 'win1_trap_man', fen: 'B:W28:B19,20', check: (st, m) => E.generateLegalMoves(E.applyMove(st, m)).length === 0 },
  { name: 'win1_last_cap', fen: 'B:W18:B14,K22', check: (st, m) => E.popcount(E.applyMove(st, m).w) === 0 },
  { name: 'win1_multi_cap', fen: 'B:W15,23:B10,11', check: (st, m) => E.popcount(E.applyMove(st, m).w) === 0 },
  { name: 'def1_save_piece', fen: 'B:W22,26:B18,10', check: (st, m) => {
    const next = E.applyMove(st, m);
    const oppMoves = E.generateLegalMoves(next);
    return !oppMoves.some(om => E.popcount(E.applyMove(next, om).b) === 0);
  }},
  { name: 'win1_white_king', fen: 'W:WK18,22:B14', check: (st, m) => E.popcount(E.applyMove(st, m).b) === 0 },
  { name: 'def1_avoid_trap', fen: 'B:W27,K23:BK32', check: (st, m) => E.generateLegalMoves(E.applyMove(st, m)).length > 0 }
];

console.log('\n=== 2. Tactical Blunder Floor (L3-L6 target: 0% miss) ===');
let tacticalPass = true;
for (let lv = 1; lv <= 6; lv++) {
  let misses = 0;
  for (const tc of TACTICS) {
    const st = E.fromFEN(tc.fen);
    const mv = AI.chooseMove(st, lv, { rng: makeRng(42 + lv) });
    if (!mv || !tc.check(st, mv)) misses++;
  }
  const ok = lv < 3 ? true : misses === 0;
  if (!ok) tacticalPass = false;
  console.log(`L${lv}: ${TACTICS.length - misses}/${TACTICS.length} (misses=${misses}) ${ok ? 'PASS' : 'FAIL'}`);
}

// 3. Determinism & Eval Agreement
console.log('\n=== 3. Determinism (L4-L6 x 5 runs) & L6-Eval Agreement ===');
const DET_POSITIONS = [
  E.createInitialState(),
  OPENING_STATES[0],
  OPENING_STATES[3],
  E.fromFEN('B:W18,22,25,26,31:B9,10,14,15'),
  E.fromFEN('B:W28,K32:BK18,K22'),
  E.fromFEN('W:W21,22,26,27,30:B6,10,11,14,15')
];
let detPass = true;
for (const lv of [4, 5, 6]) {
  let mismatches = 0;
  for (const st of DET_POSITIONS) {
    AI.clearTT();
    const first = E.moveToPDN(AI.chooseMove(st, lv));
    for (let r = 0; r < 4; r++) {
      AI.clearTT();
      const again = E.moveToPDN(AI.chooseMove(st, lv));
      if (again !== first) mismatches++;
    }
  }
  if (mismatches > 0) detPass = false;
  console.log(`L${lv} determinism: ${mismatches === 0 ? '100% PASS' : `FAIL (${mismatches} diffs)`}`);
}

// Check opponentLevel monotonic win-rate behavior
const evalSt = E.createInitialState();
const evL1 = AI.evaluatePosition(evalSt, { profile: 'fast', opponentLevel: 1 });
const evL6 = AI.evaluatePosition(evalSt, { profile: 'fast', opponentLevel: 6 });
const oppModelPass = evL1.winPct > evL6.winPct && evL1.winPct >= 80 && evL6.winPct >= 40 && evL6.winPct <= 60;
console.log(`opponentLevel winPct: vs L1 = ${evL1.winPct}%, vs L6 = ${evL6.winPct}% ${oppModelPass ? 'PASS' : 'FAIL'}`);

// 4. Latency
console.log('\n=== 4. Latency (L1-L5 P95 <= 400ms, L6 P95 <= 1000ms) ===');
let latencyPass = true;
for (let lv = 1; lv <= 6; lv++) {
  const arr = latencies[lv].slice().sort((a, b) => a - b);
  const avg = arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
  const p95 = arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * 0.95))] : 0;
  const cap = lv === 6 ? 1000 : 400;
  const ok = p95 <= cap;
  if (!ok) latencyPass = false;
  console.log(`L${lv}: avg=${avg.toFixed(1)}ms, P95=${p95.toFixed(1)}ms (limit ${cap}ms, n=${arr.length}) ${ok ? 'PASS' : 'FAIL'}`);
}

const allOk = ladderPass && tacticalPass && detPass && oppModelPass && latencyPass;
console.log('\nOVERALL CALIBRATION:', allOk ? 'ALL PASS' : 'NEEDS TUNING');
process.exit(allOk ? 0 : 1);
