const REVIEW_AUTO_SPEAK_EN_KEY = "qtvReviewAutoSpeakEn";
const REVIEW_AUTO_SPEAK_JA_KEY = "qtvReviewAutoSpeakJa";
const REVIEW_DAILY_LEARNED_KEY = "qtvReviewDailyLearned";
const REVIEW_DAILY_GOAL_KEY = "qtvReviewDailyGoal";
const REVIEW_FORMAT_KEY = "qtvReviewFormat";
const QUIZ_TIME_LIMIT_KEY = "qtvQuizTimeLimitSec";
const REVIEW_STUDY_MODE_KEY = "qtvReviewStudyMode";
const REVIEW_TAG_FILTER_KEY = "qtvReviewTagFilter";
const REVIEW_SUB_TAG_FILTER_KEY = "qtvReviewSubTagFilter";
const REVIEW_SELECTED_TAGS_KEY = "qtvReviewSelectedTags";
const REVIEW_DIRECTION_KEY = "qtvReviewDirection";
const REVIEW_SHUFFLE_KEY = "qtvReviewShuffleEnabled";
const SHARED_VOICE_PREFS_KEY = "qtvSharedVoicePrefs";
const ALL_TAGS_TOKEN = "__ALL__";
const UNTAGGED_TOKEN = "__UNTAGGED__";
const REVIEW_NO_CHILD_TAG_PREFIX = "__NO_CHILD__:";
const VOICE_SAMPLE_TEXT_EN = "Hello, this is a voice test.";
const VOICE_SAMPLE_TEXT_JA = "こんにちは、これは音声テストです";
const DEFAULT_DAILY_GOAL = 15;
const DEFAULT_QUIZ_TIME_LIMIT = 10;

const studyModeSelect = document.getElementById("studyModeSelect");
const openReviewTagModalBtn = document.getElementById("openReviewTagModalBtn");
const activeReviewScopeLabel = document.getElementById("activeReviewScopeLabel");
const reviewTagModalBackdrop = document.getElementById("reviewTagModalBackdrop");
const closeReviewTagModalBtn = document.getElementById("closeReviewTagModalBtn");
const applyReviewTagModalBtn = document.getElementById("applyReviewTagModalBtn");
const selectAllReviewTagsBtn = document.getElementById("selectAllReviewTagsBtn");
const clearReviewTagsBtn = document.getElementById("clearReviewTagsBtn");
const reviewTagModalList = document.getElementById("reviewTagModalList");
const reviewTagValidationMsg = document.getElementById("reviewTagValidationMsg");
const reviewTagMatchSummary = document.getElementById("reviewTagMatchSummary");
const shuffleSelect = document.getElementById("shuffleSelect");
const modeFlashcardBtn = document.getElementById("modeFlashcardBtn");
const modeQuizBtn = document.getElementById("modeQuizBtn");
const directionSelect = document.getElementById("directionSelect");
const autoSpeakEnCheckbox = document.getElementById("autoSpeakEnCheckbox");
const autoSpeakJaCheckbox = document.getElementById("autoSpeakJaCheckbox");
const openReviewMenuBtn = document.getElementById("openReviewMenuBtn");
const reviewSettingsBackdrop = document.getElementById("reviewSettingsBackdrop");
const closeReviewMenuBtn = document.getElementById("closeReviewMenuBtn");
const enVoiceSelect = document.getElementById("enVoiceSelect");
const jaVoiceSelect = document.getElementById("jaVoiceSelect");
const enRateRange = document.getElementById("enRateRange");
const enRateValue = document.getElementById("enRateValue");
const jaRateRange = document.getElementById("jaRateRange");
const jaRateValue = document.getElementById("jaRateValue");
const progressText = document.getElementById("progressText");
const dueSummaryText = document.getElementById("dueSummaryText");
const cardStage = document.getElementById("cardStage");
const backToListBtn = document.getElementById("backToListBtn");
const shortcutHint = document.getElementById("shortcutHint");
const todayLearnedCountText = document.getElementById("todayLearnedCountText");
const todayGoalStatusText = document.getElementById("todayGoalStatusText");
const dailyGoalInput = document.getElementById("dailyGoalInput");
const dailyGoalProgress = document.getElementById("dailyGoalProgress");
const dailyGoalProgressFill = document.getElementById("dailyGoalProgressFill");

const reviewThemeToggleBtn = document.getElementById("themeToggleBtn");

function applyReviewTheme(theme) {
  const isLight = theme === "light";
  document.body.classList.toggle("light-theme", isLight);
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute("content", isLight ? "#b3adaa" : "#0f172a");
  }
  if (reviewThemeToggleBtn) {
    reviewThemeToggleBtn.textContent = isLight ? "ダークに切替" : "ライトに切替";
  }
}

if (reviewThemeToggleBtn) {
  reviewThemeToggleBtn.addEventListener("click", () => {
    const nextTheme = document.body.classList.contains("light-theme") ? "dark" : "light";
    applyReviewTheme(nextTheme);
    setReviewStorage({ themeMode: nextTheme }).catch(() => {});
  });
}

getReviewStorage({ themeMode: "light" })
  .then((res) => {
    applyReviewTheme(res.themeMode === "dark" ? "dark" : "light");
  })
  .catch((error) => {
    console.error("テーマ設定を読み込めませんでした。", error);
  });

if (hasChromeStorageLocal() && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.themeMode) {
      applyReviewTheme(changes.themeMode.newValue === "light" ? "light" : "dark");
    }
  });
}

let cachedVoices = [];

let allItems = [];
let customTags = [];
let parentTagOrder = [];
let childTagOrder = {};
let sessionQueue = [];
let currentIndex = 0;
let isAnswerRevealed = false;
let completedCount = 0;
let todayLearnedCount = 0;
let todayLearnedDateKey = "";
let dailyGoalTarget = DEFAULT_DAILY_GOAL;
let dailyResetTimer = null;
let reviewFormat = "flashcard";
let reviewShuffleMode = "off";

function normalizeReviewShuffleMode(value) {
  if (value === "weak" || value === "on" || value === "off") return value;
  return value ? "on" : "off";
}
let selectedReviewTags = new Set([ALL_TAGS_TOKEN]);
let draftSelectedReviewTags = new Set([ALL_TAGS_TOKEN]);
let expandedReviewParentTags = new Set();
let reviewVoicePrefs = {
  enVoice: "",
  jaVoice: "",
  enRate: 0.98,
  jaRate: 0.98
};
let isSavingSharedVoicePrefs = false;
let sharedVoicePrefsSaveCount = 0;
let quizTimeLimitSec = DEFAULT_QUIZ_TIME_LIMIT;
let quizStarted = false;
let flashcardStarted = false;
let quizTimerId = null;
let quizRafId = null;
let answerScrollAnimationFrameId = null;
let quizDeadlineMs = 0;
let quizStartedAtMs = 0;
let quizDurationMs = DEFAULT_QUIZ_TIME_LIMIT * 1000;
let quizRemainingSec = DEFAULT_QUIZ_TIME_LIMIT;
let quizProgressRatio = 0;
let quizIsExpired = false;
let quizAnsweredCurrent = false;
let currentQuizOptions = [];
let currentQuizCorrectIndex = -1;
let currentQuizSelectedIndex = -1;
let currentQuizOutcome = null;
let allKnownItemsForQuiz = [];
let isSavingReviewSrs = false;

const FALLBACK_QUIZ_PAIRS = [
  { en: "acknowledge", ja: "認める・感謝の意を表す" },
  { en: "ambiguous", ja: "あいまいな・多義的な" },
  { en: "consistently", ja: "一貫して・継続的に" },
  { en: "deteriorate", ja: "悪化する・劣化する" },
  { en: "elaborate", ja: "詳しく説明する・精巧な" },
  { en: "feasible", ja: "実行可能な・実現できる" },
  { en: "inevitable", ja: "避けられない・必然の" },
  { en: "mitigate", ja: "緩和する・軽減する" },
  { en: "obsolete", ja: "時代遅れの・廃れた" },
  { en: "reluctant", ja: "気が進まない・しぶしぶの" }
];

function haveFavoriteTagsChanged(previousValue, nextValue) {
  const previousItems = Array.isArray(previousValue) ? previousValue : [];
  const nextItems = Array.isArray(nextValue) ? nextValue : [];
  if (previousItems.length !== nextItems.length) return true;

  const previousById = new Map(previousItems.map((item) => [item && item.id, item]));
  const nextById = new Map(nextItems.map((item) => [item && item.id, item]));
  if (previousById.size !== nextById.size) return true;

  for (const [id, previousItem] of previousById) {
    if (!nextById.has(id)) return true;
    const previousTags = Array.isArray(previousItem && previousItem.tags) ? previousItem.tags : [];
    const nextItem = nextById.get(id);
    const nextTags = Array.isArray(nextItem && nextItem.tags) ? nextItem.tags : [];
    if (
      previousTags.length !== nextTags.length ||
      previousTags.some((tag, index) => tag !== nextTags[index])
    ) {
      return true;
    }
  }

  return false;
}

function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function cancelAnswerScrollAnimation() {
  if (answerScrollAnimationFrameId !== null) {
    window.cancelAnimationFrame(answerScrollAnimationFrameId);
    answerScrollAnimationFrameId = null;
  }
}

function scrollToPageBottomIfContentOverflows(element) {
  cancelAnswerScrollAnimation();
  if (!element) return;

  answerScrollAnimationFrameId = window.requestAnimationFrame(() => {
    answerScrollAnimationFrameId = null;
    if (!element.isConnected || element.getBoundingClientRect().bottom <= window.innerHeight) {
      return;
    }

    const scrollHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body.scrollHeight
    );
    const startY = window.scrollY;
    const targetY = Math.max(0, scrollHeight - window.innerHeight);
    if (targetY <= startY) return;

    const durationMs = 180;
    let startTime = null;
    const animateScroll = (timestamp) => {
      if (startTime === null) startTime = timestamp;
      const progress = Math.min(1, (timestamp - startTime) / durationMs);
      const easedProgress = 1 - (1 - progress) ** 3;
      window.scrollTo(0, startY + (targetY - startY) * easedProgress);

      if (progress < 1) {
        answerScrollAnimationFrameId = window.requestAnimationFrame(animateScroll);
      } else {
        answerScrollAnimationFrameId = null;
      }
    };

    answerScrollAnimationFrameId = window.requestAnimationFrame(animateScroll);
  });
}

function hasChromeStorageLocal() {
  return typeof chrome !== "undefined" && Boolean(chrome.storage && chrome.storage.local);
}

function hasReviewLocalStorage() {
  if (hasChromeStorageLocal()) return true;
  try {
    return typeof localStorage !== "undefined";
  } catch (_) {
    return false;
  }
}

function getReviewStorage(defaults) {
  if (hasChromeStorageLocal()) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(defaults, (prefs) => {
        const error = chrome.runtime && chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        resolve(prefs);
      });
    });
  }
  const result = { ...(defaults && typeof defaults === "object" ? defaults : {}) };
  try {
    Object.keys(result).forEach((key) => {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        result[key] = JSON.parse(raw);
      }
    });
  } catch (_) {
    // Fallback to defaults if localStorage is unavailable or malformed
  }
  return Promise.resolve(result);
}

function setReviewStorage(values) {
  if (hasChromeStorageLocal()) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(values, () => {
        const error = chrome.runtime && chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        resolve();
      });
    });
  }
  try {
    Object.keys(values || {}).forEach((key) => {
      localStorage.setItem(key, JSON.stringify(values[key]));
    });
    return Promise.resolve();
  } catch (error) {
    return Promise.reject(error);
  }
}

async function saveSharedVoicePrefs() {
  if (!hasReviewLocalStorage()) return;
  sharedVoicePrefsSaveCount += 1;
  isSavingSharedVoicePrefs = true;
  try {
    await setReviewStorage({
      [SHARED_VOICE_PREFS_KEY]: {
        enVoice: reviewVoicePrefs.enVoice,
        jaVoice: reviewVoicePrefs.jaVoice,
        enRate: reviewVoicePrefs.enRate,
        jaRate: reviewVoicePrefs.jaRate,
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

function renderDailyGoalBox() {
  if (todayLearnedCountText) {
    todayLearnedCountText.textContent = String(todayLearnedCount);
  }
  if (todayGoalStatusText) {
    const achievedMark = todayLearnedCount >= dailyGoalTarget ? " 🎉 達成！" : "";
    todayGoalStatusText.textContent = `/ ${dailyGoalTarget} 語${achievedMark}`;
  }
  if (dailyGoalInput && document.activeElement !== dailyGoalInput) {
    dailyGoalInput.value = String(dailyGoalTarget);
  }
  if (dailyGoalProgress) {
    dailyGoalProgress.setAttribute("aria-valuemax", String(dailyGoalTarget));
    dailyGoalProgress.setAttribute("aria-valuenow", String(Math.min(todayLearnedCount, dailyGoalTarget)));
  }
  if (dailyGoalProgressFill) {
    const progress = Math.min(100, (todayLearnedCount / dailyGoalTarget) * 100);
    dailyGoalProgressFill.style.width = `${progress}%`;
  }
  updateDailyGoalBoxCompactLayout();
}

function updateDailyGoalBoxCompactLayout() {
  const box = document.querySelector(".daily-goal-box");
  const mainEl = box?.querySelector(".daily-goal-main");
  const targetEl = box?.querySelector(".daily-goal-target-wrap");
  if (!box || !mainEl || !targetEl) return;

  box.classList.remove("is-compact");
  const style = window.getComputedStyle(box);
  const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  const availableWidth = box.clientWidth - padX;
  const neededWidth = mainEl.offsetWidth + targetEl.offsetWidth + 16;
  if (neededWidth > availableWidth) {
    box.classList.add("is-compact");
  }
}

async function persistTodayLearnedCount() {
  if (!hasReviewLocalStorage()) return;
  try {
    await setReviewStorage({
      [REVIEW_DAILY_LEARNED_KEY]: {
        date: todayLearnedDateKey,
        count: todayLearnedCount
      }
    });
  } catch (error) {
    console.error("Failed to save today's learned count.", error);
  }
}

function scheduleDailyLearnedReset() {
  if (dailyResetTimer !== null) {
    window.clearTimeout(dailyResetTimer);
  }

  const now = new Date();
  const nextLocalDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  dailyResetTimer = window.setTimeout(async () => {
    const currentDateKey = getLocalDateKey();
    if (todayLearnedDateKey !== currentDateKey) {
      todayLearnedDateKey = currentDateKey;
      todayLearnedCount = 0;
      renderDailyGoalBox();
      await persistTodayLearnedCount();
    }
    scheduleDailyLearnedReset();
  }, Math.max(0, nextLocalDay.getTime() - now.getTime()));
}

async function loadDailyGoalAndLearned() {
  const todayKey = getLocalDateKey();
  todayLearnedDateKey = todayKey;

  if (!hasReviewLocalStorage()) {
    renderDailyGoalBox();
    scheduleDailyLearnedReset();
    return;
  }

  try {
    const prefs = await getReviewStorage({
      [REVIEW_DAILY_LEARNED_KEY]: { date: todayKey, count: 0 },
      [REVIEW_DAILY_GOAL_KEY]: DEFAULT_DAILY_GOAL
    });
    const rawGoal = Number(prefs[REVIEW_DAILY_GOAL_KEY]);
    dailyGoalTarget =
      Number.isFinite(rawGoal) && rawGoal >= 1
        ? Math.min(500, Math.round(rawGoal))
        : DEFAULT_DAILY_GOAL;

    const savedLearned = prefs[REVIEW_DAILY_LEARNED_KEY];
    if (
      savedLearned &&
      savedLearned.date === todayKey &&
      typeof savedLearned.count === "number" &&
      Number.isFinite(savedLearned.count) &&
      savedLearned.count >= 0
    ) {
      todayLearnedCount = Math.floor(savedLearned.count);
    } else {
      todayLearnedCount = 0;
      await setReviewStorage({
        [REVIEW_DAILY_LEARNED_KEY]: { date: todayKey, count: 0 }
      });
    }
  } catch (error) {
    console.error("Failed to load daily learning settings.", error);
  }

  renderDailyGoalBox();
  scheduleDailyLearnedReset();
}

async function incrementTodayLearnedCount() {
  const todayKey = getLocalDateKey();
  if (todayLearnedDateKey !== todayKey) {
    todayLearnedDateKey = todayKey;
    todayLearnedCount = 0;
  }
  todayLearnedCount += 1;
  renderDailyGoalBox();
  await persistTodayLearnedCount();
}

if (dailyGoalInput) {
  dailyGoalInput.addEventListener("change", async () => {
    const num = Number(dailyGoalInput.value);
    dailyGoalTarget =
      Number.isFinite(num) && num >= 1
        ? Math.min(500, Math.round(num))
        : DEFAULT_DAILY_GOAL;
    dailyGoalInput.value = String(dailyGoalTarget);
    renderDailyGoalBox();

    if (!hasReviewLocalStorage()) return;
    try {
      await setReviewStorage({ [REVIEW_DAILY_GOAL_KEY]: dailyGoalTarget });
    } catch (error) {
      console.error("Failed to save the daily learning goal.", error);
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

async function loadAutoSpeakPrefs() {
  if (!hasReviewLocalStorage()) {
    return { en: true, ja: false };
  }
  try {
    const prefs = await getReviewStorage({
      [REVIEW_AUTO_SPEAK_EN_KEY]: true,
      [REVIEW_AUTO_SPEAK_JA_KEY]: false
    });
    return {
      en: Boolean(prefs[REVIEW_AUTO_SPEAK_EN_KEY]),
      ja: Boolean(prefs[REVIEW_AUTO_SPEAK_JA_KEY])
    };
  } catch (_) {
    return { en: true, ja: false };
  }
}

function saveAutoSpeakPref(key, value) {
  if (!hasReviewLocalStorage()) return;
  setReviewStorage({ [key]: Boolean(value) }).catch(() => {});
}

async function loadReviewSelectionPrefs() {
  const fallback = {
    mode: "srs",
    selectedTags: [ALL_TAGS_TOKEN],
    direction: "en-to-ja"
  };
  if (!hasReviewLocalStorage()) {
    return fallback;
  }
  try {
    const prefs = await getReviewStorage({
      [REVIEW_STUDY_MODE_KEY]: "srs",
      [REVIEW_SELECTED_TAGS_KEY]: null,
      [REVIEW_TAG_FILTER_KEY]: "",
      [REVIEW_SUB_TAG_FILTER_KEY]: "",
      [REVIEW_DIRECTION_KEY]: "en-to-ja"
    });
    const mode = ["srs", "manual", "practice"].includes(prefs[REVIEW_STUDY_MODE_KEY])
      ? prefs[REVIEW_STUDY_MODE_KEY]
      : "srs";
    const direction = ["en-to-ja", "ja-to-en"].includes(prefs[REVIEW_DIRECTION_KEY])
      ? prefs[REVIEW_DIRECTION_KEY]
      : "en-to-ja";
    let selectedTags = [ALL_TAGS_TOKEN];
    if (Array.isArray(prefs[REVIEW_SELECTED_TAGS_KEY])) {
      selectedTags = prefs[REVIEW_SELECTED_TAGS_KEY];
    } else if (typeof prefs[REVIEW_TAG_FILTER_KEY] === "string" && prefs[REVIEW_TAG_FILTER_KEY].trim()) {
      const parent = normalizeTagPath(prefs[REVIEW_TAG_FILTER_KEY]);
      const sub = normalizeTagPath(prefs[REVIEW_SUB_TAG_FILTER_KEY]);
      if (parent === ALL_TAGS_TOKEN) {
        selectedTags = [ALL_TAGS_TOKEN];
      } else if (parent === UNTAGGED_TOKEN) {
        selectedTags = [UNTAGGED_TOKEN];
      } else if (parent) {
        selectedTags = [sub ? `${parent}/${sub}` : parent];
      }
    }
    return { mode, selectedTags, direction };
  } catch (error) {
    console.error("Failed to load review selection preferences.", error);
    return fallback;
  }
}

function saveReviewSelectionPref(key, value) {
  if (!hasReviewLocalStorage()) return;
  void setReviewStorage({ [key]: value }).catch((error) => {
    console.error(`Failed to save review preference "${key}".`, error);
  });
}

function clampReviewRate(rate, fallback = 0.98) {
  if (rate === null || rate === undefined || rate === "") return fallback;
  const num = Number(rate);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(2.0, Math.max(0.5, Math.round(num * 100) / 100));
}

function shuffleReviewArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function loadReviewShuffleAndVoicePrefs() {
  if (!hasReviewLocalStorage()) return;
  try {
    const prefs = await getReviewStorage({
      [REVIEW_SHUFFLE_KEY]: "off",
      customVoiceEn: "",
      customVoiceJa: "",
      speechRate: 0.98,
      qtvReviewEnVoice: "",
      qtvReviewJaVoice: "",
      qtvReviewEnRate: null,
      qtvReviewJaRate: null,
      [SHARED_VOICE_PREFS_KEY]: null
    });
    reviewShuffleMode = normalizeReviewShuffleMode(prefs[REVIEW_SHUFFLE_KEY]);
    const baseRate = clampReviewRate(prefs.speechRate, 0.98);
    const sharedVoicePrefs = prefs[SHARED_VOICE_PREFS_KEY];
    reviewVoicePrefs = {
      enVoice: sharedVoicePrefs && typeof sharedVoicePrefs.enVoice === "string"
        ? sharedVoicePrefs.enVoice
        : typeof prefs.qtvReviewEnVoice === "string" && prefs.qtvReviewEnVoice
          ? prefs.qtvReviewEnVoice
          : String(prefs.customVoiceEn || ""),
      jaVoice: sharedVoicePrefs && typeof sharedVoicePrefs.jaVoice === "string"
        ? sharedVoicePrefs.jaVoice
        : typeof prefs.qtvReviewJaVoice === "string" && prefs.qtvReviewJaVoice
          ? prefs.qtvReviewJaVoice
          : String(prefs.customVoiceJa || ""),
      enRate: sharedVoicePrefs
        ? clampReviewRate(sharedVoicePrefs.enRate, baseRate)
        : clampReviewRate(prefs.qtvReviewEnRate, baseRate),
      jaRate: sharedVoicePrefs
        ? clampReviewRate(sharedVoicePrefs.jaRate, baseRate)
        : clampReviewRate(prefs.qtvReviewJaRate, baseRate)
    };
  } catch (error) {
    console.error("Failed to load review shuffle/voice settings.", error);
  }
}

async function saveReviewVoicePrefs() {
  if (!hasReviewLocalStorage()) return;
  try {
    await setReviewStorage({
      customVoiceEn: reviewVoicePrefs.enVoice,
      customVoiceJa: reviewVoicePrefs.jaVoice,
      speechRate: reviewVoicePrefs.enRate,
      qtvReviewEnVoice: reviewVoicePrefs.enVoice,
      qtvReviewJaVoice: reviewVoicePrefs.jaVoice,
      qtvReviewEnRate: reviewVoicePrefs.enRate,
      qtvReviewJaRate: reviewVoicePrefs.jaRate
    });
    await saveSharedVoicePrefs();
  } catch (error) {
    console.error("Failed to save review voice settings.", error);
  }
}

async function saveReviewShufflePref() {
  if (!hasReviewLocalStorage()) return;
  try {
    await setReviewStorage({ [REVIEW_SHUFFLE_KEY]: reviewShuffleMode });
  } catch (error) {
    console.error("Failed to save review shuffle setting.", error);
  }
}

function populateReviewVoiceSelect(selectEl, langPrefix, currentValue) {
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

function syncReviewVoiceSettingsUI() {
  populateReviewVoiceSelect(enVoiceSelect, "en", reviewVoicePrefs.enVoice);
  populateReviewVoiceSelect(jaVoiceSelect, "ja", reviewVoicePrefs.jaVoice);
  if (enRateRange) enRateRange.value = String(reviewVoicePrefs.enRate);
  if (enRateValue) enRateValue.textContent = `${reviewVoicePrefs.enRate.toFixed(2)}x`;
  if (jaRateRange) jaRateRange.value = String(reviewVoicePrefs.jaRate);
  if (jaRateValue) jaRateValue.textContent = `${reviewVoicePrefs.jaRate.toFixed(2)}x`;
  if (shuffleSelect) shuffleSelect.value = reviewShuffleMode;
}

function speakPreviewSample(side) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();

  const isEn = side === "en";
  const utterance = new SpeechSynthesisUtterance(
    isEn ? VOICE_SAMPLE_TEXT_EN : VOICE_SAMPLE_TEXT_JA
  );
  utterance.lang = isEn ? "en-US" : "ja-JP";
  utterance.rate = isEn ? reviewVoicePrefs.enRate : reviewVoicePrefs.jaRate;
  const voice = pickVoice(utterance.lang);
  if (voice) utterance.voice = voice;
  window.speechSynthesis.speak(utterance);
}

function pickVoice(targetLang) {
  const voices = loadVoices();
  if (!voices || voices.length === 0) return null;

  const isEn = targetLang.toLowerCase().startsWith("en");
  const customName = isEn ? reviewVoicePrefs.enVoice : reviewVoicePrefs.jaVoice;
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

function speakText(text, lang) {
  if (!window.speechSynthesis || !text) return;
  try {
    window.speechSynthesis.cancel();
  } catch (_) { }

  const isEn = String(lang || "").toLowerCase().startsWith("en");
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.rate = isEn ? reviewVoicePrefs.enRate : reviewVoicePrefs.jaRate;
  const voice = pickVoice(lang);
  if (voice) utter.voice = voice;
  window.speechSynthesis.speak(utter);
}

function canSpeakLanguage(langKey) {
  const isEnToJa = directionSelect.value === "en-to-ja";
  const isAnswerShown =
    reviewFormat === "quiz"
      ? Boolean(quizStarted && quizAnsweredCurrent)
      : Boolean(isAnswerRevealed);

  if (isAnswerShown) {
    return true;
  }
  if (langKey === "en") {
    return isEnToJa;
  }
  if (langKey === "ja") {
    return !isEnToJa;
  }
  return false;
}

function handleSpeakShortcut(langKey, currentItem) {
  if (!currentItem || !canSpeakLanguage(langKey)) return;
  const { englishText, japaneseText } = getCardTexts(currentItem);
  if (langKey === "en") {
    speakText(englishText, "en-US");
  } else if (langKey === "ja") {
    speakText(japaneseText, "ja-JP");
  }
}

function autoSpeakByLanguage(isEnglish, text) {
  if (!text || document.hidden) return;
  if (isEnglish && autoSpeakEnCheckbox && autoSpeakEnCheckbox.checked) {
    speakText(text, "en-US");
  } else if (!isEnglish && autoSpeakJaCheckbox && autoSpeakJaCheckbox.checked) {
    speakText(text, "ja-JP");
  }
}

function getCardTexts(item) {
  const isJa = resolveIsJapanese(item);
  return {
    englishText: (isJa ? item.translatedText : item.originalText) || "",
    japaneseText: (isJa ? item.originalText : item.translatedText) || ""
  };
}

function isCardDue(item, nowMs = Date.now()) {
  if (!item.srs || !item.srs.nextReviewAt) {
    return true; // 未学習の新規カードは復習対象
  }
  const dueMs = Date.parse(item.srs.nextReviewAt);
  if (Number.isNaN(dueMs)) return true;
  return dueMs <= nowMs;
}

function sortParentTagsByOrder(parents) {
  const orderMap = new Map(parentTagOrder.map((tag, index) => [tag, index]));
  return [...parents].sort((a, b) => {
    const aIndex = orderMap.has(a) ? orderMap.get(a) : Number.MAX_SAFE_INTEGER;
    const bIndex = orderMap.has(b) ? orderMap.get(b) : Number.MAX_SAFE_INTEGER;
    return aIndex - bIndex;
  });
}

function sortChildNamesByOrder(parentTag, childNames) {
  const orderList = Array.isArray(childTagOrder[parentTag]) ? childTagOrder[parentTag] : [];
  const orderMap = new Map(
    orderList.map((fullTag, index) => [fullTag.slice(fullTag.indexOf("/") + 1), index])
  );
  return [...childNames].sort((a, b) => {
    const aIndex = orderMap.has(a) ? orderMap.get(a) : Number.MAX_SAFE_INTEGER;
    const bIndex = orderMap.has(b) ? orderMap.get(b) : Number.MAX_SAFE_INTEGER;
    return aIndex - bIndex;
  });
}

function parseTagHierarchy(rawTags) {
  const tags = Array.isArray(rawTags) ? rawTags : [];
  const parentSet = new Set();
  const childMap = new Map();

  tags.forEach((rawTag) => {
    const cleaned = normalizeTagPath(rawTag);
    if (!cleaned) return;

    if (cleaned.includes("/")) {
      const slashIndex = cleaned.indexOf("/");
      const parentName = cleaned.slice(0, slashIndex).trim();
      const childName = cleaned.slice(slashIndex + 1).trim();
      if (!parentName) return;
      parentSet.add(parentName);
      if (childName) {
        if (!childMap.has(parentName)) childMap.set(parentName, new Set());
        childMap.get(parentName).add(childName);
      }
    } else {
      parentSet.add(cleaned);
    }
  });

  const parents = sortParentTagsByOrder(Array.from(parentSet));
  const sortedChildMap = new Map();
  parents.forEach((parentName) => {
    const children = childMap.has(parentName) ? Array.from(childMap.get(parentName)) : [];
    sortedChildMap.set(parentName, new Set(sortChildNamesByOrder(parentName, children)));
  });

  return { parents, childMap: sortedChildMap };
}

function getAllMergedRawTags() {
  const fromItems = allItems.flatMap((item) => (Array.isArray(item.tags) ? item.tags : []));
  return Array.from(new Set([...customTags, ...fromItems]));
}

function normalizeTagPath(rawTag) {
  return String(rawTag || "")
    .trim()
    .replace(/^#+/, "")
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean)
    .join("/");
}

function getAvailableReviewTagTokens() {
  return [ALL_TAGS_TOKEN, UNTAGGED_TOKEN, ...getReviewAllAvailableTagKeys()];
}

function getReviewNoChildTagKey(parentName) {
  return `${REVIEW_NO_CHILD_TAG_PREFIX}${parentName}`;
}

function getReviewNoChildParentName(key) {
  const value = String(key || "");
  if (!value.startsWith(REVIEW_NO_CHILD_TAG_PREFIX)) return null;
  return value.slice(REVIEW_NO_CHILD_TAG_PREFIX.length).trim() || null;
}

function getReviewAllAvailableTagKeys() {
  const { parents, childMap } = parseTagHierarchy(getAllMergedRawTags());
  const tokens = [];
  parents.forEach((parentName) => {
    tokens.push(parentName);
    const children = childMap.has(parentName) ? Array.from(childMap.get(parentName)) : [];
    children.forEach((childName) => {
      if (childName && childName !== parentName) {
        tokens.push(`${parentName}/${childName}`);
      }
    });
    const noChildKey = getReviewNoChildTagKey(parentName);
    if (getReviewTagMatchedCount(new Set([noChildKey])) > 0) {
      tokens.push(noChildKey);
    }
  });
  return tokens;
}

function sanitizeReviewTagSelection(rawTokens) {
  const available = new Set(getAvailableReviewTagTokens());
  const list = Array.isArray(rawTokens) ? rawTokens : [];
  const next = new Set();
  list.forEach((token) => {
    if (token === ALL_TAGS_TOKEN || token === UNTAGGED_TOKEN) {
      if (available.has(token)) next.add(token);
      return;
    }
    const normalized = normalizeTagPath(token);
    if (normalized && available.has(normalized)) next.add(normalized);
  });
  if (next.has(ALL_TAGS_TOKEN)) return new Set([ALL_TAGS_TOKEN]);
  if (next.size === 0) next.add(ALL_TAGS_TOKEN);
  return next;
}

function getItemNormalizedTags(item) {
  const tags = Array.isArray(item && item.tags) ? item.tags : [];
  return tags.map(normalizeTagPath).filter(Boolean);
}

function itemMatchesTagToken(item, token) {
  if (token === ALL_TAGS_TOKEN) return true;
  const itemTags = getItemNormalizedTags(item);
  if (token === UNTAGGED_TOKEN) return itemTags.length === 0;
  const noChildParent = getReviewNoChildParentName(token);
  if (noChildParent) {
    const hasParent = itemTags.some((tag) =>
      tag === noChildParent || tag.startsWith(`${noChildParent}/`)
    );
    const hasChild = itemTags.some((tag) => tag.startsWith(`${noChildParent}/`));
    return hasParent && !hasChild;
  }
  return itemTags.some((tag) => tag === token || tag.startsWith(`${token}/`));
}

function getReviewTagMatchedCount(tagSet) {
  if (!tagSet || tagSet.size === 0) return 0;
  if (tagSet.has(ALL_TAGS_TOKEN)) return allItems.length;
  const activeTokens = Array.from(tagSet);
  return allItems.filter((item) =>
    activeTokens.some((token) => itemMatchesTagToken(item, token))
  ).length;
}

function getTagFilteredItems() {
  if (selectedReviewTags.has(ALL_TAGS_TOKEN)) return allItems;
  const activeTokens = Array.from(selectedReviewTags);
  if (activeTokens.length === 0) return [];
  return allItems.filter((item) =>
    activeTokens.some((token) => itemMatchesTagToken(item, token))
  );
}

function getSelectedSingleParentTagName(tagSet) {
  if (!tagSet || tagSet.has(ALL_TAGS_TOKEN) || tagSet.has(UNTAGGED_TOKEN) || tagSet.size === 0) {
    return null;
  }
  const tokens = Array.from(tagSet);
  if (tokens.length === 1 && !tokens[0].includes("/") && !tokens[0].startsWith(REVIEW_NO_CHILD_TAG_PREFIX)) {
    return tokens[0];
  }
  const parentNames = new Set();
  for (const token of tokens) {
    const parentName =
      token !== UNTAGGED_TOKEN &&
      !token.includes("/") &&
      !token.startsWith(REVIEW_NO_CHILD_TAG_PREFIX)
        ? token
        : getReviewTokenParentName(token);
    if (!parentName) return null;
    parentNames.add(parentName);
    if (parentNames.size > 1) return null;
  }
  const [onlyParent] = Array.from(parentNames);
  if (!onlyParent) return null;
  const childTokens = getReviewChildSelectionTokens(onlyParent);
  const expectedSet = new Set([onlyParent, ...childTokens]);
  if (tokens.some((token) => token === onlyParent) && tokens.every((token) => expectedSet.has(token))) {
    return onlyParent;
  }
  return null;
}

function isAllReviewTagsSelected(tagSet) {
  if (!tagSet || tagSet.size === 0) return false;
  if (tagSet.has(ALL_TAGS_TOKEN)) return true;
  const allKeys = new Set([...getReviewAllAvailableTagKeys(), UNTAGGED_TOKEN]);
  return allKeys.size > 0 && Array.from(allKeys).every((key) => tagSet.has(key));
}

function formatReviewTagTokenForSummary(token) {
  if (token === UNTAGGED_TOKEN) return "タグ未設定";
  const noChildParent = getReviewNoChildParentName(token);
  if (noChildParent) return `#${noChildParent}（子タグ未設定）`;
  return `#${token}`;
}

let reviewHeaderWrapRafId = null;

function updateReviewHeaderWrapLayout() {
  const header = document.querySelector(".page-header-row");
  const modeGroup = header?.querySelector(".mode-switch-group");
  const centerBlock = header?.querySelector(".top-bar-center");
  const titleEl = centerBlock?.querySelector(".top-bar-title");
  const tagBtn = openReviewTagModalBtn;
  const menuBtn = openReviewMenuBtn;
  if (!header || !modeGroup || !centerBlock || !tagBtn || !menuBtn) return;

  header.classList.remove("is-wrapped");
  const headerWidth = header.clientWidth;
  const leftWidth = modeGroup.offsetWidth;
  const rightWidth = tagBtn.offsetWidth + menuBtn.offsetWidth + 10;
  const centerWidth = Math.max(
    titleEl ? titleEl.scrollWidth : 0,
    activeReviewScopeLabel ? activeReviewScopeLabel.scrollWidth : 0
  );
  const minHeaderForCenter = centerWidth + Math.max(leftWidth, rightWidth) * 2 + 32;
  if (minHeaderForCenter > headerWidth) {
    header.classList.add("is-wrapped");
  }
}

function scheduleReviewHeaderWrapLayout() {
  if (reviewHeaderWrapRafId !== null) {
    window.cancelAnimationFrame(reviewHeaderWrapRafId);
  }
  reviewHeaderWrapRafId = window.requestAnimationFrame(() => {
    reviewHeaderWrapRafId = null;
    updateReviewHeaderWrapLayout();
    updateDailyGoalBoxCompactLayout();
  });
}

window.addEventListener("resize", scheduleReviewHeaderWrapLayout);
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(scheduleReviewHeaderWrapLayout).catch(() => {});
}

function updateSelectedReviewTagsBadge() {
  if (!activeReviewScopeLabel) return;
  const matchedCount = getTagFilteredItems().length;
  if (selectedReviewTags.size === 0 || isAllReviewTagsSelected(selectedReviewTags)) {
    activeReviewScopeLabel.textContent = `すべてのお気に入り（${matchedCount}件）`;
  } else {
    const singleParent = getSelectedSingleParentTagName(selectedReviewTags);
    if (singleParent) {
      activeReviewScopeLabel.textContent = `#${singleParent}（${matchedCount}件）`;
    } else {
      const names = Array.from(selectedReviewTags).map(formatReviewTagTokenForSummary);
      const preview = names.length <= 2 ? names.join("・") : `${names[0]} ほか${names.length - 1}件`;
      activeReviewScopeLabel.textContent = `${preview}（${matchedCount}件）`;
    }
  }
  updateReviewHeaderWrapLayout();
}

function getChildTokensForParent(parentName) {
  const { childMap } = parseTagHierarchy(getAllMergedRawTags());
  const children = childMap.has(parentName) ? Array.from(childMap.get(parentName)) : [];
  return children
    .filter((childName) => childName && childName !== parentName)
    .map((childName) => `${parentName}/${childName}`);
}

function getReviewChildSelectionTokens(parentName) {
  const keys = getChildTokensForParent(parentName);
  const noChildKey = getReviewNoChildTagKey(parentName);
  if (getReviewTagMatchedCount(new Set([noChildKey])) > 0) keys.push(noChildKey);
  return keys;
}

function getReviewTokenParentName(token) {
  const noChildParent = getReviewNoChildParentName(token);
  if (noChildParent) return noChildParent;
  const slashIndex = String(token || "").indexOf("/");
  return slashIndex > 0 ? token.slice(0, slashIndex).trim() : null;
}

function collectReviewExpandedParentsFromDraft() {
  const expanded = new Set();
  if (!draftSelectedReviewTags || draftSelectedReviewTags.has(ALL_TAGS_TOKEN)) return expanded;
  draftSelectedReviewTags.forEach((token) => {
    const parentName = getReviewTokenParentName(token);
    if (parentName) expanded.add(parentName);
  });
  return expanded;
}

function isReviewDraftTokenChecked(token) {
  if (draftSelectedReviewTags.has(ALL_TAGS_TOKEN)) return true;
  if (token === UNTAGGED_TOKEN) return draftSelectedReviewTags.has(UNTAGGED_TOKEN);
  const parentName = getReviewTokenParentName(token);
  if (parentName && draftSelectedReviewTags.has(parentName)) return true;
  if (token.includes(REVIEW_NO_CHILD_TAG_PREFIX)) {
    return draftSelectedReviewTags.has(token);
  }
  if (token.includes("/")) return draftSelectedReviewTags.has(token);
  const childTokens = getReviewChildSelectionTokens(token);
  return (
    draftSelectedReviewTags.has(token) ||
    (childTokens.length > 0 && childTokens.every((childToken) => draftSelectedReviewTags.has(childToken)))
  );
}

function toggleReviewDraftToken(token, checked) {
  if (draftSelectedReviewTags.has(ALL_TAGS_TOKEN)) {
    draftSelectedReviewTags = new Set([
      ...getReviewAllAvailableTagKeys(),
      UNTAGGED_TOKEN
    ]);
  }

  if (token === UNTAGGED_TOKEN) {
    if (checked) draftSelectedReviewTags.add(token);
    else draftSelectedReviewTags.delete(token);
    return;
  }

  if (!token.includes("/") && !token.startsWith(REVIEW_NO_CHILD_TAG_PREFIX)) {
    const childTokens = getReviewChildSelectionTokens(token);
    if (checked) {
      draftSelectedReviewTags.add(token);
      childTokens.forEach((childToken) => draftSelectedReviewTags.add(childToken));
    } else {
      draftSelectedReviewTags.delete(token);
      childTokens.forEach((childToken) => draftSelectedReviewTags.delete(childToken));
    }
    return;
  }

  const parentName = getReviewTokenParentName(token);
  if (checked) {
    draftSelectedReviewTags.add(token);
    if (parentName) {
      const childTokens = getReviewChildSelectionTokens(parentName);
      if (childTokens.length > 0 && childTokens.every((childToken) => draftSelectedReviewTags.has(childToken))) {
        draftSelectedReviewTags.add(parentName);
      }
    }
  } else {
    draftSelectedReviewTags.delete(token);
    if (parentName) draftSelectedReviewTags.delete(parentName);
  }
}

function updateReviewDraftTagSummary() {
  if (!reviewTagMatchSummary) return;
  if (draftSelectedReviewTags.size === 0) {
    reviewTagMatchSummary.textContent = "未選択（0タグ）";
    return;
  }
  const matchedCount = getReviewTagMatchedCount(draftSelectedReviewTags);
  const labelCount = draftSelectedReviewTags.has(ALL_TAGS_TOKEN)
    ? getReviewAllAvailableTagKeys().length + 1
    : draftSelectedReviewTags.size;
  reviewTagMatchSummary.textContent = ` ${matchedCount}件（${labelCount}タグ）`;
}

function setReviewTagValidationMessage(message = "") {
  if (reviewTagValidationMsg) reviewTagValidationMsg.textContent = message;
}

function syncReviewTagModalCheckboxes() {
  if (!reviewTagModalList) return;
  const inputs = reviewTagModalList.querySelectorAll('input[type="checkbox"][data-tag-token]');
  inputs.forEach((input) => {
    const token = input.getAttribute("data-tag-token");
    if (token) input.checked = isReviewDraftTokenChecked(token);
  });
}

function renderReviewTagModalList() {
  if (!reviewTagModalList) return;
  reviewTagModalList.innerHTML = "";

  const createRow = (token, labelText, count, isChild, onToggle) => {
    const label = document.createElement("label");
    label.className = "tag-check-item" + (isChild ? " is-child" : "");

    const left = document.createElement("span");
    left.className = "tag-check-left";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.setAttribute("data-tag-token", token);
    checkbox.checked = isReviewDraftTokenChecked(token);
    checkbox.addEventListener("change", () => {
      onToggle(checkbox.checked);
      syncReviewTagModalCheckboxes();
      setReviewTagValidationMessage("");
      updateReviewDraftTagSummary();
    });

    const text = document.createElement("span");
    text.textContent = labelText;
    const countSpan = document.createElement("span");
    countSpan.className = "tag-check-count";
    countSpan.textContent = `${count}件`;
    left.append(checkbox, text);
    label.append(left, countSpan);
    return label;
  };

  const { parents, childMap } = parseTagHierarchy(getAllMergedRawTags());
  parents.forEach((parentName) => {
    const childTokens = getChildTokensForParent(parentName);
    const hasChildren = childTokens.length > 0;
    const noChildKey = getReviewNoChildTagKey(parentName);
    const noChildCount = getReviewTagMatchedCount(new Set([noChildKey]));
    const showNoChildRow = hasChildren && noChildCount > 0;
    const isExpanded = hasChildren && expandedReviewParentTags.has(parentName);

    const container = document.createElement("div");
    const row = document.createElement("div");
    row.className = "tag-parent-row";
    const parentLabel = createRow(
      parentName,
      `#${parentName}`,
      getReviewTagMatchedCount(new Set([parentName])),
      false,
      (checked) => {
        toggleReviewDraftToken(parentName, checked);
      }
    );
    row.appendChild(parentLabel);

    let childrenGroup = null;
    if (hasChildren) {
      const expandBtn = document.createElement("button");
      expandBtn.type = "button";
      expandBtn.className = "tag-expand-btn";
      expandBtn.textContent = isExpanded ? "▽" : "△";
      expandBtn.setAttribute("aria-expanded", String(isExpanded));
      expandBtn.setAttribute("aria-label", `${parentName}の子タグを${isExpanded ? "閉じる" : "開く"}`);

      childrenGroup = document.createElement("div");
      childrenGroup.className = "tag-children-group" + (isExpanded ? " is-expanded" : "");
      expandBtn.addEventListener("click", () => {
        const nextExpanded = !expandedReviewParentTags.has(parentName);
        if (nextExpanded) expandedReviewParentTags.add(parentName);
        else expandedReviewParentTags.delete(parentName);
        expandBtn.textContent = nextExpanded ? "▽" : "△";
        expandBtn.setAttribute("aria-expanded", String(nextExpanded));
        expandBtn.setAttribute(
          "aria-label",
          `${parentName}の子タグを${nextExpanded ? "閉じる" : "開く"}`
        );
        childrenGroup.classList.toggle("is-expanded", nextExpanded);
      });

      childTokens.forEach((childToken) => {
        const childName = childToken.slice(childToken.indexOf("/") + 1);
        childrenGroup.appendChild(
          createRow(
            childToken,
            `└ #${childName}`,
            getReviewTagMatchedCount(new Set([childToken])),
            true,
            (checked) => {
              toggleReviewDraftToken(childToken, checked);
            }
          )
        );
      });
      if (showNoChildRow) {
        childrenGroup.appendChild(
          createRow(
            noChildKey,
            "└ 未設定",
            noChildCount,
            true,
            (checked) => {
              toggleReviewDraftToken(noChildKey, checked);
            }
          )
        );
      }
      row.appendChild(expandBtn);
    }

    container.appendChild(row);
    if (childrenGroup) container.appendChild(childrenGroup);
    reviewTagModalList.appendChild(container);
  });

  reviewTagModalList.appendChild(
    createRow(
      UNTAGGED_TOKEN,
      "タグ未設定",
      getReviewTagMatchedCount(new Set([UNTAGGED_TOKEN])),
      false,
      (checked) => toggleReviewDraftToken(UNTAGGED_TOKEN, checked)
    )
  );
  updateReviewDraftTagSummary();
}

function openReviewTagModal() {
  draftSelectedReviewTags = new Set(selectedReviewTags);
  expandedReviewParentTags = collectReviewExpandedParentsFromDraft();
  setReviewTagValidationMessage("");
  renderReviewTagModalList();
  if (reviewTagModalBackdrop) {
    reviewTagModalBackdrop.classList.add("is-open");
    closeReviewTagModalBtn?.focus();
  }
}

function closeReviewTagModal() {
  setReviewTagValidationMessage("");
  if (reviewTagModalBackdrop) {
    reviewTagModalBackdrop.classList.remove("is-open");
    openReviewTagModalBtn?.focus();
  }
}

async function applyReviewTagModalSelection() {
  if (draftSelectedReviewTags.size === 0) {
    setReviewTagValidationMessage("タグを1つ以上選んでください");
    return;
  }
  setReviewTagValidationMessage("");
  selectedReviewTags = new Set(draftSelectedReviewTags);
  updateSelectedReviewTagsBadge();
  saveReviewSelectionPref(REVIEW_SELECTED_TAGS_KEY, Array.from(selectedReviewTags));
  if (reviewFormat === "quiz") await refreshAllKnownItemsForQuiz();
  rebuildSession();
  closeReviewTagModal();
}

function clearQuizTimer() {
  if (quizTimerId !== null) {
    window.clearInterval(quizTimerId);
    quizTimerId = null;
  }
  if (quizRafId !== null) {
    window.cancelAnimationFrame(quizRafId);
    quizRafId = null;
  }
}

async function loadQuizPrefs() {
  if (!hasReviewLocalStorage()) return;
  try {
    const prefs = await getReviewStorage({
      [REVIEW_FORMAT_KEY]: "flashcard",
      [QUIZ_TIME_LIMIT_KEY]: DEFAULT_QUIZ_TIME_LIMIT
    });
    reviewFormat = prefs[REVIEW_FORMAT_KEY] === "quiz" ? "quiz" : "flashcard";

    const rawTimeLimit = Number(prefs[QUIZ_TIME_LIMIT_KEY]);
    quizTimeLimitSec =
      Number.isFinite(rawTimeLimit) && rawTimeLimit >= 3
        ? Math.min(120, Math.round(rawTimeLimit))
        : DEFAULT_QUIZ_TIME_LIMIT;
  } catch (error) {
    console.error("Failed to load quiz settings.", error);
  }
}

async function saveQuizPreference(values) {
  if (!hasReviewLocalStorage()) return;
  try {
    await setReviewStorage(values);
  } catch (error) {
    console.error("Failed to save quiz settings.", error);
  }
}

function syncReviewFormatButtons() {
  const isQuiz = reviewFormat === "quiz";
  if (modeFlashcardBtn) {
    modeFlashcardBtn.classList.toggle("is-inactive", isQuiz);
    modeFlashcardBtn.setAttribute("aria-pressed", String(!isQuiz));
  }
  if (modeQuizBtn) {
    modeQuizBtn.classList.toggle("is-inactive", !isQuiz);
    modeQuizBtn.setAttribute("aria-pressed", String(isQuiz));
  }
  updateShortcutHint();
}

function isSessionFinished() {
  return Array.isArray(sessionQueue) && sessionQueue.length > 0 && currentIndex >= sessionQueue.length;
}

function updateShortcutHint() {
  if (!shortcutHint) return;
  if (reviewFormat === "quiz") {
    if (!quizStarted) {
      shortcutHint.textContent = "ショートカット: [Enter] 開始";
      return;
    }
    shortcutHint.textContent = "ショートカット: [1]〜[4] 回答 / [Enter]・[Space] 次へ / [E] 英語 / [J] 日本語";
  } else {
    if (!flashcardStarted) {
      shortcutHint.textContent = "ショートカット: [Enter] 開始";
      return;
    }
    if (isPracticeMode()) {
      shortcutHint.textContent = isAnswerRevealed
        ? "ショートカット: [Enter]・[Space] 次へ / [E] 英語 / [J] 日本語"
        : "ショートカット: [Space] 答え表示 / [E] 英語 / [J] 日本語";
    } else {
      shortcutHint.textContent = "ショートカット: [Space] 答え表示 / [1]〜[3] 評価 / [E] 英語 / [J] 日本語";
    }
  }
}

async function setReviewFormatMode(nextFormat) {
  reviewFormat = nextFormat === "quiz" ? "quiz" : "flashcard";
  syncReviewFormatButtons();
  await saveQuizPreference({ [REVIEW_FORMAT_KEY]: reviewFormat });

  clearQuizTimer();
  quizStarted = false;
  flashcardStarted = false;
  quizAnsweredCurrent = false;
  currentQuizOutcome = null;
  if (reviewFormat === "quiz") {
    await refreshAllKnownItemsForQuiz();
  }
  rebuildSession();
}

async function refreshAllKnownItemsForQuiz() {
  const hallOfFameItems =
    typeof getHallOfFameList === "function" ? await getHallOfFameList() : [];
  allKnownItemsForQuiz = [...allItems, ...(Array.isArray(hallOfFameItems) ? hallOfFameItems : [])];
}

function getChoiceTextForItem(item, choiceLang) {
  const { englishText, japaneseText } = getCardTexts(item);
  return choiceLang === "ja" ? japaneseText : englishText;
}

function isPhraseStyle(text) {
  const normalized = String(text || "").trim();
  return normalized.length >= 24 || /\s+/.test(normalized);
}

function getSymbolSignature(text) {
  const value = String(text || "");
  const kinds = [];
  if (/[〜～~]/.test(value)) kinds.push("tilde");
  if (/[（）()]/.test(value)) kinds.push("paren");
  if (/[【】\[\]「」『』]/.test(value)) kinds.push("bracket");
  if (/[・･]/.test(value)) kinds.push("cdot");
  return kinds.join("+");
}

function getNormalizedTagParts(rawTag) {
  const cleaned = String(rawTag || "").trim().replace(/^#+/, "");
  if (!cleaned) return null;
  if (!cleaned.includes("/")) {
    return { parent: cleaned, child: "", full: cleaned };
  }
  const slashIndex = cleaned.indexOf("/");
  const parent = cleaned.slice(0, slashIndex).trim();
  const child = cleaned.slice(slashIndex + 1).trim();
  if (!parent) return null;
  return {
    parent,
    child,
    full: child ? `${parent}/${child}` : parent
  };
}

function buildQuizOptionsForItem(targetItem, isEnToJa) {
  const choiceLang = isEnToJa ? "ja" : "en";
  const correctText = getChoiceTextForItem(targetItem, choiceLang).trim();
  const targetSymbolSig = getSymbolSignature(correctText);
  const targetParsedTags = (Array.isArray(targetItem.tags) ? targetItem.tags : [])
    .map(getNormalizedTagParts)
    .filter(Boolean);
  const targetFullTags = new Set(targetParsedTags.map((tag) => tag.full));
  const targetParentTags = new Set(targetParsedTags.map((tag) => tag.parent));
  const targetChildFullTags = new Set(
    targetParsedTags.filter((tag) => tag.child).map((tag) => tag.full)
  );
  const hasChildTag = targetChildFullTags.size > 0;
  const isTargetUntagged = targetFullTags.size === 0;
  const seenTexts = new Set([correctText.toLocaleLowerCase()]);
  const sameTagCandidates = [];
  const sameParentCandidates = [];
  const otherRegisteredCandidates = [];

  allKnownItemsForQuiz.forEach((candidate) => {
    if (!candidate || candidate.id === targetItem.id) return;
    const text = getChoiceTextForItem(candidate, choiceLang).trim();
    if (!text || seenTexts.has(text.toLocaleLowerCase())) return;

    const candidateParsedTags = (Array.isArray(candidate.tags) ? candidate.tags : [])
      .map(getNormalizedTagParts)
      .filter(Boolean);
    const candidateFullTags = new Set(candidateParsedTags.map((tag) => tag.full));
    const candidateParentTags = new Set(candidateParsedTags.map((tag) => tag.parent));

    if (hasChildTag) {
      const sharesChildTag = Array.from(targetChildFullTags).some((tag) =>
        candidateFullTags.has(tag)
      );
      const sharesParent = Array.from(targetParentTags).some((tag) =>
        candidateParentTags.has(tag)
      );
      if (sharesChildTag) {
        sameTagCandidates.push(text);
      } else if (sharesParent) {
        sameParentCandidates.push(text);
      } else {
        otherRegisteredCandidates.push(text);
      }
    } else if (isTargetUntagged) {
      if (candidateFullTags.size === 0) {
        sameTagCandidates.push(text);
      } else {
        otherRegisteredCandidates.push(text);
      }
    } else {
      const sharesExactTag = Array.from(targetFullTags).some((tag) =>
        candidateFullTags.has(tag)
      );
      const sharesParent = Array.from(targetParentTags).some((tag) =>
        candidateParentTags.has(tag)
      );
      if (sharesExactTag) {
        sameTagCandidates.push(text);
      } else if (sharesParent) {
        sameParentCandidates.push(text);
      } else {
        otherRegisteredCandidates.push(text);
      }
    }
  });

  const fallbackCandidates = FALLBACK_QUIZ_PAIRS
    .map((pair) => (choiceLang === "ja" ? pair.ja : pair.en))
    .filter((text) => !seenTexts.has(text.toLocaleLowerCase()));
  const targetLength = correctText.length;
  const targetIsPhrase = isPhraseStyle(correctText);
  const pickSimilar = (pool, needed) => {
    if (needed <= 0) return [];
    const ranked = pool
      .map((text) => {
        const sameSymbol = getSymbolSignature(text) === targetSymbolSig;
        const symbolPenalty = sameSymbol ? 0 : 20000;
        const phrasePenalty = isPhraseStyle(text) === targetIsPhrase ? 0 : 10000;
        const lengthDiff = Math.abs(text.length - targetLength);
        return {
          text,
          score: symbolPenalty + phrasePenalty + lengthDiff,
          tieBreaker: Math.random()
        };
      })
      .sort((a, b) => a.score - b.score || a.tieBreaker - b.tieBreaker);
    const picked = [];
    for (const candidate of ranked) {
      const key = candidate.text.toLocaleLowerCase();
      if (seenTexts.has(key)) continue;
      seenTexts.add(key);
      picked.push(candidate.text);
      if (picked.length === needed) break;
    }
    return picked;
  };

  const distractors = [];
  for (const pool of [
    sameTagCandidates,
    sameParentCandidates,
    otherRegisteredCandidates,
    fallbackCandidates
  ]) {
    distractors.push(...pickSimilar(pool, 3 - distractors.length));
    if (distractors.length === 3) break;
  }

  const options = [
    { text: correctText, correct: true },
    ...distractors.map((text) => ({ text, correct: false }))
  ];
  for (let index = options.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [options[index], options[swapIndex]] = [options[swapIndex], options[index]];
  }
  return {
    options: options.map((option) => option.text),
    correctIndex: Math.max(0, options.findIndex((option) => option.correct))
  };
}

function isPracticeMode() {
  return Boolean(studyModeSelect && studyModeSelect.value === "practice");
}

const PRACTICE_MODE_DESCRIPTION =
  "練習モードではSRSの進捗や殿堂入りカウントは保存されません。何度でも気軽に練習できます。";
const SRS_MODE_DESCRIPTION =
  "制限時間内の正解は「3日後」、時間切れ後の正解は「1日後」、不正解は「約10分後」に再出現します。";

function getCushionDescription() {
  return isPracticeMode() ? PRACTICE_MODE_DESCRIPTION : SRS_MODE_DESCRIPTION;
}

async function saveQuizTimeLimitInputIfPresent() {
  const input = document.getElementById("quizTimeLimitInput");
  if (!input) return;
  const rawValue = Number(input.value);
  quizTimeLimitSec =
    Number.isFinite(rawValue) && rawValue >= 3
      ? Math.min(120, Math.round(rawValue))
      : DEFAULT_QUIZ_TIME_LIMIT;
  input.value = String(quizTimeLimitSec);
  await saveQuizPreference({ [QUIZ_TIME_LIMIT_KEY]: quizTimeLimitSec });
}

async function startQuizSession() {
  if (reviewFormat !== "quiz" || quizStarted) return;
  await saveQuizTimeLimitInputIfPresent();
  await refreshAllKnownItemsForQuiz();
  quizStarted = true;
  rebuildSession();
}

function startFlashcardSession() {
  if (reviewFormat === "quiz" || flashcardStarted) return;
  flashcardStarted = true;
  rebuildSession();
}

function renderQuizCushion() {
  clearQuizTimer();
  updateShortcutHint();
  cardStage.innerHTML = "";

  const scoped = getTagFilteredItems();
  const dueCount = scoped.filter((item) => isCardDue(item)).length;
  progressText.textContent = "準備中";
  dueSummaryText.textContent = `要復習 ${dueCount} / ${scoped.length}件`;

  const box = document.createElement("div");
  box.className = "quiz-cushion-box";
  const title = document.createElement("h2");
  title.textContent = "💡4択クイズモード";
  const description = document.createElement("p");
  description.textContent = getCushionDescription();
  const setting = document.createElement("div");
  setting.className = "quiz-time-setting";
  const label = document.createElement("label");
  label.htmlFor = "quizTimeLimitInput";
  label.textContent = "制限時間:";
  const input = document.createElement("input");
  input.id = "quizTimeLimitInput";
  input.className = "quiz-time-input";
  input.type = "number";
  input.min = "3";
  input.max = "120";
  input.value = String(quizTimeLimitSec);
  const unit = document.createElement("span");
  unit.textContent = "秒";
  input.addEventListener("change", saveQuizTimeLimitInputIfPresent);
  setting.append(label, input, unit);

  const startButton = document.createElement("button");
  startButton.type = "button";
  startButton.className = "btn-primary";
  startButton.style.padding = "12px 24px";
  startButton.style.fontSize = "15px";
  startButton.textContent = "クイズを始める";
  startButton.addEventListener("click", startQuizSession);

  box.append(title, description, setting, document.createElement("br"), startButton);
  cardStage.appendChild(box);
}

function renderFlashcardCushion() {
  clearQuizTimer();
  updateShortcutHint();
  cardStage.innerHTML = "";

  const scoped = getTagFilteredItems();
  const dueCount = scoped.filter((item) => isCardDue(item)).length;
  progressText.textContent = "準備中";
  dueSummaryText.textContent = `要復習 ${dueCount} / ${scoped.length}件`;

  const box = document.createElement("div");
  box.className = "quiz-cushion-box";
  const title = document.createElement("h2");
  title.textContent = "🃏フラッシュカード";
  const description = document.createElement("p");
  description.textContent = getCushionDescription();
  box.append(title, description);

  const startButton = document.createElement("button");
  startButton.type = "button";
  startButton.className = "btn-primary";
  startButton.style.padding = "12px 24px";
  startButton.style.fontSize = "15px";
  startButton.textContent = "カードを始める";
  startButton.addEventListener("click", startFlashcardSession);
  box.appendChild(startButton);

  cardStage.appendChild(box);
}

function startQuizCountdown(timerValue, elapsedFillEl) {
  clearQuizTimer();
  quizIsExpired = false;
  quizRemainingSec = quizTimeLimitSec;
  quizDurationMs = Math.max(1000, quizTimeLimitSec * 1000);
  quizStartedAtMs = Date.now();
  quizDeadlineMs = quizStartedAtMs + quizDurationMs;
  quizProgressRatio = 0;

  if (elapsedFillEl) elapsedFillEl.style.width = "0%";

  const renderTime = () => {
    if (quizAnsweredCurrent) return;
    quizRemainingSec = Math.max(0, Math.ceil((quizDeadlineMs - Date.now()) / 1000));
    timerValue.classList.remove("urgent", "expired");
    if (quizRemainingSec === 0) {
      quizIsExpired = true;
      timerValue.textContent = "⏰ 時間切れ";
      timerValue.classList.add("expired");
      if (quizTimerId !== null) {
        window.clearInterval(quizTimerId);
        quizTimerId = null;
      }
      return;
    }
    timerValue.textContent = `⏱ 残り ${quizRemainingSec} 秒`;
    if (quizRemainingSec <= 3) timerValue.classList.add("urgent");
  };

  const stepElapsedBar = () => {
    if (quizAnsweredCurrent) {
      quizRafId = null;
      return;
    }
    const ratio = Math.min(1, Math.max(0, (Date.now() - quizStartedAtMs) / quizDurationMs));
    quizProgressRatio = ratio;
    if (elapsedFillEl) {
      elapsedFillEl.style.width = `${(ratio * 100).toFixed(2)}%`;
    }
    if (ratio < 1) {
      quizRafId = window.requestAnimationFrame(stepElapsedBar);
    } else {
      quizRafId = null;
    }
  };

  renderTime();
  if (quizRemainingSec > 0) {
    quizTimerId = window.setInterval(renderTime, 200);
  }
  quizRafId = window.requestAnimationFrame(stepElapsedBar);
}

async function handleSelectQuizOption(selectedIndex) {
  if (quizAnsweredCurrent || selectedIndex < 0 || selectedIndex >= currentQuizOptions.length) return;
  const item = sessionQueue[currentIndex];
  if (!item) return;

  quizAnsweredCurrent = true;
  clearQuizTimer();
  currentQuizSelectedIndex = selectedIndex;
  const isCorrect = selectedIndex === currentQuizCorrectIndex;
  const isWithinTimeLimit = !quizIsExpired && Date.now() <= quizDeadlineMs;
  quizIsExpired = !isWithinTimeLimit;
  if (quizIsExpired) quizRemainingSec = 0;
  quizProgressRatio = isWithinTimeLimit
    ? Math.min(1, Math.max(0, (Date.now() - quizStartedAtMs) / quizDurationMs))
    : 1;
  await incrementTodayLearnedCount();

  const practice = isPracticeMode();
  let result = null;
  let updateFailed = false;

  if (!practice) {
    isSavingReviewSrs = true;
    try {
      result = await updateFavoriteQuizSrs(item.id, isCorrect, isWithinTimeLimit);
    } catch (error) {
      console.error("Failed to update quiz review progress.", error);
      updateFailed = true;
    } finally {
      window.setTimeout(() => {
        isSavingReviewSrs = false;
      }, 0);
    }
    if (result && result.ok && result.item) {
      const itemIndex = allItems.findIndex((candidate) => candidate.id === item.id);
      if (itemIndex >= 0 && !result.hallOfFameMoved) allItems[itemIndex] = result.item;
      sessionQueue[currentIndex] = result.item;
    } else if (result && !result.ok) {
      updateFailed = true;
    }
  }

  currentQuizOutcome = {
    isCorrect,
    isWithinTimeLimit,
    isPractice: practice,
    rating: result ? result.rating : isCorrect ? (isWithinTimeLimit ? "easy" : "good") : "again",
    hallOfFameMoved: practice ? false : Boolean(result && result.hallOfFameMoved),
    quizEasyStreak:
      !practice && result && typeof result.quizEasyStreak === "number" ? result.quizEasyStreak : 0,
    updateFailed
  };
  if (currentQuizOutcome.hallOfFameMoved) {
    allItems = allItems.filter((candidate) => candidate.id !== item.id);
    await refreshAllKnownItemsForQuiz();
    await updateReviewHallOfFameBanner();
  }
  renderQuizQuestionCard();
}

function advanceQuizNext() {
  if (!quizAnsweredCurrent || !currentQuizOutcome) return;
  const item = sessionQueue[currentIndex];
  if (!item) return;
  cancelAnswerScrollAnimation();
  if (currentQuizOutcome.isCorrect) {
    completedCount += 1;
  } else {
    sessionQueue.push(item);
  }
  currentIndex += 1;
  quizAnsweredCurrent = false;
  currentQuizOutcome = null;
  currentQuizSelectedIndex = -1;
  renderQuizQuestionCard();
}

function renderQuizQuestionCard(options = {}) {
  const shouldAutoSpeak = options.autoSpeak !== false;
  const isLightTheme = document.body.classList.contains("light-theme");
  clearQuizTimer();
  updateShortcutHint();
  cardStage.innerHTML = "";
  if (!quizStarted) {
    renderQuizCushion();
    return;
  }

  const totalInSession = sessionQueue.length;
  if (totalInSession === 0) {
    progressText.textContent = "出題カード 0件";
    const empty = document.createElement("div");
    empty.className = "empty-box";
    const message = document.createElement("p");
    message.textContent =
      allItems.length === 0
        ? "お気に入りがまだ登録されていません。"
        : "この条件で出題できるカードがありません。";
    const backButton = document.createElement("button");
    backButton.type = "button";
    backButton.className = "btn-sub quiz-settings-back-btn";
    backButton.textContent = "クイズ設定画面に戻る";
    backButton.addEventListener("click", () => {
      quizStarted = false;
      renderQuizCushion();
    });
    empty.append(message, backButton);
    cardStage.appendChild(empty);
    return;
  }

  if (currentIndex >= totalInSession) {
    progressText.textContent = `完了 ${completedCount} / ${totalInSession}件`;
    const doneBox = document.createElement("div");
    doneBox.className = "empty-box";
    const message = document.createElement("p");
    message.textContent = `4択クイズセッション（${completedCount}件正解）が完了しました！`;
    const restartButton = document.createElement("button");
    restartButton.type = "button";
    restartButton.className = "btn-primary";
    restartButton.textContent = "もう一度クイズを始める";
    restartButton.addEventListener("click", async () => {
      allItems = await getFavorites();
      await refreshAllKnownItemsForQuiz();
      rebuildSession();
    });
    doneBox.append(message, restartButton);
    cardStage.appendChild(doneBox);
    return;
  }

  const item = sessionQueue[currentIndex];
  const { englishText, japaneseText } = getCardTexts(item);
  const isEnToJa = directionSelect.value === "en-to-ja";
  const questionText = isEnToJa ? englishText : japaneseText;
  const questionLang = isEnToJa ? "en-US" : "ja-JP";
  const answerLang = isEnToJa ? "ja-JP" : "en-US";
  if (currentQuizOutcome === null) {
    quizAnsweredCurrent = false;
    currentQuizSelectedIndex = -1;
    const builtOptions = buildQuizOptionsForItem(item, isEnToJa);
    currentQuizOptions = builtOptions.options;
    currentQuizCorrectIndex = builtOptions.correctIndex;
  }
  progressText.textContent =
    `出題中 ${currentIndex + 1} / ${totalInSession}件（正解 ${completedCount}件）`;

  const card = document.createElement("div");
  card.className = "flashcard";
  const timerBar = document.createElement("div");
  timerBar.className = "quiz-timer-bar";
  const elapsedTrack = document.createElement("div");
  elapsedTrack.className = "quiz-elapsed-track";
  const elapsedFill = document.createElement("div");
  elapsedFill.className = "quiz-elapsed-fill";
  elapsedTrack.appendChild(elapsedFill);
  const timerValue = document.createElement("span");
  timerValue.className = "quiz-timer-value";
  timerBar.append(elapsedTrack, timerValue);
  card.appendChild(timerBar);

  const questionSection = document.createElement("div");
  questionSection.className = "side-section";
  const questionLabel = document.createElement("div");
  questionLabel.className = "side-label";
  const questionTitle = document.createElement("span");
  questionTitle.textContent = isEnToJa ? "問題（ENGLISH）" : "問題（JAPANESE）";
  const questionSpeakButton = document.createElement("button");
  questionSpeakButton.type = "button";
  questionSpeakButton.className = "btn-primary speak-mini-btn";
  if (isEnToJa) questionSpeakButton.classList.add("speak-en-action");
  else questionSpeakButton.classList.add("speak-ja-action");
  questionSpeakButton.textContent = isEnToJa ? "🔊 発音（EN）" : "🔊 発音（JA）";
  questionSpeakButton.addEventListener("click", () => speakText(questionText, questionLang));
  questionLabel.append(questionTitle, questionSpeakButton);
  const question = document.createElement("div");
  question.className = "main-text";
  question.textContent = questionText;
  questionSection.append(questionLabel, question);
  card.appendChild(questionSection);

  const optionsGrid = document.createElement("div");
  optionsGrid.className = "quiz-options-grid";
  currentQuizOptions.forEach((optionText, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quiz-option-btn";
    if (currentQuizOutcome) {
      button.disabled = true;
      if (index === currentQuizCorrectIndex) button.classList.add("is-correct");
      else if (index === currentQuizSelectedIndex && !currentQuizOutcome.isCorrect) {
        button.classList.add("is-wrong");
      }
    }
    const keyBadge = document.createElement("span");
    keyBadge.className = "quiz-option-key";
    keyBadge.textContent = String(index + 1);
    const text = document.createElement("span");
    text.textContent = optionText;
    button.append(keyBadge, text);
    button.addEventListener("click", () => handleSelectQuizOption(index));
    optionsGrid.appendChild(button);
  });
  card.appendChild(optionsGrid);

  if (currentQuizOutcome) {
    const feedback = document.createElement("div");
    feedback.className = "quiz-feedback-box";
    const status = document.createElement("div");
    status.className = "quiz-feedback-status";
    if (currentQuizOutcome.isPractice) {
      if (!currentQuizOutcome.isCorrect) {
        status.style.color = isLightTheme ? "#d12a2a" : "#f87171";
        status.textContent = "❌ 不正解…";
      } else if (currentQuizOutcome.isWithinTimeLimit) {
        status.style.color = isLightTheme ? "#00b140" : "#4ade80";
        status.textContent = "⭕ 制限時間内に正解！";
      } else {
        status.style.color = isLightTheme ? "#049ce0" : "#38bdf8";
        status.textContent = "⭕ 時間切れ後ですが正解！";
      }
    } else if (currentQuizOutcome.hallOfFameMoved) {
      status.style.color = "#facc15";
      status.textContent = `🏆 正解！「${englishText}」が殿堂入りしました！`;
    } else if (!currentQuizOutcome.isCorrect) {
      status.style.color = isLightTheme ? "#d12a2a" : "#f87171";
      status.textContent = "❌ 不正解…もう一度出題されます";
    } else if (currentQuizOutcome.isWithinTimeLimit) {
      status.style.color = isLightTheme ? "#00b140" : "#4ade80";
      status.textContent = `⭕ 制限時間内に正解！（${currentQuizOutcome.quizEasyStreak}/4回）`;
    } else {
      status.style.color = isLightTheme ? "#049ce0" : "#38bdf8";
      status.textContent = "⭕ 時間切れ後ですが正解！";
    }
    feedback.appendChild(status);

    const answerRow = document.createElement("div");
    answerRow.style.cssText =
      "display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-top:12px;";
    const pair = document.createElement("div");
    pair.className = "sub-text";
    pair.textContent = `答え: ${isEnToJa ? japaneseText : englishText}`;
    const answerSpeakButton = document.createElement("button");
    answerSpeakButton.type = "button";
    answerSpeakButton.className = "btn-accent speak-mini-btn";
    answerSpeakButton.textContent = isEnToJa ? "🔊 発音（JA）" : "🔊 発音（EN）";
    answerSpeakButton.addEventListener("click", () =>
      speakText(isEnToJa ? japaneseText : englishText, answerLang)
    );
    answerRow.append(pair, answerSpeakButton);
    feedback.appendChild(answerRow);

    const memo = String(item.memo || "").trim();
    if (memo) {
      const memoBox = document.createElement("div");
      memoBox.className = "memo-back-box";
      appendHighlightedMemo(memoBox, "📝 メモ: ", memo);
      feedback.appendChild(memoBox);
    }
    if (currentQuizOutcome.updateFailed) {
      const warning = document.createElement("div");
      warning.className = "sub-text";
      warning.style.color = "#fca5a5";
      warning.textContent = "復習結果を保存できませんでした。もう一度開いて状態を確認してください。";
      feedback.appendChild(warning);
    }
    const nextButton = document.createElement("button");
    nextButton.type = "button";
    nextButton.className = "quiz-next-btn";
    nextButton.textContent = "次の問題へ";
    nextButton.addEventListener("click", advanceQuizNext);
    feedback.appendChild(nextButton);
    card.appendChild(feedback);
  }

  cardStage.appendChild(card);
  if (currentQuizOutcome) {
    scrollToPageBottomIfContentOverflows(card.querySelector(".quiz-feedback-box"));
  }
  if (currentQuizOutcome) {
    elapsedFill.style.width = `${(quizProgressRatio * 100).toFixed(2)}%`;
    timerValue.textContent = quizIsExpired
      ? "時間切れ（回答済）"
      : `残り ${quizRemainingSec}秒（回答済）`;
    if (shouldAutoSpeak) {
      if (isEnToJa) {
        autoSpeakByLanguage(false, japaneseText);
      } else {
        autoSpeakByLanguage(true, englishText);
      }
    }
  } else {
    startQuizCountdown(timerValue, elapsedFill);
    if (shouldAutoSpeak) {
      if (isEnToJa) {
        autoSpeakByLanguage(true, englishText);
      } else {
        autoSpeakByLanguage(false, japaneseText);
      }
    }
  }
}

function rebuildSession(options = {}) {
  const mode = studyModeSelect.value;
  const scoped = getTagFilteredItems();
  const nowMs = Date.now();
  const dueItems = scoped.filter((item) => isCardDue(item, nowMs));
  const baseItems = mode === "srs" ? [...dueItems] : [...scoped];
  const sessionItems = reviewShuffleMode === "on"
    ? shuffleReviewArray(baseItems)
    : reviewShuffleMode === "weak" && typeof compareFavoriteWeakness === "function"
      ? [...baseItems].sort(compareFavoriteWeakness)
      : baseItems;

  dueSummaryText.textContent = `要復習 ${dueItems.length} / ${scoped.length}件`;

  if (reviewFormat === "quiz") {
    if (!quizStarted) {
      renderQuizCushion();
      return;
    }
    sessionQueue = sessionItems;
    currentIndex = 0;
    completedCount = 0;
    quizAnsweredCurrent = false;
    currentQuizOutcome = null;
    renderQuizQuestionCard(options);
    return;
  }

  clearQuizTimer();
  if (!flashcardStarted) {
    renderFlashcardCushion();
    return;
  }
  sessionQueue = sessionItems;
  currentIndex = 0;
  completedCount = 0;
  isAnswerRevealed = false;
  renderCurrentCard(options);
}

function formatNextIntervalPreview(item, rating) {
  const preview = computeNextSrsState(item.srs, rating);
  if (preview.intervalDays < 1) {
    const mins = Math.max(1, Math.round(preview.intervalDays * 24 * 60));
    return `約${mins}分後`;
  }
  return `${Math.round(preview.intervalDays)}日後`;
}

function buildOrderedCardTags(rawTags) {
  const tags = Array.isArray(rawTags) ? rawTags : [];
  const parentSet = new Set();
  const childrenByParent = new Map();

  tags.forEach((rawTag) => {
    const cleaned = String(rawTag || "").trim().replace(/^#+/, "");
    if (!cleaned) return;

    if (cleaned.includes("/")) {
      const slashIndex = cleaned.indexOf("/");
      const parentName = cleaned.slice(0, slashIndex).trim();
      const childName = cleaned.slice(slashIndex + 1).trim();
      if (parentName) {
        parentSet.add(parentName);
        if (childName) {
          if (!childrenByParent.has(parentName)) childrenByParent.set(parentName, new Set());
          childrenByParent.get(parentName).add(childName);
        }
      }
    } else {
      parentSet.add(cleaned);
    }
  });

  const orderedParents = sortParentTagsByOrder(Array.from(parentSet));
  const ordered = [];
  orderedParents.forEach((parentName) => {
    ordered.push({ name: parentName, isChild: false });
    const childNames = childrenByParent.has(parentName)
      ? sortChildNamesByOrder(parentName, Array.from(childrenByParent.get(parentName)))
      : [];
    childNames.forEach((childName) => {
      if (childName !== parentName) {
        ordered.push({ name: childName, isChild: true });
      }
    });
  });
  return ordered;
}

function renderCurrentCard(options = {}) {
  const shouldAutoSpeak = options.autoSpeak !== false;
  updateShortcutHint();
  cardStage.innerHTML = "";
  if (!flashcardStarted) {
    renderFlashcardCushion();
    return;
  }

  const totalInSession = sessionQueue.length;
  if (totalInSession === 0) {
    progressText.textContent = "出題カード 0件";

    const empty = document.createElement("div");
    empty.className = "empty-box";

    const msg = document.createElement("p");
    if (allItems.length === 0) {
      msg.textContent = "お気に入りがまだ登録されていません。";
    } else if (studyModeSelect.value === "srs") {
      msg.textContent = "この条件で今すぐ復習すべきカードはありません！\nスケジュールに関係なく練習したい場合は「手動復習」に切り替えてください。";
    } else {
      msg.textContent = "選択中のタグに該当するカードがありません。";
    }
    empty.appendChild(msg);

    if (allItems.length > 0 && studyModeSelect.value === "srs") {
      const switchBtn = document.createElement("button");
      switchBtn.type = "button";
      switchBtn.className = "btn-primary";
      switchBtn.textContent = "手動復習に切り替える";
      switchBtn.addEventListener("click", () => {
        studyModeSelect.value = "manual";
        rebuildSession();
      });
      empty.appendChild(switchBtn);
    }

    cardStage.appendChild(empty);
    return;
  }

  if (currentIndex >= totalInSession) {
    progressText.textContent = `完了${completedCount} / ${totalInSession}件`;

    const doneBox = document.createElement("div");
    doneBox.className = "empty-box";

    const msg = document.createElement("p");
    msg.textContent = `今回の復習セッション（${completedCount}件）が完了しました！`;
    doneBox.appendChild(msg);

    const restartBtn = document.createElement("button");
    restartBtn.type = "button";
    restartBtn.className = "btn-primary";
    restartBtn.textContent = "もう一度セッションを開始";
    restartBtn.addEventListener("click", async () => {
      allItems = await getFavorites();
      rebuildSession();
    });
    doneBox.appendChild(restartBtn);

    cardStage.appendChild(doneBox);
    return;
  }

  const item = sessionQueue[currentIndex];
  const { englishText, japaneseText } = getCardTexts(item);
  const isEnToJa = directionSelect.value === "en-to-ja";

  const frontText = isEnToJa ? englishText : japaneseText;
  const frontLang = isEnToJa ? "en-US" : "ja-JP";
  const frontLabel = isEnToJa ? "表面（ENGLISH）" : "表面（JAPANESE）";

  const backText = isEnToJa ? japaneseText : englishText;
  const backLang = isEnToJa ? "ja-JP" : "en-US";
  const backLabel = isEnToJa ? "裏面（JAPANESE）" : "裏面（ENGLISH）";

  progressText.textContent = `進行中 ${currentIndex + 1} / ${totalInSession}件`;

  const card = document.createElement("div");
  card.className = "flashcard";

  // ヘッダー（タグ＆SRSステータス）
  const header = document.createElement("div");
  header.className = "card-header";

  const tagsWrap = document.createElement("div");
  tagsWrap.className = "card-tags";
  buildOrderedCardTags(item.tags).forEach(({ name, isChild }) => {
    const pill = document.createElement("span");
    pill.className = isChild ? "tag-pill is-child-tag" : "tag-pill is-parent-tag";
    pill.textContent = `#${name}`;
    tagsWrap.appendChild(pill);
  });

  const srsBadge = document.createElement("span");
  srsBadge.className = "srs-badge";
  const reps = item.srs && typeof item.srs.repetitions === "number" ? item.srs.repetitions : 0;
  srsBadge.textContent = reps === 0 ? "新規カード" : `復習回数: ${reps}回`;

  header.appendChild(tagsWrap);
  header.appendChild(srsBadge);

  // 表面エリア（見出し行の右側に再生ボタンを配置）
  const frontSection = document.createElement("div");
  frontSection.className = "side-section";

  const frontLabelRow = document.createElement("div");
  frontLabelRow.className = "side-label";
  const frontTitle = document.createElement("span");
  frontTitle.textContent = frontLabel;
  const frontSpeakBtn = document.createElement("button");
  frontSpeakBtn.type = "button";
  frontSpeakBtn.className = "btn-primary speak-mini-btn";
  if (isEnToJa) frontSpeakBtn.classList.add("speak-en-action");
  else frontSpeakBtn.classList.add("speak-ja-action");
  frontSpeakBtn.textContent = isEnToJa ? "🔊 発音（EN）" : "🔊 発音（JA）";
  frontSpeakBtn.addEventListener("click", () => speakText(frontText, frontLang));
  frontLabelRow.appendChild(frontTitle);
  frontLabelRow.appendChild(frontSpeakBtn);

  const frontTextDiv = document.createElement("div");
  frontTextDiv.className = "main-text";
  frontTextDiv.textContent = frontText;

  frontSection.appendChild(frontLabelRow);
  frontSection.appendChild(frontTextDiv);

  const bodyWrap = document.createElement("div");
  bodyWrap.appendChild(header);
  bodyWrap.appendChild(frontSection);

  // 裏面エリア（答え表示後・見出し行の右側に再生ボタンを配置）
  if (isAnswerRevealed) {
    const divider = document.createElement("div");
    divider.className = "divider";
    bodyWrap.appendChild(divider);

    const backSection = document.createElement("div");
    backSection.className = "side-section";

    const backLabelRow = document.createElement("div");
    backLabelRow.className = "side-label";
    const backTitle = document.createElement("span");
    backTitle.textContent = backLabel;
    const backSpeakBtn = document.createElement("button");
    backSpeakBtn.type = "button";
    backSpeakBtn.className = "btn-accent speak-mini-btn";
    backSpeakBtn.textContent = isEnToJa ? "🔊 発音（JA）" : "🔊 発音（EN）";
    backSpeakBtn.addEventListener("click", () => speakText(backText, backLang));
    backLabelRow.appendChild(backTitle);
    backLabelRow.appendChild(backSpeakBtn);

    const backTextDiv = document.createElement("div");
    backTextDiv.className = "sub-text";
    backTextDiv.textContent = backText;

    backSection.appendChild(backLabelRow);
    backSection.appendChild(backTextDiv);
    const memoText = String((item && item.memo) || "").trim();
    if (memoText) {
      const memoBox = document.createElement("div");
      memoBox.className = "memo-back-box";
      appendHighlightedMemo(memoBox, "📝 メモ: ", memoText);
      backSection.appendChild(memoBox);
    }
    bodyWrap.appendChild(backSection);
  }

  // 下部アクション（答えを見る / 3段階評価）
  const actionsDiv = document.createElement("div");
  actionsDiv.className = "card-actions";

  if (!isAnswerRevealed) {
    const revealBtn = document.createElement("button");
    revealBtn.type = "button";
    revealBtn.className = "reveal-btn";
    revealBtn.textContent = "答えを表示する";
    revealBtn.addEventListener("click", () => {
      isAnswerRevealed = true;
      renderCurrentCard();
    });
    actionsDiv.appendChild(revealBtn);
  } else {
    if (isPracticeMode()) {
      const nextButton = document.createElement("button");
      nextButton.type = "button";
      nextButton.className = "quiz-next-btn";
      nextButton.textContent = "次の問題へ";
      nextButton.addEventListener("click", advancePracticeCard);
      actionsDiv.appendChild(nextButton);
    } else {
      const grid = document.createElement("div");
      grid.className = "rating-grid";

      const ratings = [
        { key: "again", label: "もう一度", cls: "rate-again" },
        { key: "good", label: "普通", cls: "rate-good" },
        { key: "easy", label: "簡単", cls: "rate-easy" }
      ];

      ratings.forEach((r) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `rate-btn ${r.cls}`;
        const titleSpan = document.createElement("span");
        titleSpan.textContent = r.label;
        const subSmall = document.createElement("small");
        subSmall.textContent = formatNextIntervalPreview(item, r.key);
        btn.appendChild(titleSpan);
        btn.appendChild(subSmall);

        btn.addEventListener("click", async () => {
          await handleRateCard(r.key);
        });
        grid.appendChild(btn);
      });

      actionsDiv.appendChild(grid);
    }
  }

  card.appendChild(bodyWrap);
  card.appendChild(actionsDiv);
  cardStage.appendChild(card);
  if (isAnswerRevealed) {
    scrollToPageBottomIfContentOverflows(actionsDiv);
  }

  if (shouldAutoSpeak) {
    if (!isAnswerRevealed) {
      if (isEnToJa) {
        autoSpeakByLanguage(true, englishText);
      } else {
        autoSpeakByLanguage(false, japaneseText);
      }
    } else {
      if (isEnToJa) {
        autoSpeakByLanguage(false, japaneseText);
      } else {
        autoSpeakByLanguage(true, englishText);
      }
    }
  }
}

async function updateReviewHallOfFameBanner() {
  const banner = document.getElementById("reviewHallOfFameNotifyBanner");
  if (!banner || typeof getHallOfFameList !== "function") return;

  const hofList = await getHallOfFameList();
  const count = Array.isArray(hofList) ? hofList.length : 0;
  const threshold =
    typeof HALL_OF_FAME_NOTIFY_THRESHOLD === "number" ? HALL_OF_FAME_NOTIFY_THRESHOLD : 30;

  if (count >= threshold) {
    banner.textContent = `殿堂入りが${threshold}件以上貯まりました！データを出力して整理しましょう`;
    banner.style.display = "block";
  } else {
    banner.textContent = "";
    banner.style.display = "none";
  }
}

async function handleRateCard(rating) {
  const item = sessionQueue[currentIndex];
  if (!item) return;

  cancelAnswerScrollAnimation();
  await incrementTodayLearnedCount();

  if (!isPracticeMode()) {
    isSavingReviewSrs = true;
    let res;
    try {
      res = await updateFavoriteSrs(item.id, rating);
    } finally {
      window.setTimeout(() => {
        isSavingReviewSrs = false;
      }, 0);
    }

    if (res && res.hallOfFameMoved) {
      allItems = allItems.filter((i) => i.id !== item.id);
      completedCount += 1;
      currentIndex += 1;
      isAnswerRevealed = false;
      renderCurrentCard();
      await updateReviewHallOfFameBanner();

      const { englishText } = getCardTexts(item);
      const notice = document.createElement("div");
      notice.style.cssText =
        "margin-bottom:12px; padding:10px 14px; border-radius:8px; background:rgba(234,179,8,0.18); color:#fef08a; font-size:13px; font-weight:700;";
      notice.textContent = `🏆「${englishText}」が殿堂入りしました！`;
      cardStage.prepend(notice);
      return;
    }

    if (res && res.ok && res.item) {
      const idx = allItems.findIndex((i) => i.id === item.id);
      if (idx >= 0) {
        allItems[idx] = res.item;
      }
      sessionQueue[currentIndex] = res.item;
    }
  }

  if (rating === "again") {
    sessionQueue.push(sessionQueue[currentIndex]);
  } else {
    completedCount += 1;
  }

  currentIndex += 1;
  isAnswerRevealed = false;
  renderCurrentCard();
}

async function advancePracticeCard() {
  if (!isPracticeMode() || !sessionQueue[currentIndex]) return;

  cancelAnswerScrollAnimation();
  await incrementTodayLearnedCount();
  completedCount += 1;
  currentIndex += 1;
  isAnswerRevealed = false;
  renderCurrentCard();
}

studyModeSelect.addEventListener("change", () => {
  saveReviewSelectionPref(REVIEW_STUDY_MODE_KEY, studyModeSelect.value);
  rebuildSession();
});
openReviewTagModalBtn?.addEventListener("click", openReviewTagModal);
closeReviewTagModalBtn?.addEventListener("click", closeReviewTagModal);
applyReviewTagModalBtn?.addEventListener("click", () => {
  void applyReviewTagModalSelection();
});
reviewTagModalBackdrop?.addEventListener("click", (event) => {
  if (event.target === reviewTagModalBackdrop) closeReviewTagModal();
});
selectAllReviewTagsBtn?.addEventListener("click", () => {
  draftSelectedReviewTags = new Set([
    ...getReviewAllAvailableTagKeys(),
    UNTAGGED_TOKEN
  ]);
  expandedReviewParentTags = collectReviewExpandedParentsFromDraft();
  setReviewTagValidationMessage("");
  renderReviewTagModalList();
});
clearReviewTagsBtn?.addEventListener("click", () => {
  draftSelectedReviewTags.clear();
  expandedReviewParentTags.clear();
  setReviewTagValidationMessage("");
  renderReviewTagModalList();
});
if (modeFlashcardBtn) {
  modeFlashcardBtn.addEventListener("click", () => setReviewFormatMode("flashcard"));
}
if (modeQuizBtn) {
  modeQuizBtn.addEventListener("click", () => setReviewFormatMode("quiz"));
}
directionSelect.addEventListener("change", () => {
  saveReviewSelectionPref(REVIEW_DIRECTION_KEY, directionSelect.value);
  isAnswerRevealed = false;
  if (reviewFormat === "quiz") renderQuizQuestionCard();
  else renderCurrentCard();
});

autoSpeakEnCheckbox.addEventListener("change", () => {
  saveAutoSpeakPref(REVIEW_AUTO_SPEAK_EN_KEY, autoSpeakEnCheckbox.checked);
});

autoSpeakJaCheckbox.addEventListener("change", () => {
  saveAutoSpeakPref(REVIEW_AUTO_SPEAK_JA_KEY, autoSpeakJaCheckbox.checked);
});

function openReviewSettingsModal() {
  syncReviewVoiceSettingsUI();
  if (reviewSettingsBackdrop) {
    reviewSettingsBackdrop.classList.add("is-open");
    closeReviewMenuBtn?.focus();
  }
}

function closeReviewSettingsModal() {
  if (reviewSettingsBackdrop) {
    reviewSettingsBackdrop.classList.remove("is-open");
    openReviewMenuBtn?.focus();
  }
}

openReviewMenuBtn?.addEventListener("click", openReviewSettingsModal);
closeReviewMenuBtn?.addEventListener("click", closeReviewSettingsModal);
reviewSettingsBackdrop?.addEventListener("click", (event) => {
  if (event.target === reviewSettingsBackdrop) {
    closeReviewSettingsModal();
  }
});

shuffleSelect?.addEventListener("change", () => {
  reviewShuffleMode = normalizeReviewShuffleMode(shuffleSelect.value);
  void saveReviewShufflePref();
  rebuildSession();
});

enVoiceSelect?.addEventListener("change", () => {
  reviewVoicePrefs.enVoice = enVoiceSelect.value;
  void saveReviewVoicePrefs();
  speakPreviewSample("en");
});

jaVoiceSelect?.addEventListener("change", () => {
  reviewVoicePrefs.jaVoice = jaVoiceSelect.value;
  void saveReviewVoicePrefs();
  speakPreviewSample("ja");
});

enRateRange?.addEventListener("input", () => {
  reviewVoicePrefs.enRate = clampReviewRate(enRateRange.value);
  if (enRateValue) enRateValue.textContent = `${reviewVoicePrefs.enRate.toFixed(2)}x`;
  speakPreviewSample("en");
});

jaRateRange?.addEventListener("input", () => {
  reviewVoicePrefs.jaRate = clampReviewRate(jaRateRange.value);
  if (jaRateValue) jaRateValue.textContent = `${reviewVoicePrefs.jaRate.toFixed(2)}x`;
  speakPreviewSample("ja");
});

enRateRange?.addEventListener("change", () => {
  void saveReviewVoicePrefs();
});

jaRateRange?.addEventListener("change", () => {
  void saveReviewVoicePrefs();
});

const openListeningFromReviewBtn = document.getElementById("openListeningFromReviewBtn");
if (hasChromeStorageLocal()) {
  backToListBtn?.addEventListener("click", () => {
    window.open(chrome.runtime.getURL("favorites.html"), "_blank");
  });
  if (openListeningFromReviewBtn) {
    openListeningFromReviewBtn.addEventListener("click", () => {
      window.open(chrome.runtime.getURL("listening.html"), "_blank");
    });
  }
} else {
  if (backToListBtn) {
    backToListBtn.addEventListener("click", () => {
      window.location.href = "favorites.html";
    });
  }
  if (openListeningFromReviewBtn) {
    openListeningFromReviewBtn.addEventListener("click", () => {
      window.location.href = "listening.html";
    });
  }
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && reviewTagModalBackdrop?.classList.contains("is-open")) {
    closeReviewTagModal();
    return;
  }
  if (e.key === "Escape" && reviewSettingsBackdrop?.classList.contains("is-open")) {
    closeReviewSettingsModal();
    return;
  }

  const isInputTarget =
    e.target && ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName);
  const isQuizTimeLimitInput =
    e.target && e.target.id === "quizTimeLimitInput";

  if (reviewFormat === "quiz" && !quizStarted) {
    if (e.code === "Space") {
      e.preventDefault();
      return;
    }
    if (e.key === "Enter" && (!isInputTarget || isQuizTimeLimitInput)) {
      e.preventDefault();
      startQuizSession();
    }
    return;
  }

  if (reviewFormat !== "quiz" && !flashcardStarted) {
    if (e.code === "Space") {
      e.preventDefault();
      return;
    }
    if (isInputTarget) return;
    if (e.key === "Enter") {
      e.preventDefault();
      startFlashcardSession();
    }
    return;
  }

  if (isInputTarget) return;
  if (isSessionFinished()) return;

  const currentItem = sessionQueue[currentIndex];
  if (!currentItem) return;

  if (reviewFormat === "quiz") {
    if (!quizAnsweredCurrent) {
      if (["1", "2", "3", "4"].includes(e.key)) {
        const selectedIndex = Number(e.key) - 1;
        if (selectedIndex < currentQuizOptions.length) {
          e.preventDefault();
          handleSelectQuizOption(selectedIndex);
        }
      } else if (e.key === "e" || e.key === "E") {
        handleSpeakShortcut("en", currentItem);
      } else if (e.key === "j" || e.key === "J") {
        handleSpeakShortcut("ja", currentItem);
      }
    } else if (e.key === "Enter" || e.code === "Space") {
      e.preventDefault();
      advanceQuizNext();
    } else if (e.key === "e" || e.key === "E") {
      handleSpeakShortcut("en", currentItem);
    } else if (e.key === "j" || e.key === "J") {
      handleSpeakShortcut("ja", currentItem);
    }
    return;
  }

  if (e.code === "Space") {
    e.preventDefault();
    if (!isAnswerRevealed) {
      isAnswerRevealed = true;
      renderCurrentCard();
    } else if (isPracticeMode()) {
      advancePracticeCard();
    }
  } else if (isAnswerRevealed && isPracticeMode() && e.key === "Enter") {
    e.preventDefault();
    advancePracticeCard();
  } else if (e.key === "e" || e.key === "E") {
    handleSpeakShortcut("en", currentItem);
  } else if (e.key === "j" || e.key === "J") {
    handleSpeakShortcut("ja", currentItem);
  } else if (isAnswerRevealed && !isPracticeMode() && e.key === "1") {
    handleRateCard("again");
  } else if (isAnswerRevealed && !isPracticeMode() && e.key === "2") {
    handleRateCard("good");
  } else if (isAnswerRevealed && !isPracticeMode() && e.key === "3") {
    handleRateCard("easy");
  }
});

async function initReviewPage() {
  loadVoices();
  if (window.speechSynthesis) {
    window.speechSynthesis.onvoiceschanged = () => {
      loadVoices();
      syncReviewVoiceSettingsUI();
    };
  }

  const [autoSpeakPrefs] = await Promise.all([
    loadAutoSpeakPrefs(),
    loadReviewShuffleAndVoicePrefs()
  ]);
  autoSpeakEnCheckbox.checked = autoSpeakPrefs.en;
  autoSpeakJaCheckbox.checked = autoSpeakPrefs.ja;
  syncReviewVoiceSettingsUI();

  [allItems, customTags, parentTagOrder, childTagOrder] = await Promise.all([
    getFavorites(),
    getCustomTags(),
    typeof getParentTagOrder === "function" ? getParentTagOrder() : Promise.resolve([]),
    typeof getChildTagOrder === "function" ? getChildTagOrder() : Promise.resolve({})
  ]);
  await Promise.all([loadQuizPrefs(), refreshAllKnownItemsForQuiz()]);
  syncReviewFormatButtons();

  const selectionPrefs = await loadReviewSelectionPrefs();
  const params = new URLSearchParams(window.location.search);
  const queryTag = params.get("tag");
  const initialMode = params.get("mode");
  if (initialMode === "manual" || initialMode === "srs" || initialMode === "practice") {
    studyModeSelect.value = initialMode;
  } else {
    studyModeSelect.value = selectionPrefs.mode;
  }
  directionSelect.value = selectionPrefs.direction;
  if (queryTag && queryTag.trim()) {
    const normalizedQueryTag = normalizeTagPath(queryTag);
    selectedReviewTags = sanitizeReviewTagSelection([
      normalizedQueryTag === ALL_TAGS_TOKEN
        ? ALL_TAGS_TOKEN
        : normalizedQueryTag === UNTAGGED_TOKEN
          ? UNTAGGED_TOKEN
          : normalizedQueryTag
    ]);
  } else {
    selectedReviewTags = sanitizeReviewTagSelection(selectionPrefs.selectedTags);
  }
  updateSelectedReviewTagsBadge();
  if (shuffleSelect) shuffleSelect.value = reviewShuffleMode;
  await loadDailyGoalAndLearned();
  await updateReviewHallOfFameBanner();
  updateShortcutHint();
  rebuildSession();

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(async (changes, areaName) => {
      if (areaName !== "local") return;
      const sharedPrefsChange = changes[SHARED_VOICE_PREFS_KEY];
      const sharedPrefs = sharedPrefsChange && sharedPrefsChange.newValue;
      if (
        sharedPrefs &&
        typeof sharedPrefs === "object" &&
        !isSavingSharedVoicePrefs
      ) {
        reviewVoicePrefs = {
          ...reviewVoicePrefs,
          enVoice: typeof sharedPrefs.enVoice === "string"
            ? sharedPrefs.enVoice
            : reviewVoicePrefs.enVoice,
          jaVoice: typeof sharedPrefs.jaVoice === "string"
            ? sharedPrefs.jaVoice
            : reviewVoicePrefs.jaVoice,
          enRate: clampReviewRate(sharedPrefs.enRate, reviewVoicePrefs.enRate),
          jaRate: clampReviewRate(sharedPrefs.jaRate, reviewVoicePrefs.jaRate)
        };
        syncReviewVoiceSettingsUI();
      }
      const favChange = changes[FAVORITES_STORAGE_KEY];
      const ignoreSelfFavChange = Boolean(favChange && isSavingReviewSrs);
      const externalFavChange = Boolean(favChange && !ignoreSelfFavChange);
      const tagsChanged = Boolean(
        changes[CUSTOM_TAGS_STORAGE_KEY] ||
        changes[PARENT_TAG_ORDER_STORAGE_KEY] ||
        changes[CHILD_TAG_ORDER_STORAGE_KEY] ||
        (externalFavChange &&
          haveFavoriteTagsChanged(favChange.oldValue, favChange.newValue))
      );
      if (tagsChanged || externalFavChange) {
        const [nextItems, nextCustomTags, nextParentOrder, nextChildOrder] = await Promise.all([
          externalFavChange ? getFavorites() : Promise.resolve(allItems),
          changes[CUSTOM_TAGS_STORAGE_KEY] ? getCustomTags() : Promise.resolve(customTags),
          changes[PARENT_TAG_ORDER_STORAGE_KEY] && typeof getParentTagOrder === "function"
            ? getParentTagOrder()
            : Promise.resolve(parentTagOrder),
          changes[CHILD_TAG_ORDER_STORAGE_KEY] && typeof getChildTagOrder === "function"
            ? getChildTagOrder()
            : Promise.resolve(childTagOrder)
        ]);
        allItems = Array.isArray(nextItems) ? nextItems : [];
        customTags = Array.isArray(nextCustomTags) ? nextCustomTags : [];
        parentTagOrder = Array.isArray(nextParentOrder) ? nextParentOrder : [];
        childTagOrder =
          nextChildOrder && typeof nextChildOrder === "object" ? nextChildOrder : {};
      }

      let selectionChanged = false;
      if (changes[REVIEW_SELECTED_TAGS_KEY] && Array.isArray(changes[REVIEW_SELECTED_TAGS_KEY].newValue)) {
        const nextSelection = sanitizeReviewTagSelection(changes[REVIEW_SELECTED_TAGS_KEY].newValue);
        selectionChanged =
          nextSelection.size !== selectedReviewTags.size ||
          Array.from(nextSelection).some((token) => !selectedReviewTags.has(token));
        selectedReviewTags = nextSelection;
        updateSelectedReviewTagsBadge();
        if (reviewTagModalBackdrop?.classList.contains("is-open")) {
          draftSelectedReviewTags = new Set(selectedReviewTags);
          expandedReviewParentTags = collectReviewExpandedParentsFromDraft();
        }
      } else if (tagsChanged) {
        const nextSelection = sanitizeReviewTagSelection(Array.from(selectedReviewTags));
        selectionChanged =
          nextSelection.size !== selectedReviewTags.size ||
          Array.from(nextSelection).some((token) => !selectedReviewTags.has(token));
        selectedReviewTags = nextSelection;
        updateSelectedReviewTagsBadge();
        if (reviewTagModalBackdrop?.classList.contains("is-open")) {
          draftSelectedReviewTags = new Set(selectedReviewTags);
          expandedReviewParentTags = collectReviewExpandedParentsFromDraft();
        }
      }

      let shuffleChanged = false;
      if (changes[REVIEW_SHUFFLE_KEY]) {
        const nextShuffleMode = normalizeReviewShuffleMode(changes[REVIEW_SHUFFLE_KEY].newValue);
        shuffleChanged = nextShuffleMode !== reviewShuffleMode;
        reviewShuffleMode = nextShuffleMode;
        if (shuffleSelect) shuffleSelect.value = reviewShuffleMode;
      }

      if (reviewTagModalBackdrop?.classList.contains("is-open")) {
        renderReviewTagModalList();
      }
      if (tagsChanged || selectionChanged || shuffleChanged) {
        rebuildSession({ autoSpeak: false });
      }
    });
  }
}

if (
  !hasChromeStorageLocal() &&
  (window.location.protocol === "https:" || window.location.protocol === "http:") &&
  "serviceWorker" in navigator
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

initReviewPage();
