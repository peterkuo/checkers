'use strict';

(() => {
  const E = CheckersEngine;
  const AI = CheckersAI;
  const Classics = CheckersClassics;
  const CFG = CheckersConfig;
  const STORAGE_KEY = 'taione:checkers:v1';
  const SCHEMA_VERSION = 1;
  const VALID_THEMES = new Set(['pine', 'wood', 'contrast']);
  const VALID_PROFILES = new Set(['fast', 'deep', 'ultra']);
  const MISTAKES_KEY = 'taione:checkers:mistakes:v1';
  const BG_PRESETS = {
    warm: { bg: '#f4f1e8', surface: '#fbf9f3', btn: '#e7e2d5', active: '#dcd5c4', ink: '#2c2a26', muted: '#5c564c', line: '#d6cfc0', accent: '#38574a', accentInk: '#ffffff', red: '#b52b27', dark: false },
    parchment: { bg: '#dfd9cb', surface: '#e8e2d5', btn: '#d5cebe', active: '#c8c0ae', ink: '#27231e', muted: '#524b41', line: '#c4bba8', accent: '#355245', accentInk: '#ffffff', red: '#a82622', dark: false },
    sage: { bg: '#d3dfd4', surface: '#dfe9e0', btn: '#c8d6c9', active: '#bacab9', ink: '#1e2820', muted: '#465448', line: '#b4c6b6', accent: '#2c5540', accentInk: '#ffffff', red: '#a42622', dark: false },
    slate: { bg: '#d4dce3', surface: '#e0e7ed', btn: '#c8d2dc', active: '#b9c5d1', ink: '#1d252d', muted: '#47535f', line: '#b2beca', accent: '#2b4f6e', accentInk: '#ffffff', red: '#a42622', dark: false },
    walnut: { bg: '#231f1b', surface: '#2e2923', btn: '#3a332b', active: '#473e34', ink: '#f3ece0', muted: '#c2b6a3', line: '#4d443a', accent: '#7da68d', accentInk: '#141c17', red: '#ff8c82', dark: true },
    charcoal: { bg: '#161918', surface: '#202523', btn: '#2a312e', active: '#353e3a', ink: '#eef1ed', muted: '#b1bbb5', line: '#3b4440', accent: '#7bb396', accentInk: '#111814', red: '#ff8c82', dark: true }
  };
  let studyPrevEval = false;
  let reviewRunning = false;
  let newGameArmed = false;
  let newGameArmTimer = null;

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  function relLum([r, g, b]) {
    const f = v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function deriveCustomPalette(hex) {
    const rgb = hexToRgb(hex) || [244, 241, 232];
    const dark = relLum(rgb) < 0.32;
    const s = d => rgbToHex(rgb[0] + d, rgb[1] + d, rgb[2] + d);
    return {
      bg: rgbToHex(...rgb), surface: s(dark ? 14 : 11), btn: s(dark ? 26 : -14), active: s(dark ? 38 : -26),
      ink: dark ? '#f2f0eb' : '#1f1d1a', muted: dark ? '#c2beb5' : '#4a4640', line: s(dark ? 42 : -30),
      accent: dark ? '#7cb396' : '#2f5242', accentInk: dark ? '#101814' : '#ffffff', red: dark ? '#ff8c82' : '#a82622', dark
    };
  }
  function applyBgTheme(key, customHex) {
    const p = key === 'custom' ? deriveCustomPalette(customHex) : (BG_PRESETS[key] || BG_PRESETS.warm);
    const rs = document.documentElement.style;
    rs.setProperty('--bg', p.bg);
    rs.setProperty('--surface', p.surface);
    rs.setProperty('--btn', p.btn);
    rs.setProperty('--btn-active', p.active);
    rs.setProperty('--ink', p.ink);
    rs.setProperty('--muted', p.muted);
    rs.setProperty('--line', p.line);
    rs.setProperty('--accent', p.accent);
    rs.setProperty('--accent-ink', p.accentInk);
    rs.setProperty('--red', p.red);
    document.body.dataset.bgDark = p.dark ? '1' : '0';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', p.bg);
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.setAttribute('aria-checked', String(sw.dataset.bgTheme === key));
    }
    if ($('bgColorPicker')) {
      $('bgColorPicker').value = key === 'custom' && /^#[0-9a-f]{6}$/i.test(customHex || '') ? customHex : p.bg;
    }
  }
  function loadMistakes() {
    try {
      const arr = JSON.parse(localStorage.getItem(MISTAKES_KEY) || '[]');
      return Array.isArray(arr) ? arr.slice(0, 50) : [];
    } catch { return []; }
  }
  function saveMistake(entry) {
    if (!entry || !entry.id) return;
    const next = loadMistakes().filter(x => x && x.id !== entry.id);
    next.unshift({ ...entry, ts: Date.now() });
    try { localStorage.setItem(MISTAKES_KEY, JSON.stringify(next.slice(0, 50))); } catch {}
  }

  // Global error escape hatch (shows self-rescue controls instead of dead screen)
  function showErrorEscape() {
    const box = document.getElementById('errorEscape');
    if (box) box.hidden = false;
  }
  window.addEventListener('error', () => showErrorEscape());
  window.addEventListener('unhandledrejection', () => showErrorEscape());

  const $ = id => document.getElementById(id);

  // --- i18n ---
  let langPref = 'auto';
  let currentLang = 'en';

  function resolveLang(pref) {
    if (pref && pref !== 'auto' && Object.hasOwn(messages, pref)) return pref;
    return detectLanguage(navigator.languages, navigator.language);
  }

  function t(key) {
    return (messages[currentLang] && messages[currentLang][key]) || messages.en[key] || '';
  }

  function applyTranslations() {
    currentLang = resolveLang(langPref);
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('appTitle');
    document.querySelectorAll('[data-text]').forEach(el => {
      const k = el.getAttribute('data-text');
      if (k) el.textContent = t(k);
    });
    const studySearch = $('studySearch');
    if (studySearch) studySearch.placeholder = t('studySearchPlaceholder');
    populateLevelSelect();
    renderAll();
  }

  function populateLanguageSelect() {
    const sel = $('language');
    if (!sel) return;
    sel.textContent = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.setAttribute('data-text', 'auto');
    autoOpt.textContent = t('auto');
    sel.appendChild(autoOpt);
    for (const [code, pack] of Object.entries(messages)) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = pack.name;
      sel.appendChild(opt);
    }
    sel.value = langPref;
  }

  function populateLevelSelect() {
    const sel = $('levelSelect');
    if (!sel) return;
    const prev = state.level;
    sel.textContent = '';
    for (const lv of CFG.levels) {
      const opt = document.createElement('option');
      opt.value = String(lv);
      opt.textContent = t('level' + lv);
      sel.appendChild(opt);
    }
    sel.value = String(prev);
  }

  // --- Audio (subtle wooden tap) ---
  let audioCtx = null;
  function playTap(isCapture = false, isCrown = false) {
    if (!state.prefs.sound) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = isCrown ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(isCrown ? 520 : (isCapture ? 260 : 190), now);
      osc.frequency.exponentialRampToValueAtTime(isCrown ? 780 : 90, now + 0.08);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    } catch { /* Ignore audio errors */ }
  }

  // --- Toast (1.8s non-shifting fade) ---
  let toastTimer = null;
  let toastFadeTimer = null;
  function showToast(msg, anchorEl = null) {
    const el = $('appToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('anchored', 'is-leaving');
    el.style.left = '';
    el.style.top = '';
    el.style.bottom = '';
    if (anchorEl && anchorEl.getBoundingClientRect) {
      const rect = anchorEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        el.classList.add('anchored');
        const cx = Math.max(16, Math.min(window.innerWidth - 180, rect.left + rect.width / 2 - 70));
        const cy = rect.top > 56 ? rect.top - 42 : rect.bottom + 8;
        el.style.left = cx + 'px';
        el.style.top = cy + 'px';
        el.style.bottom = 'auto';
      }
    }
    try {
      if (el.showPopover) el.showPopover();
      else el.classList.add('is-open');
    } catch {
      el.classList.add('is-open');
    }
    clearTimeout(toastTimer);
    clearTimeout(toastFadeTimer);
    toastFadeTimer = setTimeout(() => el.classList.add('is-leaving'), 1580);
    toastTimer = setTimeout(() => {
      el.classList.remove('is-leaving');
      try {
        if (el.hidePopover) el.hidePopover();
        else el.classList.remove('is-open');
      } catch {
        el.classList.remove('is-open');
      }
    }, 1820);
  }

  async function shareAppClean(anchorEl) {
    const shareUrl = CFG.publicUrl;
    const shareData = { title: t('appTitle'), text: t('shareAppText'), url: shareUrl };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyText(shareUrl, anchorEl, t('shareAppBtn'));
  }

  async function shareGameResult(anchorEl) {
    const gs = currentStatus();
    const moves = state.moves.length;
    const replayUrl = moves > 0 ? buildShareUrl('study') : CFG.publicUrl;
    const shareUrl = replayUrl.length <= 1800 ? replayUrl : CFG.publicUrl;
    let meta = t('modeLocal');
    let templateKey = 'shareResultEnd';
    if (state.mode === 'solo') {
      meta = t('level' + state.level);
      if (gs.winner === state.humanSide) templateKey = 'shareResultWin';
      else if (gs.winner === null) templateKey = 'shareResultDraw';
    } else if (state.mode === 'online' || state.mode === 'spectate') {
      meta = t('modeOnline');
      if (gs.winner === null) templateKey = 'shareResultDraw';
      else if (state.mode === 'online' && gs.winner === state.pvpMySide) templateKey = 'shareResultWin';
    } else if (gs.winner === null) {
      templateKey = 'shareResultDraw';
    }
    const text = t(templateKey).replace('{meta}', meta).replace('{moves}', String(moves));
    if (navigator.share) {
      try {
        await navigator.share({ title: t('appTitle'), text, url: shareUrl });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyText(`${text} ${shareUrl}`, anchorEl, t('shareBtnShort'));
  }

  async function copyText(text, anchorEl, fallbackLabel) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(t('copied'), anchorEl);
        return true;
      }
    } catch { /* fallback below */ }
    const row = $('copyFallbackRow');
    const inp = $('copyFallbackInput');
    const lbl = $('copyFallbackLabel');
    if (row && inp) {
      lbl.textContent = fallbackLabel || t('copied');
      inp.value = text;
      row.hidden = false;
      inp.focus();
      inp.select();
    }
    return false;
  }

  // --- Application State ---
  const state = {
    mode: 'solo', // 'solo' | 'local' | 'online' | 'spectate' | 'study' | 'setup'
    level: CFG.defaultLevel,
    humanSide: E.BLACK,
    flipped: false, // false => Black (1..12) at bottom; true => White (21..32) at bottom
    startState: E.createInitialState(),
    history: [E.createInitialState()],
    moves: [], // array of move objects
    viewPly: 0,
    selectedSq: null,
    aiBusy: false,
    aiTimer: null,
    evalActive: false,
    evalData: null,
    evalRunId: 0,
    openingMode: 'standard', // 'standard' | '3move'
    gameResult: null, // null or { winner, reason }
    // Setup state
    setupBoard: E.createInitialState(),
    setupBrush: 'b',
    setupHumanSide: E.BLACK,
    // Study state
    studyGame: null,
    studyCat: 'all',
    studySearch: '',
    studyGuess: false,
    studyAutoTimer: null,
    studyReturnSnapshot: null,
    // PvP state
    pvpSession: null,
    pvpRole: null, // 'host' | 'guest' | 'spectator'
    pvpMySide: E.BLACK,
    pvpRoomCode: '',
    pvpRules: BoardPvP.defaultRules(),
    pvpConnected: false,
    pvpLocalOrient: 'same',
    pvpPendingProposal: null,
    pvpSpectatorCount: 0,
    // Preferences
    prefs: {
      sound: true,
      showNums: true,
      boardTheme: 'pine',
      bgTheme: 'warm',
      bgCustom: '#f4f1e8',
      evalProfile: 'fast'
    }
  };

  function currentBoard() {
    return state.history[state.viewPly] || state.history[state.history.length - 1];
  }

  function isViewingHistory() {
    return state.viewPly < state.history.length - 1;
  }

  function buildPosCounts(upToPly) {
    const map = new Map();
    for (let i = 0; i <= upToPly; i++) {
      const k = E.posKey(state.history[i]);
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }

  function currentStatus() {
    if (state.gameResult && !isViewingHistory()) return state.gameResult;
    const st = currentBoard();
    return E.getGameStatus(st, buildPosCounts(state.viewPly));
  }

  // --- Persistence ---
  function saveState() {
    try {
      const payload = {
        schemaVersion: SCHEMA_VERSION,
        langPref,
        level: state.level,
        humanSide: state.humanSide,
        openingMode: state.openingMode,
        prefs: state.prefs,
        solo: state.mode === 'solo' ? {
          startFen: E.toFEN(state.startState),
          moves: state.moves.map(E.moveToPDN),
          viewPly: state.viewPly
        } : null
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch { /* ignore storage quota or private-mode errors */ }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return;
      const ver = Number(data.schemaVersion) || 0;
      if (ver > SCHEMA_VERSION) return;
      if (typeof data.langPref === 'string' && (data.langPref === 'auto' || Object.hasOwn(messages, data.langPref))) {
        langPref = data.langPref;
      }
      const lv = Number(data.level);
      if (Number.isInteger(lv) && lv >= 1 && lv <= 6) state.level = lv;
      if (data.humanSide === E.BLACK || data.humanSide === E.WHITE) {
        state.humanSide = data.humanSide;
        state.flipped = state.humanSide === E.WHITE;
      }
      if (data.openingMode === '3move' || data.openingMode === 'standard') {
        state.openingMode = data.openingMode;
      }
      if (data.prefs && typeof data.prefs === 'object') {
        if (typeof data.prefs.sound === 'boolean') state.prefs.sound = data.prefs.sound;
        if (typeof data.prefs.showNums === 'boolean') state.prefs.showNums = data.prefs.showNums;
        if (VALID_THEMES.has(data.prefs.boardTheme)) state.prefs.boardTheme = data.prefs.boardTheme;
        if (typeof data.prefs.bgTheme === 'string' && (data.prefs.bgTheme === 'custom' || Object.hasOwn(BG_PRESETS, data.prefs.bgTheme))) {
          state.prefs.bgTheme = data.prefs.bgTheme;
        }
        if (typeof data.prefs.bgCustom === 'string' && /^#[0-9a-f]{6}$/i.test(data.prefs.bgCustom)) {
          state.prefs.bgCustom = data.prefs.bgCustom.toLowerCase();
        }
        if (VALID_PROFILES.has(data.prefs.evalProfile)) state.prefs.evalProfile = data.prefs.evalProfile;
      }
      if (data.solo && typeof data.solo === 'object' && typeof data.solo.startFen === 'string') {
        const st0 = E.fromFEN(data.solo.startFen);
        if (st0) {
          const hist = [st0];
          const mvs = [];
          let cur = st0;
          let ok = true;
          const rawMoves = Array.isArray(data.solo.moves) ? data.solo.moves : [];
          for (const tok of rawMoves) {
            if (typeof tok !== 'string') { ok = false; break; }
            const m = E.parsePDNMove(cur, tok);
            if (!m) { ok = false; break; }
            mvs.push(m);
            cur = E.applyMove(cur, m);
            hist.push(cur);
          }
          if (ok) {
            state.startState = st0;
            state.history = hist;
            state.moves = mvs;
            const vp = Number.isInteger(data.solo.viewPly) ? data.solo.viewPly : hist.length - 1;
            state.viewPly = Math.min(hist.length - 1, Math.max(0, vp));
          }
        }
      }
    } catch { /* ignore corrupt storage and fall back to defaults */ }
  }

  function applyPrefsToUI() {
    document.body.setAttribute('data-board-theme', state.prefs.boardTheme || 'pine');
    applyBgTheme(state.prefs.bgTheme || 'warm', state.prefs.bgCustom || '#f4f1e8');
    if ($('soundToggle')) $('soundToggle').checked = !!state.prefs.sound;
    if ($('showNumsToggle')) $('showNumsToggle').checked = !!state.prefs.showNums;
    if ($('boardThemeSelect')) $('boardThemeSelect').value = state.prefs.boardTheme || 'pine';
    if ($('evalProfileSelect')) $('evalProfileSelect').value = state.prefs.evalProfile || 'fast';
    if ($('evalProfileQuick')) $('evalProfileQuick').value = state.prefs.evalProfile || 'fast';
  }

  // --- Board SVG Rendering ---
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  }

  // Map logical (r, c) -> visual (vr, vc).
  // flipped === false: Black (rows 0..2) is at BOTTOM (vr = 7 - r, vc = 7 - c) so Black advances upward!
  // flipped === true:  White (rows 5..7) is at BOTTOM (vr = r, vc = c) so White advances upward!
  function toVisualRC(r, c) {
    return state.flipped ? [r, c] : [7 - r, 7 - c];
  }

  function sqCenter(sq) {
    const [r, c] = E.SQ_TO_RC[sq];
    const [vr, vc] = toVisualRC(r, c);
    return [24 + vc * 54 + 27, 24 + vr * 54 + 27];
  }

  function renderBoard() {
    const svg = $('boardSvg');
    if (!svg) return;
    svg.textContent = '';

    const PAD = 24;
    const CELL = 54;
    const BOARD = CELL * 8; // 432 -> 432 + 48 = 480

    // Outer frame
    svg.appendChild(svgEl('rect', {
      x: 0, y: 0, width: 480, height: 480, rx: 14,
      fill: 'var(--board-frame)'
    }));
    svg.appendChild(svgEl('rect', {
      x: PAD - 2, y: PAD - 2, width: BOARD + 4, height: BOARD + 4, rx: 6,
      fill: '#23201b'
    }));

    const boardState = state.mode === 'setup' ? state.setupBoard : currentBoard();
    const legal = state.mode === 'setup' ? [] : E.generateLegalMoves(boardState);
    const hasCap = legal.length > 0 && legal[0].captures.length > 0;
    const lastMove = state.mode !== 'setup' && state.viewPly > 0 ? state.moves[state.viewPly - 1] : null;

    // Collect forced-capture source squares & selected targets
    const forcedFromSet = new Set();
    if (hasCap && !currentStatus().over && state.mode !== 'spectate') {
      for (const m of legal) forcedFromSet.add(m.from);
    }

    const selectedMoves = state.selectedSq !== null
      ? legal.filter(m => m.from === state.selectedSq)
      : [];
    const targetSqSet = new Set(selectedMoves.map(m => m.to));

    // Draw 8x8 squares
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const [vr, vc] = toVisualRC(r, c);
        const x = PAD + vc * CELL;
        const y = PAD + vr * CELL;
        const isDark = (r + c) % 2 === 1;
        const sq = isDark ? E.RC_TO_SQ[r][c] : -1;

        const sqRect = svgEl('rect', {
          x, y, width: CELL, height: CELL,
          fill: isDark ? 'var(--sq-dark)' : 'var(--sq-light)'
        });
        if (isDark) {
          sqRect.style.cursor = 'pointer';
          sqRect.addEventListener('click', () => onSquareClick(sq));
        }
        svg.appendChild(sqRect);

        // Last move highlight
        if (lastMove && isDark && (sq === lastMove.from || sq === lastMove.to)) {
          svg.appendChild(svgEl('rect', {
            x: x + 2, y: y + 2, width: CELL - 4, height: CELL - 4, rx: 4,
            fill: sq === lastMove.to ? 'rgba(244, 200, 76, 0.36)' : 'rgba(244, 200, 76, 0.20)',
            'pointer-events': 'none'
          }));
        }

        // PDN square numbers (1..32)
        if (isDark && state.prefs.showNums) {
          const numTxt = svgEl('text', {
            x: x + 4, y: y + 12.5,
            fill: 'rgba(255, 255, 255, 0.78)',
            'font-size': '10',
            'font-weight': '700',
            'pointer-events': 'none'
          });
          numTxt.textContent = String(sq + 1);
          svg.appendChild(numTxt);
        }
      }
    }

    // Draw multi-jump paths for selected piece
    for (const m of selectedMoves) {
      if (m.path.length > 2) {
        const pts = m.path.map(s => sqCenter(s).join(',')).join(' ');
        svg.appendChild(svgEl('polyline', {
          points: pts,
          fill: 'none',
          stroke: 'rgba(255, 224, 118, 0.85)',
          'stroke-width': 3,
          'stroke-dasharray': '5 4',
          'pointer-events': 'none'
        }));
      }
    }

    // Draw pieces
    for (let sq = 0; sq < 32; sq++) {
      const p = E.pieceAt(boardState, sq);
      if (!p) continue;
      const [cx, cy] = sqCenter(sq);
      const isBlack = p === 'b' || p === 'B';
      const isKing = p === 'B' || p === 'W';

      const g = svgEl('g', { style: 'cursor:pointer' });
      g.addEventListener('click', () => onSquareClick(sq));

      // Forced capture subtle amber aura
      if (forcedFromSet.has(sq)) {
        g.appendChild(svgEl('circle', {
          cx, cy, r: 23.5,
          fill: 'none',
          stroke: '#f2b84b',
          'stroke-width': 2.5,
          'stroke-dasharray': '4 3'
        }));
      }

      // Selected aura
      if (state.selectedSq === sq) {
        g.appendChild(svgEl('circle', {
          cx, cy, r: 24,
          fill: 'none',
          stroke: '#ffe37a',
          'stroke-width': 3.2
        }));
      }

      // Drop shadow
      g.appendChild(svgEl('circle', {
        cx: cx + 1, cy: cy + 2.5, r: 20.5,
        fill: 'rgba(0,0,0,0.34)'
      }));

      // Main disc
      g.appendChild(svgEl('circle', {
        cx, cy, r: 20.5,
        fill: isBlack ? '#242320' : '#f4eee0',
        stroke: isBlack ? '#0f0e0c' : '#b7aa92',
        'stroke-width': 1.8
      }));

      // Inner concentric ridge
      g.appendChild(svgEl('circle', {
        cx, cy, r: 15.2,
        fill: 'none',
        stroke: isBlack ? 'rgba(255,255,255,0.16)' : 'rgba(92,76,54,0.22)',
        'stroke-width': 1.4
      }));

      // King crown emblem
      if (isKing) {
        g.appendChild(svgEl('circle', {
          cx, cy, r: 11.5,
          fill: isBlack ? 'rgba(217,168,78,0.16)' : 'rgba(181,134,42,0.16)',
          stroke: isBlack ? '#e2b457' : '#a87522',
          'stroke-width': 1.4
        }));
        // Crisp 3-point crown path
        g.appendChild(svgEl('path', {
          d: `M${cx - 8},${cy + 5} L${cx - 9},${cy - 4} L${cx - 4},${cy} L${cx},${cy - 6.5} L${cx + 4},${cy} L${cx + 9},${cy - 4} L${cx + 8},${cy + 5} Z`,
          fill: isBlack ? '#eab955' : '#b57f24',
          stroke: isBlack ? '#6b4d14' : '#634310',
          'stroke-width': 0.9,
          'stroke-linejoin': 'round'
        }));
      }

      svg.appendChild(g);
    }

    // Legal destination markers
    for (const toSq of targetSqSet) {
      const [cx, cy] = sqCenter(toSq);
      const hitG = svgEl('g', { style: 'cursor:pointer' });
      hitG.addEventListener('click', () => onSquareClick(toSq));
      hitG.appendChild(svgEl('circle', {
        cx, cy, r: 22, fill: 'transparent'
      }));
      hitG.appendChild(svgEl('circle', {
        cx, cy, r: 8.5,
        fill: hasCap ? 'rgba(242, 166, 56, 0.88)' : 'rgba(255, 255, 255, 0.78)',
        stroke: '#24352d',
        'stroke-width': 2
      }));
      svg.appendChild(hitG);
    }

    // Evaluation arrows overlay
    if (state.evalActive && state.evalData && state.evalData.candidates && state.evalData.candidates.length > 0 && state.mode !== 'setup') {
      const topCands = state.evalData.candidates.slice(0, 2);
      topCands.forEach((cand, idx) => {
        if (!cand.move) return;
        const [x1, y1] = sqCenter(cand.move.from);
        const [x2, y2] = sqCenter(cand.move.to);
        const dx = x2 - x1, dy = y2 - y1;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        const ex = x2 - ux * 10, ey = y2 - uy * 10;
        const color = idx === 0 ? 'rgba(56, 168, 108, 0.92)' : 'rgba(84, 146, 212, 0.78)';

        svg.appendChild(svgEl('line', {
          x1: x1 + ux * 10, y1: y1 + uy * 10, x2: ex, y2: ey,
          stroke: color,
          'stroke-width': idx === 0 ? 5.5 : 3.5,
          'stroke-linecap': 'round',
          'pointer-events': 'none'
        }));
        // Arrowhead
        const px = -uy * 7, py = ux * 7;
        svg.appendChild(svgEl('polygon', {
          points: `${x2},${y2} ${ex - ux * 6 + px},${ey - uy * 6 + py} ${ex - ux * 6 - px},${ey - uy * 6 - py}`,
          fill: color,
          'pointer-events': 'none'
        }));
        // Score badge near destination
        const badgeLabel = cand.exactOutcome === 'win' ? t('evalExactWin')
          : cand.exactOutcome === 'loss' ? t('evalExactLoss')
          : `${cand.winPct}%`;
        const bx = x2, by = y2 - 14;
        svg.appendChild(svgEl('rect', {
          x: bx - 22, y: by - 10, width: 44, height: 18, rx: 9,
          fill: idx === 0 ? '#1d4d36' : '#254a73',
          stroke: '#ffffff',
          'stroke-width': 1,
          'pointer-events': 'none'
        }));
        const bTxt = svgEl('text', {
          x: bx, y: by + 3,
          fill: '#ffffff',
          'font-size': '10',
          'font-weight': '700',
          'text-anchor': 'middle',
          'pointer-events': 'none'
        });
        bTxt.textContent = badgeLabel;
        svg.appendChild(bTxt);
      });
    }
  }

  // --- Interaction ---
  function canHumanMoveNow() {
    if (state.mode === 'setup' || state.mode === 'spectate') return false;
    if (state.aiBusy) return false;
    if (currentStatus().over) return false;
    const st = currentBoard();
    if (state.mode === 'study') return state.studyGuess;
    if (state.mode === 'solo') return st.turn === state.humanSide || isViewingHistory();
    if (state.mode === 'local') return true;
    if (state.mode === 'online') return state.pvpConnected && !isViewingHistory() && st.turn === state.pvpMySide;
    return false;
  }

  function onSquareClick(sq) {
    if (state.mode === 'setup') {
      applySetupBrush(sq);
      return;
    }
    if (!canHumanMoveNow()) return;

    const st = currentBoard();
    const legal = E.generateLegalMoves(st);
    const clickedPiece = E.pieceAt(st, sq);
    const isOwnPiece = clickedPiece && ((st.turn === E.BLACK && (clickedPiece === 'b' || clickedPiece === 'B'))
      || (st.turn === E.WHITE && (clickedPiece === 'w' || clickedPiece === 'W')));

    if (state.selectedSq !== null) {
      const matching = legal.filter(m => m.from === state.selectedSq && m.to === sq);
      if (matching.length > 0) {
        if (state.mode === 'study' && state.studyGuess) {
          handleStudyGuess(matching[0]);
        } else {
          commitMove(matching[0], true);
        }
        return;
      }
      // Also allow clicking an intermediate jump square if unique
      const viaMid = legal.filter(m => m.from === state.selectedSq && m.path.includes(sq) && sq !== state.selectedSq);
      if (viaMid.length === 1) {
        if (state.mode === 'study' && state.studyGuess) {
          handleStudyGuess(viaMid[0]);
        } else {
          commitMove(viaMid[0], true);
        }
        return;
      }
    }

    if (isOwnPiece) {
      const hasMoves = legal.some(m => m.from === sq);
      if (!hasMoves && E.hasAnyCapture(st)) {
        showToast(t('mustCapture'), $('boardWrap'));
      }
      state.selectedSq = hasMoves ? (state.selectedSq === sq ? null : sq) : null;
      renderBoard();
    } else {
      state.selectedSq = null;
      renderBoard();
    }
  }

  function commitMove(move, isLocalAction = false) {
    // If branching from history, truncate future moves
    if (isViewingHistory()) {
      state.history = state.history.slice(0, state.viewPly + 1);
      state.moves = state.moves.slice(0, state.viewPly);
      state.gameResult = null;
    }
    const prev = currentBoard();
    const next = E.applyMove(prev, move);
    state.moves.push(move);
    state.history.push(next);
    state.viewPly = state.history.length - 1;
    state.selectedSq = null;
    state.evalData = null;

    playTap(move.captures.length > 0, move.promote);

    if (state.mode === 'local' && state.pvpLocalOrient === 'flip') {
      state.flipped = next.turn === E.WHITE;
    }

    if (state.mode === 'online' && isLocalAction && state.pvpSession) {
      state.pvpSession.send({ type: 'move', pdn: E.moveToPDN(move), ply: state.moves.length });
      broadcastSpectatorSync();
    }

    saveState();
    renderAll();

    if (state.evalActive) triggerEval();

    if (state.mode === 'solo' && !currentStatus().over && next.turn !== state.humanSide) {
      scheduleAiMove();
    }
  }

  function scheduleAiMove() {
    clearTimeout(state.aiTimer);
    if (state.mode !== 'solo' || currentStatus().over) return;
    state.aiBusy = true;
    renderStatus();
    const scheduledGame = currentBoard();
    const timer = state.aiTimer = setTimeout(() => {
      if (state.aiTimer !== timer || currentBoard() !== scheduledGame || state.mode !== 'solo' || scheduledGame.turn === state.humanSide) return;
      state.aiBusy = false;
      if (state.mode !== 'solo' || currentStatus().over || isViewingHistory()) {
        renderAll();
        return;
      }
      const st = currentBoard();
      const bookKey = state.moves.length <= 6 ? state.moves.map(E.moveToPDN).join(' ') : '';
      const mv = AI.chooseMove(st, state.level, { bookKey });
      if (mv) commitMove(mv, false);
      else renderAll();
    }, 90);
  }

  function triggerEval() {
    if (!state.evalActive) return;
    const runId = ++state.evalRunId;
    const st = currentBoard();
    const oppLevel = state.mode === 'solo' ? state.level : null;
    const profile = state.prefs.evalProfile || 'fast';
    AI.evaluateMovesAsync(st, { profile, opponentLevel: oppLevel }).then(res => {
      if (runId !== state.evalRunId || !state.evalActive) return;
      state.evalData = res;
      renderBoard();
      renderStatus();
    });
  }

  // --- Move Log Rendering ---
  function renderMoveLog() {
    const el = $('moveLog');
    if (!el) return;
    el.textContent = '';
    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'move-chip' + (state.viewPly === 0 ? ' active' : '');
    startBtn.textContent = t('studyStartChip');
    startBtn.addEventListener('click', () => jumpToPly(0));
    el.appendChild(startBtn);

    for (let i = 0; i < state.moves.length; i++) {
      const m = state.moves[i];
      const ply = i + 1;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'move-chip'
        + (state.viewPly === ply ? ' active' : '')
        + (ply > state.viewPly ? ' is-future' : '');
      const numPrefix = (i % 2 === 0) ? `${Math.floor(i / 2) + 1}. ` : '';
      chip.textContent = numPrefix + E.moveToPDN(m);
      if (m.captures.length > 0) {
        const tag = document.createElement('span');
        tag.className = 'cap-tag';
        tag.textContent = `×${m.captures.length}`;
        chip.appendChild(tag);
      }
      chip.addEventListener('click', () => jumpToPly(ply));
      el.appendChild(chip);
    }

    const active = el.querySelector('.move-chip.active');
    if (active && active.scrollIntoView) {
      active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function jumpToPly(ply) {
    clearTimeout(state.aiTimer);
    state.aiBusy = false;
    state.viewPly = Math.max(0, Math.min(state.history.length - 1, ply));
    state.selectedSq = null;
    state.evalData = null;
    if (state.mode === 'local' && state.pvpLocalOrient === 'flip') {
      state.flipped = currentBoard().turn === E.WHITE;
    }
    renderAll();
    if (state.evalActive) triggerEval();
  }

  // --- Status & Mode Badges ---
  function renderStatus() {
    const badge = $('modeBadge');
    const txt = $('statusText');
    const meta = $('statusMeta');
    const resumeBtn = $('resumeAiBtn');
    const backStudyBtn = $('backToStudyBtn');

    if (badge) {
      badge.className = 'mode-badge';
      if (state.mode === 'solo') badge.textContent = t('modeSolo');
      else if (state.mode === 'local') { badge.textContent = t('modeLocal'); badge.classList.add('is-pvp'); }
      else if (state.mode === 'online') { badge.textContent = t('modeOnline'); badge.classList.add('is-pvp'); }
      else if (state.mode === 'spectate') { badge.textContent = t('modeSpectate'); badge.classList.add('is-pvp'); }
      else if (state.mode === 'study') { badge.textContent = t('modeStudy'); badge.classList.add('is-study'); }
      else if (state.mode === 'setup') { badge.textContent = t('modeSetup'); badge.classList.add('is-endgame'); }
    }

    if (resumeBtn) {
      resumeBtn.hidden = !(state.mode === 'solo' && !currentStatus().over && (isViewingHistory() || currentBoard().turn !== state.humanSide) && !state.aiBusy);
    }
    if (backStudyBtn) {
      backStudyBtn.hidden = !(state.mode === 'solo' && state.studyReturnSnapshot);
    }

    if (state.mode === 'setup') {
      txt.textContent = t('modeSetup');
      meta.textContent = `B:${E.popcount(state.setupBoard.b)} W:${E.popcount(state.setupBoard.w)}`;
      return;
    }

    const st = currentBoard();
    const gs = currentStatus();
    const resultShareBtn = $('resultShareBtn');
    if (resultShareBtn) resultShareBtn.hidden = !gs.over;
    const canAct2P = !gs.over && ((state.mode === 'online' && state.pvpConnected) || state.mode === 'local');
    const quickDrawBtn = $('quickDrawBtn');
    const quickResignBtn = $('quickResignBtn');
    if (quickDrawBtn) quickDrawBtn.hidden = !canAct2P;
    if (quickResignBtn) quickResignBtn.hidden = !canAct2P;
    if (!canAct2P) resetConfirmActions();
    txt.classList.remove('check-alert', 'is-capture');
    if (gs.over) {
      if (gs.reason === 'resign') {
        txt.textContent = gs.winner === E.BLACK ? t('resignedWhite') : t('resignedBlack');
      } else if (gs.reason === 'agreedDraw') {
        txt.textContent = t('drawAgreed');
      } else if (gs.reason === 'fortyMove') {
        txt.textContent = t('drawForty');
      } else if (gs.reason === 'repetition') {
        txt.textContent = t('drawRep');
      } else {
        txt.textContent = gs.winner === E.BLACK ? t('winBlack') : t('winWhite');
      }
    } else if (state.aiBusy) {
      txt.textContent = t('aiThinking');
    } else {
      const turnLabel = st.turn === E.BLACK ? t('turnBlack') : t('turnWhite');
      const mustCap = E.hasAnyCapture(st);
      if (mustCap) txt.classList.add('is-capture');
      txt.textContent = turnLabel + (mustCap ? ` · ${t('mustCapture')}` : '');
    }

    if (state.evalActive && state.evalData && state.evalData.candidates.length > 0) {
      const top = state.evalData.candidates[0];
      const lbl = top.exactOutcome === 'win' ? t('evalExactWin')
        : top.exactOutcome === 'loss' ? t('evalExactLoss')
        : `${top.winPct}%`;
      meta.textContent = `${top.pdn} · ${lbl} (d${state.evalData.depth})`;
    } else {
      meta.textContent = `●${E.popcount(st.b)} ○${E.popcount(st.w)} · #${state.viewPly}`;
    }
  }

  function renderControls() {
    const isSetup = state.mode === 'setup';
    const isStudy = state.mode === 'study';
    const isOnline = state.mode === 'online' || state.mode === 'spectate';
    const isLocal = state.mode === 'local';

    $('playBar').hidden = isSetup || isStudy;
    $('setupBar').hidden = !isSetup;
    $('studyBar').hidden = !isStudy;
    $('moveLog').hidden = isSetup || isStudy || state.moves.length === 0;
    $('levelSelect').hidden = state.mode !== 'solo';
    $('localOrientSelect').hidden = !isLocal;
    $('pvpRulesBtn').hidden = !isOnline;
    $('pvpRoomBadge').hidden = !isOnline;

    if (isOnline && $('pvpRoomBadge')) {
      const specSuffix = state.pvpSpectatorCount > 0 ? ` 👁${state.pvpSpectatorCount}` : '';
      $('pvpRoomBadge').textContent = `#${state.pvpRoomCode}${specSuffix}`;
    }

    // Undo/Redo/Swap/Eval button states
    $('undoBtn').disabled = state.viewPly === 0 || state.aiBusy || state.mode === 'spectate';
    $('redoBtn').disabled = state.viewPly >= state.history.length - 1 || state.aiBusy || state.mode === 'spectate';

    // AI assist permission in 2P modes
    let evalAllowed = true;
    if (state.mode === 'local') {
      evalAllowed = BoardPvP.canUseAssist(state.pvpRules, currentBoard().turn);
    } else if (state.mode === 'online') {
      evalAllowed = BoardPvP.canUseAssist(state.pvpRules, state.pvpMySide);
    }
    const evalOpen = state.evalActive && evalAllowed;
    $('evalBtn').disabled = !evalAllowed;
    $('evalBtn').setAttribute('aria-pressed', String(evalOpen));
    $('playBar').classList.toggle('eval-open', evalOpen);
    if ($('evalProfileQuick')) $('evalProfileQuick').hidden = !evalOpen;
    if ($('evalSlot')) {
      $('evalSlot').classList.toggle('is-single', !evalOpen);
      $('evalSlot').classList.toggle('is-pair', evalOpen);
    }
    $('studyEvalBtn').setAttribute('aria-pressed', String(state.evalActive));
  }

  function updateEvalBar() {
    const bar = $('evalBar');
    const fill = $('evalBarFill');
    if (!bar || !fill) return;
    const hideForGuess = state.mode === 'study' && state.studyGuess;
    if (!state.evalActive || hideForGuess || !state.evalData || !state.evalData.candidates || !state.evalData.candidates.length || state.mode === 'setup') {
      bar.hidden = true;
      return;
    }
    const top = state.evalData.candidates[0];
    const rawPct = Math.max(2, Math.min(98, Number(top.winPct) || 50));
    const st = currentBoard();
    const blackPct = st.turn === E.BLACK ? rawPct : (100 - rawPct);
    bar.hidden = false;
    if (window.innerWidth < 720) {
      fill.style.width = blackPct.toFixed(1) + '%';
      fill.style.height = '100%';
    } else {
      fill.style.height = blackPct.toFixed(1) + '%';
      fill.style.width = '100%';
    }
  }

  function renderAll() {
    renderBoard();
    renderMoveLog();
    renderStatus();
    renderControls();
    updateEvalBar();
    const revStrip = $('reviewStrip');
    if (revStrip) {
      const canRev = (state.mode === 'solo' || state.mode === 'local') && currentStatus().over && state.moves.length >= 2;
      revStrip.hidden = !canRev;
      if (!canRev && $('reviewResults')) $('reviewResults').hidden = true;
    }
    if (state.mode === 'study') renderStudyBar();
    if (state.mode === 'setup') renderSetupBar();
  }

  function runPostGameReview() {
    if (reviewRunning || state.moves.length < 2) return;
    reviewRunning = true;
    const btn = $('reviewMistakesBtn');
    const prog = $('reviewProgress');
    const resBox = $('reviewResults');
    const closeBtn = $('reviewCloseBtn');
    if (btn) btn.disabled = true;
    if (prog) { prog.hidden = false; prog.textContent = `0 / ${state.moves.length}`; }
    if (resBox) resBox.hidden = true;

    const total = state.moves.length;
    const scores = new Array(total + 1).fill(50);
    let idx = 0;
    function step() {
      const st = state.history[idx];
      let bPct = 50;
      if (st) {
        const gs = E.getGameStatus(st, new Map());
        if (gs.over) bPct = gs.winner === E.BLACK ? 100 : (gs.winner === E.WHITE ? 0 : 50);
        else {
          try {
            const ev = AI.evaluatePosition(st, { profile: 'fast', opponentLevel: 6 });
            const raw = ev ? (Number(ev.winPct) || 50) : 50;
            bPct = st.turn === E.BLACK ? raw : (100 - raw);
          } catch {}
        }
      }
      scores[idx] = Math.max(0, Math.min(100, bPct));
      idx++;
      if (prog) prog.textContent = `${Math.min(idx, total)} / ${total}`;
      if (idx <= total) { setTimeout(step, 8); return; }

      reviewRunning = false;
      if (btn) btn.disabled = false;
      if (prog) prog.hidden = true;
      if (closeBtn) closeBtn.hidden = false;
      if (resBox) resBox.hidden = false;

      const chart = $('reviewChart');
      if (chart) {
        chart.textContent = '';
        chart.appendChild(svgEl('line', { x1: 0, y1: 22, x2: 280, y2: 22, stroke: 'var(--line)', 'stroke-dasharray': '3 3', 'stroke-width': 1 }));
        const pts = scores.map((s, i) => `${((i / Math.max(1, total)) * 276 + 2).toFixed(1)},${(42 - (s / 100) * 40).toFixed(1)}`).join(' ');
        chart.appendChild(svgEl('polyline', { fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, points: pts }));
      }
      const drops = [];
      for (let i = 0; i < total; i++) {
        const isBlack = state.history[i].turn === E.BLACK;
        const drop = isBlack ? (scores[i] - scores[i + 1]) : (scores[i + 1] - scores[i]);
        if (drop > 2) drops.push({ ply: i, pdn: E.moveToPDN(state.moves[i]), drop });
      }
      drops.sort((a, b) => b.drop - a.drop);
      const list = $('reviewList');
      if (list) {
        list.textContent = '';
        const top3 = drops.slice(0, 3);
        if (!top3.length) {
          const ok = document.createElement('div');
          ok.className = 'muted';
          ok.textContent = t('reviewNoMistakes');
          list.appendChild(ok);
        } else {
          for (const d of top3) {
            saveMistake({
              id: `rev_${d.ply}_${d.pdn}`,
              fen: E.toFEN(state.history[d.ply]),
              title: `#${d.ply + 1} ${d.pdn}`,
              desc: t('reviewDropLabel').replace('{drop}', d.drop.toFixed(1))
            });
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'review-item';
            const l = document.createElement('span');
            l.textContent = `#${d.ply + 1} ${d.pdn}`;
            const r = document.createElement('span');
            r.className = 'review-drop';
            r.textContent = `-${d.drop.toFixed(1)}%`;
            row.append(l, r);
            row.addEventListener('click', () => jumpToPly(d.ply));
            list.appendChild(row);
          }
        }
      }
    }
    setTimeout(step, 8);
  }

  // --- Undo / Forward / Swap / New Game ---
  function handleUndo() {
    if (state.mode === 'online') {
      if (state.pvpRules.undo === 'none') { showToast(t('pvpUndoNone'), $('undoBtn')); return; }
      if (state.pvpSession) state.pvpSession.send({ type: 'req_undo' });
      showToast(t('pvpWaiting'), $('undoBtn'));
      return;
    }
    if (state.viewPly === 0) return;
    clearTimeout(state.aiTimer);
    state.aiBusy = false;
    if (state.mode === 'solo' && state.viewPly >= 2 && currentBoard().turn === state.humanSide) {
      state.viewPly -= 2;
    } else {
      state.viewPly -= 1;
    }
    state.selectedSq = null;
    state.evalData = null;
    if (state.mode === 'local' && state.pvpLocalOrient === 'flip') {
      state.flipped = currentBoard().turn === E.WHITE;
    }
    saveState();
    renderAll();
    if (state.evalActive) triggerEval();
  }

  function handleRedo() {
    if (state.viewPly >= state.history.length - 1) return;
    state.viewPly += 1;
    state.selectedSq = null;
    state.evalData = null;
    if (state.mode === 'local' && state.pvpLocalOrient === 'flip') {
      state.flipped = currentBoard().turn === E.WHITE;
    }
    saveState();
    renderAll();
    if (state.evalActive) triggerEval();
  }

  function handleSwap() {
    state.flipped = !state.flipped;
    if (state.mode === 'solo') {
      state.humanSide = E.opposite(state.humanSide);
      saveState();
      renderAll();
      if (!currentStatus().over && !isViewingHistory() && currentBoard().turn !== state.humanSide) {
        scheduleAiMove();
      }
    } else {
      renderAll();
    }
  }

  function startNewSoloGame(humanSide = state.humanSide, openingMode = state.openingMode, customStart = null) {
    closePvpSession();
    clearStudyTimer();
    clearTimeout(state.aiTimer);
    state.aiBusy = false;
    state.mode = 'solo';
    state.humanSide = humanSide;
    state.flipped = humanSide === E.WHITE;
    state.openingMode = openingMode;
    state.gameResult = null;
    state.selectedSq = null;
    state.evalData = null;
    state.studyReturnSnapshot = null;

    if (customStart) {
      state.startState = E.cloneState(customStart);
      state.history = [E.cloneState(customStart)];
      state.moves = [];
      state.viewPly = 0;
    } else if (openingMode === '3move') {
      const ballot = E.createThreeMoveState();
      state.startState = ballot.startState;
      state.history = [ballot.startState];
      state.moves = [];
      let cur = ballot.startState;
      for (const m of ballot.moves) {
        cur = E.applyMove(cur, m);
        state.moves.push(m);
        state.history.push(cur);
      }
      state.viewPly = state.history.length - 1;
    } else {
      state.startState = E.createInitialState();
      state.history = [E.createInitialState()];
      state.moves = [];
      state.viewPly = 0;
    }

    saveState();
    renderAll();
    if (!currentStatus().over && currentBoard().turn !== state.humanSide) {
      scheduleAiMove();
    }
  }

  // --- Endgame Setup Mode ---
  function enterSetupMode(initialBoard = null) {
    closePvpSession();
    clearStudyTimer();
    clearTimeout(state.aiTimer);
    state.aiBusy = false;
    state.mode = 'setup';
    state.setupBoard = E.cloneState(initialBoard || currentBoard());
    state.setupHumanSide = state.humanSide;
    state.selectedSq = null;
    state.evalActive = false;
    state.evalData = null;
    renderAll();
  }

  function applySetupBrush(sq) {
    const bit = (1 << sq) >>> 0;
    let { b, w, k } = state.setupBoard;
    b = (b & ~bit) >>> 0;
    w = (w & ~bit) >>> 0;
    k = (k & ~bit) >>> 0;
    const brush = state.setupBrush;
    if (brush === 'b') {
      b = (b | bit) >>> 0;
      if (E.PROMO_B_MASK & bit) k = (k | bit) >>> 0; // auto-crown if placed on back rank
    } else if (brush === 'B') {
      b = (b | bit) >>> 0; k = (k | bit) >>> 0;
    } else if (brush === 'w') {
      w = (w | bit) >>> 0;
      if (E.PROMO_W_MASK & bit) k = (k | bit) >>> 0;
    } else if (brush === 'W') {
      w = (w | bit) >>> 0; k = (k | bit) >>> 0;
    }
    state.setupBoard = { ...state.setupBoard, b, w, k };
    renderAll();
  }

  function renderSetupBar() {
    $('setupSideBtn').textContent = `${t('playAsLabel')}: ${state.setupHumanSide === E.BLACK ? t('sideBlack') : t('sideWhite')}`;
    $('setupTurnBtn').textContent = state.setupBoard.turn === E.BLACK ? t('turnBlack') : t('turnWhite');
    document.querySelectorAll('.ck-tray-btn').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.brush === state.setupBrush));
    });
  }

  // --- Study Mode ---
  function clearStudyTimer() {
    if (state.studyAutoTimer) {
      clearInterval(state.studyAutoTimer);
      state.studyAutoTimer = null;
    }
  }

  function openStudyLibrary() {
    renderStudyLibrary();
    $('studyDialog').showModal();
  }

  function renderStudyLibrary() {
    const catsEl = $('studyCats');
    const listEl = $('studyList');
    const isZh = currentLang.startsWith('zh');

    catsEl.textContent = '';
    for (const c of Classics.CATEGORIES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pill-btn' + (state.studyCat === c.id ? ' primary-btn' : '');
      b.textContent = isZh ? c.zh : c.en;
      b.addEventListener('click', () => {
        state.studyCat = c.id;
        renderStudyLibrary();
      });
      catsEl.appendChild(b);
    }
    const mb = document.createElement('button');
    mb.type = 'button';
    mb.className = 'pill-btn' + (state.studyCat === 'mistakes' ? ' primary-btn' : '');
    mb.textContent = t('cat_mistakes');
    mb.addEventListener('click', () => { state.studyCat = 'mistakes'; renderStudyLibrary(); });
    catsEl.appendChild(mb);

    listEl.textContent = '';
    if (state.studyCat === 'mistakes') {
      const mistakes = loadMistakes();
      if (!mistakes.length) {
        const empty = document.createElement('p');
        empty.className = 'muted';
        empty.textContent = t('mistakesEmpty');
        listEl.appendChild(empty);
        return;
      }
      for (const m of mistakes) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'menu-item';
        const title = document.createElement('strong');
        title.textContent = m.title;
        const desc = document.createElement('span');
        desc.textContent = m.desc || '';
        btn.append(title, desc);
        btn.addEventListener('click', () => {
          $('studyDialog').close();
          if (m.gameId) {
            const found = Classics.listGames('all', '').find(g => g.id === m.gameId);
            if (found) { loadStudyGame(found); jumpToPly(m.ply || 0); return; }
          }
          if (m.fen) {
            const st = E.fromFEN(m.fen);
            if (st) startNewSoloGame(st.turn, 'standard', st);
          }
        });
        listEl.appendChild(btn);
      }
      return;
    }

    const games = Classics.listGames(state.studyCat, state.studySearch);
    for (const g of games) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-item';
      const title = document.createElement('strong');
      title.textContent = isZh ? g.title.zh : g.title.en;
      const desc = document.createElement('span');
      desc.textContent = `${isZh ? g.note.zh : g.note.en} (${g.moves.length} ply)`;
      btn.appendChild(title);
      btn.appendChild(desc);
      btn.addEventListener('click', () => {
        $('studyDialog').close();
        loadStudyGame(g);
      });
      listEl.appendChild(btn);
    }
  }

  function loadStudyGame(game) {
    closePvpSession();
    clearStudyTimer();
    clearTimeout(state.aiTimer);
    state.aiBusy = false;
    state.mode = 'study';
    state.studyGame = game;
    state.studyGuess = false;
    state.studyReturnSnapshot = null;
    state.evalData = null;
    state.selectedSq = null;

    const st0 = game.fen ? E.fromFEN(game.fen) : E.createInitialState();
    const hist = [st0];
    const mvs = [];
    let cur = st0;
    for (const tok of game.moves) {
      const m = typeof tok === 'string' ? E.parsePDNMove(cur, tok) : tok;
      if (!m) break;
      mvs.push(m);
      cur = E.applyMove(cur, m);
      hist.push(cur);
    }
    state.startState = st0;
    state.history = hist;
    state.moves = mvs;
    state.viewPly = 0;
    state.flipped = st0.turn === E.WHITE;
    $('studyStatus').textContent = '';
    renderAll();
    if (state.evalActive) triggerEval();
  }

  function handleStudyGuess(move) {
    const expected = state.moves[state.viewPly];
    if (!expected) return;
    if (E.moveToPDN(move) === E.moveToPDN(expected)) {
      $('studyStatus').textContent = t('studyGuessRight');
      state.viewPly++;
      state.selectedSq = null;
      playTap(move.captures.length > 0, move.promote);
      renderAll();
      return;
    }
    let isGoodAlt = false;
    try {
      const cur = currentBoard();
      const evExp = AI.evaluatePosition(E.applyMove(cur, expected), { profile: 'fast', opponentLevel: 6 });
      const evAlt = AI.evaluatePosition(E.applyMove(cur, move), { profile: 'fast', opponentLevel: 6 });
      if (evExp && evAlt && Math.abs((Number(evExp.winPct) || 50) - (Number(evAlt.winPct) || 50)) <= 3) isGoodAlt = true;
    } catch {}
    if (isGoodAlt) {
      $('studyStatus').textContent = t('studyGuessGood').replace('{move}', E.moveToPDN(expected));
      state.viewPly++;
      state.selectedSq = null;
      playTap(move.captures.length > 0, move.promote);
      renderAll();
      return;
    }
    saveMistake({
      id: `study_${state.studyGame ? state.studyGame.id : 'g'}_${state.viewPly}`,
      gameId: state.studyGame ? state.studyGame.id : null,
      ply: state.viewPly,
      fen: E.toFEN(currentBoard()),
      title: `${state.studyGame ? (currentLang.startsWith('zh') ? state.studyGame.title.zh : state.studyGame.title.en) : ''} · #${state.viewPly + 1}`,
      desc: t('studyGuessWrong') + E.moveToPDN(expected)
    });
    $('studyStatus').textContent = t('studyGuessWrong') + E.moveToPDN(expected);
    state.selectedSq = null;
    renderBoard();
  }

  function renderStudyBar() {
    if (!state.studyGame) return;
    const isZh = currentLang.startsWith('zh');
    $('studyTitle').textContent = isZh ? state.studyGame.title.zh : state.studyGame.title.en;
    const noteEl = $('studyNote');
    const noteTxt = isZh ? state.studyGame.note.zh : state.studyGame.note.en;
    noteEl.textContent = noteTxt;
    noteEl.hidden = !noteTxt;

    const movesEl = $('studyMoves');
    movesEl.textContent = '';
    const startChip = document.createElement('button');
    startChip.type = 'button';
    startChip.className = 'move-chip' + (state.viewPly === 0 ? ' active' : '');
    startChip.textContent = t('studyStartChip');
    startChip.addEventListener('click', () => jumpToPly(0));
    movesEl.appendChild(startChip);

    for (let i = 0; i < state.moves.length; i++) {
      const ply = i + 1;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'move-chip' + (state.viewPly === ply ? ' active' : '');
      chip.textContent = (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : '') + E.moveToPDN(state.moves[i]);
      chip.addEventListener('click', () => jumpToPly(ply));
      movesEl.appendChild(chip);
    }

    const playBtn = $('studyPlayBtn');
    const playing = !!state.studyAutoTimer;
    playBtn.setAttribute('aria-pressed', String(playing));
    const playIcon = playBtn.querySelector('.btn-icon');
    const playLbl = playBtn.querySelector('.btn-label');
    if (playIcon) playIcon.textContent = playing ? '⏸' : '▶';
    if (playLbl) playLbl.textContent = playing ? t('studyPause') : t('studyPlay');
    $('studyGuessBtn').setAttribute('aria-pressed', String(state.studyGuess));
    const activeChip = movesEl.querySelector('.move-chip.active');
    if (activeChip && activeChip.scrollIntoView) {
      activeChip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  // --- Notation / Sharing / QR ---
  function buildShareUrl(kind = 'endgame') {
    const base = location.origin && location.origin !== 'null'
      ? location.origin + location.pathname
      : CFG.publicUrl;
    const u = new URL(base);
    if (kind === 'room' && state.pvpRoomCode) {
      u.searchParams.set('room', state.pvpRoomCode);
      return u.href;
    }
    if (kind === 'study' && state.moves.length > 0) {
      u.searchParams.set('pdn', state.moves.map(E.moveToPDN).join(' '));
      const std = E.createInitialState();
      if (E.posKey(state.startState) !== E.posKey(std)) {
        u.searchParams.set('fen', E.toFEN(state.startState));
      }
      return u.href;
    }
    const board = state.mode === 'setup' ? state.setupBoard : currentBoard();
    u.searchParams.set('fen', E.toFEN(board));
    return u.href;
  }

  function renderQrInto(container, text) {
    if (!container) return;
    container.textContent = '';
    try {
      // QrEncode is a direct function returning SVG markup
      const svgStr = QrEncode(text, 'svg', { ecc: 'medium', border: 2 });
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgStr, 'image/svg+xml');
      const svgNode = doc.documentElement;
      if (svgNode && svgNode.tagName.toLowerCase() === 'svg') {
        svgNode.setAttribute('width', '220');
        svgNode.setAttribute('height', '220');
        container.appendChild(document.importNode(svgNode, true));
      }
    } catch {
      container.textContent = text;
    }
  }

  function openQrDialog(url) {
    renderQrInto($('qrBox'), url);
    $('qrDialog').showModal();
  }

  function openNotationDialog(viewMode = 'notation') {
    const isShare = viewMode === 'share';
    const isOnline = state.mode === 'online' || state.mode === 'spectate';
    const titleEl = $('notationDialogTitle');
    if (titleEl) titleEl.textContent = t(isShare ? 'shareTitle' : 'notationTitle');
    if ($('exportSectionHeading')) $('exportSectionHeading').hidden = isShare;
    if ($('shareAppBtn')) $('shareAppBtn').hidden = !isShare;
    if ($('exportRoomBox')) $('exportRoomBox').hidden = !(isShare && isOnline);
    if ($('exportShareGroup')) $('exportShareGroup').hidden = !isShare;
    if ($('switchToNotationBtn')) $('switchToNotationBtn').hidden = !isShare;
    if ($('exportNotationGroup')) $('exportNotationGroup').hidden = isShare;
    if ($('importSection')) $('importSection').hidden = isShare;
    $('exportStatus').textContent = '';
    $('importStatus').textContent = '';
    const dlg = $('notationDialog');
    if (!dlg.open) dlg.showModal();
  }

  // Two-step confirmation for destructive quick actions (R099)
  let confirmState = { key: null, timer: null };
  function resetConfirmActions() {
    clearTimeout(confirmState.timer);
    confirmState.key = null;
    const rb = $('quickResignBtn');
    const db = $('quickDrawBtn');
    if (rb) { rb.classList.remove('is-confirming'); rb.textContent = t('pvpResign'); }
    if (db) { db.classList.remove('is-confirming'); db.textContent = t('pvpOfferDraw'); }
  }

  function downloadPDNFile() {
    const pdn = E.exportPDN(state.startState, state.moves, {
      event: 'Checkers',
      black: state.mode === 'solo' && state.humanSide === E.WHITE ? `AI Lv.${state.level}` : 'Black',
      white: state.mode === 'solo' && state.humanSide === E.BLACK ? `AI Lv.${state.level}` : 'White'
    });
    const blob = new Blob([pdn], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', `${CFG.downloadPrefix}-${Date.now()}.txt`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(t('downloadPdn'), $('downloadPdnBtn'));
  }

  function handleImport(targetMode) {
    const raw = $('importInput').value;
    const parsed = E.importPDNOrFEN(raw);
    if (!parsed) {
      $('importStatus').textContent = t('invalidImport');
      return;
    }
    $('notationDialog').close();
    if (targetMode === 'setup') {
      let cur = parsed.startState;
      for (const m of parsed.moves) cur = E.applyMove(cur, m);
      enterSetupMode(cur);
      return;
    }
    if (targetMode === 'study') {
      loadStudyGame({
        id: 'imported',
        cat: 'master',
        title: { zh: '匯入棋譜', en: 'Imported Game' },
        note: { zh: '', en: '' },
        fen: E.toFEN(parsed.startState),
        moves: parsed.moves
      });
      return;
    }
    // Play now
    closePvpSession();
    clearStudyTimer();
    state.mode = 'solo';
    state.startState = parsed.startState;
    state.history = [parsed.startState];
    state.moves = [];
    let cur = parsed.startState;
    for (const m of parsed.moves) {
      cur = E.applyMove(cur, m);
      state.moves.push(m);
      state.history.push(cur);
    }
    state.viewPly = state.history.length - 1;
    state.humanSide = cur.turn;
    state.flipped = state.humanSide === E.WHITE;
    state.gameResult = null;
    saveState();
    renderAll();
  }

  // --- Online P2P & Same-Device 2P ---
  function closePvpSession() {
    if (state.pvpSession) {
      try { state.pvpSession.close(); } catch {}
      state.pvpSession = null;
    }
    state.pvpConnected = false;
    state.pvpSpectatorCount = 0;
    state.pvpPendingProposal = null;
    if ($('pvpConsentBanner')) $('pvpConsentBanner').hidden = true;
  }

  function broadcastSpectatorSync() {
    if (!state.pvpSession || state.pvpRole !== 'host') return;
    state.pvpSession.broadcastSpectators({
      type: 'sync',
      startFen: E.toFEN(state.startState),
      moves: state.moves.map(E.moveToPDN),
      rules: state.pvpRules
    });
  }

  function startOnlineHost() {
    clearTimeout(state.aiTimer);
    state.aiTimer = null;
    state.aiBusy = false;
    closePvpSession();
    const code = BoardPvP.generateRoomCode();
    state.pvpRoomCode = code;
    state.pvpRole = 'host';
    const sideSel = $('pvpSideB').getAttribute('aria-pressed') === 'true' ? E.BLACK
      : ($('pvpSideW').getAttribute('aria-pressed') === 'true' ? E.WHITE : (Math.random() < 0.5 ? E.BLACK : E.WHITE));
    state.pvpMySide = sideSel;
    state.pvpRules = BoardPvP.normalizeRules({
      undo: $('pvpUndoNone').getAttribute('aria-pressed') === 'true' ? 'none' : 'consent',
      assist: $('pvpAssistSelect').value
    });

    let startBoard = E.createInitialState();
    const posMode = $('pvpStartPosSelect').value;
    if (posMode === 'current') startBoard = E.cloneState(currentBoard());
    else if (posMode === 'fen') {
      const f = E.fromFEN($('pvpStartFenInput').value);
      if (f) startBoard = f;
    }

    state.mode = 'online';
    state.startState = startBoard;
    state.history = [startBoard];
    state.moves = [];
    state.viewPly = 0;
    state.flipped = state.pvpMySide === E.WHITE;
    state.gameResult = null;

    $('pvpCreatedCode').textContent = code;
    $('pvpCreatedBox').hidden = false;
    renderQrInto($('pvpQrBox'), buildShareUrl('room'));
    $('pvpLobbyStatus').textContent = t('pvpWaiting');

    state.pvpSession = BoardPvP.createRoom('checkers', code, {
      onStatus: (st, detail) => {
        if (st === 'connected') {
          state.pvpConnected = true;
          state.pvpSession.send({
            type: 'init',
            guestSide: E.opposite(state.pvpMySide),
            startFen: E.toFEN(state.startState),
            moves: state.moves.map(E.moveToPDN),
            rules: state.pvpRules
          });
          if ($('pvpDialog').open) $('pvpDialog').close();
          showToast(t('pvpConnected'));
          renderAll();
        } else if (st === 'disconnected') {
          state.pvpConnected = false;
          showToast(detail === 'self' ? t('pvpDisconnectedSelf') : t('pvpDisconnectedOpp'));
          renderAll();
        }
      },
      onMessage: msg => handlePvpMessage(msg),
      onSpectator: (peerId, count) => {
        state.pvpSpectatorCount = count;
        if (peerId) {
          state.pvpSession.sendToSpectator(peerId, {
            type: 'sync',
            startFen: E.toFEN(state.startState),
            moves: state.moves.map(E.moveToPDN),
            rules: state.pvpRules
          });
        }
        renderControls();
      }
    });
    renderAll();
  }

  function joinOnlineRoom(codeRaw) {
    const code = BoardPvP.sanitizeRoomCode(codeRaw);
    if (code.length < 4) return;
    clearTimeout(state.aiTimer);
    state.aiTimer = null;
    state.aiBusy = false;
    closePvpSession();
    state.pvpRoomCode = code;
    state.pvpRole = 'guest';
    state.mode = 'online';
    $('pvpLobbyStatus').textContent = t('pvpWaiting');

    state.pvpSession = BoardPvP.joinRoom('checkers', code, {
      onStatus: (st, detail) => {
        if (st === 'connected') {
          state.pvpConnected = true;
          if ($('pvpDialog').open) $('pvpDialog').close();
          showToast(t('pvpConnected'));
          renderAll();
        } else if (st === 'spectating') {
          state.mode = 'spectate';
          state.pvpRole = 'spectator';
          state.pvpConnected = true;
          if ($('pvpDialog').open) $('pvpDialog').close();
          renderAll();
        } else if (st === 'disconnected') {
          state.pvpConnected = false;
          showToast(detail === 'self' ? t('pvpDisconnectedSelf') : t('pvpDisconnectedOpp'));
          renderAll();
        }
      },
      onMessage: msg => handlePvpMessage(msg)
    });
    renderAll();
  }

  function handlePvpMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'init' || msg.type === 'sync') {
      if (msg.guestSide && state.pvpRole === 'guest') {
        state.pvpMySide = msg.guestSide;
        state.flipped = state.pvpMySide === E.WHITE;
      }
      if (msg.rules) state.pvpRules = BoardPvP.normalizeRules(msg.rules);
      const st0 = E.fromFEN(msg.startFen) || E.createInitialState();
      state.startState = st0;
      state.history = [st0];
      state.moves = [];
      let cur = st0;
      for (const tok of (msg.moves || [])) {
        const m = E.parsePDNMove(cur, tok);
        if (!m) break;
        state.moves.push(m);
        cur = E.applyMove(cur, m);
        state.history.push(cur);
      }
      state.viewPly = state.history.length - 1;
      state.gameResult = null;
      renderAll();
      return;
    }
    if (msg.type === 'move') {
      if (msg.ply !== state.moves.length + 1) return; // Reject duplicate / out-of-order
      const cur = state.history[state.history.length - 1];
      const m = E.parsePDNMove(cur, msg.pdn);
      if (!m) return;
      state.viewPly = state.history.length - 1;
      commitMove(m, false);
      return;
    }
    if (msg.type === 'req_undo' || msg.type === 'req_draw' || msg.type === 'req_rules') {
      state.pvpPendingProposal = msg;
      $('pvpConsentText').textContent = msg.type === 'req_undo' ? `${t('undo')}?`
        : msg.type === 'req_draw' ? `${t('pvpOfferDraw')}?`
        : `${t('pvpProposeRules')}?`;
      $('pvpConsentBanner').hidden = false;
      return;
    }
    if (msg.type === 'res_undo' && msg.accepted) {
      if (state.history.length > 1) {
        state.history.pop();
        state.moves.pop();
        state.viewPly = state.history.length - 1;
        renderAll();
      }
    } else if (msg.type === 'res_draw' && msg.accepted) {
      state.gameResult = { over: true, winner: null, reason: 'agreedDraw' };
      renderAll();
    } else if (msg.type === 'res_rules' && msg.accepted && msg.rules) {
      state.pvpRules = BoardPvP.normalizeRules(msg.rules);
      if ($('pvpDialog').open) $('pvpDialog').close();
      renderAll();
    } else if (msg.type === 'resign') {
      const loser = msg.side === E.BLACK ? E.BLACK : E.WHITE;
      state.gameResult = { over: true, winner: E.opposite(loser), reason: 'resign' };
      renderAll();
    }
  }

  // --- Wire Events ---
  function bindEvents() {
    $('language').addEventListener('change', e => {
      langPref = e.target.value;
      saveState();
      applyTranslations();
    });

    $('levelSelect').addEventListener('change', e => {
      state.level = Number(e.target.value) || 3;
      saveState();
      if (state.evalActive) triggerEval();
    });

    $('help').addEventListener('click', () => $('helpDialog').showModal());
    $('quickShareBtn').addEventListener('click', () => openNotationDialog('share'));
    $('menuBtn').addEventListener('click', () => $('gameDialog').showModal());
    if ($('switchToNotationBtn')) {
      $('switchToNotationBtn').addEventListener('click', () => openNotationDialog('notation'));
    }

    if ($('quickDrawBtn')) {
      $('quickDrawBtn').addEventListener('click', () => {
        if (state.mode === 'online') {
          resetConfirmActions();
          if (state.pvpSession) state.pvpSession.send({ type: 'req_draw' });
          showToast(t('pvpWaiting'), $('quickDrawBtn'));
          return;
        }
        if (state.mode === 'local') {
          if (confirmState.key === 'draw') {
            resetConfirmActions();
            state.gameResult = { over: true, winner: null, reason: 'agreedDraw' };
            renderAll();
          } else {
            resetConfirmActions();
            confirmState.key = 'draw';
            $('quickDrawBtn').classList.add('is-confirming');
            $('quickDrawBtn').textContent = t('confirmDraw');
            confirmState.timer = setTimeout(resetConfirmActions, 3200);
          }
        }
      });
    }

    if ($('quickResignBtn')) {
      $('quickResignBtn').addEventListener('click', () => {
        if (confirmState.key === 'resign') {
          resetConfirmActions();
          if (state.mode === 'online') {
            if (state.pvpSession) state.pvpSession.send({ type: 'resign', side: state.pvpMySide });
            state.gameResult = { over: true, winner: E.opposite(state.pvpMySide), reason: 'resign' };
          } else if (state.mode === 'local') {
            const loser = currentBoard().turn;
            state.gameResult = { over: true, winner: E.opposite(loser), reason: 'resign' };
          }
          renderAll();
        } else {
          resetConfirmActions();
          confirmState.key = 'resign';
          $('quickResignBtn').classList.add('is-confirming');
          $('quickResignBtn').textContent = t('confirmResign');
          confirmState.timer = setTimeout(resetConfirmActions, 3200);
        }
      });
    }

    $('newGameQuickBtn').addEventListener('click', () => {
      $('optSideBlack').setAttribute('aria-pressed', String(state.humanSide === E.BLACK));
      $('optSideWhite').setAttribute('aria-pressed', String(state.humanSide === E.WHITE));
      $('optOpenStd').setAttribute('aria-pressed', String(state.openingMode === 'standard'));
      $('optOpen3Move').setAttribute('aria-pressed', String(state.openingMode === '3move'));
      const std = E.createInitialState();
      $('restartEndgameBtn').hidden = E.posKey(state.startState) === E.posKey(std);
      $('newGameDialog').showModal();
    });

    $('optSideBlack').addEventListener('click', () => {
      $('optSideBlack').setAttribute('aria-pressed', 'true');
      $('optSideWhite').setAttribute('aria-pressed', 'false');
    });
    $('optSideWhite').addEventListener('click', () => {
      $('optSideBlack').setAttribute('aria-pressed', 'false');
      $('optSideWhite').setAttribute('aria-pressed', 'true');
    });
    $('optOpenStd').addEventListener('click', () => {
      $('optOpenStd').setAttribute('aria-pressed', 'true');
      $('optOpen3Move').setAttribute('aria-pressed', 'false');
    });
    $('optOpen3Move').addEventListener('click', () => {
      $('optOpenStd').setAttribute('aria-pressed', 'false');
      $('optOpen3Move').setAttribute('aria-pressed', 'true');
    });

    $('newGameBtn').addEventListener('click', () => {
      const inProgress = state.moves.length > 0 && !currentStatus().over;
      if (inProgress && !newGameArmed) {
        newGameArmed = true;
        $('newGameBtn').textContent = t('newGameConfirm');
        clearTimeout(newGameArmTimer);
        newGameArmTimer = setTimeout(() => {
          newGameArmed = false;
          if ($('newGameBtn')) $('newGameBtn').textContent = t('newGame');
        }, 3000);
        return;
      }
      newGameArmed = false;
      clearTimeout(newGameArmTimer);
      $('newGameBtn').textContent = t('newGame');
      const side = $('optSideWhite').getAttribute('aria-pressed') === 'true' ? E.WHITE : E.BLACK;
      const openMode = $('optOpen3Move').getAttribute('aria-pressed') === 'true' ? '3move' : 'standard';
      $('newGameDialog').close();
      startNewSoloGame(side, openMode);
    });
    $('restartEndgameBtn').addEventListener('click', () => {
      const side = $('optSideWhite').getAttribute('aria-pressed') === 'true' ? E.WHITE : E.BLACK;
      $('newGameDialog').close();
      startNewSoloGame(side, 'standard', state.startState);
    });
    if ($('flipBoardBtn')) {
      $('flipBoardBtn').addEventListener('click', () => {
        state.flipped = !state.flipped;
        $('newGameDialog').close();
        renderBoard();
      });
    }

    $('undoBtn').addEventListener('click', handleUndo);
    $('redoBtn').addEventListener('click', handleRedo);
    $('swapBtn').addEventListener('click', handleSwap);

    $('evalBtn').addEventListener('click', () => {
      state.evalActive = !state.evalActive;
      state.evalData = null;
      renderAll();
      if (state.evalActive) triggerEval();
    });

    $('evalProfileQuick').addEventListener('change', e => {
      state.prefs.evalProfile = e.target.value;
      if ($('evalProfileSelect')) $('evalProfileSelect').value = e.target.value;
      saveState();
      if (state.evalActive) triggerEval();
    });

    $('resumeAiBtn').addEventListener('click', () => {
      if (isViewingHistory()) {
        state.history = state.history.slice(0, state.viewPly + 1);
        state.moves = state.moves.slice(0, state.viewPly);
      }
      state.humanSide = E.opposite(currentBoard().turn);
      saveState();
      scheduleAiMove();
    });

    $('backToStudyBtn').addEventListener('click', () => {
      if (!state.studyReturnSnapshot) return;
      const snap = state.studyReturnSnapshot;
      state.studyReturnSnapshot = null;
      loadStudyGame(snap.game);
      jumpToPly(snap.ply);
    });

    // Modes dialog
    $('soloAiBtn').addEventListener('click', () => {
      $('gameDialog').close();
      startNewSoloGame(state.humanSide, state.openingMode);
    });
    $('pvpBtn').addEventListener('click', () => {
      $('gameDialog').close();
      const inOnline = state.mode === 'online';
      $('pvpLobbyPanel').hidden = inOnline;
      $('pvpActivePanel').hidden = !inOnline;
      $('pvpDialog').showModal();
    });
    $('studyLibraryBtn').addEventListener('click', () => {
      $('gameDialog').close();
      openStudyLibrary();
    });
    $('endgameBtn').addEventListener('click', () => {
      $('gameDialog').close();
      enterSetupMode();
    });
    $('notationBtn').addEventListener('click', () => {
      $('gameDialog').close();
      openNotationDialog();
    });

    // Preferences
    $('soundToggle').addEventListener('change', e => { state.prefs.sound = e.target.checked; saveState(); });
    $('showNumsToggle').addEventListener('change', e => { state.prefs.showNums = e.target.checked; saveState(); renderBoard(); });
    $('boardThemeSelect').addEventListener('change', e => {
      state.prefs.boardTheme = e.target.value;
      applyPrefsToUI();
      saveState();
      renderBoard();
    });
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.addEventListener('click', () => {
        state.prefs.bgTheme = sw.dataset.bgTheme || 'warm';
        applyBgTheme(state.prefs.bgTheme, state.prefs.bgCustom);
        saveState();
      });
    }
    if ($('bgColorPicker')) {
      $('bgColorPicker').addEventListener('input', e => {
        state.prefs.bgTheme = 'custom';
        state.prefs.bgCustom = e.target.value;
        applyBgTheme('custom', state.prefs.bgCustom);
        saveState();
      });
    }
    if ($('reviewMistakesBtn')) $('reviewMistakesBtn').addEventListener('click', runPostGameReview);
    if ($('reviewCloseBtn')) $('reviewCloseBtn').addEventListener('click', () => {
      if ($('reviewResults')) $('reviewResults').hidden = true;
      $('reviewCloseBtn').hidden = true;
    });
    $('evalProfileSelect').addEventListener('change', e => {
      state.prefs.evalProfile = e.target.value;
      if ($('evalProfileQuick')) $('evalProfileQuick').value = e.target.value;
      saveState();
      if (state.evalActive) triggerEval();
    });

    // Setup bar
    document.querySelectorAll('.ck-tray-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.setupBrush = btn.dataset.brush;
        renderSetupBar();
      });
    });
    $('setupSideBtn').addEventListener('click', () => {
      state.setupHumanSide = E.opposite(state.setupHumanSide);
      renderSetupBar();
    });
    $('setupTurnBtn').addEventListener('click', () => {
      state.setupBoard = { ...state.setupBoard, turn: E.opposite(state.setupBoard.turn) };
      renderSetupBar();
    });
    $('presetFirstBtn').addEventListener('click', () => {
      state.setupBoard = E.fromFEN('B:W28,K32:BK18,K22');
      renderAll();
    });
    $('preset2KBtn').addEventListener('click', () => {
      state.setupBoard = E.fromFEN('B:WK32:BK18,K22');
      renderAll();
    });
    $('setupClearBtn').addEventListener('click', () => {
      state.setupBoard = { b: 0, w: 0, k: 0, turn: E.BLACK, noProgress: 0 };
      renderAll();
    });
    $('setupResetBtn').addEventListener('click', () => {
      state.setupBoard = E.createInitialState();
      renderAll();
    });
    $('setupCancelBtn').addEventListener('click', () => {
      state.mode = 'solo';
      renderAll();
    });
    $('setupShareBtn').addEventListener('click', () => {
      openQrDialog(buildShareUrl('endgame'));
    });
    $('setupStartBtn').addEventListener('click', () => {
      const check = E.validateSetup(state.setupBoard);
      if (!check.ok) {
        showToast(t('invalidSetup'), $('setupStartBtn'));
        return;
      }
      startNewSoloGame(state.setupHumanSide, 'standard', state.setupBoard);
    });

    // Study bar
    $('studySearch').addEventListener('input', e => {
      state.studySearch = e.target.value;
      renderStudyLibrary();
    });
    $('studyFirstBtn').addEventListener('click', () => { clearStudyTimer(); jumpToPly(0); });
    $('studyPrevBtn').addEventListener('click', () => { clearStudyTimer(); jumpToPly(state.viewPly - 1); });
    $('studyNextBtn').addEventListener('click', () => { clearStudyTimer(); jumpToPly(state.viewPly + 1); });
    $('studyPlayBtn').addEventListener('click', () => {
      if (state.studyAutoTimer) {
        clearStudyTimer();
        renderStudyBar();
      } else {
        state.studyAutoTimer = setInterval(() => {
          if (state.viewPly >= state.history.length - 1) {
            clearStudyTimer();
            renderStudyBar();
          } else {
            jumpToPly(state.viewPly + 1);
          }
        }, 900);
        renderStudyBar();
      }
    });
    $('studyEvalBtn').addEventListener('click', () => {
      if (state.studyGuess) return;
      state.evalActive = !state.evalActive;
      state.evalData = null;
      renderAll();
      if (state.evalActive) triggerEval();
    });
    $('studyGuessBtn').addEventListener('click', () => {
      state.studyGuess = !state.studyGuess;
      if (state.studyGuess) { studyPrevEval = state.evalActive; state.evalActive = false; state.evalData = null; }
      else { state.evalActive = studyPrevEval; if (state.evalActive) triggerEval(); }
      $('studyStatus').textContent = '';
      renderAll();
    });
    $('studyTakeoverBtn').addEventListener('click', () => {
      clearStudyTimer();
      const snap = { game: state.studyGame, ply: state.viewPly };
      const board = E.cloneState(currentBoard());
      startNewSoloGame(board.turn, 'standard', board);
      state.studyReturnSnapshot = snap;
      renderAll();
    });
    $('studyFlipBtn').addEventListener('click', () => { state.flipped = !state.flipped; renderBoard(); });
    $('studyShareBtn').addEventListener('click', () => openQrDialog(buildShareUrl('study')));
    $('studyListBtn').addEventListener('click', () => openStudyLibrary());
    $('studyExitBtn').addEventListener('click', () => { clearStudyTimer(); startNewSoloGame(state.humanSide, state.openingMode); });

    // Notation / Share buttons
    $('shareAppBtn').addEventListener('click', () => shareAppClean($('shareAppBtn')));
    $('resultShareBtn').addEventListener('click', () => shareGameResult($('resultShareBtn')));
    $('showQrBtn').addEventListener('click', () => openQrDialog(buildShareUrl('endgame')));
    $('copyShareUrlBtn').addEventListener('click', () => copyText(buildShareUrl('endgame'), $('copyShareUrlBtn'), t('copyEndgameUrl')));
    $('copyStudyUrlBtn').addEventListener('click', () => copyText(buildShareUrl('study'), $('copyStudyUrlBtn'), t('copyStudyUrl')));
    $('copyPdnBtn').addEventListener('click', () => copyText(E.exportPDN(state.startState, state.moves), $('copyPdnBtn'), t('copyPdn')));
    $('downloadPdnBtn').addEventListener('click', downloadPDNFile);
    $('copyFenBtn').addEventListener('click', () => copyText(E.toFEN(currentBoard()), $('copyFenBtn'), t('copyFen')));
    $('exportRoomLinkBtn').addEventListener('click', () => copyText(buildShareUrl('room'), $('exportRoomLinkBtn'), t('pvpCopyInvite')));
    $('exportRoomQrBtn').addEventListener('click', () => openQrDialog(buildShareUrl('room')));

    $('importFile').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { $('importInput').value = String(reader.result || ''); };
      reader.readAsText(f);
    });
    $('applyImportBtn').addEventListener('click', () => handleImport('play'));
    $('importToStudyBtn').addEventListener('click', () => handleImport('study'));
    $('importToSetupBtn').addEventListener('click', () => handleImport('setup'));
    $('copyFallbackClose').addEventListener('click', () => { $('copyFallbackRow').hidden = true; });

    // PvP dialog tabs & actions
    const switchPvpTab = active => {
      ['Create', 'Join', 'Local'].forEach(k => {
        $('pvpTab' + k).setAttribute('aria-pressed', String(k === active));
        $('pvpPane' + k).hidden = k !== active;
      });
    };
    $('pvpTabCreate').addEventListener('click', () => switchPvpTab('Create'));
    $('pvpTabJoin').addEventListener('click', () => switchPvpTab('Join'));
    $('pvpTabLocal').addEventListener('click', () => switchPvpTab('Local'));

    ['pvpSideB', 'pvpSideW', 'pvpSideRand'].forEach(id => {
      $(id).addEventListener('click', () => {
        ['pvpSideB', 'pvpSideW', 'pvpSideRand'].forEach(o => $(o).setAttribute('aria-pressed', String(o === id)));
      });
    });
    ['pvpUndoConsent', 'pvpUndoNone'].forEach(id => {
      $(id).addEventListener('click', () => {
        ['pvpUndoConsent', 'pvpUndoNone'].forEach(o => $(o).setAttribute('aria-pressed', String(o === id)));
      });
    });

    $('pvpStartPosSelect').addEventListener('change', e => { $('pvpStartFenRow').hidden = e.target.value !== 'fen'; });
    $('pvpLocalStartPosSelect').addEventListener('change', e => { $('pvpLocalStartFenRow').hidden = e.target.value !== 'fen'; });

    $('pvpCreateBtn').addEventListener('click', startOnlineHost);
    $('pvpCopyInviteBtn').addEventListener('click', () => copyText(buildShareUrl('room'), $('pvpCopyInviteBtn'), t('pvpCopyInvite')));
    $('pvpJoinBtn').addEventListener('click', () => joinOnlineRoom($('pvpJoinInput').value));

    $('pvpStartLocalBtn').addEventListener('click', () => {
      closePvpSession();
      clearStudyTimer();
      state.mode = 'local';
      state.pvpLocalOrient = $('pvpLocalOrientInit').value;
      $('localOrientSelect').value = state.pvpLocalOrient;
      state.pvpRules = BoardPvP.normalizeRules({ undo: 'consent', assist: $('pvpLocalAssistInit').value });
      let startBoard = E.createInitialState();
      const posMode = $('pvpLocalStartPosSelect').value;
      if (posMode === 'current') startBoard = E.cloneState(currentBoard());
      else if (posMode === 'fen') {
        const f = E.fromFEN($('pvpLocalStartFenInput').value);
        if (f) startBoard = f;
      }
      state.startState = startBoard;
      state.history = [startBoard];
      state.moves = [];
      state.viewPly = 0;
      state.flipped = startBoard.turn === E.WHITE;
      state.gameResult = null;
      $('pvpDialog').close();
      renderAll();
    });

    $('localOrientSelect').addEventListener('change', e => {
      state.pvpLocalOrient = e.target.value;
      if (state.pvpLocalOrient === 'flip') state.flipped = currentBoard().turn === E.WHITE;
      renderBoard();
    });

    $('pvpRulesBtn').addEventListener('click', () => {
      $('pvpLobbyPanel').hidden = true;
      $('pvpActivePanel').hidden = false;
      $('pvpActiveInfo').textContent = `#${state.pvpRoomCode}`;
      $('pvpMidUndo').value = state.pvpRules.undo;
      $('pvpMidAssist').value = state.pvpRules.assist;
      $('pvpDialog').showModal();
    });
    $('pvpActiveCopyBtn').addEventListener('click', () => copyText(buildShareUrl('room'), $('pvpActiveCopyBtn'), t('pvpCopyInvite')));
    $('pvpProposeRulesBtn').addEventListener('click', () => {
      if (!state.pvpSession) return;
      const rules = BoardPvP.normalizeRules({ undo: $('pvpMidUndo').value, assist: $('pvpMidAssist').value });
      state.pvpSession.send({ type: 'req_rules', rules });
      $('pvpActiveStatus').textContent = t('pvpWaiting');
    });
    $('pvpActiveDrawBtn').addEventListener('click', () => {
      if (state.pvpSession) state.pvpSession.send({ type: 'req_draw' });
      $('pvpDialog').close();
      showToast(t('pvpWaiting'));
    });
    $('pvpActiveResignBtn').addEventListener('click', () => {
      if (state.pvpSession) state.pvpSession.send({ type: 'resign', side: state.pvpMySide });
      state.gameResult = { over: true, winner: E.opposite(state.pvpMySide), reason: 'resign' };
      $('pvpDialog').close();
      renderAll();
    });
    $('pvpActiveRematchBtn').addEventListener('click', () => {
      const st0 = E.createInitialState();
      state.startState = st0;
      state.history = [st0];
      state.moves = [];
      state.viewPly = 0;
      state.gameResult = null;
      if (state.pvpSession) {
        state.pvpSession.send({ type: 'init', startFen: E.toFEN(st0), moves: [], rules: state.pvpRules });
      }
      $('pvpDialog').close();
      renderAll();
    });
    $('pvpActiveNotationBtn').addEventListener('click', () => { $('pvpDialog').close(); openNotationDialog(); });
    $('pvpLeaveBtn').addEventListener('click', () => { $('pvpDialog').close(); startNewSoloGame(state.humanSide, state.openingMode); });

    $('pvpAcceptBtn').addEventListener('click', () => {
      const p = state.pvpPendingProposal;
      state.pvpPendingProposal = null;
      $('pvpConsentBanner').hidden = true;
      if (!p || !state.pvpSession) return;
      if (p.type === 'req_undo') {
        state.pvpSession.send({ type: 'res_undo', accepted: true });
        if (state.history.length > 1) { state.history.pop(); state.moves.pop(); state.viewPly = state.history.length - 1; renderAll(); }
      } else if (p.type === 'req_draw') {
        state.pvpSession.send({ type: 'res_draw', accepted: true });
        state.gameResult = { over: true, winner: null, reason: 'agreedDraw' };
        renderAll();
      } else if (p.type === 'req_rules') {
        state.pvpRules = BoardPvP.normalizeRules(p.rules);
        state.pvpSession.send({ type: 'res_rules', accepted: true, rules: state.pvpRules });
        renderAll();
      }
    });
    $('pvpDeclineBtn').addEventListener('click', () => {
      const p = state.pvpPendingProposal;
      state.pvpPendingProposal = null;
      $('pvpConsentBanner').hidden = true;
      if (p && state.pvpSession) state.pvpSession.send({ type: p.type.replace('req_', 'res_'), accepted: false });
    });

    // Global error escape hatch buttons (avoid reload() so fixed offline HTML stays clean)
    $('errorReloadBtn').addEventListener('click', () => {
      const box = $('errorEscape');
      if (box) box.hidden = true;
      location.replace(location.href.split('#')[0]);
    });
    $('errorResetBtn').addEventListener('click', () => {
      try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
      location.replace(location.href.split('#')[0]);
    });

    // Unified keyboard shortcuts (? for Help, Esc clears selection/fallback row; native <dialog> closes on Esc)
    document.addEventListener('keydown', e => {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
        || (document.activeElement && document.activeElement.isContentEditable);
      if (e.key === 'Escape') {
        const openDialog = document.querySelector('dialog[open]');
        if (!openDialog) {
          if ($('copyFallbackRow') && !$('copyFallbackRow').hidden) {
            $('copyFallbackRow').hidden = true;
          } else if (state.selectedSq !== null) {
            state.selectedSq = null;
            renderBoard();
          }
        }
        return;
      }
      if (!editing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '?') {
          e.preventDefault();
          const hd = $('helpDialog');
          if (hd.open) hd.close();
          else hd.showModal();
          return;
        }
        const openDialog = document.querySelector('dialog[open]');
        if (!openDialog && state.mode !== 'setup' && state.mode !== 'online') {
          if (e.key === 'ArrowLeft' && state.viewPly > 0) {
            e.preventDefault();
            clearStudyTimer();
            jumpToPly(state.viewPly - 1);
          } else if (e.key === 'ArrowRight' && state.viewPly < state.history.length - 1) {
            e.preventDefault();
            clearStudyTimer();
            jumpToPly(state.viewPly + 1);
          }
        }
      }
    });
  }

  // --- URL Params Initialization (?room=, ?fen=, ?pdn=, ?lang=) ---
  function handleInitialUrl() {
    const params = new URLSearchParams(location.search);
    const langParam = params.get('lang');
    if (langParam && Object.hasOwn(messages, langParam)) langPref = langParam;

    const room = params.get('room');
    if (room) {
      joinOnlineRoom(room);
      return;
    }
    const fen = params.get('fen');
    const pdn = params.get('pdn');
    if (fen || pdn) {
      const raw = fen && pdn ? `[FEN "${fen}"]\n${pdn}` : (fen || pdn);
      const parsed = E.importPDNOrFEN(raw);
      if (parsed) {
        if (pdn && parsed.moves.length > 0) {
          loadStudyGame({
            id: 'shared',
            cat: 'master',
            title: { zh: '分享對局', en: 'Shared Game' },
            note: { zh: '', en: '' },
            fen: E.toFEN(parsed.startState),
            moves: parsed.moves
          });
        } else {
          startNewSoloGame(parsed.startState.turn, 'standard', parsed.startState);
        }
      }
    }
  }

  // --- Boot ---
  window.__checkersCanUpdate = () => state.moves.length === 0 && !state.aiBusy;
  if ($('version') && typeof RELEASE !== 'undefined') $('version').textContent = RELEASE;
  loadState();
  populateLanguageSelect();
  applyPrefsToUI();
  bindEvents();
  handleInitialUrl();
  applyTranslations();
})();
