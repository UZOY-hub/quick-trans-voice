(() => {
  "use strict";

  const POPUP_FONT_FAMILY = "'M PLUS Rounded 1c', system-ui, -apple-system, sans-serif";
  const POPUP_FONT_STYLESHEET_URL =
    "https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@400;500;700&display=swap";
  const JAPANESE_CHAR_REGEX = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/;
  const MAX_SELECTION_LENGTH = 300;
  const DEFAULT_SPEECH_RATE = 0.98;

  const THEME_VARIABLES = {
    dark: {
      "--qtv-popup-alt-bg": "#0f172a",
      "--qtv-popup-input-bg": "#0f172a",
      "--qtv-popup-section-bg": "#1e293b",
      "--qtv-popup-bg": "#0f172a",
      "--qtv-popup-editor-input-bg": "#1e293b",
      "--qtv-popup-border": "#334155",
      "--qtv-popup-text": "#f8fafc",
      "--qtv-popup-muted": "#94a3b8",
      "--qtv-tag-bg": "#1e293b",
      "--qtv-tag-text": "#f8fafc",
      "--qtv-tag-active-bg": "#3b82f6",
      "--qtv-tag-active-text": "#ffffff",
      "--qtv-secondary-btn-bg": "#334155",
      "--qtv-secondary-btn-text": "#f8fafc"
    },
    light: {
      "--qtv-popup-alt-bg": "#cac1bd",
      "--qtv-popup-input-bg": "#cac1bd",
      "--qtv-popup-section-bg": "#dfd8d3",
      "--qtv-popup-bg": "#c2bdbc",
      "--qtv-popup-editor-input-bg": "#dfd8d3",
      "--qtv-popup-border": "#8f8885",
      "--qtv-popup-text": "#453936",
      "--qtv-popup-muted": "#635551",
      "--qtv-tag-bg": "#dfd8d3",
      "--qtv-tag-text": "#453936",
      "--qtv-tag-active-bg": "#e5833d",
      "--qtv-tag-active-text": "#ffffff",
      "--qtv-secondary-btn-bg": "#bab2af",
      "--qtv-secondary-btn-text": "#453936"
    }
  };

  let popupEl = null;
  let selectionRequestToken = 0;
  let cachedVoices = [];
  let lastSelectedVoiceLabel = "Default";
  let currentThemeMode = "light";
  let voicePrefs = {
    popupEnabled: true,
    customVoiceEn: "",
    customVoiceJa: "",
    speechRate: DEFAULT_SPEECH_RATE,
    autoSpeak: true
  };

  function isExtensionContextValid() {
    try {
      return Boolean(chrome && chrome.runtime && chrome.runtime.id);
    } catch (_) {
      return false;
    }
  }

  function hasChromeStorageLocal() {
    return Boolean(isExtensionContextValid() && chrome.storage && chrome.storage.local);
  }

  function clampRate(rate) {
    const num = Number(rate);
    if (!Number.isFinite(num)) return DEFAULT_SPEECH_RATE;
    return Math.min(2.0, Math.max(0.5, num));
  }

  function ensurePopupFontLoaded() {
    if (document.querySelector("link[data-quick-trans-voice-font]")) return;

    const fontLink = document.createElement("link");
    fontLink.rel = "stylesheet";
    fontLink.href = POPUP_FONT_STYLESHEET_URL;
    fontLink.dataset.quickTransVoiceFont = "";
    (document.head || document.documentElement).appendChild(fontLink);
  }

  function extractParentTagsOnly(rawTags) {
    const tags = Array.isArray(rawTags) ? rawTags : [];
    const base = typeof getParentTagNames === "function"
      ? getParentTagNames(tags)
      : tags;

    return Array.from(
      new Set(
        base
          .map((tag) => String(tag || "").trim().replace(/^#+/, ""))
          .filter(Boolean)
          .map((tag) => (tag.includes("/") ? tag.split("/")[0].trim() : tag))
          .filter(Boolean)
      )
    );
  }

  function applyContentPopupTheme(theme) {
    currentThemeMode = theme === "light" ? "light" : "dark";
    if (!popupEl) return;

    const isLight = currentThemeMode === "light";
    popupEl.classList.toggle("qtv-light-theme", isLight);
    const palette = THEME_VARIABLES[currentThemeMode];
    Object.entries(palette).forEach(([prop, value]) => {
      popupEl.style.setProperty(prop, value);
    });
  }

  function applyVoicePrefs(items) {
    if (!items) return;
    voicePrefs = {
      popupEnabled: items.popupEnabled !== false,
      customVoiceEn: items.customVoiceEn || "",
      customVoiceJa: items.customVoiceJa || "",
      speechRate: clampRate(items.speechRate),
      autoSpeak: items.autoSpeak !== false
    };
    if (!voicePrefs.popupEnabled) {
      removePopup();
    }
  }

  function initSettingsSync() {
    if (!hasChromeStorageLocal()) return;

    try {
      chrome.storage.local.get({ themeMode: "light", ...voicePrefs }, (items) => {
        if (!isExtensionContextValid() || (chrome.runtime && chrome.runtime.lastError) || !items) {
          if (chrome.runtime && chrome.runtime.lastError) {
            console.error("テーマ設定を読み込めませんでした。", chrome.runtime.lastError);
          }
          return;
        }
        applyContentPopupTheme(items.themeMode === "dark" ? "dark" : "light");
        applyVoicePrefs(items);
      });
    } catch (_) {
      // コンテキスト無効化時の例外を無視
    }

    if (!chrome.storage.onChanged) return;
    try {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (!isExtensionContextValid() || areaName !== "local" || !changes) return;

        if (changes.themeMode) {
          applyContentPopupTheme(changes.themeMode.newValue === "light" ? "light" : "dark");
        }
        if (changes.popupEnabled) {
          voicePrefs.popupEnabled = changes.popupEnabled.newValue !== false;
          if (!voicePrefs.popupEnabled) removePopup();
        }
        if (changes.customVoiceEn) {
          voicePrefs.customVoiceEn = changes.customVoiceEn.newValue || "";
        }
        if (changes.customVoiceJa) {
          voicePrefs.customVoiceJa = changes.customVoiceJa.newValue || "";
        }
        if (changes.speechRate) {
          voicePrefs.speechRate = clampRate(changes.speechRate.newValue);
        }
        if (changes.autoSpeak) {
          voicePrefs.autoSpeak = changes.autoSpeak.newValue !== false;
        }
      });
    } catch (_) {
      // コンテキスト無効化時の例外を無視
    }
  }

  function loadVoices() {
    try {
      const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
      if (voices && voices.length > 0) {
        cachedVoices = voices;
      }
    } catch (_) {
      // 音声一覧取得時の例外を無視
    }
  }

  function cancelSpeech() {
    if (!window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
    } catch (_) {
      // 再生停止時の例外を無視
    }
  }

  function removePopup() {
    selectionRequestToken += 1;
    if (popupEl) {
      popupEl.remove();
      popupEl = null;
    }
    cancelSpeech();
  }

  // テキスト中に日本語文字（ひらがな・カタカナ・漢字）が含まれるかで言語を判別
  function detectLanguage(text) {
    return JAPANESE_CHAR_REGEX.test(text) ? "ja-JP" : "en-US";
  }

  function scoreVoiceCandidate(voice, targetLang, isEnglish) {
    const name = voice.name.toLowerCase();
    const lang = voice.lang.toLowerCase();
    let score = 0;

    if (name.includes("google")) score += isEnglish ? 50 : 40;
    if (name.includes("natural") || name.includes("neural") || name.includes("online")) {
      score += isEnglish ? 40 : 35;
    }

    if (isEnglish) {
      if (name.includes("enhanced") || name.includes("premium")) score += 30;
      if (lang === "en-us") score += 15;
      else if (lang.startsWith("en-")) score += 5;
      if (name.includes("espeak") || name.includes("festival")) score -= 50;
    } else if (lang === targetLang.toLowerCase()) {
      score += 10;
    }

    return score;
  }

  // 保存済みのカスタム音声を優先し、未設定または見つからない場合は自動スコア選択へフォールバック
  function pickVoice(targetLang) {
    if (!cachedVoices || cachedVoices.length === 0) {
      loadVoices();
    }
    if (!cachedVoices || cachedVoices.length === 0) return null;

    const isEnglish = targetLang.toLowerCase().startsWith("en");
    const customVoiceName = isEnglish ? voicePrefs.customVoiceEn : voicePrefs.customVoiceJa;
    if (customVoiceName) {
      const exactMatch = cachedVoices.find((v) => v.name === customVoiceName);
      if (exactMatch) return exactMatch;
    }

    const langPrefix = isEnglish ? "en" : targetLang.split("-")[0].toLowerCase();
    const candidates = cachedVoices.filter(
      (v) => v.lang && v.lang.toLowerCase().startsWith(langPrefix)
    );
    if (candidates.length === 0) return null;

    const ranked = candidates
      .map((voice) => ({
        voice,
        score: scoreVoiceCandidate(voice, targetLang, isEnglish)
      }))
      .sort((a, b) => b.score - a.score);

    return ranked[0].voice;
  }

  function logSelectedVoice(voice, resolvedLang) {
    lastSelectedVoiceLabel = voice
      ? `${voice.name} (${voice.lang})`
      : `Browser Default (${resolvedLang})`;

    console.log("[Quick翻訳] Selected voice:", {
      name: voice ? voice.name : null,
      lang: voice ? voice.lang : resolvedLang,
      localService: voice ? voice.localService : null,
      rate: clampRate(voicePrefs.speechRate),
      autoSpeak: voicePrefs.autoSpeak,
      popupEnabled: voicePrefs.popupEnabled
    });
  }

  function speakText(text, lang) {
    if (!window.speechSynthesis) return;
    cancelSpeech();

    const resolvedLang = lang || detectLanguage(text);
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = resolvedLang;

    const selectedVoice = pickVoice(resolvedLang);
    if (selectedVoice) {
      utter.voice = selectedVoice;
    }
    logSelectedVoice(selectedVoice, resolvedLang);

    utter.rate = clampRate(voicePrefs.speechRate);
    window.speechSynthesis.speak(utter);
  }

  function createButton(label, bgColor, onClick) {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.style.cssText = `
      background: ${bgColor};
      color: white;
      border: none;
      border-radius: 7px;
      padding: 6px 11px;
      font-size: 14px;
      font-weight: bold;
      cursor: pointer;
      line-height: 1.2;
      white-space: nowrap;
      flex-shrink: 0;
    `;
    btn.onclick = onClick;
    return btn;
  }

  function autoResizeTextarea(el) {
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }

  function isPlainEnterKey(event) {
    return !event.isComposing && event.keyCode !== 229 && event.key === "Enter" && !event.shiftKey;
  }

  function flashStatusText(statusEl, message, durationMs = 2000) {
    statusEl.textContent = message;
    setTimeout(() => {
      statusEl.textContent = "";
    }, durationMs);
  }

  async function persistEditedTranslation(itemId, basePayload, nextTranslatedText) {
    if (!itemId || !nextTranslatedText) return false;
    if (typeof updateFavoriteTranslation === "function") {
      const res = await updateFavoriteTranslation(itemId, nextTranslatedText);
      return Boolean(res && (res === true || res.ok));
    }
    if (typeof addFavoriteItem === "function") {
      const res = await addFavoriteItem({
        ...basePayload,
        id: itemId,
        translatedText: nextTranslatedText
      });
      return Boolean(res && res.ok);
    }
    return false;
  }

  function createPopupContainer(x, y) {
    const estimatedWidth = 470;
    const safeLeft = Math.max(8, Math.min(x, window.innerWidth - estimatedWidth - 12));
    const safeTop = Math.max(8, Math.min(y + 12, window.innerHeight - 175));

    const container = document.createElement("div");
    container.classList.add("quick-trans-popup");
    container.style.cssText = `
      position: fixed;
      left: ${safeLeft}px;
      top: ${safeTop}px;
      z-index: 2147483647;
      background: var(--qtv-popup-bg);
      color: var(--qtv-popup-text);
      padding: 14px 16px;
      border-radius: 12px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.32);
      font-size: 14px;
      box-sizing: border-box;
      width: fit-content;
      min-width: 260px;
      max-width: min(470px, calc(100vw - 24px));
      line-height: 1.5;
      border: 1px solid var(--qtv-popup-border);
    `;

    // フラッシュカード等のクリック反転イベントに干渉しないよう伝播を止める
    ["mousedown", "mouseup", "click"].forEach((ev) => {
      container.addEventListener(ev, (e) => e.stopPropagation());
    });

    return container;
  }

  function createTranslationResultEl(initialText) {
    const el = document.createElement("div");
    el.textContent = initialText;
    el.style.cssText = `
      flex: 1 1 auto;
      min-width: 0;
      font-size: 18px;
      max-width: 100%;
      line-height: 1.6;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      word-break: break-word;
      font-weight: 500;
      background: var(--qtv-popup-input-bg);
      border-radius: 8px;
      padding: 9px 11px;
    `;
    return el;
  }

  function buildTranslationEditor(state, resultDiv) {
    const box = document.createElement("div");
    box.style.cssText =
      "display:none; margin-top:8px; padding:10px; border-radius:10px; background:var(--qtv-popup-alt-bg); border:1px solid #3b82f6;";

    const input = document.createElement("textarea");
    input.rows = 1;
    input.value = state.currentTranslatedText;
    input.setAttribute("aria-label", "翻訳文を上書き編集");
    input.style.cssText =
      "width:100%; min-height:34px; max-height:180px; box-sizing:border-box; padding:8px 10px; border-radius:8px; border:1px solid var(--qtv-popup-border); background:var(--qtv-popup-editor-input-bg); color:var(--qtv-popup-text); font-size:13.5px; line-height:1.45; margin-bottom:6px; resize:none; overflow-y:auto; white-space:pre-wrap;";
    input.addEventListener("input", () => autoResizeTextarea(input));

    const status = document.createElement("span");
    status.style.cssText = "margin-left:8px; font-size:11px; color:#93c5fd;";

    async function handleSave() {
      const nextTranslated = String(input.value || "").trim();
      if (!nextTranslated) {
        input.focus();
        return;
      }

      const basePayload = {
        originalText: state.originalText,
        translatedText: state.currentTranslatedText,
        sourceIsJa: state.sourceIsJa,
        pageUrl: window.location.href,
        pageTitle: document.title || "",
        tags: state.savedTags
      };
      const ok = await persistEditedTranslation(state.savedTargetId, basePayload, nextTranslated);
      if (!ok) {
        status.textContent = "訳文の保存に失敗しました";
        return;
      }

      state.currentTranslatedText = nextTranslated;
      input.value = nextTranslated;
      autoResizeTextarea(input);
      resultDiv.textContent = nextTranslated;
      flashStatusText(status, "訳文を上書き保存しました");
    }

    input.addEventListener("keydown", (event) => {
      if (!isPlainEnterKey(event)) return;
      event.preventDefault();
      handleSave();
    });

    const saveBtn = createButton("保存", "#3b82f6", handleSave);
    saveBtn.style.cssText += " padding:4px 11px; font-size:12px;";

    const actionRow = document.createElement("div");
    actionRow.style.cssText = "display:flex; align-items:center;";
    actionRow.appendChild(saveBtn);
    actionRow.appendChild(status);
    box.appendChild(input);
    box.appendChild(actionRow);

    return { box, input, status };
  }

  function buildPostSaveMemoBox(state) {
    const box = document.createElement("div");
    box.style.cssText = `
      display: none;
      margin-top: 8px;
      padding: 10px;
      border-radius: 10px;
      background: var(--qtv-popup-alt-bg);
      border: 1px solid #f59e0b;
    `;

    const label = document.createElement("div");
    label.textContent = "📝 メモ";
    label.style.cssText = `
      font-size: 11px;
      color: ${currentThemeMode === "light" ? "#6e2c00" : "#fde68a"};
      margin-bottom: 5px;
      font-weight: 600;
    `;

    const textarea = document.createElement("textarea");
    textarea.rows = 2;
    textarea.placeholder = "メモを入力...";
    textarea.style.cssText = `
      width: 100%;
      box-sizing: border-box;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--qtv-popup-border);
      background: var(--qtv-popup-editor-input-bg);
      color: var(--qtv-popup-text);
      font-size: 12.5px;
      line-height: 1.4;
      resize: vertical;
      margin-bottom: 6px;
    `;

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.textContent = "保存";
    saveBtn.style.cssText = `
      padding: 4px 11px;
      border-radius: 6px;
      border: none;
      background: #f59e0b;
      color: #0f172a;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    `;

    const status = document.createElement("span");
    status.style.cssText = `
      margin-left: 8px;
      font-size: 11px;
      color: #fcd34d;
    `;

    async function handleSubmit() {
      if (!state.savedTargetId || typeof saveItemMemo !== "function") return;
      const rawVal = textarea.value;
      const trimmed = String(rawVal || "").trim();
      const ok = await saveItemMemo(state.savedTargetId, rawVal);
      if (!ok) {
        status.textContent = "メモの保存に失敗しました";
        return;
      }
      textarea.value = trimmed;
      flashStatusText(status, trimmed ? "メモを保存しました" : "メモを削除しました");
    }

    textarea.addEventListener("keydown", (event) => {
      if (!isPlainEnterKey(event)) return;
      event.preventDefault();
      handleSubmit();
    });
    saveBtn.addEventListener("click", handleSubmit);

    const actionRow = document.createElement("div");
    actionRow.style.cssText = "display:flex; align-items:center;";
    actionRow.appendChild(saveBtn);
    actionRow.appendChild(status);

    box.appendChild(label);
    box.appendChild(textarea);
    box.appendChild(actionRow);

    return { box, textarea, status };
  }

  function buildTagBarEl() {
    const tagBarEl = document.createElement("div");
    tagBarEl.style.cssText = `
      display: none;
      width: 100%;
      max-width: 100%;
      min-width: 0;
      box-sizing: border-box;
      flex-wrap: wrap;
      gap: 5px;
      margin-bottom: 8px;
      padding: 8px;
      background: var(--qtv-popup-input-bg);
      border: 1px solid var(--qtv-popup-border);
      border-radius: 8px;
    `;
    return tagBarEl;
  }

  async function renderTagBarChips(tagBarEl, state, onFavoriteSaved) {
    tagBarEl.innerHTML = "";
    tagBarEl.style.display = "flex";

    const availableTags = typeof getCustomTags === "function" ? await getCustomTags() : [];
    const parentTags = extractParentTagsOnly(availableTags);
    if (parentTags.length === 0) {
      const emptyNote = document.createElement("span");
      emptyNote.textContent = "タグなし（一覧ページで作成できます）";
      emptyNote.style.cssText = "font-size:11px; color:var(--qtv-popup-muted);";
      tagBarEl.appendChild(emptyNote);
      return;
    }

    parentTags.forEach((tagName) => {
      const chipBtn = document.createElement("button");
      chipBtn.type = "button";
      chipBtn.textContent = `#${tagName}`;
      chipBtn.style.cssText = `
        background: var(--qtv-tag-bg);
        color: var(--qtv-tag-text);
        border: none;
        border-radius: 999px;
        padding: 4px 10px;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        line-height: 1.3;
        max-width: 100%;
        box-sizing: border-box;
        overflow-wrap: anywhere;
      `;
      chipBtn.addEventListener("click", async () => {
        if (typeof addFavoriteItem !== "function") return;
        const res = await addFavoriteItem({
          originalText: state.originalText,
          translatedText: state.currentTranslatedText,
          sourceIsJa: state.sourceIsJa,
          pageUrl: window.location.href,
          pageTitle: document.title || "",
          tags: [tagName]
        });
        if (!res.ok) return;

        chipBtn.style.background = "var(--qtv-tag-active-bg)";
        chipBtn.style.color = "var(--qtv-tag-active-text)";
        chipBtn.textContent = `✓ #${tagName}`;
        onFavoriteSaved(res.item, [tagName]);
      });
      tagBarEl.appendChild(chipBtn);
    });
  }

  function applyPopupFont(rootEl) {
    rootEl.style.setProperty("font-family", POPUP_FONT_FAMILY, "important");
    rootEl.querySelectorAll("*").forEach((element) => {
      element.style.setProperty("font-family", POPUP_FONT_FAMILY, "important");
    });
  }

  function showPopup(x, y, originalText, translatedText, sourceIsJa, autoSpeak = true) {
    if (!voicePrefs.popupEnabled) {
      removePopup();
      return;
    }

    ensurePopupFontLoaded();
    removePopup();

    const state = {
      originalText,
      sourceIsJa,
      currentTranslatedText: String(translatedText || ""),
      savedTargetId: null,
      savedTags: []
    };

    popupEl = createPopupContainer(x, y);
    applyContentPopupTheme(currentThemeMode);

    const header = document.createElement("div");
    header.style.cssText =
      "display:flex; align-items:center; justify-content:space-between; flex-wrap:nowrap; gap:8px; margin-bottom:8px;";

    const btnGroup = document.createElement("div");
    btnGroup.style.cssText =
      "display:flex; align-items:center; gap:6px; flex-wrap:nowrap; min-width:0;";

    if (sourceIsJa) {
      // 日本語選択時：選択した日本語（ja-JP）と英語訳（en-US）の両方を選べる
      btnGroup.appendChild(
        createButton("🔊 原文 (JA)", "#3b82f6", () => speakText(originalText, "ja-JP"))
      );
      btnGroup.appendChild(
        createButton("🔊 訳文 (EN)", "#0ea5e9", () => speakText(state.currentTranslatedText, "en-US"))
      );
    } else {
      // 英語など選択時：原文（en-US）を発音
      btnGroup.appendChild(
        createButton("🔊 発音 (EN)", "#3b82f6", () => speakText(originalText, "en-US"))
      );
    }

    const resultDiv = createTranslationResultEl(state.currentTranslatedText);
    const editTrans = buildTranslationEditor(state, resultDiv);
    const memoBox = buildPostSaveMemoBox(state);
    const tagBarEl = buildTagBarEl();

    function syncSavedTranslation(item) {
      if (!item || typeof getItemEnJa !== "function") return;
      const { enText, jaText } = getItemEnJa(item);
      state.currentTranslatedText = sourceIsJa ? enText : jaText;
      resultDiv.textContent = state.currentTranslatedText;
      editTrans.input.value = state.currentTranslatedText;
      if (editTrans.box.style.display !== "none") {
        autoResizeTextarea(editTrans.input);
      }
    }

    function openPostSaveMemoForItem(itemId, existingMemo = "", itemTags = []) {
      if (!itemId) return;
      state.savedTargetId = itemId;
      state.savedTags = Array.isArray(itemTags) ? itemTags : [];
      editTrans.input.value = state.currentTranslatedText;
      editTrans.status.textContent = "";
      editTrans.box.style.display = "block";
      autoResizeTextarea(editTrans.input);
      memoBox.textarea.value = String(existingMemo || "");
      memoBox.status.textContent = "";
      memoBox.box.style.display = "block";
      requestAnimationFrame(() => {
        memoBox.textarea.focus();
        const len = memoBox.textarea.value.length;
        try {
          memoBox.textarea.setSelectionRange(len, len);
        } catch (_) {}
      });
    }

    const favBtn = createButton("⭐️ 保存", "#16a34a", async () => {
      if (typeof addFavoriteItem !== "function") return;
      const res = await addFavoriteItem({
        originalText,
        translatedText: state.currentTranslatedText,
        sourceIsJa,
        pageUrl: window.location.href,
        pageTitle: document.title || "",
        tags: []
      });
      if (!res.ok) return;

      favBtn.textContent = res.status === "updated" ? "⭐️ 更新済" : "⭐️ 保存済";
      favBtn.style.background = "#15803d";
      if (res.item && res.item.id) {
        syncSavedTranslation(res.item);
        openPostSaveMemoForItem(res.item.id, res.item.memo || "", res.item.tags || []);
      }
    });
    btnGroup.appendChild(favBtn);

    const tagToggleBtn = createButton("🏷", "var(--qtv-secondary-btn-bg)", async () => {
      if (!tagBarEl) return;
      if (tagBarEl.style.display !== "none") {
        tagBarEl.style.display = "none";
        return;
      }
      await renderTagBarChips(tagBarEl, state, (savedItem, fallbackTags) => {
        favBtn.textContent = "⭐️ 保存済";
        favBtn.style.background = "#15803d";
        if (savedItem && savedItem.id) {
          syncSavedTranslation(savedItem);
          openPostSaveMemoForItem(savedItem.id, savedItem.memo || "", savedItem.tags || fallbackTags);
        }
      });
    });
    tagToggleBtn.style.color = "var(--qtv-secondary-btn-text)";
    btnGroup.appendChild(tagToggleBtn);

    const closeBtn = document.createElement("button");
    closeBtn.textContent = "✕";
    closeBtn.style.cssText = `
      background: transparent;
      color: var(--qtv-popup-muted);
      border: none;
      font-size: 16px;
      cursor: pointer;
      padding: 2px 6px;
      line-height: 1;
      white-space: nowrap;
      flex-shrink: 0;
    `;
    closeBtn.onclick = removePopup;

    header.appendChild(btnGroup);
    header.appendChild(closeBtn);

    const sheetSection = document.createElement("div");
    sheetSection.style.cssText = `
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px;
      border-radius: 12px;
      background: var(--qtv-popup-section-bg);
    `;

    sheetSection.appendChild(header);
    sheetSection.appendChild(tagBarEl);
    sheetSection.appendChild(resultDiv);
    sheetSection.appendChild(editTrans.box);
    sheetSection.appendChild(memoBox.box);

    popupEl.appendChild(sheetSection);
    applyPopupFont(popupEl);
    document.body.appendChild(popupEl);

    // ポップアップ表示時に自動で1回発音（autoSpeakが有効な場合のみ）
    if (autoSpeak && voicePrefs.autoSpeak) {
      speakText(sourceIsJa ? translatedText : originalText, "en-US");
    }
  }

  function handleMouseUpSelection(e) {
    if (!voicePrefs.popupEnabled) {
      removePopup();
      return;
    }
    if (popupEl && popupEl.contains(e.target)) return;

    const mouseupToken = ++selectionRequestToken;
    setTimeout(() => {
      if (mouseupToken !== selectionRequestToken) return;
      if (!isExtensionContextValid() || !voicePrefs.popupEnabled) return;

      const selection = window.getSelection();
      const text = selection ? selection.toString().trim() : "";
      if (!text) return;

      removePopup();
      if (text.length > MAX_SELECTION_LENGTH) return;

      const translationToken = ++selectionRequestToken;
      const rect = selection.getRangeAt(0).getBoundingClientRect();

      try {
        chrome.runtime.sendMessage({ type: "TRANSLATE", text }, (response) => {
          if (translationToken !== selectionRequestToken) return;
          if (!isExtensionContextValid() || !voicePrefs.popupEnabled) return;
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
      } catch (_) {
        // 拡張機能更新直後の古いコンテキストでの呼び出し例外を無視
      }
    }, 50);
  }

  initSettingsSync();
  if (window.speechSynthesis) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  // テキスト選択完了時（mouseup）に動作
  document.addEventListener("mouseup", handleMouseUpSelection);

  // ポップアップ外をクリックしたら閉じる
  document.addEventListener("mousedown", (e) => {
    if (popupEl && !popupEl.contains(e.target)) {
      removePopup();
    }
  });
})();
