// Пересылает страницу в бота на этом же ПК. Сам никуда не ходит и страниц не открывает.
const BOT_URL = "http://127.0.0.1:8765/ingest";

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== "carscan-send") return false;
  fetch(BOT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Carscan": "1" },
    body: JSON.stringify({ url: msg.url, html: msg.html }),
  })
    .then(async (r) => {
      let data = {};
      try { data = await r.json(); } catch (_) {}
      sendResponse({ ok: r.ok, ...data });
    })
    .catch(() => sendResponse({ ok: false, error: "Бот не отвечает. Запущен ли start.bat?" }));
  return true; // ответ придёт асинхронно
});
