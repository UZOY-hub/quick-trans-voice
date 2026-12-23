const JAPANESE_CHAR_REGEX = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/;

function isJapaneseText(text) {
  return JAPANESE_CHAR_REGEX.test(text);
}

function buildGoogleTranslateUrl(text, targetLang) {
  return `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;
}

function extractTranslatedText(data) {
  return data[0].map((item) => item[0]).join("");
}

function handleTranslateMessage(text, sendResponse) {
  const sourceIsJa = isJapaneseText(text);
  const targetLang = sourceIsJa ? "en" : "ja";
  const url = buildGoogleTranslateUrl(text, targetLang);

  fetch(url)
    .then((res) => res.json())
    .then((data) => {
      sendResponse({
        success: true,
        translated: extractTranslatedText(data),
        sourceIsJa,
        targetLang
      });
    })
    .catch((err) => {
      sendResponse({ success: false, error: err.message });
    });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "TRANSLATE") return;
  handleTranslateMessage(message.text, sendResponse);
  return true; // 非同期レスポンスを維持
});
