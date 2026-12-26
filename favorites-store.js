const FAVORITES_STORAGE_KEY = "qtvFavorites";
const CUSTOM_TAGS_STORAGE_KEY = "qtvCustomTags";
const PARENT_TAG_ORDER_STORAGE_KEY = "qtvParentTagOrder";
const CHILD_TAG_ORDER_STORAGE_KEY = "qtvChildTagOrder";
const FAVORITES_SORT_ORDER_KEY = "qtvFavoritesSortOrder";
const FAVORITES_SHARED_VOICE_PREFS_KEY = QtvCommon.SHARED_VOICE_PREFS_KEY;
const FAVORITES_VOICE_SAMPLE_TEXT_EN = QtvCommon.VOICE_SAMPLE_TEXT_EN;
const FAVORITES_VOICE_SAMPLE_TEXT_JA = QtvCommon.VOICE_SAMPLE_TEXT_JA;
const ITEMS_PER_PAGE = 40;
const FAVORITES_EXPORT_ACTION_KEY = "qtvFavoritesExportAction";
const HALL_OF_FAME_EXPORT_ACTION_KEY = "qtvHofExportAction";
const BULK_IMPORT_COMMON_TAG_KEY = "qtvBulkImportCommonTag";
const BULK_IMPORT_COMMON_SUB_TAG_KEY = "qtvBulkImportCommonSubTag";
const DAILY_ADD_LIMIT = 30;
const HALL_OF_FAME_KEY = "qtvHallOfFame";
const HALL_OF_FAME_NOTIFY_THRESHOLD = 30;

let favoritesParentTagOrder = [];
let favoritesChildTagOrder = {};

function isFavoritesContextValid() {
  return QtvCommon.hasChromeStorageLocal();
}

function readFavLocalStorageKey(key, fallbackValue) {
  return QtvCommon.readLocalKey(key, fallbackValue);
}

function writeFavLocalStorageKey(key, value) {
  return QtvCommon.writeLocalKey(key, value);
}

function readFavStorageKey(key, fallbackValue) {
  return QtvCommon.readStorageKey(key, fallbackValue);
}

function writeFavStorageKey(key, value) {
  return QtvCommon.writeStorageKey(key, value);
}

function sortTagsBySavedOrder(tags, savedOrder) {
  const orderIndexes = new Map(savedOrder.map((tag, index) => [tag, index]));
  return tags.sort((a, b) => {
    const aIndex = orderIndexes.has(a) ? orderIndexes.get(a) : Number.MAX_SAFE_INTEGER;
    const bIndex = orderIndexes.has(b) ? orderIndexes.get(b) : Number.MAX_SAFE_INTEGER;
    return aIndex - bIndex;
  });
}

function saveBulkImportTagPrefs() {
  // ページ更新時にデフォルト状態へ戻すため記憶しない
}

function loadBulkImportTagPrefs() {
  return Promise.resolve({ parentTag: "", subTag: "" });
}

function loadFavoriteVoices() {
  return QtvCommon.loadVoices();
}

function clampFavoriteRate(rate, fallback = 0.98) {
  return QtvCommon.clampRate(rate, fallback);
}

function getFavoriteVoiceSettings() {
  return new Promise((resolve, reject) => {
    if (!isFavoritesContextValid()) {
      const baseRate = clampFavoriteRate(readFavLocalStorageKey("speechRate", 0.98), 0.98);
      const shared = readFavLocalStorageKey(FAVORITES_SHARED_VOICE_PREFS_KEY, null);
      const legacyEnVoice = readFavLocalStorageKey("customVoiceEn", "");
      resolve({
        customVoiceEn: shared && typeof shared.enVoice === "string"
          ? shared.enVoice
          : String(legacyEnVoice || ""),
        speechRate: shared
          ? clampFavoriteRate(shared.enRate, baseRate)
          : baseRate
      });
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
  return QtvCommon.pickVoice("en-US", customVoiceEn, { mode: "scored" });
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

async function speakFavoriteMemo(rawText) {
  const cleanText = String(rawText || "").trim();
  if (!cleanText) return;
  if (typeof window === "undefined" || !window.speechSynthesis) {
    throw new Error("Speech synthesis is unavailable.");
  }

  const defaults = {
    customVoiceEn: "",
    customVoiceJa: "",
    speechRate: 0.98,
    qtvReviewEnVoice: "",
    qtvReviewJaVoice: "",
    qtvReviewEnRate: null,
    qtvReviewJaRate: null,
    [QtvCommon.SHARED_VOICE_PREFS_KEY]: null
  };
  const prefs = await QtvCommon.getStorage(defaults);
  const voicePrefs = QtvCommon.resolveSharedVoicePrefs(prefs, {
    defaultEnRate: 0.98,
    defaultJaRate: 0.98
  });

  QtvCommon.speakMixedText(cleanText, voicePrefs, {
    cancel: true,
    voiceMode: "scored"
  });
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

async function getParentTagOrder() {
  const raw = await readFavStorageKey(PARENT_TAG_ORDER_STORAGE_KEY, []);
  return normalizeParentTagOrder(raw);
}

async function saveParentTagOrder(order) {
  const normalizedOrder = normalizeParentTagOrder(order);
  const saved = await writeFavStorageKey(PARENT_TAG_ORDER_STORAGE_KEY, normalizedOrder);
  if (saved) favoritesParentTagOrder = normalizedOrder;
  return saved;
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
  return sortTagsBySavedOrder(parents, favoritesParentTagOrder);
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

async function getChildTagOrder() {
  const raw = await readFavStorageKey(CHILD_TAG_ORDER_STORAGE_KEY, {});
  return normalizeChildTagOrder(raw);
}

async function saveChildTagOrder(order) {
  const normalizedOrder = normalizeChildTagOrder(order);
  const saved = await writeFavStorageKey(CHILD_TAG_ORDER_STORAGE_KEY, normalizedOrder);
  if (saved) favoritesChildTagOrder = normalizedOrder;
  return saved;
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
  return sortTagsBySavedOrder(children, favoritesChildTagOrder[normalizedParentTag] || []);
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

async function getFavorites() {
  const raw = await readFavStorageKey(FAVORITES_STORAGE_KEY, []);
  const list = Array.isArray(raw) ? raw : [];
  return list.map((item) => ({
    ...item,
    tags: normalizeItemTagList(item.tags)
  }));
}

function saveFavoritesList(list) {
  return writeFavStorageKey(FAVORITES_STORAGE_KEY, list);
}

async function getCustomTags() {
  const raw = await readFavStorageKey(CUSTOM_TAGS_STORAGE_KEY, []);
  return Array.isArray(raw) ? raw : [];
}

function saveCustomTags(tags) {
  return writeFavStorageKey(CUSTOM_TAGS_STORAGE_KEY, tags);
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
  if (!normalizedTagName) {
    return { ok: false, partial: false, favoritesSaved: false, failedKeys: [], reason: "invalid" };
  }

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

  if (!QtvCommon.hasChromeStorageLocal() && !QtvCommon.hasLocalStorage()) {
    return {
      ok: false,
      partial: false,
      favoritesSaved: false,
      failedKeys: [
        CUSTOM_TAGS_STORAGE_KEY,
        PARENT_TAG_ORDER_STORAGE_KEY,
        CHILD_TAG_ORDER_STORAGE_KEY,
        FAVORITES_STORAGE_KEY
      ],
      reason: "storage_unavailable"
    };
  }

  const failedKeys = [];
  let tagsSaved = false;
  let parentOrderSaved = false;
  let childOrderSaved = false;
  let favoritesSaved = false;

  try {
    tagsSaved = await saveCustomTags(nextTags);
    if (!tagsSaved) failedKeys.push(CUSTOM_TAGS_STORAGE_KEY);
  } catch (error) {
    console.error("Failed to delete custom tags list:", error);
    failedKeys.push(CUSTOM_TAGS_STORAGE_KEY);
  }

  try {
    parentOrderSaved = await saveParentTagOrder(nextParentOrder);
    if (!parentOrderSaved) failedKeys.push(PARENT_TAG_ORDER_STORAGE_KEY);
  } catch (error) {
    console.error("Failed to update parent tag order on delete:", error);
    failedKeys.push(PARENT_TAG_ORDER_STORAGE_KEY);
  }

  try {
    childOrderSaved = await saveChildTagOrder(nextOrder);
    if (!childOrderSaved) failedKeys.push(CHILD_TAG_ORDER_STORAGE_KEY);
  } catch (error) {
    console.error("Failed to update child tag order on delete:", error);
    failedKeys.push(CHILD_TAG_ORDER_STORAGE_KEY);
  }

  try {
    favoritesSaved = await saveFavoritesList(nextItems);
    if (!favoritesSaved) failedKeys.push(FAVORITES_STORAGE_KEY);
  } catch (error) {
    console.error("Failed to strip deleted tag from favorites:", error);
    failedKeys.push(FAVORITES_STORAGE_KEY);
  }

  const anySaved = tagsSaved || parentOrderSaved || childOrderSaved || favoritesSaved;
  const allSaved = tagsSaved && parentOrderSaved && childOrderSaved && favoritesSaved;

  return {
    ok: allSaved,
    partial: anySaved && !allSaved,
    favoritesSaved,
    failedKeys,
    reason: allSaved ? "ok" : (anySaved ? "partial_storage" : "storage")
  };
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
  const hofRaw = await readFavStorageKey(HALL_OF_FAME_KEY, []);
  const hofList = Array.isArray(hofRaw) ? hofRaw : [];
  count += hofList.filter((item) => isSameLocalDate(item.createdAt, now)).length;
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

const TRASH_STORAGE_KEY = "qtvTrash";
const TRASH_RETENTION_MS = 3 * 24 * 60 * 60 * 1000;

async function getTrashItems() {
  const raw = await readFavStorageKey(TRASH_STORAGE_KEY, []);
  const list = Array.isArray(raw) ? raw : [];
  const now = Date.now();
  const valid = list.filter((entry) => {
    const deletedAt = Number(entry && entry.deletedAt);
    if (!Number.isFinite(deletedAt) || deletedAt <= 0) return false;
    return now - deletedAt < TRASH_RETENTION_MS;
  });
  if (valid.length !== list.length) {
    await saveTrashItems(valid);
  }
  return valid;
}

function saveTrashItems(list) {
  return writeFavStorageKey(TRASH_STORAGE_KEY, Array.isArray(list) ? list : []);
}

async function moveItemsToTrash(items) {
  const targets = Array.isArray(items) ? items.filter(Boolean) : [];
  if (targets.length === 0) return false;
  const currentTrash = await getTrashItems();
  const deletedAt = Date.now();
  const newEntries = targets.map((item) => ({
    ...item,
    deletedAt
  }));
  return saveTrashItems([...newEntries, ...currentTrash]);
}

async function restoreTrashItem(id) {
  const currentTrash = await getTrashItems();
  const target = currentTrash.find((item) => item.id === id);
  if (!target) return { ok: false };

  const { deletedAt: _removed, ...restoredItem } = target;
  const currentFavorites = await getFavorites();
  const exists = currentFavorites.some((item) => item.id === restoredItem.id);
  const nextFavorites = exists
    ? currentFavorites
    : [{ ...restoredItem, tags: normalizeItemTagList(restoredItem.tags) }, ...currentFavorites];

  const favSaved = await saveFavoritesList(nextFavorites);
  if (!favSaved) return { ok: false };

  const nextTrash = currentTrash.filter((item) => item.id !== id);
  await saveTrashItems(nextTrash);
  return { ok: true, item: restoredItem };
}

async function deleteTrashItemPermanently(id) {
  const currentTrash = await getTrashItems();
  const nextTrash = currentTrash.filter((item) => item.id !== id);
  return saveTrashItems(nextTrash);
}

function emptyTrash() {
  return saveTrashItems([]);
}

async function deleteFavoriteItem(id) {
  const currentList = await getFavorites();
  const target = currentList.find((item) => item.id === id);
  const nextList = currentList.filter((item) => item.id !== id);
  const saved = await saveFavoritesList(nextList);
  if (saved && target) {
    await moveItemsToTrash([target]);
  }
  return saved;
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
  return QtvCommon.hasJapaneseText((item && item.originalText) || "");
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

async function getHallOfFameList() {
  const raw = await readFavStorageKey(HALL_OF_FAME_KEY, []);
  return Array.isArray(raw) ? raw : [];
}

function saveHallOfFameList(list) {
  return writeFavStorageKey(HALL_OF_FAME_KEY, list);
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
