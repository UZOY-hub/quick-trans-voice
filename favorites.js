const FAVORITES_STORAGE_KEY = "qtvFavorites";
const CUSTOM_TAGS_STORAGE_KEY = "qtvCustomTags";
const PARENT_TAG_ORDER_STORAGE_KEY = "qtvParentTagOrder";
const CHILD_TAG_ORDER_STORAGE_KEY = "qtvChildTagOrder";
const FAVORITES_SORT_ORDER_KEY = "qtvFavoritesSortOrder";
const FAVORITES_SHARED_VOICE_PREFS_KEY = "qtvSharedVoicePrefs";
const FAVORITES_VOICE_SAMPLE_TEXT_EN = "Hello, this is a voice test.";
const FAVORITES_VOICE_SAMPLE_TEXT_JA = "こんにちは、これは音声テストです";
const ITEMS_PER_PAGE = 40;
const FAVORITES_EXPORT_ACTION_KEY = "qtvFavoritesExportAction";
const HALL_OF_FAME_EXPORT_ACTION_KEY = "qtvHofExportAction";
const BULK_IMPORT_COMMON_TAG_KEY = "qtvBulkImportCommonTag";
const BULK_IMPORT_COMMON_SUB_TAG_KEY = "qtvBulkImportCommonSubTag";
let hofExportActionMode = "copy";
let hofExportActionReady = Promise.resolve();
let syncHofExportActionUiFn = null;
const DAILY_ADD_LIMIT = 30;
let favoritesParentTagOrder = [];
let favoritesChildTagOrder = {};

function isFavoritesContextValid() {
  try {
    return Boolean(chrome && chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.local);
  } catch (_) {
    return false;
  }
}

function saveBulkImportTagPrefs() {
  // ページ更新時にデフォルト状態へ戻すため記憶しない
}

function loadBulkImportTagPrefs() {
  return Promise.resolve({ parentTag: "", subTag: "" });
}

let favoriteCachedVoices = [];

function loadFavoriteVoices() {
  const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
  if (voices.length > 0) {
    favoriteCachedVoices = voices;
  }
  return favoriteCachedVoices;
}

if (typeof window !== "undefined" && window.speechSynthesis) {
  loadFavoriteVoices();
  window.speechSynthesis.onvoiceschanged = loadFavoriteVoices;
}

function clampFavoriteRate(rate, fallback = 0.98) {
  if (rate === null || rate === undefined || rate === "") return fallback;
  const num = Number(rate);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(2.0, Math.max(0.5, Math.round(num * 100) / 100));
}

function getFavoriteVoiceSettings() {
  return new Promise((resolve, reject) => {
    if (!isFavoritesContextValid()) {
      reject(new Error("Favorites extension context is unavailable."));
      return;
    }
    chrome.storage.local.get(
      { customVoiceEn: "", speechRate: 0.98, [FAVORITES_SHARED_VOICE_PREFS_KEY]: null },
      (prefs) => {
        const lastError = chrome.runtime && chrome.runtime.lastError;
        if (!isFavoritesContextValid() || lastError) {
          reject(new Error(lastError ? lastError.message : "Favorites extension context is unavailable."));
          return;
        }

        const baseRate = clampFavoriteRate(prefs && prefs.speechRate, 0.98);
        const shared = prefs && prefs[FAVORITES_SHARED_VOICE_PREFS_KEY];
        resolve({
          customVoiceEn: shared && typeof shared.enVoice === "string"
            ? shared.enVoice
            : String((prefs && prefs.customVoiceEn) || ""),
          speechRate: shared
            ? clampFavoriteRate(shared.enRate, baseRate)
            : baseRate
        });
      }
    );
  });
}

function pickFavoriteEnglishVoice(customVoiceEn) {
  const voices = loadFavoriteVoices();
  if (customVoiceEn) {
    const exact = voices.find((voice) => voice.name === customVoiceEn);
    if (exact) return exact;
  }

  const englishVoices = voices.filter(
    (voice) => voice.lang && voice.lang.toLowerCase().startsWith("en")
  );
  const scoredVoices = englishVoices
    .map((voice) => {
      const name = String(voice.name || "").toLowerCase();
      const lang = String(voice.lang || "").toLowerCase();
      let score = 0;
      if (name.includes("google")) score += 50;
      if (name.includes("natural") || name.includes("neural") || name.includes("online")) score += 40;
      if (name.includes("enhanced") || name.includes("premium")) score += 30;
      if (lang === "en-us") score += 15;
      else if (lang.startsWith("en-")) score += 5;
      if (name.includes("espeak") || name.includes("festival")) score -= 50;
      return { voice, score };
    })
    .sort((a, b) => b.score - a.score);

  return scoredVoices[0] ? scoredVoices[0].voice : null;
}

async function speakFavoriteEnglish(enText) {
  const cleanText = String(enText || "").trim();
  if (!cleanText) return;
  if (typeof window === "undefined" || !window.speechSynthesis) {
    throw new Error("Speech synthesis is unavailable.");
  }

  window.speechSynthesis.cancel();
  const { customVoiceEn, speechRate } = await getFavoriteVoiceSettings();
  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = "en-US";
  utterance.rate = speechRate;

  const selectedVoice = pickFavoriteEnglishVoice(customVoiceEn);
  if (selectedVoice) {
    utterance.voice = selectedVoice;
  }

  window.speechSynthesis.speak(utterance);
}

function appendHighlightedMemo(container, prefix, rawText) {
  const text = `${prefix}${String(rawText || "").trim()}`;
  const pattern = /==([^\r\n]+?)==/g;
  let lastIndex = 0;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      container.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const mark = document.createElement("mark");
    mark.className = "memo-highlight";
    mark.textContent = match[1];
    container.appendChild(mark);
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) {
    container.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function createFavoriteId() {
  return `fav_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeText(text) {
  return (text || "").replace(/\s+/g, " ").trim();
}

function convertSlashDelimiterToNewline(text) {
  return String(text || "").replace(/ \/ /g, "\n");
}

function hasLineBreak(text) {
  return /\r?\n/.test(String(text || ""));
}

function normalizeTagName(raw) {
  const name = String(raw || "")
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!name.includes("/")) return name;

  const parts = name.split("/").map((part) => part.trim().replace(/\s+/g, " "));
  if (parts.length !== 2 || !parts[0] || !parts[1]) return "";
  return `${parts[0]}/${parts[1]}`;
}

function normalizeItemTagList(tags) {
  const normalizedTags = Array.isArray(tags)
    ? Array.from(new Set(tags.map((tag) => normalizeTagName(tag)).filter(Boolean)))
    : [];
  const result = [];
  const seen = new Set();

  for (const tag of normalizedTags) {
    const separatorIndex = tag.indexOf("/");
    if (separatorIndex >= 0) {
      const parentTag = tag.slice(0, separatorIndex);
      if (!seen.has(parentTag)) {
        result.push(parentTag);
        seen.add(parentTag);
      }
    }

    if (!seen.has(tag)) {
      result.push(tag);
      seen.add(tag);
    }
  }

  return result;
}

function restrictToSingleParentAndChildTag(tags) {
  const normalizedList = Array.isArray(tags)
    ? Array.from(new Set(tags.map((tag) => normalizeTagName(tag)).filter(Boolean)))
    : [];

  let selectedParent = "";
  let selectedChild = "";

  for (const tag of normalizedList) {
    if (!tag.includes("/")) {
      if (!selectedParent) {
        selectedParent = tag;
      }
    } else if (!selectedChild) {
      selectedChild = tag;
    }
  }

  if (selectedChild && !selectedParent) {
    selectedParent = selectedChild.split("/")[0];
  } else if (selectedChild && selectedParent && !selectedChild.startsWith(`${selectedParent}/`)) {
    selectedParent = selectedChild.split("/")[0];
  }

  const result = [];
  if (selectedParent) result.push(selectedParent);
  if (selectedChild) result.push(selectedChild);
  return result;
}

function normalizeParentTagOrder(order) {
  if (!Array.isArray(order)) return [];
  return Array.from(
    new Set(
      order
        .map((tag) => normalizeTagName(tag))
        .filter((tag) => tag && !tag.includes("/"))
    )
  );
}

function getParentTagOrder() {
  return new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve([]);
      return;
    }
    try {
      chrome.storage.local.get({ [PARENT_TAG_ORDER_STORAGE_KEY]: [] }, (items) => {
        if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
          resolve([]);
          return;
        }
        resolve(normalizeParentTagOrder(items[PARENT_TAG_ORDER_STORAGE_KEY]));
      });
    } catch (_) {
      resolve([]);
    }
  });
}

function saveParentTagOrder(order) {
  const normalizedOrder = normalizeParentTagOrder(order);
  return new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve(false);
      return;
    }
    try {
      chrome.storage.local.set(
        { [PARENT_TAG_ORDER_STORAGE_KEY]: normalizedOrder },
        () => {
          if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
            resolve(false);
            return;
          }
          favoritesParentTagOrder = normalizedOrder;
          resolve(true);
        }
      );
    } catch (_) {
      resolve(false);
    }
  });
}

function getParentTagNames(tags) {
  const parents = Array.from(
    new Set(
      tags
        .map((tag) => normalizeTagName(tag))
        .filter(Boolean)
        .map((tag) => tag.split("/")[0])
    )
  );
  const orderIndexes = new Map(favoritesParentTagOrder.map((tag, index) => [tag, index]));
  return parents.sort((a, b) => {
    const aIndex = orderIndexes.has(a) ? orderIndexes.get(a) : Number.MAX_SAFE_INTEGER;
    const bIndex = orderIndexes.has(b) ? orderIndexes.get(b) : Number.MAX_SAFE_INTEGER;
    return aIndex - bIndex;
  });
}

function normalizeChildTagOrder(order) {
  if (!order || typeof order !== "object" || Array.isArray(order)) return {};

  const normalizedOrder = {};
  for (const [rawParentTag, rawChildTags] of Object.entries(order)) {
    const parentTag = normalizeTagName(rawParentTag);
    if (!parentTag || parentTag.includes("/") || !Array.isArray(rawChildTags)) continue;

    const prefix = `${parentTag}/`;
    normalizedOrder[parentTag] = Array.from(
      new Set(
        rawChildTags
          .map((tag) => normalizeTagName(tag))
          .filter((tag) => tag.startsWith(prefix) && !tag.slice(prefix.length).includes("/"))
      )
    );
  }
  return normalizedOrder;
}

function getChildTagOrder() {
  return new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve({});
      return;
    }
    try {
      chrome.storage.local.get({ [CHILD_TAG_ORDER_STORAGE_KEY]: {} }, (items) => {
        if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
          resolve({});
          return;
        }
        resolve(normalizeChildTagOrder(items[CHILD_TAG_ORDER_STORAGE_KEY]));
      });
    } catch (_) {
      resolve({});
    }
  });
}

function saveChildTagOrder(order) {
  const normalizedOrder = normalizeChildTagOrder(order);
  return new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve(false);
      return;
    }
    try {
      chrome.storage.local.set(
        { [CHILD_TAG_ORDER_STORAGE_KEY]: normalizedOrder },
        () => {
          if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
            resolve(false);
            return;
          }
          favoritesChildTagOrder = normalizedOrder;
          resolve(true);
        }
      );
    } catch (_) {
      resolve(false);
    }
  });
}

function getChildTagNames(parentTag, tags) {
  const normalizedParentTag = normalizeTagName(parentTag);
  const prefix = `${normalizedParentTag}/`;
  const children = Array.from(
    new Set(
      tags
        .map((tag) => normalizeTagName(tag))
        .filter((tag) => tag.startsWith(prefix) && !tag.slice(prefix.length).includes("/"))
    )
  );
  const savedOrder = favoritesChildTagOrder[normalizedParentTag] || [];
  const orderIndexes = new Map(savedOrder.map((tag, index) => [tag, index]));
  return children.sort((a, b) => {
    const aIndex = orderIndexes.has(a) ? orderIndexes.get(a) : Number.MAX_SAFE_INTEGER;
    const bIndex = orderIndexes.has(b) ? orderIndexes.get(b) : Number.MAX_SAFE_INTEGER;
    return aIndex - bIndex;
  });
}

function getHierarchicalTagOptions(tags, includeInferredParents = false) {
  const available = new Set(tags);
  const options = [];

  for (const parentTag of getParentTagNames(tags)) {
    if (available.has(parentTag) || includeInferredParents) {
      options.push({ value: parentTag, label: `#${parentTag}` });
    }

    for (const childTag of getChildTagNames(parentTag, tags)) {
      options.push({
        value: childTag,
        label: `└ #${childTag.slice(parentTag.length + 1)}`
      });
    }
  }

  return options;
}

function getFavorites() {
  return new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve([]);
      return;
    }
    try {
      chrome.storage.local.get({ [FAVORITES_STORAGE_KEY]: [] }, (items) => {
        if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
          resolve([]);
          return;
        }
        const list = Array.isArray(items[FAVORITES_STORAGE_KEY]) ? items[FAVORITES_STORAGE_KEY] : [];
        resolve(
          list.map((item) => ({
            ...item,
            tags: normalizeItemTagList(item.tags)
          }))
        );
      });
    } catch (_) {
      resolve([]);
    }
  });
}

function saveFavoritesList(list) {
  return new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve(false);
      return;
    }
    try {
      chrome.storage.local.set({ [FAVORITES_STORAGE_KEY]: list }, () => {
        if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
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

function getCustomTags() {
  return new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve([]);
      return;
    }
    try {
      chrome.storage.local.get({ [CUSTOM_TAGS_STORAGE_KEY]: [] }, (items) => {
        if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
          resolve([]);
          return;
        }
        const tags = Array.isArray(items[CUSTOM_TAGS_STORAGE_KEY]) ? items[CUSTOM_TAGS_STORAGE_KEY] : [];
        resolve(tags);
      });
    } catch (_) {
      resolve([]);
    }
  });
}

function saveCustomTags(tags) {
  return new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve(false);
      return;
    }
    try {
      chrome.storage.local.set({ [CUSTOM_TAGS_STORAGE_KEY]: tags }, () => {
        if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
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

async function createCustomTag(rawName) {
  const name = normalizeTagName(rawName);
  if (!name) {
    return {
      ok: false,
      reason: String(rawName || "").trim() ? "invalid" : "empty"
    };
  }

  const current = await getCustomTags();
  const parentName = name.includes("/") ? name.split("/")[0] : null;
  const next = [...current];

  if (parentName && !next.includes(parentName)) {
    next.push(parentName);
  }

  if (current.includes(name)) {
    if (next.length !== current.length) {
      const savedParent = await saveCustomTags(next);
      if (!savedParent) return { ok: false, reason: "storage", tag: name };
    }
    return { ok: false, reason: "duplicate", tag: name };
  }

  next.push(name);
  const saved = await saveCustomTags(next);
  return saved
    ? { ok: true, tag: name }
    : { ok: false, reason: "storage", tag: name };
}

async function deleteCustomTag(tagName) {
  const normalizedTagName = normalizeTagName(tagName);
  if (!normalizedTagName) return false;

  const isParentTag = !normalizedTagName.includes("/");
  const currentTags = await getCustomTags();
  const shouldDelete = (tag) => {
    const normalized = normalizeTagName(tag);
    return normalized === normalizedTagName ||
      (isParentTag && normalized.startsWith(`${normalizedTagName}/`));
  };
  const nextTags = currentTags.filter((tag) => !shouldDelete(tag));
  const currentItems = await getFavorites();
  const nextItems = currentItems.map((item) => ({
    ...item,
    tags: (item.tags || []).filter((tag) => !shouldDelete(tag))
  }));
  const currentParentOrder = await getParentTagOrder();
  const nextParentOrder = isParentTag
    ? currentParentOrder.filter((tag) => tag !== normalizedTagName)
    : currentParentOrder;
  const currentOrder = await getChildTagOrder();
  const nextOrder = { ...currentOrder };
  if (isParentTag) {
    delete nextOrder[normalizedTagName];
  } else {
    const parentTag = normalizedTagName.split("/")[0];
    nextOrder[parentTag] = (nextOrder[parentTag] || []).filter(
      (childTag) => childTag !== normalizedTagName
    );
  }

  return new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve(false);
      return;
    }
    try {
      chrome.storage.local.set(
        {
          [CUSTOM_TAGS_STORAGE_KEY]: nextTags,
          [FAVORITES_STORAGE_KEY]: nextItems,
          [PARENT_TAG_ORDER_STORAGE_KEY]: nextParentOrder,
          [CHILD_TAG_ORDER_STORAGE_KEY]: nextOrder
        },
        () => {
          if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
            resolve(false);
            return;
          }
          favoritesParentTagOrder = normalizeParentTagOrder(nextParentOrder);
          favoritesChildTagOrder = normalizeChildTagOrder(nextOrder);
          resolve(true);
        }
      );
    } catch (_) {
      resolve(false);
    }
  });
}

async function renameCustomTag(oldTagName, nextRawName) {
  const normalizedOld = normalizeTagName(oldTagName);
  if (!normalizedOld) {
    return { ok: false, reason: "invalid" };
  }

  const trimmedInput = String(nextRawName || "").trim().replace(/^#+/, "").trim();
  if (!trimmedInput) {
    return { ok: false, reason: "empty" };
  }

  const isSubTag = normalizedOld.includes("/");
  if (trimmedInput.includes("/")) {
    return { ok: false, reason: isSubTag ? "slash_in_child" : "slash_in_parent" };
  }

  const parentPrefix = isSubTag ? normalizedOld.slice(0, normalizedOld.indexOf("/") + 1) : "";
  const candidateTag = isSubTag ? `${parentPrefix}${trimmedInput}` : trimmedInput;
  const normalizedNew = normalizeTagName(candidateTag);
  if (!normalizedNew) {
    return { ok: false, reason: "invalid" };
  }

  if (normalizedNew === normalizedOld) {
    return {
      ok: true,
      reason: "unchanged",
      oldTag: normalizedOld,
      newTag: normalizedNew,
      merged: false
    };
  }

  const mapTagName = (rawTag) => {
    const norm = normalizeTagName(rawTag);
    if (!norm) return "";
    if (!isSubTag) {
      if (norm === normalizedOld) return normalizedNew;
      if (norm.startsWith(`${normalizedOld}/`)) {
        return `${normalizedNew}/${norm.slice(normalizedOld.length + 1)}`;
      }
      return norm;
    }
    return norm === normalizedOld ? normalizedNew : norm;
  };

  const [currentTags, currentItems, savedPrefs, currentParentOrder, currentOrder] = await Promise.all([
    getCustomTags(),
    getFavorites(),
    loadBulkImportTagPrefs(),
    getParentTagOrder(),
    getChildTagOrder()
  ]);
  const favoriteTags = currentItems.flatMap((item) =>
    Array.isArray(item.tags) ? item.tags : []
  );
  const existingNormalizedTags = new Set(
    [...currentTags, ...favoriteTags, ...getParentTagNames(favoriteTags)]
      .map((tag) => normalizeTagName(tag))
      .filter(Boolean)
  );
  const willMerge = existingNormalizedTags.has(normalizedNew);

  if (willMerge) {
    const confirmed = window.confirm(
      `変更後のタグ「#${normalizedNew}」は既に存在します。\n既存のタグと統合してよろしいですか？`
    );
    if (!confirmed) {
      return { ok: false, reason: "cancelled" };
    }
  }

  const nextTags = Array.from(
    new Set(currentTags.map((tag) => mapTagName(tag)).filter(Boolean))
  );
  if (!nextTags.includes(normalizedNew)) {
    nextTags.push(normalizedNew);
  }
  const nextItems = currentItems.map((item) => ({
    ...item,
    tags: normalizeItemTagList(
      (Array.isArray(item.tags) ? item.tags : []).map((tag) => mapTagName(tag))
    )
  }));
  const nextParentPref = savedPrefs.parentTag
    ? mapTagName(savedPrefs.parentTag).split("/")[0]
    : "";
  const nextSubPref = savedPrefs.subTag ? mapTagName(savedPrefs.subTag) : "";
  const storedSubPref =
    nextSubPref && nextSubPref.startsWith(`${nextParentPref}/`) ? nextSubPref : "";
  const nextOrder = {};
  for (const [parentTag, childTags] of Object.entries(currentOrder)) {
    const mappedParent = !isSubTag && parentTag === normalizedOld
      ? normalizedNew
      : parentTag;
    const mappedChildren = childTags
      .map((childTag) => mapTagName(childTag))
      .filter((childTag) => childTag.startsWith(`${mappedParent}/`));
    nextOrder[mappedParent] = Array.from(new Set([
      ...(nextOrder[mappedParent] || []),
      ...mappedChildren
    ]));
  }
  const nextParentOrder = Array.from(
    new Set(
      currentParentOrder.map((tag) =>
        !isSubTag && tag === normalizedOld ? normalizedNew : tag
      )
    )
  );
  const prefsChanged =
    nextParentPref !== savedPrefs.parentTag || storedSubPref !== savedPrefs.subTag;
  const updates = {
    [CUSTOM_TAGS_STORAGE_KEY]: nextTags,
    [FAVORITES_STORAGE_KEY]: nextItems,
    [PARENT_TAG_ORDER_STORAGE_KEY]: nextParentOrder,
    [CHILD_TAG_ORDER_STORAGE_KEY]: nextOrder
  };
  if (prefsChanged) {
    updates[BULK_IMPORT_COMMON_TAG_KEY] = nextParentPref;
    updates[BULK_IMPORT_COMMON_SUB_TAG_KEY] = storedSubPref;
  }

  const storageSaved = await new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve(false);
      return;
    }
    try {
      chrome.storage.local.set(updates, () => {
        resolve(
          isFavoritesContextValid() &&
            !(chrome.runtime && chrome.runtime.lastError)
        );
      });
    } catch (_) {
      resolve(false);
    }
  });
  if (!storageSaved) {
    return { ok: false, reason: "storage" };
  }
  favoritesParentTagOrder = normalizeParentTagOrder(nextParentOrder);
  favoritesChildTagOrder = normalizeChildTagOrder(nextOrder);

  return {
    ok: true,
    reason: "renamed",
    oldTag: normalizedOld,
    newTag: normalizedNew,
    merged: willMerge
  };
}

async function toggleItemTag(itemId, tagName, shouldAttach) {
  const normalizedTagName = normalizeTagName(tagName);
  if (!normalizedTagName) return false;

  const isChildTag = normalizedTagName.includes("/");
  const targetParentTag = isChildTag ? normalizedTagName.split("/")[0] : normalizedTagName;
  const currentItems = await getFavorites();
  const nextItems = currentItems.map((item) => {
    if (item.id !== itemId) return item;
    const prevTags = Array.isArray(item.tags) ? item.tags : [];
    if (!shouldAttach) {
      const nextTags = prevTags.filter((tag) => {
        const normalized = normalizeTagName(tag);
        return normalized !== normalizedTagName &&
          (isChildTag || !normalized.startsWith(`${normalizedTagName}/`));
      });
      return {
        ...item,
        tags: nextTags,
        updatedAt: new Date().toISOString()
      };
    }

    const existingParentTag = prevTags
      .map((tag) => normalizeTagName(tag))
      .find((tag) => !tag.includes("/")) || "";
    const existingChildTags = prevTags
      .map((tag) => normalizeTagName(tag))
      .filter((tag) => tag.includes("/"));

    if (!isChildTag && existingParentTag) {
      return item;
    }
    if (isChildTag) {
      if (existingParentTag && targetParentTag !== existingParentTag) {
        return item;
      }
      if (existingChildTags.length >= 3) {
        return item;
      }
    }

    const nextTags = [...prevTags];
    if (isChildTag && !existingParentTag && targetParentTag && !nextTags.includes(targetParentTag)) {
      nextTags.push(targetParentTag);
    }
    if (!nextTags.includes(normalizedTagName)) {
      nextTags.push(normalizedTagName);
    }

    return {
      ...item,
      tags: nextTags,
      updatedAt: new Date().toISOString()
    };
  });
  return saveFavoritesList(nextItems);
}

function isSameLocalDate(isoString, nowDate = new Date()) {
  if (!isoString) return false;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === nowDate.getFullYear() &&
    d.getMonth() === nowDate.getMonth() &&
    d.getDate() === nowDate.getDate()
  );
}

/**
 * 本日（ローカル日付）に新規追加された件数を返す
 * ※ 将来の殿堂入り配列（qtvHallOfFame）が存在する場合も合算して正確にカウント
 */
async function getTodayAddedCount() {
  const now = new Date();
  const currentList = await getFavorites();
  let count = currentList.filter((item) => isSameLocalDate(item.createdAt, now)).length;

  if (isFavoritesContextValid()) {
    const hofCount = await new Promise((resolve) => {
      try {
        chrome.storage.local.get({ qtvHallOfFame: [] }, (res) => {
          if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
            resolve(0);
            return;
          }
          const hofList = Array.isArray(res && res.qtvHallOfFame) ? res.qtvHallOfFame : [];
          resolve(hofList.filter((item) => isSameLocalDate(item.createdAt, now)).length);
        });
      } catch (_) {
        resolve(0);
      }
    });
    count += hofCount;
  }

  return count;
}

function normalizeEnForCompare(text) {
  return normalizeText(text).toLowerCase();
}

function normalizeJaForCompare(text) {
  return normalizeText(text);
}

function appendUniqueTranslation(existingText, incomingText, isEnglish) {
  const separator = "\n";
  const splitRegex = isEnglish ? /\r?\n|,\s*/ : /\r?\n|、/;
  const normalizedExisting = convertSlashDelimiterToNewline(existingText);
  const normalizedIncoming = convertSlashDelimiterToNewline(incomingText);
  const parts = String(normalizedExisting || "")
    .split(splitRegex)
    .map((part) => part.trim())
    .filter(Boolean);
  const incomingParts = String(normalizedIncoming || "")
    .split(splitRegex)
    .map((part) => part.trim())
    .filter(Boolean);
  const normalize = isEnglish ? normalizeEnForCompare : normalizeJaForCompare;
  for (const partText of incomingParts) {
    if (partText && !parts.some((part) => normalize(part) === normalize(partText))) {
      parts.push(partText);
    }
  }
  return parts.join(separator);
}

function findMergeCandidates(baseItem, itemsList) {
  if (!baseItem || !Array.isArray(itemsList)) return [];
  const basePair = getItemEnJa(baseItem);
  const baseEn = normalizeEnForCompare(basePair.enText);
  const baseJa = normalizeJaForCompare(basePair.jaText);

  return itemsList.filter((candidate) => {
    if (!candidate || candidate.id === baseItem.id) return false;
    const candPair = getItemEnJa(candidate);
    const candEn = normalizeEnForCompare(candPair.enText);
    const candJa = normalizeJaForCompare(candPair.jaText);
    const sameEn = Boolean(baseEn && candEn && baseEn === candEn);
    const sameJa = Boolean(baseJa && candJa && baseJa === candJa);
    return sameEn || sameJa;
  });
}

function buildMergedDraftFromItems(baseItem, candidates) {
  const ordered = [baseItem, ...candidates];
  let mergedEn = "";
  let mergedJa = "";
  const tagPool = [];
  const memoParts = [];
  const seenMemo = new Set();

  ordered.forEach((item, idx) => {
    const { enText, jaText } = getItemEnJa(item);
    if (idx === 0) {
      mergedEn = enText;
      mergedJa = jaText;
    } else {
      mergedEn = appendUniqueTranslation(mergedEn, enText, true);
      mergedJa = appendUniqueTranslation(mergedJa, jaText, false);
    }

    if (Array.isArray(item.tags)) {
      tagPool.push(...item.tags);
    }

    const memo = String(item.memo || "").trim();
    if (memo && !seenMemo.has(memo)) {
      seenMemo.add(memo);
      memoParts.push(memo);
    }
  });

  return {
    enText: mergedEn,
    jaText: mergedJa,
    tags: normalizeItemTagList(tagPool),
    memo: memoParts.join("\n")
  };
}

/**
 * お気に入りを追加し、英文・日本文が重複する場合は既存項目に統合する。
 * @returns {Promise<{ok: boolean, status: "added"|"updated"|"error", item?: object, appliedTags?: string[], todayAddedCount?: number, isOverDailyLimit?: boolean}>}
 */
async function addFavoriteItem({
  id = null,
  originalText,
  translatedText,
  sourceIsJa,
  pageUrl = "",
  pageTitle = "",
  tags = [],
  conflictResolution
}) {
  const original = (originalText || "").trim();
  const translated = (translatedText || "").trim();
  if (!original || !translated) {
    return { ok: false, status: "error" };
  }

  const normalizedIncomingTags = normalizeItemTagList(tags);

  const currentList = await getFavorites();
  const nowIso = new Date().toISOString();
  const incomingEnText = sourceIsJa ? translated : original;
  const incomingJaText = sourceIsJa ? original : translated;
  const normIncomingEn = normalizeEnForCompare(incomingEnText);
  const normIncomingJa = normalizeJaForCompare(incomingJaText);
  const existingIndex = id ? currentList.findIndex((item) => item.id === id) : -1;

  if (id && existingIndex < 0) {
    return { ok: false, status: "error" };
  }

  let mergeIndex = existingIndex;
  let mergeMode = id ? "overwrite" : "exact";
  let existingEnText = "";
  let existingJaText = "";

  if (!id) {
    const extractParentTagSet = (tagList) => {
      const set = new Set();
      (Array.isArray(tagList) ? tagList : []).forEach((tag) => {
        const normalized = normalizeTagName(tag);
        if (!normalized) return;
        const slashIdx = normalized.indexOf("/");
        const parent = slashIdx >= 0 ? normalized.slice(0, slashIdx).trim() : normalized;
        if (parent) set.add(parent);
      });
      return set;
    };
    const incomingParentTags = extractParentTagSet(normalizedIncomingTags);
    const hasIncomingTags = incomingParentTags.size > 0;

    const languagePairs = currentList
      .map((item, index) => ({
        index,
        tags: Array.isArray(item.tags) ? item.tags : [],
        ...getItemEnJa(item)
      }))
      .filter(({ tags: itemTags }) => {
        if (!hasIncomingTags) return true;
        const existingParents = extractParentTagSet(itemTags);
        for (const parent of incomingParentTags) {
          if (existingParents.has(parent)) return true;
        }
        return false;
      });
    const exactMatch = languagePairs.find(
      ({ enText, jaText }) =>
        normalizeText(enText) === normalizeText(incomingEnText) &&
        normalizeJaForCompare(jaText) === normIncomingJa
    );

    if (exactMatch) {
      mergeIndex = exactMatch.index;
      mergeMode = "exact";
    } else {
      const caseDiffMatch = languagePairs.find(
        ({ enText, jaText }) =>
          normalizeEnForCompare(enText) === normIncomingEn &&
          normalizeJaForCompare(jaText) === normIncomingJa
      );

      if (caseDiffMatch) {
        mergeIndex = caseDiffMatch.index;
        existingEnText = caseDiffMatch.enText;
        existingJaText = caseDiffMatch.jaText;

        if (conflictResolution !== "overwrite" && conflictResolution !== "keep") {
          const message = `「${existingEnText}」は既に登録されています。\n表記を「${incomingEnText}」に上書きしますか？\n\nOK：新しい表記で上書き保存\nキャンセル：元の表記のまま残す`;
          conflictResolution = window.confirm(message) ? "overwrite" : "keep";
        }
        mergeMode = conflictResolution === "keep" ? "keep" : "overwrite";
      } else {
        const englishMatch = languagePairs.find(
          ({ enText }) => normalizeEnForCompare(enText) === normIncomingEn
        );
        const japaneseMatch = languagePairs.find(
          ({ jaText }) => normalizeJaForCompare(jaText) === normIncomingJa
        );
        if (englishMatch) {
          mergeIndex = englishMatch.index;
          existingEnText = englishMatch.enText;
          existingJaText = englishMatch.jaText;
          mergeMode = conflictResolution === "overwrite" ? "overwrite" : "english-append";
        } else if (japaneseMatch) {
          existingEnText = japaneseMatch.enText;
          existingJaText = japaneseMatch.jaText;
          const message = `${incomingEnText}（${incomingJaText}）を ${existingEnText}（${existingJaText}）に統合しますか？\n\nOK：統合して上書き保存\nキャンセル：別単語として新規保存`;
          const shouldMerge =
            conflictResolution === "append" ||
            conflictResolution === "overwrite" ||
            (typeof window !== "undefined" && typeof window.confirm === "function"
              ? window.confirm(message)
              : false);
          if (shouldMerge) {
            mergeIndex = japaneseMatch.index;
            mergeMode = conflictResolution === "overwrite" ? "overwrite" : "japanese-append";
          } else {
            mergeIndex = -1;
            mergeMode = "";
          }
        }
      }
    }
  }

  if (mergeIndex >= 0) {
    const existingItem = currentList[mergeIndex];
    const prevTags = Array.isArray(existingItem.tags) ? existingItem.tags : [];
    const mergedTags = normalizeItemTagList([...prevTags, ...normalizedIncomingTags]);
    const currentPair = getItemEnJa(existingItem);
    let mergedEnText = currentPair.enText;
    let mergedJaText = currentPair.jaText;

    if (mergeMode === "overwrite" || id) {
      mergedEnText = incomingEnText;
      mergedJaText = incomingJaText;
    } else if (mergeMode === "english-append") {
      mergedJaText = appendUniqueTranslation(currentPair.jaText, incomingJaText, false);
    } else if (mergeMode === "japanese-append") {
      mergedEnText = appendUniqueTranslation(currentPair.enText, incomingEnText, true);
    }

    const updatedItem = {
      ...existingItem,
      originalText: resolveIsJapanese(existingItem) ? mergedJaText : mergedEnText,
      translatedText: resolveIsJapanese(existingItem) ? mergedEnText : mergedJaText,
      pageUrl: pageUrl || existingItem.pageUrl || "",
      pageTitle: pageTitle || existingItem.pageTitle || "",
      tags: mergedTags,
      updatedAt: nowIso
    };
    const nextList = [
      updatedItem,
      ...currentList.filter((_, idx) => idx !== mergeIndex)
    ];
    const saved = await saveFavoritesList(nextList);
    const todayAddedCount = saved ? await getTodayAddedCount() : 0;
    return {
      ok: saved,
      status: saved ? "updated" : "error",
      item: updatedItem,
      appliedTags: mergedTags,
      todayAddedCount,
      isOverDailyLimit: false
    };
  }

  const newItem = {
    id: createFavoriteId(),
    originalText: original,
    translatedText: translated,
    sourceIsJa: Boolean(sourceIsJa),
    pageUrl: pageUrl || "",
    pageTitle: pageTitle || "",
    tags: normalizedIncomingTags,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  const nextList = [newItem, ...currentList];
  const saved = await saveFavoritesList(nextList);
  const todayAddedCount = saved ? await getTodayAddedCount() : 0;
  return {
    ok: saved,
    status: saved ? "added" : "error",
    item: newItem,
    appliedTags: normalizedIncomingTags,
    todayAddedCount,
    isOverDailyLimit: saved && todayAddedCount > DAILY_ADD_LIMIT
  };
}

async function deleteFavoriteItem(id) {
  const currentList = await getFavorites();
  const nextList = currentList.filter((item) => item.id !== id);
  return saveFavoritesList(nextList);
}

function buildSplitPairs(enText, jaText) {
  const enLines = convertSlashDelimiterToNewline(enText)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const jaLines = convertSlashDelimiterToNewline(jaText)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (enLines.length <= 1 && jaLines.length <= 1) {
    return [];
  }

  const pairCount = Math.max(enLines.length, jaLines.length);
  const fallbackEn = enLines.length > 0 ? enLines[enLines.length - 1] : "";
  const fallbackJa = jaLines.length > 0 ? jaLines[jaLines.length - 1] : "";
  const pairs = [];

  for (let i = 0; i < pairCount; i += 1) {
    const nextEn = enLines.length === 1 ? enLines[0] : (enLines[i] || fallbackEn);
    const nextJa = jaLines.length === 1 ? jaLines[0] : (jaLines[i] || fallbackJa);
    if (nextEn && nextJa) {
      pairs.push({ enText: nextEn, jaText: nextJa });
    }
  }

  return pairs;
}

async function splitFavoriteItemByNewlines(itemId) {
  if (!itemId) return { ok: false, count: 0 };

  const currentList = await getFavorites();
  const targetIndex = currentList.findIndex((item) => item.id === itemId);
  if (targetIndex < 0) return { ok: false, count: 0 };

  const targetItem = currentList[targetIndex];
  const { enText, jaText } = getItemEnJa(targetItem);
  const pairs = buildSplitPairs(enText, jaText);
  if (pairs.length < 2) {
    return { ok: false, count: 0 };
  }

  const isJa = resolveIsJapanese(targetItem);
  const baseTimeMs = Date.now();
  const inheritedTags = Array.isArray(targetItem.tags) ? [...targetItem.tags] : [];
  const inheritedMemo = targetItem.memo ? String(targetItem.memo) : "";
  const inheritedPageUrl = targetItem.pageUrl || "";
  const inheritedPageTitle = targetItem.pageTitle || "";
  const inheritedCreatedAt = targetItem.createdAt || new Date(baseTimeMs).toISOString();

  const splitItems = pairs.map((pair, idx) => {
    const iso = new Date(baseTimeMs - idx * 1000).toISOString();
    const nextItem = {
      id: createFavoriteId(),
      originalText: isJa ? pair.jaText : pair.enText,
      translatedText: isJa ? pair.enText : pair.jaText,
      sourceIsJa: isJa,
      pageUrl: inheritedPageUrl,
      pageTitle: inheritedPageTitle,
      tags: [...inheritedTags],
      createdAt: inheritedCreatedAt,
      updatedAt: iso
    };
    if (inheritedMemo) {
      nextItem.memo = inheritedMemo;
    }
    return nextItem;
  });

  const nextList = [
    ...currentList.slice(0, targetIndex),
    ...splitItems,
    ...currentList.slice(targetIndex + 1)
  ];

  const saved = await saveFavoritesList(nextList);
  return {
    ok: saved,
    count: saved ? splitItems.length : 0
  };
}

async function saveItemMemo(itemId, rawMemo) {
  const trimmed = String(rawMemo || "").trim();
  const currentList = await getFavorites();
  const nowIso = new Date().toISOString();

  const nextList = currentList.map((item) => {
    if (item.id !== itemId) return item;
    const nextItem = {
      ...item,
      updatedAt: nowIso
    };
    if (trimmed) {
      nextItem.memo = trimmed;
    } else {
      delete nextItem.memo;
    }
    return nextItem;
  });

  return saveFavoritesList(nextList);
}

async function saveItemJapaneseText(itemId, rawJapaneseText) {
  const trimmed = String(rawJapaneseText || "").trim();
  if (!trimmed) {
    return { ok: false, reason: "empty" };
  }

  const currentList = await getFavorites();
  const nowIso = new Date().toISOString();
  let found = false;

  const nextList = currentList.map((item) => {
    if (item.id !== itemId) return item;
    found = true;
    const isJa = resolveIsJapanese(item);
    return {
      ...item,
      originalText: isJa ? trimmed : item.originalText,
      translatedText: isJa ? item.translatedText : trimmed,
      updatedAt: nowIso
    };
  });

  if (!found) {
    return { ok: false, reason: "not_found" };
  }

  const saved = await saveFavoritesList(nextList);
  return { ok: saved, reason: saved ? "ok" : "save_failed" };
}

async function saveItemEnJaTexts(itemId, rawEnglishText, rawJapaneseText) {
  const nextEn = String(rawEnglishText || "").trim();
  const nextJa = String(rawJapaneseText || "").trim();
  if (!nextEn || !nextJa) {
    return { ok: false, reason: "empty" };
  }

  const currentList = await getFavorites();
  const nowIso = new Date().toISOString();
  let found = false;

  const nextList = currentList.map((item) => {
    if (item.id !== itemId) return item;
    found = true;
    const isJa = resolveIsJapanese(item);
    return {
      ...item,
      originalText: isJa ? nextJa : nextEn,
      translatedText: isJa ? nextEn : nextJa,
      updatedAt: nowIso
    };
  });

  if (!found) {
    return { ok: false, reason: "not_found" };
  }

  const saved = await saveFavoritesList(nextList);
  return { ok: saved, reason: saved ? "ok" : "save_failed" };
}

function formatDateJa(isoStr) {
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr || "";
    return d.toLocaleString("ja-JP", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch (_) {
    return isoStr || "";
  }
}

function resolveIsJapanese(item) {
  if (item && typeof item.sourceIsJa === "boolean") {
    return item.sourceIsJa;
  }
  return /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test((item && item.originalText) || "");
}

/**
 * ISO日時文字列（または Date）を "YYYY/MM/DD HH:mm" に整形する
 */
function formatDateTimeJp(dateInput) {
  if (!dateInput) return "";
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return String(dateInput);

  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

function getItemEnJa(item) {
  const isJa = resolveIsJapanese(item);
  return {
    enText: String((isJa ? item.translatedText : item.originalText) || "").trim(),
    jaText: String((isJa ? item.originalText : item.translatedText) || "").trim()
  };
}

function getItemTagsArray(item) {
  if (!item || !Array.isArray(item.tags)) return [];
  return item.tags.map((t) => String(t || "").trim()).filter(Boolean);
}

/**
 * MD 文字列生成（殿堂入り・お気に入り一覧 共通形式）
 * - タグが1つ以上ある場合のみ ` **タグ**: ...` 行を出力し、未設定時は行自体を省略
 * - オプション未指定時は殿堂入り側の既存形式を維持
 */
function formatSummaryTagsLine(items) {
  const parentOrder = [];
  const standaloneParents = new Set();
  const childrenByParent = new Map();

  items.forEach((item) => {
    const tags = getItemTagsArray(item);
    tags.forEach((rawTag) => {
      const normalized = rawTag.trim();
      if (!normalized) return;
      const slashIdx = normalized.indexOf("/");
      if (slashIdx === -1) {
        if (!standaloneParents.has(normalized) && !childrenByParent.has(normalized)) {
          parentOrder.push(normalized);
        }
        standaloneParents.add(normalized);
      } else {
        const parent = normalized.slice(0, slashIdx).trim();
        const child = normalized.slice(slashIdx + 1).trim();
        if (!parent || !child) {
          const fallback = parent || child;
          if (fallback && !standaloneParents.has(fallback) && !childrenByParent.has(fallback)) {
            parentOrder.push(fallback);
          }
          if (fallback) standaloneParents.add(fallback);
          return;
        }
        if (!standaloneParents.has(parent) && !childrenByParent.has(parent)) {
          parentOrder.push(parent);
        }
        if (!childrenByParent.has(parent)) {
          childrenByParent.set(parent, []);
        }
        const children = childrenByParent.get(parent);
        if (!children.includes(child)) {
          children.push(child);
        }
      }
    });
  });

  if (parentOrder.length === 0) {
    return "なし";
  }

  const parts = [];
  parentOrder.forEach((parent) => {
    if (standaloneParents.has(parent)) {
      parts.push(`#${parent}`);
    }
    const children = childrenByParent.get(parent);
    if (children && children.length > 0) {
      parts.push(`#${parent}/${children.join(" ")}`);
    }
  });
  return parts.join(", ");
}

function buildPhraseMarkdown(items, options = {}) {
  const title = options.title || "殿堂入りフレーズ一覧";
  const exportedAt = options.exportedAt || new Date();
  const includeHeader = options.includeHeader !== false;
  const includeSummaryLine = options.includeSummaryLine === true;
  const includeCreatedAt = options.includeCreatedAt !== false;
  const preserveMemoNewlines = options.preserveMemoNewlines === true;
  const lines = [];
  if (includeHeader) {
    const exportedAtStr = formatDateTimeJp(exportedAt);
    lines.push(`# ${title}`, "", `- 出力日時: ${exportedAtStr}`, "");
  } else if (includeSummaryLine) {
    lines.push(`単語数: ${items.length}件 | タグ: ${formatSummaryTagsLine(items)}`, "");
  }

  items.forEach((item) => {
    const { enText, jaText } = getItemEnJa(item);
    const tags = getItemTagsArray(item);
    const memoText = String((item && item.memo) || "").trim();

    lines.push("##");
    lines.push(` **英文**: ${enText.replace(/\r?\n/g, " / ")}`);
    lines.push(` **日本文**: ${jaText.replace(/\r?\n/g, " / ")}`);
    if (tags.length > 0) {
      lines.push(` **タグ**: ${tags.join(", ")}`);
    }
    if (memoText) {
      const memo = preserveMemoNewlines
        ? memoText.replace(/\r\n?/g, "\n")
        : memoText.replace(/\r?\n/g, " ");
      lines.push(` **メモ**: ${memo}`);
    }
    if (includeCreatedAt) {
      const createdStr = formatDateTimeJp(item.createdAt || item.hallOfFameAt || "");
      if (createdStr) {
        lines.push(` **登録日時**: ${createdStr}`);
      }
    }
    lines.push("");
  });

  return lines.length ? `${lines.join("\n").trimEnd()}\n` : "";
}

function escapeCsvCell(val) {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * CSV 文字列生成（殿堂入り・お気に入り一覧 共通形式）
 * - 日時は "YYYY/MM/DD HH:mm"
 * - タグ未設定時は空文字 ""
 */
function buildPhraseCsv(items) {
  const header = ["No.", "英文", "日本文", "タグ", "登録日時"].map(escapeCsvCell).join(",");
  const rows = items.map((item, idx) => {
    const { enText, jaText } = getItemEnJa(item);
    const tags = getItemTagsArray(item);
    const tagsCell = tags.length > 0 ? tags.join(" ") : "";
    const createdStr = formatDateTimeJp(item.createdAt || item.hallOfFameAt || "");
    return [idx + 1, enText, jaText, tagsCell, createdStr].map(escapeCsvCell).join(",");
  });
  return "\uFEFF" + [header, ...rows].join("\n");
}

/**
 * Gemini / NotebookLM 向けに読みやすい Markdown を生成
 */
function buildFavoritesMarkdown(items) {
  return buildPhraseMarkdown(items, {
    includeHeader: false,
    includeSummaryLine: true,
    includeCreatedAt: false,
    preserveMemoNewlines: true
  });
}

/**
 * 表計算や NotebookLM ソース向けに UTF-8 BOM 付き CSV を生成
 */
function buildFavoritesCsv(items) {
  return buildPhraseCsv(items);
}

async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    return ok;
  }
}

function downloadTextFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// favorites.html から開かれた場合の一覧画面UI初期化
let filterTodayOnly = false;
let currentTodayCount = 0;

if (window.location.protocol === "chrome-extension:" && document.getElementById("favoritesList")) {
  const searchBtn = document.getElementById("searchBtn");
  const toggleTagPanelBtn = document.getElementById("toggleTagPanelBtn");
  const selectedFavTagsBadge = document.getElementById("selectedFavTagsBadge");
  const tagPanel = document.getElementById("tagPanel");
  let isTagPanelOpen = false;
  const searchInput = document.getElementById("searchInput");
  const sortSelect = document.getElementById("sortSelect");
  const countLabel = document.getElementById("countLabel");
  const listContainer = document.getElementById("favoritesList");
  const paginationBar = document.getElementById("paginationBar");
  const scrollTopBtn = document.getElementById("scrollTopBtn");
  const toastEl = document.getElementById("toast");
  const exportMdBtn = document.getElementById("exportMdBtn");
  const exportCsvBtn = document.getElementById("exportCsvBtn");
  const toggleExportActionBtn = document.getElementById("toggleExportActionBtn");
  const parentTagSelect = document.getElementById("parentTagSelect");
  const newTagInput = document.getElementById("newTagInput");
  const addTagBtn = document.getElementById("addTagBtn");
  const tagFilterList = document.getElementById("tagFilterList");
  const subTagFilterList = document.getElementById("subTagFilterList");
  const tagReorderPanel = document.getElementById("tagReorderPanel");
  const toggleTagEditModeBtn = document.getElementById("toggleTagEditModeBtn");
  const tagRenameModal = document.getElementById("tagRenameModal");
  const tagRenameBeforeText = document.getElementById("tagRenameBeforeText");
  const tagRenameInputLabel = document.getElementById("tagRenameInputLabel");
  const tagRenameInput = document.getElementById("tagRenameInput");
  const tagRenameImpactText = document.getElementById("tagRenameImpactText");
  const tagRenameErrorText = document.getElementById("tagRenameErrorText");
  const tagRenameCancelBtn = document.getElementById("tagRenameCancelBtn");
  const tagRenameConfirmBtn = document.getElementById("tagRenameConfirmBtn");
  const mergeModal = document.getElementById("mergeModal");
  const mergeCandidatesList = document.getElementById("mergeCandidatesList");
  const mergeEnInput = document.getElementById("mergeEnInput");
  const mergeJaInput = document.getElementById("mergeJaInput");
  const mergeTagsList = document.getElementById("mergeTagsList");
  const mergeParentTagSelect = document.getElementById("mergeParentTagSelect");
  const mergeSubTagSelect = document.getElementById("mergeSubTagSelect");
  const mergeSubTagLabel = document.querySelector('label[for="mergeSubTagSelect"]');
  const mergeMemoInput = document.getElementById("mergeMemoInput");
  const mergeModalError = document.getElementById("mergeModalError");
  const mergeCancelBtn = document.getElementById("mergeCancelBtn");
  const mergeConfirmBtn = document.getElementById("mergeConfirmBtn");
  const selectAllCheckbox = document.getElementById("selectAllCheckbox");
  const selectedCountLabel = document.getElementById("selectedCountLabel");
  const deleteSelectedBtn = document.getElementById("deleteSelectedBtn");

  let allItems = [];
  let customTags = [];
  let exportActionMode = "copy";
  let currentSortOrder = "newest";
  let currentPage = 1;
  let toastTimerId = null;
  let pendingScrollItemId = null;
  let selectedTagFilter = "__ALL__"; // "__ALL__" | "__UNTAGGED__" | "<parentTag>"
  let selectedSubTagFilter = "__ALL__"; // "__ALL__" | "__UNASSIGNED__" | "<parentTag/childTag>"
  let isTagEditMode = false;
  let renamingTagName = null;
  let tagRenameTrigger = null;
  let mergingBaseItem = null;
  let mergingCandidates = [];
  let draftMergeTags = [];
  let mergeModalTrigger = null;
  let mergingInProgress = false;
  const openMemoCardIds = new Set();
  const editingJaCardIds = new Set();
  const selectedItemIds = new Set();

  function showToast(msg) {
    if (!toastEl) return;
    if (toastTimerId) {
      clearTimeout(toastTimerId);
      toastTimerId = null;
    }
    if (!msg) {
      toastEl.classList.remove("is-visible");
      toastEl.textContent = "";
      return;
    }
    toastEl.textContent = msg;
    toastEl.classList.add("is-visible");
    toastTimerId = setTimeout(() => {
      toastEl.classList.remove("is-visible");
      toastTimerId = null;
    }, 2500);
  }
  window.__qtvShowToast = showToast;

  function loadSortOrder() {
    return new Promise((resolve) => {
      if (!isFavoritesContextValid()) {
        resolve("newest");
        return;
      }
      try {
        chrome.storage.local.get({ [FAVORITES_SORT_ORDER_KEY]: "newest" }, (res) => {
          if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
            resolve("newest");
            return;
          }
          const val = res[FAVORITES_SORT_ORDER_KEY];
          const valid = ["newest", "oldest", "en_asc", "en_desc", "weak"].includes(val)
            ? val
            : "newest";
          currentSortOrder = valid;
          if (sortSelect) sortSelect.value = valid;
          resolve(valid);
        });
      } catch (_) {
        resolve("newest");
      }
    });
  }

  function saveSortOrder(order) {
    if (!isFavoritesContextValid()) return;
    try {
      chrome.storage.local.set({ [FAVORITES_SORT_ORDER_KEY]: order });
    } catch (_) {}
  }

  function syncTagEditModeButton() {
    if (!toggleTagEditModeBtn) return;
    toggleTagEditModeBtn.classList.toggle("is-active", isTagEditMode);
    toggleTagEditModeBtn.setAttribute("aria-pressed", String(isTagEditMode));
    toggleTagEditModeBtn.textContent = isTagEditMode ? "✓ 編集完了" : "✏️ タグ編集";
  }

  function closeTagRenameModal() {
    renamingTagName = null;
    if (tagRenameErrorText) tagRenameErrorText.textContent = "";
    if (tagRenameModal) tagRenameModal.classList.remove("is-open");
    if (
      tagRenameTrigger &&
      tagRenameTrigger.isConnected &&
      typeof tagRenameTrigger.focus === "function"
    ) {
      tagRenameTrigger.focus();
    } else if (toggleTagEditModeBtn) {
      toggleTagEditModeBtn.focus();
    }
    tagRenameTrigger = null;
  }

  const MAX_CHILD_TAGS_PER_ITEM = 3;

  function enforceTagLimits(rawTags) {
    const normalized = normalizeItemTagList(rawTags);
    const parentTag = normalized.find((t) => !t.includes("/")) || "";
    if (!parentTag) {
      return [];
    }
    const prefix = `${parentTag}/`;
    const childTags = normalized
      .filter((t) => t.startsWith(prefix))
      .slice(0, MAX_CHILD_TAGS_PER_ITEM);
    return [parentTag, ...childTags];
  }

  function renderMergeDraftTags() {
    if (!mergeTagsList) return;
    mergeTagsList.innerHTML = "";
    draftMergeTags = enforceTagLimits(draftMergeTags);

    const currentParentTag = draftMergeTags.find((t) => !t.includes("/")) || "";
    const currentChildTags = currentParentTag
      ? draftMergeTags.filter((t) => t.startsWith(`${currentParentTag}/`))
      : [];

    if (draftMergeTags.length === 0) {
      const emptyTagSpan = document.createElement("span");
      emptyTagSpan.style.cssText = "font-size:12px; color:var(--fav-muted);";
      emptyTagSpan.textContent = "タグなし";
      mergeTagsList.appendChild(emptyTagSpan);
    } else {
      draftMergeTags.forEach((tag) => {
        const isSubTag = tag.includes("/");
        const badge = document.createElement("span");
        badge.className = isSubTag ? "item-tag sub-item-tag" : "item-tag";
        badge.textContent = isSubTag ? `#${tag.slice(currentParentTag.length + 1)}` : `#${tag}`;
        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.textContent = "✕";
        removeBtn.title = "このタグを外す";
        removeBtn.addEventListener("click", () => {
          if (!isSubTag) {
            draftMergeTags = [];
          } else {
            draftMergeTags = draftMergeTags.filter((t) => t !== tag);
          }
          renderMergeDraftTags();
        });
        badge.appendChild(removeBtn);
        mergeTagsList.appendChild(badge);
      });
    }

    const availableTags = getAllAvailableTags();
    if (mergeParentTagSelect) {
      const parentTags = getParentTagNames(availableTags);
      mergeParentTagSelect.innerHTML = '<option value="">選択しない</option>';
      parentTags.forEach((parent) => {
        const opt = document.createElement("option");
        opt.value = parent;
        opt.textContent = `#${parent}`;
        mergeParentTagSelect.appendChild(opt);
      });
      mergeParentTagSelect.value = parentTags.includes(currentParentTag) ? currentParentTag : "";
    }

    if (mergeSubTagSelect && mergeSubTagLabel) {
      const childCandidates =
        currentParentTag && currentChildTags.length < MAX_CHILD_TAGS_PER_ITEM
          ? getChildTagNames(currentParentTag, availableTags).filter(
              (child) => !currentChildTags.includes(child)
            )
          : [];

      if (childCandidates.length > 0) {
        mergeSubTagSelect.innerHTML = '<option value="">選択しない</option>';
        childCandidates.forEach((child) => {
          const opt = document.createElement("option");
          opt.value = child;
          opt.textContent = `#${child.slice(currentParentTag.length + 1)}`;
          mergeSubTagSelect.appendChild(opt);
        });
        mergeSubTagSelect.value = "";
        mergeSubTagLabel.style.display = "";
        mergeSubTagSelect.style.display = "";
      } else {
        mergeSubTagSelect.innerHTML = '<option value="">選択しない</option>';
        mergeSubTagSelect.value = "";
        mergeSubTagLabel.style.display = "none";
        mergeSubTagSelect.style.display = "none";
      }
    }
  }

  function closeMergeModal() {
    if (mergingInProgress) return;
    mergingBaseItem = null;
    mergingCandidates = [];
    draftMergeTags = [];
    if (mergeModalError) mergeModalError.textContent = "";
    if (mergeModal) mergeModal.classList.remove("is-open");
    if (mergeModalTrigger && mergeModalTrigger.isConnected && typeof mergeModalTrigger.focus === "function") {
      mergeModalTrigger.focus();
    }
    mergeModalTrigger = null;
  }

  function openMergeModal(baseItem, candidates, trigger = null) {
    if (!mergeModal || !baseItem || !Array.isArray(candidates) || candidates.length === 0) return;
    mergingBaseItem = baseItem;
    mergingCandidates = candidates;
    mergeModalTrigger = trigger;

    const draft = buildMergedDraftFromItems(baseItem, candidates);
    draftMergeTags = [...draft.tags];

    if (mergeCandidatesList) {
      mergeCandidatesList.innerHTML = "";
      [baseItem, ...candidates].forEach((entry, index) => {
        const pair = getItemEnJa(entry);
        const row = document.createElement("div");
        row.className = "merge-candidate-item";
        row.textContent = `${index + 1}. ${pair.enText} / ${pair.jaText}`;
        mergeCandidatesList.appendChild(row);
      });
    }

    if (mergeEnInput) mergeEnInput.value = draft.enText;
    if (mergeJaInput) mergeJaInput.value = draft.jaText;
    if (mergeMemoInput) mergeMemoInput.value = draft.memo;
    if (mergeModalError) mergeModalError.textContent = "";

    renderMergeDraftTags();
    mergeModal.classList.add("is-open");
    requestAnimationFrame(() => {
      mergeEnInput?.focus();
    });
  }

  async function commitMergeModal() {
    if (!mergingBaseItem || mergingCandidates.length === 0 || mergeConfirmBtn?.disabled) return;
    const nextEn = String(mergeEnInput ? mergeEnInput.value : "").trim();
    const nextJa = String(mergeJaInput ? mergeJaInput.value : "").trim();
    if (!nextEn || !nextJa) {
      if (mergeModalError) {
        mergeModalError.textContent = "統合後の英文と日本文の両方を入力してください。";
      }
      return;
    }

    const baseItem = mergingBaseItem;
    const candidateIds = new Set(mergingCandidates.map((candidate) => candidate.id));
    const nextTags = normalizeItemTagList(draftMergeTags);
    const trimmedMemo = String(mergeMemoInput ? mergeMemoInput.value : "").trim();
    mergingInProgress = true;
    if (mergeConfirmBtn) mergeConfirmBtn.disabled = true;
    try {
      const currentList = await getFavorites();
      const baseIndex = currentList.findIndex((item) => item.id === baseItem.id);
      if (baseIndex < 0) {
        if (mergeModalError) mergeModalError.textContent = "元のカードが見つかりませんでした。";
        return;
      }

      const currentBaseItem = currentList[baseIndex];
      const currentCandidates = findMergeCandidates(currentBaseItem, currentList)
        .filter((candidate) => candidateIds.has(candidate.id));
      if (currentCandidates.length !== candidateIds.size) {
        if (mergeModalError) mergeModalError.textContent = "合算対象が変更されました。画面を更新してやり直してください。";
        return;
      }

      const targetIds = new Set([baseItem.id, ...currentCandidates.map((candidate) => candidate.id)]);
      const nowIso = new Date().toISOString();
      const isJa = resolveIsJapanese(currentBaseItem);

      const mergedItem = {
        ...currentBaseItem,
        originalText: isJa ? nextJa : nextEn,
        translatedText: isJa ? nextEn : nextJa,
        tags: nextTags,
        updatedAt: nowIso
      };
      if (trimmedMemo) {
        mergedItem.memo = trimmedMemo;
      } else {
        delete mergedItem.memo;
      }

      const nextList = [];
      for (let i = 0; i < currentList.length; i += 1) {
        const current = currentList[i];
        if (current.id === currentBaseItem.id) {
          nextList.push(mergedItem);
        } else if (!targetIds.has(current.id)) {
          nextList.push(current);
        }
      }

      const saved = await saveFavoritesList(nextList);
      if (!saved) {
        if (mergeModalError) mergeModalError.textContent = "合算結果の保存に失敗しました。";
        return;
      }

      targetIds.forEach((id) => {
        selectedItemIds.delete(id);
        openMemoCardIds.delete(id);
        editingJaCardIds.delete(id);
      });

      mergingInProgress = false;
      closeMergeModal();
      await refreshAndRender();
      await updateListDailyCountBadge();
      showToast(`${targetIds.size}件のカードを1つに合算しました。`);
    } finally {
      mergingInProgress = false;
      if (mergeConfirmBtn) mergeConfirmBtn.disabled = false;
    }
  }

  if (mergeParentTagSelect) {
    mergeParentTagSelect.addEventListener("change", () => {
      const chosenParent = normalizeTagName(mergeParentTagSelect.value);
      if (!chosenParent) {
        draftMergeTags = [];
      } else {
        const currentParent = draftMergeTags.find((t) => !t.includes("/")) || "";
        if (chosenParent !== currentParent) {
          draftMergeTags = [chosenParent];
        }
      }
      renderMergeDraftTags();
    });
  }
  if (mergeSubTagSelect) {
    mergeSubTagSelect.addEventListener("change", () => {
      const chosenSub = normalizeTagName(mergeSubTagSelect.value);
      if (!chosenSub) return;
      const currentParent = draftMergeTags.find((t) => !t.includes("/")) || "";
      const currentChildren = currentParent
        ? draftMergeTags.filter((t) => t.startsWith(`${currentParent}/`))
        : [];
      if (
        currentParent &&
        chosenSub.startsWith(`${currentParent}/`) &&
        currentChildren.length < MAX_CHILD_TAGS_PER_ITEM &&
        !draftMergeTags.includes(chosenSub)
      ) {
        draftMergeTags.push(chosenSub);
        renderMergeDraftTags();
      }
      mergeSubTagSelect.value = "";
    });
  }
  if (mergeCancelBtn) mergeCancelBtn.addEventListener("click", closeMergeModal);
  if (mergeConfirmBtn) mergeConfirmBtn.addEventListener("click", commitMergeModal);
  if (mergeModal) {
    mergeModal.addEventListener("click", (event) => {
      if (event.target === mergeModal) closeMergeModal();
    });
  }

  function openTagRenameModal(targetTagName, trigger = null) {
    const normalized = normalizeTagName(targetTagName);
    if (!normalized || !tagRenameModal || !tagRenameInput) return;

    renamingTagName = normalized;
    tagRenameTrigger = trigger;
    const isSubTag = normalized.includes("/");
    const affectedCount = allItems.filter((item) => {
      const tags = Array.isArray(item.tags) ? item.tags : [];
      return isSubTag
        ? tags.includes(normalized)
        : tags.some((tag) => tag === normalized || tag.startsWith(`${normalized}/`));
    }).length;
    const childCount = !isSubTag
      ? getChildTagNames(normalized, getAllAvailableTags()).length
      : 0;

    if (tagRenameBeforeText) tagRenameBeforeText.textContent = `#${normalized}`;
    if (tagRenameInputLabel) {
      tagRenameInputLabel.textContent = isSubTag
        ? `新しい子タグ名（親タグ: #${normalized.split("/")[0]}）`
        : "新しい親タグ名";
    }
    tagRenameInput.value = isSubTag ? normalized.split("/")[1] : normalized;
    if (tagRenameErrorText) tagRenameErrorText.textContent = "";
    if (tagRenameImpactText) {
      const childNote = childCount > 0
        ? `、紐づく子タグ ${childCount}件も同時に更新されます`
        : "";
      tagRenameImpactText.textContent =
        `このタグが付与されているお気に入り ${affectedCount}件が更新されます${childNote}。`;
    }

    tagRenameModal.classList.add("is-open");
    requestAnimationFrame(() => {
      tagRenameInput.focus();
      tagRenameInput.select();
    });
  }

  async function commitTagRenameModal() {
    if (!renamingTagName || !tagRenameInput || tagRenameConfirmBtn?.disabled) return;
    if (tagRenameConfirmBtn) tagRenameConfirmBtn.disabled = true;
    let res;
    try {
      res = await renameCustomTag(renamingTagName, tagRenameInput.value);
    } finally {
      if (tagRenameConfirmBtn) tagRenameConfirmBtn.disabled = false;
    }
    if (!res.ok) {
      if (res.reason === "cancelled") return;
      const messages = {
        empty: "タグ名を入力してください。",
        slash_in_child: "子タグ名に「/」は使えません。",
        slash_in_parent: "親タグ名に「/」は使えません。",
        storage: "タグ名の更新に失敗しました。"
      };
      if (tagRenameErrorText) {
        tagRenameErrorText.textContent = messages[res.reason] || "有効なタグ名を入力してください。";
      }
      tagRenameInput.focus();
      return;
    }

    if (res.reason !== "unchanged") {
      if (res.oldTag.includes("/")) {
        if (selectedSubTagFilter === res.oldTag) selectedSubTagFilter = res.newTag;
      } else {
        if (selectedTagFilter === res.oldTag) selectedTagFilter = res.newTag;
        if (selectedSubTagFilter.startsWith(`${res.oldTag}/`)) {
          selectedSubTagFilter = `${res.newTag}/${selectedSubTagFilter.slice(res.oldTag.length + 1)}`;
        }
      }
      await refreshAndRender();
      showToast(
        res.merged
          ? `「#${res.oldTag}」を「#${res.newTag}」に統合しました。`
          : `タグを「#${res.oldTag}」から「#${res.newTag}」に変更しました。`
      );
    }
    closeTagRenameModal();
  }

  if (toggleTagEditModeBtn) {
    toggleTagEditModeBtn.addEventListener("click", () => {
      isTagEditMode = !isTagEditMode;
      syncTagEditModeButton();
      renderTagFilters();
    });
  }
  if (tagRenameCancelBtn) {
    tagRenameCancelBtn.addEventListener("click", closeTagRenameModal);
  }
  if (tagRenameConfirmBtn) {
    tagRenameConfirmBtn.addEventListener("click", commitTagRenameModal);
  }
  if (tagRenameModal) {
    tagRenameModal.addEventListener("click", (event) => {
      if (event.target === tagRenameModal) closeTagRenameModal();
    });
  }
  if (tagRenameInput) {
    tagRenameInput.addEventListener("keydown", (event) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Enter") {
        event.preventDefault();
        commitTagRenameModal();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeTagRenameModal();
      }
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && tagRenameModal?.classList.contains("is-open")) {
      event.preventDefault();
      closeTagRenameModal();
    }
    if (event.key === "Escape" && mergeModal?.classList.contains("is-open")) {
      event.preventDefault();
      closeMergeModal();
    }
  });

  function getAllAvailableTags() {
    const fromItems = allItems.flatMap((item) => (Array.isArray(item.tags) ? item.tags : []));
    const tags = Array.from(new Set([...customTags, ...fromItems]));
    const parentTags = tags
      .map((tag) => normalizeTagName(tag))
      .filter((tag) => tag.includes("/"))
      .map((tag) => tag.split("/")[0]);
    return Array.from(new Set([...tags, ...parentTags]));
  }

  function updateNewTagPlaceholder() {
    if (!newTagInput) return;
    newTagInput.placeholder =
      parentTagSelect && parentTagSelect.value ? "の子タグ名を入力" : "新しい親タグ名を入力";
  }

  function syncParentTagSelect() {
    if (!parentTagSelect) return;

    const selectedParentTag = parentTagSelect.value;
    const parentTags = getParentTagNames(getAllAvailableTags());
    parentTagSelect.replaceChildren();

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "親タグ追加";
    parentTagSelect.appendChild(placeholder);

    for (const tag of parentTags) {
      const option = document.createElement("option");
      option.value = tag;
      option.textContent = `#${tag}`;
      parentTagSelect.appendChild(option);
    }

    parentTagSelect.value = parentTags.includes(selectedParentTag) ? selectedParentTag : "";
    updateNewTagPlaceholder();
  }

  function itemMatchesParentAndSubTag(item, parentTag, subTagFilter) {
    const itemTags = Array.isArray(item.tags) ? item.tags : [];
    const belongsToParent = itemTags.some(
      (tag) => tag === parentTag || tag.startsWith(`${parentTag}/`)
    );
    if (!belongsToParent) return false;

    if (subTagFilter === "__ALL__") {
      return true;
    }
    if (subTagFilter === "__UNASSIGNED__") {
      return !itemTags.some((tag) => tag.startsWith(`${parentTag}/`));
    }
    return itemTags.includes(subTagFilter);
  }

  function reorderArrayByDrag(list, sourceItem, targetItem, placeAfter) {
    if (!sourceItem || !targetItem || sourceItem === targetItem) return null;
    const reordered = list.filter((item) => item !== sourceItem);
    const targetIndex = reordered.indexOf(targetItem);
    if (targetIndex === -1) return null;
    reordered.splice(placeAfter ? targetIndex + 1 : targetIndex, 0, sourceItem);
    return reordered;
  }

  async function applyTagOrder(scope, parentTag, nextOrder) {
    if (!Array.isArray(nextOrder)) return;
    const saved = scope === "parent"
      ? await saveParentTagOrder(nextOrder)
      : await saveChildTagOrder({
          ...favoritesChildTagOrder,
          [parentTag]: nextOrder
        });
    if (!saved) {
      showToast(
        scope === "parent"
          ? "親タグの順番を保存できませんでした。"
          : "子タグの順番を保存できませんでした。"
      );
      return;
    }
    await refreshAndRender();
  }

  function buildTagReorderBox({ title, items, formatLabel, scope, parentTag = "" }) {
    const box = document.createElement("div");
    box.className = "tag-reorder-box";

    const titleEl = document.createElement("div");
    titleEl.className = "tag-reorder-box-title";
    titleEl.textContent = title;
    box.appendChild(titleEl);

    const listEl = document.createElement("div");
    listEl.className = "tag-reorder-list";
    let draggedTag = null;
    let dropAfter = false;
    let dropTarget = null;

    const clearDropIndicators = () => {
      listEl.querySelectorAll(".tag-reorder-row").forEach((row) => {
        row.classList.remove("drag-over-top", "drag-over-bottom");
      });
      dropTarget = null;
    };

    items.forEach((tagValue, index) => {
      const row = document.createElement("div");
      row.className = "tag-reorder-row";
      row.draggable = true;

      row.addEventListener("dragstart", (event) => {
        draggedTag = tagValue;
        row.classList.add("is-dragging");
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", tagValue);
        }
      });

      row.addEventListener("dragover", (event) => {
        if (!draggedTag || draggedTag === tagValue) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
        const rect = row.getBoundingClientRect();
        dropAfter = event.clientY >= rect.top + rect.height / 2;
        clearDropIndicators();
        dropTarget = row;
        row.classList.add(dropAfter ? "drag-over-bottom" : "drag-over-top");
      });

      row.addEventListener("dragleave", (event) => {
        if (!row.contains(event.relatedTarget)) {
          row.classList.remove("drag-over-top", "drag-over-bottom");
          if (dropTarget === row) dropTarget = null;
        }
      });

      row.addEventListener("drop", async (event) => {
        event.preventDefault();
        const rect = row.getBoundingClientRect();
        const placeAfter = event.clientY >= rect.top + rect.height / 2;
        clearDropIndicators();
        if (!draggedTag || draggedTag === tagValue) return;
        const nextOrder = reorderArrayByDrag(items, draggedTag, tagValue, placeAfter);
        draggedTag = null;
        await applyTagOrder(scope, parentTag, nextOrder);
      });

      row.addEventListener("dragend", () => {
        draggedTag = null;
        row.classList.remove("is-dragging");
        clearDropIndicators();
      });

      const main = document.createElement("div");
      main.className = "tag-reorder-row-main";

      const handle = document.createElement("span");
      handle.className = "tag-reorder-handle";
      handle.textContent = "⋮⋮";
      handle.setAttribute("aria-hidden", "true");

      const nameEl = document.createElement("span");
      nameEl.className = "tag-reorder-name";
      nameEl.textContent = formatLabel(tagValue);
      main.appendChild(handle);
      main.appendChild(nameEl);

      const actions = document.createElement("div");
      actions.className = "tag-reorder-actions";
      const createStepButton = (text, offset, disabled) => {
        const button = document.createElement("button");
        const label = formatLabel(tagValue);
        button.type = "button";
        button.className = "tag-order-btn";
        button.textContent = text;
        button.title = `「${label}」を${offset < 0 ? "上" : "下"}へ移動`;
        button.setAttribute("aria-label", button.title);
        button.disabled = disabled;
        button.addEventListener("click", async (event) => {
          event.stopPropagation();
          const targetIndex = index + offset;
          if (targetIndex < 0 || targetIndex >= items.length) return;
          const nextOrder = [...items];
          [nextOrder[index], nextOrder[targetIndex]] = [
            nextOrder[targetIndex],
            nextOrder[index]
          ];
          await applyTagOrder(scope, parentTag, nextOrder);
        });
        return button;
      };

      actions.appendChild(createStepButton("↑", -1, index === 0));
      actions.appendChild(createStepButton("↓", 1, index === items.length - 1));
      row.appendChild(main);
      row.appendChild(actions);
      listEl.appendChild(row);
    });

    box.appendChild(listEl);
    return box;
  }

  function renderTagReorderPanel(parentTags, childTags) {
    if (!tagReorderPanel) return;
    tagReorderPanel.innerHTML = "";
    tagReorderPanel.classList.remove("is-open");
    if (!isTagEditMode) return;

    const hasSortableParents = parentTags.length > 0;
    const hasSortableChildren =
      parentTags.includes(selectedTagFilter) && childTags.length > 0;
    if (!hasSortableParents && !hasSortableChildren) return;

    tagReorderPanel.classList.add("is-open");
    if (hasSortableParents) {
      tagReorderPanel.appendChild(
        buildTagReorderBox({
          title: "親タグの並び替え（ドラッグ または ↑↓）",
          items: parentTags,
          formatLabel: (tag) => `#${tag}`,
          scope: "parent"
        })
      );
    }
    if (hasSortableChildren) {
      tagReorderPanel.appendChild(
        buildTagReorderBox({
          title: `子タグの並び替え（#${selectedTagFilter}）`,
          items: childTags,
          formatLabel: (tag) => `#${tag.slice(selectedTagFilter.length + 1)}`,
          scope: "child",
          parentTag: selectedTagFilter
        })
      );
    }
  }

  function getItemTimestamp(item) {
    const raw = (item && (item.createdAt || item.updatedAt)) || "";
    const ts = raw ? Date.parse(raw) : NaN;
    return Number.isNaN(ts) ? 0 : ts;
  }

  function getFilteredItems() {
    const q = (searchInput.value || "").trim().toLowerCase();
    const nowDate = new Date();

    const filtered = allItems.filter((item) => {
      if (filterTodayOnly && !isSameLocalDate(item.createdAt, nowDate)) {
        return false;
      }

      const itemTags = Array.isArray(item.tags) ? item.tags : [];

      if (selectedTagFilter === "__UNTAGGED__") {
        if (itemTags.length > 0) return false;
      } else if (selectedTagFilter !== "__ALL__") {
        if (!itemMatchesParentAndSubTag(item, selectedTagFilter, selectedSubTagFilter)) {
          return false;
        }
      }

      if (!q) return true;
      return (
        (item.originalText || "").toLowerCase().includes(q) ||
        (item.translatedText || "").toLowerCase().includes(q) ||
        itemTags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return sortItemsByCurrentOrder(filtered);
  }

  function sortItemsByCurrentOrder(items) {
    const sorted = [...items];
    if (currentSortOrder === "oldest") {
      sorted.sort((a, b) => getItemTimestamp(a) - getItemTimestamp(b));
    } else if (currentSortOrder === "en_asc") {
      sorted.sort((a, b) =>
        getItemEnJa(a).enText.trim().localeCompare(getItemEnJa(b).enText.trim(), "en", {
          sensitivity: "base"
        })
      );
    } else if (currentSortOrder === "en_desc") {
      sorted.sort((a, b) =>
        getItemEnJa(b).enText.trim().localeCompare(getItemEnJa(a).enText.trim(), "en", {
          sensitivity: "base"
        })
      );
    } else if (currentSortOrder === "weak") {
      sorted.sort(compareFavoriteWeakness);
    } else {
      sorted.sort((a, b) => getItemTimestamp(b) - getItemTimestamp(a));
    }
    return sorted;
  }

  function getSelectAllScopeItems() {
    if (selectedTagFilter === "__UNTAGGED__") {
      return allItems.filter((item) => !Array.isArray(item.tags) || item.tags.length === 0);
    }
    if (selectedTagFilter !== "__ALL__") {
      return allItems.filter((item) =>
        itemMatchesParentAndSubTag(item, selectedTagFilter, selectedSubTagFilter)
      );
    }
    return allItems;
  }

  function syncBulkControlsState() {
    const validIds = new Set(allItems.map((item) => item.id));
    for (const id of Array.from(selectedItemIds)) {
      if (!validIds.has(id)) {
        selectedItemIds.delete(id);
      }
    }

    const selectedCount = selectedItemIds.size;
    if (selectedCountLabel) {
      selectedCountLabel.textContent = `${selectedCount}件`;
    }
    if (deleteSelectedBtn) {
      deleteSelectedBtn.disabled = selectedCount === 0;
      deleteSelectedBtn.textContent =
        selectedCount > 0 ? `選択削除 (${selectedCount}件)` : "選択削除";
    }

    const scopeItems = getSelectAllScopeItems();
    if (selectAllCheckbox) {
      const allScopeSelected =
        scopeItems.length > 0 && scopeItems.every((item) => selectedItemIds.has(item.id));
      selectAllCheckbox.checked = allScopeSelected;
      selectAllCheckbox.disabled = scopeItems.length === 0;
    }
  }

  function getExportTargetItems() {
    if (selectedItemIds.size > 0) {
      return sortItemsByCurrentOrder(allItems.filter((item) => selectedItemIds.has(item.id)));
    }
    return getFilteredItems();
  }

  function syncTagPanelBadge() {
    if (!selectedFavTagsBadge) return;
    selectedFavTagsBadge.style.display = "inline-flex";
    if (selectedTagFilter === "__ALL__") {
      selectedFavTagsBadge.textContent = "すべて";
    } else if (selectedTagFilter === "__UNTAGGED__") {
      selectedFavTagsBadge.textContent = "未設定";
    } else if (selectedSubTagFilter && selectedSubTagFilter !== "__ALL__") {
      selectedFavTagsBadge.textContent = `#${selectedSubTagFilter}`;
    } else {
      selectedFavTagsBadge.textContent = `#${selectedTagFilter}`;
    }
  }

  function syncTagPanelVisibility() {
    if (tagPanel) {
      tagPanel.style.display = isTagPanelOpen ? "" : "none";
    }
    if (toggleTagPanelBtn) {
      toggleTagPanelBtn.setAttribute("aria-expanded", String(isTagPanelOpen));
    }
    syncTagPanelBadge();
  }

  if (toggleTagPanelBtn) {
    toggleTagPanelBtn.addEventListener("click", () => {
      isTagPanelOpen = !isTagPanelOpen;
      syncTagPanelVisibility();
    });
  }
  syncTagPanelVisibility();

  function renderTagFilters() {
    syncTagPanelBadge();
    if (!tagFilterList) return;
    tagFilterList.innerHTML = "";
    if (subTagFilterList) {
      subTagFilterList.innerHTML = "";
      subTagFilterList.style.display = "none";
    }

    const availableTags = getAllAvailableTags();
    const parentTags = getParentTagNames(availableTags);
    if (
      selectedTagFilter !== "__ALL__" &&
      selectedTagFilter !== "__UNTAGGED__" &&
      !parentTags.includes(selectedTagFilter)
    ) {
      selectedTagFilter = "__ALL__";
      selectedSubTagFilter = "__ALL__";
    }

    const childTags = parentTags.includes(selectedTagFilter)
      ? getChildTagNames(selectedTagFilter, availableTags)
      : [];
    if (
      childTags.length === 0 ||
      (selectedSubTagFilter !== "__UNASSIGNED__" && !childTags.includes(selectedSubTagFilter))
    ) {
      selectedSubTagFilter = "__ALL__";
    }

    const createFilterChip = (
      label,
      filterKey,
      { isSubTag = false, removableTagName = null } = {}
    ) => {
      const chip = document.createElement("span");
      const isActive = isSubTag
        ? selectedSubTagFilter === filterKey
        : selectedTagFilter === filterKey;
      chip.className = (isSubTag ? "sub-filter-chip" : "filter-chip") +
        (isActive ? " active" : "");
      chip.textContent = label;
      chip.addEventListener("click", () => {
        if (isTagEditMode) {
          if (removableTagName) {
            openTagRenameModal(removableTagName, chip.querySelector(".tag-edit-btn"));
          }
          return;
        }
        selectedItemIds.clear();
        currentPage = 1;
        if (isSubTag) {
          selectedSubTagFilter = filterKey;
        } else {
          selectedTagFilter = filterKey;
          selectedSubTagFilter = "__ALL__";
        }
        renderTagFilters();
        renderList();
      });

      if (removableTagName) {
        if (isTagEditMode) {
          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.className = "tag-edit-btn";
          editBtn.textContent = "✏️";
          editBtn.title = `タグ「${removableTagName}」を編集`;
          editBtn.setAttribute("aria-label", `タグ「${removableTagName}」を編集`);
          editBtn.addEventListener("click", (event) => {
            event.stopPropagation();
            openTagRenameModal(removableTagName, editBtn);
          });
          chip.appendChild(editBtn);
        }

        const delX = document.createElement("span");
        delX.className = "tag-del-x";
        delX.textContent = "✕";
        delX.title = `タグ「${removableTagName}」を削除`;
        delX.addEventListener("click", async (e) => {
          e.stopPropagation();
          const hasChildTags = !removableTagName.includes("/") &&
            getChildTagNames(removableTagName, availableTags).length > 0;
          const deleteNote = hasChildTags
            ? "（紐づく子タグも一緒に削除され、付与されているお気に入りからも外れます）"
            : "（付与されているお気に入りからもこのタグが外れます）";
          const confirmed = window.confirm(
            `タグ「#${removableTagName}」を削除しますか？\n${deleteNote}`
          );
          if (!confirmed) return;

          selectedItemIds.clear();
          const deleted = await deleteCustomTag(removableTagName);
          if (!deleted) {
            showToast(`タグ「#${removableTagName}」を削除できませんでした。`);
            return;
          }
          if (!removableTagName.includes("/") && selectedTagFilter === removableTagName) {
            selectedTagFilter = "__ALL__";
            selectedSubTagFilter = "__ALL__";
          } else if (isSubTag && selectedSubTagFilter === removableTagName) {
            selectedSubTagFilter = "__ALL__";
          }
          await refreshAndRender();
          showToast(`タグ「#${removableTagName}」を削除しました。`);
        });
        chip.appendChild(delX);
      }

      return chip;
    };

    tagFilterList.appendChild(createFilterChip("すべて", "__ALL__"));
    tagFilterList.appendChild(createFilterChip("未設定", "__UNTAGGED__"));

    parentTags.forEach((tag) => {
      tagFilterList.appendChild(
        createFilterChip(`#${tag}`, tag, { removableTagName: tag })
      );
    });

    if (subTagFilterList && parentTags.includes(selectedTagFilter) && childTags.length > 0) {
      const hasUnassignedSubTagItem = allItems.some((item) => {
        const itemTags = Array.isArray(item.tags) ? item.tags : [];
        const belongsToParent = itemTags.some(
          (tag) => tag === selectedTagFilter || tag.startsWith(`${selectedTagFilter}/`)
        );
        return belongsToParent && !itemTags.some((tag) => tag.startsWith(`${selectedTagFilter}/`));
      });

      if (!hasUnassignedSubTagItem && selectedSubTagFilter === "__UNASSIGNED__") {
        selectedSubTagFilter = "__ALL__";
      }

      subTagFilterList.style.display = "flex";
      subTagFilterList.appendChild(
        createFilterChip("すべて", "__ALL__", { isSubTag: true })
      );
      if (hasUnassignedSubTagItem) {
        subTagFilterList.appendChild(
          createFilterChip("未設定", "__UNASSIGNED__", { isSubTag: true })
        );
      }
      childTags.forEach((tag) => {
        const childName = tag.slice(selectedTagFilter.length + 1);
        subTagFilterList.appendChild(
          createFilterChip(`#${childName}`, tag, {
            isSubTag: true,
            removableTagName: tag
          })
        );
      });
    }
    renderTagReorderPanel(parentTags, childTags);
  }

  function renderPagination(totalItems, totalPages) {
    if (!paginationBar) return;
    paginationBar.innerHTML = "";
    if (totalItems === 0 || totalPages <= 1) {
      paginationBar.style.display = "none";
      return;
    }

    paginationBar.style.display = "flex";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "pagination-btn";
    prevBtn.textContent = "← 前へ";
    prevBtn.disabled = currentPage <= 1;
    prevBtn.addEventListener("click", () => {
      if (currentPage <= 1) return;
      currentPage -= 1;
      renderList();
      window.scrollTo({ top: 0 });
    });

    const info = document.createElement("div");
    info.className = "pagination-info";

    const pageSelect = document.createElement("select");
    pageSelect.className = "pagination-select";
    pageSelect.setAttribute("aria-label", "ページを選択");
    for (let p = 1; p <= totalPages; p += 1) {
      const opt = document.createElement("option");
      opt.value = String(p);
      opt.textContent = String(p);
      if (p === currentPage) opt.selected = true;
      pageSelect.appendChild(opt);
    }
    pageSelect.addEventListener("change", () => {
      const nextPage = Number(pageSelect.value);
      if (
        !Number.isInteger(nextPage) ||
        nextPage < 1 ||
        nextPage > totalPages ||
        nextPage === currentPage
      ) {
        return;
      }
      currentPage = nextPage;
      renderList();
      window.scrollTo({ top: 0 });
    });

    const totalText = document.createElement("span");
    totalText.textContent = `/ ${totalPages} ページ`;

    info.appendChild(pageSelect);
    info.appendChild(totalText);

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "pagination-btn";
    nextBtn.textContent = "次へ →";
    nextBtn.disabled = currentPage >= totalPages;
    nextBtn.addEventListener("click", () => {
      if (currentPage >= totalPages) return;
      currentPage += 1;
      renderList();
      window.scrollTo({ top: 0 });
    });

    paginationBar.appendChild(prevBtn);
    paginationBar.appendChild(info);
    paginationBar.appendChild(nextBtn);
  }

  function renderList() {
    const filtered = getFilteredItems();
    const availableTags = getAllAvailableTags();

    countLabel.textContent = `${filtered.length} / ${allItems.length}件`;
    listContainer.innerHTML = "";

    if (filtered.length === 0) {
      currentPage = 1;
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = allItems.length === 0
        ? "まだお気に入りが登録されていません。翻訳ポップアップや手動翻訳の「☆ 保存」から追加できます。"
        : "条件に一致する項目がありません。";
      listContainer.appendChild(empty);
      renderPagination(0, 1);
      syncBulkControlsState();
      return;
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const pageItems = filtered.slice(startIndex, startIndex + ITEMS_PER_PAGE);

    pageItems.forEach((item) => {
      const card = document.createElement("div");
      card.className = "card";
      card.dataset.itemId = item.id;

      const meta = document.createElement("div");
      meta.className = "meta";

      const dateSpan = document.createElement("span");
      dateSpan.textContent = formatDateJa(item.createdAt);

      meta.appendChild(dateSpan);

      const { enText, jaText } = getItemEnJa(item);
      const hasMemo = Boolean(item.memo && String(item.memo).trim());
      const isMemoOpen = openMemoCardIds.has(item.id);

      const cardTopRow = document.createElement("div");
      cardTopRow.className = "card-top-row";

      const cardTopLeft = document.createElement("div");
      cardTopLeft.className = "card-top-left";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "card-select-checkbox";
      checkbox.checked = selectedItemIds.has(item.id);
      checkbox.setAttribute("aria-label", `${enText} を選択`);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) {
          selectedItemIds.add(item.id);
        } else {
          selectedItemIds.delete(item.id);
        }
        syncBulkControlsState();
      });

      cardTopLeft.appendChild(checkbox);
      cardTopRow.appendChild(cardTopLeft);
      cardTopRow.appendChild(meta);

      const isEditingJa = editingJaCardIds.has(item.id);

      const wordRow = document.createElement("div");
      wordRow.className = "word-row";

      let enInput = null;
      if (isEditingJa) {
        const enGroup = document.createElement("div");
        enGroup.className = "edit-field-group";
        const enLabel = document.createElement("span");
        enLabel.className = "edit-field-label";
        enLabel.textContent = "英文";
        enInput = document.createElement("textarea");
        enInput.rows = 2;
        enInput.className = "trans-edit-input";
        enInput.value = enText;
        enInput.setAttribute("aria-label", "英文を編集");
        enGroup.appendChild(enLabel);
        enGroup.appendChild(enInput);
        wordRow.appendChild(enGroup);
      } else {
        const enSpeakRow = document.createElement("div");
        enSpeakRow.className = "en-speak-row";

        const speakBtn = document.createElement("button");
        speakBtn.type = "button";
        speakBtn.className = "speak-en-btn";
        speakBtn.textContent = "🔊";
        speakBtn.title = "英語を発音";
        speakBtn.setAttribute("aria-label", `${enText} を英語で発音`);
        speakBtn.addEventListener("click", () => {
          speakFavoriteEnglish(enText).catch((error) => {
            console.error("Failed to speak favorite English text.", error);
            showToast("英語音声の再生に失敗しました。");
          });
        });

        const origEl = document.createElement("div");
        origEl.className = "orig";
        origEl.textContent = enText;
        enSpeakRow.appendChild(speakBtn);
        enSpeakRow.appendChild(origEl);
        wordRow.appendChild(enSpeakRow);
      }

      const memoSideArea = document.createElement("div");
      memoSideArea.className = "memo-side-area";

      const memoToggleBtn = document.createElement("button");
      memoToggleBtn.type = "button";
      memoToggleBtn.className = "memo-toggle-btn"
        + (hasMemo ? " has-memo" : "")
        + (isMemoOpen ? " is-active" : "");
      memoToggleBtn.textContent = hasMemo ? "📝 メモ編集" : "📝 メモ";
      memoToggleBtn.setAttribute("aria-pressed", String(isMemoOpen));
      memoToggleBtn.addEventListener("click", () => {
        if (openMemoCardIds.has(item.id)) {
          openMemoCardIds.delete(item.id);
        } else {
          openMemoCardIds.add(item.id);
        }
        renderList();
      });

      memoSideArea.appendChild(memoToggleBtn);
      wordRow.appendChild(memoSideArea);

      const editJaBtn = document.createElement("button");
      editJaBtn.type = "button";
      editJaBtn.className = "trans-edit-btn" + (isEditingJa ? " is-active" : "");
      editJaBtn.textContent = "✏️ 編集";
      editJaBtn.setAttribute("aria-pressed", String(isEditingJa));
      editJaBtn.addEventListener("click", () => {
        if (editingJaCardIds.has(item.id)) {
          editingJaCardIds.delete(item.id);
        } else {
          editingJaCardIds.add(item.id);
        }
        renderList();
      });

      let transAreaEl;

      if (isEditingJa) {
        transAreaEl = document.createElement("div");
        transAreaEl.className = "trans-edit-box";

        const transRow = document.createElement("div");
        transRow.className = "trans-row";

        const jaGroup = document.createElement("div");
        jaGroup.className = "edit-field-group";
        const jaLabel = document.createElement("span");
        jaLabel.className = "edit-field-label";
        jaLabel.textContent = "日本文";
        const transInput = document.createElement("textarea");
        transInput.rows = 2;
        transInput.className = "trans-edit-input";
        transInput.value = jaText;
        transInput.setAttribute("aria-label", "日本文を編集");
        jaGroup.appendChild(jaLabel);
        jaGroup.appendChild(transInput);

        transRow.appendChild(jaGroup);
        transRow.appendChild(editJaBtn);

        requestAnimationFrame(() => {
          transInput.focus();
          const len = transInput.value.length;
          try {
            transInput.setSelectionRange(len, len);
          } catch (_) {}
        });

        async function commitCardEdit() {
          const nextEn = enInput.value.trim();
          const nextJa = transInput.value.trim();
          if (!nextEn || !nextJa) {
            showToast("英文と日本文の両方を入力してください。");
            (!nextEn ? enInput : transInput).focus();
            return;
          }
          const res = await saveItemEnJaTexts(item.id, nextEn, nextJa);
          if (res && res.ok) {
            editingJaCardIds.delete(item.id);
            await refreshAndRender();
            showToast("更新しました。");
          } else {
            showToast("更新に失敗しました。");
          }
        }

        function handleEditKeydown(event) {
          if (event.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            commitCardEdit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            editingJaCardIds.delete(item.id);
            renderList();
          }
        }

        enInput.addEventListener("keydown", handleEditKeydown);
        transInput.addEventListener("keydown", handleEditKeydown);

        const actionsRow = document.createElement("div");
        actionsRow.className = "edit-actions-row";

        const saveEditBtn = document.createElement("button");
        saveEditBtn.type = "button";
        saveEditBtn.className = "trans-save-btn";
        saveEditBtn.textContent = "保存";
        saveEditBtn.addEventListener("click", commitCardEdit);

        actionsRow.appendChild(saveEditBtn);

        transAreaEl.appendChild(transRow);
        transAreaEl.appendChild(actionsRow);
      } else {
        transAreaEl = document.createElement("div");
        transAreaEl.className = "trans-row";

        const transEl = document.createElement("div");
        transEl.className = "trans";
        transEl.textContent = jaText;

        transAreaEl.appendChild(transEl);
        transAreaEl.appendChild(editJaBtn);
      }

      let memoDisplayEl = null;
      if (hasMemo) {
        memoDisplayEl = document.createElement("div");
        memoDisplayEl.className = "memo-display-text memo-preview-badge";
        appendHighlightedMemo(memoDisplayEl, "📝 ", item.memo);
      }

      let memoEditorEl = null;
      if (isMemoOpen) {
        memoEditorEl = document.createElement("div");
        memoEditorEl.className = "memo-editor-box";

        const textarea = document.createElement("textarea");
        textarea.className = "memo-textarea";
        textarea.placeholder = "メモを入力（空のまま保存すると削除されます）";
        textarea.value = String(item.memo || "");

        requestAnimationFrame(() => {
          textarea.focus();
          const endPos = textarea.value.length;
          try {
            textarea.setSelectionRange(endPos, endPos);
          } catch (_) {}
        });

        async function saveMemo() {
          const nextVal = textarea.value.trim();
          try {
            const ok = await saveItemMemo(item.id, nextVal);
            if (ok) {
              openMemoCardIds.delete(item.id);
              await refreshAndRender();
              showToast(nextVal ? "メモを保存しました。" : "メモを削除しました。");
            } else {
              showToast("メモの保存に失敗しました。");
            }
          } catch (error) {
            console.error("Failed to save favorite memo.", error);
            showToast("メモの保存に失敗しました。");
          }
        }

        textarea.addEventListener("keydown", (event) => {
          if (event.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            saveMemo();
          }
        });

        const saveMemoBtn = document.createElement("button");
        saveMemoBtn.type = "button";
        saveMemoBtn.className = "memo-save-btn";
        saveMemoBtn.textContent = "保存";
        saveMemoBtn.addEventListener("click", saveMemo);

        memoEditorEl.appendChild(textarea);
        memoEditorEl.appendChild(saveMemoBtn);

        const memoEditorRow = document.createElement("div");
        memoEditorRow.className = "memo-editor-row";
        const memoWidthSpacer = document.createElement("span");
        memoWidthSpacer.className = "trans-edit-btn memo-width-spacer";
        memoWidthSpacer.setAttribute("aria-hidden", "true");
        memoWidthSpacer.textContent = "✏️ 編集";
        memoEditorRow.appendChild(memoEditorEl);
        memoEditorRow.appendChild(memoWidthSpacer);
        memoEditorEl = memoEditorRow;
      }

      // カード内のタグ表示・付け外し行
      const tagsRow = document.createElement("div");
      tagsRow.className = "card-tags-row";

      const itemTags = Array.isArray(item.tags) ? item.tags : [];
      const normalizedItemTags = new Set(itemTags.map((tag) => normalizeTagName(tag)));
      const hasParentTag = itemTags.some((tag) => !normalizeTagName(tag).includes("/"));
      const childTagCount = itemTags.filter((tag) => normalizeTagName(tag).includes("/")).length;

      itemTags.forEach((tag) => {
        const normalizedTag = normalizeTagName(tag);
        const separatorIndex = normalizedTag.indexOf("/");
        const isSubTag = separatorIndex >= 0;
        const tagBadge = document.createElement("span");
        tagBadge.className = isSubTag ? "item-tag sub-item-tag" : "item-tag";

        const tagLabel = document.createElement("span");
        tagLabel.className = "item-tag-label";
        tagLabel.textContent = isSubTag
          ? `#${normalizedTag.slice(separatorIndex + 1)}`
          : `#${tag}`;
        tagLabel.title = "このタグで絞り込む";
        tagLabel.addEventListener("click", () => {
          selectedItemIds.clear();
          if (isSubTag) {
            selectedTagFilter = normalizedTag.slice(0, separatorIndex);
            selectedSubTagFilter = normalizedTag;
          } else {
            selectedTagFilter = normalizedTag;
            selectedSubTagFilter = "__ALL__";
          }
          renderTagFilters();
          const nextFiltered = getFilteredItems();
          const targetIdx = nextFiltered.findIndex((entry) => entry.id === item.id);
          currentPage = targetIdx >= 0 ? Math.floor(targetIdx / ITEMS_PER_PAGE) + 1 : 1;
          pendingScrollItemId = item.id;
          renderList();
        });

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.textContent = "✕";
        removeBtn.title = "タグを外す";
        removeBtn.addEventListener("click", async (event) => {
          event.stopPropagation();
          await toggleItemTag(item.id, tag, false);
          if (!isSubTag) {
            const prefix = `${normalizedTag}/`;
            const childTagsToRemove = itemTags.filter((t) =>
              normalizeTagName(t).startsWith(prefix)
            );
            for (const childTag of childTagsToRemove) {
              await toggleItemTag(item.id, childTag, false);
            }
          }
          await refreshAndRender();
        });

        tagBadge.appendChild(tagLabel);
        tagBadge.appendChild(removeBtn);
        tagsRow.appendChild(tagBadge);
      });

      if (!hasParentTag) {
        const availableParentTags = getParentTagNames(availableTags);
        if (availableParentTags.length > 0) {
          const select = document.createElement("select");
          select.className = "tag-assign-select";

          const placeholderOpt = document.createElement("option");
          placeholderOpt.value = "";
          placeholderOpt.textContent = "＋ 親タグ";
          select.appendChild(placeholderOpt);

          availableParentTags.forEach((tag) => {
            const opt = document.createElement("option");
            opt.value = tag;
            opt.textContent = `#${tag}`;
            select.appendChild(opt);
          });

          select.addEventListener("change", async () => {
            const chosen = select.value;
            if (!chosen) return;
            await toggleItemTag(item.id, chosen, true);
            await refreshAndRender();
          });

          tagsRow.appendChild(select);
        }
      } else if (childTagCount < MAX_CHILD_TAGS_PER_ITEM) {
        const currentParentTag = itemTags
          .map((tag) => normalizeTagName(tag))
          .find((tag) => !tag.includes("/"));
        const childCandidates = currentParentTag
          ? getChildTagNames(currentParentTag, availableTags).filter(
              (tag) => !normalizedItemTags.has(tag)
            )
          : [];

        if (currentParentTag && childCandidates.length > 0) {
          const select = document.createElement("select");
          select.className = "tag-assign-select sub-tag-assign-select";
          select.setAttribute("aria-label", `#${currentParentTag} の子タグを追加`);

          const placeholderOpt = document.createElement("option");
          placeholderOpt.value = "";
          placeholderOpt.textContent = "＋ 子タグ";
          select.appendChild(placeholderOpt);

          childCandidates.forEach((tag) => {
            const option = document.createElement("option");
            option.value = tag;
            option.textContent = `#${tag.slice(currentParentTag.length + 1)}`;
            select.appendChild(option);
          });

          select.addEventListener("change", async () => {
            const chosenSubTag = select.value;
            if (!chosenSubTag) return;
            await toggleItemTag(item.id, chosenSubTag, true);
            await refreshAndRender();
          });

          tagsRow.appendChild(select);
        }
      }

      const footer = document.createElement("div");
      footer.className = "card-footer";

      if (item.pageUrl) {
        const link = document.createElement("a");
        link.href = item.pageUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = item.pageTitle || item.pageUrl;
        footer.appendChild(link);
      } else if (item.pageTitle === "テキスト登録" || item.pageTitle === "テキスト一括登録") {
        const sourceLabel = document.createElement("span");
        sourceLabel.textContent = "テキスト登録";
        footer.appendChild(sourceLabel);
      } else if (item.pageTitle === "手動入力") {
        const sourceLabel = document.createElement("span");
        sourceLabel.textContent = "手動入力";
        footer.appendChild(sourceLabel);
      } else {
        footer.appendChild(document.createElement("span"));
      }

      const delBtn = document.createElement("button");
      delBtn.className = "btn-danger";
      delBtn.type = "button";
      delBtn.textContent = "削除";
      delBtn.addEventListener("click", async () => {
        const labelText = enText || jaText || "この項目";
        const confirmed = window.confirm(
          `「${labelText}」を削除しますか？この操作は元に戻せません。`
        );
        if (!confirmed) return;

        const ok = await deleteFavoriteItem(item.id);
        if (ok) {
          await refreshAndRender();
          showToast("削除しました。");
        } else {
          showToast("削除に失敗しました。");
        }
      });

      const footerActions = document.createElement("div");
      footerActions.style.display = "inline-flex";
      footerActions.style.alignItems = "center";
      footerActions.style.gap = "10px";

      const mergeCandidates = findMergeCandidates(item, allItems);
      if (mergeCandidates.length > 0) {
        const mergeBtn = document.createElement("button");
        mergeBtn.className = "btn-merge";
        mergeBtn.type = "button";
        mergeBtn.textContent = "合算";
        mergeBtn.addEventListener("click", () => {
          openMergeModal(item, mergeCandidates, mergeBtn);
        });
        footerActions.appendChild(mergeBtn);
      }

      if (!hasLineBreak(jaText) && hasLineBreak(enText)) {
        const splitBtn = document.createElement("button");
        splitBtn.className = "btn-split";
        splitBtn.type = "button";
        splitBtn.textContent = "分割";
        splitBtn.addEventListener("click", async () => {
          const res = await splitFavoriteItemByNewlines(item.id);
          if (res && res.ok) {
            openMemoCardIds.delete(item.id);
            editingJaCardIds.delete(item.id);
            selectedItemIds.delete(item.id);
            await refreshAndRender();
            showToast(`${res.count}件に分割しました。`);
          } else {
            showToast("分割できませんでした。");
          }
        });
        footerActions.appendChild(splitBtn);
      }

      footerActions.appendChild(delBtn);
      footer.appendChild(footerActions);

      card.appendChild(cardTopRow);
      card.appendChild(wordRow);
      card.appendChild(transAreaEl);
      if (memoEditorEl) {
        card.appendChild(memoEditorEl);
      } else if (memoDisplayEl) {
        card.appendChild(memoDisplayEl);
      }
      card.appendChild(tagsRow);
      card.appendChild(footer);
      listContainer.appendChild(card);
    });
    renderPagination(filtered.length, totalPages);
    syncBulkControlsState();
    if (pendingScrollItemId) {
      const targetId = pendingScrollItemId;
      pendingScrollItemId = null;
      const targetCard = Array.from(listContainer.querySelectorAll(".card")).find(
        (el) => el.dataset.itemId === targetId
      );
      if (targetCard) {
        targetCard.scrollIntoView({ block: "center" });
      }
    }
  }

  window.__qtvResetPage = () => {
    currentPage = 1;
  };
  window.__qtvRenderList = renderList;

  async function refreshAndRender() {
    [allItems, customTags, favoritesParentTagOrder, favoritesChildTagOrder] = await Promise.all([
      getFavorites(),
      getCustomTags(),
      getParentTagOrder(),
      getChildTagOrder()
    ]);
    await syncBulkImportCommonTagOptions(customTags);
    syncParentTagSelect();
    renderTagFilters();
    renderList();
  }

  window.__qtvShowToast = showToast;
  window.__qtvRefreshFavoritesList = refreshAndRender;

  async function handleCreateTag() {
    if (!newTagInput) return;
    const childName = String(newTagInput.value || "")
      .trim()
      .replace(/^#+/, "")
      .trim();
    if (!childName) {
      showToast("タグ名を入力してください。");
      return;
    }
    if (childName.includes("/")) {
      showToast("子タグ名に「/」は使わず、親タグを選択してください。");
      return;
    }

    const parentTag = parentTagSelect ? normalizeTagName(parentTagSelect.value) : "";
    const tagName = parentTag ? `${parentTag}/${childName}` : childName;
    const res = await createCustomTag(tagName);
    if (!res.ok) {
      if (res.reason === "duplicate") {
        showToast(`タグ「#${res.tag}」は既に存在します。`);
      } else if (res.reason === "invalid") {
        showToast("親タグ/子タグの形式で入力してください。");
      } else if (res.reason === "storage") {
        showToast("タグを保存できませんでした。");
      } else {
        showToast("タグ名を入力してください。");
      }
      return;
    }
    newTagInput.value = "";
    await refreshAndRender();
    showToast(`タグ「#${res.tag}」を追加しました。`);
  }

  if (addTagBtn) {
    addTagBtn.addEventListener("click", handleCreateTag);
  }
  if (parentTagSelect) {
    parentTagSelect.addEventListener("change", updateNewTagPlaceholder);
  }
  if (newTagInput) {
    newTagInput.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) {
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        handleCreateTag();
      }
    });
  }

  if (selectAllCheckbox) {
    selectAllCheckbox.addEventListener("change", () => {
      const scopeItems = getSelectAllScopeItems();
      const shouldSelect = selectAllCheckbox.checked;
      scopeItems.forEach((item) => {
        if (shouldSelect) {
          selectedItemIds.add(item.id);
        } else {
          selectedItemIds.delete(item.id);
        }
      });
      syncBulkControlsState();
      renderList();
    });
  }

  if (deleteSelectedBtn) {
    deleteSelectedBtn.addEventListener("click", async () => {
      const idsToDelete = Array.from(selectedItemIds);
      if (idsToDelete.length === 0) return;

      const confirmed = window.confirm(
        `選択した ${idsToDelete.length} 件のお気に入りを削除しますか？この操作は元に戻せません。`
      );
      if (!confirmed) return;

      const idSet = new Set(idsToDelete);
      const nextList = allItems.filter((item) => !idSet.has(item.id));
      const ok = await saveFavoritesList(nextList);
      if (ok) {
        idsToDelete.forEach((id) => {
          selectedItemIds.delete(id);
          openMemoCardIds.delete(id);
        });
        await refreshAndRender();
        showToast(`${idsToDelete.length}件を削除しました。`);
      } else {
        showToast("一括削除に失敗しました。");
      }
    });
  }

  function getDateStamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  }

  function syncExportActionUi() {
    const isDownload = exportActionMode === "download";
    const actionLabel = isDownload ? "DL" : "コピー";
    const toggleIcon = isDownload ? "⬇️" : "📑";
    if (exportMdBtn) {
      exportMdBtn.textContent = "MD";
      exportMdBtn.title = `MD ${actionLabel}`;
    }
    if (exportCsvBtn) {
      exportCsvBtn.textContent = "CSV";
      exportCsvBtn.title = `CSV ${actionLabel}`;
    }
    if (toggleExportActionBtn) {
      toggleExportActionBtn.textContent = toggleIcon;
      toggleExportActionBtn.setAttribute("aria-pressed", String(isDownload));
      toggleExportActionBtn.setAttribute(
        "aria-label",
        `出力モード切り替え（現在: ${actionLabel}）`
      );
    }
  }

  async function loadExportActionMode() {
    exportActionMode = "copy";
    if (isFavoritesContextValid()) {
      try {
        await new Promise((resolve, reject) => {
          chrome.storage.local.get({ [FAVORITES_EXPORT_ACTION_KEY]: "copy" }, (prefs) => {
            const lastError = chrome.runtime && chrome.runtime.lastError;
            if (lastError) {
              reject(new Error(lastError.message));
              return;
            }
            if (isFavoritesContextValid()) {
              const saved = prefs && prefs[FAVORITES_EXPORT_ACTION_KEY];
              exportActionMode = saved === "download" ? "download" : "copy";
            }
            resolve();
          });
        });
      } catch (error) {
        showToast(`出力設定の読み込みに失敗しました: ${error.message}`);
      }
    }
    syncExportActionUi();
  }

  const exportActionModeReady = loadExportActionMode();

  async function toggleExportActionMode() {
    await exportActionModeReady;
    exportActionMode = exportActionMode === "copy" ? "download" : "copy";
    syncExportActionUi();
    if (isFavoritesContextValid()) {
      try {
        await new Promise((resolve, reject) => {
          chrome.storage.local.set(
            { [FAVORITES_EXPORT_ACTION_KEY]: exportActionMode },
            () => {
              const lastError = chrome.runtime && chrome.runtime.lastError;
              if (lastError) {
                reject(new Error(lastError.message));
                return;
              }
              resolve();
            }
          );
        });
      } catch (error) {
        showToast(`出力設定の保存に失敗しました: ${error.message}`);
      }
    }
  }

  async function runMarkdownExport() {
    await exportActionModeReady;
    const items = getExportTargetItems();
    if (items.length === 0) return showToast("出力する項目がありません。");
    const markdown = buildFavoritesMarkdown(items);
    if (exportActionMode === "download") {
      downloadTextFile(
        markdown,
        `quick-trans-favorites-${getDateStamp()}.md`,
        "text/markdown;charset=utf-8"
      );
      showToast("Markdownファイルをダウンロードしました。");
    } else {
      const ok = await copyTextToClipboard(markdown);
      showToast(ok ? "Markdownをクリップボードにコピーしました。" : "コピーに失敗しました。");
    }
  }

  async function runCsvExport() {
    await exportActionModeReady;
    const items = getExportTargetItems();
    if (items.length === 0) return showToast("出力する項目がありません。");
    const csv = buildFavoritesCsv(items);
    if (exportActionMode === "download") {
      downloadTextFile(
        csv,
        `quick-trans-favorites-${getDateStamp()}.csv`,
        "text/csv;charset=utf-8"
      );
      showToast("CSVファイルをダウンロードしました。");
    } else {
      const ok = await copyTextToClipboard(csv);
      showToast(ok ? "CSVをクリップボードにコピーしました。" : "コピーに失敗しました。");
    }
  }

  if (exportMdBtn) exportMdBtn.addEventListener("click", runMarkdownExport);
  if (exportCsvBtn) exportCsvBtn.addEventListener("click", runCsvExport);
  if (toggleExportActionBtn) toggleExportActionBtn.addEventListener("click", toggleExportActionMode);

  if (searchInput) {
    searchInput.addEventListener("input", () => {
      currentPage = 1;
      renderList();
    });
  }
  if (searchBtn) {
    searchBtn.addEventListener("click", () => {
      currentPage = 1;
      renderList();
      if (searchInput) searchInput.focus();
    });
  }
  if (sortSelect) {
    sortSelect.addEventListener("change", () => {
      currentSortOrder = sortSelect.value || "newest";
      currentPage = 1;
      saveSortOrder(currentSortOrder);
      renderList();
    });
  }
  if (scrollTopBtn) {
    const syncScrollTopVisibility = () => {
      scrollTopBtn.classList.toggle("is-visible", window.scrollY > 200);
    };
    window.addEventListener("scroll", syncScrollTopVisibility, { passive: true });
    scrollTopBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    syncScrollTopVisibility();
  }

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (
        areaName === "local" &&
        (
          changes[FAVORITES_STORAGE_KEY] ||
          changes[CUSTOM_TAGS_STORAGE_KEY] ||
          changes[PARENT_TAG_ORDER_STORAGE_KEY] ||
          changes[CHILD_TAG_ORDER_STORAGE_KEY]
        )
      ) {
        refreshAndRender();
      }
    });
  }

  loadSortOrder().then(() => {
    refreshAndRender();
  });
}

const HALL_OF_FAME_KEY = "qtvHallOfFame";
const HALL_OF_FAME_NOTIFY_THRESHOLD = 30;

function getHallOfFameList() {
  return new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve([]);
      return;
    }
    try {
      chrome.storage.local.get({ [HALL_OF_FAME_KEY]: [] }, (res) => {
        if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
          resolve([]);
          return;
        }
        resolve(Array.isArray(res && res[HALL_OF_FAME_KEY]) ? res[HALL_OF_FAME_KEY] : []);
      });
    } catch (_) {
      resolve([]);
    }
  });
}

function saveHallOfFameList(list) {
  return new Promise((resolve) => {
    if (!isFavoritesContextValid()) {
      resolve(false);
      return;
    }
    try {
      chrome.storage.local.set({ [HALL_OF_FAME_KEY]: list }, () => {
        if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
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

async function unmarkHallOfFameItem(itemId) {
  if (!itemId) {
    return { ok: false, item: null };
  }

  const [hofList, favList] = await Promise.all([
    getHallOfFameList(),
    getFavorites()
  ]);

  const target = hofList.find((item) => item.id === itemId);
  if (!target) {
    return { ok: false, item: null };
  }

  const nextHofList = hofList.filter((item) => item.id !== itemId);
  const nowIso = new Date().toISOString();
  const baseSrs = target.srs && typeof target.srs === "object" ? { ...target.srs } : {};
  const restoredSrs = {
    ...baseSrs,
    consecutiveEasy: 0,
    quizEasyStreak: 0
  };

  const restoredItem = { ...target };
  delete restoredItem.hallOfFameAt;
  restoredItem.srs = restoredSrs;
  restoredItem.updatedAt = nowIso;

  const nextFavList = [
    restoredItem,
    ...favList.filter((item) => item.id !== itemId)
  ];

  const hofSaved = await saveHallOfFameList(nextHofList);
  const favSaved = hofSaved ? await saveFavoritesList(nextFavList) : false;

  return {
    ok: hofSaved && favSaved,
    item: restoredItem
  };
}

async function clearHallOfFameList() {
  return saveHallOfFameList([]);
}

async function deleteHallOfFameItem(itemId) {
  if (!itemId) return false;
  const hofList = await getHallOfFameList();
  if (!hofList.some((item) => item.id === itemId)) return false;
  const nextHofList = hofList.filter((item) => item.id !== itemId);
  return saveHallOfFameList(nextHofList);
}

/**
 * 間隔反復（SRS）の次回スケジュール計算
 * rating: "again"（もう一度） | "good"（普通） | "easy"（簡単）
 */
function computeNextSrsState(prevSrs, rating) {
  const now = Date.now();
  const prev = prevSrs || {};
  let repetitions = typeof prev.repetitions === "number" ? prev.repetitions : 0;
  let intervalDays = typeof prev.intervalDays === "number" ? prev.intervalDays : 0;
  let easeFactor = typeof prev.easeFactor === "number" ? prev.easeFactor : 2.5;
  let consecutiveEasy = typeof prev.consecutiveEasy === "number" ? prev.consecutiveEasy : 0;
  let wrongCount = typeof prev.wrongCount === "number" ? prev.wrongCount : 0;

  if (rating === "again") {
    repetitions = 0;
    intervalDays = 10 / (24 * 60); // 約10分後
    easeFactor = Math.max(1.3, easeFactor - 0.2);
    consecutiveEasy = 0;
    wrongCount += 1;
  } else if (rating === "good") {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 3;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    }
    repetitions += 1;
    consecutiveEasy = 0;
  } else if (rating === "easy") {
    if (repetitions === 0) {
      intervalDays = 3;
    } else if (repetitions === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(2, Math.round(intervalDays * easeFactor * 1.3));
    }
    repetitions += 1;
    easeFactor = Math.min(3.0, easeFactor + 0.15);
    consecutiveEasy += 1;
  }

  const nextReviewAt = new Date(now + intervalDays * 24 * 60 * 60 * 1000).toISOString();
  return {
    repetitions,
    intervalDays,
    easeFactor,
    consecutiveEasy,
    wrongCount,
    lastReviewedAt: new Date(now).toISOString(),
    nextReviewAt
  };
}

function getItemEaseFactor(item) {
  return item && item.srs && typeof item.srs.easeFactor === "number"
    ? item.srs.easeFactor
    : 2.5;
}

function getItemWrongCount(item) {
  return item && item.srs && typeof item.srs.wrongCount === "number"
    ? item.srs.wrongCount
    : 0;
}

function isWeakFavoriteItem(item) {
  return getItemEaseFactor(item) < 2.5;
}

function compareFavoriteWeakness(a, b) {
  const wrongDiff = getItemWrongCount(b) - getItemWrongCount(a);
  if (wrongDiff !== 0) return wrongDiff;
  const easeDiff = getItemEaseFactor(a) - getItemEaseFactor(b);
  if (Math.abs(easeDiff) > 1e-9) return easeDiff;
  const timeA = Date.parse((a && a.createdAt) || "") || 0;
  const timeB = Date.parse((b && b.createdAt) || "") || 0;
  return timeB - timeA;
}

/**
 * SRS更新。「簡単」3回連続で殿堂入りへ移動する。
 * 戻り値: { ok, item, hallOfFameMoved }
 */
async function updateFavoriteSrs(itemId, rating) {
  const currentList = await getFavorites();
  const target = currentList.find((item) => item.id === itemId);
  if (!target) {
    return { ok: false, item: null, hallOfFameMoved: false };
  }

  const nextSrs = computeNextSrsState(target.srs, rating);
  const nowIso = new Date().toISOString();

  if (rating === "easy" && nextSrs.consecutiveEasy >= 3) {
    const remainingList = currentList.filter((item) => item.id !== itemId);
    const hofList = await getHallOfFameList();
    const hofItem = {
      ...target,
      srs: nextSrs,
      hallOfFameAt: nowIso,
      updatedAt: nowIso
    };
    const nextHofList = [hofItem, ...hofList];

    const favSaved = await saveFavoritesList(remainingList);
    const hofSaved = favSaved ? await saveHallOfFameList(nextHofList) : false;
    return {
      ok: favSaved && hofSaved,
      item: hofItem,
      hallOfFameMoved: favSaved && hofSaved
    };
  }

  let updatedItem = null;
  const nextList = currentList.map((item) => {
    if (item.id !== itemId) return item;
    updatedItem = {
      ...item,
      srs: nextSrs,
      updatedAt: nowIso
    };
    return updatedItem;
  });

  const ok = await saveFavoritesList(nextList);
  return {
    ok,
    item: updatedItem,
    hallOfFameMoved: false
  };
}

/**
 * 4択クイズ用SRS更新。
 * 制限時間内の正解を4回連続で達成すると殿堂入りへ移動する。
 */
async function updateFavoriteQuizSrs(itemId, isCorrect, isWithinTimeLimit) {
  const currentList = await getFavorites();
  const target = currentList.find((item) => item.id === itemId);
  if (!target) {
    return { ok: false, item: null, hallOfFameMoved: false, rating: "again" };
  }

  const rating = isCorrect ? (isWithinTimeLimit ? "easy" : "good") : "again";
  const nextSrs = computeNextSrsState(target.srs, rating);
  const previousStreak =
    target.srs && typeof target.srs.quizEasyStreak === "number"
      ? target.srs.quizEasyStreak
      : 0;
  const quizEasyStreak = rating === "easy" ? previousStreak + 1 : 0;
  nextSrs.quizEasyStreak = quizEasyStreak;
  const nowIso = new Date().toISOString();

  if (rating === "easy" && quizEasyStreak >= 4) {
    const remainingList = currentList.filter((item) => item.id !== itemId);
    const hallOfFameList = await getHallOfFameList();
    const hallOfFameItem = {
      ...target,
      srs: nextSrs,
      hallOfFameAt: nowIso,
      updatedAt: nowIso
    };
    const favoritesSaved = await saveFavoritesList(remainingList);
    const hallOfFameSaved = favoritesSaved
      ? await saveHallOfFameList([hallOfFameItem, ...hallOfFameList])
      : false;

    return {
      ok: favoritesSaved && hallOfFameSaved,
      item: hallOfFameItem,
      hallOfFameMoved: favoritesSaved && hallOfFameSaved,
      rating,
      quizEasyStreak
    };
  }

  let updatedItem = null;
  const nextList = currentList.map((item) => {
    if (item.id !== itemId) return item;
    updatedItem = { ...item, srs: nextSrs, updatedAt: nowIso };
    return updatedItem;
  });
  const ok = await saveFavoritesList(nextList);

  return {
    ok,
    item: updatedItem,
    hallOfFameMoved: false,
    rating,
    quizEasyStreak
  };
}

// favorites.html 上の「🧠 復習を始める」「🎧 リスニング」ボタン連携
if (window.location.protocol === "chrome-extension:") {
  const openReviewFromListBtn = document.getElementById("openReviewFromListBtn");
  if (openReviewFromListBtn) {
    openReviewFromListBtn.addEventListener("click", () => {
      const url = chrome.runtime.getURL("review.html");
      window.open(url, "_blank");
    });
  }

  const openListeningFromListBtn = document.getElementById("openListeningFromListBtn");
  if (openListeningFromListBtn) {
    openListeningFromListBtn.addEventListener("click", () => {
      const url = chrome.runtime.getURL("listening.html");
      window.open(url, "_blank");
    });
  }
}

function initFavoritesSettingsMenu() {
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

  let favVoicePrefs = {
    enVoice: "",
    jaVoice: "",
    enRate: 0.98,
    jaRate: 0.98
  };
  let isSavingShared = false;
  let saveCounter = 0;

  function populateVoiceSelect(selectEl, langPrefix, currentValue) {
    if (!selectEl) return;
    const voices = loadFavoriteVoices();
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
    populateVoiceSelect(enVoiceSelect, "en", favVoicePrefs.enVoice);
    populateVoiceSelect(jaVoiceSelect, "ja", favVoicePrefs.jaVoice);
    if (enRateRange) enRateRange.value = String(favVoicePrefs.enRate);
    if (enRateValue) enRateValue.textContent = `${favVoicePrefs.enRate.toFixed(2)}x`;
    if (jaRateRange) jaRateRange.value = String(favVoicePrefs.jaRate);
    if (jaRateValue) jaRateValue.textContent = `${favVoicePrefs.jaRate.toFixed(2)}x`;
  }

  function pickPreviewVoice(targetLang) {
    const voices = loadFavoriteVoices();
    if (!voices || voices.length === 0) return null;
    const isEn = targetLang.toLowerCase().startsWith("en");
    const customName = isEn ? favVoicePrefs.enVoice : favVoicePrefs.jaVoice;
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
      isEn ? FAVORITES_VOICE_SAMPLE_TEXT_EN : FAVORITES_VOICE_SAMPLE_TEXT_JA
    );
    utterance.lang = isEn ? "en-US" : "ja-JP";
    utterance.rate = isEn ? favVoicePrefs.enRate : favVoicePrefs.jaRate;
    const voice = pickPreviewVoice(utterance.lang);
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }

  function loadPrefs() {
    if (!isFavoritesContextValid()) return;
    chrome.storage.local.get(
      {
        customVoiceEn: "",
        customVoiceJa: "",
        speechRate: 0.98,
        qtvReviewEnVoice: "",
        qtvReviewJaVoice: "",
        qtvReviewEnRate: null,
        qtvReviewJaRate: null,
        [FAVORITES_SHARED_VOICE_PREFS_KEY]: null
      },
      (prefs) => {
        if (!isFavoritesContextValid() || (chrome.runtime && chrome.runtime.lastError)) return;
        const baseRate = clampFavoriteRate(prefs.speechRate, 0.98);
        const shared = prefs[FAVORITES_SHARED_VOICE_PREFS_KEY];
        favVoicePrefs = {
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
            ? clampFavoriteRate(shared.enRate, baseRate)
            : clampFavoriteRate(prefs.qtvReviewEnRate, baseRate),
          jaRate: shared
            ? clampFavoriteRate(shared.jaRate, baseRate)
            : clampFavoriteRate(prefs.qtvReviewJaRate, baseRate)
        };
        syncUI();
      }
    );
  }

  function savePrefs() {
    if (!isFavoritesContextValid()) return;
    saveCounter += 1;
    isSavingShared = true;
    chrome.storage.local.set(
      {
        customVoiceEn: favVoicePrefs.enVoice,
        customVoiceJa: favVoicePrefs.jaVoice,
        speechRate: favVoicePrefs.enRate,
        qtvReviewEnVoice: favVoicePrefs.enVoice,
        qtvReviewJaVoice: favVoicePrefs.jaVoice,
        qtvReviewEnRate: favVoicePrefs.enRate,
        qtvReviewJaRate: favVoicePrefs.jaRate,
        [FAVORITES_SHARED_VOICE_PREFS_KEY]: {
          enVoice: favVoicePrefs.enVoice,
          jaVoice: favVoicePrefs.jaVoice,
          enRate: favVoicePrefs.enRate,
          jaRate: favVoicePrefs.jaRate,
          updatedAt: Date.now()
        }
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
    favVoicePrefs.enVoice = enVoiceSelect.value;
    savePrefs();
    speakPreviewSample("en");
  });
  jaVoiceSelect?.addEventListener("change", () => {
    favVoicePrefs.jaVoice = jaVoiceSelect.value;
    savePrefs();
    speakPreviewSample("ja");
  });
  enRateRange?.addEventListener("input", () => {
    favVoicePrefs.enRate = clampFavoriteRate(enRateRange.value);
    if (enRateValue) enRateValue.textContent = `${favVoicePrefs.enRate.toFixed(2)}x`;
    speakPreviewSample("en");
  });
  jaRateRange?.addEventListener("input", () => {
    favVoicePrefs.jaRate = clampFavoriteRate(jaRateRange.value);
    if (jaRateValue) jaRateValue.textContent = `${favVoicePrefs.jaRate.toFixed(2)}x`;
    speakPreviewSample("ja");
  });
  enRateRange?.addEventListener("change", savePrefs);
  jaRateRange?.addEventListener("change", savePrefs);

  if (typeof window !== "undefined" && window.speechSynthesis) {
    const prevHandler = window.speechSynthesis.onvoiceschanged;
    window.speechSynthesis.onvoiceschanged = () => {
      if (typeof prevHandler === "function") prevHandler();
      loadFavoriteVoices();
      syncUI();
    };
  }

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local" || isSavingShared) return;
      const sharedChange = changes[FAVORITES_SHARED_VOICE_PREFS_KEY];
      const shared = sharedChange && sharedChange.newValue;
      if (shared && typeof shared === "object") {
        favVoicePrefs = {
          ...favVoicePrefs,
          enVoice: typeof shared.enVoice === "string" ? shared.enVoice : favVoicePrefs.enVoice,
          jaVoice: typeof shared.jaVoice === "string" ? shared.jaVoice : favVoicePrefs.jaVoice,
          enRate: clampFavoriteRate(shared.enRate, favVoicePrefs.enRate),
          jaRate: clampFavoriteRate(shared.jaRate, favVoicePrefs.jaRate)
        };
        syncUI();
      }
    });
  }

  loadPrefs();
}

async function updateListDailyCountBadge() {
  const countAnchor =
    document.getElementById("sortSelect") ||
    document.getElementById("countBadge") ||
    document.getElementById("countLabel");
  if (!countAnchor) return;
  const todayCount = await getTodayAddedCount();
  currentTodayCount = todayCount;
  let dailyBadge = document.getElementById("dailyAddedBadge");
  if (!dailyBadge) {
    dailyBadge = document.createElement("button");
    dailyBadge.id = "dailyAddedBadge";
    dailyBadge.type = "button";
    dailyBadge.title = "クリックで本日追加分のみ絞り込み";
    dailyBadge.style.cssText =
      "padding:6px 10px; border-radius:999px; font-size:12px; font-weight:600; background:var(--fav-card-bg); color:var(--fav-text-secondary); cursor:pointer;";
    dailyBadge.addEventListener("mouseenter", () => {
      syncDailyBadgeStyle(dailyBadge, currentTodayCount);
    });
    dailyBadge.addEventListener("mouseleave", () => {
      syncDailyBadgeStyle(dailyBadge, currentTodayCount);
    });
    dailyBadge.addEventListener("click", () => {
      filterTodayOnly = !filterTodayOnly;
      syncDailyBadgeStyle(dailyBadge, currentTodayCount);
      if (typeof window.__qtvResetPage === "function") {
        window.__qtvResetPage();
      }
      if (typeof window.__qtvRenderList === "function") {
        window.__qtvRenderList();
      }
    });
    countAnchor.insertAdjacentElement("afterend", dailyBadge);
  }
  dailyBadge.textContent = `本日追加 ${todayCount} / ${DAILY_ADD_LIMIT}件`;
  syncDailyBadgeStyle(dailyBadge, todayCount);
}

function syncDailyBadgeStyle(dailyBadge, todayCount) {
  if (!dailyBadge) return;
  const isLightTheme = document.body.classList.contains("light-theme");
  if (filterTodayOnly) {
    dailyBadge.style.background = isLightTheme ? "#e5833d" : "#2563eb";
    dailyBadge.style.borderColor = "#60a5fa";
    dailyBadge.style.color = "#ffffff";
  } else {
    dailyBadge.style.background = "var(--fav-card-bg)";
    dailyBadge.style.borderColor = "var(--fav-border)";
    dailyBadge.style.color = "var(--fav-text-secondary)";
  }
  if (isLightTheme) {
    dailyBadge.style.color = filterTodayOnly ? "#fff" : "#635551";
  }
}

// --- 殿堂入りUI・MD/CSVダウンロード＆ダウンロード後確認消去 ---
function buildHallOfFameMarkdown(items) {
  return buildPhraseMarkdown(items, {
    title: "殿堂入りフレーズ一覧",
    exportedAt: new Date()
  });
}

function buildHallOfFameCsv(items) {
  return buildPhraseCsv(items);
}

function syncHofExportActionUi() {
  const mdBtn = document.getElementById("hofExportMdBtn");
  const csvBtn = document.getElementById("hofExportCsvBtn");
  const toggleBtn = document.getElementById("hofToggleExportActionBtn");
  const isDownload = hofExportActionMode === "download";
  const actionLabel = isDownload ? "DL" : "コピー";
  const toggleIcon = isDownload ? "⬇️" : "📑";

  if (mdBtn) {
    mdBtn.textContent = "MD";
    mdBtn.title = `MD ${actionLabel}`;
  }
  if (csvBtn) {
    csvBtn.textContent = "CSV";
    csvBtn.title = `CSV ${actionLabel}`;
  }
  if (toggleBtn) {
    toggleBtn.textContent = toggleIcon;
    toggleBtn.setAttribute("aria-pressed", String(isDownload));
    toggleBtn.setAttribute(
      "aria-label",
      `殿堂入りの出力モード切り替え（現在: ${actionLabel}）`
    );
  }
}
syncHofExportActionUiFn = syncHofExportActionUi;

async function loadHofExportActionMode() {
  hofExportActionMode = "copy";
  if (isFavoritesContextValid()) {
    try {
      await new Promise((resolve, reject) => {
        chrome.storage.local.get({ [HALL_OF_FAME_EXPORT_ACTION_KEY]: "copy" }, (prefs) => {
          const lastError = chrome.runtime && chrome.runtime.lastError;
          if (lastError) {
            reject(new Error(lastError.message));
            return;
          }
          if (isFavoritesContextValid()) {
            const saved = prefs && prefs[HALL_OF_FAME_EXPORT_ACTION_KEY];
            hofExportActionMode = saved === "download" ? "download" : "copy";
          }
          resolve();
        });
      });
    } catch (error) {
      hofExportActionMode = "copy";
      console.error("Failed to load Hall of Fame export action mode.", error);
      if (typeof window.__qtvShowToast === "function") {
        window.__qtvShowToast(`殿堂入りの出力設定の読み込みに失敗しました: ${error.message}`);
      }
    }
  }
  syncHofExportActionUi();
}

async function toggleHofExportActionMode() {
  await hofExportActionReady;
  hofExportActionMode = hofExportActionMode === "copy" ? "download" : "copy";
  syncHofExportActionUi();
  if (isFavoritesContextValid()) {
    try {
      await new Promise((resolve, reject) => {
        chrome.storage.local.set(
          { [HALL_OF_FAME_EXPORT_ACTION_KEY]: hofExportActionMode },
          () => {
            const lastError = chrome.runtime && chrome.runtime.lastError;
            if (lastError) {
              reject(new Error(lastError.message));
              return;
            }
            resolve();
          }
        );
      });
    } catch (error) {
      console.error("Failed to save Hall of Fame export action mode.", error);
      if (typeof window.__qtvShowToast === "function") {
        window.__qtvShowToast(`殿堂入りの出力設定の保存に失敗しました: ${error.message}`);
      }
    }
  }
}

async function handleHallOfFameExport(format) {
  await hofExportActionReady;
  const hofList = await getHallOfFameList();
  if (!hofList || hofList.length === 0) {
    alert("殿堂入りのデータはありません。");
    return;
  }

  const isMd = format === "md";
  const content = isMd ? buildHallOfFameMarkdown(hofList) : buildHallOfFameCsv(hofList);

  if (hofExportActionMode === "copy") {
    const ok = await copyTextToClipboard(content);
    if (typeof window.__qtvShowToast === "function") {
      window.__qtvShowToast(
        ok
          ? (isMd
              ? "殿堂入りのMarkdownをクリップボードにコピーしました。"
              : "殿堂入りのCSVをクリップボードにコピーしました。")
          : "コピーに失敗しました。"
      );
    }
    return;
  }

  const stamp = new Date().toISOString().slice(0, 10);
  if (isMd) {
    downloadTextFile(
      content,
      `hall-of-fame-${stamp}.md`,
      "text/markdown;charset=utf-8"
    );
  } else {
    downloadTextFile(
      content,
      `hall-of-fame-${stamp}.csv`,
      "text/csv;charset=utf-8"
    );
  }

  const shouldDelete = window.confirm(
    "ダウンロードが完了しました。殿堂入りの記録を消去しますか？"
  );
  if (shouldDelete) {
    await clearHallOfFameList();
    await renderHallOfFameSection();
  }
}

async function renderHallOfFameSection() {
  if (typeof syncHofExportActionUiFn === "function") {
    syncHofExportActionUiFn();
  }

  const toggleBtn = document.getElementById("toggleHallOfFameBtn");
  const sectionEl = document.getElementById("hallOfFameSection");
  const notifyBanner = document.getElementById("hallOfFameNotifyBanner");
  const listContainer = document.getElementById("hallOfFameList");
  const emptyMsg = document.getElementById("hallOfFameEmptyMsg");

  if (!toggleBtn || !sectionEl) return;

  const hofList = await getHallOfFameList();
  const count = hofList.length;
  const threshold =
    typeof HALL_OF_FAME_NOTIFY_THRESHOLD === "number" ? HALL_OF_FAME_NOTIFY_THRESHOLD : 30;

  toggleBtn.textContent = count > 0 ? `🏆（${count}件）` : "🏆";
  const modalTitleEl = document.getElementById("hallOfFameModalTitle");
  if (modalTitleEl) {
    modalTitleEl.textContent = count > 0 ? `🏆 殿堂入り一覧（${count}件）` : "🏆 殿堂入り一覧";
  }

  if (notifyBanner) {
    if (count >= threshold) {
      notifyBanner.textContent = `殿堂入りが${threshold}件以上貯まりました！データを出力して整理しましょう`;
      notifyBanner.style.display = "inline-block";
    } else {
      notifyBanner.textContent = "";
      notifyBanner.style.display = "none";
    }
  }

  if (!listContainer || !emptyMsg) return;
  listContainer.innerHTML = "";

  if (count === 0) {
    emptyMsg.style.display = "block";
    return;
  }
  emptyMsg.style.display = "none";

  hofList.forEach((item, idx) => {
    const isJa =
      typeof resolveIsJapanese === "function" ? resolveIsJapanese(item) : Boolean(item.sourceIsJa);
    const enText = String((isJa ? item.translatedText : item.originalText) || "");
    const jaText = String((isJa ? item.originalText : item.translatedText) || "");
    const labelText = enText || jaText || "この項目";

    const row = document.createElement("div");
    row.className = "hof-item-card";

    const topLine = document.createElement("div");
    topLine.className = "hof-phrase-text";
    topLine.style.cssText =
      "font-weight:700; font-size:15px; color:var(--fav-text); margin-bottom:4px;";
    topLine.textContent = `${idx + 1}. ${enText}`;

    const subLine = document.createElement("div");
    subLine.className = "hof-phrase-text";
    subLine.style.cssText = "font-weight:500; font-size:14px; color:var(--fav-text-secondary);";
    subLine.textContent = jaText;

    const actionsWrap = document.createElement("div");
    actionsWrap.className = "hof-card-actions";

    const unmarkBtn = document.createElement("button");
    unmarkBtn.type = "button";
    unmarkBtn.className = "hof-unmark-btn";
    unmarkBtn.textContent = "解除";
    unmarkBtn.addEventListener("click", async () => {
      const confirmed = window.confirm(
        `「${labelText}」の殿堂入りを解除してお気に入り一覧に戻しますか？`
      );
      if (!confirmed) return;

      const res = await unmarkHallOfFameItem(item.id);
      if (!res || !res.ok) {
        if (typeof window.__qtvShowToast === "function") {
          window.__qtvShowToast("殿堂入りの解除に失敗しました。");
        }
        return;
      }

      if (typeof window.__qtvRefreshFavoritesList === "function") {
        await window.__qtvRefreshFavoritesList();
      }
      await renderHallOfFameSection();
      if (typeof window.__qtvShowToast === "function") {
        window.__qtvShowToast(`「${labelText}」の殿堂入りを解除しました`);
      }
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn-danger";
    deleteBtn.textContent = "削除";
    deleteBtn.addEventListener("click", async () => {
      const confirmed = window.confirm(
        `「${labelText}」を殿堂入りから削除しますか？この操作は元に戻せません。`
      );
      if (!confirmed) return;

      const ok = await deleteHallOfFameItem(item.id);
      if (!ok) {
        if (typeof window.__qtvShowToast === "function") {
          window.__qtvShowToast("殿堂入りの削除に失敗しました。");
        }
        return;
      }

      await renderHallOfFameSection();
    });

    actionsWrap.append(unmarkBtn, deleteBtn);
    row.appendChild(topLine);
    row.appendChild(subLine);
    row.appendChild(actionsWrap);
    listContainer.appendChild(row);
  });
}

function initHallOfFameUI() {
  hofExportActionReady = loadHofExportActionMode();

  const toggleBtn = document.getElementById("toggleHallOfFameBtn");
  const backdropEl = document.getElementById("hallOfFameBackdrop");
  const sectionEl = document.getElementById("hallOfFameSection");
  const closeBtn = document.getElementById("closeHallOfFameBtn");
  const mdBtn = document.getElementById("hofExportMdBtn");
  const csvBtn = document.getElementById("hofExportCsvBtn");
  const hofToggleBtn = document.getElementById("hofToggleExportActionBtn");

  if (!toggleBtn || !sectionEl || !backdropEl) return;

  const closeHallOfFameModal = () => {
    backdropEl.classList.remove("is-open");
    document.body.style.overflow = "";
  };

  const openHallOfFameModal = () => {
    const bulkImportSection = document.getElementById("bulkImportSection");
    if (bulkImportSection) {
      bulkImportSection.style.display = "none";
    }
    sectionEl.style.display = "";
    backdropEl.classList.add("is-open");
    document.body.style.overflow = "hidden";
    renderHallOfFameSection();
  };

  toggleBtn.addEventListener("click", () => {
    if (backdropEl.classList.contains("is-open")) {
      closeHallOfFameModal();
    } else {
      openHallOfFameModal();
    }
  });

  if (closeBtn) {
    closeBtn.addEventListener("click", closeHallOfFameModal);
  }
  backdropEl.addEventListener("click", (event) => {
    if (event.target === backdropEl) {
      closeHallOfFameModal();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && backdropEl.classList.contains("is-open")) {
      closeHallOfFameModal();
    }
  });

  if (mdBtn) {
    mdBtn.addEventListener("click", () => handleHallOfFameExport("md"));
  }
  if (csvBtn) {
    csvBtn.addEventListener("click", () => handleHallOfFameExport("csv"));
  }
  if (hofToggleBtn) {
    hofToggleBtn.addEventListener("click", toggleHofExportActionMode);
  }

  renderHallOfFameSection();

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === "local" && changes[HALL_OF_FAME_KEY]) {
        renderHallOfFameSection();
      }
    });
  }
}

// --- テキスト一括登録（Markdown形式） ---
function buildBulkImportPromptText() {
  return [
    "英語表現リストを、指定の形式で出力してください。",
    "前置き・解説は不要です。",
    "",
    "【出力ルール】",
    "- 1項目につき以下の形式で出力し、項目と項目の間は空行を1行入れること：",
    " **英文**: <英語の単語・熟語・フレーズ>",
    " **日本文**: <日本語訳>",
    " **タグ**: <タグ1, 親タグ/子タグ>",
    " **メモ**: <補足メモや例文など>",
    "",
    "- 「タグ」は指定がある場合のみ半角カンマ区切りで記載すること。子タグは「親タグ/子タグ」形式（例：ビジネス/メール）で指定でき、通常タグと混在してもよい。タグがない場合は「**タグ**:」の行自体を省略すること",
    "- 「メモ」は指定がある場合のみ記載し、ない場合は「**メモ**:」の行自体を省略すること",
    "",
    "【出力例】",
    " **英文**: world",
    " **日本文**: 世界",
    " **タグ**: ビジネス, ビジネス/メール",
    " **メモ**: Hello World",
    "",
    " **英文**: break a leg",
    " **日本文**: 頑張って",
    "",
  ].join("\n");
}

function parseBulkFavoriteMarkdown(rawText) {
  const lines = String(rawText || "").split(/\r?\n/);
  const entries = [];
  let current = null;
  let lastField = null;

  const cleanFieldValue = (rawValue) =>
    String(rawValue || "")
      .trim()
      .replace(/\s*\[\d+\]\s*$/g, "")
      .trim();
  const fieldTokenRegex =
    /(?:^|(?<=[\s\]\)\u3000]))(?:[-*・]\s*)?(?:\*\*)?(英文|日本文|タグ|メモ)(?:\*\*)?\s*[:：]\s*/g;

  const ensureCurrent = () => {
    if (!current) {
      current = { enText: "", jaText: "", tags: [], memo: "", hasTagField: false };
    }
  };

  const flushCurrent = () => {
    if (current && current.enText && current.jaText) {
      current.memo = String(current.memo || "").trim();
      entries.push(current);
    }
    current = null;
    lastField = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^#{1,6}(?:\s+|$)/.test(line)) {
      flushCurrent();
      continue;
    }

    fieldTokenRegex.lastIndex = 0;
    const matches = Array.from(line.matchAll(fieldTokenRegex));
    if (matches.length === 0) {
      if (current && lastField === "memo") {
        const cleanedLine = cleanFieldValue(line);
        if (cleanedLine) {
          current.memo = current.memo ? `${current.memo}\n${cleanedLine}` : cleanedLine;
        }
      }
      continue;
    }

    if (matches[0].index > 0 && current && lastField === "memo") {
      const prefix = cleanFieldValue(line.slice(0, matches[0].index));
      if (prefix) {
        current.memo = current.memo ? `${current.memo}\n${prefix}` : prefix;
      }
    }

    for (let i = 0; i < matches.length; i += 1) {
      const match = matches[i];
      const label = match[1];
      const valueStart = match.index + match[0].length;
      const valueEnd = i + 1 < matches.length ? matches[i + 1].index : line.length;
      const value = cleanFieldValue(line.slice(valueStart, valueEnd));

      if (label === "英文") {
        if (current && current.enText) {
          flushCurrent();
        }
        ensureCurrent();
        current.enText = convertSlashDelimiterToNewline(value);
        lastField = "en";
      } else if (label === "日本文") {
        if (current && current.jaText) {
          flushCurrent();
        }
        ensureCurrent();
        current.jaText = convertSlashDelimiterToNewline(value);
        lastField = "ja";
      } else if (label === "タグ") {
        ensureCurrent();
        current.hasTagField = true;
        current.tags = value
          .split(",")
          .map((t) => normalizeTagName(t))
          .filter(Boolean);
        lastField = "tags";
      } else if (label === "メモ") {
        ensureCurrent();
        current.memo = value;
        lastField = "memo";
      }
    }
  }

  flushCurrent();
  return entries;
}

async function syncBulkImportCommonTagOptions(tags, preferred = null) {
  const select = document.getElementById("bulkImportCommonTagSelect");
  if (!select) return;

  const savedPrefs = preferred || (await loadBulkImportTagPrefs());
  const candidateTag = select.value || savedPrefs.parentTag || "";
  const parentTags = getParentTagNames(tags);
  select.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "選択しない";
  select.appendChild(placeholder);

  for (const tag of parentTags) {
    const option = document.createElement("option");
    option.value = tag;
    option.textContent = `#${tag}`;
    select.appendChild(option);
  }

  const nextParentTag = parentTags.includes(candidateTag) ? candidateTag : "";
  select.value = nextParentTag;
  await syncBulkImportCommonSubTagOptions(
    tags,
    nextParentTag,
    nextParentTag ? savedPrefs.subTag : ""
  );
}

async function syncBulkImportCommonSubTagOptions(tags, parentTag = null, preferredSubTag = null) {
  const parentSelect = document.getElementById("bulkImportCommonTagSelect");
  const subTagLabel = document.querySelector('label[for="bulkImportCommonSubTagSelect"]');
  const subTagSelect = document.getElementById("bulkImportCommonSubTagSelect");
  if (!parentSelect || !subTagLabel || !subTagSelect) return;

  const selectedParentTag = parentTag === null ? parentSelect.value : parentTag;
  const savedPrefs = preferredSubTag === null ? await loadBulkImportTagPrefs() : null;
  const candidateSubTag =
    preferredSubTag !== null
      ? preferredSubTag
      : (subTagSelect.value || (savedPrefs ? savedPrefs.subTag : "") || "");
  const childTags = selectedParentTag
    ? getChildTagNames(selectedParentTag, tags)
    : [];
  subTagSelect.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "選択しない";
  subTagSelect.appendChild(placeholder);

  if (childTags.length === 0) {
    subTagLabel.style.display = "none";
    subTagSelect.style.display = "none";
    subTagSelect.value = "";
    saveBulkImportTagPrefs(selectedParentTag, "");
    return;
  }

  for (const tag of childTags) {
    const option = document.createElement("option");
    option.value = tag;
    option.textContent = `#${tag.slice(selectedParentTag.length + 1)}`;
    subTagSelect.appendChild(option);
  }

  const nextSubTag = childTags.includes(candidateSubTag) ? candidateSubTag : "";
  subTagLabel.style.display = "";
  subTagSelect.style.display = "";
  subTagSelect.value = nextSubTag;
  saveBulkImportTagPrefs(selectedParentTag, nextSubTag);
}

async function registerBulkFavoriteEntries(entries) {
  const existingTags = new Set(await getCustomTags());
  for (const entry of entries) {
    const candidateTags = restrictToSingleParentAndChildTag(entry.tags);
    for (const tag of candidateTags) {
      if (!existingTags.has(tag)) {
        const created = await createCustomTag(tag);
        if (created && created.ok) {
          existingTags.add(created.tag);
        }
      }
    }
  }

  let addedCount = 0;
  let updatedCount = 0;

  // addFavoriteItem は先頭に追加するため、逆順で保存して貼り付け順（1→2→3）を維持する
  for (const entry of [...entries].reverse()) {
    const hasExplicitTagLine = Boolean(entry.hasTagField);
    const singleTags = restrictToSingleParentAndChildTag(entry.tags);
    let nextTagsForSave = singleTags;

    if (!hasExplicitTagLine) {
      const currentList = await getFavorites();
      const matched = currentList.find((item) => {
        const pair = getItemEnJa(item);
        return (
          normalizeEnForCompare(pair.enText) === normalizeEnForCompare(entry.enText) &&
          normalizeJaForCompare(pair.jaText) === normalizeJaForCompare(entry.jaText)
        );
      });
      nextTagsForSave = matched && Array.isArray(matched.tags) ? matched.tags : [];
    }

    const res = await addFavoriteItem({
      originalText: entry.enText,
      translatedText: entry.jaText,
      sourceIsJa: false,
      pageUrl: "",
      pageTitle: "テキスト登録",
      tags: nextTagsForSave
    });
    if (!res || !res.ok || !res.item) continue;

    if (hasExplicitTagLine) {
      const currentListAfterAdd = await getFavorites();
      const overwrittenList = currentListAfterAdd.map((item) =>
        item.id === res.item.id
          ? { ...item, tags: singleTags, updatedAt: new Date().toISOString() }
          : item
      );
      await saveFavoritesList(overwrittenList);
    }

    if (entry.memo) {
      await saveItemMemo(res.item.id, entry.memo);
    }

    if (res.status === "added") {
      addedCount += 1;
    } else if (res.status === "updated") {
      updatedCount += 1;
    }
  }

  return {
    totalCount: addedCount + updatedCount,
    addedCount,
    updatedCount
  };
}

function initBulkImportUI() {
  const toggleBtn = document.getElementById("toggleBulkImportBtn");
  const copyPromptBtn = document.getElementById("copyBulkPromptBtn");
  const sectionEl = document.getElementById("bulkImportSection");
  const textarea = document.getElementById("bulkImportTextarea");
  const commonTagSelect = document.getElementById("bulkImportCommonTagSelect");
  const commonSubTagSelect = document.getElementById("bulkImportCommonSubTagSelect");
  const submitBtn = document.getElementById("bulkImportSubmitBtn");
  const clearBtn = document.getElementById("bulkImportClearBtn");

  if (!toggleBtn || !sectionEl || !textarea || !submitBtn || !clearBtn) return;

  const notify = (msg) => {
    if (typeof window.__qtvShowToast === "function") {
      window.__qtvShowToast(msg);
    }
  };

  if (copyPromptBtn) {
    copyPromptBtn.addEventListener("click", async () => {
      const ok = await copyTextToClipboard(buildBulkImportPromptText());
      notify(ok ? "プロンプトをクリップボードにコピーしました。" : "コピーに失敗しました。");
    });
  }

  if (commonTagSelect) {
    commonTagSelect.addEventListener("change", async () => {
      await syncBulkImportCommonSubTagOptions(await getCustomTags(), commonTagSelect.value, "");
    });
  }

  if (commonSubTagSelect) {
    commonSubTagSelect.addEventListener("change", () => {
      saveBulkImportTagPrefs(
        commonTagSelect ? commonTagSelect.value : "",
        commonSubTagSelect.value || ""
      );
    });
  }

  toggleBtn.addEventListener("click", async () => {
    const isHidden = sectionEl.style.display === "none" || !sectionEl.style.display;
    sectionEl.style.display = isHidden ? "block" : "none";
    if (isHidden) {
      await syncBulkImportCommonTagOptions(await getCustomTags());
      const hofBackdrop = document.getElementById("hallOfFameBackdrop");
      if (hofBackdrop) {
        hofBackdrop.classList.remove("is-open");
        document.body.style.overflow = "";
      }
      textarea.focus();
    }
  });

  clearBtn.addEventListener("click", () => {
    textarea.value = "";
    textarea.focus();
  });

  submitBtn.addEventListener("click", async () => {
    const entries = parseBulkFavoriteMarkdown(textarea.value);
    if (entries.length === 0) {
      notify("有効なデータが見つかりませんでした。「**英文**:」と「**日本文**:」を含めて入力してください。");
      return;
    }

    submitBtn.disabled = true;
    try {
      const chosenParentTag = commonTagSelect && commonTagSelect.value
        ? normalizeTagName(commonTagSelect.value)
        : "";
      const chosenChildTag = commonSubTagSelect && commonSubTagSelect.value
        ? normalizeTagName(commonSubTagSelect.value)
        : "";

      const entriesWithCommonTag = entries.map((entry) => {
        const parsedSingle = restrictToSingleParentAndChildTag(entry.tags);
        const parsedParent = parsedSingle.find((tag) => !tag.includes("/")) || "";
        const parsedChild = parsedSingle.find((tag) => tag.includes("/")) || "";

        const finalParent = chosenParentTag || parsedParent;
        const finalChild = chosenChildTag
          ? (chosenChildTag.startsWith(`${finalParent}/`) ? chosenChildTag : "")
          : (parsedChild && parsedChild.startsWith(`${finalParent}/`) ? parsedChild : "");

        const combined = [];
        if (finalParent) combined.push(finalParent);
        if (finalChild) combined.push(finalChild);

        const hasAnyTag = entry.hasTagField || combined.length > 0;
        return {
          ...entry,
          hasTagField: hasAnyTag,
          tags: combined
        };
      });
      const { totalCount, addedCount, updatedCount } = await registerBulkFavoriteEntries(entriesWithCommonTag);
      if (typeof window.__qtvRefreshFavoritesList === "function") {
        await window.__qtvRefreshFavoritesList();
      }
      await updateListDailyCountBadge();

      if (totalCount === 0) {
        notify("登録に失敗しました。");
        return;
      }

      textarea.value = "";
      sectionEl.style.display = "none";
      notify(`${totalCount}件を登録しました（新規${addedCount}件 / 更新${updatedCount}件）`);
    } finally {
      submitBtn.disabled = false;
    }
  });
}

function applyFavoritesTheme(theme) {
  document.body.classList.toggle("light-theme", theme === "light");
}

if (window.location.protocol === "chrome-extension:" && document.getElementById("favoritesList")) {
  chrome.storage.local.get({ themeMode: "dark" }, (res) => {
    if (chrome.runtime.lastError) {
      console.error("テーマ設定を読み込めませんでした。", chrome.runtime.lastError);
      return;
    }
    applyFavoritesTheme(res.themeMode === "light" ? "light" : "dark");
  });
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.themeMode) {
      applyFavoritesTheme(changes.themeMode.newValue === "light" ? "light" : "dark");
      const dailyBadge = document.getElementById("dailyAddedBadge");
      if (dailyBadge) syncDailyBadgeStyle(dailyBadge, currentTodayCount);
    }
  });

  updateListDailyCountBadge();
  initHallOfFameUI();
  initBulkImportUI();
  initFavoritesSettingsMenu();
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === "local" && (changes.qtvFavorites || changes.qtvHallOfFame)) {
        updateListDailyCountBadge();
      }
    });
  }
}
