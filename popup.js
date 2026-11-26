const popupEnabledCheckbox = document.getElementById("popupEnabledCheckbox");
const autoSpeakRow = document.getElementById("autoSpeakRow");
const autoSpeakCheckbox = document.getElementById("autoSpeakCheckbox");
const enSelect = document.getElementById("enVoiceSelect");
const jaSelect = document.getElementById("jaVoiceSelect");
const rateRange = document.getElementById("rateRange");
const rateValue = document.getElementById("rateValue");
const saveBtn = document.getElementById("saveBtn");
const testBtn = document.getElementById("testBtn");
const manualTextInput = document.getElementById("manualTextInput");
const manualActionBtns = document.getElementById("manualActionBtns");
const manualTranslationBox = document.getElementById("manualTranslationBox");
const manualTranslationLabel = document.getElementById("manualTranslationLabel");
const manualTranslationText = document.getElementById("manualTranslationText");
const statusEl = document.getElementById("status");
const openFavoritesBtn = document.getElementById("openFavoritesBtn");

let cachedVoices = [];

function syncAutoSpeakAvailability() {
  const popupOn = Boolean(popupEnabledCheckbox.checked);

  autoSpeakCheckbox.disabled = !popupOn;
  autoSpeakRow.classList.toggle("is-disabled", !popupOn);
}

function clampRate(rate) {
  const num = Number(rate);
  if (!Number.isFinite(num)) return 0.98;
  return Math.min(2.0, Math.max(0.5, num));
}

function hasJapaneseText(text) {
  return /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test(text);
}

function detectLanguage(text) {
  return hasJapaneseText(text) ? "ja-JP" : "en-US";
}

function loadVoices() {
  const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
  if (voices && voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
}

function pickVoiceForPopup(targetLang, selectedVoiceName) {
  const voices = loadVoices();
  if (!voices || voices.length === 0) return null;

  if (selectedVoiceName) {
    const exact = voices.find((v) => v.name === selectedVoiceName);
    if (exact) return exact;
  }

  const prefix = targetLang.split("-")[0].toLowerCase();
  const matched = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(prefix));
  if (matched.length === 0) return null;

  const googleMatch = matched.find((v) => v.name.toLowerCase().includes("google"));
  return googleMatch || matched[0];
}

function speakWithCurrentSettings(text, lang) {
  if (!window.speechSynthesis || !text) return;
  window.speechSynthesis.cancel();

  const resolvedLang = lang || detectLanguage(text);
  const voiceName = resolvedLang.toLowerCase().startsWith("en")
    ? enSelect.value
    : jaSelect.value;

  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = resolvedLang;
  utter.rate = clampRate(rateRange.value);

  const voice = pickVoiceForPopup(resolvedLang, voiceName);
  if (voice) {
    utter.voice = voice;
  }

  window.speechSynthesis.speak(utter);
}

function createActionButton(label, className, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = label;
  btn.className = className;
  btn.addEventListener("click", onClick);
  return btn;
}

function renderManualButtons(originalText, translatedText, sourceIsJa) {
  manualActionBtns.innerHTML = "";

  if (sourceIsJa) {
    const jaBtn = createActionButton("🔊 原文 (JA)", "btn-primary", () => {
      speakWithCurrentSettings(originalText, "ja-JP");
    });
    const enBtn = createActionButton("🔊 訳文 (EN)", "btn-accent", () => {
      speakWithCurrentSettings(translatedText, "en-US");
    });
    manualActionBtns.appendChild(jaBtn);
    manualActionBtns.appendChild(enBtn);
  } else {
    const enBtn = createActionButton("🔊 発音 (EN)", "btn-primary", () => {
      speakWithCurrentSettings(originalText, "en-US");
    });
    manualActionBtns.appendChild(enBtn);
  }

  if (typeof addFavoriteItem === "function" && translatedText) {
    const favBtn = createActionButton("☆ 保存", "btn-secondary", async () => {
      const res = await addFavoriteItem({
        originalText,
        translatedText,
        sourceIsJa,
        pageUrl: "",
        pageTitle: "手動入力・コピペ"
      });
      if (res.ok) {
        favBtn.textContent = res.status === "updated" ? "★ 更新済" : "★ 保存済";
        statusEl.textContent = res.status === "updated"
          ? "既存のお気に入りを更新しました。"
          : "お気に入りに保存しました。";
      }
    });
    manualActionBtns.appendChild(favBtn);
  }
}

function runAutoTranslateAndSpeak(rawText) {
  const text = (rawText || "").trim();
  if (!text) {
    manualActionBtns.innerHTML = "";
    manualTranslationBox.style.display = "none";
    manualTranslationBox.scrollTop = 0;
    return;
  }

  const fallbackSourceIsJa = hasJapaneseText(text);
  statusEl.textContent = "翻訳中...";

  chrome.runtime.sendMessage({ type: "TRANSLATE", text }, (response) => {
    if (chrome.runtime.lastError || !response || !response.success) {
      statusEl.textContent = "翻訳に失敗しました。";
      return;
    }

    statusEl.textContent = "";
    const translated = (response.translated || "").trim();
    const sourceIsJa = typeof response.sourceIsJa === "boolean"
      ? response.sourceIsJa
      : fallbackSourceIsJa;

    if (translated) {
      manualTranslationLabel.textContent = sourceIsJa
        ? "英翻訳文 (EN)"
        : "日本語訳文 (JA)";
      manualTranslationText.textContent = translated;
      manualTranslationBox.style.display = "block";
      manualTranslationBox.scrollTop = 0;
    } else {
      manualTranslationBox.style.display = "none";
      manualTranslationBox.scrollTop = 0;
    }

    renderManualButtons(text, translated, sourceIsJa);

    if (autoSpeakCheckbox.checked) {
      if (sourceIsJa) {
        if (translated) {
          speakWithCurrentSettings(translated, "en-US");
        }
      } else {
        speakWithCurrentSettings(text, "en-US");
      }
    }
  });
}

function populateSelect(selectEl, voices, langPrefix, savedVoiceName) {
  selectEl.innerHTML = "";

  const autoOpt = document.createElement("option");
  autoOpt.value = "";
  autoOpt.textContent = "自動選択（おすすめ優先）";
  selectEl.appendChild(autoOpt);

  const filtered = voices.filter(
    (v) => v.lang && v.lang.toLowerCase().startsWith(langPrefix)
  );

  filtered.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v.name;
    opt.textContent = `${v.name} (${v.lang})`;
    if (v.name === savedVoiceName) {
      opt.selected = true;
    }
    selectEl.appendChild(opt);
  });

  if (savedVoiceName && selectEl.value !== savedVoiceName) {
    selectEl.value = "";
  }
}

function updateRateLabel() {
  const val = clampRate(rateRange.value).toFixed(2);
  rateValue.textContent = `${val}x`;
}

function init() {
  chrome.storage.local.get(
    { popupEnabled: true, customVoiceEn: "", customVoiceJa: "", speechRate: 0.98, autoSpeak: true },
    (prefs) => {
      const popupEnabled = prefs.popupEnabled !== false;
      popupEnabledCheckbox.checked = popupEnabled;
      autoSpeakCheckbox.checked = prefs.autoSpeak !== false;
      syncAutoSpeakAvailability();

      const rate = clampRate(prefs.speechRate);
      rateRange.value = String(rate);
      updateRateLabel();

      const renderVoices = () => {
        const voices = loadVoices();
        populateSelect(enSelect, voices, "en", prefs.customVoiceEn);
        populateSelect(jaSelect, voices, "ja", prefs.customVoiceJa);
      };

      renderVoices();
      if (window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = renderVoices;
      }
    }
  );
}

popupEnabledCheckbox.addEventListener("change", () => {
  syncAutoSpeakAvailability();
});

rateRange.addEventListener("input", updateRateLabel);

saveBtn.addEventListener("click", () => {
  const popupEnabled = Boolean(popupEnabledCheckbox.checked);
  const autoSpeak = Boolean(autoSpeakCheckbox.checked);
  const customVoiceEn = enSelect.value;
  const customVoiceJa = jaSelect.value;
  const speechRate = clampRate(rateRange.value);

  chrome.storage.local.set({ popupEnabled, autoSpeak, customVoiceEn, customVoiceJa, speechRate }, () => {
    statusEl.textContent = "設定を保存しました。";
    setTimeout(() => {
      statusEl.textContent = "";
    }, 2000);
  });
});

testBtn.addEventListener("click", () => {
  speakWithCurrentSettings("Hello, this is a voice test.", "en-US");
});

manualTextInput.addEventListener("paste", () => {
  setTimeout(() => {
    runAutoTranslateAndSpeak(manualTextInput.value);
  }, 30);
});

if (openFavoritesBtn) {
  openFavoritesBtn.addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("favorites.html") });
  });
}

init();