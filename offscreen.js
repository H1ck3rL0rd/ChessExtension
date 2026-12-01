// Stockfish faylının adı (qovluqdakı faylla eyni olmalıdır)
const ENGINE_FILE = 'stockfish.js';

const sf = new Worker(ENGINE_FILE);
let handler = null;
let queue = Promise.resolve();

sf.onmessage = (e) => {
  const line = typeof e.data === 'string' ? e.data : String(e.data);
  if (handler) handler(line);
};

function run(cmd, until, onLine) {
  return new Promise((resolve) => {
    handler = (line) => {
      if (onLine) onLine(line);
      if (line.startsWith(until)) { handler = null; resolve(line); }
    };
    sf.postMessage(cmd);
  });
}

const init = (async () => {
  await run('uci', 'uciok');
  await run('isready', 'readyok');
})();

function evaluate(fen, depth) {
  queue = queue.then(async () => {
    await init;
    let cp = 0;
    sf.postMessage('position fen ' + fen);
    await run('go depth ' + depth, 'bestmove', (line) => {
      const m = line.match(/score (cp|mate) (-?\d+)/);
      if (!m || /lowerbound|upperbound/.test(line)) return;
      const v = parseInt(m[2], 10);
      cp = m[1] === 'cp' ? v : (v > 0 ? 10000 - v * 10 : -10000 - v * 10);
    });
    return cp; // hərəkət növbəsi olan tərəfin gözündən
  });
  return queue;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.target !== 'offscreen') return;
  evaluate(msg.fen, msg.depth).then(
    (cp) => sendResponse({ cp }),
    (err) => sendResponse({ error: String(err) })
  );
  return true;
});
