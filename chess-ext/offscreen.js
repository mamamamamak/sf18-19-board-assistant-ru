const ENGINE_MAP = {
  '15': 'engine/stockfish-15.js',
  '16': 'engine/stockfish-16-single.js',
  '17': 'engine/stockfish-17-single.js',
  '18': 'engine/stockfish-18-single.js',
  '19': 'engine/stockfish-19-single.js'
};
const DEFAULT_ENGINE = '18';

let worker = null;
let currentEngine = DEFAULT_ENGINE;
let engineReady = false;
let currentMultiPv = 1;
let currentLimitElo = 0;
let currentHumanMode = false;
let currentBrilliantMode = false;
let currentComplexMode = false;
let currentLiveStream = false;
let currentTabId = null;
let currentFen = '';
let pendingResolve = null;
let latestLines = {};
let activeSearchId = 0;

function getWorkerUrl(engineKey) {
  const baseUrl = chrome.runtime.getURL(ENGINE_MAP[engineKey]);
  if (engineKey === '15') {
    const wasmUrl = chrome.runtime.getURL('engine/stockfish-15.wasm');
    return `${baseUrl}#${encodeURIComponent(wasmUrl)}`;
  }
  return baseUrl;
}

function getPieceAtSquare(fen, sq) {
  if (!fen || !sq || sq.length < 2) return null;
  const placement = fen.split(' ')[0];
  const rows = placement.split('/');
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  const rowIdx = 7 - rank;
  if (rowIdx < 0 || rowIdx > 7 || file < 0 || file > 7) return null;
  let col = 0;
  for (const ch of rows[rowIdx] || '') {
    if (ch >= '1' && ch <= '8') {
      col += Number(ch);
    } else {
      if (col === file) return ch;
      col++;
    }
  }
  return null;
}

const PIECE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 };

function isTacticalSacrifice(fen, uci) {
  if (!uci || uci.length < 4) return false;
  const mover = getPieceAtSquare(fen, uci.slice(0, 2));
  const target = getPieceAtSquare(fen, uci.slice(2, 4));
  if (!mover) return false;
  const moverVal = PIECE_VAL[mover.toLowerCase()] || 0;
  const targetVal = target ? (PIECE_VAL[target.toLowerCase()] || 0) : 0;
  const destRank = Number(uci[3]);
  const isWhite = mover === mover.toUpperCase();
  const deepInvasion = isWhite ? destRank >= 6 : destRank <= 3;
  return (moverVal >= 3 && moverVal > targetVal && (targetVal > 0 || deepInvasion));
}

function isSimplifyingTrade(fen, uci) {
  if (!uci || uci.length < 4) return false;
  const mover = getPieceAtSquare(fen, uci.slice(0, 2));
  const target = getPieceAtSquare(fen, uci.slice(2, 4));
  if (!mover || !target) return false;
  return mover.toLowerCase() === target.toLowerCase() && (PIECE_VAL[mover.toLowerCase()] || 0) >= 3;
}

function pickModeMove(fen, bestMove, line1, line2, line3) {
  const candidates = [line1, line2, line3].filter((l) => l && l.pv?.[0]);
  if (!line1) return { chosenMove: bestMove, classification: '★' };

  const bestCp = line1.mate !== null ? (line1.mate > 0 ? 10000 - line1.mate : -10000) : (line1.cp ?? 0);
  const secondCp = line2 ? (line2.mate !== null ? (line2.mate > 0 ? 10000 - line2.mate : -10000) : (line2.cp ?? 0)) : bestCp - 200;

  if (currentBrilliantMode) {
    for (const cand of candidates) {
      const candCp = cand.mate !== null ? (cand.mate > 0 ? 10000 - cand.mate : -10000) : (cand.cp ?? 0);
      if (bestCp - candCp <= 45 && candCp >= 60 && isTacticalSacrifice(fen, cand.pv[0])) {
        return { chosenMove: cand.pv[0], classification: '!!' };
      }
    }
    if (bestCp >= 110 && isTacticalSacrifice(fen, line1.pv?.[0] || bestMove)) {
      return { chosenMove: line1.pv?.[0] || bestMove, classification: '!!' };
    }
  }

  if (currentComplexMode) {
    let bestComplex = null;
    for (const cand of candidates) {
      const candCp = cand.mate !== null ? (cand.mate > 0 ? 10000 - cand.mate : -10000) : (cand.cp ?? 0);
      if (bestCp - candCp > 45) continue;
      const move = cand.pv[0];
      const simplifies = isSimplifyingTrade(fen, move);
      const sharp = !simplifies && (isTacticalSacrifice(fen, move) || (cand.pv.length >= 4));
      if (sharp && !bestComplex) {
        bestComplex = move;
      }
    }
    if (bestComplex) {
      return { chosenMove: bestComplex, classification: bestComplex === line1.pv?.[0] ? '!' : '?!' };
    }
  }

  if (currentHumanMode && line2?.pv?.[0] && line1.mate === null && line2.mate === null) {
    const gap = (line1.cp ?? 0) - (line2.cp ?? 0);
    if (gap <= 35 && Math.random() < 0.28) {
      return { chosenMove: line2.pv[0], classification: '✓' };
    }
  }

  if (isTacticalSacrifice(fen, line1.pv?.[0] || bestMove) && bestCp >= 140 && bestCp - secondCp >= 80) {
    return { chosenMove: bestMove, classification: '!!' };
  }
  if (bestCp - secondCp >= 120 || (line1.mate !== null && line1.mate > 0)) {
    return { chosenMove: bestMove, classification: '!' };
  }
  return { chosenMove: bestMove, classification: '★' };
}

function initWorker(engineKey = DEFAULT_ENGINE) {
  const targetKey = ENGINE_MAP[engineKey] ? engineKey : DEFAULT_ENGINE;
  if (worker && currentEngine === targetKey) return;

  if (worker) {
    if (pendingResolve) {
      const prev = pendingResolve;
      pendingResolve = null;
      prev({ ok: false, cancelled: true });
    }
    worker.terminate();
    worker = null;
    engineReady = false;
    currentMultiPv = 1;
    currentLimitElo = 0;
  }

  currentEngine = targetKey;
  worker = new Worker(getWorkerUrl(currentEngine));

  worker.onmessage = (e) => {
    const line = typeof e.data === 'string' ? e.data : String(e.data ?? '');
    if (!line) return;

    if (line === 'uciok') {
      worker.postMessage('setoption name Hash value 64');
      worker.postMessage('isready');
      return;
    }

    if (line === 'readyok') {
      engineReady = true;
      return;
    }

    if (line.startsWith('info ') && line.includes(' pv ')) {
      const parsed = parseInfoLine(line);
      if (parsed) {
        latestLines[parsed.multipv] = parsed;
        if (currentLiveStream && currentTabId && parsed.multipv === 1 && parsed.depth >= 6 && parsed.depth % 2 === 0) {
          chrome.runtime.sendMessage({
            type: 'LIVE_EVAL',
            tabId: currentTabId,
            fen: currentFen,
            bestMove: parsed.pv?.[0] || null,
            altMove: latestLines[2]?.pv?.[0] || null,
            altMove3: latestLines[3]?.pv?.[0] || null,
            ponderMove: parsed.pv?.[1] || null,
            eval: parsed,
            classification: pickModeMove(currentFen, parsed.pv?.[0] || null, parsed, latestLines[2], latestLines[3]).classification
          }).catch(() => {});
        }
      }
      return;
    }

    if (line.startsWith('bestmove ')) {
      const parts = line.split(/\s+/);
      const bestMove = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
      const line1 = latestLines[1] || null;
      const line2 = latestLines[2] || null;
      const line3 = latestLines[3] || null;
      const { chosenMove, classification } = pickModeMove(currentFen, bestMove, line1, line2, line3);

      if (pendingResolve) {
        const resolve = pendingResolve;
        pendingResolve = null;
        resolve({
          ok: true,
          bestMove: chosenMove,
          classification,
          eval: line1,
          ponderMove: line1?.pv?.[1] || null,
          altMove: line2?.pv?.[0] || null,
          altMove3: line3?.pv?.[0] || null
        });
      }
    }
  };

  worker.onerror = (err) => {
    if (pendingResolve) {
      const resolve = pendingResolve;
      pendingResolve = null;
      resolve({ ok: false, error: err.message || 'Worker error' });
    }
    worker = null;
    engineReady = false;
  };

  worker.postMessage('uci');
}

function parseInfoLine(line) {
  const cpMatch = line.match(/\bscore cp (-?\d+)/);
  const mateMatch = line.match(/\bscore mate (-?\d+)/);
  const depthMatch = line.match(/\bdepth (\d+)/);
  const mpvMatch = line.match(/\bmultipv (\d+)/);
  const pvMatch = line.match(/\bpv (.+)$/);
  const pv = pvMatch ? pvMatch[1].trim().split(/\s+/) : [];

  return {
    multipv: mpvMatch ? Number(mpvMatch[1]) : 1,
    depth: depthMatch ? Number(depthMatch[1]) : 0,
    cp: cpMatch ? Number(cpMatch[1]) : null,
    mate: mateMatch ? Number(mateMatch[1]) : null,
    pv
  };
}

async function waitReady(engineKey = DEFAULT_ENGINE, timeoutMs = 8000) {
  initWorker(engineKey);
  const start = Date.now();
  while (!engineReady) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Stockfish ${engineKey} init timeout`);
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

async function analyzeFen(
  fen,
  movetimeMs = 350,
  depth = 0,
  engineKey = DEFAULT_ENGINE,
  multiPv = 1,
  limitElo = 0,
  humanMode = false,
  liveStream = false,
  tabId = null,
  brilliantMode = false,
  complexMode = false
) {
  await waitReady(engineKey);
  const myId = ++activeSearchId;

  if (pendingResolve) {
    worker.postMessage('stop');
    const prev = pendingResolve;
    pendingResolve = null;
    prev({ ok: false, cancelled: true });
  }

  currentHumanMode = Boolean(humanMode);
  currentBrilliantMode = Boolean(brilliantMode);
  currentComplexMode = Boolean(complexMode);
  currentLiveStream = Boolean(liveStream);
  currentTabId = tabId;
  currentFen = fen;
  const minPv = (currentBrilliantMode || currentComplexMode) ? 3 : (currentHumanMode ? 2 : 1);
  const targetMultiPv = Math.max(minPv, Math.min(3, multiPv || 1));
  if (targetMultiPv !== currentMultiPv) {
    currentMultiPv = targetMultiPv;
    worker.postMessage(`setoption name MultiPV value ${currentMultiPv}`);
  }

  const targetElo = limitElo > 0 ? Math.max(1320, Math.min(2850, Number(limitElo))) : 0;
  if (targetElo !== currentLimitElo) {
    currentLimitElo = targetElo;
    if (currentLimitElo > 0) {
      worker.postMessage('setoption name UCI_LimitStrength value true');
      worker.postMessage(`setoption name UCI_Elo value ${currentLimitElo}`);
    } else {
      worker.postMessage('setoption name UCI_LimitStrength value false');
    }
  }

  latestLines = {};
  worker.postMessage(`position fen ${fen}`);
  if (depth > 0) {
    worker.postMessage(`go depth ${depth}`);
  } else {
    worker.postMessage(`go movetime ${movetimeMs}`);
  }

  return new Promise((resolve) => {
    pendingResolve = (res) => {
      if (myId !== activeSearchId) {
        resolve({ ok: false, cancelled: true });
        return;
      }
      resolve(res);
    };
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return false;

  if (msg.type === 'ANALYZE_FEN') {
    analyzeFen(
      msg.fen,
      msg.movetimeMs,
      msg.depth,
      msg.engine,
      msg.multiPv,
      msg.limitElo,
      msg.humanMode,
      msg.liveStream,
      msg.tabId,
      msg.brilliantMode,
      msg.complexMode
    )
      .then(sendResponse)
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  return false;
});
