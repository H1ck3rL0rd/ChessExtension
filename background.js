async function ensureOffscreen() {
  if (chrome.offscreen.hasDocument && (await chrome.offscreen.hasDocument())) return;
  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['WORKERS'],
      justification: 'Run the Stockfish engine in a Web Worker'
    });
  } catch (e) {
    if (!String(e).includes('Only a single offscreen')) throw e;
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type !== 'ensure') return;
  ensureOffscreen().then(() => sendResponse({ ok: true }));
  return true;
});
