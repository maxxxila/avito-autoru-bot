// Пересылает страницу в бота. Сам никуда не ходит и страниц не открывает.
const LOCAL = "http://127.0.0.1:8765";

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== "carscan-send") return false;
  chrome.storage.sync.get({ botUrl: "", botKey: "" }, ({ botUrl, botKey }) => {
    const base = botUrl || LOCAL;
    const headers = { "Content-Type": "application/json", "X-Carscan": "1" };
    if (botKey) headers["X-Carscan-Key"] = botKey;
    fetch(`${base}/ingest`, { method: "POST", headers, body: JSON.stringify(msg.payload) })
      .then(async (r) => {
        let data = {};
        try { data = await r.json(); } catch (_) {}
        sendResponse({ ok: r.ok, ...data });
      })
      .catch(() => sendResponse({
        ok: false,
        error: botUrl ? "Бот не отвечает, попробуй позже" : "Укажи адрес и ключ: нажми на значок расширения",
      }));
  });
  return true; // ответ придёт асинхронно
});
