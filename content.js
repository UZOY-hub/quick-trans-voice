let popupEl = null;
let cachedVoices = [];

function loadVoices() {
  const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
  if (voices && voices.length > 0) {
    cachedVoices = voices;
  }
}

if (window.speechSynthesis) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function removePopup() {
  if (popupEl) {
    popupEl.remove();
    popupEl = null;
  }
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}

// テキスト中に日本語文字（ひらがな・カタカナ・漢字）が含まれるかで言語を判別
function detectLanguage(text) {
  const hasJapanese = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test(text);
  return hasJapanese ? "ja-JP" : "en-US";
}

// 言語に応じて優先度の高い音声を選択
function pickVoice(targetLang) {
  if (!cachedVoices || cachedVoices.length === 0) {
    loadVoices();
  }
  const voices = cachedVoices;
  if (!voices || voices.length === 0) return null;

  if (targetLang.startsWith("en")) {
    const enVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith("en"));
    if (enVoices.length === 0) return null;

    // 優先度スコアを付けて最適な英語音声を選ぶ
    const scored = enVoices
      .map((v) => {
        const name = v.name.toLowerCase();
        const lang = v.lang.toLowerCase();
        let score = 0;

        // Google音声・自然系・高品質系を優先
        if (name.includes("google")) score += 50;
        if (name.includes("natural") || name.includes("neural") || name.includes("online")) score += 40;
        if (name.includes("enhanced") || name.includes("premium")) score += 30;

        // 米国英語（en-US）を基本優先
        if (lang === "en-us") score += 15;
        else if (lang.startsWith("en-")) score += 5;

        // 癖が強い・古い固定音声になりやすい名前をやや下げる
        if (name.includes("espeak") || name.includes("festival")) score -= 50;

        return { voice: v, score };
      })
      .sort((a, b) => b.score - a.score);

    return scored[0].voice;
  }

  // 日本語などの場合は該当言語の音声を優先
  const langPrefix = targetLang.split("-")[0].toLowerCase();
  const matched = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(langPrefix));
  if (matched.length > 0) {
    const jaScored = matched
      .map((v) => {
        const name = v.name.toLowerCase();
        let score = 0;
        if (name.includes("google")) score += 40;
        if (name.includes("natural") || name.includes("neural") || name.includes("online")) score += 35;
        if (v.lang.toLowerCase() === targetLang.toLowerCase()) score += 10;
        return { voice: v, score };
      })
      .sort((a, b) => b.score - a.score);
    return jaScored[0].voice;
  }

  return null;
}

function speakText(text, lang) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();

  const resolvedLang = lang || detectLanguage(text);
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = resolvedLang;

  const selectedVoice = pickVoice(resolvedLang);
  if (selectedVoice) {
    utter.voice = selectedVoice;
  }

  utter.rate = 0.98;
  window.speechSynthesis.speak(utter);
}

function createButton(label, bgColor, onClick) {
  const btn = document.createElement("button");
  btn.textContent = label;
  btn.style.cssText = `
    background: ${bgColor};
    color: white;
    border: none;
    border-radius: 6px;
    padding: 4px 9px;
    font-size: 12px;
    font-weight: bold;
    cursor: pointer;
  `;
  btn.onclick = onClick;
  return btn;
}

function showPopup(x, y, originalText, translatedText, sourceIsJa, autoSpeak = true) {
  removePopup();

  popupEl = document.createElement("div");
  popupEl.style.cssText = `
    position: fixed;
    left: ${Math.min(x, window.innerWidth - 330)}px;
    top: ${Math.min(y + 12, window.innerHeight - 150)}px;
    z-index: 2147483647;
    background: #1e293b;
    color: #f8fafc;
    padding: 12px 14px;
    border-radius: 10px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 14px;
    max-width: 310px;
    line-height: 1.5;
    border: 1px solid #334155;
  `;

  // フラッシュカード等のクリック反転イベントに干渉しないよう伝播を止める
  ["mousedown", "mouseup", "click"].forEach((ev) => {
    popupEl.addEventListener(ev, (e) => e.stopPropagation());
  });

  const header = document.createElement("div");
  header.style.cssText = "display:flex; align-items:center; justify-content:space-between; gap:6px; margin-bottom:8px;";

  const btnGroup = document.createElement("div");
  btnGroup.style.cssText = "display:flex; align-items:center; gap:6px; flex-wrap:wrap;";

  if (sourceIsJa) {
    // 日本語選択時：選択した日本語（ja-JP）と英語訳（en-US）の両方を選べる
    const jaBtn = createButton("🔊 原文 (JA)", "#3b82f6", () => speakText(originalText, "ja-JP"));
    const enBtn = createButton("🔊 訳文 (EN)", "#0ea5e9", () => speakText(translatedText, "en-US"));
    btnGroup.appendChild(jaBtn);
    btnGroup.appendChild(enBtn);
  } else {
    // 英語など選択時：原文（en-US）を発音
    const enBtn = createButton("🔊 発音 (EN)", "#3b82f6", () => speakText(originalText, "en-US"));
    btnGroup.appendChild(enBtn);
  }

  const closeBtn = document.createElement("button");
  closeBtn.textContent = "✕";
  closeBtn.style.cssText = `
    background: transparent;
    color: #94a3b8;
    border: none;
    font-size: 14px;
    cursor: pointer;
    padding: 0 4px;
  `;
  closeBtn.onclick = removePopup;

  header.appendChild(btnGroup);
  header.appendChild(closeBtn);

  const resultDiv = document.createElement("div");
  resultDiv.textContent = translatedText;
  resultDiv.style.cssText = "word-break: break-word; font-weight: 500;";

  popupEl.appendChild(header);
  popupEl.appendChild(resultDiv);
  document.body.appendChild(popupEl);

  // ポップアップ表示時に自動で1回発音（日本語選択時は英語訳をen-US、英語選択時は原文をen-US）
  if (autoSpeak) {
    if (sourceIsJa) {
      speakText(translatedText, "en-US");
    } else {
      speakText(originalText, "en-US");
    }
  }
}

// テキスト選択完了時（mouseup）に動作
document.addEventListener("mouseup", (e) => {
  if (popupEl && popupEl.contains(e.target)) return;

  setTimeout(() => {
    const selection = window.getSelection();
    const text = selection ? selection.toString().trim() : "";

    if (!text || text.length > 300) {
      return;
    }

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    chrome.runtime.sendMessage({ type: "TRANSLATE", text }, (response) => {
      if (chrome.runtime.lastError || !response || !response.success) return;
      showPopup(
        rect.left,
        rect.bottom,
        text,
        response.translated,
        Boolean(response.sourceIsJa),
        true
      );
    });
  }, 50);
});

// ポップアップ外をクリックしたら閉じる
document.addEventListener("mousedown", (e) => {
  if (popupEl && !popupEl.contains(e.target)) {
    removePopup();
  }
});