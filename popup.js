const popupEnabledCheckbox = document.getElementById("popupEnabledCheckbox");
const autoSpeakRow = document.getElementById("autoSpeakRow");
const autoSpeakCheckbox = document.getElementById("autoSpeakCheckbox");
const enSelect = document.getElementById("enVoiceSelect");
const jaSelect = document.getElementById("jaVoiceSelect");
const enRateRange = document.getElementById("enRateRange");
const enRateValue = document.getElementById("enRateValue");
const jaRateRange = document.getElementById("jaRateRange");
const jaRateValue = document.getElementById("jaRateValue");
const voiceSettingsBody = document.getElementById("voiceSettingsBody");
const toggleVoiceSettingsBtn = document.getElementById("toggleVoiceSettingsBtn");
const voiceCollapseBadge = document.getElementById("voiceCollapseBadge");
const manualTextInput = document.getElementById("manualTextInput");
const manualActionBtns = document.getElementById("manualActionBtns");
const manualTranslationBox = document.getElementById("manualTranslationBox");
const manualTranslationLabel = document.getElementById("manualTranslationLabel");
const manualTranslationText = document.getElementById("manualTranslationText");
const manualTransEditorBox = document.getElementById("manualTransEditorBox");
const manualTransInput = document.getElementById("manualTransInput");
const manualTransSaveBtn = document.getElementById("manualTransSaveBtn");
const manualTransFeedback = document.getElementById("manualTransFeedback");
const manualMemoEditorBox = document.getElementById("manualMemoEditorBox");
const manualMemoTextarea = document.getElementById("manualMemoTextarea");
const manualMemoSaveBtn = document.getElementById("manualMemoSaveBtn");
const manualMemoFeedback = document.getElementById("manualMemoFeedback");
const statusEl = document.getElementById("status");
const openFavoritesBtn = document.getElementById("openFavoritesBtn");
const THEME_STORAGE_KEY = "themeMode";
const themeDarkBtn = document.getElementById("themeDarkBtn");
const themeLightBtn = document.getElementById("themeLightBtn");

const VOICE_SETTINGS_COLLAPSED_KEY = "qtvVoiceSettingsCollapsed";
let voiceSettingsCollapsed = true;
let cachedVoices = [];
let currentManualSavedItemId = null;
let currentManualBasePayload = null;
let currentManualTranslatedText = "";

function applyThemeToDocument(theme) {
  const isLight = theme === "light";
  document.body.classList.toggle("light-theme", isLight);
  if (themeDarkBtn) themeDarkBtn.classList.toggle("is-active", !isLight);
  if (themeLightBtn) themeLightBtn.classList.toggle("is-active", isLight);
}

function initThemeSetting() {
  chrome.storage.local.get({ [THEME_STORAGE_KEY]: "dark" }, (data) => {
    if (chrome.runtime.lastError) {
      statusEl.textContent = "テーマ設定を読み込めませんでした。";
      return;
    }
    applyThemeToDocument(data[THEME_STORAGE_KEY] === "light" ? "light" : "dark");
  });

  const handleSelectTheme = (theme) => {
    const normalized = theme === "light" ? "light" : "dark";
    applyThemeToDocument(normalized);
    chrome.storage.local.set({ [THEME_STORAGE_KEY]: normalized }, () => {
      if (chrome.runtime.lastError) {
        statusEl.textContent = "テーマ設定を保存できませんでした。";
      }
    });
  };

  if (themeDarkBtn) {
    themeDarkBtn.addEventListener("click", () => handleSelectTheme("dark"));
  }
  if (themeLightBtn) {
    themeLightBtn.addEventListener("click", () => handleSelectTheme("light"));
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes[THEME_STORAGE_KEY]) {
      applyThemeToDocument(changes[THEME_STORAGE_KEY].newValue === "light" ? "light" : "dark");
    }
  });
}

function autoResizeManualTransInput() {
  if (!manualTransInput) return;
  manualTransInput.style.height = "auto";
  manualTransInput.style.height = `${manualTransInput.scrollHeight}px`;
}

function applyVoiceSettingsCollapsedState() {
  if (voiceSettingsBody) {
    voiceSettingsBody.classList.toggle("is-collapsed", voiceSettingsCollapsed);
  }
  if (voiceCollapseBadge) {
    voiceCollapseBadge.textContent = voiceSettingsCollapsed ? "＋" : "−";
  }
  if (toggleVoiceSettingsBtn) {
    toggleVoiceSettingsBtn.setAttribute("aria-expanded", String(!voiceSettingsCollapsed));
  }
}

if (toggleVoiceSettingsBtn) {
  toggleVoiceSettingsBtn.addEventListener("click", () => {
    voiceSettingsCollapsed = !voiceSettingsCollapsed;
    applyVoiceSettingsCollapsedState();
    if (chrome && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ [VOICE_SETTINGS_COLLAPSED_KEY]: voiceSettingsCollapsed });
    }
  });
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
  if (!manualTransInput) return;
  const nextVal = String(manualTransInput.value || "").trim();
  if (!nextVal) {
    manualTransInput.focus();
    return;
  }
  currentManualTranslatedText = nextVal;
  if (manualTranslationText) {
    manualTranslationText.textContent = currentManualTranslatedText;
  }

  if (!currentManualSavedItemId) {
    if (manualTransFeedback) {
      manualTransFeedback.textContent = "反映しました";
      setTimeout(() => {
        if (manualTransFeedback) manualTransFeedback.textContent = "";
      }, 2000);
    }
    return;
  }

  const ok = await persistManualEditedTranslation(
    currentManualSavedItemId,
    currentManualTranslatedText
  );
  if (ok) {
    if (manualTransFeedback) {
      manualTransFeedback.textContent = "訳文を上書き保存しました";
      setTimeout(() => {
        if (manualTransFeedback) manualTransFeedback.textContent = "";
      }, 2000);
    }
  } else if (manualTransFeedback) {
    manualTransFeedback.textContent = "訳文の保存に失敗しました";
  }
}

if (manualTransInput) {
  manualTransInput.addEventListener("input", autoResizeManualTransInput);
  manualTransInput.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleManualTransSave();
    }
  });
}

if (manualTransSaveBtn) {
  manualTransSaveBtn.addEventListener("click", handleManualTransSave);
}

function openManualPostSaveEditors(itemId, existingMemo = "", basePayload = null) {
  if (!itemId) return;
  currentManualSavedItemId = itemId;
  if (basePayload) {
    currentManualBasePayload = { ...basePayload };
  }

  if (manualTransEditorBox && manualTransInput) {
    manualTransInput.value = currentManualTranslatedText;
    if (manualTransFeedback) manualTransFeedback.textContent = "";
    manualTransEditorBox.style.display = "block";
    autoResizeManualTransInput();
  }

  if (manualMemoEditorBox && manualMemoTextarea) {
    manualMemoTextarea.value = String(existingMemo || "");
    if (manualMemoFeedback) manualMemoFeedback.textContent = "";
    manualMemoEditorBox.style.display = "block";
    requestAnimationFrame(() => {
      manualMemoTextarea.focus();
      const len = manualMemoTextarea.value.length;
      try {
        manualMemoTextarea.setSelectionRange(len, len);
      } catch (_) {}
    });
  }
}

function syncManualSavedTranslation(item, sourceIsJa, basePayload) {
  if (!item || typeof getItemEnJa !== "function") return basePayload;
  const { enText, jaText } = getItemEnJa(item);
  currentManualTranslatedText = sourceIsJa ? enText : jaText;
  if (manualTransInput) {
    manualTransInput.value = currentManualTranslatedText;
  }
  if (manualTranslationText) {
    manualTranslationText.textContent = currentManualTranslatedText;
  }
  if (manualTransEditorBox && manualTransEditorBox.style.display !== "none") {
    autoResizeManualTransInput();
  }
  return { ...basePayload, translatedText: currentManualTranslatedText };
}

async function handleManualMemoSave() {
  if (!currentManualSavedItemId || typeof saveItemMemo !== "function" || !manualMemoTextarea) return;
  const rawVal = manualMemoTextarea.value;
  const trimmed = String(rawVal || "").trim();
  const ok = await saveItemMemo(currentManualSavedItemId, rawVal);
  if (ok) {
    manualMemoTextarea.value = trimmed;
    if (manualMemoFeedback) {
      manualMemoFeedback.textContent = trimmed ? "メモを保存しました" : "メモを削除しました";
      setTimeout(() => {
        if (manualMemoFeedback) manualMemoFeedback.textContent = "";
      }, 2000);
    }
  } else if (manualMemoFeedback) {
    manualMemoFeedback.textContent = "メモの保存に失敗しました";
  }
}

if (manualMemoTextarea) {
  manualMemoTextarea.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleManualMemoSave();
    }
  });
}

if (manualMemoSaveBtn) {
  manualMemoSaveBtn.addEventListener("click", handleManualMemoSave);
}

function syncAutoSpeakAvailability() {
  const popupOn = Boolean(popupEnabledCheckbox.checked);

  autoSpeakCheckbox.disabled = !popupOn;
  autoSpeakRow.classList.toggle("is-disabled", !popupOn);
}

function clampRate(rate, fallback = 0.98) {
  const num = Number(rate);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(2.0, Math.max(0.5, num));
}

function savePopupSettings(showSavedNotice = false) {
  if (!chrome || !chrome.storage || !chrome.storage.local) return;
  const popupEnabled = Boolean(popupEnabledCheckbox.checked);
  const autoSpeak = Boolean(autoSpeakCheckbox.checked);
  const customVoiceEn = enSelect.value;
  const customVoiceJa = jaSelect.value;
  const speechRate = clampRate(enRateRange ? enRateRange.value : 0.98, 0.98);
  const speechRateJa = clampRate(jaRateRange ? jaRateRange.value : 1.0, 1.0);

  chrome.storage.local.set(
    { popupEnabled, autoSpeak, customVoiceEn, customVoiceJa, speechRate, speechRateJa },
    () => {
      if (chrome.runtime && chrome.runtime.lastError) {
        if (statusEl) statusEl.textContent = "設定を保存できませんでした。";
        return;
      }
      if (showSavedNotice && statusEl) {
        statusEl.textContent = "設定を自動保存しました。";
        setTimeout(() => {
          if (statusEl && statusEl.textContent === "設定を自動保存しました。") {
            statusEl.textContent = "";
          }
        }, 1500);
      }
    }
  );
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
  const isEn = resolvedLang.toLowerCase().startsWith("en");
  const voiceName = isEn ? enSelect.value : jaSelect.value;
  const rate = isEn
    ? clampRate(enRateRange ? enRateRange.value : 0.98, 0.98)
    : clampRate(jaRateRange ? jaRateRange.value : 1.0, 1.0);

  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = resolvedLang;
  utter.rate = rate;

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
  const manualTagBar = document.getElementById("manualTagBar");
  if (manualTagBar) {
    manualTagBar.innerHTML = "";
    manualTagBar.style.display = "none";
  }

  if (sourceIsJa) {
    const jaBtn = createActionButton("🔊 原文 (JA)", "btn-primary", () => {
      speakWithCurrentSettings(originalText, "ja-JP");
    });
    const enBtn = createActionButton("🔊 訳文 (EN)", "btn-accent", () => {
      speakWithCurrentSettings(currentManualTranslatedText, "en-US");
    });
    manualActionBtns.appendChild(jaBtn);
    manualActionBtns.appendChild(enBtn);
  } else {
    const enBtn = createActionButton("🔊 発音 (EN)", "btn-primary", () => {
      speakWithCurrentSettings(originalText, "en-US");
    });
    enBtn.classList.add("speak-en-action");
    manualActionBtns.appendChild(enBtn);
  }

  const selectedTags = new Set();

  const payload = {
    originalText,
    translatedText,
    sourceIsJa,
    pageUrl: "",
    pageTitle: "手動入力",
    tags: []
  };

  if (typeof addFavoriteItem === "function" && translatedText) {
    const favBtn = createActionButton("⭐️ 保存", "btn-fav-save", async () => {
      const savePayload = {
        ...payload,
        translatedText: currentManualTranslatedText || translatedText,
        tags: Array.from(selectedTags)
      };
      const res = await addFavoriteItem(savePayload);
      if (res.ok) {
        favBtn.textContent = res.status === "updated" ? "⭐️ 更新済" : "⭐️ 保存済";
        const tagSummary = savePayload.tags.length > 0
          ? `「${savePayload.tags.map((t) => `#${t}`).join(" ")}」を付けて`
          : "";
        const baseMsg = res.status === "updated"
          ? `${tagSummary}既存のお気に入りを更新しました。`
          : `${tagSummary}お気に入りに保存しました。`;
        statusEl.textContent = baseMsg;
        if (res.item && res.item.id) {
          const savedPayload = syncManualSavedTranslation(res.item, sourceIsJa, savePayload);
          openManualPostSaveEditors(res.item.id, res.item.memo || "", savedPayload);
        }
      }
    });

    const tagToggleBtn = createActionButton("🏷", "btn-secondary", async () => {
      if (!manualTagBar) return;
      const willOpen = manualTagBar.style.display === "none";
      if (!willOpen) {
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
            const labels = Array.from(selectedTags).map((t) => `#${t}`).join(" ");
            statusEl.textContent = `選択中: ${labels}`;
          } else {
            statusEl.textContent = "";
          }
        });
        manualTagBar.appendChild(chipBtn);
      });
    });

    manualActionBtns.appendChild(favBtn);
    manualActionBtns.appendChild(tagToggleBtn);
  }
}

function runAutoTranslateAndSpeak(rawText) {
  const text = (rawText || "").trim();
  currentManualSavedItemId = null;
  currentManualBasePayload = null;
  currentManualTranslatedText = "";
  if (manualTransEditorBox) {
    manualTransEditorBox.style.display = "none";
  }
  if (manualTransInput) {
    manualTransInput.value = "";
  }
  if (manualTransFeedback) {
    manualTransFeedback.textContent = "";
  }
  if (manualMemoEditorBox) {
    manualMemoEditorBox.style.display = "none";
  }
  if (manualMemoTextarea) {
    manualMemoTextarea.value = "";
  }
  if (manualMemoFeedback) {
    manualMemoFeedback.textContent = "";
  }
  if (manualTranslationBox) {
    manualTranslationBox.style.display = "none";
    manualTranslationBox.scrollTop = 0;
  }

  if (!text) {
    manualActionBtns.innerHTML = "";
    const manualTagBar = document.getElementById("manualTagBar");
    if (manualTagBar) {
      manualTagBar.innerHTML = "";
      manualTagBar.style.display = "none";
    }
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
      currentManualTranslatedText = translated;
      manualTranslationLabel.textContent = sourceIsJa
        ? "英翻訳"
        : "日本語訳";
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

function updateEnRateLabel() {
  if (!enRateRange || !enRateValue) return;
  const val = clampRate(enRateRange.value, 0.98).toFixed(2);
  enRateValue.textContent = `${val}x`;
}

function updateJaRateLabel() {
  if (!jaRateRange || !jaRateValue) return;
  const val = clampRate(jaRateRange.value, 1.0).toFixed(2);
  jaRateValue.textContent = `${val}x`;
}

function init() {
  chrome.storage.local.get(
    {
      popupEnabled: true,
      customVoiceEn: "",
      customVoiceJa: "",
      speechRate: 0.98,
      speechRateJa: 1.0,
      autoSpeak: true,
      [VOICE_SETTINGS_COLLAPSED_KEY]: true
    },
    (prefs) => {
      voiceSettingsCollapsed = prefs[VOICE_SETTINGS_COLLAPSED_KEY] !== false;
      applyVoiceSettingsCollapsedState();

      const popupEnabled = prefs.popupEnabled !== false;
      popupEnabledCheckbox.checked = popupEnabled;
      autoSpeakCheckbox.checked = prefs.autoSpeak !== false;
      syncAutoSpeakAvailability();

      if (enRateRange) {
        enRateRange.value = String(clampRate(prefs.speechRate, 0.98));
        updateEnRateLabel();
      }
      if (jaRateRange) {
        jaRateRange.value = String(clampRate(prefs.speechRateJa, 1.0));
        updateJaRateLabel();
      }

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
  savePopupSettings(true);
});

autoSpeakCheckbox.addEventListener("change", () => {
  savePopupSettings(true);
});

enRateRange?.addEventListener("input", () => {
  updateEnRateLabel();
  speakWithCurrentSettings("Hello, this is a voice test.", "en-US");
});

enRateRange?.addEventListener("change", () => {
  updateEnRateLabel();
  savePopupSettings(true);
  speakWithCurrentSettings("Hello, this is a voice test.", "en-US");
});

jaRateRange?.addEventListener("input", () => {
  updateJaRateLabel();
  speakWithCurrentSettings("こんにちは、これは音声テストです", "ja-JP");
});

jaRateRange?.addEventListener("change", () => {
  updateJaRateLabel();
  savePopupSettings(true);
  speakWithCurrentSettings("こんにちは、これは音声テストです", "ja-JP");
});

enSelect.addEventListener("change", () => {
  savePopupSettings(true);
  speakWithCurrentSettings("Hello, this is a voice test.", "en-US");
});

jaSelect.addEventListener("change", () => {
  savePopupSettings(true);
  speakWithCurrentSettings("こんにちは、これは音声テストです", "ja-JP");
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

const openReviewBtn = document.getElementById("openReviewBtn");
if (openReviewBtn) {
  openReviewBtn.addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("review.html") });
  });
}

const openListeningBtn = document.getElementById("openListeningBtn");
if (openListeningBtn) {
  openListeningBtn.addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("listening.html") });
  });
}

initThemeSetting();
init();