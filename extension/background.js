// Пересылает страницу в бота. Сам никуда не ходит и страниц не открывает.
const SERVER = "https://avito-autoru-bot.tessellate-tutov.workers.dev"; // бот на Cloudflare
const LOCAL = "http://127.0.0.1:8765"; // бот на ПК, если указать этот адрес в настройках

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== "carscan-send") return false;
  chrome.storage.sync.get({ botUrl: "", botKey: "" }, ({ botUrl, botKey }) => {
    const base = botUrl || SERVER;
    const headers = { "Content-Type": "application/json", "X-Carscan": "1" };
    if (botKey) headers["X-Carscan-Key"] = botKey;
    fetch(`${base}/ingest`, { method: "POST", headers, body: JSON.stringify(msg.payload) })
      .then(async (r) => {
        let data = {};
        try { data = await r.json(); } catch (_) {}
        if (r.status === 401) data.error = "Нужен ключ: напиши боту /key и вставь его в расширение (нажми на значок)";
        sendResponse({ ok: r.ok, ...data });
      })
      .catch(() => sendResponse({
        ok: false,
        error: base === LOCAL ? "Бот на ПК не отвечает. Запущен ли start.bat?" : "Бот не отвечает, попробуй позже",
      }));
  });
  return true; // ответ придёт асинхронно
});
