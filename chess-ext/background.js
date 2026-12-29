const OFFSCREEN_URL = 'offscreen.html';
let creatingOffscreen = null;

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }
  creatingOffscreen = chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: [chrome.offscreen.Reason.WORKERS],
    justification: 'Run Stockfish 15-19 WASM Web Worker for position evaluation'
  });
  try {
    await creatingOffscreen;
  } finally {
    creatingOffscreen = null;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target === 'offscreen') return false;

  if (msg?.type === 'LIVE_EVAL' && msg.tabId) {
    chrome.tabs.sendMessage(msg.tabId, {
      type: 'LIVE_EVAL',
      fen: msg.fen,
      bestMove: msg.bestMove,
      altMove: msg.altMove,
      altMove3: msg.altMove3,
      ponderMove: msg.ponderMove,
      eval: msg.eval,
      classification: msg.classification || null
    }).catch(() => {});
    return false;
  }

  if (msg?.type === 'ANALYZE_FEN') {
    (async () => {
      try {
        await ensureOffscreen();
        const res = await chrome.runtime.sendMessage({
          target: 'offscreen',
          type: 'ANALYZE_FEN',
          tabId: sender.tab?.id || null,
          fen: msg.fen,
          movetimeMs: msg.movetimeMs,
          depth: msg.depth,
          engine: msg.engine,
          multiPv: msg.multiPv,
          limitElo: msg.limitElo,
          humanMode: msg.humanMode,
          brilliantMode: msg.brilliantMode,
          complexMode: msg.complexMode,
          liveStream: msg.liveStream
        });
        sendResponse(res);
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    })();
    return true;
  }

  return false;
});
