const SHARED_VOICE_PREFS_KEY = "qtvSharedVoicePrefs";
const VOICE_SAMPLE_TEXT_EN = "Hello, this is a voice test.";
const VOICE_SAMPLE_TEXT_JA = "こんにちは、これは音声テストです";

function isExtensionContextValid() {
  try {
    return Boolean(chrome && chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.local);
  } catch (_) {
    return false;
  }
}

function readLocalKey(key, fallbackValue) {
  try {
    if (typeof localStorage === "undefined") return fallbackValue;
    const raw = localStorage.getItem(key);
    return raw !== null ? JSON.parse(raw) : fallbackValue;
  } catch (_) {
    return fallbackValue;
  }
}

function writeLocalKey(key, value) {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (_) {
    return false;
  }
}

function readStorageKey(key, fallbackValue) {
  return new Promise((resolve) => {
    if (!isExtensionContextValid()) {
      resolve(readLocalKey(key, fallbackValue));
      return;
    }
    try {
      chrome.storage.local.get({ [key]: fallbackValue }, (items) => {
        if (!isExtensionContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
          resolve(fallbackValue);
          return;
        }
        resolve(items[key]);
      });
    } catch (_) {
      resolve(fallbackValue);
    }
  });
}

function writeStorageKey(key, value) {
  return new Promise((resolve) => {
    if (!isExtensionContextValid()) {
      resolve(writeLocalKey(key, value));
      return;
    }
    try {
      chrome.storage.local.set({ [key]: value }, () => {
        if (!isExtensionContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
          resolve(false);
          return;
        }
        resolve(true);
      });
    } catch (_) {
      resolve(false);
    }
  });
}

function clampRate(rate, fallback = 0.98) {
  if (rate === null || rate === undefined || rate === "") return fallback;
  const num = Number(rate);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(2.0, Math.max(0.5, Math.round(num * 100) / 100));
}

let cachedVoices = [];
function loadVoices() {
  const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
  if (voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
}

if (typeof window !== "undefined" && window.speechSynthesis) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

const themeToggleBtn = document.getElementById("themeToggleBtn");

function applyTheme(theme) {
  const isLight = theme === "light";
  document.body.classList.toggle("light-theme", isLight);
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute("content", isLight ? "#b3adaa" : "#0f172a");
  }
  if (themeToggleBtn) {
    themeToggleBtn.textContent = isLight ? "ダークに切替" : "ライトに切替";
  }
}

function navigateToPage(filename) {
  if (isExtensionContextValid() && chrome.runtime.getURL) {
    window.location.href = chrome.runtime.getURL(filename);
    return;
  }
  window.location.href = filename;
}

function initHomeNavigation() {
  document.getElementById("openFavoritesBtn")?.addEventListener("click", () => {
    navigateToPage("favorites.html");
  });
  document.getElementById("openReviewBtn")?.addEventListener("click", () => {
    navigateToPage("review.html");
  });
  document.getElementById("openListeningBtn")?.addEventListener("click", () => {
    navigateToPage("listening.html");
  });
}

function initSettingsMenu() {
  const openMenuBtn = document.getElementById("openReviewMenuBtn");
  const backdrop = document.getElementById("reviewSettingsBackdrop");
  const closeMenuBtn = document.getElementById("closeReviewMenuBtn");
  const enVoiceSelect = document.getElementById("enVoiceSelect");
  const jaVoiceSelect = document.getElementById("jaVoiceSelect");
  const enRateRange = document.getElementById("enRateRange");
  const enRateValue = document.getElementById("enRateValue");
  const jaRateRange = document.getElementById("jaRateRange");
  const jaRateValue = document.getElementById("jaRateValue");
  if (!openMenuBtn || !backdrop) return;

  let voicePrefs = {
    enVoice: "",
    jaVoice: "",
    enRate: 0.98,
    jaRate: 0.98
  };
  let isSavingShared = false;
  let saveCounter = 0;

  function populateVoiceSelect(selectEl, langPrefix, currentValue) {
    if (!selectEl) return;
    const voices = loadVoices();
    selectEl.innerHTML = "";

    const autoOpt = document.createElement("option");
    autoOpt.value = "";
    autoOpt.textContent = "自動選択（おすすめ優先）";
    selectEl.appendChild(autoOpt);

    voices
      .filter((voice) => voice.lang && voice.lang.toLowerCase().startsWith(langPrefix))
      .forEach((voice) => {
        const option = document.createElement("option");
        option.value = voice.name;
        option.textContent = `${voice.name} (${voice.lang})`;
        option.selected = voice.name === currentValue;
        selectEl.appendChild(option);
      });

    if (currentValue && selectEl.value !== currentValue) {
      selectEl.value = "";
    }
  }

  function syncUI() {
    populateVoiceSelect(enVoiceSelect, "en", voicePrefs.enVoice);
    populateVoiceSelect(jaVoiceSelect, "ja", voicePrefs.jaVoice);
    if (enRateRange) enRateRange.value = String(voicePrefs.enRate);
    if (enRateValue) enRateValue.textContent = `${voicePrefs.enRate.toFixed(2)}x`;
    if (jaRateRange) jaRateRange.value = String(voicePrefs.jaRate);
    if (jaRateValue) jaRateValue.textContent = `${voicePrefs.jaRate.toFixed(2)}x`;
  }

  function pickPreviewVoice(targetLang) {
    const voices = loadVoices();
    if (!voices || voices.length === 0) return null;
    const isEn = targetLang.toLowerCase().startsWith("en");
    const customName = isEn ? voicePrefs.enVoice : voicePrefs.jaVoice;
    if (customName) {
      const exact = voices.find((v) => v.name === customName);
      if (exact) return exact;
    }
    const prefix = targetLang.split("-")[0].toLowerCase();
    const matched = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(prefix));
    if (matched.length === 0) return null;
    const googleMatch = matched.find((v) => v.name.toLowerCase().includes("google"));
    return googleMatch || matched[0];
  }

  function speakPreviewSample(side) {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const isEn = side === "en";
    const utterance = new SpeechSynthesisUtterance(
      isEn ? VOICE_SAMPLE_TEXT_EN : VOICE_SAMPLE_TEXT_JA
    );
    utterance.lang = isEn ? "en-US" : "ja-JP";
    utterance.rate = isEn ? voicePrefs.enRate : voicePrefs.jaRate;
    const voice = pickPreviewVoice(utterance.lang);
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }

  function applyLoadedPrefs(prefs) {
    const baseRate = clampRate(prefs.speechRate, 0.98);
    const shared = prefs[SHARED_VOICE_PREFS_KEY];
    voicePrefs = {
      enVoice: shared && typeof shared.enVoice === "string"
        ? shared.enVoice
        : typeof prefs.qtvReviewEnVoice === "string" && prefs.qtvReviewEnVoice
          ? prefs.qtvReviewEnVoice
          : String(prefs.customVoiceEn || ""),
      jaVoice: shared && typeof shared.jaVoice === "string"
        ? shared.jaVoice
        : typeof prefs.qtvReviewJaVoice === "string" && prefs.qtvReviewJaVoice
          ? prefs.qtvReviewJaVoice
          : String(prefs.customVoiceJa || ""),
      enRate: shared
        ? clampRate(shared.enRate, baseRate)
        : clampRate(prefs.qtvReviewEnRate, baseRate),
      jaRate: shared
        ? clampRate(shared.jaRate, baseRate)
        : clampRate(prefs.qtvReviewJaRate, baseRate)
    };
    syncUI();
  }

  function loadPrefs() {
    if (!isExtensionContextValid()) {
      applyLoadedPrefs({
        customVoiceEn: readLocalKey("customVoiceEn", ""),
        customVoiceJa: readLocalKey("customVoiceJa", ""),
        speechRate: readLocalKey("speechRate", 0.98),
        qtvReviewEnVoice: readLocalKey("qtvReviewEnVoice", ""),
        qtvReviewJaVoice: readLocalKey("qtvReviewJaVoice", ""),
        qtvReviewEnRate: readLocalKey("qtvReviewEnRate", null),
        qtvReviewJaRate: readLocalKey("qtvReviewJaRate", null),
        [SHARED_VOICE_PREFS_KEY]: readLocalKey(SHARED_VOICE_PREFS_KEY, null)
      });
      return;
    }

    chrome.storage.local.get(
      {
        customVoiceEn: "",
        customVoiceJa: "",
        speechRate: 0.98,
        qtvReviewEnVoice: "",
        qtvReviewJaVoice: "",
        qtvReviewEnRate: null,
        qtvReviewJaRate: null,
        [SHARED_VOICE_PREFS_KEY]: null
      },
      (prefs) => {
        if (!isExtensionContextValid() || (chrome.runtime && chrome.runtime.lastError)) return;
        applyLoadedPrefs(prefs);
      }
    );
  }

  function savePrefs() {
    const sharedPayload = {
      enVoice: voicePrefs.enVoice,
      jaVoice: voicePrefs.jaVoice,
      enRate: voicePrefs.enRate,
      jaRate: voicePrefs.jaRate,
      updatedAt: Date.now()
    };

    if (!isExtensionContextValid()) {
      writeLocalKey("customVoiceEn", voicePrefs.enVoice);
      writeLocalKey("customVoiceJa", voicePrefs.jaVoice);
      writeLocalKey("speechRate", voicePrefs.enRate);
      writeLocalKey("qtvReviewEnVoice", voicePrefs.enVoice);
      writeLocalKey("qtvReviewJaVoice", voicePrefs.jaVoice);
      writeLocalKey("qtvReviewEnRate", voicePrefs.enRate);
      writeLocalKey("qtvReviewJaRate", voicePrefs.jaRate);
      writeLocalKey(SHARED_VOICE_PREFS_KEY, sharedPayload);
      return;
    }

    saveCounter += 1;
    isSavingShared = true;
    chrome.storage.local.set(
      {
        customVoiceEn: voicePrefs.enVoice,
        customVoiceJa: voicePrefs.jaVoice,
        speechRate: voicePrefs.enRate,
        qtvReviewEnVoice: voicePrefs.enVoice,
        qtvReviewJaVoice: voicePrefs.jaVoice,
        qtvReviewEnRate: voicePrefs.enRate,
        qtvReviewJaRate: voicePrefs.jaRate,
        [SHARED_VOICE_PREFS_KEY]: sharedPayload
      },
      () => {
        saveCounter -= 1;
        isSavingShared = saveCounter > 0;
      }
    );
  }

  function openModal() {
    syncUI();
    backdrop.classList.add("is-open");
    closeMenuBtn?.focus();
  }

  function closeModal() {
    backdrop.classList.remove("is-open");
    openMenuBtn.focus();
  }

  openMenuBtn.addEventListener("click", openModal);
  closeMenuBtn?.addEventListener("click", closeModal);
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && backdrop.classList.contains("is-open")) {
      event.preventDefault();
      closeModal();
    }
  });

  enVoiceSelect?.addEventListener("change", () => {
    voicePrefs.enVoice = enVoiceSelect.value;
    savePrefs();
    speakPreviewSample("en");
  });
  jaVoiceSelect?.addEventListener("change", () => {
    voicePrefs.jaVoice = jaVoiceSelect.value;
    savePrefs();
    speakPreviewSample("ja");
  });
  enRateRange?.addEventListener("input", () => {
    voicePrefs.enRate = clampRate(enRateRange.value);
    if (enRateValue) enRateValue.textContent = `${voicePrefs.enRate.toFixed(2)}x`;
    speakPreviewSample("en");
  });
  jaRateRange?.addEventListener("input", () => {
    voicePrefs.jaRate = clampRate(jaRateRange.value);
    if (jaRateValue) jaRateValue.textContent = `${voicePrefs.jaRate.toFixed(2)}x`;
    speakPreviewSample("ja");
  });
  enRateRange?.addEventListener("change", savePrefs);
  jaRateRange?.addEventListener("change", savePrefs);

  if (typeof window !== "undefined" && window.speechSynthesis) {
    const prevHandler = window.speechSynthesis.onvoiceschanged;
    window.speechSynthesis.onvoiceschanged = () => {
      if (typeof prevHandler === "function") prevHandler();
      loadVoices();
      syncUI();
    };
  }

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local" || isSavingShared) return;
      const sharedChange = changes[SHARED_VOICE_PREFS_KEY];
      const shared = sharedChange && sharedChange.newValue;
      if (shared && typeof shared === "object") {
        voicePrefs = {
          ...voicePrefs,
          enVoice: typeof shared.enVoice === "string" ? shared.enVoice : voicePrefs.enVoice,
          jaVoice: typeof shared.jaVoice === "string" ? shared.jaVoice : voicePrefs.jaVoice,
          enRate: clampRate(shared.enRate, voicePrefs.enRate),
          jaRate: clampRate(shared.jaRate, voicePrefs.jaRate)
        };
        syncUI();
      }
    });
  }

  loadPrefs();
}

function registerServiceWorker() {
  if (
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    (window.location.protocol === "https:" || window.location.protocol === "http:")
  ) {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("SW registration failed:", err);
    });
  }
}

readStorageKey("themeMode", "light").then((mode) => {
  applyTheme(mode === "dark" ? "dark" : "light");
});

if (themeToggleBtn) {
  themeToggleBtn.addEventListener("click", () => {
    const nextTheme = document.body.classList.contains("light-theme") ? "dark" : "light";
    applyTheme(nextTheme);
    void writeStorageKey("themeMode", nextTheme);
  });
}

if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.themeMode) {
      applyTheme(changes.themeMode.newValue === "light" ? "light" : "dark");
    }
  });
}

function initDataTransfer() {
  const FAVORITES_STORAGE_KEY = "qtvFavorites";
  const CUSTOM_TAGS_STORAGE_KEY = "qtvCustomTags";
  const PARENT_TAG_ORDER_STORAGE_KEY = "qtvParentTagOrder";
  const CHILD_TAG_ORDER_STORAGE_KEY = "qtvChildTagOrder";
  const LISTENING_PREFS_KEY = "qtvListeningPrefs";

  const exportDataBtn = document.getElementById("exportDataBtn");
  const importDataBtn = document.getElementById("importDataBtn");
  const importDataFileInput = document.getElementById("importDataFileInput");
  const dataTransferStatus = document.getElementById("dataTransferStatus");

  function setStatus(message, isError = false) {
    if (!dataTransferStatus) return;
    dataTransferStatus.textContent = message || "";
    dataTransferStatus.classList.toggle("is-error", Boolean(isError));
  }

  async function readAllBackupData() {
    const defaults = {
      [FAVORITES_STORAGE_KEY]: [],
      [CUSTOM_TAGS_STORAGE_KEY]: [],
      [PARENT_TAG_ORDER_STORAGE_KEY]: [],
      [CHILD_TAG_ORDER_STORAGE_KEY]: {},
      [LISTENING_PREFS_KEY]: null,
      [SHARED_VOICE_PREFS_KEY]: null,
      themeMode: document.body.classList.contains("light-theme") ? "light" : "dark"
    };
    if (!isExtensionContextValid()) {
      const result = {};
      Object.entries(defaults).forEach(([key, fallbackValue]) => {
        result[key] = readLocalKey(key, fallbackValue);
      });
      return result;
    }
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(defaults, (items) => {
          if (!isExtensionContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
            resolve(defaults);
            return;
          }
          resolve(items || defaults);
        });
      } catch (_) {
        resolve(defaults);
      }
    });
  }

  async function writeBackupUpdates(updates) {
    if (!isExtensionContextValid()) {
      Object.entries(updates).forEach(([key, value]) => {
        writeLocalKey(key, value);
      });
      return true;
    }
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set(updates, () => {
          if (!isExtensionContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
            resolve(false);
            return;
          }
          resolve(true);
        });
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function handleExportDataJson() {
    try {
      const data = await readAllBackupData();
      const exportPayload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        data
      };
      const json = JSON.stringify(exportPayload, null, 2);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `quick-trans-backup-${stamp}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      const favCount = Array.isArray(exportPayload.data[FAVORITES_STORAGE_KEY])
        ? exportPayload.data[FAVORITES_STORAGE_KEY].length
        : 0;
      setStatus(`JSONを書き出しました（お気に入り ${favCount}件）`);
    } catch (_) {
      setStatus("JSONの書き出しに失敗しました。", true);
    }
  }

  async function handleImportDataFile(event) {
    const file = event && event.target && event.target.files ? event.target.files[0] : null;
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const source = parsed && typeof parsed === "object" && parsed.data && typeof parsed.data === "object"
        ? parsed.data
        : parsed;

      const updates = {};
      if (Array.isArray(source)) {
        updates[FAVORITES_STORAGE_KEY] = source;
      } else if (source && typeof source === "object") {
        if (Array.isArray(source[FAVORITES_STORAGE_KEY])) {
          updates[FAVORITES_STORAGE_KEY] = source[FAVORITES_STORAGE_KEY];
        } else if (Array.isArray(source.favorites)) {
          updates[FAVORITES_STORAGE_KEY] = source.favorites;
        }
        if (Array.isArray(source[CUSTOM_TAGS_STORAGE_KEY])) {
          updates[CUSTOM_TAGS_STORAGE_KEY] = source[CUSTOM_TAGS_STORAGE_KEY];
        } else if (Array.isArray(source.customTags)) {
          updates[CUSTOM_TAGS_STORAGE_KEY] = source.customTags;
        }
        if (Array.isArray(source[PARENT_TAG_ORDER_STORAGE_KEY])) {
          updates[PARENT_TAG_ORDER_STORAGE_KEY] = source[PARENT_TAG_ORDER_STORAGE_KEY];
        }
        if (source[CHILD_TAG_ORDER_STORAGE_KEY] && typeof source[CHILD_TAG_ORDER_STORAGE_KEY] === "object") {
          updates[CHILD_TAG_ORDER_STORAGE_KEY] = source[CHILD_TAG_ORDER_STORAGE_KEY];
        }
        if (source[LISTENING_PREFS_KEY] && typeof source[LISTENING_PREFS_KEY] === "object") {
          updates[LISTENING_PREFS_KEY] = source[LISTENING_PREFS_KEY];
        }
        if (source[SHARED_VOICE_PREFS_KEY] && typeof source[SHARED_VOICE_PREFS_KEY] === "object") {
          updates[SHARED_VOICE_PREFS_KEY] = source[SHARED_VOICE_PREFS_KEY];
        }
        if (source.themeMode === "light" || source.themeMode === "dark") {
          updates.themeMode = source.themeMode;
        }
      }

      if (Object.keys(updates).length === 0) {
        setStatus("読み込めるお気に入りデータが見つかりませんでした。", true);
        return;
      }

      const saved = await writeBackupUpdates(updates);
      if (!saved) {
        setStatus("データの保存に失敗しました。", true);
        return;
      }

      if (updates.themeMode) {
        applyTheme(updates.themeMode);
      }

      const importedCount = Array.isArray(updates[FAVORITES_STORAGE_KEY])
        ? updates[FAVORITES_STORAGE_KEY].length
        : 0;
      setStatus(`読み込み完了（お気に入り ${importedCount}件）`);
    } catch (_) {
      setStatus("JSONの読み込みに失敗しました。ファイル形式を確認してください。", true);
    }
  }

  exportDataBtn?.addEventListener("click", handleExportDataJson);
  if (importDataBtn && importDataFileInput) {
    importDataBtn.addEventListener("click", () => {
      importDataFileInput.value = "";
      importDataFileInput.click();
    });
    importDataFileInput.addEventListener("change", handleImportDataFile);
  }
}

function initHomeManualTranslate() {
  const inputEl = document.getElementById("manualTextInput");
  const translateBtn = document.getElementById("manualTranslateBtn");
  const actionBtns = document.getElementById("manualActionBtns");
  const tagBar = document.getElementById("manualTagBar");
  const translationBox = document.getElementById("manualTranslationBox");
  const translationLabel = document.getElementById("manualTranslationLabel");
  const translationText = document.getElementById("manualTranslationText");
  const transEditorBox = document.getElementById("manualTransEditorBox");
  const transInput = document.getElementById("manualTransInput");
  const transSaveBtn = document.getElementById("manualTransSaveBtn");
  const transFeedback = document.getElementById("manualTransFeedback");
  const memoEditorBox = document.getElementById("manualMemoEditorBox");
  const memoTextarea = document.getElementById("manualMemoTextarea");
  const memoSaveBtn = document.getElementById("manualMemoSaveBtn");
  const memoFeedback = document.getElementById("manualMemoFeedback");
  const statusEl = document.getElementById("manualStatus");

  if (!inputEl || !actionBtns || !translationBox || !statusEl) return;

  const JAPANESE_CHAR_REGEX = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/;
  let currentSavedItemId = null;
  let currentBasePayload = null;
  let currentTranslatedText = "";

  function hasJapanese(text) {
    return JAPANESE_CHAR_REGEX.test(text);
  }

  function isPlainEnter(event) {
    return event.key === "Enter" && !event.shiftKey && !event.isComposing;
  }

  function flashFeedback(el, message) {
    if (!el) return;
    el.textContent = message;
    setTimeout(() => {
      if (el.textContent === message) el.textContent = "";
    }, 1800);
  }

  function autoResizeTransInput() {
    if (!transInput) return;
    transInput.style.height = "auto";
    transInput.style.height = `${Math.min(160, Math.max(36, transInput.scrollHeight))}px`;
  }

  async function speakText(text, lang) {
    if (!text || typeof window === "undefined" || !window.speechSynthesis) return;
    const shared = await readStorageKey(SHARED_VOICE_PREFS_KEY, null);
    const baseRate = clampRate(await readStorageKey("speechRate", 0.98), 0.98);
    const isJa = String(lang || "").toLowerCase().startsWith("ja");
    const targetVoiceName = isJa
      ? (shared && typeof shared.jaVoice === "string"
        ? shared.jaVoice
        : await readStorageKey("qtvReviewJaVoice", "") || await readStorageKey("customVoiceJa", ""))
      : (shared && typeof shared.enVoice === "string"
        ? shared.enVoice
        : await readStorageKey("qtvReviewEnVoice", "") || await readStorageKey("customVoiceEn", ""));
    const targetRate = isJa
      ? (shared ? clampRate(shared.jaRate, baseRate) : clampRate(await readStorageKey("qtvReviewJaRate", baseRate), baseRate))
      : (shared ? clampRate(shared.enRate, baseRate) : clampRate(await readStorageKey("qtvReviewEnRate", baseRate), baseRate));

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang || "en-US";
    utterance.rate = targetRate;
    const voices = loadVoices();
    if (targetVoiceName) {
      const matched = voices.find((v) => v.name === targetVoiceName);
      if (matched) utterance.voice = matched;
    }
    window.speechSynthesis.speak(utterance);
  }

  async function translateText(text) {
    const fallbackSourceIsJa = hasJapanese(text);

    if (isExtensionContextValid() && chrome.runtime && typeof chrome.runtime.sendMessage === "function") {
      try {
        const res = await new Promise((resolve) => {
          chrome.runtime.sendMessage({ type: "TRANSLATE", text }, (response) => {
            if (chrome.runtime.lastError || !response) {
              resolve(null);
              return;
            }
            resolve(response);
          });
        });
        if (res && res.success) {
          return {
            success: true,
            translated: String(res.translated || "").trim(),
            sourceIsJa: typeof res.sourceIsJa === "boolean" ? res.sourceIsJa : fallbackSourceIsJa
          };
        }
      } catch (_) {
        // Fall back to direct request below.
      }
    }

    try {
      const targetLang = fallbackSourceIsJa ? "en" : "ja";
      const url =
        `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=` +
        encodeURIComponent(text);
      const response = await fetch(url);
      if (!response.ok) return { success: false };
      const data = await response.json();
      const translated = Array.isArray(data && data[0])
        ? data[0].map((part) => (part && part[0] ? part[0] : "")).join("").trim()
        : "";
      return {
        success: Boolean(translated),
        translated,
        sourceIsJa: fallbackSourceIsJa
      };
    } catch (_) {
      return { success: false };
    }
  }

  function clearTagBar() {
    if (!tagBar) return;
    tagBar.innerHTML = "";
    tagBar.style.display = "none";
  }

  function resetState() {
    currentSavedItemId = null;
    currentBasePayload = null;
    currentTranslatedText = "";

    if (transEditorBox) transEditorBox.style.display = "none";
    if (transInput) transInput.value = "";
    if (transFeedback) transFeedback.textContent = "";

    if (memoEditorBox) memoEditorBox.style.display = "none";
    if (memoTextarea) memoTextarea.value = "";
    if (memoFeedback) memoFeedback.textContent = "";

    translationBox.style.display = "none";
    translationBox.scrollTop = 0;
  }

  function createBtn(label, className, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }

  async function renderTagChipPicker(selectedTags, favBtn) {
    if (!tagBar) return;
    if (tagBar.style.display !== "none") {
      tagBar.style.display = "none";
      return;
    }

    tagBar.innerHTML = "";
    tagBar.style.display = "flex";

    const availableTags = typeof getCustomTags === "function" ? await getCustomTags() : [];
    const parentTags = typeof getParentTagNames === "function" ? getParentTagNames(availableTags || []) : [];
    if (parentTags.length === 0) {
      const emptyNote = document.createElement("span");
      emptyNote.textContent = "タグなし（一覧ページで作成できます）";
      emptyNote.style.cssText = "font-size:11px; color:#94a3b8;";
      tagBar.appendChild(emptyNote);
      return;
    }

    parentTags.forEach((tagName) => {
      const chipBtn = document.createElement("button");
      chipBtn.type = "button";
      const syncChip = () => {
        const isSelected = selectedTags.has(tagName);
        chipBtn.classList.toggle("is-selected", isSelected);
        chipBtn.textContent = isSelected ? `✓ #${tagName}` : `#${tagName}`;
      };
      syncChip();
      chipBtn.addEventListener("click", () => {
        if (selectedTags.has(tagName)) {
          selectedTags.delete(tagName);
        } else {
          selectedTags.add(tagName);
        }
        syncChip();
        favBtn.textContent = "⭐️ 保存";
        statusEl.textContent = selectedTags.size > 0
          ? `選択中: ${Array.from(selectedTags).map((t) => `#${t}`).join(" ")}`
          : "";
      });
      tagBar.appendChild(chipBtn);
    });
  }

  function openPostSaveEditors(itemId, memoText, savedPayload) {
    currentSavedItemId = itemId;
    currentBasePayload = savedPayload;
    if (transEditorBox && transInput) {
      transInput.value = currentTranslatedText;
      transEditorBox.style.display = "flex";
      autoResizeTransInput();
    }
    if (memoEditorBox && memoTextarea) {
      memoTextarea.value = memoText || "";
      memoEditorBox.style.display = "flex";
    }
  }

  async function handleTransSave() {
    if (!transInput || !currentSavedItemId) return;
    const nextTranslated = String(transInput.value || "").trim();
    if (!nextTranslated) {
      transInput.focus();
      return;
    }
    if (typeof updateFavoriteTranslation !== "function") return;
    const ok = await updateFavoriteTranslation(currentSavedItemId, nextTranslated);
    if (!ok) {
      if (transFeedback) transFeedback.textContent = "訳文の保存に失敗しました";
      return;
    }
    currentTranslatedText = nextTranslated;
    if (currentBasePayload) currentBasePayload.translatedText = nextTranslated;
    translationText.textContent = nextTranslated;
    autoResizeTransInput();
    flashFeedback(transFeedback, "訳文を上書き保存しました");
  }

  async function handleMemoSave() {
    if (!memoTextarea || !currentSavedItemId || typeof saveItemMemo !== "function") return;
    const rawVal = memoTextarea.value;
    const trimmed = String(rawVal || "").trim();
    const ok = await saveItemMemo(currentSavedItemId, rawVal);
    if (!ok) {
      if (memoFeedback) memoFeedback.textContent = "メモの保存に失敗しました";
      return;
    }
    memoTextarea.value = trimmed;
    flashFeedback(memoFeedback, trimmed ? "メモを保存しました" : "メモを削除しました");
  }

  function renderButtons(originalText, translatedText, sourceIsJa) {
    actionBtns.innerHTML = "";
    clearTagBar();

    if (sourceIsJa) {
      actionBtns.appendChild(createBtn("🔊 原文 (JA)", "btn-accent", () => speakText(originalText, "ja-JP")));
      const enTransBtn = createBtn("🔊 訳文 (EN)", "btn-accent speak-en-action", () => speakText(currentTranslatedText, "en-US"));
      actionBtns.appendChild(enTransBtn);
    } else {
      const enBtn = createBtn("🔊 発音 (EN)", "btn-accent speak-en-action", () => speakText(originalText, "en-US"));
      actionBtns.appendChild(enBtn);
    }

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

    const favBtn = createBtn("⭐️ 保存", "btn-fav-save", async () => {
      const savePayload = {
        ...basePayload,
        translatedText: currentTranslatedText || translatedText,
        tags: Array.from(selectedTags)
      };
      const res = await addFavoriteItem(savePayload);
      if (!res || !res.ok) return;

      favBtn.textContent = res.status === "updated" ? "⭐️ 更新済" : "⭐️ 保存済";
      const tagSummary = savePayload.tags.length > 0
        ? `「${savePayload.tags.map((t) => `#${t}`).join(" ")}」を付けて`
        : "";
      statusEl.textContent = res.status === "updated"
        ? `${tagSummary}既存のお気に入りを更新しました。`
        : `${tagSummary}お気に入りに保存しました。`;

      if (res.item && res.item.id) {
        const finalTranslated = res.item.translatedText || savePayload.translatedText;
        currentTranslatedText = finalTranslated;
        translationLabel.textContent = sourceIsJa ? "英翻訳" : "日本語訳";
        translationText.textContent = finalTranslated;
        translationBox.style.display = "block";
        openPostSaveEditors(res.item.id, res.item.memo || "", {
          ...savePayload,
          translatedText: finalTranslated
        });
      }
    });

    const tagBtn = createBtn("🏷", "btn-secondary", () => renderTagChipPicker(selectedTags, favBtn));
    actionBtns.appendChild(favBtn);
    actionBtns.appendChild(tagBtn);
  }

  async function runTranslateAndSpeak(rawText) {
    const text = String(rawText || "").trim();
    resetState();
    if (!text) {
      actionBtns.innerHTML = "";
      clearTagBar();
      return;
    }

    statusEl.textContent = "翻訳中...";
    const res = await translateText(text);
    if (!res || !res.success) {
      statusEl.textContent = "翻訳に失敗しました。";
      return;
    }

    statusEl.textContent = "";
    const translated = String(res.translated || "").trim();
    const sourceIsJa = Boolean(res.sourceIsJa);

    if (translated) {
      currentTranslatedText = translated;
      translationLabel.textContent = sourceIsJa ? "英翻訳" : "日本語訳";
      translationText.textContent = translated;
      translationBox.style.display = "block";
      translationBox.scrollTop = 0;
    }

    renderButtons(text, translated, sourceIsJa);

    const autoSpeak = await readStorageKey("autoSpeak", true);
    if (autoSpeak === false) return;
    if (sourceIsJa) {
      if (translated) speakText(translated, "en-US");
    } else {
      speakText(text, "en-US");
    }
  }

  inputEl.addEventListener("paste", () => {
    setTimeout(() => runTranslateAndSpeak(inputEl.value), 30);
  });
  inputEl.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      runTranslateAndSpeak(inputEl.value);
    }
  });
  translateBtn?.addEventListener("click", () => runTranslateAndSpeak(inputEl.value));

  transInput?.addEventListener("input", autoResizeTransInput);
  transInput?.addEventListener("keydown", (event) => {
    if (!isPlainEnter(event)) return;
    event.preventDefault();
    handleTransSave();
  });
  transSaveBtn?.addEventListener("click", handleTransSave);

  memoTextarea?.addEventListener("keydown", (event) => {
    if (!isPlainEnter(event)) return;
    event.preventDefault();
    handleMemoSave();
  });
  memoSaveBtn?.addEventListener("click", handleMemoSave);
}

initHomeNavigation();
initSettingsMenu();
initDataTransfer();
initHomeManualTranslate();
registerServiceWorker();
