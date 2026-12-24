#!/usr/bin/env node
'use strict';

// Gate 4: Isolated Environment Targeted Mutation Testing (12 P0/P1 Mutants -> 100% KILLED).
// Never modifies live engine.js; evaluates each mutant inside a fresh VM context.

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../engine.js', import.meta.url), 'utf8');

function loadEngine(code) {
  const sandbox = { module: { exports: {} }, exports: {}, console };
  runInNewContext(code, sandbox);
  return sandbox.module.exports;
}

// Comprehensive mutant-killing test suite
function runSuite(E) {
  // 1. Forced capture enforcement
  {
    const st = E.fromFEN('B:W15:B10,11');
    const mvs = E.generateLegalMoves(st);
    assert.ok(mvs.length > 0 && mvs.every(m => m.captures.length > 0), 'Must enforce forced capture');
  }
  // 2. Mandatory multi-jump
  {
    const st = E.fromFEN('B:W15,23:B10');
    const mvs = E.generateLegalMoves(st);
    assert.equal(mvs.length, 1);
    assert.equal(mvs[0].captures.length, 2, 'Must complete mandatory double-jump');
    assert.equal(E.moveToPDN(mvs[0]), '10x19x26');
  }
  // 3. Crowning ends turn immediately
  {
    const st = E.fromFEN('B:W26,27:B22');
    const mvs = E.generateLegalMoves(st);
    assert.equal(mvs.length, 1);
    assert.equal(mvs[0].captures.length, 1, 'Crowning must end turn immediately');
    assert.equal(mvs[0].promote, true);
  }
  // 4. King backward movement
  {
    const st = E.fromFEN('B:W1:BK18');
    const mvs = E.generateLegalMoves(st);
    assert.equal(mvs.length, 4, 'Center king must have 4 diagonal moves');
  }
  // 5. 40-move draw rule (80 plies)
  {
    const st = { ...E.fromFEN('B:WK32:BK1'), noProgress: 80 };
    const gs = E.getGameStatus(st);
    assert.equal(gs.over, true);
    assert.equal(gs.reason, 'fortyMove');
  }
  // 6. Threefold repetition
  {
    const st = E.createInitialState();
    const counts = new Map([[E.posKey(st), 3]]);
    const gs = E.getGameStatus(st, counts);
    assert.equal(gs.over, true);
    assert.equal(gs.reason, 'repetition');
  }
  // 7. White promotion rank
  {
    const st = E.fromFEN('W:W6:B28');
    const m = E.parsePDNMove(st, '6-1');
    assert.ok(m && m.promote, 'White man reaching sq 1 must promote');
    const next = E.applyMove(st, m);
    assert.equal(E.pieceAt(next, 0), 'W');
  }
  // 8. Cannot jump the same piece twice in a loop
  {
    const st = E.fromFEN('B:W14:BK10');
    const mvs = E.generateLegalMoves(st);
    assert.equal(mvs.length, 1);
    assert.equal(mvs[0].captures.length, 1);
  }
  // 9. FEN King parsing
  {
    const st = E.fromFEN('B:WK32:BK1');
    assert.equal(E.pieceAt(st, 0), 'B');
    assert.equal(E.pieceAt(st, 31), 'W');
  }
  // 10. No legal moves -> opponent wins
  {
    const st = E.fromFEN('B:W28:B32'); // Black man on 32 has no forward moves
    const gs = E.getGameStatus(st);
    assert.equal(gs.over, true);
    assert.equal(gs.winner, 'w');
  }
  // 11. PDN capture notation uses 'x'
  {
    const st = E.fromFEN('B:W15:B10');
    const mvs = E.generateLegalMoves(st);
    assert.ok(E.moveToPDN(mvs[0]).includes('x'));
  }
  // 12. Setup validation rejects unpromoted man on back rank
  {
    const st = E.fromFEN('B:W1:B10'); // White unpromoted man on row 0
    assert.equal(E.validateSetup(st).ok, false);
  }
}

// Verify baseline passes first
runSuite(loadEngine(src));

const MUTANTS = [
  { id: 'M01_disable_forced_capture',      find: 'if (captures.length > 0) return captures;', replace: 'if (false) return captures;' },
  { id: 'M02_break_multijump_recursion',   find: 'dfs(to, nextPath, nextCaps, nextCapMask);', replace: 'captures.push({ from: sq, to, path: nextPath, captures: nextCaps, capMask: nextCapMask, promote: false });' },
  { id: 'M03_crown_continues_jumping',     find: 'if (promoted) {', replace: 'if (false && promoted) {' },
  { id: 'M04_break_king_backward_steps',   find: 'const steps = isKing ? STEP_K[sq] : (isBlack ? STEP_B[sq] : STEP_W[sq]);', replace: 'const steps = isBlack ? STEP_B[sq] : STEP_W[sq];' },
  { id: 'M05_break_40move_threshold',      find: 'if (s.noProgress >= 80)', replace: 'if (s.noProgress >= 999)' },
  { id: 'M06_break_threefold_rep',         find: 'if (count >= 3)', replace: 'if (count >= 99)' },
  { id: 'M07_break_white_promo_mask',      find: 'const PROMO_W_MASK = 0x0000000F >>> 0;', replace: 'const PROMO_W_MASK = 0 >>> 0;' },
  { id: 'M08_allow_rejump_same_piece',     find: '!(capMask & midBit) && !(occWithoutStart & toBit)', replace: '!(occWithoutStart & toBit) && caps.length < 3' },
  { id: 'M09_break_fen_king_parse',        find: "const isKing = m[1].toUpperCase() === 'K';", replace: 'const isKing = false;' },
  { id: 'M10_wrong_winner_no_moves',       find: 'winner: opposite(s.turn),', replace: 'winner: s.turn,' },
  { id: 'M11_pdn_wrong_capture_sep',       find: "const sep = move.captures.length > 0 ? 'x' : '-';", replace: "const sep = '-';" },
  { id: 'M12_skip_setup_unpromoted_check', find: "if (((s.w & ~s.k) & PROMO_W_MASK) !== 0) return { ok: false, reason: 'unpromotedMan' };", replace: 'if (false) return { ok: false };' }
];

let killed = 0;
console.log('=== Gate 4: Isolated Targeted Mutation Testing (12 Mutants) ===');
for (const m of MUTANTS) {
  assert.ok(src.includes(m.find), `Mutant target not found: ${m.id}`);
  const mutated = src.replace(m.find, m.replace);
  let isKilled = false;
  try {
    const E = loadEngine(mutated);
    runSuite(E);
  } catch {
    isKilled = true;
  }
  if (isKilled) killed++;
  console.log(`${m.id}: ${isKilled ? 'KILLED' : 'SURVIVED'}`);
}

console.log(`\nMutation Score: ${killed}/${MUTANTS.length} (${((killed / MUTANTS.length) * 100).toFixed(0)}%)`);
process.exit(killed === MUTANTS.length ? 0 : 1);
