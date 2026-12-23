// Кнопка «В бота». Читает только страницу, которую ты открыл сам, и только по нажатию.
// Ничего не листает и не открывает в фоне. Кнопка «Следующая страница» открывает её во вкладке
// по твоему нажатию и сразу отправляет в бота.
(function () {
  const isAvito = /(^|\.)avito\.ru$/.test(location.hostname) && /\/avtomobili/.test(location.pathname);
  const isAutoru = location.hostname === "auto.ru" && /\/cars\//.test(location.pathname);
  if (!isAvito && !isAutoru) return;
  const isItem = isAvito && /_\d{6,}(?:[/?#]|$)/.test(location.pathname);

  const pick = (root, sel) => root.querySelector(sel);
  const html = (n) => (n ? n.outerHTML : "");

  // из карточки выдачи берём только нужные куски, чтобы боту было легко
  function avitoCard(c) {
    const title = pick(c, '[data-marker="item-title"]') || pick(c, 'a[href*="_"]');
    const parts = [title, pick(c, 'meta[itemprop="price"]'), pick(c, '[data-marker="item-specific-params"]'),
      pick(c, 'meta[itemprop="description"]'), pick(c, '[data-marker="item-address"]')].map(html).join("");
    return { html: `<div data-marker="item" data-item-id="${c.getAttribute("data-item-id") || ""}">${parts}</div>`,
      text: (c.innerText || "").slice(0, 1500) };
  }

  // бесплатная сводка Автотеки: ищем самый маленький блок со словом «Автотека» и данными про ДТП/владельцев
  function autotekaText() {
    let best = null;
    for (const el of document.querySelectorAll("section, div, article")) {
      const t = el.innerText || "";
      if (t.length < 30 || t.length > 2500 || !/автотек/i.test(t) || !/дтп|владел|такси|ограничен/i.test(t)) continue;
      if (!best || t.length < best.length) best = t;
    }
    return best ? best.slice(0, 2500) : "";
  }

  function avitoItem() {
    const paramsBox = pick(document, '[data-marker="item-view/item-params"]') || pick(document, '[class*="params"]');
    const priceNode = pick(document, '[itemprop="price"][content]') || pick(document, '[data-marker="item-view/item-price"]');
    const desc = pick(document, '[data-marker="item-view/item-description"]') || pick(document, '[itemprop="description"]');
    return {
      title: (pick(document, '[data-marker="item-view/title-info"]') || pick(document, "h1") || {}).innerText || document.title,
      price: priceNode ? priceNode.getAttribute("content") || priceNode.innerText : "",
      params: paramsBox ? [...paramsBox.querySelectorAll("li")].map((li) => li.innerText.trim()).slice(0, 60) : [],
      description: desc ? desc.innerText.slice(0, 6000) : (pick(document, 'meta[property="og:description"]') || {}).content || "",
      ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).slice(0, 5),
      autoteka: autotekaText(),
    };
  }

  function payload(local) {
    if (local) return { url: location.href, html: document.documentElement.outerHTML }; // бот на ПК
    if (isItem) return { url: location.href, kind: "item", item: avitoItem() };
    if (isAvito) return { url: location.href, kind: "search", cards: [...document.querySelectorAll('[data-marker="item"]')].map(avitoCard) };
    const blobs = [...document.querySelectorAll("script")].map((s) => s.textContent).filter((t) => t.includes("price_info")).slice(0, 3);
    return { url: location.href, kind: "autoru", blobs };
  }

  function countCards() {
    if (isAvito) return document.querySelectorAll('[data-marker="item"]').length;
    return document.querySelectorAll('a[href*="/cars/used/sale/"]').length;
  }

  const btn = document.createElement("button");
  btn.id = "carscan-send";
  Object.assign(btn.style, {
    position: "fixed", right: "20px", bottom: "20px", zIndex: 2147483647,
    width: "220px", padding: "12px 0", borderRadius: "24px", border: "none", cursor: "pointer", textAlign: "center",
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

  // следующая страница выдачи Авито: ?p=2, ?p=3…
  function nextUrl() {
    const u = new URL(location.href);
    const p = parseInt(u.searchParams.get("p") || "1", 10);
    u.searchParams.set("p", String(p + 1));
    u.hash = "";
    return u.toString();
  }
  const next = document.createElement("button");
  Object.assign(next.style, {
    position: "fixed", right: "20px", bottom: "74px", zIndex: 2147483647, display: "none",
    width: "220px", padding: "10px 0", borderRadius: "24px", border: "2px solid #229ED9", cursor: "pointer", textAlign: "center",
    background: "#fff", color: "#229ED9", font: "600 14px system-ui, sans-serif",
    boxShadow: "0 4px 14px rgba(0,0,0,.15)",
  });
  next.textContent = "Следующая страница →";
  next.addEventListener("click", () => {
    try { sessionStorage.setItem("carscan-next", String(Date.now())); } catch { /* приватный режим */ }
    location.href = nextUrl();
  });
  if (isAvito && !isItem) document.body.appendChild(next);

  function send() {
    btn.disabled = true;
    btn.textContent = "Отправляю…";
    chrome.storage.sync.get({ botUrl: "" }, ({ botUrl }) => {
      const local = botUrl.startsWith("http://127.0.0.1");
      chrome.runtime.sendMessage({ type: "carscan-send", payload: payload(local) }, (res) => {
        btn.disabled = false;
        if (res && res.ok) {
          if (res.item) btn.textContent = "Готово, ответ в Telegram";
          else if (res.added === 0) btn.textContent = "Эта страница уже была";
          else btn.textContent = `Готово: всего ${res.total}`;
          if (isAvito && !isItem && res.found) next.style.display = "block";
        }
        else btn.textContent = (res && res.error) || "Не получилось";
        setTimeout(label, 6000);
      });
    });
  }
  btn.addEventListener("click", send);
  document.body.appendChild(btn);

  // пришли сюда кнопкой «Следующая страница»: ждём, пока прогрузятся объявления, и отправляем
  let pending = 0;
  try { pending = +sessionStorage.getItem("carscan-next") || 0; sessionStorage.removeItem("carscan-next"); } catch { /* нет доступа */ }
  if (isAvito && !isItem && pending && Date.now() - pending < 60000) {
    let tries = 0;
    const wait = setInterval(() => {
      tries += 1;
      if (countCards() || tries > 20) { clearInterval(wait); if (countCards()) send(); }
    }, 500);
  }
})();
