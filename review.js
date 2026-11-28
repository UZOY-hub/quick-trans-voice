const REVIEW_AUTO_SPEAK_EN_KEY = "qtvReviewAutoSpeakEn";
const REVIEW_AUTO_SPEAK_JA_KEY = "qtvReviewAutoSpeakJa";
const REVIEW_DAILY_LEARNED_KEY = "qtvReviewDailyLearned";
const REVIEW_DAILY_GOAL_KEY = "qtvReviewDailyGoal";
const DEFAULT_DAILY_GOAL = 15;

const studyModeSelect = document.getElementById("studyModeSelect");
const tagFilterSelect = document.getElementById("tagFilterSelect");
const directionSelect = document.getElementById("directionSelect");
const autoSpeakEnCheckbox = document.getElementById("autoSpeakEnCheckbox");
const autoSpeakJaCheckbox = document.getElementById("autoSpeakJaCheckbox");
const progressText = document.getElementById("progressText");
const todayAddedSummaryText = document.getElementById("todayAddedSummaryText");
const dueSummaryText = document.getElementById("dueSummaryText");
const cardStage = document.getElementById("cardStage");
const backToListBtn = document.getElementById("backToListBtn");
const todayLearnedCountText = document.getElementById("todayLearnedCountText");
const todayGoalStatusText = document.getElementById("todayGoalStatusText");
const dailyGoalInput = document.getElementById("dailyGoalInput");
const dailyGoalProgress = document.getElementById("dailyGoalProgress");
const dailyGoalProgressFill = document.getElementById("dailyGoalProgressFill");

let voiceSettings = {
  customVoiceEn: "",
  customVoiceJa: "",
  speechRate: 0.98
};
let cachedVoices = [];

let allItems = [];
let customTags = [];
let sessionQueue = [];
let currentIndex = 0;
let isAnswerRevealed = false;
let completedCount = 0;
let todayLearnedCount = 0;
let todayLearnedDateKey = "";
let dailyGoalTarget = DEFAULT_DAILY_GOAL;
let dailyResetTimer = null;

function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function hasReviewLocalStorage() {
  return typeof chrome !== "undefined" && Boolean(chrome.storage && chrome.storage.local);
}

function getReviewStorage(defaults) {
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

function setReviewStorage(values) {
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

function renderDailyGoalBox() {
  if (todayLearnedCountText) {
    todayLearnedCountText.textContent = String(todayLearnedCount);
  }
  if (todayGoalStatusText) {
    const achievedMark = todayLearnedCount >= dailyGoalTarget ? " 🎉 達成！" : "";
    todayGoalStatusText.textContent = `/ 目標 ${dailyGoalTarget} 語${achievedMark}`;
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

function loadVoiceSettings() {
  return new Promise((resolve) => {
    if (!chrome || !chrome.storage || !chrome.storage.local) {
      resolve();
      return;
    }
    chrome.storage.local.get(
      { customVoiceEn: "", customVoiceJa: "", speechRate: 0.98 },
      (prefs) => {
        voiceSettings = {
          customVoiceEn: prefs.customVoiceEn || "",
          customVoiceJa: prefs.customVoiceJa || "",
          speechRate: Math.min(2.0, Math.max(0.5, Number(prefs.speechRate) || 0.98))
        };
        resolve();
      }
    );
  });
}

function loadAutoSpeakPrefs() {
  return new Promise((resolve) => {
    if (!chrome || !chrome.storage || !chrome.storage.local) {
      resolve({ en: true, ja: false });
      return;
    }
    chrome.storage.local.get(
      {
        [REVIEW_AUTO_SPEAK_EN_KEY]: true,
        [REVIEW_AUTO_SPEAK_JA_KEY]: false
      },
      (prefs) => {
        resolve({
          en: Boolean(prefs[REVIEW_AUTO_SPEAK_EN_KEY]),
          ja: Boolean(prefs[REVIEW_AUTO_SPEAK_JA_KEY])
        });
      }
    );
  });
}

function saveAutoSpeakPref(key, value) {
  if (!chrome || !chrome.storage || !chrome.storage.local) return;
  try {
    chrome.storage.local.set({ [key]: Boolean(value) });
  } catch (_) {}
}

function pickVoice(targetLang) {
  const voices = loadVoices();
  if (!voices || voices.length === 0) return null;

  const isEn = targetLang.toLowerCase().startsWith("en");
  const customName = isEn ? voiceSettings.customVoiceEn : voiceSettings.customVoiceJa;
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
  } catch (_) {}

  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.rate = voiceSettings.speechRate;
  const voice = pickVoice(lang);
  if (voice) utter.voice = voice;
  window.speechSynthesis.speak(utter);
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

function getTagFilteredItems() {
  const selectedTag = tagFilterSelect.value;
  if (selectedTag === "__ALL__") return allItems;
  if (selectedTag === "__UNTAGGED__") {
    return allItems.filter((item) => !item.tags || item.tags.length === 0);
  }
  return allItems.filter((item) => Array.isArray(item.tags) && item.tags.includes(selectedTag));
}

function populateTagSelect(initialTag = "__ALL__") {
  const fromItems = allItems.flatMap((i) => (Array.isArray(i.tags) ? i.tags : []));
  const merged = Array.from(new Set([...customTags, ...fromItems]));

  tagFilterSelect.innerHTML = "";
  const allOpt = document.createElement("option");
  allOpt.value = "__ALL__";
  allOpt.textContent = "すべて";
  tagFilterSelect.appendChild(allOpt);

  const untaggedOpt = document.createElement("option");
  untaggedOpt.value = "__UNTAGGED__";
  untaggedOpt.textContent = "タグ未設定";
  tagFilterSelect.appendChild(untaggedOpt);

  merged.forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t;
    opt.textContent = `#${t}`;
    tagFilterSelect.appendChild(opt);
  });

  if (
    initialTag === "__ALL__" ||
    initialTag === "__UNTAGGED__" ||
    merged.includes(initialTag)
  ) {
    tagFilterSelect.value = initialTag;
  }
}

function rebuildSession() {
  const mode = studyModeSelect.value;
  const scoped = getTagFilteredItems();
  const nowMs = Date.now();
  const dueItems = scoped.filter((item) => isCardDue(item, nowMs));

  dueSummaryText.textContent = `対象内: 要復習 ${dueItems.length}件 / 全 ${scoped.length}件`;

  sessionQueue = mode === "srs" ? [...dueItems] : [...scoped];
  currentIndex = 0;
  completedCount = 0;
  isAnswerRevealed = false;
  renderCurrentCard();
}

function formatNextIntervalPreview(item, rating) {
  const preview = computeNextSrsState(item.srs, rating);
  if (preview.intervalDays < 1) {
    const mins = Math.max(1, Math.round(preview.intervalDays * 24 * 60));
    return `約${mins}分後`;
  }
  return `${Math.round(preview.intervalDays)}日後`;
}

function renderCurrentCard() {
  cardStage.innerHTML = "";

  const totalInSession = sessionQueue.length;
  if (totalInSession === 0) {
    progressText.textContent = "出題カード: 0件";

    const empty = document.createElement("div");
    empty.className = "empty-box";

    const msg = document.createElement("p");
    if (allItems.length === 0) {
      msg.textContent = "お気に入りがまだ登録されていません。翻訳ポップアップや手動入力からフレーズを保存してください。";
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
      switchBtn.textContent = "手動復習（すべて練習）に切り替える";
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
    progressText.textContent = `完了: ${completedCount} / ${totalInSession}件`;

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

  progressText.textContent = `進行中: ${currentIndex + 1} / ${totalInSession}件（完了: ${completedCount}件）`;

  const card = document.createElement("div");
  card.className = "flashcard";

  // ヘッダー（タグ＆SRSステータス）
  const header = document.createElement("div");
  header.className = "card-header";

  const tagsWrap = document.createElement("div");
  tagsWrap.className = "card-tags";
  (item.tags || []).forEach((t) => {
    const pill = document.createElement("span");
    pill.className = "tag-pill";
    pill.textContent = `#${t}`;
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
    const hr = document.createElement("hr");
    hr.className = "divider";
    bodyWrap.appendChild(hr);

    const backSection = document.createElement("div");
    backSection.className = "side-section";

    const backLabelRow = document.createElement("div");
    backLabelRow.className = "side-label";
    const backTitle = document.createElement("span");
    backTitle.textContent = backLabel;
    const backSpeakBtn = document.createElement("button");
    backSpeakBtn.type = "button";
    backSpeakBtn.className = "btn-accent speak-mini-btn";
    backSpeakBtn.textContent = isEnToJa ? "🔊 発音（EN）" : "🔊 発音（JA）";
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
      memoBox.textContent = `📝 メモ: ${memoText}`;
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

  card.appendChild(bodyWrap);
  card.appendChild(actionsDiv);
  cardStage.appendChild(card);

  // 表面表示時の自動再生（英→日なら英語自動再生ON時、日→英なら日本語自動再生ON時）
  if (!isAnswerRevealed) {
    if (isEnToJa && autoSpeakEnCheckbox.checked) {
      speakText(englishText, "en-US");
    } else if (!isEnToJa && autoSpeakJaCheckbox.checked) {
      speakText(japaneseText, "ja-JP");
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

  const res = await updateFavoriteSrs(item.id, rating);
  await incrementTodayLearnedCount();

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
      "margin-bottom:12px; padding:10px 14px; border-radius:8px; background:rgba(234,179,8,0.18); border:1px solid #facc15; color:#fef08a; font-size:13px; font-weight:700;";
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

  if (rating === "again") {
    sessionQueue.push(sessionQueue[currentIndex]);
  } else {
    completedCount += 1;
  }

  currentIndex += 1;
  isAnswerRevealed = false;
  renderCurrentCard();
}

studyModeSelect.addEventListener("change", rebuildSession);
tagFilterSelect.addEventListener("change", rebuildSession);
directionSelect.addEventListener("change", () => {
  isAnswerRevealed = false;
  renderCurrentCard();
});

autoSpeakEnCheckbox.addEventListener("change", () => {
  saveAutoSpeakPref(REVIEW_AUTO_SPEAK_EN_KEY, autoSpeakEnCheckbox.checked);
});

autoSpeakJaCheckbox.addEventListener("change", () => {
  saveAutoSpeakPref(REVIEW_AUTO_SPEAK_JA_KEY, autoSpeakJaCheckbox.checked);
});

backToListBtn.addEventListener("click", () => {
  window.location.href = chrome.runtime.getURL("favorites.html");
});

document.addEventListener("keydown", (e) => {
  if (e.target && ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
  if (currentIndex >= sessionQueue.length) return;

  const currentItem = sessionQueue[currentIndex];
  if (!currentItem) return;

  if (e.code === "Space") {
    e.preventDefault();
    if (!isAnswerRevealed) {
      isAnswerRevealed = true;
      renderCurrentCard();
    }
  } else if (e.key === "r" || e.key === "R") {
    const { englishText, japaneseText } = getCardTexts(currentItem);
    const isEnToJa = directionSelect.value === "en-to-ja";
    speakText(isEnToJa ? englishText : japaneseText, isEnToJa ? "en-US" : "ja-JP");
  } else if (isAnswerRevealed && e.key === "1") {
    handleRateCard("again");
  } else if (isAnswerRevealed && e.key === "2") {
    handleRateCard("good");
  } else if (isAnswerRevealed && e.key === "3") {
    handleRateCard("easy");
  }
});

async function initReviewPage() {
  loadVoices();
  if (window.speechSynthesis) {
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  const [autoSpeakPrefs] = await Promise.all([
    loadAutoSpeakPrefs(),
    loadVoiceSettings()
  ]);
  autoSpeakEnCheckbox.checked = autoSpeakPrefs.en;
  autoSpeakJaCheckbox.checked = autoSpeakPrefs.ja;

  [allItems, customTags] = await Promise.all([getFavorites(), getCustomTags()]);

  const params = new URLSearchParams(window.location.search);
  const initialTag = params.get("tag") || "__ALL__";
  const initialMode = params.get("mode");
  if (initialMode === "manual" || initialMode === "srs") {
    studyModeSelect.value = initialMode;
  }

  populateTagSelect(initialTag);
  await loadDailyGoalAndLearned();
  if (todayAddedSummaryText && typeof getTodayAddedCount === "function") {
    const todayCount = await getTodayAddedCount();
    todayAddedSummaryText.textContent = `本日の新規追加: ${todayCount} / ${DAILY_ADD_LIMIT}件`;
    if (todayCount > DAILY_ADD_LIMIT) {
      todayAddedSummaryText.style.color = "#fcd34d";
    }
  }
  await updateReviewHallOfFameBanner();
  rebuildSession();
}

initReviewPage();
