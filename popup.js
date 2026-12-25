(() => {
  "use strict";

  const THEME_STORAGE_KEY = "themeMode";
  const SHARED_VOICE_PREFS_KEY = "qtvSharedVoicePrefs";
  const VOICE_SETTINGS_COLLAPSED_KEY = "qtvVoiceSettingsCollapsed";
  const JAPANESE_CHAR_REGEX = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/;
  const DEFAULT_EN_RATE = 0.98;
  const DEFAULT_JA_RATE = 1.0;

  const dom = {
    popupEnabledCheckbox: document.getElementById("popupEnabledCheckbox"),
    autoSpeakRow: document.getElementById("autoSpeakRow"),
    autoSpeakCheckbox: document.getElementById("autoSpeakCheckbox"),
    enSelect: document.getElementById("enVoiceSelect"),
    jaSelect: document.getElementById("jaVoiceSelect"),
    enRateRange: document.getElementById("enRateRange"),
    enRateValue: document.getElementById("enRateValue"),
    jaRateRange: document.getElementById("jaRateRange"),
    jaRateValue: document.getElementById("jaRateValue"),
    voiceSettingsBody: document.getElementById("voiceSettingsBody"),
    toggleVoiceSettingsBtn: document.getElementById("toggleVoiceSettingsBtn"),
    voiceCollapseBadge: document.getElementById("voiceCollapseBadge"),
    manualTextInput: document.getElementById("manualTextInput"),
    manualTranslateBtn: document.getElementById("manualTranslateBtn"),
    manualActionBtns: document.getElementById("manualActionBtns"),
    manualTagBar: document.getElementById("manualTagBar"),
    manualTranslationBox: document.getElementById("manualTranslationBox"),
    manualTranslationLabel: document.getElementById("manualTranslationLabel"),
    manualTranslationText: document.getElementById("manualTranslationText"),
    manualTransEditorBox: document.getElementById("manualTransEditorBox"),
    manualTransInput: document.getElementById("manualTransInput"),
    manualTransSaveBtn: document.getElementById("manualTransSaveBtn"),
    manualTransFeedback: document.getElementById("manualTransFeedback"),
    manualMemoEditorBox: document.getElementById("manualMemoEditorBox"),
    manualMemoTextarea: document.getElementById("manualMemoTextarea"),
    manualMemoSaveBtn: document.getElementById("manualMemoSaveBtn"),
    manualMemoFeedback: document.getElementById("manualMemoFeedback"),
    statusEl: document.getElementById("status"),
    openFavoritesBtn: document.getElementById("openFavoritesBtn"),
    openReviewBtn: document.getElementById("openReviewBtn"),
    openListeningBtn: document.getElementById("openListeningBtn"),
    openHomeBtn: document.getElementById("openHomeBtn"),
    themeToggleBtn: document.getElementById("themeToggleBtn")
  };

  let voiceSettingsCollapsed = true;
  let cachedVoices = [];
  let sharedVoicePrefsSaveCount = 0;
  let isSavingSharedVoicePrefs = false;
  let currentManualSavedItemId = null;
  let currentManualBasePayload = null;
  let currentManualTranslatedText = "";

  function clampRate(rate, fallback = DEFAULT_EN_RATE) {
    const num = Number(rate);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(2.0, Math.max(0.5, num));
  }

  function hasJapaneseText(text) {
    return JAPANESE_CHAR_REGEX.test(text);
  }

  function detectLanguage(text) {
    return hasJapaneseText(text) ? "ja-JP" : "en-US";
  }

  function isPlainEnterKey(event) {
    return !event.isComposing && event.keyCode !== 229 && event.key === "Enter" && !event.shiftKey;
  }

  function flashFeedback(el, message, durationMs = 2000, clearOnlyIfSame = false) {
    if (!el) return;
    el.textContent = message;
    setTimeout(() => {
      if (!el) return;
      if (!clearOnlyIfSame || el.textContent === message) {
        el.textContent = "";
      }
    }, durationMs);
  }

  function applyThemeToDocument(theme) {
    const isLight = theme === "light";
    document.body.classList.toggle("light-theme", isLight);
    if (dom.themeToggleBtn) {
      dom.themeToggleBtn.textContent = isLight ? "ダークに切替" : "ライトに切替";
    }
  }

  function initThemeSetting() {
    chrome.storage.local.get({ [THEME_STORAGE_KEY]: "light" }, (data) => {
      if (chrome.runtime.lastError) {
        if (dom.statusEl) dom.statusEl.textContent = "テーマ設定を読み込めませんでした。";
        return;
      }
      applyThemeToDocument(data[THEME_STORAGE_KEY] === "dark" ? "dark" : "light");
    });

    if (dom.themeToggleBtn) {
      dom.themeToggleBtn.addEventListener("click", () => {
        const nextTheme = document.body.classList.contains("light-theme") ? "dark" : "light";
        applyThemeToDocument(nextTheme);
        chrome.storage.local.set({ [THEME_STORAGE_KEY]: nextTheme }, () => {
          if (chrome.runtime.lastError && dom.statusEl) {
            dom.statusEl.textContent = "テーマ設定を保存できませんでした。";
          }
        });
      });
    }

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === "local" && changes[THEME_STORAGE_KEY]) {
        applyThemeToDocument(changes[THEME_STORAGE_KEY].newValue === "light" ? "light" : "dark");
      }
    });
  }

  function autoResizeManualTransInput() {
    if (!dom.manualTransInput) return;
    dom.manualTransInput.style.height = "auto";
    dom.manualTransInput.style.height = `${dom.manualTransInput.scrollHeight}px`;
  }

  function applyVoiceSettingsCollapsedState() {
    if (dom.voiceSettingsBody) {
      dom.voiceSettingsBody.classList.toggle("is-collapsed", voiceSettingsCollapsed);
    }
    if (dom.voiceCollapseBadge) {
      dom.voiceCollapseBadge.textContent = voiceSettingsCollapsed ? "＋" : "−";
    }
    if (dom.toggleVoiceSettingsBtn) {
      dom.toggleVoiceSettingsBtn.setAttribute("aria-expanded", String(!voiceSettingsCollapsed));
    }
  }

  function syncAutoSpeakAvailability() {
    const popupOn = Boolean(dom.popupEnabledCheckbox.checked);
    dom.autoSpeakCheckbox.disabled = !popupOn;
    dom.autoSpeakRow.classList.toggle("is-disabled", !popupOn);
  }

  function savePopupSettings(showSavedNotice = false) {
    if (!chrome || !chrome.storage || !chrome.storage.local) return;
    const enVoice = dom.enSelect.value;
    const jaVoice = dom.jaSelect.value;
    const enRate = clampRate(dom.enRateRange ? dom.enRateRange.value : DEFAULT_EN_RATE, DEFAULT_EN_RATE);
    const jaRate = clampRate(dom.jaRateRange ? dom.jaRateRange.value : DEFAULT_JA_RATE, DEFAULT_JA_RATE);
    const payload = {
      popupEnabled: Boolean(dom.popupEnabledCheckbox.checked),
      autoSpeak: Boolean(dom.autoSpeakCheckbox.checked),
      customVoiceEn: enVoice,
      customVoiceJa: jaVoice,
      speechRate: enRate,
      speechRateJa: jaRate,
      qtvReviewEnVoice: enVoice,
      qtvReviewJaVoice: jaVoice,
      qtvReviewEnRate: enRate,
      qtvReviewJaRate: jaRate,
      [SHARED_VOICE_PREFS_KEY]: {
        enVoice,
        jaVoice,
        enRate,
        jaRate,
        updatedAt: Date.now()
      }
    };

    sharedVoicePrefsSaveCount += 1;
    isSavingSharedVoicePrefs = true;
    chrome.storage.local.set(payload, () => {
      sharedVoicePrefsSaveCount -= 1;
      isSavingSharedVoicePrefs = sharedVoicePrefsSaveCount > 0;
      if (chrome.runtime && chrome.runtime.lastError) {
        if (dom.statusEl) dom.statusEl.textContent = "設定を保存できませんでした。";
        return;
      }
      if (showSavedNotice) {
        flashFeedback(dom.statusEl, "設定を自動保存しました。", 1500, true);
      }
    });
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
    const isEn = resolvedLang.toLowerCase().startsWith("en");
    const voiceName = isEn ? dom.enSelect.value : dom.jaSelect.value;
    const rate = isEn
      ? clampRate(dom.enRateRange ? dom.enRateRange.value : DEFAULT_EN_RATE, DEFAULT_EN_RATE)
      : clampRate(dom.jaRateRange ? dom.jaRateRange.value : DEFAULT_JA_RATE, DEFAULT_JA_RATE);

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = resolvedLang;
    utter.rate = rate;

    const voice = pickVoiceForPopup(resolvedLang, voiceName);
    if (voice) utter.voice = voice;

    window.speechSynthesis.speak(utter);
  }

  async function persistManualEditedTranslation(itemId, nextTranslatedText) {
    if (!itemId || !nextTranslatedText) return false;
    if (typeof updateFavoriteTranslation === "function") {
      const res = await updateFavoriteTranslation(itemId, nextTranslatedText);
      return Boolean(res && (res === true || res.ok));
    }
    if (typeof addFavoriteItem === "function" && currentManualBasePayload) {
      const res = await addFavoriteItem({
        ...currentManualBasePayload,
        id: itemId,
        translatedText: nextTranslatedText
      });
      return Boolean(res && res.ok);
    }
    return false;
  }

  async function handleManualTransSave() {
    if (!dom.manualTransInput) return;
    const nextVal = String(dom.manualTransInput.value || "").trim();
    if (!nextVal) {
      dom.manualTransInput.focus();
      return;
    }

    currentManualTranslatedText = nextVal;
    if (dom.manualTranslationText) {
      dom.manualTranslationText.textContent = currentManualTranslatedText;
    }

    if (!currentManualSavedItemId) {
      flashFeedback(dom.manualTransFeedback, "反映しました");
      return;
    }

    const ok = await persistManualEditedTranslation(
      currentManualSavedItemId,
      currentManualTranslatedText
    );
    if (ok) {
      flashFeedback(dom.manualTransFeedback, "訳文を上書き保存しました");
    } else if (dom.manualTransFeedback) {
      dom.manualTransFeedback.textContent = "訳文の保存に失敗しました";
    }
  }

  async function handleManualMemoSave() {
    if (!currentManualSavedItemId || typeof saveItemMemo !== "function" || !dom.manualMemoTextarea) return;
    const rawVal = dom.manualMemoTextarea.value;
    const trimmed = String(rawVal || "").trim();
    const ok = await saveItemMemo(currentManualSavedItemId, rawVal);

    if (!ok) {
      if (dom.manualMemoFeedback) {
        dom.manualMemoFeedback.textContent = "メモの保存に失敗しました";
      }
      return;
    }

    dom.manualMemoTextarea.value = trimmed;
    flashFeedback(
      dom.manualMemoFeedback,
      trimmed ? "メモを保存しました" : "メモを削除しました"
    );
  }

  function openManualPostSaveEditors(itemId, existingMemo = "", basePayload = null) {
    if (!itemId) return;
    currentManualSavedItemId = itemId;
    if (basePayload) {
      currentManualBasePayload = { ...basePayload };
    }

    if (dom.manualTransEditorBox && dom.manualTransInput) {
      dom.manualTransInput.value = currentManualTranslatedText;
      if (dom.manualTransFeedback) dom.manualTransFeedback.textContent = "";
      dom.manualTransEditorBox.style.display = "block";
      autoResizeManualTransInput();
    }

    if (dom.manualMemoEditorBox && dom.manualMemoTextarea) {
      dom.manualMemoTextarea.value = String(existingMemo || "");
      if (dom.manualMemoFeedback) dom.manualMemoFeedback.textContent = "";
      dom.manualMemoEditorBox.style.display = "block";
      requestAnimationFrame(() => {
        dom.manualMemoTextarea.focus();
        const len = dom.manualMemoTextarea.value.length;
        try {
          dom.manualMemoTextarea.setSelectionRange(len, len);
        } catch (_) {}
      });
    }
  }

  function syncManualSavedTranslation(item, sourceIsJa, basePayload) {
    if (!item || typeof getItemEnJa !== "function") return basePayload;
    const { enText, jaText } = getItemEnJa(item);
    currentManualTranslatedText = sourceIsJa ? enText : jaText;
    if (dom.manualTransInput) {
      dom.manualTransInput.value = currentManualTranslatedText;
    }
    if (dom.manualTranslationText) {
      dom.manualTranslationText.textContent = currentManualTranslatedText;
    }
    if (dom.manualTransEditorBox && dom.manualTransEditorBox.style.display !== "none") {
      autoResizeManualTransInput();
    }
    return { ...basePayload, translatedText: currentManualTranslatedText };
  }

  function createActionButton(label, className, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.className = className;
    btn.addEventListener("click", onClick);
    return btn;
  }

  function clearTagBar(tagBar) {
    if (!tagBar) return;
    tagBar.innerHTML = "";
    tagBar.style.display = "none";
  }

  function renderSpeechActionButtons(originalText, sourceIsJa) {
    if (sourceIsJa) {
      dom.manualActionBtns.appendChild(
        createActionButton("🔊 原文 (JA)", "btn-accent speak-mini-btn", () => {
          speakWithCurrentSettings(originalText, "ja-JP");
        })
      );
      const enTransBtn = createActionButton("🔊 訳文 (EN)", "btn-accent speak-mini-btn", () => {
        speakWithCurrentSettings(currentManualTranslatedText, "en-US");
      });
      enTransBtn.classList.add("speak-en-action");
      dom.manualActionBtns.appendChild(enTransBtn);
      return;
    }

    const enBtn = createActionButton("🔊 発音 (EN)", "btn-accent speak-mini-btn", () => {
      speakWithCurrentSettings(originalText, "en-US");
    });
    enBtn.classList.add("speak-en-action");
    dom.manualActionBtns.appendChild(enBtn);
  }

  async function renderTagChipPicker(manualTagBar, selectedTags, favBtn) {
    if (!manualTagBar) return;
    if (manualTagBar.style.display !== "none") {
      manualTagBar.style.display = "none";
      return;
    }

    manualTagBar.innerHTML = "";
    manualTagBar.style.display = "flex";

    const availableTags = typeof getCustomTags === "function" ? await getCustomTags() : [];
    const parentTags = getParentTagNames(availableTags || []);
    if (parentTags.length === 0) {
      const emptyNote = document.createElement("span");
      emptyNote.textContent = "タグなし（一覧ページで作成できます）";
      emptyNote.style.cssText = "font-size:11px; color:#94a3b8;";
      manualTagBar.appendChild(emptyNote);
      return;
    }

    parentTags.forEach((tagName) => {
      const chipBtn = document.createElement("button");
      chipBtn.type = "button";
      const syncChipState = () => {
        const isSelected = selectedTags.has(tagName);
        chipBtn.classList.toggle("is-selected", isSelected);
        chipBtn.textContent = isSelected ? `✓ #${tagName}` : `#${tagName}`;
      };
      syncChipState();

      chipBtn.addEventListener("click", () => {
        if (selectedTags.has(tagName)) {
          selectedTags.delete(tagName);
        } else {
          selectedTags.add(tagName);
        }
        syncChipState();
        favBtn.textContent = "⭐️ 保存";
        if (selectedTags.size > 0) {
          dom.statusEl.textContent = `選択中: ${Array.from(selectedTags).map((t) => `#${t}`).join(" ")}`;
        } else {
          dom.statusEl.textContent = "";
        }
      });
      manualTagBar.appendChild(chipBtn);
    });
  }

  function renderManualButtons(originalText, translatedText, sourceIsJa) {
    dom.manualActionBtns.innerHTML = "";
    const manualTagBar = dom.manualTagBar || document.getElementById("manualTagBar");
    clearTagBar(manualTagBar);

    renderSpeechActionButtons(originalText, sourceIsJa);

    if (typeof addFavoriteItem !== "function" || !translatedText) return;

    const selectedTags = new Set();
    const basePayload = {
      originalText,
      translatedText,
      sourceIsJa,
      pageUrl: "",
      pageTitle: "手動入力",
      tags: []
    };

    const favBtn = createActionButton("⭐️ 保存", "btn-fav-save", async () => {
      const savePayload = {
        ...basePayload,
        translatedText: currentManualTranslatedText || translatedText,
        tags: Array.from(selectedTags)
      };
      const res = await addFavoriteItem(savePayload);
      if (!res.ok) return;

      favBtn.textContent = res.status === "updated" ? "⭐️ 更新済" : "⭐️ 保存済";
      const tagSummary = savePayload.tags.length > 0
        ? `「${savePayload.tags.map((t) => `#${t}`).join(" ")}」を付けて`
        : "";
      dom.statusEl.textContent = res.status === "updated"
        ? `${tagSummary}既存のお気に入りを更新しました。`
        : `${tagSummary}お気に入りに保存しました。`;

      if (res.item && res.item.id) {
        const savedPayload = syncManualSavedTranslation(res.item, sourceIsJa, savePayload);
        openManualPostSaveEditors(res.item.id, res.item.memo || "", savedPayload);
      }
    });

    const tagToggleBtn = createActionButton("🏷", "btn-secondary", () =>
      renderTagChipPicker(manualTagBar, selectedTags, favBtn)
    );

    dom.manualActionBtns.appendChild(favBtn);
    dom.manualActionBtns.appendChild(tagToggleBtn);
  }

  function resetManualTranslationState() {
    currentManualSavedItemId = null;
    currentManualBasePayload = null;
    currentManualTranslatedText = "";

    if (dom.manualTransEditorBox) dom.manualTransEditorBox.style.display = "none";
    if (dom.manualTransInput) dom.manualTransInput.value = "";
    if (dom.manualTransFeedback) dom.manualTransFeedback.textContent = "";

    if (dom.manualMemoEditorBox) dom.manualMemoEditorBox.style.display = "none";
    if (dom.manualMemoTextarea) dom.manualMemoTextarea.value = "";
    if (dom.manualMemoFeedback) dom.manualMemoFeedback.textContent = "";

    if (dom.manualTranslationBox) {
      dom.manualTranslationBox.style.display = "none";
      dom.manualTranslationBox.scrollTop = 0;
    }
  }

  function runAutoTranslateAndSpeak(rawText) {
    const text = (rawText || "").trim();
    resetManualTranslationState();

    if (!text) {
      dom.manualActionBtns.innerHTML = "";
      clearTagBar(dom.manualTagBar || document.getElementById("manualTagBar"));
      return;
    }

    const fallbackSourceIsJa = hasJapaneseText(text);
    dom.statusEl.textContent = "翻訳中...";

    chrome.runtime.sendMessage({ type: "TRANSLATE", text }, (response) => {
      if (chrome.runtime.lastError || !response || !response.success) {
        dom.statusEl.textContent = "翻訳に失敗しました。";
        return;
      }

      dom.statusEl.textContent = "";
      const translated = (response.translated || "").trim();
      const sourceIsJa = typeof response.sourceIsJa === "boolean"
        ? response.sourceIsJa
        : fallbackSourceIsJa;

      if (translated) {
        currentManualTranslatedText = translated;
        dom.manualTranslationLabel.textContent = sourceIsJa ? "英翻訳" : "日本語訳";
        dom.manualTranslationText.textContent = translated;
        dom.manualTranslationBox.style.display = "block";
        dom.manualTranslationBox.scrollTop = 0;
      } else {
        dom.manualTranslationBox.style.display = "none";
        dom.manualTranslationBox.scrollTop = 0;
      }

      renderManualButtons(text, translated, sourceIsJa);

      if (!dom.autoSpeakCheckbox.checked) return;
      if (sourceIsJa) {
        if (translated) speakWithCurrentSettings(translated, "en-US");
      } else {
        speakWithCurrentSettings(text, "en-US");
      }
    });
  }

  function populateSelect(selectEl, voices, langPrefix, savedVoiceName) {
    selectEl.innerHTML = "";

    const autoOpt = document.createElement("option");
    autoOpt.value = "";
    autoOpt.textContent = "自動選択（おすすめ優先）";
    selectEl.appendChild(autoOpt);

    voices
      .filter((v) => v.lang && v.lang.toLowerCase().startsWith(langPrefix))
      .forEach((v) => {
        const opt = document.createElement("option");
        opt.value = v.name;
        opt.textContent = `${v.name} (${v.lang})`;
        if (v.name === savedVoiceName) opt.selected = true;
        selectEl.appendChild(opt);
      });

    if (savedVoiceName && selectEl.value !== savedVoiceName) {
      selectEl.value = "";
    }
  }

  function updateRateLabel(rangeEl, valueEl, fallback) {
    if (!rangeEl || !valueEl) return;
    valueEl.textContent = `${clampRate(rangeEl.value, fallback).toFixed(2)}x`;
  }

  function bindRateControls(rangeEl, valueEl, fallback, sampleText, lang) {
    if (!rangeEl) return;
    rangeEl.addEventListener("input", () => {
      updateRateLabel(rangeEl, valueEl, fallback);
      speakWithCurrentSettings(sampleText, lang);
    });
    rangeEl.addEventListener("change", () => {
      updateRateLabel(rangeEl, valueEl, fallback);
      savePopupSettings(true);
      speakWithCurrentSettings(sampleText, lang);
    });
  }

  function bindEnterToSave(inputEl, onSave) {
    if (!inputEl) return;
    inputEl.addEventListener("keydown", (event) => {
      if (!isPlainEnterKey(event)) return;
      event.preventDefault();
      onSave();
    });
  }

  function bindTabNavigation(btn, pagePath) {
    if (!btn) return;
    btn.addEventListener("click", () => {
      chrome.tabs.create({ url: chrome.runtime.getURL(pagePath) });
    });
  }

  function wireEvents() {
    if (dom.toggleVoiceSettingsBtn) {
      dom.toggleVoiceSettingsBtn.addEventListener("click", () => {
        voiceSettingsCollapsed = !voiceSettingsCollapsed;
        applyVoiceSettingsCollapsedState();
        if (chrome && chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ [VOICE_SETTINGS_COLLAPSED_KEY]: voiceSettingsCollapsed });
        }
      });
    }

    if (dom.manualTransInput) {
      dom.manualTransInput.addEventListener("input", autoResizeManualTransInput);
      bindEnterToSave(dom.manualTransInput, handleManualTransSave);
    }
    if (dom.manualTransSaveBtn) {
      dom.manualTransSaveBtn.addEventListener("click", handleManualTransSave);
    }

    bindEnterToSave(dom.manualMemoTextarea, handleManualMemoSave);
    if (dom.manualMemoSaveBtn) {
      dom.manualMemoSaveBtn.addEventListener("click", handleManualMemoSave);
    }

    dom.popupEnabledCheckbox.addEventListener("change", () => {
      syncAutoSpeakAvailability();
      savePopupSettings(true);
    });
    dom.autoSpeakCheckbox.addEventListener("change", () => savePopupSettings(true));

    bindRateControls(dom.enRateRange, dom.enRateValue, DEFAULT_EN_RATE, "Hello, this is a voice test.", "en-US");
    bindRateControls(dom.jaRateRange, dom.jaRateValue, DEFAULT_JA_RATE, "こんにちは、これは音声テストです", "ja-JP");

    dom.enSelect.addEventListener("change", () => {
      savePopupSettings(true);
      speakWithCurrentSettings("Hello, this is a voice test.", "en-US");
    });
    dom.jaSelect.addEventListener("change", () => {
      savePopupSettings(true);
      speakWithCurrentSettings("こんにちは、これは音声テストです", "ja-JP");
    });

    dom.manualTextInput.addEventListener("paste", () => {
      setTimeout(() => runAutoTranslateAndSpeak(dom.manualTextInput.value), 30);
    });
    dom.manualTextInput.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        runAutoTranslateAndSpeak(dom.manualTextInput.value);
      }
    });
    if (dom.manualTranslateBtn) {
      dom.manualTranslateBtn.addEventListener("click", () => {
        runAutoTranslateAndSpeak(dom.manualTextInput.value);
      });
    }

    bindTabNavigation(dom.openFavoritesBtn, "favorites.html");
    bindTabNavigation(dom.openReviewBtn, "review.html");
    bindTabNavigation(dom.openListeningBtn, "listening.html");
    bindTabNavigation(dom.openHomeBtn, "index.html");
  }

  function init() {
    chrome.storage.local.get(
      {
        popupEnabled: true,
        customVoiceEn: "",
        customVoiceJa: "",
        speechRate: DEFAULT_EN_RATE,
        speechRateJa: DEFAULT_JA_RATE,
        qtvReviewEnVoice: "",
        qtvReviewJaVoice: "",
        qtvReviewEnRate: null,
        qtvReviewJaRate: null,
        [SHARED_VOICE_PREFS_KEY]: null,
        autoSpeak: true,
        [VOICE_SETTINGS_COLLAPSED_KEY]: true
      },
      (prefs) => {
        voiceSettingsCollapsed = prefs[VOICE_SETTINGS_COLLAPSED_KEY] !== false;
        applyVoiceSettingsCollapsedState();

        dom.popupEnabledCheckbox.checked = prefs.popupEnabled !== false;
        dom.autoSpeakCheckbox.checked = prefs.autoSpeak !== false;
        syncAutoSpeakAvailability();

        const shared = prefs[SHARED_VOICE_PREFS_KEY];
        const resolvedEnVoice = shared && typeof shared.enVoice === "string"
          ? shared.enVoice
          : typeof prefs.qtvReviewEnVoice === "string" && prefs.qtvReviewEnVoice
            ? prefs.qtvReviewEnVoice
            : String(prefs.customVoiceEn || "");
        const resolvedJaVoice = shared && typeof shared.jaVoice === "string"
          ? shared.jaVoice
          : typeof prefs.qtvReviewJaVoice === "string" && prefs.qtvReviewJaVoice
            ? prefs.qtvReviewJaVoice
            : String(prefs.customVoiceJa || "");
        const resolvedEnRate = shared
          ? clampRate(shared.enRate, clampRate(prefs.speechRate, DEFAULT_EN_RATE))
          : clampRate(prefs.qtvReviewEnRate ?? prefs.speechRate, DEFAULT_EN_RATE);
        const resolvedJaRate = shared
          ? clampRate(shared.jaRate, clampRate(prefs.speechRateJa, DEFAULT_JA_RATE))
          : clampRate(prefs.qtvReviewJaRate ?? prefs.speechRateJa, DEFAULT_JA_RATE);

        if (dom.enRateRange) {
          dom.enRateRange.value = String(resolvedEnRate);
          updateRateLabel(dom.enRateRange, dom.enRateValue, DEFAULT_EN_RATE);
        }
        if (dom.jaRateRange) {
          dom.jaRateRange.value = String(resolvedJaRate);
          updateRateLabel(dom.jaRateRange, dom.jaRateValue, DEFAULT_JA_RATE);
        }

        let currentEnVoice = resolvedEnVoice;
        let currentJaVoice = resolvedJaVoice;

        const renderVoices = () => {
          const voices = loadVoices();
          populateSelect(dom.enSelect, voices, "en", currentEnVoice);
          populateSelect(dom.jaSelect, voices, "ja", currentJaVoice);
        };

        renderVoices();
        if (window.speechSynthesis) {
          window.speechSynthesis.onvoiceschanged = renderVoices;
        }

        if (chrome.storage && chrome.storage.onChanged) {
          chrome.storage.onChanged.addListener((changes, areaName) => {
            if (areaName !== "local" || isSavingSharedVoicePrefs) return;
            const sharedChange = changes[SHARED_VOICE_PREFS_KEY];
            const nextShared = sharedChange && sharedChange.newValue;
            if (!nextShared || typeof nextShared !== "object") return;

            if (typeof nextShared.enVoice === "string") {
              currentEnVoice = nextShared.enVoice;
            }
            if (typeof nextShared.jaVoice === "string") {
              currentJaVoice = nextShared.jaVoice;
            }
            if (dom.enRateRange && nextShared.enRate !== undefined) {
              dom.enRateRange.value = String(clampRate(nextShared.enRate, DEFAULT_EN_RATE));
              updateRateLabel(dom.enRateRange, dom.enRateValue, DEFAULT_EN_RATE);
            }
            if (dom.jaRateRange && nextShared.jaRate !== undefined) {
              dom.jaRateRange.value = String(clampRate(nextShared.jaRate, DEFAULT_JA_RATE));
              updateRateLabel(dom.jaRateRange, dom.jaRateValue, DEFAULT_JA_RATE);
            }
            renderVoices();
          });
        }
      }
    );
  }

  wireEvents();
  initThemeSetting();
  init();
})();
