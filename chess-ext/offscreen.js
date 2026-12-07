const ENGINE_MAP = {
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
let currentLiveStream = false;
let currentTabId = null;
let currentFen = '';
let pendingResolve = null;
let latestLines = {};
let activeSearchId = 0;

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
  worker = new Worker(chrome.runtime.getURL(ENGINE_MAP[currentEngine]));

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
            eval: parsed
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
      let chosenMove = bestMove;

      if (currentHumanMode && line1 && line2?.pv?.[0] && line1.mate === null && line2.mate === null) {
        const gap = (line1.cp ?? 0) - (line2.cp ?? 0);
        if (gap <= 35 && Math.random() < 0.28) {
          chosenMove = line2.pv[0];
        }
      }

      if (pendingResolve) {
        const resolve = pendingResolve;
        pendingResolve = null;
        resolve({
          ok: true,
          bestMove: chosenMove,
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

async function analyzeFen(fen, movetimeMs = 350, depth = 0, engineKey = DEFAULT_ENGINE, multiPv = 1, limitElo = 0, humanMode = false, liveStream = false, tabId = null) {
  await waitReady(engineKey);
  const myId = ++activeSearchId;

  if (pendingResolve) {
    worker.postMessage('stop');
    const prev = pendingResolve;
    pendingResolve = null;
    prev({ ok: false, cancelled: true });
  }

  currentHumanMode = Boolean(humanMode);
  currentLiveStream = Boolean(liveStream);
  currentTabId = tabId;
  currentFen = fen;
  const targetMultiPv = Math.max(1, Math.min(3, multiPv || (currentHumanMode ? 2 : 1)));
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
      msg.tabId
    )
      .then(sendResponse)
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  return false;
});
