export const STORE_URL = "https://chromewebstore.google.com/detail/kafghceelccnmcdhldnbeejojpllengg";
export const DESCRIPTION = "Поиск наилучшего предложения!\n\n"
  + "1. Пропиши запрос.\n"
  + "2. Выгрузи мне подборку через наше расширение (Chrome, Яндекс Браузер): " + STORE_URL + "\n"
  + "3. Получаешь топ: сверху машины дешевле похожих по году, пробегу и коробке, битые отмечены.\n\n"
  + "Жми «Старт» и погнали.";
export const SHORT_DESCRIPTION = "Ловлю тачки дешевле рынка на Авито. Битые отмечаю, цену сравниваю с похожими.";
export const WELCOME = "🚗 <b>Найду тачку дешевле рынка</b>\n\n"
  + "1. Напиши модель: <code>солярис</code>\n"
  + "2. Ответь на пару вопросов\n"
  + "3. Открой выдачу и жми «В бота»\n\n"
  + "<i>Можно сразу одной строкой: <code>солярис 2017-2020 до 900к москва</code></i>\n\n"
  + `Расширение: <a href="${STORE_URL}">установить</a>\n/key: ключ для расширения\n/new: новый поиск`;
export const COMMANDS = [["new", "Новый поиск"], ["key", "Ключ для расширения"], ["help", "Как пользоваться"], ["id", "Мой Telegram id"]];
export const SUPPORT_COMMAND = ["support", "Поддержка"];
export const supportText = (email) => `💬 <b>Поддержка</b>\n\nЕсли что-то не работает или есть идея, напиши на почту:\n<code>${email}</code>\n\nПриложи скрин и, если можно, ответ бота на /debug.`;
