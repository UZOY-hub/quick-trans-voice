(() => {
  "use strict";

  const LISTENING_PREFS_KEY = "qtvListeningPrefs";
  const SHARED_VOICE_PREFS_KEY = "qtvSharedVoicePrefs";
  const UNTAGGED_KEY = "__UNTAGGED__";
  const NO_CHILD_TAG_PREFIX = "__NO_CHILD__:";
  const VOICE_SAMPLE_TEXT_EN = "Hello, this is a voice test.";
  const VOICE_SAMPLE_TEXT_JA = "こんにちは、これは音声テストです";

  const PLAYBACK_MODE_LABELS = {
    "en-ja": "英→日",
    "ja-en": "日→英",
    "en-only": "英語のみ",
    "ja-only": "日本語のみ"
  };

  const PLAYBACK_BLOCK_SIDES = {
    "en-ja": ["en", "ja"],
    "ja-en": ["ja", "en"],
    "en-only": ["en"],
    "ja-only": ["ja"]
  };

  const PLAYBACK_ORDER_MODES = ["off", "shuffle", "weak"];
  const PLAYBACK_ORDER_UI = {
    off: { icon: "➡️", title: "通常", ariaLabel: "出題順: 通常" },
    shuffle: { icon: "🔀", title: "シャッフル", ariaLabel: "出題順: シャッフル" },
    weak: { icon: "❓", title: "苦手優先", ariaLabel: "出題順: 苦手優先" }
  };

  const REPEAT_MODE_ORDER = ["all", "one", "off"];
  const REPEAT_MODE_UI = {
    all: { badge: "全", title: "全曲リピート", ariaLabel: "リピート: 全曲" },
    one: { badge: "1", title: "1曲リピート", ariaLabel: "リピート: 1曲" },
    off: { badge: "切", title: "リピート OFF", ariaLabel: "リピート: OFF" }
  };

  const STATUS_TEXT_BY_PLAYER_STATE = {
    playing: "待機中",
    paused: "一時停止中",
    completed: "再生完了",
    idle: "準備完了"
  };

  const dom = {
    openTagSheetBtn: document.getElementById("openTagSheetBtn"),
    openMenuBtn: document.getElementById("openMenuBtn"),
    activeScopeLabel: document.getElementById("activeScopeLabel"),
    modeTabButtons: Array.from(document.querySelectorAll(".mode-tab-btn")),
    phraseStage: document.getElementById("phraseStage"),
    trackProgressFill: document.getElementById("trackProgressFill"),
    progressTrack: document.getElementById("progressTrack"),
    trackPositionText: document.getElementById("trackPositionText"),
    playbackModeBadge: document.getElementById("playbackModeBadge"),
    shuffleBtn: document.getElementById("shuffleBtn"),
    firstBtn: document.getElementById("firstBtn"),
    prevBtn: document.getElementById("prevBtn"),
    playPauseBtn: document.getElementById("playPauseBtn"),
    nextBtn: document.getElementById("nextBtn"),
    lastBtn: document.getElementById("lastBtn"),
    repeatBtn: document.getElementById("repeatBtn"),
    repeatModeBadge: document.getElementById("repeatModeBadge"),
    tagSheetBackdrop: document.getElementById("tagSheetBackdrop"),
    closeTagSheetBtn: document.getElementById("closeTagSheetBtn"),
    tagValidationMsg: document.getElementById("tagValidationMsg"),
    settingsBackdrop: document.getElementById("settingsBackdrop"),
    closeMenuBtn: document.getElementById("closeMenuBtn"),
    selectAllTagsBtn: document.getElementById("selectAllTagsBtn"),
    clearTagsBtn: document.getElementById("clearTagsBtn"),
    tagChecklist: document.getElementById("tagChecklist"),
    tagMatchSummary: document.getElementById("tagMatchSummary"),
    applyTagsAndPlayBtn: document.getElementById("applyTagsAndPlayBtn"),
    enVoiceSelect: document.getElementById("enVoiceSelect"),
    jaVoiceSelect: document.getElementById("jaVoiceSelect"),
    enRateRange: document.getElementById("enRateRange"),
    enRateValue: document.getElementById("enRateValue"),
    jaRateRange: document.getElementById("jaRateRange"),
    jaRateValue: document.getElementById("jaRateValue"),
    pauseIntervalRange: document.getElementById("pauseIntervalRange"),
    pauseIntervalValue: document.getElementById("pauseIntervalValue"),
    navFavoritesBtn: document.getElementById("navFavoritesBtn"),
    navReviewBtn: document.getElementById("navReviewBtn"),
    navShortcutsSection: document.getElementById("navShortcutsSection"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    exportDataBtn: document.getElementById("exportDataBtn"),
    importDataBtn: document.getElementById("importDataBtn"),
    importDataFileInput: document.getElementById("importDataFileInput"),
    dataTransferStatus: document.getElementById("dataTransferStatus")
  };

  let cachedVoices = [];
  let allItems = [];
  let customTags = [];
  let parentTagOrder = [];
  let childTagOrder = {};
  let baseQueue = [];
  let playbackQueue = [];
  let currentIndex = 0;

  let playbackMode = "en-ja";
  let playbackOrderMode = "off";

  function normalizePlaybackOrderMode(mode, legacyShuffleEnabled = false) {
    if (PLAYBACK_ORDER_MODES.includes(mode)) return mode;
    return legacyShuffleEnabled ? "shuffle" : "off";
  }
  let repeatMode = "all"; // "all" | "one" | "off"
  let selectedTagKeys = new Set();
  let draftSelectedTagKeys = new Set();
  let expandedParentTags = new Set();

  let voicePrefs = {
    enVoice: "",
    jaVoice: "",
    enRate: 0.98,
    jaRate: 1.0,
    pauseMs: 700
  };
  let sharedVoicePrefsSaveCount = 0;
  let isSavingSharedVoicePrefs = false;

  let playerState = "idle"; // "idle" | "playing" | "paused" | "completed"
  let currentStepIndex = 0;
  let activeSpeakingSide = null; // null | "en" | "ja"
  let playbackToken = 0;
  let pauseTimerId = null;

  // --- Storage & Utility Helpers ---

  function hasChromeStorageLocal() {
    return typeof chrome !== "undefined" && Boolean(chrome.storage && chrome.storage.local);
  }

  function storageGetLocal(defaults) {
    if (!hasChromeStorageLocal()) {
      const result = {};
      Object.entries(defaults || {}).forEach(([key, fallbackValue]) => {
        try {
          const raw = typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
          result[key] = raw !== null ? JSON.parse(raw) : fallbackValue;
        } catch (_) {
          result[key] = fallbackValue;
        }
      });
      return Promise.resolve(result);
    }
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(defaults, (res) => {
          const error = chrome.runtime && chrome.runtime.lastError;
          resolve(error ? null : res);
        });
      } catch (_) {
        resolve(null);
      }
    });
  }

  function storageSetLocal(payload) {
    if (!hasChromeStorageLocal()) {
      try {
        if (typeof localStorage !== "undefined") {
          Object.entries(payload || {}).forEach(([key, value]) => {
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
          if (error) reject(new Error(error.message));
          else resolve();
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  function getExtensionPageUrl(filename) {
    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getURL) {
      return chrome.runtime.getURL(filename);
    }
    return filename;
  }

  function clampSpeechRate(rate, fallback = 0.98) {
    const num = Number(rate);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(2.0, Math.max(0.5, Math.round(num * 100) / 100));
  }

  function clampPauseMs(ms) {
    const num = Number(ms);
    if (!Number.isFinite(num)) return 700;
    return Math.min(3000, Math.max(0, Math.round(num / 100) * 100));
  }

  function shuffleArray(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  // --- Theme & Preferences ---

  function applyListeningTheme(theme) {
    const isLight = theme === "light";
    document.body.classList.toggle("light-theme", isLight);
    if (dom.themeToggleBtn) {
      dom.themeToggleBtn.textContent = isLight ? "ダークに切替" : "ライトに切替";
    }
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute("content", isLight ? "#b3adaa" : "#0f172a");
    }
  }

  function initThemeSync() {
    storageGetLocal({ themeMode: "dark" }).then((res) => {
      if (!res) return;
      applyListeningTheme(res.themeMode === "light" ? "light" : "dark");
    });
    if (hasChromeStorageLocal() && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === "local" && changes.themeMode) {
          applyListeningTheme(changes.themeMode.newValue === "light" ? "light" : "dark");
        }
      });
    }
  }

  async function loadExtensionVoiceDefaults() {
    const fallback = { customVoiceEn: "", customVoiceJa: "", speechRate: 0.98 };
    const res = await storageGetLocal(fallback);
    if (!res) return fallback;
    return {
      customVoiceEn: String(res.customVoiceEn || ""),
      customVoiceJa: String(res.customVoiceJa || ""),
      speechRate: clampSpeechRate(res.speechRate, 0.98)
    };
  }

  async function loadListeningPrefs(extDefaults) {
    const fallback = {
      playbackMode: "en-ja",
      playbackOrderMode: "off",
      repeatMode: "all",
      selectedTags: [],
      enVoice: extDefaults.customVoiceEn,
      jaVoice: extDefaults.customVoiceJa,
      enRate: extDefaults.speechRate,
      jaRate: 1.0,
      pauseMs: 700
    };
    const res = await storageGetLocal({ [LISTENING_PREFS_KEY]: null });
    const saved = res && res[LISTENING_PREFS_KEY];
    if (!saved) return fallback;

    return {
      playbackMode: PLAYBACK_MODE_LABELS[saved.playbackMode] ? saved.playbackMode : "en-ja",
      playbackOrderMode: normalizePlaybackOrderMode(
        saved.playbackOrderMode,
        Boolean(saved.shuffleEnabled)
      ),
      repeatMode: REPEAT_MODE_ORDER.includes(saved.repeatMode) ? saved.repeatMode : "all",
      selectedTags: Array.isArray(saved.selectedTags)
        ? saved.selectedTags.map((t) => String(t || "").trim()).filter(Boolean)
        : [],
      enVoice: typeof saved.enVoice === "string" ? saved.enVoice : extDefaults.customVoiceEn,
      jaVoice: typeof saved.jaVoice === "string" ? saved.jaVoice : extDefaults.customVoiceJa,
      enRate: clampSpeechRate(saved.enRate, extDefaults.speechRate),
      jaRate: clampSpeechRate(saved.jaRate, 1.0),
      pauseMs: clampPauseMs(saved.pauseMs)
    };
  }

  function saveListeningPrefs() {
    storageSetLocal({
      [LISTENING_PREFS_KEY]: {
        playbackMode,
        playbackOrderMode,
        repeatMode,
        selectedTags: Array.from(selectedTagKeys),
        enVoice: voicePrefs.enVoice,
        jaVoice: voicePrefs.jaVoice,
        enRate: voicePrefs.enRate,
        jaRate: voicePrefs.jaRate,
        pauseMs: voicePrefs.pauseMs
      }
    }).catch(() => {});
  }

  async function loadSharedVoicePrefs() {
    try {
      const res = await storageGetLocal({ [SHARED_VOICE_PREFS_KEY]: null });
      return res && res[SHARED_VOICE_PREFS_KEY];
    } catch (error) {
      console.error("Failed to load shared voice settings.", error);
      return null;
    }
  }

  async function saveSharedVoicePrefs() {
    sharedVoicePrefsSaveCount += 1;
    isSavingSharedVoicePrefs = true;
    try {
      await storageSetLocal({
        [SHARED_VOICE_PREFS_KEY]: {
          enVoice: voicePrefs.enVoice,
          jaVoice: voicePrefs.jaVoice,
          enRate: voicePrefs.enRate,
          jaRate: voicePrefs.jaRate,
          updatedAt: Date.now()
        }
      });
    } catch (error) {
      console.error("Failed to save shared voice settings.", error);
    } finally {
      sharedVoicePrefsSaveCount -= 1;
      isSavingSharedVoicePrefs = sharedVoicePrefsSaveCount > 0;
    }
  }

  // --- Speech Synthesis & Voice UI ---

  function loadVoices() {
    try {
      const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
      if (voices && voices.length > 0) {
        cachedVoices = voices;
      }
    } catch (_) {}
    return cachedVoices;
  }

  function scoreVoiceCandidate(voice) {
    const name = String(voice.name || "").toLowerCase();
    const lang = String(voice.lang || "").toLowerCase();
    let score = 0;
    if (name.includes("google")) score += 50;
    if (name.includes("natural") || name.includes("neural") || name.includes("online")) score += 40;
    if (name.includes("enhanced") || name.includes("premium")) score += 30;
    if (lang === "en-us" || lang === "ja-jp") score += 15;
    if (name.includes("espeak") || name.includes("festival")) score -= 50;
    return score;
  }

  function pickVoiceForLang(langPrefix, savedName) {
    const voices = loadVoices();
    if (!voices || voices.length === 0) return null;

    if (savedName) {
      const exact = voices.find((v) => v.name === savedName);
      if (exact) return exact;
    }

    const matched = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(langPrefix));
    if (matched.length === 0) return null;

    const ranked = matched
      .map((voice) => ({ voice, score: scoreVoiceCandidate(voice) }))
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
      .filter((v) => v.lang && v.lang.toLowerCase().startsWith(langPrefix))
      .forEach((v) => {
        const opt = document.createElement("option");
        opt.value = v.name;
        opt.textContent = `${v.name} (${v.lang})`;
        if (v.name === currentValue) opt.selected = true;
        selectEl.appendChild(opt);
      });

    if (currentValue && selectEl.value !== currentValue) {
      selectEl.value = "";
    }
  }

  function syncVoiceSettingsUI() {
    populateVoiceSelect(dom.enVoiceSelect, "en", voicePrefs.enVoice);
    populateVoiceSelect(dom.jaVoiceSelect, "ja", voicePrefs.jaVoice);
    if (dom.enRateRange) dom.enRateRange.value = String(voicePrefs.enRate);
    if (dom.enRateValue) dom.enRateValue.textContent = `${voicePrefs.enRate.toFixed(2)}x`;
    if (dom.jaRateRange) dom.jaRateRange.value = String(voicePrefs.jaRate);
    if (dom.jaRateValue) dom.jaRateValue.textContent = `${voicePrefs.jaRate.toFixed(2)}x`;
    if (dom.pauseIntervalRange) dom.pauseIntervalRange.value = String(voicePrefs.pauseMs);
    if (dom.pauseIntervalValue) dom.pauseIntervalValue.textContent = `${voicePrefs.pauseMs}ms`;
  }

  // --- Tag Hierarchy & Filtering ---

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
    if (!str || str === UNTAGGED_KEY) return null;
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

  function getItemChildNamesForParent(item, parentName) {
    const itemTags = Array.isArray(item.tags) ? item.tags : [];
    const childNames = [];
    itemTags.forEach((rawTag) => {
      const cleaned = String(rawTag || "").trim().replace(/^#+/, "");
      const slashIndex = cleaned.indexOf("/");
      if (!cleaned || slashIndex < 0) return;
      const tagParentName = cleaned.slice(0, slashIndex).trim();
      const childName = cleaned.slice(slashIndex + 1).trim();
      if (tagParentName === parentName && childName && !childNames.includes(childName)) {
        childNames.push(childName);
      }
    });
    return childNames;
  }

  function itemHasParentWithoutChild(item, parentName) {
    const itemTags = Array.isArray(item.tags) ? item.tags : [];
    const hasParent = itemTags.some((rawTag) => {
      const cleaned = String(rawTag || "").trim().replace(/^#+/, "");
      if (!cleaned) return false;
      const slashIndex = cleaned.indexOf("/");
      const tagParentName = slashIndex >= 0 ? cleaned.slice(0, slashIndex).trim() : cleaned;
      return tagParentName === parentName;
    });
    return hasParent && getItemChildNamesForParent(item, parentName).length === 0;
  }

  function sortByOrderList(items, orderedKeys, getKey = (x) => x) {
    const rankMap = new Map((orderedKeys || []).map((key, idx) => [getKey(key), idx]));
    return [...items].sort((a, b) => {
      const aRank = rankMap.has(a) ? rankMap.get(a) : Number.MAX_SAFE_INTEGER;
      const bRank = rankMap.has(b) ? rankMap.get(b) : Number.MAX_SAFE_INTEGER;
      return aRank - bRank;
    });
  }

  function buildTagTreeData() {
    const fromItems = allItems.flatMap((item) => (Array.isArray(item.tags) ? item.tags : []));
    const merged = Array.from(new Set([...customTags, ...fromItems]));
    const options = getHierarchicalTagOptions(merged, true);

    const parentSet = new Set();
    const childrenByParent = new Map();

    options.forEach((opt) => {
      const val = String(opt.value || "").trim();
      if (!val) return;
      if (!val.includes("/")) {
        parentSet.add(val);
        if (!childrenByParent.has(val)) childrenByParent.set(val, []);
        return;
      }
      const parentName = val.slice(0, val.indexOf("/")).trim();
      if (!parentName) return;
      parentSet.add(parentName);
      if (!childrenByParent.has(parentName)) childrenByParent.set(parentName, []);
      if (!childrenByParent.get(parentName).includes(val)) {
        childrenByParent.get(parentName).push(val);
      }
    });

    const parents = sortByOrderList(Array.from(parentSet), parentTagOrder);
    parents.forEach((parentName) => {
      const orderedChildren = Array.isArray(childTagOrder[parentName])
        ? childTagOrder[parentName]
        : [];
      childrenByParent.set(
        parentName,
        sortByOrderList(childrenByParent.get(parentName) || [], orderedChildren)
      );
    });

    return { parents, childrenByParent };
  }

  function getAllAvailableTagKeys() {
    const { parents, childrenByParent } = buildTagTreeData();
    const keys = [];
    parents.forEach((parentName) => {
      keys.push(parentName);
      const children = childrenByParent.get(parentName) || [];
      if (children.length === 0) return;
      keys.push(...children);
      const noChildKey = makeNoChildTagKey(parentName);
      if (getFilteredItemsByTagSet(new Set([noChildKey])).length > 0) {
        keys.push(noChildKey);
      }
    });
    return keys;
  }

  function itemMatchesTagSet(item, tagSet) {
    if (!tagSet || tagSet.size === 0) return true;
    const itemTags = Array.isArray(item.tags) ? item.tags : [];
    if (tagSet.has(UNTAGGED_KEY) && itemTags.length === 0) return true;

    for (const key of tagSet) {
      const noChildParent = parseNoChildTagKey(key);
      if (noChildParent && itemHasParentWithoutChild(item, noChildParent)) return true;
    }

    return itemTags.some((tag) => {
      if (tagSet.has(tag)) return true;
      // 子タグが付いていれば親タグでもヒットする（favorites.js と同じ階層判定）
      const slashIdx = tag.indexOf("/");
      return slashIdx >= 0 && tagSet.has(tag.slice(0, slashIdx));
    });
  }

  function getFilteredItemsByTagSet(tagSet) {
    return allItems.filter((item) => itemMatchesTagSet(item, tagSet));
  }

  function formatTagKeyForSummary(key) {
    if (key === UNTAGGED_KEY) return "タグ未設定";
    const noChildParent = parseNoChildTagKey(key);
    if (noChildParent) return `#${noChildParent}（子タグ未設定）`;
    return `#${key}`;
  }

  function isAllTagKeysSelected(tagSet) {
    if (!tagSet || tagSet.size === 0) return true;
    const allKeys = [...getAllAvailableTagKeys(), UNTAGGED_KEY];
    return allKeys.length > 0 && allKeys.every((key) => tagSet.has(key));
  }

  function getSelectedSingleParentTagName(tagSet) {
    if (!tagSet || tagSet.size === 0 || tagSet.has(UNTAGGED_KEY)) return null;
    const tokens = Array.from(tagSet);
    if (tokens.length === 1 && !tokens[0].includes("/") && !parseNoChildTagKey(tokens[0])) {
      return tokens[0];
    }
    const parentNames = new Set();
    for (const token of tokens) {
      const parentName =
        !token.includes("/") && !parseNoChildTagKey(token)
          ? token
          : getParentNameFromTagKey(token);
      if (!parentName) return null;
      parentNames.add(parentName);
      if (parentNames.size > 1) return null;
    }
    const [onlyParent] = Array.from(parentNames);
    if (!onlyParent) return null;
    const { childrenByParent } = buildTagTreeData();
    const childKeys = [...(childrenByParent.get(onlyParent) || [])];
    const noChildKey = makeNoChildTagKey(onlyParent);
    if (getFilteredItemsByTagSet(new Set([noChildKey])).length > 0) {
      childKeys.push(noChildKey);
    }
    const expectedSet = new Set([onlyParent, ...childKeys]);
    if (tokens.includes(onlyParent) && tokens.every((token) => expectedSet.has(token))) {
      return onlyParent;
    }
    return null;
  }

  function updateScopeSummaryLabel() {
    if (!dom.activeScopeLabel) return;
    if (selectedTagKeys.size === 0 || isAllTagKeysSelected(selectedTagKeys)) {
      dom.activeScopeLabel.textContent = `すべてのお気に入り（${baseQueue.length}件）`;
      return;
    }
    const singleParent = getSelectedSingleParentTagName(selectedTagKeys);
    if (singleParent) {
      dom.activeScopeLabel.textContent = `#${singleParent}（${baseQueue.length}件）`;
      return;
    }
    const names = Array.from(selectedTagKeys).map(formatTagKeyForSummary);
    const preview = names.length <= 2 ? names.join("・") : `${names[0]} ほか${names.length - 1}件`;
    dom.activeScopeLabel.textContent = `${preview}（${baseQueue.length}件）`;
  }

  // --- Queue & Transport UI ---

  function filterAndSortWeakItems(items) {
    const weakItems = typeof isWeakFavoriteItem === "function"
      ? items.filter((item) => isWeakFavoriteItem(item))
      : items.filter((item) => {
          const ef = item && item.srs && typeof item.srs.easeFactor === "number"
            ? item.srs.easeFactor
            : 2.5;
          return ef < 2.5;
        });
    return typeof compareFavoriteWeakness === "function"
      ? [...weakItems].sort(compareFavoriteWeakness)
      : weakItems;
  }

  function findItemIndexOrZero(items, targetId, resetToStart) {
    if (resetToStart || !targetId) return 0;
    const foundIndex = items.findIndex((item) => item.id === targetId);
    return foundIndex >= 0 ? foundIndex : 0;
  }

  function rebuildPlaybackQueue({ keepCurrentItem = true, resetToStart = false } = {}) {
    const prevItemId =
      keepCurrentItem && playbackQueue[currentIndex] ? playbackQueue[currentIndex].id : null;

    baseQueue = getFilteredItemsByTagSet(selectedTagKeys);
    if (baseQueue.length === 0) {
      playbackQueue = [];
      currentIndex = 0;
      currentStepIndex = 0;
      updateScopeSummaryLabel();
      return;
    }

    if (playbackOrderMode === "weak") {
      playbackQueue = filterAndSortWeakItems(baseQueue);
      currentIndex = findItemIndexOrZero(playbackQueue, prevItemId, resetToStart);
    } else if (playbackOrderMode === "shuffle") {
      const currentItem = !resetToStart && prevItemId
        ? baseQueue.find((item) => item.id === prevItemId)
        : null;
      playbackQueue = currentItem
        ? [currentItem, ...shuffleArray(baseQueue.filter((item) => item.id !== prevItemId))]
        : shuffleArray(baseQueue);
      currentIndex = 0;
    } else {
      playbackQueue = [...baseQueue];
      currentIndex = findItemIndexOrZero(playbackQueue, prevItemId, resetToStart);
    }

    updateScopeSummaryLabel();
  }

  function getUtteranceSteps(item) {
    const { enText, jaText } = getItemEnJa(item);
    const sides = PLAYBACK_BLOCK_SIDES[playbackMode] || [];
    const steps = [];
    sides.forEach((side) => {
      if (side === "en" && enText) steps.push({ side: "en", lang: "en-US", text: enText });
      if (side === "ja" && jaText) steps.push({ side: "ja", lang: "ja-JP", text: jaText });
    });
    return steps;
  }

  function clearPlaybackTimersAndSpeech() {
    playbackToken += 1;
    if (pauseTimerId !== null) {
      clearTimeout(pauseTimerId);
      pauseTimerId = null;
    }
    if (typeof window !== "undefined" && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }
  }

  function updateSpeakingHighlight() {
    const enBlock = document.getElementById("enLangBlock");
    const jaBlock = document.getElementById("jaLangBlock");
    if (enBlock) enBlock.classList.toggle("is-speaking", activeSpeakingSide === "en");
    if (jaBlock) jaBlock.classList.toggle("is-speaking", activeSpeakingSide === "ja");

    const statusPill = document.getElementById("playerStatusPill");
    if (!statusPill) return;

    statusPill.classList.toggle("is-playing", playerState === "playing" || activeSpeakingSide !== null);
    if (activeSpeakingSide === "en") {
      statusPill.textContent = "英語再生中";
    } else if (activeSpeakingSide === "ja") {
      statusPill.textContent = "日本語再生中";
    } else {
      statusPill.textContent = STATUS_TEXT_BY_PLAYER_STATE[playerState] || "準備完了";
    }
  }

  function syncTransportUI() {
    dom.modeTabButtons.forEach((btn) => {
      const isActive = btn.dataset.mode === playbackMode;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });

    if (dom.playbackModeBadge) {
      dom.playbackModeBadge.textContent = PLAYBACK_MODE_LABELS[playbackMode] || "英→日";
    }

    const hasItems = playbackQueue.length > 0;
    if (dom.trackPositionText) {
      dom.trackPositionText.textContent = hasItems
        ? `${currentIndex + 1} / ${playbackQueue.length}`
        : "0 / 0";
    }
    if (dom.trackProgressFill) {
      const ratio = hasItems ? ((currentIndex + 1) / playbackQueue.length) * 100 : 0;
      dom.trackProgressFill.style.width = `${ratio}%`;
    }

    if (dom.playPauseBtn) {
      const isPlaying = playerState === "playing";
      dom.playPauseBtn.textContent = isPlaying ? "⏸" : "▶";
      dom.playPauseBtn.title = isPlaying ? "一時停止" : "再生";
      dom.playPauseBtn.setAttribute("aria-label", isPlaying ? "一時停止" : "再生");
      dom.playPauseBtn.disabled = !hasItems;
    }

    if (dom.progressTrack) {
      dom.progressTrack.classList.toggle("is-disabled", !hasItems);
      dom.progressTrack.setAttribute("aria-valuemax", String(hasItems ? playbackQueue.length : 1));
      dom.progressTrack.setAttribute("aria-valuenow", String(hasItems ? currentIndex + 1 : 1));
    }

    [dom.firstBtn, dom.prevBtn, dom.nextBtn, dom.lastBtn].forEach((btn) => {
      if (btn) btn.disabled = !hasItems;
    });

    if (dom.shuffleBtn) {
      const isActiveMode = playbackOrderMode !== "off";
      const orderMeta = PLAYBACK_ORDER_UI[playbackOrderMode] || PLAYBACK_ORDER_UI.off;
      dom.shuffleBtn.classList.toggle("is-active", isActiveMode);
      dom.shuffleBtn.textContent = orderMeta.icon;
      dom.shuffleBtn.setAttribute("aria-label", orderMeta.ariaLabel);
      dom.shuffleBtn.title = orderMeta.title;
      dom.shuffleBtn.setAttribute("aria-pressed", String(isActiveMode));
    }

    if (dom.repeatBtn && dom.repeatModeBadge) {
      const repeatMeta = REPEAT_MODE_UI[repeatMode] || REPEAT_MODE_UI.all;
      dom.repeatBtn.classList.toggle("is-active", repeatMode !== "off");
      dom.repeatModeBadge.textContent = repeatMeta.badge;
      dom.repeatBtn.title = repeatMeta.title;
      dom.repeatBtn.setAttribute("aria-label", repeatMeta.ariaLabel);
    }
  }

  // --- Track Card Rendering ---

  function renderEmptyStage(message, buttonLabel, onClick) {
    const empty = document.createElement("div");
    empty.className = "empty-card";

    const msg = document.createElement("div");
    msg.textContent = message;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "primary-action-btn";
    btn.textContent = buttonLabel;
    btn.addEventListener("click", onClick);

    empty.appendChild(msg);
    empty.appendChild(btn);
    dom.phraseStage.appendChild(empty);
    syncTransportUI();
  }

  function createLangBlock(side, text, singleBtnLabel) {
    const block = document.createElement("div");
    block.id = side === "en" ? "enLangBlock" : "jaLangBlock";
    block.className = "lang-block" + (activeSpeakingSide === side ? " is-speaking" : "");

    const body = document.createElement("div");
    body.className = "lang-block-body";

    const label = document.createElement("div");
    label.className = "lang-block-label";
    label.textContent = side === "en" ? "ENGLISH" : "JAPANESE";

    const textEl = document.createElement("div");
    textEl.className = side === "en" ? "en-text" : "ja-text";
    textEl.textContent = text || "（未登録）";

    body.appendChild(label);
    body.appendChild(textEl);

    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "speak-single-btn";
    speakBtn.textContent = "🔊";
    speakBtn.title = singleBtnLabel;
    speakBtn.setAttribute("aria-label", singleBtnLabel);
    speakBtn.disabled = !text;
    speakBtn.addEventListener("click", () => speakSingleSide(side, text));

    block.appendChild(body);
    block.appendChild(speakBtn);
    return block;
  }

  function buildCardTagsRow(itemTags) {
    const tagsRow = document.createElement("div");
    tagsRow.className = "card-tags";

    const tagGroups = new Map();
    itemTags.forEach((rawTag) => {
      const tag = String(rawTag || "").trim();
      if (!tag) return;
      const slashIndex = tag.indexOf("/");
      const parentName = slashIndex >= 0 ? tag.slice(0, slashIndex).trim() : tag;
      const childName = slashIndex >= 0 ? tag.slice(slashIndex + 1).trim() : "";
      if (!parentName) return;

      if (!tagGroups.has(parentName)) tagGroups.set(parentName, { children: [] });
      if (childName) {
        const children = tagGroups.get(parentName).children;
        if (!children.includes(childName)) children.push(childName);
      }
    });

    const { parents: orderedParents, childrenByParent: orderedChildrenMap } = buildTagTreeData();
    const sortedParents = sortByOrderList(Array.from(tagGroups.keys()), orderedParents);

    sortedParents.forEach((parentName) => {
      const group = document.createElement("div");
      group.className = "card-tag-group";

      const parentPill = document.createElement("span");
      parentPill.className = "tag-pill is-parent-tag";
      parentPill.textContent = `#${parentName}`;
      group.appendChild(parentPill);

      const orderedChildKeys = orderedChildrenMap.get(parentName) || [];
      const sortedChildren = sortByOrderList(
        tagGroups.get(parentName).children,
        orderedChildKeys,
        (fullTag) => fullTag.slice(fullTag.indexOf("/") + 1)
      );

      sortedChildren.forEach((childName) => {
        const childPill = document.createElement("span");
        childPill.className = "tag-pill is-child-tag";
        childPill.textContent = `#${childName}`;
        group.appendChild(childPill);
      });

      tagsRow.appendChild(group);
    });

    return tagsRow;
  }

  function buildCardExtraSection(item) {
    const itemTags = Array.isArray(item.tags) ? item.tags : [];
    const memoText = String(item.memo || "").trim();
    const hasSource = Boolean(item.pageUrl || item.pageTitle);
    if (itemTags.length === 0 && !memoText && !hasSource) return null;

    const extra = document.createElement("div");
    extra.className = "card-extra";

    if (itemTags.length > 0) {
      extra.appendChild(buildCardTagsRow(itemTags));
    }

    if (memoText) {
      const memoEl = document.createElement("div");
      memoEl.className = "card-memo";
      appendHighlightedMemo(memoEl, "📝 ", memoText);
      extra.appendChild(memoEl);
    }

    if (hasSource) {
      const sourceEl = document.createElement("div");
      sourceEl.className = "card-source";
      if (item.pageUrl) {
        const link = document.createElement("a");
        link.href = item.pageUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = item.pageTitle || item.pageUrl;
        sourceEl.appendChild(link);
      } else {
        sourceEl.textContent = item.pageTitle;
      }
      extra.appendChild(sourceEl);
    }

    return extra;
  }

  function renderCurrentTrackCard() {
    if (!dom.phraseStage) return;
    dom.phraseStage.innerHTML = "";

    if (allItems.length === 0) {
      if (hasChromeStorageLocal()) {
        renderEmptyStage(
          "お気に入りがまだ登録されていません。翻訳ポップアップや一覧画面からフレーズを保存してください。",
          "お気に入り一覧を開く",
          () => {
            window.location.href = getExtensionPageUrl("favorites.html");
          }
        );
      } else {
        renderEmptyStage(
          "お気に入りがまだ登録されていません。PCのChrome拡張機能で書き出したJSONファイルを設定画面から読み込んでください。",
          "設定からJSONを読み込む",
          openSettingsSheet
        );
      }
      return;
    }

    if (playbackQueue.length === 0) {
      if (playbackOrderMode === "weak") {
        renderEmptyStage(
          "苦手な単語（easeFactor < 2.5）がありません。",
          "通常順に戻す",
          () => {
            playbackOrderMode = "off";
            saveListeningPrefs();
            rebuildPlaybackQueue({ keepCurrentItem: false, resetToStart: true });
            renderCurrentTrackCard();
          }
        );
      } else {
        renderEmptyStage(
          "選択中のタグに一致するお気に入りがありません。",
          "タグ選択を変更する",
          openTagSheet
        );
      }
      return;
    }

    if (currentIndex >= playbackQueue.length) {
      currentIndex = 0;
    }

    const item = playbackQueue[currentIndex];
    const { enText, jaText } = getItemEnJa(item);

    const card = document.createElement("article");
    card.className = "phrase-card";

    const statusRow = document.createElement("div");
    statusRow.className = "phrase-card-status-row";

    const statusPill = document.createElement("span");
    statusPill.id = "playerStatusPill";
    statusPill.className = "status-pill";

    const countInfo = document.createElement("span");
    countInfo.textContent = `${currentIndex + 1} / ${playbackQueue.length}`;

    statusRow.appendChild(statusPill);
    statusRow.appendChild(countInfo);

    const blocks = document.createElement("div");
    blocks.className = "phrase-blocks";
    const blockBySide = {
      en: () => createLangBlock("en", enText, "英語を単発再生"),
      ja: () => createLangBlock("ja", jaText, "日本語を単発再生")
    };
    (PLAYBACK_BLOCK_SIDES[playbackMode] || []).forEach((side) => {
      blocks.appendChild(blockBySide[side]());
    });

    card.appendChild(statusRow);
    card.appendChild(blocks);

    const extraSection = buildCardExtraSection(item);
    if (extraSection) card.appendChild(extraSection);

    dom.phraseStage.appendChild(card);
    updateSpeakingHighlight();
    syncTransportUI();
  }

  // --- Playback Engine ---

  function speakUtteranceStep(side, lang, text, token, onDone) {
    if (typeof window === "undefined" || !window.speechSynthesis || !text) {
      onDone(false);
      return;
    }

    const isEn = side === "en";
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    utter.rate = isEn ? voicePrefs.enRate : voicePrefs.jaRate;

    const voice = pickVoiceForLang(isEn ? "en" : "ja", isEn ? voicePrefs.enVoice : voicePrefs.jaVoice);
    if (voice) utter.voice = voice;

    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      if (token !== playbackToken) return;
      activeSpeakingSide = null;
      updateSpeakingHighlight();
      onDone(ok);
    };

    utter.onend = () => finish(true);
    utter.onerror = (event) => {
      const err = event && event.error;
      if (err === "interrupted" || err === "canceled") return;
      finish(false);
    };

    activeSpeakingSide = side;
    updateSpeakingHighlight();

    try {
      window.speechSynthesis.speak(utter);
    } catch (_) {
      finish(false);
    }
  }

  function speakListeningPreviewSample(side) {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    clearPlaybackTimersAndSpeech();

    const isEn = side === "en";
    const utterance = new SpeechSynthesisUtterance(
      isEn ? VOICE_SAMPLE_TEXT_EN : VOICE_SAMPLE_TEXT_JA
    );
    utterance.lang = isEn ? "en-US" : "ja-JP";
    utterance.rate = isEn ? voicePrefs.enRate : voicePrefs.jaRate;

    const voice = pickVoiceForLang(isEn ? "en" : "ja", isEn ? voicePrefs.enVoice : voicePrefs.jaVoice);
    if (voice) utterance.voice = voice;

    try {
      window.speechSynthesis.speak(utterance);
    } catch (_) {}
  }

  function speakSingleSide(side, text) {
    if (!text) return;
    clearPlaybackTimersAndSpeech();
    if (playerState === "playing") playerState = "paused";
    activeSpeakingSide = null;
    syncTransportUI();

    const token = playbackToken;
    const lang = side === "en" ? "en-US" : "ja-JP";
    speakUtteranceStep(side, lang, text, token, () => {
      if (token !== playbackToken) return;
      activeSpeakingSide = null;
      updateSpeakingHighlight();
    });
  }

  function scheduleNextAction(token, fn) {
    if (token !== playbackToken) return;
    if (voicePrefs.pauseMs <= 0) {
      fn();
      return;
    }
    pauseTimerId = setTimeout(() => {
      pauseTimerId = null;
      if (token !== playbackToken) return;
      fn();
    }, voicePrefs.pauseMs);
  }

  function advanceAfterTrackCompleted(token) {
    if (token !== playbackToken || playerState !== "playing") return;

    if (repeatMode === "one") {
      currentStepIndex = 0;
      renderCurrentTrackCard();
      runPlaybackStep(token);
      return;
    }

    if (currentIndex + 1 < playbackQueue.length) {
      currentIndex += 1;
      currentStepIndex = 0;
      renderCurrentTrackCard();
      runPlaybackStep(token);
      return;
    }

    if (repeatMode === "all" && playbackQueue.length > 0) {
      if (playbackOrderMode === "shuffle" && playbackQueue.length > 1) {
        const lastId = playbackQueue[playbackQueue.length - 1].id;
        const reshuffled = shuffleArray(baseQueue);
        if (reshuffled[0].id === lastId) {
          const swapIdx = Math.floor(Math.random() * (reshuffled.length - 1)) + 1;
          [reshuffled[0], reshuffled[swapIdx]] = [reshuffled[swapIdx], reshuffled[0]];
        }
        playbackQueue = reshuffled;
      }
      currentIndex = 0;
      currentStepIndex = 0;
      renderCurrentTrackCard();
      runPlaybackStep(token);
      return;
    }

    playerState = "completed";
    currentStepIndex = 0;
    activeSpeakingSide = null;
    updateSpeakingHighlight();
    syncTransportUI();
  }

  function runPlaybackStep(token) {
    if (token !== playbackToken || playerState !== "playing") return;
    if (playbackQueue.length === 0 || currentIndex >= playbackQueue.length) {
      playerState = "idle";
      activeSpeakingSide = null;
      syncTransportUI();
      return;
    }

    const steps = getUtteranceSteps(playbackQueue[currentIndex]);
    if (steps.length === 0 || currentStepIndex >= steps.length) {
      scheduleNextAction(token, () => advanceAfterTrackCompleted(token));
      return;
    }

    const step = steps[currentStepIndex];
    speakUtteranceStep(step.side, step.lang, step.text, token, (ok) => {
      if (token !== playbackToken || playerState !== "playing") return;
      if (!ok) {
        playerState = "paused";
        activeSpeakingSide = null;
        updateSpeakingHighlight();
        syncTransportUI();
        return;
      }

      if (currentStepIndex + 1 < steps.length) {
        currentStepIndex += 1;
        scheduleNextAction(token, () => runPlaybackStep(token));
      } else {
        scheduleNextAction(token, () => advanceAfterTrackCompleted(token));
      }
    });
  }

  function startContinuousPlayback({ fromStepZero = false } = {}) {
    if (playbackQueue.length === 0) return;
    clearPlaybackTimersAndSpeech();
    if (fromStepZero || playerState === "completed") {
      currentStepIndex = 0;
    }
    playerState = "playing";
    activeSpeakingSide = null;
    renderCurrentTrackCard();
    runPlaybackStep(playbackToken);
  }

  function pauseContinuousPlayback() {
    clearPlaybackTimersAndSpeech();
    playerState = "paused";
    activeSpeakingSide = null;
    updateSpeakingHighlight();
    syncTransportUI();
  }

  function jumpToTrack(nextIndex) {
    if (playbackQueue.length === 0) return;
    const wasPlaying = playerState === "playing";
    clearPlaybackTimersAndSpeech();
    currentIndex = nextIndex;
    currentStepIndex = 0;
    activeSpeakingSide = null;

    if (wasPlaying) {
      startContinuousPlayback({ fromStepZero: true });
      return;
    }
    if (playerState === "completed") playerState = "idle";
    renderCurrentTrackCard();
  }

  function handleFirstTrack() {
    if (playbackQueue.length === 0) return;
    jumpToTrack(0);
  }

  function handleLastTrack() {
    if (playbackQueue.length === 0) return;
    jumpToTrack(playbackQueue.length - 1);
  }

  let isTouchScrubbing = false;
  let scrubPointerId = null;
  let scrubPreviewIndex = 0;
  let suppressNextProgressClick = false;
  let stageTouchStartX = null;
  let stageTouchStartY = null;

  function getTrackIndexFromClientX(clientX) {
    if (!dom.progressTrack || playbackQueue.length === 0) return null;
    const rect = dom.progressTrack.getBoundingClientRect();
    if (!rect.width) return null;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.min(
      playbackQueue.length - 1,
      Math.floor(ratio * playbackQueue.length)
    );
  }

  function previewProgressAtIndex(index) {
    if (playbackQueue.length === 0) return;
    if (dom.trackProgressFill) {
      dom.trackProgressFill.style.width = `${((index + 1) / playbackQueue.length) * 100}%`;
    }
    if (dom.trackPositionText) {
      dom.trackPositionText.textContent = `${index + 1} / ${playbackQueue.length}`;
    }
    if (dom.progressTrack) {
      dom.progressTrack.setAttribute("aria-valuenow", String(index + 1));
    }
  }

  function handleProgressTrackClick(event) {
    if (suppressNextProgressClick) {
      suppressNextProgressClick = false;
      return;
    }
    const targetIndex = getTrackIndexFromClientX(event.clientX);
    if (targetIndex !== null && targetIndex !== currentIndex) {
      jumpToTrack(targetIndex);
    }
  }

  function handleProgressPointerDown(event) {
    if (event.pointerType !== "touch" || !dom.progressTrack || playbackQueue.length === 0) {
      return;
    }
    const targetIndex = getTrackIndexFromClientX(event.clientX);
    if (targetIndex === null) return;
    isTouchScrubbing = true;
    scrubPointerId = event.pointerId;
    scrubPreviewIndex = targetIndex;
    try {
      dom.progressTrack.setPointerCapture(event.pointerId);
    } catch (_) {}
    previewProgressAtIndex(targetIndex);
  }

  function handleProgressPointerMove(event) {
    if (!isTouchScrubbing || event.pointerId !== scrubPointerId) return;
    const targetIndex = getTrackIndexFromClientX(event.clientX);
    if (targetIndex === null || targetIndex === scrubPreviewIndex) return;
    scrubPreviewIndex = targetIndex;
    previewProgressAtIndex(targetIndex);
  }

  function finishProgressTouchScrub(event, commit) {
    if (!isTouchScrubbing || event.pointerId !== scrubPointerId) return;
    const finalIndex = scrubPreviewIndex;
    isTouchScrubbing = false;
    scrubPointerId = null;
    suppressNextProgressClick = true;
    setTimeout(() => {
      suppressNextProgressClick = false;
    }, 300);
    if (dom.progressTrack) {
      try {
        dom.progressTrack.releasePointerCapture(event.pointerId);
      } catch (_) {}
    }
    if (commit && finalIndex !== currentIndex) {
      jumpToTrack(finalIndex);
    } else {
      previewProgressAtIndex(currentIndex);
    }
  }

  function handleProgressPointerUp(event) {
    finishProgressTouchScrub(event, true);
  }

  function handleProgressPointerCancel(event) {
    finishProgressTouchScrub(event, false);
  }

  function handleStageTouchStart(event) {
    if (!event.touches || event.touches.length !== 1 || playbackQueue.length === 0) {
      stageTouchStartX = null;
      stageTouchStartY = null;
      return;
    }
    if (
      event.target &&
      typeof event.target.closest === "function" &&
      event.target.closest("button, a, input, select, textarea")
    ) {
      stageTouchStartX = null;
      stageTouchStartY = null;
      return;
    }
    stageTouchStartX = event.touches[0].clientX;
    stageTouchStartY = event.touches[0].clientY;
  }

  function handleStageTouchEnd(event) {
    if (
      stageTouchStartX === null ||
      stageTouchStartY === null ||
      !event.changedTouches ||
      event.changedTouches.length !== 1
    ) {
      stageTouchStartX = null;
      stageTouchStartY = null;
      return;
    }
    const dx = event.changedTouches[0].clientX - stageTouchStartX;
    const dy = event.changedTouches[0].clientY - stageTouchStartY;
    stageTouchStartX = null;
    stageTouchStartY = null;

    if (Math.abs(dx) < 50 || Math.abs(dx) <= Math.abs(dy) * 1.4) return;
    if (dx < 0) {
      if (currentIndex + 1 < playbackQueue.length) {
        jumpToTrack(currentIndex + 1);
      }
    } else if (currentIndex > 0) {
      jumpToTrack(currentIndex - 1);
    }
  }

  function handleStageTouchCancel() {
    stageTouchStartX = null;
    stageTouchStartY = null;
  }

  function handlePrevTrack() {
    if (playbackQueue.length === 0) return;
    if (currentIndex > 0) jumpToTrack(currentIndex - 1);
    else if (repeatMode === "all") jumpToTrack(playbackQueue.length - 1);
    else jumpToTrack(0);
  }

  function handleNextTrack() {
    if (playbackQueue.length === 0) return;
    if (currentIndex + 1 < playbackQueue.length) jumpToTrack(currentIndex + 1);
    else if (repeatMode === "all") jumpToTrack(0);
  }

  function setPlaybackMode(nextMode) {
    if (!PLAYBACK_MODE_LABELS[nextMode] || playbackMode === nextMode) return;
    const wasPlaying = playerState === "playing";
    clearPlaybackTimersAndSpeech();
    playbackMode = nextMode;
    currentStepIndex = 0;
    activeSpeakingSide = null;
    saveListeningPrefs();

    if (wasPlaying) startContinuousPlayback({ fromStepZero: true });
    else renderCurrentTrackCard();
  }

  function cyclePlaybackOrderMode() {
    const idx = PLAYBACK_ORDER_MODES.indexOf(playbackOrderMode);
    playbackOrderMode = PLAYBACK_ORDER_MODES[(idx + 1) % PLAYBACK_ORDER_MODES.length];
    saveListeningPrefs();
    const wasPlaying = playerState === "playing";
    clearPlaybackTimersAndSpeech();
    rebuildPlaybackQueue({
      keepCurrentItem: playbackOrderMode !== "weak",
      resetToStart: playbackOrderMode === "weak"
    });
    if (playbackQueue.length === 0) {
      playerState = "idle";
      renderCurrentTrackCard();
    } else if (wasPlaying) {
      startContinuousPlayback({ fromStepZero: true });
    } else {
      renderCurrentTrackCard();
    }
  }

  function cycleRepeatMode() {
    const idx = REPEAT_MODE_ORDER.indexOf(repeatMode);
    repeatMode = REPEAT_MODE_ORDER[(idx + 1) % REPEAT_MODE_ORDER.length];
    saveListeningPrefs();
    syncTransportUI();
  }

  // --- Tag & Settings Modals ---

  function setTagValidationMessage(msg = "") {
    if (dom.tagValidationMsg) dom.tagValidationMsg.textContent = msg;
  }

  function updateDraftTagSummary() {
    if (!dom.tagMatchSummary) return;
    if (draftSelectedTagKeys.size === 0) {
      dom.tagMatchSummary.textContent = "未選択（0タグ）";
      return;
    }
    const matchedCount = getFilteredItemsByTagSet(draftSelectedTagKeys).length;
    dom.tagMatchSummary.textContent = `${matchedCount}件（${draftSelectedTagKeys.size}タグ）`;
  }

  function expandParentsForDraftKeys() {
    collectParentNamesForChildKeys(draftSelectedTagKeys).forEach((parentName) => {
      expandedParentTags.add(parentName);
    });
  }

  function createTagCheckboxRow(key, labelText, count, isChild, onToggle) {
    const label = document.createElement("label");
    label.className = "tag-check-item" + (isChild ? " is-child" : "");

    const left = document.createElement("span");
    left.className = "tag-check-left";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = draftSelectedTagKeys.has(key);
    checkbox.addEventListener("change", () => {
      onToggle(checkbox.checked, checkbox);
      setTagValidationMessage("");
      updateDraftTagSummary();
    });

    const text = document.createElement("span");
    text.textContent = labelText;

    const countSpan = document.createElement("span");
    countSpan.className = "tag-check-count";
    countSpan.textContent = `${count}件`;

    left.appendChild(checkbox);
    left.appendChild(text);
    label.appendChild(left);
    label.appendChild(countSpan);
    return { label, checkbox };
  }

  function createChildToggleHandler(targetKey, parentKey) {
    return (checked) => {
      if (checked) {
        draftSelectedTagKeys.add(targetKey);
      } else {
        draftSelectedTagKeys.delete(targetKey);
        draftSelectedTagKeys.delete(parentKey);
      }
      expandParentsForDraftKeys();
      renderTagChecklist();
    };
  }

  function buildParentTagGroupElement(parentKey, childKeys) {
    const hasChildren = childKeys.length > 0;
    const noChildKey = makeNoChildTagKey(parentKey);
    const noChildCount = hasChildren
      ? getFilteredItemsByTagSet(new Set([noChildKey])).length
      : 0;
    const showNoChildRow = hasChildren && noChildCount > 0;
    const isExpanded = hasChildren && expandedParentTags.has(parentKey);

    const container = document.createElement("div");
    const row = document.createElement("div");
    row.className = "tag-parent-row";

    const parentCount = getFilteredItemsByTagSet(new Set([parentKey])).length;
    const { label: parentLabel } = createTagCheckboxRow(
      parentKey,
      `#${parentKey}`,
      parentCount,
      false,
      (checked) => {
        if (checked) {
          draftSelectedTagKeys.add(parentKey);
          childKeys.forEach((childKey) => draftSelectedTagKeys.add(childKey));
          if (showNoChildRow) draftSelectedTagKeys.add(noChildKey);
        } else {
          draftSelectedTagKeys.delete(parentKey);
          childKeys.forEach((childKey) => draftSelectedTagKeys.delete(childKey));
          draftSelectedTagKeys.delete(noChildKey);
        }
        expandParentsForDraftKeys();
        renderTagChecklist();
      }
    );
    row.appendChild(parentLabel);

    let childrenGroup = null;
    if (hasChildren) {
      const expandBtn = document.createElement("button");
      expandBtn.type = "button";
      expandBtn.className = "tag-expand-btn";

      childrenGroup = document.createElement("div");
      const syncExpandUI = (expanded) => {
        expandBtn.textContent = expanded ? "▽" : "△";
        expandBtn.setAttribute("aria-expanded", String(expanded));
        expandBtn.setAttribute("aria-label", `${parentKey}の子タグを${expanded ? "閉じる" : "開く"}`);
        childrenGroup.className = "tag-children-group" + (expanded ? " is-expanded" : "");
      };
      syncExpandUI(isExpanded);

      expandBtn.addEventListener("click", () => {
        const nextExpanded = !expandedParentTags.has(parentKey);
        if (nextExpanded) expandedParentTags.add(parentKey);
        else expandedParentTags.delete(parentKey);
        syncExpandUI(nextExpanded);
      });

      childKeys.forEach((childKey) => {
        const childLabelText = `└ #${childKey.slice(childKey.indexOf("/") + 1)}`;
        const childCount = getFilteredItemsByTagSet(new Set([childKey])).length;
        const { label: childLabel } = createTagCheckboxRow(
          childKey,
          childLabelText,
          childCount,
          true,
          createChildToggleHandler(childKey, parentKey)
        );
        childrenGroup.appendChild(childLabel);
      });

      if (showNoChildRow) {
        const { label: noChildLabel } = createTagCheckboxRow(
          noChildKey,
          "└ 未設定",
          noChildCount,
          true,
          createChildToggleHandler(noChildKey, parentKey)
        );
        childrenGroup.appendChild(noChildLabel);
      }

      row.appendChild(expandBtn);
    }

    container.appendChild(row);
    if (childrenGroup) container.appendChild(childrenGroup);
    return container;
  }

  function renderTagChecklist() {
    if (!dom.tagChecklist) return;
    dom.tagChecklist.innerHTML = "";

    const { parents, childrenByParent } = buildTagTreeData();
    parents.forEach((parentKey) => {
      const groupEl = buildParentTagGroupElement(parentKey, childrenByParent.get(parentKey) || []);
      dom.tagChecklist.appendChild(groupEl);
    });

    const untaggedCount = getFilteredItemsByTagSet(new Set([UNTAGGED_KEY])).length;
    const { label: untaggedLabel } = createTagCheckboxRow(
      UNTAGGED_KEY,
      "タグ未設定",
      untaggedCount,
      false,
      (checked) => {
        if (checked) draftSelectedTagKeys.add(UNTAGGED_KEY);
        else draftSelectedTagKeys.delete(UNTAGGED_KEY);
      }
    );
    dom.tagChecklist.appendChild(untaggedLabel);
    updateDraftTagSummary();
  }

  function openTagSheet() {
    draftSelectedTagKeys = new Set(selectedTagKeys);
    expandedParentTags = collectParentNamesForChildKeys(draftSelectedTagKeys);
    setTagValidationMessage("");
    renderTagChecklist();
    if (dom.tagSheetBackdrop) dom.tagSheetBackdrop.classList.add("is-open");
  }

  function closeTagSheet() {
    setTagValidationMessage("");
    if (dom.tagSheetBackdrop) dom.tagSheetBackdrop.classList.remove("is-open");
  }

  function openSettingsSheet() {
    syncVoiceSettingsUI();
    if (dom.settingsBackdrop) dom.settingsBackdrop.classList.add("is-open");
  }

  function closeSettingsSheet() {
    if (dom.settingsBackdrop) dom.settingsBackdrop.classList.remove("is-open");
  }

  // --- Event Wiring & Initialization ---

  function bindSheetControls(openBtn, closeBtn, backdrop, openFn, closeFn) {
    if (openBtn) openBtn.addEventListener("click", openFn);
    if (closeBtn) closeBtn.addEventListener("click", closeFn);
    if (backdrop) {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeFn();
      });
    }
  }

  function bindVoiceRateControl(rangeEl, valueEl, side, fallback) {
    if (!rangeEl) return;
    const rateKey = side === "en" ? "enRate" : "jaRate";
    const applyValue = () => {
      voicePrefs[rateKey] = clampSpeechRate(rangeEl.value, fallback);
      if (valueEl) valueEl.textContent = `${voicePrefs[rateKey].toFixed(2)}x`;
    };
    rangeEl.addEventListener("input", () => {
      applyValue();
      speakListeningPreviewSample(side);
    });
    rangeEl.addEventListener("change", () => {
      applyValue();
      saveListeningPrefs();
      saveSharedVoicePrefs();
    });
  }

  function bindVoiceSelectControl(selectEl, side) {
    if (!selectEl) return;
    const prefKey = side === "en" ? "enVoice" : "jaVoice";
    selectEl.addEventListener("change", () => {
      voicePrefs[prefKey] = selectEl.value;
      saveListeningPrefs();
      saveSharedVoicePrefs();
      speakListeningPreviewSample(side);
    });
  }

  function bindNavButton(btn, pageFilename) {
    if (!btn) return;
    btn.addEventListener("click", () => {
      clearPlaybackTimersAndSpeech();
      window.location.href = getExtensionPageUrl(pageFilename);
    });
  }

  function isSheetOpen(backdrop) {
    return Boolean(backdrop && backdrop.classList.contains("is-open"));
  }

  function handleDocumentKeydown(e) {
    if (isSheetOpen(dom.settingsBackdrop)) {
      if (e.key === "Escape") closeSettingsSheet();
      return;
    }
    if (isSheetOpen(dom.tagSheetBackdrop)) {
      if (e.key === "Escape") closeTagSheet();
      return;
    }
    if (e.target && ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;

    if (e.code === "Space") {
      e.preventDefault();
      if (playerState === "playing") pauseContinuousPlayback();
      else startContinuousPlayback();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (e.metaKey) handleFirstTrack();
      else handlePrevTrack();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (e.metaKey) handleLastTrack();
      else handleNextTrack();
    }
  }

  function setDataTransferStatus(message, isError = false) {
    if (!dom.dataTransferStatus) return;
    dom.dataTransferStatus.textContent = message || "";
    dom.dataTransferStatus.classList.toggle("is-error", Boolean(isError));
  }

  async function handleExportDataJson() {
    try {
      const defaults = {
        [FAVORITES_STORAGE_KEY]: [],
        [CUSTOM_TAGS_STORAGE_KEY]: [],
        [PARENT_TAG_ORDER_STORAGE_KEY]: [],
        [CHILD_TAG_ORDER_STORAGE_KEY]: {},
        [LISTENING_PREFS_KEY]: null,
        [SHARED_VOICE_PREFS_KEY]: null,
        themeMode: document.body.classList.contains("light-theme") ? "light" : "dark"
      };
      const data = await storageGetLocal(defaults);
      const exportPayload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        data: data || defaults
      };
      const json = JSON.stringify(exportPayload, null, 2);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `quick-trans-listening-backup-${stamp}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      const favCount = Array.isArray(exportPayload.data[FAVORITES_STORAGE_KEY])
        ? exportPayload.data[FAVORITES_STORAGE_KEY].length
        : 0;
      setDataTransferStatus(`JSONを書き出しました（お気に入り ${favCount}件）`);
    } catch (_) {
      setDataTransferStatus("JSONの書き出しに失敗しました。", true);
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
        setDataTransferStatus("読み込めるお気に入りデータが見つかりませんでした。", true);
        return;
      }

      await storageSetLocal(updates);
      if (updates.themeMode) {
        applyListeningTheme(updates.themeMode);
      }

      clearPlaybackTimersAndSpeech();
      playerState = "idle";
      activeSpeakingSide = null;
      await loadHierarchyData();
      const validTagKeys = new Set([...getAllAvailableTagKeys(), UNTAGGED_KEY]);
      selectedTagKeys = new Set(Array.from(selectedTagKeys).filter((k) => validTagKeys.has(k)));
      draftSelectedTagKeys = new Set(selectedTagKeys);
      rebuildPlaybackQueue({ keepCurrentItem: false, resetToStart: true });
      renderCurrentTrackCard();

      const importedCount = Array.isArray(updates[FAVORITES_STORAGE_KEY])
        ? updates[FAVORITES_STORAGE_KEY].length
        : allItems.length;
      setDataTransferStatus(`読み込み完了（お気に入り ${importedCount}件）`);
    } catch (_) {
      setDataTransferStatus("JSONの読み込みに失敗しました。ファイル形式を確認してください。", true);
    }
  }

  function wireEvents() {
    bindSheetControls(dom.openTagSheetBtn, dom.closeTagSheetBtn, dom.tagSheetBackdrop, openTagSheet, closeTagSheet);
    bindSheetControls(dom.openMenuBtn, dom.closeMenuBtn, dom.settingsBackdrop, openSettingsSheet, closeSettingsSheet);

    dom.modeTabButtons.forEach((btn) => {
      btn.addEventListener("click", () => setPlaybackMode(btn.dataset.mode));
    });

    if (dom.playPauseBtn) {
      dom.playPauseBtn.addEventListener("click", () => {
        if (playerState === "playing") pauseContinuousPlayback();
        else startContinuousPlayback();
      });
    }
    if (dom.firstBtn) dom.firstBtn.addEventListener("click", handleFirstTrack);
    if (dom.prevBtn) dom.prevBtn.addEventListener("click", handlePrevTrack);
    if (dom.nextBtn) dom.nextBtn.addEventListener("click", handleNextTrack);
    if (dom.lastBtn) dom.lastBtn.addEventListener("click", handleLastTrack);
    if (dom.progressTrack) {
      dom.progressTrack.addEventListener("click", handleProgressTrackClick);
      dom.progressTrack.addEventListener("pointerdown", handleProgressPointerDown);
      dom.progressTrack.addEventListener("pointermove", handleProgressPointerMove);
      dom.progressTrack.addEventListener("pointerup", handleProgressPointerUp);
      dom.progressTrack.addEventListener("pointercancel", handleProgressPointerCancel);
    }
    if (dom.phraseStage) {
      dom.phraseStage.addEventListener("touchstart", handleStageTouchStart, { passive: true });
      dom.phraseStage.addEventListener("touchend", handleStageTouchEnd, { passive: true });
      dom.phraseStage.addEventListener("touchcancel", handleStageTouchCancel, { passive: true });
    }
    if (dom.shuffleBtn) dom.shuffleBtn.addEventListener("click", cyclePlaybackOrderMode);
    if (dom.repeatBtn) dom.repeatBtn.addEventListener("click", cycleRepeatMode);

    if (dom.selectAllTagsBtn) {
      dom.selectAllTagsBtn.addEventListener("click", () => {
        draftSelectedTagKeys = new Set([...getAllAvailableTagKeys(), UNTAGGED_KEY]);
        expandedParentTags = collectParentNamesForChildKeys(draftSelectedTagKeys);
        setTagValidationMessage("");
        renderTagChecklist();
      });
    }
    if (dom.clearTagsBtn) {
      dom.clearTagsBtn.addEventListener("click", () => {
        draftSelectedTagKeys.clear();
        expandedParentTags.clear();
        setTagValidationMessage("");
        renderTagChecklist();
      });
    }
    if (dom.applyTagsAndPlayBtn) {
      dom.applyTagsAndPlayBtn.addEventListener("click", () => {
        if (draftSelectedTagKeys.size === 0) {
          setTagValidationMessage("タグを1つ以上選んでください");
          return;
        }
        setTagValidationMessage("");
        selectedTagKeys = new Set(draftSelectedTagKeys);
        saveListeningPrefs();
        closeTagSheet();
        clearPlaybackTimersAndSpeech();
        rebuildPlaybackQueue({ keepCurrentItem: false, resetToStart: true });
        currentStepIndex = 0;
        activeSpeakingSide = null;
        if (playbackQueue.length > 0) {
          startContinuousPlayback({ fromStepZero: true });
        } else {
          playerState = "idle";
          renderCurrentTrackCard();
        }
      });
    }

    bindVoiceSelectControl(dom.enVoiceSelect, "en");
    bindVoiceSelectControl(dom.jaVoiceSelect, "ja");
    bindVoiceRateControl(dom.enRateRange, dom.enRateValue, "en", 0.98);
    bindVoiceRateControl(dom.jaRateRange, dom.jaRateValue, "ja", 1.0);

    if (dom.pauseIntervalRange) {
      dom.pauseIntervalRange.addEventListener("input", () => {
        voicePrefs.pauseMs = clampPauseMs(dom.pauseIntervalRange.value);
        if (dom.pauseIntervalValue) dom.pauseIntervalValue.textContent = `${voicePrefs.pauseMs}ms`;
        saveListeningPrefs();
      });
    }

    if (hasChromeStorageLocal()) {
      bindNavButton(dom.navFavoritesBtn, "favorites.html");
      bindNavButton(dom.navReviewBtn, "review.html");
    } else {
      if (dom.navFavoritesBtn) dom.navFavoritesBtn.style.display = "none";
      if (dom.navReviewBtn) {
        dom.navReviewBtn.addEventListener("click", () => {
          window.location.href = "review.html";
        });
      }
      const navGrid = dom.navShortcutsSection?.querySelector(".shortcut-nav-grid");
      if (navGrid) navGrid.style.gridTemplateColumns = "1fr";
    }

    if (dom.themeToggleBtn) {
      dom.themeToggleBtn.addEventListener("click", () => {
        const nextTheme = document.body.classList.contains("light-theme") ? "dark" : "light";
        applyListeningTheme(nextTheme);
        storageSetLocal({ themeMode: nextTheme }).catch(() => {});
      });
    }

    if (dom.exportDataBtn) {
      dom.exportDataBtn.addEventListener("click", handleExportDataJson);
    }

    if (dom.importDataBtn && dom.importDataFileInput) {
      dom.importDataBtn.addEventListener("click", () => {
        dom.importDataFileInput.value = "";
        dom.importDataFileInput.click();
      });
      dom.importDataFileInput.addEventListener("change", handleImportDataFile);
    }

    document.addEventListener("keydown", handleDocumentKeydown);
    window.addEventListener("beforeunload", clearPlaybackTimersAndSpeech);
  }

  async function loadHierarchyData() {
    const [loadedItems, loadedTags, loadedParentOrder, loadedChildOrder] = await Promise.all([
      getFavorites(),
      getCustomTags(),
      typeof getParentTagOrder === "function" ? getParentTagOrder() : Promise.resolve([]),
      typeof getChildTagOrder === "function" ? getChildTagOrder() : Promise.resolve({})
    ]);
    allItems = Array.isArray(loadedItems) ? loadedItems : [];
    customTags = Array.isArray(loadedTags) ? loadedTags : [];
    parentTagOrder = Array.isArray(loadedParentOrder) ? loadedParentOrder : [];
    childTagOrder =
      loadedChildOrder && typeof loadedChildOrder === "object" ? loadedChildOrder : {};
  }

  async function handleStorageChange(changes, areaName) {
    if (areaName !== "local") return;

    const sharedPrefs = changes[SHARED_VOICE_PREFS_KEY] && changes[SHARED_VOICE_PREFS_KEY].newValue;
    if (sharedPrefs && typeof sharedPrefs === "object" && !isSavingSharedVoicePrefs) {
      voicePrefs = {
        ...voicePrefs,
        enVoice: typeof sharedPrefs.enVoice === "string" ? sharedPrefs.enVoice : voicePrefs.enVoice,
        jaVoice: typeof sharedPrefs.jaVoice === "string" ? sharedPrefs.jaVoice : voicePrefs.jaVoice,
        enRate: clampSpeechRate(sharedPrefs.enRate, voicePrefs.enRate),
        jaRate: clampSpeechRate(sharedPrefs.jaRate, voicePrefs.jaRate)
      };
      syncVoiceSettingsUI();
    }

    const favoritesDataChanged =
      changes[FAVORITES_STORAGE_KEY] ||
      changes[CUSTOM_TAGS_STORAGE_KEY] ||
      changes[PARENT_TAG_ORDER_STORAGE_KEY] ||
      changes[CHILD_TAG_ORDER_STORAGE_KEY];
    if (!favoritesDataChanged) return;

    const wasPlaying = playerState === "playing";
    await loadHierarchyData();

    const availableNoChildKeys = new Set(
      getAllAvailableTagKeys().filter((key) => parseNoChildTagKey(key))
    );
    let selectedScopeChanged = false;
    [selectedTagKeys, draftSelectedTagKeys].forEach((tagSet, index) => {
      for (const key of tagSet) {
        if (parseNoChildTagKey(key) && !availableNoChildKeys.has(key)) {
          tagSet.delete(key);
          if (index === 0) selectedScopeChanged = true;
        }
      }
    });
    if (selectedScopeChanged) saveListeningPrefs();

    rebuildPlaybackQueue({ keepCurrentItem: true, resetToStart: false });
    if (!wasPlaying) renderCurrentTrackCard();
    else syncTransportUI();

    if (dom.tagSheetBackdrop && dom.tagSheetBackdrop.classList.contains("is-open")) {
      renderTagChecklist();
    }
  }

  async function initListeningPage() {
    expandedParentTags = new Set();
    initThemeSync();
    loadVoices();

    if (
      typeof window !== "undefined" &&
      window.speechSynthesis &&
      typeof window.speechSynthesis.addEventListener === "function"
    ) {
      window.speechSynthesis.addEventListener("voiceschanged", () => {
        loadVoices();
        syncVoiceSettingsUI();
      });
    }

    const extDefaults = await loadExtensionVoiceDefaults();
    const [savedPrefs, sharedVoicePrefs] = await Promise.all([
      loadListeningPrefs(extDefaults),
      loadSharedVoicePrefs(),
      loadHierarchyData()
    ]);

    playbackMode = savedPrefs.playbackMode;
    playbackOrderMode = savedPrefs.playbackOrderMode;
    repeatMode = savedPrefs.repeatMode;
    voicePrefs = {
      enVoice: sharedVoicePrefs && typeof sharedVoicePrefs.enVoice === "string"
        ? sharedVoicePrefs.enVoice
        : savedPrefs.enVoice,
      jaVoice: sharedVoicePrefs && typeof sharedVoicePrefs.jaVoice === "string"
        ? sharedVoicePrefs.jaVoice
        : savedPrefs.jaVoice,
      enRate: sharedVoicePrefs
        ? clampSpeechRate(sharedVoicePrefs.enRate, savedPrefs.enRate)
        : savedPrefs.enRate,
      jaRate: sharedVoicePrefs
        ? clampSpeechRate(sharedVoicePrefs.jaRate, savedPrefs.jaRate)
        : savedPrefs.jaRate,
      pauseMs: savedPrefs.pauseMs
    };

    const validTagKeys = new Set([...getAllAvailableTagKeys(), UNTAGGED_KEY]);
    selectedTagKeys = new Set(savedPrefs.selectedTags.filter((k) => validTagKeys.has(k)));
    draftSelectedTagKeys = new Set(selectedTagKeys);

    syncVoiceSettingsUI();
    rebuildPlaybackQueue({ keepCurrentItem: false, resetToStart: true });
    renderCurrentTrackCard();
    wireEvents();

    if (hasChromeStorageLocal() && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(handleStorageChange);
    }

    if (
      !hasChromeStorageLocal() &&
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      (window.location.protocol === "https:" || window.location.protocol === "http:")
    ) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  initListeningPage();
})();
