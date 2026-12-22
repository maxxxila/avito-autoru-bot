// Кнопка «В бота» на странице выдачи. Читает только ту страницу, которую ты открыл сам,
// и только когда ты нажмёшь кнопку. Ничего не листает и не открывает в фоне.
(function () {
  const isAvito = /(^|\.)avito\.ru$/.test(location.hostname) && /\/avtomobili\//.test(location.pathname);
  const isAutoru = location.hostname === "auto.ru" && /\/cars\//.test(location.pathname);
  if (!isAvito && !isAutoru) return;

  const isItem = isAvito && /_\d{6,}(?:[/?#]|$)/.test(location.pathname);

  function countCards() {
    if (isAvito) return document.querySelectorAll('[data-marker="item"]').length;
    return document.querySelectorAll('a[href*="/cars/used/sale/"]').length;
  }

  const btn = document.createElement("button");
  btn.id = "carscan-send";
  Object.assign(btn.style, {
    position: "fixed", right: "20px", bottom: "20px", zIndex: 2147483647,
    padding: "12px 18px", borderRadius: "24px", border: "none", cursor: "pointer",
    background: "#229ED9", color: "#fff", font: "600 15px system-ui, sans-serif",
    boxShadow: "0 4px 14px rgba(0,0,0,.25)",
  });

  function label() {
    if (isItem) { btn.textContent = "Проверить в боте"; return; }
    const n = countCards();
    btn.textContent = n ? `В бота (${n})` : "В бота";
  }
  label();
  setInterval(() => { if (!btn.disabled) label(); }, 3000);

  btn.addEventListener("click", () => {
    btn.disabled = true;
    btn.textContent = "Отправляю…";
    chrome.runtime.sendMessage(
      { type: "carscan-send", url: location.href, html: document.documentElement.outerHTML },
      (res) => {
        btn.disabled = false;
        if (res && res.ok) {
          btn.textContent = res.item ? "Готово, ответ в Telegram" : `Готово: ${res.found} на странице, всего ${res.total}`;
        } else {
          btn.textContent = (res && res.error) || "Не получилось";
        }
        setTimeout(label, 6000);
      }
    );
  });

  document.body.appendChild(btn);
})();
