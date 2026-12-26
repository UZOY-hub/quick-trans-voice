(() => {
  "use strict";

  const SHARED_VOICE_PREFS_KEY = "qtvSharedVoicePrefs";
  const THEME_STORAGE_KEY = "themeMode";
  const JAPANESE_CHAR_REGEX = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/;
  const VOICE_SAMPLE_TEXT_EN = "Hello, this is a voice test.";
  const VOICE_SAMPLE_TEXT_JA = "こんにちは、これは音声テストです";
  const NO_CHILD_TAG_PREFIX = "__NO_CHILD__:";

  let cachedVoices = [];
  const voicesChangedListeners = new Set();
  let voicesChangedHooked = false;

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

  function hasLocalStorage() {
    try {
      return typeof localStorage !== "undefined";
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
      if (!hasChromeStorageLocal()) {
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
      if (!hasChromeStorageLocal()) {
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

  function getStorage(defaults, { rejectOnError = false, nullOnError = false } = {}) {
    const safeDefaults = defaults && typeof defaults === "object" ? defaults : {};
    if (!hasChromeStorageLocal()) {
      const result = { ...safeDefaults };
      Object.keys(result).forEach((key) => {
        result[key] = readLocalKey(key, result[key]);
      });
      return Promise.resolve(result);
    }
    return new Promise((resolve, reject) => {
      try {
        chrome.storage.local.get(safeDefaults, (res) => {
          const error = chrome.runtime && chrome.runtime.lastError;
          if (!isExtensionContextValid() || error) {
            if (rejectOnError) {
              reject(new Error(error ? error.message : "Extension context unavailable."));
            } else if (nullOnError) {
              resolve(null);
            } else {
              resolve({ ...safeDefaults });
            }
            return;
          }
          resolve(res);
        });
      } catch (error) {
        if (rejectOnError) reject(error);
        else if (nullOnError) resolve(null);
        else resolve({ ...safeDefaults });
      }
    });
  }

  function setStorage(values) {
    const payload = values && typeof values === "object" ? values : {};
    if (!hasChromeStorageLocal()) {
      try {
        if (typeof localStorage !== "undefined") {
          Object.entries(payload).forEach(([key, value]) => {
            localStorage.setItem(key, JSON.stringify(value));
          });
        }
        return Promise.resolve();
      } catch (error) {
        return Promise.reject(error);
      }
    }
    return new Promise((resolve, reject) => {
      try {
        chrome.storage.local.set(payload, () => {
          const error = chrome.runtime && chrome.runtime.lastError;
          if (!isExtensionContextValid() || error) {
            reject(new Error(error ? error.message : "Extension context unavailable."));
            return;
          }
          resolve();
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  function onStorageChanged(listener) {
    if (typeof listener !== "function") return;
    if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.onChanged) return;
    try {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (!isExtensionContextValid()) return;
        listener(changes, areaName);
      });
    } catch (_) {
      // Ignore invalidated extension context
    }
  }

  function getExtensionPageUrl(filename) {
    if (hasChromeStorageLocal() && chrome.runtime && chrome.runtime.getURL) {
      return chrome.runtime.getURL(filename);
    }
    return filename;
  }

  function navigateToPage(filename, { newTab = false } = {}) {
    const url = getExtensionPageUrl(filename);
    if (newTab && hasChromeStorageLocal() && chrome.runtime && chrome.runtime.getURL) {
      window.open(url, "_blank");
      return;
    }
    window.location.href = url;
  }

  function registerServiceWorker({ onlyWhenNoExtensionStorage = false } = {}) {
    if (onlyWhenNoExtensionStorage && hasChromeStorageLocal()) return;
    if (
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      (window.location.protocol === "https:" || window.location.protocol === "http:")
    ) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  function hasJapaneseText(text) {
    return JAPANESE_CHAR_REGEX.test(String(text || ""));
  }

  function detectLanguage(text) {
    return hasJapaneseText(text) ? "ja-JP" : "en-US";
  }

  function clampRate(rate, fallback = 0.98) {
    if (rate === null || rate === undefined || rate === "") return fallback;
    const num = Number(rate);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(2.0, Math.max(0.5, Math.round(num * 100) / 100));
  }

  function loadVoices() {
    try {
      const voices =
        typeof window !== "undefined" && window.speechSynthesis
          ? window.speechSynthesis.getVoices()
          : [];
      if (voices && voices.length > 0) {
        cachedVoices = voices;
      }
    } catch (_) {
      // Ignore voice enumeration errors
    }
    return cachedVoices;
  }

  function ensureVoicesChangedHooked() {
    if (voicesChangedHooked || typeof window === "undefined" || !window.speechSynthesis) return;
    voicesChangedHooked = true;
    const handleVoicesChanged = () => {
      loadVoices();
      voicesChangedListeners.forEach((fn) => {
        try {
          fn(cachedVoices);
        } catch (_) {}
      });
    };
    if (typeof window.speechSynthesis.addEventListener === "function") {
      window.speechSynthesis.addEventListener("voiceschanged", handleVoicesChanged);
    } else {
      const prevHandler = window.speechSynthesis.onvoiceschanged;
      window.speechSynthesis.onvoiceschanged = () => {
        if (typeof prevHandler === "function") prevHandler();
        handleVoicesChanged();
      };
    }
  }

  function onVoicesChanged(handler) {
    if (typeof handler !== "function") return;
    loadVoices();
    ensureVoicesChangedHooked();
    voicesChangedListeners.add(handler);
  }

  if (typeof window !== "undefined" && window.speechSynthesis) {
    loadVoices();
    ensureVoicesChangedHooked();
  }

  function scoreVoiceCandidate(voice, targetLang, isEnglish, mode = "scored") {
    const name = String(voice.name || "").toLowerCase();
    const lang = String(voice.lang || "").toLowerCase();
    let score = 0;

    if (mode === "listening") {
      if (name.includes("google")) score += 50;
      if (name.includes("natural") || name.includes("neural") || name.includes("online")) score += 40;
      if (name.includes("enhanced") || name.includes("premium")) score += 30;
      if (lang === "en-us" || lang === "ja-jp") score += 15;
      if (name.includes("espeak") || name.includes("festival")) score -= 50;
      return score;
    }

    if (name.includes("google")) score += isEnglish ? 50 : 40;
    if (name.includes("natural") || name.includes("neural") || name.includes("online")) {
      score += isEnglish ? 40 : 35;
    }

    if (isEnglish) {
      if (name.includes("enhanced") || name.includes("premium")) score += 30;
      if (lang === "en-us") score += 15;
      else if (lang.startsWith("en-")) score += 5;
      if (name.includes("espeak") || name.includes("festival")) score -= 50;
    } else if (lang === String(targetLang || "").toLowerCase()) {
      score += 10;
    }

    return score;
  }

  function pickVoice(targetLang, customVoiceName = "", { mode = "google-first" } = {}) {
    const voices = loadVoices();
    if (!voices || voices.length === 0) return null;

    if (customVoiceName) {
      const exact = voices.find((v) => v.name === customVoiceName);
      if (exact) return exact;
    }

    const resolvedLang = String(targetLang || "en-US");
    const isEnglish = resolvedLang.toLowerCase().startsWith("en");
    const prefix = isEnglish ? "en" : resolvedLang.split("-")[0].toLowerCase();
    const matched = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(prefix));
    if (matched.length === 0) return null;

    if (mode === "google-first") {
      const googleMatch = matched.find((v) => String(v.name || "").toLowerCase().includes("google"));
      return googleMatch || matched[0];
    }

    const ranked = matched
      .map((voice) => ({
        voice,
        score: scoreVoiceCandidate(voice, resolvedLang, isEnglish, mode)
      }))
      .sort((a, b) => b.score - a.score);

    return ranked[0] ? ranked[0].voice : null;
  }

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

  function resolveSharedVoicePrefs(prefs, { defaultEnRate = 0.98, defaultJaRate = 0.98 } = {}) {
    const safePrefs = prefs && typeof prefs === "object" ? prefs : {};
    const baseEnRate = clampRate(safePrefs.speechRate, defaultEnRate);
    const baseJaRate = clampRate(safePrefs.speechRateJa ?? safePrefs.speechRate, defaultJaRate);
    const shared = safePrefs[SHARED_VOICE_PREFS_KEY];

    return {
      enVoice: shared && typeof shared.enVoice === "string"
        ? shared.enVoice
        : typeof safePrefs.qtvReviewEnVoice === "string" && safePrefs.qtvReviewEnVoice
          ? safePrefs.qtvReviewEnVoice
          : String(safePrefs.customVoiceEn || ""),
      jaVoice: shared && typeof shared.jaVoice === "string"
        ? shared.jaVoice
        : typeof safePrefs.qtvReviewJaVoice === "string" && safePrefs.qtvReviewJaVoice
          ? safePrefs.qtvReviewJaVoice
          : String(safePrefs.customVoiceJa || ""),
      enRate: shared
        ? clampRate(shared.enRate, baseEnRate)
        : clampRate(safePrefs.qtvReviewEnRate, baseEnRate),
      jaRate: shared
        ? clampRate(shared.jaRate, baseJaRate)
        : clampRate(safePrefs.qtvReviewJaRate ?? safePrefs.speechRateJa, baseJaRate)
    };
  }

  function buildSharedVoicePrefsStoragePayload(voicePrefs, extraFields = {}) {
    const enVoice = String((voicePrefs && voicePrefs.enVoice) || "");
    const jaVoice = String((voicePrefs && voicePrefs.jaVoice) || "");
    const enRate = clampRate(voicePrefs && voicePrefs.enRate, 0.98);
    const jaRate = clampRate(voicePrefs && voicePrefs.jaRate, 0.98);
    return {
      ...extraFields,
      customVoiceEn: enVoice,
      customVoiceJa: jaVoice,
      speechRate: enRate,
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
  }

  function speakPreviewSample(side, voicePrefs) {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const isEn = side === "en";
    const utterance = new SpeechSynthesisUtterance(
      isEn ? VOICE_SAMPLE_TEXT_EN : VOICE_SAMPLE_TEXT_JA
    );
    utterance.lang = isEn ? "en-US" : "ja-JP";
    utterance.rate = isEn
      ? clampRate(voicePrefs && voicePrefs.enRate, 0.98)
      : clampRate(voicePrefs && voicePrefs.jaRate, 0.98);
    const customName = isEn ? (voicePrefs && voicePrefs.enVoice) : (voicePrefs && voicePrefs.jaVoice);
    const voice = pickVoice(utterance.lang, customName, { mode: "google-first" });
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }

  function applyTheme(theme, { toggleBtn = null, updateThemeMeta = true, onApplied = null } = {}) {
    const isLight = theme === "light";
    if (typeof document !== "undefined" && document.body) {
      document.body.classList.toggle("light-theme", isLight);
    }
    if (updateThemeMeta && typeof document !== "undefined") {
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute("content", isLight ? "#b3adaa" : "#0f172a");
      }
    }
    if (toggleBtn) {
      toggleBtn.textContent = isLight ? "ダークに切替" : "ライトに切替";
    }
    if (typeof onApplied === "function") {
      onApplied(isLight ? "light" : "dark");
    }
  }

  function initThemeSync({
    toggleBtn = typeof document !== "undefined" ? document.getElementById("themeToggleBtn") : null,
    updateThemeMeta = true,
    onApplied = null,
    onError = null
  } = {}) {
    const apply = (theme) => applyTheme(theme, { toggleBtn, updateThemeMeta, onApplied });

    readStorageKey(THEME_STORAGE_KEY, "light")
      .then((mode) => {
        apply(mode === "dark" ? "dark" : "light");
      })
      .catch((error) => {
        if (typeof onError === "function") onError("load", error);
      });

    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        const nextTheme = document.body.classList.contains("light-theme") ? "dark" : "light";
        apply(nextTheme);
        writeStorageKey(THEME_STORAGE_KEY, nextTheme).then((ok) => {
          if (!ok && typeof onError === "function") onError("save");
        });
      });
    }

    onStorageChanged((changes, areaName) => {
      if (areaName === "local" && changes[THEME_STORAGE_KEY]) {
        apply(changes[THEME_STORAGE_KEY].newValue === "light" ? "light" : "dark");
      }
    });
  }

  function initSharedSettingsModal({
    openMenuBtn = document.getElementById("openReviewMenuBtn"),
    backdrop = document.getElementById("reviewSettingsBackdrop"),
    closeMenuBtn = document.getElementById("closeReviewMenuBtn"),
    enVoiceSelect = document.getElementById("enVoiceSelect"),
    jaVoiceSelect = document.getElementById("jaVoiceSelect"),
    enRateRange = document.getElementById("enRateRange"),
    enRateValue = document.getElementById("enRateValue"),
    jaRateRange = document.getElementById("jaRateRange"),
    jaRateValue = document.getElementById("jaRateValue")
  } = {}) {
    if (!openMenuBtn || !backdrop) return;

    let voicePrefs = {
      enVoice: "",
      jaVoice: "",
      enRate: 0.98,
      jaRate: 0.98
    };
    let isSavingShared = false;
    let saveCounter = 0;

    function syncUI() {
      populateVoiceSelect(enVoiceSelect, "en", voicePrefs.enVoice);
      populateVoiceSelect(jaVoiceSelect, "ja", voicePrefs.jaVoice);
      if (enRateRange) enRateRange.value = String(voicePrefs.enRate);
      if (enRateValue) enRateValue.textContent = `${voicePrefs.enRate.toFixed(2)}x`;
      if (jaRateRange) jaRateRange.value = String(voicePrefs.jaRate);
      if (jaRateValue) jaRateValue.textContent = `${voicePrefs.jaRate.toFixed(2)}x`;
    }

    function loadPrefs() {
      const defaults = {
        customVoiceEn: "",
        customVoiceJa: "",
        speechRate: 0.98,
        qtvReviewEnVoice: "",
        qtvReviewJaVoice: "",
        qtvReviewEnRate: null,
        qtvReviewJaRate: null,
        [SHARED_VOICE_PREFS_KEY]: null
      };
      getStorage(defaults, { nullOnError: true }).then((prefs) => {
        if (!prefs) return;
        voicePrefs = resolveSharedVoicePrefs(prefs, { defaultEnRate: 0.98, defaultJaRate: 0.98 });
        syncUI();
      });
    }

    function savePrefs() {
      const payload = buildSharedVoicePrefsStoragePayload(voicePrefs);
      if (!hasChromeStorageLocal()) {
        setStorage(payload).catch(() => {});
        return;
      }
      saveCounter += 1;
      isSavingShared = true;
      setStorage(payload)
        .catch(() => {})
        .finally(() => {
          saveCounter -= 1;
          isSavingShared = saveCounter > 0;
        });
    }

    function openModal() {
      syncUI();
      backdrop.classList.add("is-open");
      if (closeMenuBtn) closeMenuBtn.focus();
    }

    function closeModal() {
      backdrop.classList.remove("is-open");
      openMenuBtn.focus();
    }

    openMenuBtn.addEventListener("click", openModal);
    if (closeMenuBtn) closeMenuBtn.addEventListener("click", closeModal);
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeModal();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && backdrop.classList.contains("is-open")) {
        event.preventDefault();
        closeModal();
      }
    });

    if (enVoiceSelect) {
      enVoiceSelect.addEventListener("change", () => {
        voicePrefs.enVoice = enVoiceSelect.value;
        savePrefs();
        speakPreviewSample("en", voicePrefs);
      });
    }
    if (jaVoiceSelect) {
      jaVoiceSelect.addEventListener("change", () => {
        voicePrefs.jaVoice = jaVoiceSelect.value;
        savePrefs();
        speakPreviewSample("ja", voicePrefs);
      });
    }
    if (enRateRange) {
      enableTouchThumbOnlyRange(enRateRange);
      enRateRange.addEventListener("input", () => {
        voicePrefs.enRate = clampRate(enRateRange.value);
        if (enRateValue) enRateValue.textContent = `${voicePrefs.enRate.toFixed(2)}x`;
        speakPreviewSample("en", voicePrefs);
      });
      enRateRange.addEventListener("change", savePrefs);
    }
    if (jaRateRange) {
      enableTouchThumbOnlyRange(jaRateRange);
      jaRateRange.addEventListener("input", () => {
        voicePrefs.jaRate = clampRate(jaRateRange.value);
        if (jaRateValue) jaRateValue.textContent = `${voicePrefs.jaRate.toFixed(2)}x`;
        speakPreviewSample("ja", voicePrefs);
      });
      jaRateRange.addEventListener("change", savePrefs);
    }

    onVoicesChanged(syncUI);

    onStorageChanged((changes, areaName) => {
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

    loadPrefs();
  }

  function sortByOrderList(items, orderedKeys, getKey = (x) => x) {
    const rankMap = new Map((orderedKeys || []).map((key, idx) => [getKey(key), idx]));
    return [...items].sort((a, b) => {
      const aRank = rankMap.has(a) ? rankMap.get(a) : Number.MAX_SAFE_INTEGER;
      const bRank = rankMap.has(b) ? rankMap.get(b) : Number.MAX_SAFE_INTEGER;
      return aRank - bRank;
    });
  }

  function makeNoChildTagKey(parentName) {
    return `${NO_CHILD_TAG_PREFIX}${parentName}`;
  }

  function parseNoChildTagKey(key) {
    const str = String(key || "");
    if (!str.startsWith(NO_CHILD_TAG_PREFIX)) return null;
    return str.slice(NO_CHILD_TAG_PREFIX.length).trim() || null;
  }

  function getParentNameFromTagKey(key) {
    const str = String(key || "").trim();
    if (!str || str === "__UNTAGGED__" || str === "__ALL__") return null;
    const noChildParent = parseNoChildTagKey(str);
    if (noChildParent) return noChildParent;
    const slashIdx = str.indexOf("/");
    return slashIdx > 0 ? str.slice(0, slashIdx).trim() || null : null;
  }

  function collectParentNamesForChildKeys(tagSet) {
    const parents = new Set();
    if (!tagSet) return parents;
    tagSet.forEach((key) => {
      const parentName = getParentNameFromTagKey(key);
      if (parentName) parents.add(parentName);
    });
    return parents;
  }

  function enableTouchThumbOnlyRange(rangeEl, { thumbSize = 20, hitRadius = 24 } = {}) {
    if (!rangeEl || rangeEl.dataset.touchThumbOnlyBound === "true") return;
    rangeEl.dataset.touchThumbOnlyBound = "true";

    let isLockedByTouch = false;
    let lockedValue = String(rangeEl.value);
    let unlockTimerId = null;

    const clearUnlockTimer = () => {
      if (unlockTimerId !== null) {
        window.clearTimeout(unlockTimerId);
        unlockTimerId = null;
      }
    };

    const isPointNearThumb = (clientX) => {
      const rect = rangeEl.getBoundingClientRect();
      if (!rect.width) return false;
      const min = Number.isFinite(Number(rangeEl.min)) ? Number(rangeEl.min) : 0;
      const max = Number.isFinite(Number(rangeEl.max)) ? Number(rangeEl.max) : 100;
      const val = Number.isFinite(Number(rangeEl.value)) ? Number(rangeEl.value) : min;
      const ratio = max > min ? (val - min) / (max - min) : 0;
      const usableWidth = Math.max(0, rect.width - thumbSize);
      const thumbCenterX = rect.left + thumbSize / 2 + ratio * usableWidth;
      return Math.abs(clientX - thumbCenterX) <= hitRadius;
    };

    const blockIfLocked = (event) => {
      if (!isLockedByTouch) return;
      rangeEl.value = lockedValue;
      event.stopImmediatePropagation();
      if (event.cancelable) event.preventDefault();
    };

    rangeEl.addEventListener(
      "touchstart",
      (event) => {
        clearUnlockTimer();
        if (!event.touches || event.touches.length !== 1) {
          isLockedByTouch = false;
          return;
        }
        const touch = event.touches[0];
        if (isPointNearThumb(touch.clientX)) {
          isLockedByTouch = false;
        } else {
          isLockedByTouch = true;
          lockedValue = String(rangeEl.value);
        }
      },
      { passive: true }
    );

    const scheduleUnlock = () => {
      if (!isLockedByTouch) return;
      clearUnlockTimer();
      unlockTimerId = window.setTimeout(() => {
        unlockTimerId = null;
        isLockedByTouch = false;
      }, 120);
    };

    rangeEl.addEventListener("touchend", scheduleUnlock, { passive: true });
    rangeEl.addEventListener("touchcancel", scheduleUnlock, { passive: true });
    rangeEl.addEventListener("input", blockIfLocked, { capture: true });
    rangeEl.addEventListener("change", blockIfLocked, { capture: true });
  }

  function splitMemoTextByLanguage(rawText) {
    const stripped = String(rawText || "")
      .replace(/==([^\r\n]+?)==/g, "$1")
      .trim();
    if (!stripped) return [];

    const segments = [];
    const hasLetterEn = (s) => /[A-Za-z]/.test(s);
    const hasCharJa = (s) => JAPANESE_CHAR_REGEX.test(s);
    const isJaChar = (ch) => /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3000-\u303F\uFF01-\uFF60\uFFE0-\uFFE6]/.test(ch);
    const isEnChar = (ch) => /[A-Za-z]/.test(ch);

    const pushSegment = (lang, text) => {
      const cleaned = String(text || "").trim();
      if (!cleaned) return;
      if (!hasLetterEn(cleaned) && !hasCharJa(cleaned)) return;
      if (segments.length > 0 && segments[segments.length - 1].lang === lang) {
        segments[segments.length - 1].text += (lang === "en-US" ? " " : "") + cleaned;
      } else {
        segments.push({ lang, text: cleaned });
      }
    };

    const lines = stripped.split(/\r?\n+/);
    lines.forEach((line) => {
      const trimmedLine = line.trim();
      if (!trimmedLine) return;

      let currentLang = null;
      let buffer = "";
      let pendingNeutral = "";

      for (let i = 0; i < trimmedLine.length; i += 1) {
        const ch = trimmedLine[i];
        let charLang = null;
        if (isJaChar(ch)) charLang = "ja-JP";
        else if (isEnChar(ch)) charLang = "en-US";

        if (!charLang) {
          if (currentLang) {
            pendingNeutral += ch;
          } else {
            buffer += ch;
          }
          continue;
        }

        if (!currentLang) {
          currentLang = charLang;
          buffer += ch;
          pendingNeutral = "";
        } else if (charLang === currentLang) {
          buffer += pendingNeutral + ch;
          pendingNeutral = "";
        } else {
          pushSegment(currentLang, buffer + pendingNeutral.replace(/[\s、。,.]+$/g, ""));
          currentLang = charLang;
          buffer = ch;
          pendingNeutral = "";
        }
      }

      if (currentLang) {
        pushSegment(currentLang, buffer + pendingNeutral);
      }
    });

    return segments;
  }

  function buildMemoSpeechSteps(rawText) {
    return splitMemoTextByLanguage(rawText).map((seg) => ({
      side: seg.lang === "en-US" ? "en" : "ja",
      lang: seg.lang,
      text: seg.text
    }));
  }

  function speakMixedText(
    rawText,
    voicePrefs,
    { cancel = true, voiceMode = "google-first", isCanceled = null, onDone = null } = {}
  ) {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      if (typeof onDone === "function") onDone(false);
      return;
    }
    const steps = buildMemoSpeechSteps(rawText);
    if (steps.length === 0) {
      if (typeof onDone === "function") onDone(false);
      return;
    }
    if (cancel) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }

    const safePrefs = voicePrefs && typeof voicePrefs === "object" ? voicePrefs : {};
    let idx = 0;

    const speakNext = () => {
      if (typeof isCanceled === "function" && isCanceled()) {
        return;
      }
      if (idx >= steps.length) {
        if (typeof onDone === "function") onDone(true);
        return;
      }
      const step = steps[idx];
      idx += 1;

      const isEn = step.side === "en";
      const utterance = new SpeechSynthesisUtterance(step.text);
      utterance.lang = step.lang;
      utterance.rate = isEn
        ? clampRate(safePrefs.enRate, 0.98)
        : clampRate(safePrefs.jaRate, 0.98);
      const customName = isEn ? safePrefs.enVoice : safePrefs.jaVoice;
      const voice = pickVoice(step.lang, customName, { mode: voiceMode });
      if (voice) utterance.voice = voice;

      let settled = false;
      const finishStep = () => {
        if (settled) return;
        settled = true;
        if (typeof isCanceled === "function" && isCanceled()) return;
        speakNext();
      };

      utterance.onend = finishStep;
      utterance.onerror = (event) => {
        const err = event && event.error;
        if (err === "interrupted" || err === "canceled") return;
        finishStep();
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch (_) {
        finishStep();
      }
    };

    speakNext();
  }

  window.QtvCommon = {
    SHARED_VOICE_PREFS_KEY,
    THEME_STORAGE_KEY,
    JAPANESE_CHAR_REGEX,
    VOICE_SAMPLE_TEXT_EN,
    VOICE_SAMPLE_TEXT_JA,
    NO_CHILD_TAG_PREFIX,
    isExtensionContextValid,
    hasChromeStorageLocal,
    hasLocalStorage,
    readLocalKey,
    writeLocalKey,
    readStorageKey,
    writeStorageKey,
    getStorage,
    setStorage,
    onStorageChanged,
    getExtensionPageUrl,
    navigateToPage,
    registerServiceWorker,
    hasJapaneseText,
    detectLanguage,
    clampRate,
    loadVoices,
    onVoicesChanged,
    scoreVoiceCandidate,
    pickVoice,
    populateVoiceSelect,
    resolveSharedVoicePrefs,
    buildSharedVoicePrefsStoragePayload,
    speakPreviewSample,
    splitMemoTextByLanguage,
    buildMemoSpeechSteps,
    speakMixedText,
    applyTheme,
    initThemeSync,
    initSharedSettingsModal,
    enableTouchThumbOnlyRange,
    sortByOrderList,
    makeNoChildTagKey,
    parseNoChildTagKey,
    getParentNameFromTagKey,
    collectParentNamesForChildKeys
  };
})();
