'use strict';

// 8x8 English Draughts / American Checkers (WCDF Standard) Rule Engine.
// 32-bit Bitboard representation:
//   Square 0..31 corresponds to standard PDN square 1..32.
//   Black ('b') starts on squares 1..12 (bits 0..11), moves down toward 29..32, and moves FIRST.
//   White ('w') starts on squares 21..32 (bits 20..31), moves up toward 1..4.
const CheckersEngine = (() => {
  const BLACK = 'b';
  const WHITE = 'w';

  const INITIAL_B = 0x00000FFF >>> 0; // bits 0..11 (PDN 1..12)
  const INITIAL_W = 0xFFF00000 >>> 0; // bits 20..31 (PDN 21..32)
  const INITIAL_K = 0 >>> 0;

  const PROMO_B_MASK = 0xF0000000 >>> 0; // bits 28..31 (PDN 29..32, row 7)
  const PROMO_W_MASK = 0x0000000F >>> 0; // bits 0..3   (PDN 1..4,   row 0)

  // Coordinate tables for squares 0..31
  const SQ_TO_RC = new Array(32);
  const RC_TO_SQ = Array.from({ length: 8 }, () => new Int8Array(8).fill(-1));
  for (let sq = 0; sq < 32; sq++) {
    const r = sq >> 2;
    const c = (sq & 3) * 2 + (r & 1 ? 0 : 1);
    SQ_TO_RC[sq] = [r, c];
    RC_TO_SQ[r][c] = sq;
  }

  // Precomputed adjacency tables
  const STEP_B = Array.from({ length: 32 }, () => []);
  const STEP_W = Array.from({ length: 32 }, () => []);
  const STEP_K = Array.from({ length: 32 }, () => []);
  const JUMP_B = Array.from({ length: 32 }, () => []);
  const JUMP_W = Array.from({ length: 32 }, () => []);
  const JUMP_K = Array.from({ length: 32 }, () => []);

  for (let sq = 0; sq < 32; sq++) {
    const [r, c] = SQ_TO_RC[sq];
    const dirsB = [[1, -1], [1, 1]];
    const dirsW = [[-1, -1], [-1, 1]];
    for (const [dr, dc] of dirsB) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const to = RC_TO_SQ[nr][nc];
        STEP_B[sq].push(to);
        STEP_K[sq].push(to);
        const jr = nr + dr, jc = nc + dc;
        if (jr >= 0 && jr < 8 && jc >= 0 && jc < 8) {
          const jto = RC_TO_SQ[jr][jc];
          JUMP_B[sq].push({ mid: to, to: jto });
          JUMP_K[sq].push({ mid: to, to: jto });
        }
      }
    }
    for (const [dr, dc] of dirsW) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const to = RC_TO_SQ[nr][nc];
        STEP_W[sq].push(to);
        STEP_K[sq].push(to);
        const jr = nr + dr, jc = nc + dc;
        if (jr >= 0 && jr < 8 && jc >= 0 && jc < 8) {
          const jto = RC_TO_SQ[jr][jc];
          JUMP_W[sq].push({ mid: to, to: jto });
          JUMP_K[sq].push({ mid: to, to: jto });
        }
      }
    }
  }

  function popcount(x) {
    x = x - ((x >>> 1) & 0x55555555);
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24;
  }

  function ctz32(x) {
    return 31 - Math.clz32(x & -x);
  }

  function opposite(side) {
    return side === BLACK ? WHITE : BLACK;
  }

  function createInitialState() {
    return {
      b: INITIAL_B,
      w: INITIAL_W,
      k: INITIAL_K,
      turn: BLACK,
      noProgress: 0
    };
  }

  function cloneState(s) {
    return {
      b: s.b >>> 0,
      w: s.w >>> 0,
      k: s.k >>> 0,
      turn: s.turn === WHITE ? WHITE : BLACK,
      noProgress: s.noProgress | 0
    };
  }

  function posKey(s) {
    return `${s.b >>> 0}:${s.w >>> 0}:${s.k >>> 0}:${s.turn}`;
  }

  function pieceAt(s, sq) {
    const bit = (1 << sq) >>> 0;
    if (s.b & bit) return (s.k & bit) ? 'B' : 'b';
    if (s.w & bit) return (s.k & bit) ? 'W' : 'w';
    return null;
  }

  function toGrid(s) {
    const g = new Array(32);
    for (let sq = 0; sq < 32; sq++) g[sq] = pieceAt(s, sq);
    return g;
  }

  function fromGrid(grid, turn = BLACK, noProgress = 0) {
    let b = 0, w = 0, k = 0;
    for (let sq = 0; sq < 32; sq++) {
      const p = grid[sq];
      const bit = (1 << sq) >>> 0;
      if (p === 'b') b |= bit;
      else if (p === 'B') { b |= bit; k |= bit; }
      else if (p === 'w') w |= bit;
      else if (p === 'W') { w |= bit; k |= bit; }
    }
    return { b: b >>> 0, w: w >>> 0, k: k >>> 0, turn: turn === WHITE ? WHITE : BLACK, noProgress: noProgress | 0 };
  }

  // Generate all legal moves for state.turn.
  // Forced capture & mandatory multi-jump; crowning a man ends the turn immediately.
  function generateLegalMoves(s) {
    const isBlack = s.turn === BLACK;
    const own = (isBlack ? s.b : s.w) >>> 0;
    const opp = (isBlack ? s.w : s.b) >>> 0;
    const kings = s.k >>> 0;
    const occ = (own | opp) >>> 0;
    const promoMask = isBlack ? PROMO_B_MASK : PROMO_W_MASK;

    const captures = [];

    let pieces = own;
    while (pieces) {
      const sq = ctz32(pieces);
      pieces = (pieces & (pieces - 1)) >>> 0;
      const bit = (1 << sq) >>> 0;
      const isKing = (kings & bit) !== 0;
      const jumpTable = isKing ? JUMP_K : (isBlack ? JUMP_B : JUMP_W);

      // Check if this piece has any immediate jump
      const jumps = jumpTable[sq];
      let hasJump = false;
      for (let i = 0; i < jumps.length; i++) {
        const j = jumps[i];
        if ((opp & (1 << j.mid)) && !(occ & (1 << j.to))) {
          hasJump = true;
          break;
        }
      }
      if (!hasJump) continue;

      // DFS multi-jump expansion.
      // Note: The moving piece vacates `sq` at start, so `occWithoutStart` allows a king to loop back to `sq`.
      // Captured pieces remain on the board during the multi-jump (cannot be jumped twice or landed on).
      const occWithoutStart = (occ & ~bit) >>> 0;
      const dfs = (curSq, path, caps, capMask) => {
        const jList = isKing ? JUMP_K[curSq] : (isBlack ? JUMP_B[curSq] : JUMP_W[curSq]);
        let extended = false;
        for (let i = 0; i < jList.length; i++) {
          const { mid, to } = jList[i];
          const midBit = (1 << mid) >>> 0;
          const toBit = (1 << to) >>> 0;
          if ((opp & midBit) && !(capMask & midBit) && !(occWithoutStart & toBit)) {
            extended = true;
            const nextPath = path.concat(to);
            const nextCaps = caps.concat(mid);
            const nextCapMask = (capMask | midBit) >>> 0;
            const promoted = !isKing && ((promoMask & toBit) !== 0);
            if (promoted) {
              // English Draughts rule: crowning ends turn immediately.
              captures.push({
                from: sq,
                to,
                path: nextPath,
                captures: nextCaps,
                capMask: nextCapMask,
                promote: true
              });
            } else {
              dfs(to, nextPath, nextCaps, nextCapMask);
            }
          }
        }
        if (!extended && caps.length > 0) {
          captures.push({
            from: sq,
            to: curSq,
            path,
            captures: caps,
            capMask,
            promote: false
          });
        }
      };

      dfs(sq, [sq], [], 0);
    }

    if (captures.length > 0) return captures;

    // No captures available: generate simple quiet steps
    const quiet = [];
    pieces = own;
    while (pieces) {
      const sq = ctz32(pieces);
      pieces = (pieces & (pieces - 1)) >>> 0;
      const bit = (1 << sq) >>> 0;
      const isKing = (kings & bit) !== 0;
      const steps = isKing ? STEP_K[sq] : (isBlack ? STEP_B[sq] : STEP_W[sq]);
      for (let i = 0; i < steps.length; i++) {
        const to = steps[i];
        const toBit = (1 << to) >>> 0;
        if (!(occ & toBit)) {
          const promote = !isKing && ((promoMask & toBit) !== 0);
          quiet.push({
            from: sq,
            to,
            path: [sq, to],
            captures: [],
            capMask: 0,
            promote
          });
        }
      }
    }
    return quiet;
  }

  function hasAnyCapture(s) {
    const isBlack = s.turn === BLACK;
    const own = (isBlack ? s.b : s.w) >>> 0;
    const opp = (isBlack ? s.w : s.b) >>> 0;
    const kings = s.k >>> 0;
    const occ = (own | opp) >>> 0;
    let pieces = own;
    while (pieces) {
      const sq = ctz32(pieces);
      pieces = (pieces & (pieces - 1)) >>> 0;
      const isKing = (kings & (1 << sq)) !== 0;
      const jumps = isKing ? JUMP_K[sq] : (isBlack ? JUMP_B[sq] : JUMP_W[sq]);
      for (let i = 0; i < jumps.length; i++) {
        const j = jumps[i];
        if ((opp & (1 << j.mid)) && !(occ & (1 << j.to))) return true;
      }
    }
    return false;
  }

  function applyMove(s, move) {
    const isBlack = s.turn === BLACK;
    const fromBit = (1 << move.from) >>> 0;
    const toBit = (1 << move.to) >>> 0;
    const capMask = move.capMask >>> 0;
    const wasKing = (s.k & fromBit) !== 0;

    let b = s.b >>> 0;
    let w = s.w >>> 0;
    let k = s.k >>> 0;

    if (isBlack) {
      b = ((b & ~fromBit) | toBit) >>> 0;
      w = (w & ~capMask) >>> 0;
    } else {
      w = ((w & ~fromBit) | toBit) >>> 0;
      b = (b & ~capMask) >>> 0;
    }

    k = (k & ~fromBit & ~capMask) >>> 0;
    if (wasKing || move.promote) {
      k = (k | toBit) >>> 0;
    }

    // 40-move rule (80 plies): resets on any capture OR any man move.
    const progress = capMask !== 0 || !wasKing;
    return {
      b,
      w,
      k,
      turn: isBlack ? WHITE : BLACK,
      noProgress: progress ? 0 : (s.noProgress + 1)
    };
  }

  // Evaluate game termination status.
  // posCounts: optional Map<string, number> of posKey occurrences including current state.
  function getGameStatus(s, posCounts = null) {
    const moves = generateLegalMoves(s);
    if (moves.length === 0) {
      return {
        over: true,
        winner: opposite(s.turn),
        reason: 'noMoves'
      };
    }
    if (s.noProgress >= 80) {
      return {
        over: true,
        winner: null,
        reason: 'fortyMove'
      };
    }
    if (posCounts) {
      const count = posCounts.get(posKey(s)) || 0;
      if (count >= 3) {
        return {
          over: true,
          winner: null,
          reason: 'repetition'
        };
      }
    }
    return { over: false, winner: null, reason: null };
  }

  function moveToPDN(move) {
    const sep = move.captures.length > 0 ? 'x' : '-';
    return move.path.map(sq => sq + 1).join(sep);
  }

  function moveToKey(move) {
    return moveToPDN(move);
  }

  // Parse a PDN move token (e.g. "11-15", "15x22", "11x18x25", or abbreviated "11x25") against legal moves.
  function parsePDNMove(s, token) {
    const clean = String(token || '').trim().replace(/[!?+#]+$/g, '');
    if (!clean) return null;
    const legal = generateLegalMoves(s);
    // Exact full path match first
    for (const m of legal) {
      if (moveToPDN(m) === clean) return m;
    }
    // Abbreviated capture match: "fromxto" (e.g. "11x25" matching multi-jump [10, 17, 24])
    const parts = clean.split(/[-xX]/).map(n => parseInt(n, 10) - 1);
    if (parts.length >= 2 && parts.every(n => Number.isInteger(n) && n >= 0 && n < 32)) {
      const from = parts[0];
      const to = parts[parts.length - 1];
      const isCapToken = /[xX]/.test(clean);
      const matches = legal.filter(m => m.from === from && m.to === to && (m.captures.length > 0) === isCapToken);
      if (matches.length === 1) return matches[0];
      // If multiple paths share from and to, match intermediate squares if provided
      if (parts.length > 2) {
        const exact = matches.find(m => m.path.length === parts.length && m.path.every((v, i) => v === parts[i]));
        if (exact) return exact;
      }
      if (matches.length > 0) return matches[0];
    }
    return null;
  }

  // Standard Checkers FEN: "B:W21,22,...,32:B1,2,...,12" (kings prefixed with K)
  function toFEN(s) {
    const turnChar = s.turn === WHITE ? 'W' : 'B';
    const wList = [];
    const bList = [];
    for (let sq = 0; sq < 32; sq++) {
      const bit = (1 << sq) >>> 0;
      const num = sq + 1;
      if (s.w & bit) wList.push((s.k & bit ? 'K' : '') + num);
      else if (s.b & bit) bList.push((s.k & bit ? 'K' : '') + num);
    }
    return `${turnChar}:W${wList.join(',')}:B${bList.join(',')}`;
  }

  function fromFEN(raw) {
    let str = String(raw || '').trim();
    // Strip [FEN "..."] wrapper if present
    const tagMatch = /\[FEN\s+"([^"]+)"\]/i.exec(str);
    if (tagMatch) str = tagMatch[1].trim();
    str = str.replace(/\.$/, '').trim();

    const parts = str.split(':').map(p => p.trim()).filter(Boolean);
    if (parts.length < 2) return null;

    const turnChar = parts[0].toUpperCase();
    if (turnChar !== 'B' && turnChar !== 'W') return null;
    const turn = turnChar === 'W' ? WHITE : BLACK;

    let b = 0, w = 0, k = 0;
    const seen = new Set();

    for (let i = 1; i < parts.length; i++) {
      const seg = parts[i];
      if (!seg) continue;
      const sideChar = seg[0].toUpperCase();
      if (sideChar !== 'B' && sideChar !== 'W') return null;
      const body = seg.slice(1).trim();
      if (!body) continue;
      const items = body.split(',').map(x => x.trim()).filter(Boolean);
      for (const item of items) {
        const m = /^(K?)(\d+)$/i.exec(item);
        if (!m) return null;
        const isKing = m[1].toUpperCase() === 'K';
        const num = parseInt(m[2], 10);
        if (num < 1 || num > 32) return null;
        const sq = num - 1;
        if (seen.has(sq)) return null;
        seen.add(sq);
        const bit = (1 << sq) >>> 0;
        if (sideChar === 'B') b |= bit;
        else w |= bit;
        if (isKing) k |= bit;
      }
    }

    return { b: b >>> 0, w: w >>> 0, k: k >>> 0, turn, noProgress: 0 };
  }

  function validateSetup(s) {
    const bCount = popcount(s.b);
    const wCount = popcount(s.w);
    if (bCount === 0 || wCount === 0) return { ok: false, reason: 'needBothSides' };
    if ((s.b & s.w) !== 0) return { ok: false, reason: 'overlap' };
    // Men cannot sit on opponent's back rank unpromoted
    if (((s.b & ~s.k) & PROMO_B_MASK) !== 0) return { ok: false, reason: 'unpromotedMan' };
    if (((s.w & ~s.k) & PROMO_W_MASK) !== 0) return { ok: false, reason: 'unpromotedMan' };
    if (generateLegalMoves(s).length === 0) return { ok: false, reason: 'noLegalMoves' };
    return { ok: true };
  }

  // Export full PDN string
  function exportPDN(startState, moves, meta = {}) {
    const lines = [];
    lines.push(`[Event "${meta.event || 'Casual Checkers Game'}"]`);
    lines.push(`[GameType "21"]`);
    if (meta.black) lines.push(`[Black "${meta.black}"]`);
    if (meta.white) lines.push(`[White "${meta.white}"]`);
    const std = createInitialState();
    const isStd = startState.b === std.b && startState.w === std.w && startState.k === std.k && startState.turn === std.turn;
    if (!isStd) {
      lines.push(`[SetUp "1"]`);
      lines.push(`[FEN "${toFEN(startState)}"]`);
    }
    const result = meta.result || '*';
    lines.push(`[Result "${result}"]`);
    lines.push('');

    const tokens = [];
    let turn = startState.turn;
    let moveNo = 1;
    for (let i = 0; i < moves.length; i++) {
      const mStr = typeof moves[i] === 'string' ? moves[i] : moveToPDN(moves[i]);
      if (turn === BLACK) {
        tokens.push(`${moveNo}. ${mStr}`);
      } else {
        if (i === 0) tokens.push(`${moveNo}... ${mStr}`);
        else tokens.push(mStr);
        moveNo++;
      }
      turn = opposite(turn);
    }
    tokens.push(result);
    lines.push(tokens.join(' '));
    return lines.join('\n');
  }

  // Import PDN or FEN string
  function importPDNOrFEN(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;

    // Try direct FEN first (single line without move tokens)
    if (/^[BW]:/i.test(text) && !/\n/.test(text)) {
      const st = fromFEN(text);
      if (st) return { startState: st, moves: [], fenOnly: true };
    }

    // Parse PDN headers
    let startState = createInitialState();
    const fenHeader = /\[FEN\s+"([^"]+)"\]/i.exec(text);
    if (fenHeader) {
      const st = fromFEN(fenHeader[1]);
      if (!st) return null;
      startState = st;
    }

    // Strip headers, comments {..}, ;.. and variations (..)
    let body = text
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/;[^\n]*/g, ' ')
      .replace(/\([^)]*\)/g, ' ')
      .trim();

    if (!body && fenHeader) {
      return { startState, moves: [], fenOnly: true };
    }

    // Extract move tokens
    const rawTokens = body.split(/\s+/).filter(Boolean);
    const moves = [];
    let cur = cloneState(startState);
    for (const tok of rawTokens) {
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) break;
      if (/^\d+\.+$/.test(tok)) continue;
      // Handle "1.11-15" glued move numbers
      const cleaned = tok.replace(/^\d+\.+/, '');
      if (!cleaned) continue;
      const m = parsePDNMove(cur, cleaned);
      if (!m) return null;
      moves.push(m);
      cur = applyMove(cur, m);
    }

    if (moves.length === 0 && !fenHeader) {
      const st = fromFEN(text);
      if (st) return { startState: st, moves: [], fenOnly: true };
      return null;
    }

    return { startState, moves, fenOnly: moves.length === 0 };
  }

  // 180-degree board rotation symmetry: sq -> 31 - sq, swap Black <-> White
  function rotate180(s) {
    let nb = 0, nw = 0, nk = 0;
    for (let sq = 0; sq < 32; sq++) {
      const bit = (1 << sq) >>> 0;
      const rBit = (1 << (31 - sq)) >>> 0;
      if (s.b & bit) nw |= rBit;
      if (s.w & bit) nb |= rBit;
      if (s.k & bit) nk |= rBit;
    }
    return {
      b: nb >>> 0,
      w: nw >>> 0,
      k: nk >>> 0,
      turn: opposite(s.turn),
      noProgress: s.noProgress
    };
  }

  // Official WCDF-style balanced 3-Move Restriction opening ballots (3 plies: Black, White, Black)
  const THREE_MOVE_BALLOTS = [
    { name: 'Old Faithful', moves: ['11-15', '23-19', '8-11'] },
    { name: 'Cross', moves: ['11-15', '23-18', '8-11'] },
    { name: 'Single Corner', moves: ['11-15', '22-18', '15x22'] },
    { name: 'Dyke', moves: ['11-15', '22-17', '15-19'] },
    { name: 'Switcher', moves: ['11-15', '21-17', '9-13'] },
    { name: 'Paisley', moves: ['11-16', '24-19', '8-11'] },
    { name: 'Bristol', moves: ['11-16', '24-20', '16-19'] },
    { name: 'Double Corner', moves: ['9-14', '22-18', '5-9'] },
    { name: 'Denny', moves: ['10-14', '22-18', '11-15'] },
    { name: 'Kelso', moves: ['10-15', '21-17', '11-16'] },
    { name: 'Edinburgh', moves: ['9-13', '22-18', '10-15'] },
    { name: 'Dundee', moves: ['12-16', '24-20', '8-12'] },
    { name: 'Defiance', moves: ['11-15', '23-19', '9-14'] },
    { name: 'Souter', moves: ['11-15', '23-19', '9-14'] },
    { name: 'Ayrshire Lassie', moves: ['11-15', '24-20', '8-11'] },
    { name: 'Whilter', moves: ['11-15', '23-19', '7-11'] },
    { name: 'Maid of the Mill', moves: ['11-15', '22-17', '8-11'] },
    { name: 'Second Double Corner', moves: ['11-15', '24-19', '15x24'] }
  ];

  function createThreeMoveState(index = -1) {
    const idx = index >= 0 ? (index % THREE_MOVE_BALLOTS.length) : Math.floor(Math.random() * THREE_MOVE_BALLOTS.length);
    const ballot = THREE_MOVE_BALLOTS[idx];
    let st = createInitialState();
    const played = [];
    for (const tok of ballot.moves) {
      const m = parsePDNMove(st, tok);
      if (!m) break;
      played.push(m);
      st = applyMove(st, m);
    }
    return { ballot, startState: createInitialState(), moves: played, state: st };
  }

  return {
    BLACK, WHITE,
    INITIAL_B, INITIAL_W, INITIAL_K,
    PROMO_B_MASK, PROMO_W_MASK,
    SQ_TO_RC, RC_TO_SQ,
    STEP_B, STEP_W, STEP_K,
    JUMP_B, JUMP_W, JUMP_K,
    THREE_MOVE_BALLOTS,
    popcount, ctz32, opposite,
    createInitialState, cloneState, posKey,
    pieceAt, toGrid, fromGrid,
    generateLegalMoves, hasAnyCapture, applyMove, getGameStatus,
    moveToPDN, moveToKey, parsePDNMove,
    toFEN, fromFEN, validateSetup,
    exportPDN, importPDNOrFEN,
    rotate180, createThreeMoveState
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = CheckersEngine;
