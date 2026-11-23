function isJapaneseText(text) {
  return /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test(text);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "TRANSLATE") {
    const sourceIsJa = isJapaneseText(message.text);
    const targetLang = sourceIsJa ? "en" : "ja";
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(message.text)}`;

    fetch(url)
      .then((res) => res.json())
      .then((data) => {
        const translated = data[0].map((item) => item[0]).join("");
        sendResponse({
          success: true,
          translated,
          sourceIsJa,
          targetLang
        });
      })
      .catch((err) => {
        sendResponse({ success: false, error: err.message });
      });

    return true; // 非同期レスポンスを維持
  }
});