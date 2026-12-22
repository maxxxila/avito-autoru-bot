const $ = (id) => document.getElementById(id);
chrome.storage.sync.get({ botUrl: "", botKey: "" }, (s) => { $("url").value = s.botUrl; $("key").value = s.botKey; });
$("save").addEventListener("click", () => {
  const botUrl = $("url").value.trim().replace(/\/+$/, "");
  const botKey = $("key").value.trim();
  const st = $("status");
  st.className = "";
  if (botUrl && botUrl !== "https://avito-autoru-bot.tessellate-tutov.workers.dev" && botUrl !== "http://127.0.0.1:8765") {
    st.className = "err"; st.textContent = "Оставь адрес пустым или укажи http://127.0.0.1:8765 для бота на ПК"; return;
  }
  if (!botKey && botUrl !== "http://127.0.0.1:8765") { st.className = "err"; st.textContent = "Вставь ключ из бота (/key)"; return; }
  chrome.storage.sync.set({ botUrl, botKey }, () => { st.textContent = "Сохранено. Открой выдачу и жми «В бота»."; });
});
