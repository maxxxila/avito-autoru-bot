const $ = (id) => document.getElementById(id);
chrome.storage.sync.get({ botUrl: "", botKey: "" }, (s) => { $("url").value = s.botUrl; $("key").value = s.botKey; });
$("save").addEventListener("click", () => {
  const botUrl = $("url").value.trim().replace(/\/+$/, "");
  const botKey = $("key").value.trim();
  const st = $("status");
  st.className = "";
  if (botUrl && !/^https:\/\/[a-z0-9.-]+\.workers\.dev$/i.test(botUrl) && botUrl !== "http://127.0.0.1:8765") {
    st.className = "err"; st.textContent = "Адрес должен быть вида https://….workers.dev (его пришлёт бот)"; return;
  }
  chrome.storage.sync.set({ botUrl, botKey }, () => { st.textContent = "Сохранено. Открой выдачу и жми «В бота»."; });
});
