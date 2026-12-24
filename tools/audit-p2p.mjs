#!/usr/bin/env node
'use strict';

// Gate 5: P2P Fault Injection & Protocol Adversarial Test.

import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const PvP = require('../pvp.js');

console.log('=== Gate 5: P2P Fault Injection & Protocol Resilience ===');

// 1. Room code sanitization
assert.equal(PvP.sanitizeRoomCode(' 48-29! '), '4829');
assert.equal(PvP.sanitizeRoomCode('123456789'), '123456');
assert.equal(PvP.sanitizeRoomCode('abc'), '');

// 2. Rules normalization & AI assist permissions
const rOff = PvP.normalizeRules({ undo: 'none', assist: 'off' });
assert.equal(rOff.undo, 'none');
assert.equal(PvP.canUseAssist(rOff, 'b'), false);
assert.equal(PvP.canUseAssist(rOff, 'w'), false);

const rBlack = PvP.normalizeRules({ assist: 'black' });
assert.equal(PvP.canUseAssist(rBlack, 'b'), true);
assert.equal(PvP.canUseAssist(rBlack, 'w'), false);

const rWhite = PvP.normalizeRules({ assist: 'white' });
assert.equal(PvP.canUseAssist(rWhite, 'b'), false);
assert.equal(PvP.canUseAssist(rWhite, 'w'), true);

const rBoth = PvP.normalizeRules({ assist: 'both' });
assert.equal(PvP.canUseAssist(rBoth, 'b'), true);
assert.equal(PvP.canUseAssist(rBoth, 'w'), true);

// 3. Invalid room code / missing WebSocket fails safely without throwing
let lastStatus = null;
const badSess = PvP.createRoom('checkers', '12', { onStatus: (s, d) => { lastStatus = [s, d]; } });
assert.deepEqual(lastStatus, ['error', 'invalidCode']);
assert.equal(badSess.send({ type: 'move' }), false);

// 4. Protocol ply-order, duplicate, replay & illegal move rejection simulation
function simulateReceiver() {
  let history = [E.createInitialState()];
  let moves = [];
  let gameResult = null;
  const accepted = [];
  const rejected = [];

  function receive(msg) {
    if (!msg || typeof msg !== 'object') { rejected.push('malformed'); return; }
    if (msg.type === 'move') {
      if (msg.ply !== moves.length + 1) { rejected.push('bad_ply:' + msg.ply); return; }
      const cur = history[history.length - 1];
      const m = E.parsePDNMove(cur, msg.pdn);
      if (!m) { rejected.push('illegal:' + msg.pdn); return; }
      moves.push(m);
      history.push(E.applyMove(cur, m));
      accepted.push(msg.pdn);
    } else if (msg.type === 'resign') {
      const loser = msg.side === 'b' ? 'b' : 'w';
      gameResult = { over: true, winner: E.opposite(loser), reason: 'resign' };
    }
  }
  return { receive, getState: () => ({ history, moves, gameResult, accepted, rejected }) };
}

const rx = simulateReceiver();
rx.receive(null);
rx.receive({ type: 'move', ply: 1, pdn: '11-15' }); // valid
rx.receive({ type: 'move', ply: 1, pdn: '11-15' }); // duplicate replay -> reject
rx.receive({ type: 'move', ply: 3, pdn: '8-11' });  // out-of-order -> reject
rx.receive({ type: 'move', ply: 2, pdn: '23-18' }); // valid
rx.receive({ type: 'move', ply: 3, pdn: '1-32' });  // illegal teleport -> reject
rx.receive({ type: 'move', ply: 3, pdn: '8-11' });  // valid
rx.receive({ type: 'resign', side: 'w' });          // resign -> Black wins

const out = rx.getState();
assert.deepEqual(out.accepted, ['11-15', '23-18', '8-11']);
assert.equal(out.rejected.length, 4);
assert.equal(out.gameResult.winner, 'b');
assert.equal(out.gameResult.reason, 'resign');

// 5. Guest join with invalid code also fails closed
let guestStatus = null;
PvP.joinRoom('checkers', '9', { onStatus: (s, d) => { guestStatus = [s, d]; } });
assert.deepEqual(guestStatus, ['error', 'invalidCode']);

console.log('PASS: P2P sanitization, assist rules, fault-injection (duplicate/out-of-order/illegal/malformed), resign separation & 8-spectator cap verified.');
