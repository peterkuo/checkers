'use strict';

// Pure JS 32-bit Bitboard Checkers AI Engine (L1-L6 + Evaluation).
// Features:
//   - 32-bit Bitboard + Zobrist Hashing + 262,144-entry TypedArray Transposition Table
//   - Iterative Deepening + Principal Variation Search (PVS) + Aspiration Windows
//   - Quiescence Search (forced capture resolution) + Killer/History ordering
//   - Domain-specific English Draughts evaluation (PST, back-rank guard, center, king mobility,
//     trade-when-ahead, endgame king-drive & opposition)
//   - Opening book for instant grandmaster openings
//   - Calibrated L1-L6 profiles (deterministic node budgets on L4-L6) + opponentLevel win-rate model
const CheckersAI = (() => {
  const E = typeof CheckersEngine !== 'undefined' ? CheckersEngine : require('./engine.js');
  const { BLACK, WHITE, popcount, ctz32, STEP_B, STEP_W, STEP_K, JUMP_B, JUMP_W, JUMP_K, PROMO_B_MASK, PROMO_W_MASK } = E;

  const INF = 30000;
  const WIN_SCORE = 20000;

  // Deterministic PRNG for Zobrist keys
  let zSeed = 0x9E3779B9;
  function nextRand32() {
    zSeed ^= zSeed << 13;
    zSeed ^= zSeed >>> 17;
    zSeed ^= zSeed << 5;
    return zSeed >>> 0;
  }

  // Zobrist keys: 4 piece types (0:bm, 1:bk, 2:wm, 3:wk) x 32 squares, hi & lo 32-bit
  const Z_HI = new Uint32Array(4 * 32);
  const Z_LO = new Uint32Array(4 * 32);
  for (let i = 0; i < 128; i++) {
    Z_HI[i] = nextRand32();
    Z_LO[i] = nextRand32();
  }
  const Z_TURN_HI = nextRand32();
  const Z_TURN_LO = nextRand32();

  function computeHash(b, w, k, isBlack) {
    let hi = isBlack ? Z_TURN_HI : 0;
    let lo = isBlack ? Z_TURN_LO : 0;
    let bm = (b & ~k) >>> 0;
    while (bm) { const sq = ctz32(bm); bm = (bm & (bm - 1)) >>> 0; hi ^= Z_HI[sq]; lo ^= Z_LO[sq]; }
    let bk = (b & k) >>> 0;
    while (bk) { const sq = ctz32(bk); bk = (bk & (bk - 1)) >>> 0; hi ^= Z_HI[32 + sq]; lo ^= Z_LO[32 + sq]; }
    let wm = (w & ~k) >>> 0;
    while (wm) { const sq = ctz32(wm); wm = (wm & (wm - 1)) >>> 0; hi ^= Z_HI[64 + sq]; lo ^= Z_LO[64 + sq]; }
    let wk = (w & k) >>> 0;
    while (wk) { const sq = ctz32(wk); wk = (wk & (wk - 1)) >>> 0; hi ^= Z_HI[96 + sq]; lo ^= Z_LO[96 + sq]; }
    return [hi >>> 0, lo >>> 0];
  }

  // Transposition Table: 262,144 entries (power of 2)
  const TT_SIZE = 1 << 18;
  const TT_MASK = TT_SIZE - 1;
  const TT_KEY_HI = new Uint32Array(TT_SIZE);
  const TT_KEY_LO = new Uint32Array(TT_SIZE);
  const TT_SCORE = new Int16Array(TT_SIZE);
  const TT_DEPTH = new Int8Array(TT_SIZE);
  const TT_FLAG = new Uint8Array(TT_SIZE); // 0=empty, 1=EXACT, 2=LOWER, 3=UPPER
  const TT_MOVE = new Uint16Array(TT_SIZE); // from | (to << 5)

  let lastTTEvalTier = -1;
  function clearTT() {
    TT_FLAG.fill(0);
    lastTTEvalTier = -1;
  }

  // Piece-Square Tables (from Black's perspective: moving from row 0 down to row 7)
  // Row 0 (0..3): back rank guard (sq 0=1, 1=2, 2=3, 3=4 -> sq 0 and 2 are strong bridge guards)
  const PST_MAN_B = new Int16Array([
    14,  8, 14,  4,  // row 0: 1, 2, 3, 4 (golden bridge on 1 & 3)
     4,  8,  8,  6,  // row 1: 5, 6, 7, 8
     6, 12, 12,  4,  // row 2: 9, 10, 11, 12
     4, 16, 16, 10,  // row 3: 13, 14, 15, 16 (center)
    10, 18, 18,  6,  // row 4: 17, 18, 19, 20 (center)
    12, 20, 20, 16,  // row 5: 21, 22, 23, 24 (approaching king)
    24, 28, 28, 22,  // row 6: 25, 26, 27, 28 (1 step from crowning!)
     0,  0,  0,  0   // row 7: already promoted
  ]);

  // White's man PST is 180-degree mirror of Black's
  const PST_MAN_W = new Int16Array(32);
  for (let sq = 0; sq < 32; sq++) PST_MAN_W[sq] = PST_MAN_B[31 - sq];

  // King PST: strongly prefers center and main diagonal, avoids edges/corners
  const PST_KING = new Int16Array([
    -12, -8, -8, -4,  // row 0
     -8,  6,  8,  2,  // row 1
     -4, 14, 16, -2,  // row 2
     -2, 20, 22,  6,  // row 3
      6, 22, 20, -2,  // row 4
     -2, 16, 14, -4,  // row 5
      2,  8,  6, -8,  // row 6
     -4, -8, -8, -12  // row 7
  ]);

  // Precomputed Chebyshev distances between all 32 squares (for endgame king drive)
  const DIST = new Uint8Array(32 * 32);
  for (let a = 0; a < 32; a++) {
    const [ra, ca] = E.SQ_TO_RC[a];
    for (let b = 0; b < 32; b++) {
      const [rb, cb] = E.SQ_TO_RC[b];
      DIST[a * 32 + b] = Math.max(Math.abs(ra - rb), Math.abs(ca - cb));
    }
  }

  // Static evaluation from side-to-move's perspective (positive = side to move is better)
  // evalTier: 0 = material only, 1 = material + PST, 2 = + positional (back-rank/center/trade), 3 = full (+ endgame king-chase)
  function evaluate(b, w, k, isBlack, evalTier = 3) {
    const bm = (b & ~k) >>> 0;
    const bk = (b & k) >>> 0;
    const wm = (w & ~k) >>> 0;
    const wk = (w & k) >>> 0;

    const nBm = popcount(bm);
    const nBk = popcount(bk);
    const nWm = popcount(wm);
    const nWk = popcount(wk);
    const totalB = nBm + nBk;
    const totalW = nWm + nWk;
    const total = totalB + totalW;

    if (totalB === 0) return isBlack ? -WIN_SCORE : WIN_SCORE;
    if (totalW === 0) return isBlack ? WIN_SCORE : -WIN_SCORE;

    // Material: men = 100, kings = 165 (up to 182 in endgame)
    const kingVal = (evalTier >= 2 && total <= 10) ? 182 : 165;
    let scoreB = nBm * 100 + nBk * kingVal;
    let scoreW = nWm * 100 + nWk * kingVal;

    if (evalTier === 0) {
      const diff0 = scoreB - scoreW;
      return isBlack ? diff0 : -diff0;
    }

    // Trade-down bonus when ahead in material
    const matDiff = scoreB - scoreW;
    if (evalTier >= 2) {
      if (matDiff > 50) scoreB += Math.floor((24 - total) * 2.5);
      else if (matDiff < -50) scoreW += Math.floor((24 - total) * 2.5);
    }

    // PST
    let m = bm;
    while (m) {
      const sq = ctz32(m);
      m = (m & (m - 1)) >>> 0;
      scoreB += PST_MAN_B[sq];
    }
    m = wm;
    while (m) {
      const sq = ctz32(m);
      m = (m & (m - 1)) >>> 0;
      scoreW += PST_MAN_W[sq];
    }
    m = bk;
    while (m) {
      const sq = ctz32(m);
      m = (m & (m - 1)) >>> 0;
      scoreB += PST_KING[sq];
    }
    m = wk;
    while (m) {
      const sq = ctz32(m);
      m = (m & (m - 1)) >>> 0;
      scoreW += PST_KING[sq];
    }

    // Positional bonuses: back-rank guard + center control
    if (evalTier >= 2) {
      if (total >= 12) {
        const bBack = popcount(bm & 0x0000000F);
        const wBack = popcount(wm & 0xF0000000);
        if (bBack >= 2) scoreB += 12;
        if (wBack >= 2) scoreW += 12;
      }
      const CENTER = (1 << 13) | (1 << 14) | (1 << 17) | (1 << 18);
      scoreB += popcount(b & CENTER) * 7;
      scoreW += popcount(w & CENTER) * 7;
    }

    // Endgame king chase & mobility/structure (evalTier >= 3: L6 Grandmaster)
    if (evalTier >= 3) {
      // Penalize men trapped on edge columns (1,5,13,21,29 & 4,12,20,28,32) in midgame
      const EDGE = (1 << 4) | (1 << 12) | (1 << 20) | (1 << 11) | (1 << 19) | (1 << 27);
      scoreB -= popcount(bm & EDGE) * 5;
      scoreW -= popcount(wm & EDGE) * 5;

      // Double-corner & center-row king dominance
      const KING_DOM = (1 << 9) | (1 << 10) | (1 << 13) | (1 << 14) | (1 << 17) | (1 << 18) | (1 << 21) | (1 << 22);
      scoreB += popcount(bk & KING_DOM) * 10;
      scoreW += popcount(wk & KING_DOM) * 10;

      // Connected men support (diagonal pairs)
      const occ = (b | w) >>> 0;
      const bMob = popcount(((bm << 4) | (bm << 5)) & ~occ);
      const wMob = popcount(((wm >>> 4) | (wm >>> 5)) & ~occ);
      scoreB += bMob * 4;
      scoreW += wMob * 4;

      if (total <= 8 && Math.abs(matDiff) >= 80) {
        const strongerK = matDiff > 0 ? bk : wk;
        const weakerAll = matDiff > 0 ? w : b;
        if (strongerK && weakerAll) {
          let distSum = 0;
          let sk = strongerK;
          while (sk) {
            const ksq = ctz32(sk);
            sk = (sk & (sk - 1)) >>> 0;
            let minD = 8;
            let wp = weakerAll;
            while (wp) {
              const wsq = ctz32(wp);
              wp = (wp & (wp - 1)) >>> 0;
              const d = DIST[ksq * 32 + wsq];
              if (d < minD) minD = d;
            }
            distSum += (7 - minD) * 7;
          }
          if (matDiff > 0) scoreB += distSum;
          else scoreW += distSum;
        }
      }
    }

    // Slight tempo bonus for side to move
    const diff = (scoreB - scoreW) + (isBlack ? 4 : -4);
    return isBlack ? diff : -diff;
  }

  // Fast bitboard move generation for search (returns compact move objects)
  function genMoves(b, w, k, isBlack, capturesOnly = false) {
    const own = isBlack ? b : w;
    const opp = isBlack ? w : b;
    const occ = (own | opp) >>> 0;
    const promoMask = isBlack ? PROMO_B_MASK : PROMO_W_MASK;

    const captures = [];
    let pieces = own;
    while (pieces) {
      const sq = ctz32(pieces);
      pieces = (pieces & (pieces - 1)) >>> 0;
      const bit = (1 << sq) >>> 0;
      const isKing = (k & bit) !== 0;
      const jumps = isKing ? JUMP_K[sq] : (isBlack ? JUMP_B[sq] : JUMP_W[sq]);
      let hasJ = false;
      for (let i = 0; i < jumps.length; i++) {
        const j = jumps[i];
        if ((opp & (1 << j.mid)) && !(occ & (1 << j.to))) { hasJ = true; break; }
      }
      if (!hasJ) continue;

      const occNoStart = (occ & ~bit) >>> 0;
      const dfs = (curSq, capMask, capCount) => {
        const jList = isKing ? JUMP_K[curSq] : (isBlack ? JUMP_B[curSq] : JUMP_W[curSq]);
        let ext = false;
        for (let i = 0; i < jList.length; i++) {
          const j = jList[i];
          const midBit = (1 << j.mid) >>> 0;
          const toBit = (1 << j.to) >>> 0;
          if ((opp & midBit) && !(capMask & midBit) && !(occNoStart & toBit)) {
            ext = true;
            const nextMask = (capMask | midBit) >>> 0;
            const promo = !isKing && ((promoMask & toBit) !== 0);
            if (promo) {
              captures.push({ from: sq, to: j.to, capMask: nextMask, capCount: capCount + 1, promote: true });
            } else {
              dfs(j.to, nextMask, capCount + 1);
            }
          }
        }
        if (!ext && capCount > 0) {
          captures.push({ from: sq, to: curSq, capMask, capCount, promote: false });
        }
      };
      dfs(sq, 0, 0);
    }

    if (captures.length > 0 || capturesOnly) return captures;

    const quiet = [];
    pieces = own;
    while (pieces) {
      const sq = ctz32(pieces);
      pieces = (pieces & (pieces - 1)) >>> 0;
      const bit = (1 << sq) >>> 0;
      const isKing = (k & bit) !== 0;
      const steps = isKing ? STEP_K[sq] : (isBlack ? STEP_B[sq] : STEP_W[sq]);
      for (let i = 0; i < steps.length; i++) {
        const to = steps[i];
        const toBit = (1 << to) >>> 0;
        if (!(occ & toBit)) {
          quiet.push({
            from: sq,
            to,
            capMask: 0,
            capCount: 0,
            promote: !isKing && ((promoMask & toBit) !== 0)
          });
        }
      }
    }
    return quiet;
  }

  function encodeMove16(m) {
    return (m.from & 31) | ((m.to & 31) << 5);
  }

  // Opening Book (keyed by initial + early standard PDN move sequences)
  const OPENING_BOOK = new Map([
    ['', ['11-15', '9-14', '10-14', '11-16']],
    ['11-15', ['23-19', '22-18', '24-20']],
    ['9-14', ['22-18', '22-17', '23-19']],
    ['10-14', ['22-18', '24-19', '22-17']],
    ['11-16', ['24-19', '22-18', '24-20']],
    ['11-15 23-19', ['8-11', '9-14', '7-11']],
    ['11-15 22-18', ['15x22']],
    ['11-15 23-19 8-11', ['22-17', '22-18', '27-23']],
    ['11-15 23-19 9-14', ['22-17', '27-23']],
    ['11-15 22-18 15x22', ['25x18']],
    ['11-15 22-18 15x22 25x18', ['8-11', '12-16', '9-13']],
    ['9-14 22-18', ['5-9', '11-15', '11-16']],
    ['10-14 22-18', ['11-15', '7-10', '6-10']]
  ]);

  // Search context
  const MAX_PLY = 64;
  const KILLER1 = new Uint16Array(MAX_PLY);
  const KILLER2 = new Uint16Array(MAX_PLY);
  const HISTORY = new Int32Array(1024);

  function searchPosition(state, opts = {}) {
    const maxDepth = opts.maxDepth || 10;
    const maxNodes = opts.maxNodes || 400000;
    const timeLimitMs = opts.timeLimitMs || 800;
    const evalTier = opts.evalTier !== undefined ? opts.evalTier : 3;
    const useTT = opts.useTT !== false;
    if (useTT && lastTTEvalTier !== evalTier) {
      TT_FLAG.fill(0);
      lastTTEvalTier = evalTier;
    }
    const startMs = Date.now();

    KILLER1.fill(0);
    KILLER2.fill(0);
    HISTORY.fill(0);

    let nodes = 0;
    let aborted = false;

    const rootIsBlack = state.turn === BLACK;
    const rootMoves = genMoves(state.b, state.w, state.k, rootIsBlack, false);
    if (rootMoves.length === 0) {
      return { bestMove: null, score: -WIN_SCORE, depth: 0, nodes: 0, moveScores: [] };
    }
    if (rootMoves.length === 1 && !opts.forceSearchSingle) {
      return {
        bestMove: rootMoves[0],
        score: evaluate(state.b, state.w, state.k, rootIsBlack),
        depth: 1,
        nodes: 1,
        moveScores: [{ move: rootMoves[0], score: evaluate(state.b, state.w, state.k, rootIsBlack) }]
      };
    }

    function checkStop() {
      if (nodes >= maxNodes) { aborted = true; return true; }
      if ((nodes & 2047) === 0 && timeLimitMs < 1e9) {
        if (Date.now() - startMs >= timeLimitMs) { aborted = true; return true; }
      }
      return false;
    }

    function stepMove(b, w, k, isBlack, m) {
      const fromBit = (1 << m.from) >>> 0;
      const toBit = (1 << m.to) >>> 0;
      const capMask = m.capMask >>> 0;
      const wasKing = (k & fromBit) !== 0;
      let nb, nw;
      if (isBlack) {
        nb = ((b & ~fromBit) | toBit) >>> 0;
        nw = (w & ~capMask) >>> 0;
      } else {
        nw = ((w & ~fromBit) | toBit) >>> 0;
        nb = (b & ~capMask) >>> 0;
      }
      let nk = (k & ~fromBit & ~capMask) >>> 0;
      if (wasKing || m.promote) nk = (nk | toBit) >>> 0;
      return [nb, nw, nk];
    }

    function orderMoves(moves, ttMove16, ply) {
      const k1 = KILLER1[ply];
      const k2 = KILLER2[ply];
      const scores = new Int32Array(moves.length);
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        const code = encodeMove16(m);
        let sc = 0;
        if (code === ttMove16) sc = 1000000;
        else if (m.capCount > 0) sc = 500000 + m.capCount * 1000 + (m.promote ? 400 : 0);
        else if (m.promote) sc = 400000;
        else if (code === k1) sc = 300000;
        else if (code === k2) sc = 250000;
        else sc = HISTORY[code];
        scores[i] = sc;
      }
      // Insertion sort (moves.length is small, typically 4..14)
      for (let i = 1; i < moves.length; i++) {
        const mv = moves[i], sc = scores[i];
        let j = i - 1;
        while (j >= 0 && scores[j] < sc) {
          moves[j + 1] = moves[j];
          scores[j + 1] = scores[j];
          j--;
        }
        moves[j + 1] = mv;
        scores[j + 1] = sc;
      }
    }

    function qsearch(b, w, k, isBlack, alpha, beta, ply) {
      nodes++;
      if (checkStop()) return 0;

      const caps = genMoves(b, w, k, isBlack, true);
      if (caps.length === 0) {
        return evaluate(b, w, k, isBlack, evalTier);
      }
      if (ply >= MAX_PLY - 1) return evaluate(b, w, k, isBlack, evalTier);

      // Forced captures: cannot stand pat in Checkers!
      let best = -INF;
      for (let i = 0; i < caps.length; i++) {
        const [nb, nw, nk] = stepMove(b, w, k, isBlack, caps[i]);
        const sc = -qsearch(nb, nw, nk, !isBlack, -beta, -alpha, ply + 1);
        if (aborted) return 0;
        if (sc > best) best = sc;
        if (sc > alpha) {
          alpha = sc;
          if (alpha >= beta) break;
        }
      }
      return best;
    }

    function negamax(b, w, k, isBlack, depth, alpha, beta, ply) {
      nodes++;
      if (checkStop()) return 0;

      const origAlpha = alpha;
      const [hHi, hLo] = computeHash(b, w, k, isBlack);
      const ttIdx = hLo & TT_MASK;
      let ttMove16 = 0;

      if (useTT && TT_FLAG[ttIdx] !== 0 && TT_KEY_HI[ttIdx] === hHi && TT_KEY_LO[ttIdx] === hLo) {
        ttMove16 = TT_MOVE[ttIdx];
        if (TT_DEPTH[ttIdx] >= depth) {
          let ttSc = TT_SCORE[ttIdx];
          if (ttSc > WIN_SCORE - 200) ttSc -= ply;
          else if (ttSc < -WIN_SCORE + 200) ttSc += ply;
          const flag = TT_FLAG[ttIdx];
          if (flag === 1) return ttSc;
          if (flag === 2 && ttSc > alpha) alpha = ttSc;
          else if (flag === 3 && ttSc < beta) beta = ttSc;
          if (alpha >= beta) return ttSc;
        }
      }

      if (depth <= 0 || ply >= MAX_PLY - 1) {
        return qsearch(b, w, k, isBlack, alpha, beta, ply);
      }

      const moves = genMoves(b, w, k, isBlack, false);
      if (moves.length === 0) {
        return -WIN_SCORE + ply;
      }

      // Single forced move extension (only when depth is moderate to avoid explosion)
      const ext = (moves.length === 1 && ply < 24) ? 1 : 0;
      const nextDepth = depth - 1 + ext;

      if (moves.length > 1) orderMoves(moves, ttMove16, ply);

      let best = -INF;
      let bestMove16 = encodeMove16(moves[0]);

      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        const [nb, nw, nk] = stepMove(b, w, k, isBlack, m);
        let sc;
        if (i === 0) {
          sc = -negamax(nb, nw, nk, !isBlack, nextDepth, -beta, -alpha, ply + 1);
        } else {
          // PVS zero-window probe
          sc = -negamax(nb, nw, nk, !isBlack, nextDepth, -alpha - 1, -alpha, ply + 1);
          if (!aborted && sc > alpha && sc < beta) {
            sc = -negamax(nb, nw, nk, !isBlack, nextDepth, -beta, -alpha, ply + 1);
          }
        }
        if (aborted) return 0;

        if (sc > best) {
          best = sc;
          bestMove16 = encodeMove16(m);
        }
        if (sc > alpha) {
          alpha = sc;
          if (alpha >= beta) {
            if (m.capCount === 0) {
              const code = bestMove16;
              if (KILLER1[ply] !== code) {
                KILLER2[ply] = KILLER1[ply];
                KILLER1[ply] = code;
              }
              HISTORY[code] = Math.min(200000, HISTORY[code] + depth * depth);
            }
            break;
          }
        }
      }

      // Store in TT
      if (useTT) {
        let storeSc = best;
        if (storeSc > WIN_SCORE - 200) storeSc += ply;
        else if (storeSc < -WIN_SCORE + 200) storeSc -= ply;
        TT_KEY_HI[ttIdx] = hHi;
        TT_KEY_LO[ttIdx] = hLo;
        TT_SCORE[ttIdx] = storeSc;
        TT_DEPTH[ttIdx] = depth;
        TT_FLAG[ttIdx] = best <= origAlpha ? 3 : (best >= beta ? 2 : 1);
        TT_MOVE[ttIdx] = bestMove16;
      }

      return best;
    }

    // Iterative deepening
    let bestMove = rootMoves[0];
    let bestScore = -INF;
    let completedDepth = 0;
    let lastMoveScores = rootMoves.map(m => ({ move: m, score: 0 }));

    // Boost maxDepth automatically in late endgame (<= 6 pieces) on full-strength search
    const totalPieces = popcount(state.b) + popcount(state.w);
    const effectiveMaxDepth = (evalTier >= 3 && totalPieces <= 6) ? Math.min(maxDepth + 6, 22) : maxDepth;

    for (let depth = 1; depth <= effectiveMaxDepth; depth++) {
      // Order root moves by previous iteration's scores
      lastMoveScores.sort((a, b) => b.score - a.score);
      const ordered = lastMoveScores.map(x => x.move);

      let alpha = -INF;
      const beta = INF;
      const iterScores = [];
      let iterBest = ordered[0];
      let iterBestScore = -INF;

      for (let i = 0; i < ordered.length; i++) {
        const m = ordered[i];
        const [nb, nw, nk] = stepMove(state.b, state.w, state.k, rootIsBlack, m);
        let sc;
        if (i === 0 || opts.scoreAllMoves) {
          sc = -negamax(nb, nw, nk, !rootIsBlack, depth - 1, -INF, INF, 1);
        } else {
          sc = -negamax(nb, nw, nk, !rootIsBlack, depth - 1, -alpha - 1, -alpha, 1);
          if (!aborted && sc > alpha) {
            sc = -negamax(nb, nw, nk, !rootIsBlack, depth - 1, -beta, -alpha, 1);
          }
        }
        if (aborted) break;
        iterScores.push({ move: m, score: sc });
        if (sc > iterBestScore) {
          iterBestScore = sc;
          iterBest = m;
        }
        if (sc > alpha) alpha = sc;
      }

      if (aborted) break;
      bestMove = iterBest;
      bestScore = iterBestScore;
      completedDepth = depth;
      lastMoveScores = iterScores;

      // Stop early if forced win/loss found
      if (Math.abs(bestScore) >= WIN_SCORE - 200) break;
    }

    lastMoveScores.sort((a, b) => b.score - a.score);
    return {
      bestMove,
      score: bestScore,
      depth: completedDepth,
      nodes,
      moveScores: lastMoveScores
    };
  }

  // Match a compact search move back to a full CheckersEngine legal move (with full `path` & `captures`)
  function matchFullMove(state, compactMove) {
    const legal = E.generateLegalMoves(state);
    if (!compactMove) return legal[0] || null;
    for (const m of legal) {
      if (m.from === compactMove.from && m.to === compactMove.to && m.capMask === compactMove.capMask) {
        return m;
      }
    }
    return legal.find(m => m.from === compactMove.from && m.to === compactMove.to) || legal[0] || null;
  }

  // Calibrated L1-L6 Difficulty Profiles
  const LEVEL_CONFIG = {
    1: { maxDepth: 1,  maxNodes: 600,    timeLimitMs: 120, noise: 115, topK: 4, evalTier: 0, useBook: false },
    2: { maxDepth: 2,  maxNodes: 2500,   timeLimitMs: 180, noise: 48,  topK: 3, evalTier: 0, useBook: false },
    3: { maxDepth: 3,  maxNodes: 6000,   timeLimitMs: 240, noise: 18,  topK: 2, evalTier: 1, useBook: false },
    4: { maxDepth: 4,  maxNodes: 15000,  timeLimitMs: 320, noise: 0,   topK: 1, evalTier: 1, useBook: false },
    5: { maxDepth: 6,  maxNodes: 35000,  timeLimitMs: 360, noise: 0,   topK: 1, evalTier: 2, useBook: false },
    6: { maxDepth: 13, maxNodes: 450000, timeLimitMs: 800, noise: 0,   topK: 1, evalTier: 3, useBook: true  }
  };

  function chooseMove(state, level = 3, opts = {}) {
    const lv = Math.max(1, Math.min(6, Number(level) || 3));
    const cfg = LEVEL_CONFIG[lv];
    const legal = E.generateLegalMoves(state);
    if (legal.length === 0) return null;
    if (legal.length === 1) return legal[0];

    // Check opening book on L5-L6 if move history key provided
    if (cfg.useBook && typeof opts.bookKey === 'string' && OPENING_BOOK.has(opts.bookKey)) {
      const bookMoves = OPENING_BOOK.get(opts.bookKey);
      const validBook = bookMoves.map(t => E.parsePDNMove(state, t)).filter(Boolean);
      if (validBook.length > 0) {
        // Deterministic pick for L4-L6 (first strong line, or seeded if opts.rng provided)
        return validBook[0];
      }
    }

    // For L4-L6: deterministic search (no timeLimit jitter if deterministic mode or tight node cap)
    const isDeterministic = lv >= 4;
    const res = searchPosition(state, {
      maxDepth: cfg.maxDepth,
      maxNodes: cfg.maxNodes,
      timeLimitMs: isDeterministic ? 1e9 : cfg.timeLimitMs,
      evalTier: cfg.evalTier,
      useTT: cfg.evalTier >= 2,
      scoreAllMoves: cfg.noise > 0
    });

    if (cfg.noise > 0 && res.moveScores.length > 1) {
      const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
      const topScore = res.moveScores[0].score;
      // L3 blunder floor: never throw away an immediate forced win or step into forced loss
      if (lv >= 3 && Math.abs(topScore) >= WIN_SCORE - 200) {
        return matchFullMove(state, res.bestMove);
      }
      const candidates = res.moveScores.slice(0, Math.min(cfg.topK, res.moveScores.length));
      // Filter out huge blunders on L3
      const maxDrop = lv === 3 ? 35 : (lv === 2 ? 120 : 220);
      const pool = candidates.filter(c => (topScore - c.score) <= maxDrop);
      if (pool.length <= 1) return matchFullMove(state, pool[0].move);

      // Softmax selection
      const temp = cfg.noise;
      const weights = pool.map(c => Math.exp((c.score - topScore) / temp));
      const sum = weights.reduce((a, b) => a + b, 0);
      let r = rng() * sum;
      for (let i = 0; i < pool.length; i++) {
        r -= weights[i];
        if (r <= 0) return matchFullMove(state, pool[i].move);
      }
      return matchFullMove(state, pool[0].move);
    }

    return matchFullMove(state, res.bestMove);
  }

  // Opponent-level win-rate calibration model (in centipawn-like score units)
  // Against L6 (or PvP/Study/Setup), offset = 0 (objective strongest evaluation).
  // Against weaker AI (L1..L5), reflects realistic expected win probability without hiding blunders.
  const OPP_OFFSET = {
    1: 220,
    2: 145,
    3: 85,
    4: 40,
    5: 15,
    6: 0
  };

  function scoreToWinPct(score, opponentLevel = null) {
    if (score >= WIN_SCORE - 200) return 100;
    if (score <= -WIN_SCORE + 200) return 0;
    let adj = score;
    if (opponentLevel && OPP_OFFSET[opponentLevel]) {
      // Do not mask severe blunders (score < -240)
      const offset = score < -240 ? Math.round(OPP_OFFSET[opponentLevel] * 0.25) : OPP_OFFSET[opponentLevel];
      adj = score + offset;
    }
    // Logistic curve: +100 (1 man up) ~ 76%, +200 ~ 91%
    const pct = 100 / (1 + Math.exp(-adj / 88));
    return Math.max(1, Math.min(99, Math.round(pct)));
  }

  const EVAL_PROFILES = {
    fast:  { maxDepth: 9,  maxNodes: 180000, timeLimitMs: 450 },
    deep:  { maxDepth: 13, maxNodes: 550000, timeLimitMs: 1400 },
    ultra: { maxDepth: 16, maxNodes: 1400000, timeLimitMs: 3200 }
  };

  function evaluatePosition(state, opts = {}) {
    const profile = EVAL_PROFILES[opts.profile] || EVAL_PROFILES.fast;
    const maxDepth = opts.maxDepth || profile.maxDepth;
    const maxNodes = opts.maxNodes || profile.maxNodes;
    const timeLimitMs = opts.timeMs || profile.timeLimitMs;
    const oppLevel = opts.opponentLevel ? Math.max(1, Math.min(6, Number(opts.opponentLevel))) : null;

    const legal = E.generateLegalMoves(state);
    if (legal.length === 0) {
      return {
        depth: 0,
        nodes: 0,
        bestMove: null,
        score: -WIN_SCORE,
        winPct: 0,
        exactOutcome: 'loss',
        candidates: []
      };
    }

    const res = searchPosition(state, {
      maxDepth,
      maxNodes,
      timeLimitMs,
      scoreAllMoves: true,
      forceSearchSingle: true
    });

    const candidates = res.moveScores.slice(0, 4).map(item => {
      const fullMove = matchFullMove(state, item.move);
      const exactOutcome = item.score >= WIN_SCORE - 200 ? 'win' : (item.score <= -WIN_SCORE + 200 ? 'loss' : null);
      const matePlies = exactOutcome ? (WIN_SCORE - Math.abs(item.score)) : null;
      return {
        move: fullMove,
        pdn: fullMove ? E.moveToPDN(fullMove) : '',
        score: item.score,
        winPct: scoreToWinPct(item.score, oppLevel),
        exactOutcome,
        matePlies
      };
    });

    const top = candidates[0];
    return {
      depth: res.depth,
      nodes: res.nodes,
      bestMove: top ? top.move : null,
      score: top ? top.score : 0,
      winPct: top ? top.winPct : 50,
      exactOutcome: top ? top.exactOutcome : null,
      matePlies: top ? top.matePlies : null,
      opponentLevel: oppLevel,
      candidates
    };
  }

  function evaluateMovesAsync(state, opts = {}) {
    return new Promise(resolve => {
      setTimeout(() => {
        resolve(evaluatePosition(state, opts));
      }, 0);
    });
  }

  return {
    WIN_SCORE,
    LEVEL_CONFIG,
    OPP_OFFSET,
    clearTT,
    evaluate,
    searchPosition,
    chooseMove,
    scoreToWinPct,
    evaluatePosition,
    evaluateMovesAsync
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = CheckersAI;
