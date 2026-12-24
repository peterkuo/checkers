#!/usr/bin/env node
'use strict';

// Gate 1 (Independent 2D-Array Reference Model Differential Test - 2,000 games),
// Gate 2 (Property-Based Invariants & 180-deg Rotation Symmetry),
// Gate 3 (AI Tactical Regression Suite).

import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
globalThis.CheckersEngine = E;
const AI = require('../ai.js');

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Completely Independent 8x8 2D-Array Reference Model (Zero shared bitboard code) ---
function refInitialBoard() {
  const g = Array.from({ length: 8 }, () => new Array(8).fill(null));
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 !== 1) continue;
      if (r < 3) g[r][c] = 'b';
      else if (r > 4) g[r][c] = 'w';
    }
  }
  return { grid: g, turn: 'b', noProgress: 0 };
}

function refRcToPdn(r, c) {
  return r * 4 + Math.floor(c / 2) + 1;
}

function refGenerateMoves(ref) {
  const g = ref.grid;
  const turn = ref.turn;
  const ownSet = turn === 'b' ? new Set(['b', 'B']) : new Set(['w', 'W']);
  const oppSet = turn === 'b' ? new Set(['w', 'W']) : new Set(['b', 'B']);
  const promoRow = turn === 'b' ? 7 : 0;

  const captures = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = g[r][c];
      if (!ownSet.has(p)) continue;
      const isKing = p === 'B' || p === 'W';
      const dirs = isKing ? [[1, -1], [1, 1], [-1, -1], [-1, 1]] : (turn === 'b' ? [[1, -1], [1, 1]] : [[-1, -1], [-1, 1]]);

      const dfs = (cr, cc, path, jumped) => {
        let found = false;
        for (const [dr, dc] of dirs) {
          const mr = cr + dr, mc = cc + dc;
          const tr = cr + 2 * dr, tc = cc + 2 * dc;
          if (tr < 0 || tr >= 8 || tc < 0 || tc >= 8) continue;
          const midKey = `${mr},${mc}`;
          if (!oppSet.has(g[mr][mc]) || jumped.has(midKey)) continue;
          const targetCell = (tr === r && tc === c) ? null : g[tr][tc];
          if (targetCell !== null) continue;

          found = true;
          const nextPath = path.concat(refRcToPdn(tr, tc));
          const nextJumped = new Set(jumped);
          nextJumped.add(midKey);

          // Crowning ends turn immediately
          if (!isKing && tr === promoRow) {
            captures.push({ path: nextPath, jumped: nextJumped, promote: true, from: [r, c], to: [tr, tc] });
          } else {
            dfs(tr, tc, nextPath, nextJumped);
          }
        }
        if (!found && jumped.size > 0) {
          captures.push({ path, jumped, promote: false, from: [r, c], to: [cr, cc] });
        }
      };
      dfs(r, c, [refRcToPdn(r, c)], new Set());
    }
  }
  if (captures.length > 0) return captures;

  const quiet = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = g[r][c];
      if (!ownSet.has(p)) continue;
      const isKing = p === 'B' || p === 'W';
      const dirs = isKing ? [[1, -1], [1, 1], [-1, -1], [-1, 1]] : (turn === 'b' ? [[1, -1], [1, 1]] : [[-1, -1], [-1, 1]]);
      for (const [dr, dc] of dirs) {
        const tr = r + dr, tc = c + dc;
        if (tr < 0 || tr >= 8 || tc < 0 || tc >= 8) continue;
        if (g[tr][tc] === null) {
          quiet.push({
            path: [refRcToPdn(r, c), refRcToPdn(tr, tc)],
            jumped: new Set(),
            promote: !isKing && tr === promoRow,
            from: [r, c],
            to: [tr, tc]
          });
        }
      }
    }
  }
  return quiet;
}

function refApplyMove(ref, mv) {
  const ng = ref.grid.map(row => row.slice());
  const [fr, fc] = mv.from;
  const [tr, tc] = mv.to;
  const piece = ng[fr][fc];
  const wasKing = piece === 'B' || piece === 'W';
  ng[fr][fc] = null;
  for (const key of mv.jumped) {
    const [mr, mc] = key.split(',').map(Number);
    ng[mr][mc] = null;
  }
  ng[tr][tc] = mv.promote ? piece.toUpperCase() : piece;
  const progress = mv.jumped.size > 0 || !wasKing;
  return {
    grid: ng,
    turn: ref.turn === 'b' ? 'w' : 'b',
    noProgress: progress ? 0 : ref.noProgress + 1
  };
}

function refMoveStr(mv) {
  return mv.path.join(mv.jumped.size > 0 ? 'x' : '-');
}

function assertBoardEqual(st, ref, ctx) {
  assert.equal(st.turn, ref.turn, `Turn mismatch ${ctx}`);
  assert.equal(st.noProgress, ref.noProgress, `noProgress mismatch ${ctx}`);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 !== 1) continue;
      const sq = E.RC_TO_SQ[r][c];
      assert.equal(E.pieceAt(st, sq), ref.grid[r][c], `Square ${sq + 1} mismatch ${ctx}`);
    }
  }
}

// === GATE 1: 2,000-Game Differential Test ===
console.log('=== Gate 1: Independent Reference Model Differential Test (2,000 games) ===');
const rng = makeRng(20261225);
let totalPlies = 0;
let totalCaptures = 0;
let totalMultiJumps = 0;
let totalPromotions = 0;
let totalFortyDraws = 0;

for (let g = 0; g < 2000; g++) {
  let st = E.createInitialState();
  let ref = refInitialBoard();
  for (let ply = 0; ply < 160; ply++) {
    assertBoardEqual(st, ref, `g=${g} ply=${ply}`);
    const eMoves = E.generateLegalMoves(st);
    const rMoves = refGenerateMoves(ref);
    const eKeys = eMoves.map(E.moveToPDN).sort();
    const rKeys = rMoves.map(refMoveStr).sort();
    assert.deepEqual(eKeys, rKeys, `Legal moves mismatch g=${g} ply=${ply} FEN=${E.toFEN(st)}`);
    if (eMoves.length === 0) break;
    if (st.noProgress >= 80) { totalFortyDraws++; break; }

    const pickIdx = Math.floor(rng() * eMoves.length);
    const chosenStr = eKeys[pickIdx];
    const em = eMoves.find(m => E.moveToPDN(m) === chosenStr);
    const rm = rMoves.find(m => refMoveStr(m) === chosenStr);
    if (em.captures.length > 0) totalCaptures++;
    if (em.captures.length >= 2) totalMultiJumps++;
    if (em.promote) totalPromotions++;

    st = E.applyMove(st, em);
    ref = refApplyMove(ref, rm);
    totalPlies++;
  }
}
console.log(`PASS: 2,000 games, ${totalPlies} plies, ${totalCaptures} captures, ${totalMultiJumps} multi-jumps, ${totalPromotions} promotions, ${totalFortyDraws} 40-move draws.`);

// === GATE 2: Property-Based Invariants & 180-deg Rotation Symmetry ===
console.log('\n=== Gate 2: Property-Based Invariants & Rotation Symmetry ===');
let symChecks = 0;
for (let g = 0; g < 100; g++) {
  let st = E.createInitialState();
  const history = [st];
  const moves = [];
  for (let ply = 0; ply < 40; ply++) {
    // Disjoint bitboards
    assert.equal((st.b & st.w) >>> 0, 0, 'b & w must be disjoint');
    assert.equal((st.k & ~(st.b | st.w)) >>> 0, 0, 'kings must be subset of pieces');

    // FEN round-trip
    const fen = E.toFEN(st);
    const parsed = E.fromFEN(fen);
    assert.equal(parsed.b, st.b);
    assert.equal(parsed.w, st.w);
    assert.equal(parsed.k, st.k);
    assert.equal(parsed.turn, st.turn);

    // 180-deg rotation symmetry: rotate180(rotate180(s)) == s AND legal move counts match!
    const rot = E.rotate180(st);
    const rot2 = E.rotate180(rot);
    assert.equal(rot2.b, st.b);
    assert.equal(rot2.w, st.w);
    assert.equal(rot2.k, st.k);
    assert.equal(rot2.turn, st.turn);

    const m1 = E.generateLegalMoves(st);
    const m2 = E.generateLegalMoves(rot);
    assert.equal(m1.length, m2.length, `Rotation move count mismatch at ${fen}`);
    symChecks++;

    if (m1.length === 0) break;
    const mv = m1[Math.floor(rng() * m1.length)];
    const prevTotal = E.popcount(st.b) + E.popcount(st.w);
    const next = E.applyMove(st, mv);
    const nextTotal = E.popcount(next.b) + E.popcount(next.w);
    assert.equal(prevTotal - nextTotal, mv.captures.length, 'Piece conservation invariant');

    moves.push(mv);
    history.push(next);
    st = next;
  }

  // PDN export/import round-trip
  const pdn = E.exportPDN(history[0], moves);
  const imp = E.importPDNOrFEN(pdn);
  assert.ok(imp, 'PDN import must succeed');
  assert.equal(imp.moves.length, moves.length);
  let cur = imp.startState;
  for (const m of imp.moves) cur = E.applyMove(cur, m);
  assert.equal(E.posKey(cur), E.posKey(history[history.length - 1]), 'PDN round-trip final state');
}

// Explicit rule check: crowning a man MUST end turn even if a backward king jump would exist
{
  // Black man on 25 (row 6, col 1), White men on 26 (row 6, col 3)? Better:
  // Black man on 22 (5,2), White man on 26 (6,3) -> jump to 31 (7,4) [crowns!],
  // White man on 27 (6,5) with empty 24 (5,6) -> if crowned mid-turn, would jump 31->24, MUST NOT!
  const st = E.fromFEN('B:W26,27:B22');
  const mvs = E.generateLegalMoves(st);
  assert.equal(mvs.length, 1);
  assert.equal(E.moveToPDN(mvs[0]), '22x31');
  assert.equal(mvs[0].promote, true);
  assert.equal(mvs[0].captures.length, 1);
}
console.log(`PASS: ${symChecks} rotation-symmetry & bitboard invariants + PDN/FEN round-trips + crowning-ends-turn verified.`);

// === GATE 3: AI Tactical Regression ===
console.log('\n=== Gate 3: AI Tactical Regression ===');
const REGRESSION = [
  { name: 'immediate_last_capture', fen: 'B:W18:B14,K22', expectWin: true },
  { name: 'double_jump_to_win', fen: 'B:W15,23:B10,11', expectWin: true },
  { name: 'trap_last_man', fen: 'B:W28:B19,20', expectWin: true },
  { name: 'white_king_cleanup', fen: 'W:WK18,22:B14', expectWin: true },
  { name: 'endgame_2k_vs_1k_eval', fen: 'B:WK32:BK18,K22', expectPositive: true },
  { name: 'defend_immediate_loss', fen: 'B:W22,26:B18,10', checkSafe: true }
];
for (const tc of REGRESSION) {
  const st = E.fromFEN(tc.fen);
  const mv = AI.chooseMove(st, 6);
  assert.ok(mv, `${tc.name}: AI must return a move`);
  const next = E.applyMove(st, mv);
  if (tc.expectWin) {
    assert.equal(E.generateLegalMoves(next).length, 0, `${tc.name}: expected immediate win`);
  }
  if (tc.expectPositive) {
    const ev = AI.evaluatePosition(st, { profile: 'fast' });
    assert.ok(ev.score > 100, `${tc.name}: expected winning score, got ${ev.score}`);
  }
  if (tc.checkSafe) {
    const oppMoves = E.generateLegalMoves(next);
    assert.ok(!oppMoves.some(om => E.popcount(E.applyMove(next, om).b) === 0), `${tc.name}: must not allow instant loss`);
  }
}
console.log(`PASS: ${REGRESSION.length}/${REGRESSION.length} tactical regression cases passed.`);
