(() => {
  'use strict';
  // Canlı (bitməmiş) oyunda işləmir. chess.com SPA olduğu üçün yoxlama hər klikdə edilir.
  function allowedHere() {
    const p = location.pathname;
    const free = ['/analysis', '/play/computer', '/library', '/explorer', '/openings', '/practice'];
    if (free.some((x) => p.startsWith(x))) return true;
    if (p.startsWith('/game/') || p.startsWith('/live')) {
      // yalnız oyun bitibsə (nəticə pəncərəsi / review düymələri varsa)
      return !!document.querySelector(
        '.game-over-modal-container, .game-over-modal-content, [class*="game-over"], .game-review-buttons-component'
      );
    }
    return false;
  }

  const DEPTH = 12; // artırsan daha dəqiq, amma yavaş olur
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const LABELS = {
    brilliant:  { t: '!!',   c: '#1baca6', n: 'Brilliant' },
    best:       { t: '★',    c: '#81b64c', n: 'Best' },
    excellent:  { t: 'Ex',   c: '#96bc4b', n: 'Excellent' },
    good:       { t: 'Gd',   c: '#b5c27a', n: 'Good' },
    inaccuracy: { t: '?!',   c: '#f7c631', n: 'Inaccuracy' },
    mistake:    { t: '?',    c: '#e58f2a', n: 'Mistake' },
    blunder:    { t: '??',   c: '#ca3431', n: 'Blunder' },
    miss:       { t: 'Miss', c: '#ee6b6e', n: 'Miss' }
  };

  const cache = new Map();
  let token = 0;
  let toastEl = null;

  const winPct = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

  async function evalFen(fen, depth) {
    const key = fen + '|' + depth;
    if (cache.has(key)) return cache.get(key);
    const res = await chrome.runtime.sendMessage({ target: 'offscreen', cmd: 'eval', fen, depth });
    if (!res || res.error) throw new Error(res && res.error || 'engine error');
    cache.set(key, res.cp);
    return res.cp;
  }

  function readBoard(boardEl) {
    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    boardEl.querySelectorAll('.piece').forEach((p) => {
      const cls = [...p.classList];
      const pc = cls.find((c) => /^[wb][pnbrqk]$/.test(c));
      const sq = cls.find((c) => /^square-\d\d$/.test(c));
      if (!pc || !sq) return;
      grid[+sq[8] - 1][+sq[7] - 1] = pc[0] === 'w' ? pc[1].toUpperCase() : pc[1];
    });
    return grid;
  }

  function toFen(grid, side) {
    const rows = [];
    for (let r = 7; r >= 0; r--) {
      let s = '', e = 0;
      for (let f = 0; f < 8; f++) {
        const c = grid[r][f];
        if (!c) e++; else { if (e) { s += e; e = 0; } s += c; }
      }
      if (e) s += e;
      rows.push(s);
    }
    let cs = '';
    if (grid[0][4] === 'K' && grid[0][7] === 'R') cs += 'K';
    if (grid[0][4] === 'K' && grid[0][0] === 'R') cs += 'Q';
    if (grid[7][4] === 'k' && grid[7][7] === 'r') cs += 'k';
    if (grid[7][4] === 'k' && grid[7][0] === 'r') cs += 'q';
    return `${rows.join('/')} ${side} ${cs || '-'} - 0 1`;
  }

  // Fiqur qurbanıdır? (1 tutma + 1 geri tutma ilə sadə yoxlama)
  function isSacrifice(chess, mv) {
    const caps = chess.moves({ verbose: true })
      .filter((m) => m.to === mv.to && m.captured)
      .sort((a, b) => VAL[a.piece] - VAL[b.piece]);
    if (!caps.length) return false;
    const attacker = caps[0];
    let net = (mv.captured ? VAL[mv.captured] : 0) - VAL[mv.piece];
    chess.move({ from: attacker.from, to: attacker.to, promotion: attacker.promotion });
    const recap = chess.moves({ verbose: true })
      .filter((m) => m.to === mv.to && m.captured)
      .sort((a, b) => VAL[a.piece] - VAL[b.piece]);
    if (recap.length) net += VAL[attacker.piece];
    chess.undo();
    return net <= -2;
  }

  function classify(bestCp, cp, sac) {
    const loss = Math.max(0, winPct(bestCp) - winPct(cp));
    let key;
    if (loss <= 0.2) key = 'best';
    else if (loss <= 2) key = 'excellent';
    else if (loss <= 5) key = 'good';
    else if (loss <= 10) key = 'inaccuracy';
    else if (loss <= 20) key = 'mistake';
    else key = 'blunder';
    if (loss >= 10 && bestCp >= 300 && cp > -100) key = 'miss';
    if (sac && loss <= 2 && bestCp < 500 && cp >= -50) key = 'brilliant';
    return key;
  }

  function toast(text) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      Object.assign(toastEl.style, {
        position: 'fixed', bottom: '16px', left: '16px', zIndex: 99999,
        background: '#262421', color: '#fff', padding: '8px 12px',
        borderRadius: '6px', font: '13px sans-serif', pointerEvents: 'none'
      });
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.style.display = text ? 'block' : 'none';
  }

  function overlayFor(board) {
    let o = board.querySelector('.ga-overlay');
    if (!o) {
      o = document.createElement('div');
      o.className = 'ga-overlay';
      Object.assign(o.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '50' });
      board.appendChild(o);
    }
    return o;
  }

  function clear() {
    token++;
    document.querySelectorAll('.ga-overlay').forEach((o) => o.remove());
    toast('');
  }

  function draw(board, results) {
    const o = overlayFor(board);
    o.innerHTML = '';
    const size = board.getBoundingClientRect().width / 8;
    const flipped = board.classList.contains('flipped');
    for (const r of results) {
      const f = r.to.charCodeAt(0) - 97;
      const rk = +r.to[1] - 1;
      const col = flipped ? 7 - f : f;
      const row = flipped ? rk : 7 - rk;
      const L = LABELS[r.key];
      const cell = document.createElement('div');
      Object.assign(cell.style, {
        position: 'absolute', left: col * size + 'px', top: row * size + 'px',
        width: size + 'px', height: size + 'px', background: L.c + '66'
      });
      cell.title = `${r.san}: ${L.n} (${(r.cp / 100).toFixed(2)})`;
      const b = document.createElement('div');
      b.textContent = L.t;
      Object.assign(b.style, {
        position: 'absolute', right: '2px', top: '2px', background: L.c, color: '#fff',
        font: `bold ${Math.max(10, size * 0.22)}px sans-serif`, padding: '1px 4px',
        borderRadius: '10px', boxShadow: '0 1px 2px #0006'
      });
      cell.appendChild(b);
      o.appendChild(cell);
    }
  }

  async function onClick(e) {
    const board = e.target.closest && e.target.closest('wc-chess-board, chess-board');
    const pieceEl = board && e.target.closest('.piece');
    clear();
    if (!pieceEl || !allowedHere()) return;

    const cls = [...pieceEl.classList];
    const pc = cls.find((c) => /^[wb][pnbrqk]$/.test(c));
    const sqc = cls.find((c) => /^square-\d\d$/.test(c));
    if (!pc || !sqc) return;
    const side = pc[0];
    const square = 'abcdefgh'[+sqc[7] - 1] + sqc[8];
    const my = ++token;

    const fen = toFen(readBoard(board), side);
    const chess = new Chess();
    if (!chess.load(fen)) { toast('Mövqe oxuna bilmədi'); return; }
    const moves = chess.moves({ square, verbose: true })
      .filter((m) => !m.promotion || m.promotion === 'q');
    if (!moves.length) { toast('Bu daşın qanuni gedişi yoxdur'); return; }

    try {
      toast('Analiz edilir...');
      await chrome.runtime.sendMessage({ type: 'ensure' });
      const bestCp = await evalFen(fen, DEPTH + 1);
      const results = [];
      for (const mv of moves) {
        if (my !== token) return;
        chess.move({ from: mv.from, to: mv.to, promotion: mv.promotion });
        let cp;
        if (chess.in_checkmate()) cp = 10000;
        else if (chess.in_draw()) cp = 0;
        else cp = -(await evalFen(chess.fen(), DEPTH));
        chess.undo();
        const sac = isSacrifice(chess.load(fen) && (chess.move({ from: mv.from, to: mv.to, promotion: mv.promotion }), chess), mv);
        chess.load(fen);
        results.push({ to: mv.to, san: mv.san, cp, key: classify(bestCp, cp, sac) });
      }
      if (my !== token) return;
      draw(board, results);
      toast('');
    } catch (err) {
      console.error('[Gambit Analyzer]', err);
      toast('Mühərrik xətası: stockfish.js faylını yoxla');
    }
  }

  document.addEventListener('click', onClick, true);
})();
