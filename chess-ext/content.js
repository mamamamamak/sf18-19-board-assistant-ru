(() => {
  const DEFAULTS = {
    enabled: true,
    engine: '18',
    lang: 'en',
    autoMove: false,
    bulletMode: false,
    humanMode: false,
    targetElo: 1800,
    arrowColor: '#00dc82',
    multiPv2: false,
    multiPv3: false,
    showThreat: false,
    humanizeDelay: false,
    evalBar: false,
    squareHighlight: false,
    liveStream: false,
    premoveBeta: false,
    soundPing: false,
    endgameTurbo: false,
    brilliantMode: false,
    complexMode: false,
    moveBadges: true,
    threatHeatmap: false,
    evalSparkline: false,
    wdlHud: false,
    neonGlow: true,
    movetimeMs: 350,
    depth: 0,
    showEval: true
  };

  const BULLET_MOVETIME_MS = 70;
  const BULLET_DEBOUNCE_MS = 25;
  const BULLET_CLICK_DELAY_MS = 20;
  const BULLET_PROMO_DELAY_MS = 45;

  let config = { ...DEFAULTS };
  let lastFen = '';
  let lastAutoMovedFen = '';
  let autoMoveBusy = false;
  let prevPlacement = null;
  let inferredTurn = 'w';
  let castlingState = { K: true, Q: true, k: true, q: true };
  let epSquare = '-';
  let halfmoveClock = 0;
  let fullmoveNumber = 1;
  let debounceTimer = null;
  let stealthHidden = false;
  let evalHistory = [];
  let prevWhiteCp = null;

  const PIECE_MAP = {
    wp: 'P', wn: 'N', wb: 'B', wr: 'R', wq: 'Q', wk: 'K',
    bp: 'p', bn: 'n', bb: 'b', br: 'r', bq: 'q', bk: 'k'
  };

  chrome.storage.local.get(DEFAULTS, (res) => {
    config = { ...DEFAULTS, ...res };
    scheduleScan();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const [k, v] of Object.entries(changes)) {
      config[k] = v.newValue;
    }
    if (!config.enabled) {
      clearOverlay();
    } else {
      if (changes.enabled?.newValue === true && onlineAck === 'declined') {
        onlineAck = null;
        sessionStorage.removeItem('sf19_online_ack');
      }
      lastFen = '';
      scheduleScan();
    }
  });

  const IS_LICHESS = location.hostname.includes('lichess.org');

  const LICHESS_ROLE_MAP = {
    pawn: 'p',
    knight: 'n',
    bishop: 'b',
    rook: 'r',
    queen: 'q',
    king: 'k'
  };

  function getBoard() {
    if (IS_LICHESS) {
      return document.querySelector('cg-board');
    }
    return document.querySelector('wc-chess-board') || document.querySelector('.board');
  }

  function isFlipped(board) {
    if (IS_LICHESS) {
      const wrap = board.closest('.cg-wrap');
      return wrap ? wrap.classList.contains('orientation-black') : false;
    }
    return board.classList.contains('flipped');
  }

  function parseLichessGrid(board) {
    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    const rect = board.getBoundingClientRect();
    const sqSize = rect.width / 8;
    if (!sqSize) return grid;

    const flipped = isFlipped(board);
    const pieces = board.querySelectorAll('piece');

    for (const el of pieces) {
      if (el.classList.contains('ghost')) continue;
      let color = el.classList.contains('white') ? 'w' : (el.classList.contains('black') ? 'b' : null);
      let role = null;
      for (const [k, v] of Object.entries(LICHESS_ROLE_MAP)) {
        if (el.classList.contains(k)) {
          role = v;
          break;
        }
      }
      if (!color || !role) continue;

      const style = getComputedStyle(el);
      const tf = style.transform;
      if (!tf || tf === 'none') continue;
      const matrix = new DOMMatrixReadOnly(tf);
      const col = Math.round(matrix.m41 / sqSize);
      const row = Math.round(matrix.m42 / sqSize);
      if (col < 0 || col > 7 || row < 0 || row > 7) continue;

      const gridRow = flipped ? 7 - row : row;
      const gridCol = flipped ? 7 - col : col;
      grid[gridRow][gridCol] = color === 'w' ? role.toUpperCase() : role;
    }
    return grid;
  }

  function parseGrid(board) {
    if (IS_LICHESS) return parseLichessGrid(board);

    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    const pieces = board.querySelectorAll('.piece');

    for (const el of pieces) {
      let pieceChar = null;
      let file = -1;
      let rank = -1;

      for (const cls of el.classList) {
        if (PIECE_MAP[cls]) {
          pieceChar = PIECE_MAP[cls];
        } else if (cls.startsWith('square-')) {
          const code = cls.slice(7);
          if (code.length === 2) {
            file = Number(code[0]); // 1..8 (a..h)
            rank = Number(code[1]); // 1..8
          }
        }
      }

      if (!pieceChar || file < 1 || file > 8 || rank < 1 || rank > 8) continue;
      const row = 8 - rank;
      const col = file - 1;
      grid[row][col] = pieceChar;
    }

    return grid;
  }

  function gridToPlacement(grid) {
    return grid.map((row) => {
      let out = '';
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            out += empty;
            empty = 0;
          }
          out += cell;
        }
      }
      if (empty > 0) out += empty;
      return out;
    }).join('/');
  }

  function detectTurn(board, grid) {
    const flipped = isFlipped(board);

    if (IS_LICHESS) {
      const bottomClock = document.querySelector('.rclock-bottom.running');
      const topClock = document.querySelector('.rclock-top.running');
      if (bottomClock) return flipped ? 'b' : 'w';
      if (topClock) return flipped ? 'w' : 'b';

      const plyNodes = document.querySelectorAll('l4x kwdb, .tview2 move');
      if (plyNodes.length > 0) {
        return plyNodes.length % 2 === 0 ? 'w' : 'b';
      }
    } else {
      const bottomClock = document.querySelector('.clock-bottom.clock-player-turn');
      const topClock = document.querySelector('.clock-top.clock-player-turn');
      if (bottomClock) return flipped ? 'b' : 'w';
      if (topClock) return flipped ? 'w' : 'b';

      const moveNodes = document.querySelectorAll('wc-simple-move-list .node, .move-list .node');
      if (moveNodes.length > 0) {
        return moveNodes.length % 2 === 0 ? 'w' : 'b';
      }
    }

    if (prevPlacement) {
      const curPlacement = gridToPlacement(grid);
      if (curPlacement !== prevPlacement) {
        inferredTurn = inferredTurn === 'w' ? 'b' : 'w';
      }
    }
    return inferredTurn;
  }

  function updateCastlingAndEp(grid, prevGrid) {
    // Update castling rights based on king/rook presence on home squares
    if (grid[7][4] !== 'K') { castlingState.K = false; castlingState.Q = false; }
    if (grid[7][7] !== 'R') castlingState.K = false;
    if (grid[7][0] !== 'R') castlingState.Q = false;
    if (grid[0][4] !== 'k') { castlingState.k = false; castlingState.q = false; }
    if (grid[0][7] !== 'r') castlingState.k = false;
    if (grid[0][0] !== 'r') castlingState.q = false;

    epSquare = '-';
    if (!prevGrid) return;

    // Detect double pawn push for en passant
    for (let col = 0; col < 8; col++) {
      if (prevGrid[6][col] === 'P' && grid[6][col] === null && grid[4][col] === 'P') {
        epSquare = String.fromCharCode(97 + col) + '3';
        break;
      }
      if (prevGrid[1][col] === 'p' && grid[1][col] === null && grid[3][col] === 'p') {
        epSquare = String.fromCharCode(97 + col) + '6';
        break;
      }
    }
  }

  let prevGridSnapshot = null;

  function buildFen(board) {
    const grid = parseGrid(board);
    const placement = gridToPlacement(grid);

    // Reset state on fresh starting board
    if (placement === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR') {
      castlingState = { K: true, Q: true, k: true, q: true };
      halfmoveClock = 0;
      fullmoveNumber = 1;
      inferredTurn = 'w';
    }

    if (prevGridSnapshot && placement !== prevPlacement) {
      updateCastlingAndEp(grid, prevGridSnapshot);
      fullmoveNumber += inferredTurn === 'b' ? 1 : 0;
    }

    const turn = detectTurn(board, grid);
    inferredTurn = turn;
    prevPlacement = placement;
    prevGridSnapshot = grid;

    const castlingStr = Object.entries(castlingState)
      .filter(([, ok]) => ok)
      .map(([k]) => k)
      .join('') || '-';

    return `${placement} ${turn} ${castlingStr} ${epSquare} ${halfmoveClock} ${fullmoveNumber}`;
  }

  function ensureOverlay(board) {
    let svg = board.querySelector('#sf19-overlay');
    if (svg) return svg;

    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'sf19-overlay';
    svg.setAttribute('viewBox', '0 0 800 800');
    Object.assign(svg.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      zIndex: '999'
    });

    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const makeMarker = (id, color) => {
      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
      marker.setAttribute('id', id);
      marker.setAttribute('markerWidth', '4');
      marker.setAttribute('markerHeight', '4');
      marker.setAttribute('refX', '2.5');
      marker.setAttribute('refY', '2');
      marker.setAttribute('orient', 'auto');

      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      poly.setAttribute('points', '0 0, 4 2, 0 4');
      poly.setAttribute('fill', color);
      marker.appendChild(poly);
      return marker;
    };
    defs.appendChild(makeMarker('sf19-arrowhead', hexToRgba(config.arrowColor, 0.9)));
    defs.appendChild(makeMarker('sf19-arrowhead-alt', 'rgba(56, 189, 248, 0.78)'));
    defs.appendChild(makeMarker('sf19-arrowhead-alt3', 'rgba(192, 132, 252, 0.75)'));
    defs.appendChild(makeMarker('sf19-arrowhead-threat', 'rgba(251, 146, 60, 0.82)'));

    const glow = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
    glow.setAttribute('id', 'sf19-glow');
    glow.setAttribute('x', '-25%');
    glow.setAttribute('y', '-25%');
    glow.setAttribute('width', '150%');
    glow.setAttribute('height', '150%');
    const blur = document.createElementNS('http://www.w3.org/2000/svg', 'feGaussianBlur');
    blur.setAttribute('stdDeviation', '4');
    blur.setAttribute('result', 'blur');
    const merge = document.createElementNS('http://www.w3.org/2000/svg', 'feMerge');
    const m1 = document.createElementNS('http://www.w3.org/2000/svg', 'feMergeNode');
    m1.setAttribute('in', 'blur');
    const m2 = document.createElementNS('http://www.w3.org/2000/svg', 'feMergeNode');
    m2.setAttribute('in', 'SourceGraphic');
    merge.appendChild(m1);
    merge.appendChild(m2);
    glow.appendChild(blur);
    glow.appendChild(merge);
    defs.appendChild(glow);

    svg.appendChild(defs);

    board.appendChild(svg);
    return svg;
  }

  function clearOverlay() {
    const svg = document.querySelector('#sf19-overlay');
    if (svg) {
      svg.querySelectorAll('.sf19-draw').forEach((n) => n.remove());
    }
  }

  function squareToCoords(sq, flipped) {
    const file = sq.charCodeAt(0) - 97; // 0..7
    const rank = Number(sq[1]) - 1;     // 0..7
    const col = flipped ? 7 - file : file;
    const row = flipped ? rank : 7 - rank;
    return {
      x: col * 100 + 50,
      y: row * 100 + 50
    };
  }

  function drawArrow(svg, flipped, uci, stroke, width, markerId, dashed = false) {
    if (!uci || uci.length < 4) return;
    const from = squareToCoords(uci.slice(0, 2), flipped);
    const to = squareToCoords(uci.slice(2, 4), flipped);

    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const endX = to.x - (dx / len) * 18;
    const endY = to.y - (dy / len) * 18;

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'sf19-draw');
    line.setAttribute('x1', String(from.x));
    line.setAttribute('y1', String(from.y));
    line.setAttribute('x2', String(endX));
    line.setAttribute('y2', String(endY));
    line.setAttribute('stroke', stroke);
    line.setAttribute('stroke-width', String(width));
    line.setAttribute('stroke-linecap', 'round');
    if (dashed) line.setAttribute('stroke-dasharray', '18 14');
    if (config.neonGlow) line.setAttribute('filter', 'url(#sf19-glow)');
    line.setAttribute('marker-end', `url(#${markerId})`);
    svg.appendChild(line);
  }

  const BADGE_COLORS = {
    '!!': '#1baca6',
    '!': '#5c8bb0',
    '★': '#96bc4b',
    '✓': '#81b64c',
    '?!': '#f0c15c',
    '?': '#e6912c',
    '??': '#ca3431'
  };

  function drawMoveBadge(svg, flipped, sq, badge) {
    if (!sq || sq.length < 2 || !badge) return;
    const file = sq.charCodeAt(0) - 97;
    const rank = Number(sq[1]) - 1;
    const col = flipped ? 7 - file : file;
    const row = flipped ? rank : 7 - rank;
    const cx = col * 100 + 82;
    const cy = row * 100 + 18;
    const fill = BADGE_COLORS[badge] || '#96bc4b';

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('class', 'sf19-draw');
    circle.setAttribute('cx', String(cx));
    circle.setAttribute('cy', String(cy));
    circle.setAttribute('r', '15');
    circle.setAttribute('fill', fill);
    circle.setAttribute('stroke', '#ffffff');
    circle.setAttribute('stroke-width', '2');
    if (config.neonGlow) circle.setAttribute('filter', 'url(#sf19-glow)');

    const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    txt.setAttribute('class', 'sf19-draw');
    txt.setAttribute('x', String(cx));
    txt.setAttribute('y', String(cy + 5.5));
    txt.setAttribute('text-anchor', 'middle');
    txt.setAttribute('fill', '#ffffff');
    txt.setAttribute('font-size', badge.length > 1 ? '14' : '16');
    txt.setAttribute('font-family', 'system-ui, sans-serif');
    txt.setAttribute('font-weight', '900');
    txt.textContent = badge;

    svg.appendChild(circle);
    svg.appendChild(txt);
  }

  function drawEvalSparkline(svg, history) {
    if (!history || history.length < 2) return;
    const x0 = 8;
    const y0 = 734;
    const w = 136;
    const h = 58;

    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('class', 'sf19-draw');
    bg.setAttribute('x', String(x0));
    bg.setAttribute('y', String(y0));
    bg.setAttribute('width', String(w));
    bg.setAttribute('height', String(h));
    bg.setAttribute('rx', '8');
    bg.setAttribute('fill', 'rgba(12, 14, 20, 0.84)');
    bg.setAttribute('stroke', 'rgba(255, 255, 255, 0.12)');
    svg.appendChild(bg);

    const mid = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    mid.setAttribute('class', 'sf19-draw');
    mid.setAttribute('x1', String(x0 + 6));
    mid.setAttribute('y1', String(y0 + h / 2));
    mid.setAttribute('x2', String(x0 + w - 6));
    mid.setAttribute('y2', String(y0 + h / 2));
    mid.setAttribute('stroke', 'rgba(255, 255, 255, 0.16)');
    mid.setAttribute('stroke-dasharray', '3 3');
    svg.appendChild(mid);

    const pts = history.map((cp, idx) => {
      const px = x0 + 8 + (idx / (history.length - 1)) * (w - 16);
      const clamped = Math.max(-600, Math.min(600, cp));
      const py = y0 + h / 2 - (clamped / 600) * (h / 2 - 8);
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    }).join(' ');

    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    poly.setAttribute('class', 'sf19-draw');
    poly.setAttribute('fill', 'none');
    poly.setAttribute('stroke', '#38bdf8');
    poly.setAttribute('stroke-width', '2.5');
    poly.setAttribute('stroke-linecap', 'round');
    poly.setAttribute('stroke-linejoin', 'round');
    poly.setAttribute('points', pts);
    svg.appendChild(poly);
  }

  function drawWdlHud(svg, evalInfo, turn) {
    if (!evalInfo) return;
    const sign = turn === 'b' ? -1 : 1;
    const cpWhite = evalInfo.mate !== null ? (evalInfo.mate * sign > 0 ? 1500 : -1500) : (evalInfo.cp ?? 0) * sign;
    const winProb = 1 / (1 + Math.exp(-cpWhite / 180));
    const drawProb = Math.max(0.04, 0.36 * Math.exp(-(cpWhite * cpWhite) / (320 * 320)));
    const wPct = Math.round(Math.max(1, Math.min(98, winProb * (1 - drawProb) * 100)));
    const dPct = Math.round(drawProb * 100);
    const lPct = Math.max(1, 100 - wPct - dPct);

    const y = 46;
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('class', 'sf19-draw');
    bg.setAttribute('x', '8');
    bg.setAttribute('y', String(y));
    bg.setAttribute('width', '136');
    bg.setAttribute('height', '26');
    bg.setAttribute('rx', '6');
    bg.setAttribute('fill', 'rgba(12, 14, 20, 0.84)');
    svg.appendChild(bg);

    const barW = 124;
    const wW = (wPct / 100) * barW;
    const dW = (dPct / 100) * barW;
    const lW = Math.max(0, barW - wW - dW);

    const addSeg = (x, width, fill) => {
      if (width <= 0) return;
      const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r.setAttribute('class', 'sf19-draw');
      r.setAttribute('x', String(x));
      r.setAttribute('y', String(y + 18));
      r.setAttribute('width', String(width));
      r.setAttribute('height', '4');
      r.setAttribute('fill', fill);
      svg.appendChild(r);
    };
    addSeg(14, wW, '#e2e8f0');
    addSeg(14 + wW, dW, '#64748b');
    addSeg(14 + wW + dW, lW, '#334155');

    const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    txt.setAttribute('class', 'sf19-draw');
    txt.setAttribute('x', '76');
    txt.setAttribute('y', String(y + 13));
    txt.setAttribute('text-anchor', 'middle');
    txt.setAttribute('fill', '#cbd5e1');
    txt.setAttribute('font-size', '11');
    txt.setAttribute('font-family', 'monospace');
    txt.setAttribute('font-weight', 'bold');
    txt.textContent = `W${wPct}% D${dPct}% L${lPct}%`;
    svg.appendChild(txt);
  }

  function hexToRgba(hex, alpha) {
    const clean = (hex || '#00dc82').replace('#', '');
    if (clean.length !== 6) return `rgba(0, 220, 130, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function playPingSound() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.value = 0.05;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } catch {}
  }

  function highlightSquare(svg, flipped, sq, fill) {
    const file = sq.charCodeAt(0) - 97;
    const rank = Number(sq[1]) - 1;
    const col = flipped ? 7 - file : file;
    const row = flipped ? rank : 7 - rank;
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('class', 'sf19-draw');
    rect.setAttribute('x', String(col * 100));
    rect.setAttribute('y', String(row * 100));
    rect.setAttribute('width', '100');
    rect.setAttribute('height', '100');
    rect.setAttribute('fill', fill);
    svg.appendChild(rect);
  }

  function renderMove(board, uciMove, evalInfo, turn, altMove, ponderMove, altMove3, classification) {
    clearOverlay();
    if (stealthHidden || !uciMove || uciMove.length < 4) return;

    const svg = ensureOverlay(board);
    const flipped = isFlipped(board);

    const sign = turn === 'b' ? -1 : 1;
    const cpWhite = evalInfo
      ? (evalInfo.mate !== null ? (evalInfo.mate * sign > 0 ? 1000 : -1000) : (evalInfo.cp ?? 0) * sign)
      : 0;
    if (evalInfo) {
      if (evalHistory.length === 0 || Math.abs(evalHistory[evalHistory.length - 1] - cpWhite) > 8) {
        evalHistory.push(cpWhite);
        if (evalHistory.length > 16) evalHistory.shift();
      }
    }

    const activeColor = config.brilliantMode ? '#1baca6' : (config.complexMode ? '#5c8bb0' : config.arrowColor);
    const mainMarkerPoly = svg.querySelector('#sf19-arrowhead polygon');
    if (mainMarkerPoly) mainMarkerPoly.setAttribute('fill', hexToRgba(activeColor, 0.92));

    if (config.threatHeatmap) {
      highlightSquare(svg, flipped, uciMove.slice(2, 4), 'rgba(27, 172, 166, 0.30)');
      if (ponderMove && ponderMove.length >= 4) {
        highlightSquare(svg, flipped, ponderMove.slice(2, 4), 'rgba(244, 63, 94, 0.28)');
      }
    }

    if (config.squareHighlight) {
      highlightSquare(svg, flipped, uciMove.slice(0, 2), hexToRgba(activeColor, 0.24));
      highlightSquare(svg, flipped, uciMove.slice(2, 4), 'rgba(56, 189, 248, 0.28)');
    }
    if (config.multiPv3 && altMove3 && altMove3 !== uciMove && altMove3 !== altMove) {
      drawArrow(svg, flipped, altMove3, 'rgba(192, 132, 252, 0.68)', 9, 'sf19-arrowhead-alt3');
    }
    if ((config.multiPv2 || config.multiPv3) && altMove && altMove !== uciMove) {
      drawArrow(svg, flipped, altMove, 'rgba(56, 189, 248, 0.72)', 11, 'sf19-arrowhead-alt');
    }
    if (config.showThreat && ponderMove) {
      drawArrow(svg, flipped, ponderMove, 'rgba(251, 146, 60, 0.78)', 10, 'sf19-arrowhead-threat', true);
    }
    drawArrow(svg, flipped, uciMove, hexToRgba(activeColor, 0.88), 16, 'sf19-arrowhead');

    let badgeToDraw = classification || '★';
    if (prevWhiteCp !== null && evalInfo && !config.brilliantMode && !config.complexMode) {
      const lossForPrevMover = turn === 'w' ? (cpWhite - prevWhiteCp) : (prevWhiteCp - cpWhite);
      if (lossForPrevMover > 250) badgeToDraw = '??';
      else if (lossForPrevMover > 110) badgeToDraw = '?';
      else if (lossForPrevMover > 45) badgeToDraw = '?!';
    }
    prevWhiteCp = cpWhite;

    if (config.moveBadges) {
      drawMoveBadge(svg, flipped, uciMove.slice(2, 4), badgeToDraw);
    }

    if (config.wdlHud && evalInfo) {
      drawWdlHud(svg, evalInfo, turn);
    }
    if (config.evalSparkline) {
      drawEvalSparkline(svg, evalHistory);
    }

    if (config.evalBar && evalInfo) {
      const sign = turn === 'b' ? -1 : 1;
      const cpWhite = evalInfo.mate !== null ? (evalInfo.mate * sign > 0 ? 1000 : -1000) : (evalInfo.cp ?? 0) * sign;
      const pct = Math.max(5, Math.min(95, 50 + (cpWhite / 1000) * 45));
      const barBg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      barBg.setAttribute('class', 'sf19-draw');
      barBg.setAttribute('x', '786');
      barBg.setAttribute('y', '0');
      barBg.setAttribute('width', '14');
      barBg.setAttribute('height', '800');
      barBg.setAttribute('fill', 'rgba(20, 22, 28, 0.82)');

      const barFill = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      barFill.setAttribute('class', 'sf19-draw');
      const h = (pct / 100) * 800;
      barFill.setAttribute('x', '786');
      barFill.setAttribute('y', String(flipped ? 0 : 800 - h));
      barFill.setAttribute('width', '14');
      barFill.setAttribute('height', String(h));
      barFill.setAttribute('fill', 'rgba(240, 244, 250, 0.9)');
      svg.appendChild(barBg);
      svg.appendChild(barFill);
    }

    if (config.soundPing && evalInfo && evalInfo.mate !== null) {
      playPingSound();
    }

    if (config.showEval && evalInfo) {
      let label = '';
      const sign = turn === 'b' ? -1 : 1;
      if (evalInfo.mate !== null) {
        const m = evalInfo.mate * sign;
        label = `M${m > 0 ? '+' : ''}${m}`;
      } else if (evalInfo.cp !== null) {
        const val = ((evalInfo.cp * sign) / 100).toFixed(2);
        label = `${Number(val) > 0 ? '+' : ''}${val}`;
      }

      if (label) {
        const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        bg.setAttribute('class', 'sf19-draw');
        bg.setAttribute('x', '8');
        bg.setAttribute('y', '8');
        bg.setAttribute('width', '96');
        bg.setAttribute('height', '34');
        bg.setAttribute('rx', '6');
        bg.setAttribute('fill', 'rgba(15, 15, 20, 0.82)');

        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('class', 'sf19-draw');
        text.setAttribute('x', '56');
        text.setAttribute('y', '31');
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('fill', '#00dc82');
        text.setAttribute('font-size', '20');
        text.setAttribute('font-family', 'monospace');
        text.setAttribute('font-weight', 'bold');
        text.textContent = label;

        svg.appendChild(bg);
        svg.appendChild(text);
      }
    }
  }

  function getSquareClientCenter(board, sq) {
    const rect = board.getBoundingClientRect();
    const flipped = isFlipped(board);
    const file = sq.charCodeAt(0) - 97;
    const rank = Number(sq[1]) - 1;
    const col = flipped ? 7 - file : file;
    const row = flipped ? rank : 7 - rank;
    return {
      x: rect.left + (col + 0.5) * (rect.width / 8),
      y: rect.top + (row + 0.5) * (rect.height / 8)
    };
  }

  function dispatchClickAt(board, x, y) {
    const target = document.elementFromPoint(x, y) || board;
    const baseOpts = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: 1
    };
    target.dispatchEvent(new PointerEvent('pointerdown', { ...baseOpts, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    target.dispatchEvent(new MouseEvent('mousedown', baseOpts));
    target.dispatchEvent(new PointerEvent('pointerup', { ...baseOpts, buttons: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    target.dispatchEvent(new MouseEvent('mouseup', { ...baseOpts, buttons: 0 }));
    target.dispatchEvent(new MouseEvent('click', { ...baseOpts, buttons: 0 }));
  }

  function tryAutoMove(board, uciMove, fen, turn) {
    if (!config.autoMove || autoMoveBusy || !uciMove || uciMove.length < 4) return;
    if (fen === lastAutoMovedFen) return;

    const playerColor = isFlipped(board) ? 'b' : 'w';
    if (turn !== playerColor) return;

    lastAutoMovedFen = fen;
    autoMoveBusy = true;

    const from = getSquareClientCenter(board, uciMove.slice(0, 2));
    const to = getSquareClientCenter(board, uciMove.slice(2, 4));
    const promo = uciMove[4] || '';

    const humanThink = config.humanMode
      ? Math.floor(config.bulletMode ? (120 + Math.random() * 200) : (450 + Math.random() * 900))
      : 0;
    const jitter = (config.humanizeDelay || config.humanMode) ? Math.floor(40 + Math.random() * 120) : 0;
    const clickDelay = (config.bulletMode ? BULLET_CLICK_DELAY_MS : 55) + jitter;
    const promoDelay = config.bulletMode ? BULLET_PROMO_DELAY_MS : 90;

    setTimeout(() => {
      const b1 = getBoard();
      if (!b1) { autoMoveBusy = false; return; }
      dispatchClickAt(b1, from.x, from.y);
      setTimeout(() => {
        const currentBoard = getBoard();
        if (currentBoard) {
          dispatchClickAt(currentBoard, to.x, to.y);
        }
        if (promo) {
          setTimeout(() => {
            if (IS_LICHESS) {
              const roleName = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[promo];
              const lichessPromo = roleName ? document.querySelector(`#promotion-choice piece.${roleName}`) : null;
              if (lichessPromo) lichessPromo.click();
            } else {
              const promoEl = document.querySelector(`.promotion-window .promotion-piece.${playerColor}${promo}`);
              if (promoEl) promoEl.click();
            }
            autoMoveBusy = false;
          }, promoDelay);
        } else {
          autoMoveBusy = false;
        }
      }, clickDelay);
    }, humanThink + jitter);
  }

  const WARN_TEXT = {
    en: {
      title: 'Online Game Warning',
      body: 'Playing online on Chess.com or Lichess with this extension enabled carries a risk of account ban.',
      decline: 'Decline',
      accept: 'Accept & Continue'
    },
    ru: {
      title: 'Предупреждение: онлайн-игра',
      body: 'Если вы играете в онлайн-партию на Chess.com или Lichess с включённым расширением, есть риск получить бан аккаунта.',
      decline: 'Отказаться',
      accept: 'Принять и продолжить'
    },
    es: {
      title: 'Aviso: Partida en línea',
      body: 'Jugar en línea en Chess.com o Lichess con esta extensión activa conlleva riesgo de baneo de la cuenta.',
      decline: 'Rechazar',
      accept: 'Aceptar y continuar'
    }
  };

  let onlineAck = sessionStorage.getItem('sf19_online_ack'); // 'accepted' | 'declined' | null

  function isOnlineGame() {
    const p = location.pathname;
    if (IS_LICHESS) {
      if (p.startsWith('/analysis') || p.startsWith('/training') || p.startsWith('/practice')) return false;
      return Boolean(document.querySelector('.rclock-bottom'));
    }
    if (p.includes('/analysis') || p.includes('/puzzles') || p.includes('/play/computer')) return false;
    return p.includes('/game/live') || p.includes('/play/online') || Boolean(document.querySelector('.clock-bottom'));
  }

  function showOnlineWarning() {
    if (document.getElementById('sf19-online-warn')) return;
    const t = WARN_TEXT[config.lang] || WARN_TEXT.en;

    const overlay = document.createElement('div');
    overlay.id = 'sf19-online-warn';
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      background: 'rgba(10, 11, 16, 0.78)',
      backdropFilter: 'blur(4px)',
      zIndex: '2147483647',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: 'system-ui, -apple-system, sans-serif'
    });

    const card = document.createElement('div');
    Object.assign(card.style, {
      width: '360px',
      maxWidth: '92vw',
      background: '#151720',
      color: '#eef0f6',
      border: '1px solid #2b2f40',
      borderRadius: '12px',
      padding: '18px',
      boxShadow: '0 16px 40px rgba(0,0,0,0.55)'
    });

    const h = document.createElement('div');
    h.textContent = t.title;
    Object.assign(h.style, {
      fontSize: '15px',
      fontWeight: '700',
      color: '#facc15',
      marginBottom: '8px'
    });

    const msg = document.createElement('div');
    msg.textContent = t.body;
    Object.assign(msg.style, {
      fontSize: '13px',
      lineHeight: '1.45',
      color: '#cbd0df',
      marginBottom: '16px'
    });

    const row = document.createElement('div');
    Object.assign(row.style, {
      display: 'flex',
      justifyContent: 'flex-end',
      gap: '8px'
    });

    const btnDecline = document.createElement('button');
    btnDecline.textContent = t.decline;
    Object.assign(btnDecline.style, {
      padding: '7px 12px',
      borderRadius: '7px',
      border: '1px solid #35394a',
      background: '#1f222e',
      color: '#e4e4e7',
      fontSize: '12.5px',
      fontWeight: '600',
      cursor: 'pointer'
    });

    const btnAccept = document.createElement('button');
    btnAccept.textContent = t.accept;
    Object.assign(btnAccept.style, {
      padding: '7px 12px',
      borderRadius: '7px',
      border: 'none',
      background: '#00dc82',
      color: '#0b0e12',
      fontSize: '12.5px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    btnDecline.addEventListener('click', () => {
      onlineAck = 'declined';
      sessionStorage.setItem('sf19_online_ack', 'declined');
      overlay.remove();
      clearOverlay();
      chrome.storage.local.set({ enabled: false });
    });

    btnAccept.addEventListener('click', () => {
      onlineAck = 'accepted';
      sessionStorage.setItem('sf19_online_ack', 'accepted');
      overlay.remove();
      lastFen = '';
      scheduleScan();
    });

    row.appendChild(btnDecline);
    row.appendChild(btnAccept);
    card.appendChild(h);
    card.appendChild(msg);
    card.appendChild(row);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }

  function scanAndAnalyze() {
    if (!config.enabled) return;
    const board = getBoard();
    if (!board) return;

    if (isOnlineGame() && onlineAck !== 'accepted') {
      if (onlineAck !== 'declined') showOnlineWarning();
      return;
    }

    const fen = buildFen(board);
    if (fen === lastFen) return;
    lastFen = fen;

    const turn = fen.split(' ')[1];
    const pieceCount = fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
    const movetimeMs = config.bulletMode ? Math.min(config.movetimeMs, BULLET_MOVETIME_MS) : config.movetimeMs;
    const depth = config.bulletMode ? 0 : (config.endgameTurbo && pieceCount <= 10 ? Math.max(config.depth, 14) : config.depth);
    const multiPv = (config.multiPv3 || config.brilliantMode || config.complexMode) ? 3 : ((config.multiPv2 || config.humanMode) ? 2 : 1);

    chrome.runtime.sendMessage(
      {
        type: 'ANALYZE_FEN',
        fen,
        engine: config.engine,
        multiPv,
        limitElo: config.humanMode ? config.targetElo : 0,
        humanMode: config.humanMode,
        brilliantMode: config.brilliantMode,
        complexMode: config.complexMode,
        liveStream: config.liveStream,
        movetimeMs,
        depth
      },
      (res) => {
        if (chrome.runtime.lastError || !res?.ok || !res.bestMove) return;
        const currentBoard = getBoard();
        if (currentBoard) {
          renderMove(currentBoard, res.bestMove, res.eval, turn, res.altMove, res.ponderMove, res.altMove3, res.classification);
          tryAutoMove(currentBoard, res.bestMove, fen, turn);
          if (config.premoveBeta && config.autoMove && res.ponderMove && turn !== (isFlipped(currentBoard) ? 'b' : 'w')) {
            setTimeout(() => {
              const b = getBoard();
              if (b) {
                const pFrom = getSquareClientCenter(b, res.ponderMove.slice(0, 2));
                const pTo = getSquareClientCenter(b, res.ponderMove.slice(2, 4));
                dispatchClickAt(b, pFrom.x, pFrom.y);
                setTimeout(() => dispatchClickAt(b, pTo.x, pTo.y), 35);
              }
            }, 120);
          }
        }
      }
    );
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'LIVE_EVAL' && msg.fen === lastFen && msg.bestMove) {
      const board = getBoard();
      if (board) {
        renderMove(board, msg.bestMove, msg.eval, msg.fen.split(' ')[1], msg.altMove, msg.ponderMove, msg.altMove3, msg.classification);
      }
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.code === 'KeyX') {
      const next = !config.enabled;
      chrome.storage.local.set({ enabled: next });
    } else if (e.altKey && e.code === 'KeyH') {
      stealthHidden = !stealthHidden;
      if (stealthHidden) {
        clearOverlay();
      } else {
        lastFen = '';
        scheduleScan();
      }
    } else if (e.altKey && e.code === 'KeyM') {
      lastFen = '';
      scheduleScan();
    }
  });

  function scheduleScan() {
    clearTimeout(debounceTimer);
    const delay = config.bulletMode ? BULLET_DEBOUNCE_MS : 120;
    debounceTimer = setTimeout(scanAndAnalyze, delay);
  }

  const observer = new MutationObserver(() => {
    scheduleScan();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class']
  });
})();
