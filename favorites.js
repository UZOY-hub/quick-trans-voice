const FAVORITES_STORAGE_KEY = "qtvFavorites";

function isFavoritesContextValid() {
  try {
    return Boolean(chrome && chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.local);
  } catch (_) {
    return false;
  }
}

function createFavoriteId() {
  return `fav_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeText(text) {
  return (text || "").replace(/\s+/g, " ").trim();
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
        resolve(list);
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

/**
 * お気に入りを追加する（同一原文＋同一訳文がある場合は最新日時に更新して重複防止）
 * @returns {Promise<{ok: boolean, status: "added"|"updated"|"error", item?: object}>}
 */
async function addFavoriteItem({ originalText, translatedText, sourceIsJa, pageUrl = "", pageTitle = "" }) {
  const original = (originalText || "").trim();
  const translated = (translatedText || "").trim();
  if (!original || !translated) {
    return { ok: false, status: "error" };
  }

  const currentList = await getFavorites();
  const nowIso = new Date().toISOString();
  const normOrig = normalizeText(original).toLowerCase();
  const normTrans = normalizeText(translated).toLowerCase();

  const existingIndex = currentList.findIndex(
    (item) =>
      normalizeText(item.originalText).toLowerCase() === normOrig &&
      normalizeText(item.translatedText).toLowerCase() === normTrans
  );

  if (existingIndex >= 0) {
    const updatedItem = {
      ...currentList[existingIndex],
      originalText: original,
      translatedText: translated,
      sourceIsJa: Boolean(sourceIsJa),
      pageUrl: pageUrl || currentList[existingIndex].pageUrl || "",
      pageTitle: pageTitle || currentList[existingIndex].pageTitle || "",
      updatedAt: nowIso
    };
    const nextList = [
      updatedItem,
      ...currentList.filter((_, idx) => idx !== existingIndex)
    ];
    const saved = await saveFavoritesList(nextList);
    return { ok: saved, status: saved ? "updated" : "error", item: updatedItem };
  }

  const newItem = {
    id: createFavoriteId(),
    originalText: original,
    translatedText: translated,
    sourceIsJa: Boolean(sourceIsJa),
    pageUrl: pageUrl || "",
    pageTitle: pageTitle || "",
    createdAt: nowIso,
    updatedAt: nowIso
  };

  const nextList = [newItem, ...currentList];
  const saved = await saveFavoritesList(nextList);
  return { ok: saved, status: saved ? "added" : "error", item: newItem };
}

async function deleteFavoriteItem(id) {
  const currentList = await getFavorites();
  const nextList = currentList.filter((item) => item.id !== id);
  return saveFavoritesList(nextList);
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
 * Gemini / NotebookLM 向けに読みやすい Markdown を生成
 */
function buildFavoritesMarkdown(items) {
  const lines = [
    "# 翻訳お気に入り復習リスト",
    "",
    `- 出力日時: ${formatDateJa(new Date().toISOString())}`,
    `- 件数: ${items.length}件`,
    ""
  ];

  items.forEach((item, index) => {
    const direction = resolveIsJapanese(item) ? "日本語 → 英語" : "英語 → 日本語";
    const original = String(item.originalText || "").replace(/\r?\n/g, " ");
    const translated = String(item.translatedText || "").replace(/\r?\n/g, " ");
    lines.push(`## ${index + 1}. ${direction}`);
    lines.push("");
    lines.push(`- **原文**: ${original}`);
    lines.push(`- **訳文**: ${translated}`);
    lines.push(`- **登録日時**: ${formatDateJa(item.createdAt)}`);
    if (item.pageUrl) {
      lines.push(`- **出典**: ${item.pageTitle ? `${item.pageTitle} (${item.pageUrl})` : item.pageUrl}`);
    }
    lines.push("");
  });

  return lines.join("\n");
}

function escapeCsvCell(value) {
  const str = String(value ?? "").replace(/\r?\n/g, " ");
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * 表計算や NotebookLM ソース向けに UTF-8 BOM 付き CSV を生成
 * 列構成: No., 英文, 日本文, 登録日時
 */
function buildFavoritesCsv(items) {
  const headers = ["No.", "英文", "日本文", "登録日時"];
  const rows = [headers.map(escapeCsvCell).join(",")];

  items.forEach((item, index) => {
    const isJaSource = resolveIsJapanese(item);
    const englishText = isJaSource ? item.translatedText : item.originalText;
    const japaneseText = isJaSource ? item.originalText : item.translatedText;

    rows.push(
      [
        index + 1,
        englishText || "",
        japaneseText || "",
        formatDateJa(item.createdAt)
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  });

  return "\uFEFF" + rows.join("\r\n");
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
if (window.location.protocol === "chrome-extension:" && document.getElementById("favoritesList")) {
  const searchInput = document.getElementById("searchInput");
  const countLabel = document.getElementById("countLabel");
  const listContainer = document.getElementById("favoritesList");
  const toastEl = document.getElementById("toast");
  const copyMdBtn = document.getElementById("copyMdBtn");
  const downloadMdBtn = document.getElementById("downloadMdBtn");
  const copyCsvBtn = document.getElementById("copyCsvBtn");
  const downloadCsvBtn = document.getElementById("downloadCsvBtn");

  let allItems = [];

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    setTimeout(() => {
      if (toastEl.textContent === msg) toastEl.textContent = "";
    }, 2500);
  }

  function getFilteredItems() {
    const q = (searchInput.value || "").trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter((item) => {
      return (
        (item.originalText || "").toLowerCase().includes(q) ||
        (item.translatedText || "").toLowerCase().includes(q) ||
        (item.pageTitle || "").toLowerCase().includes(q)
      );
    });
  }

  function renderList() {
    const filtered = getFilteredItems();
    countLabel.textContent = `表示: ${filtered.length}件 / 全${allItems.length}件`;
    listContainer.innerHTML = "";

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = allItems.length === 0
        ? "まだお気に入りが登録されていません。翻訳ポップアップや手動翻訳の「☆ 保存」から追加できます。"
        : "検索条件に一致する項目がありません。";
      listContainer.appendChild(empty);
      return;
    }

    filtered.forEach((item) => {
      const card = document.createElement("div");
      card.className = "card";

      const meta = document.createElement("div");
      meta.className = "meta";
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = resolveIsJapanese(item) ? "JA → EN" : "EN → JA";

      const dateSpan = document.createElement("span");
      dateSpan.textContent = formatDateJa(item.createdAt);

      meta.appendChild(badge);
      meta.appendChild(dateSpan);

      const origEl = document.createElement("div");
      origEl.className = "orig";
      origEl.textContent = item.originalText;

      const transEl = document.createElement("div");
      transEl.className = "trans";
      transEl.textContent = item.translatedText;

      const footer = document.createElement("div");
      footer.className = "card-footer";

      if (item.pageUrl) {
        const link = document.createElement("a");
        link.href = item.pageUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = item.pageTitle || item.pageUrl;
        footer.appendChild(link);
      } else {
        footer.appendChild(document.createElement("span"));
      }

      const delBtn = document.createElement("button");
      delBtn.className = "btn-danger";
      delBtn.type = "button";
      delBtn.textContent = "削除";
      delBtn.addEventListener("click", async () => {
        const ok = await deleteFavoriteItem(item.id);
        if (ok) {
          allItems = await getFavorites();
          renderList();
          showToast("削除しました。");
        } else {
          showToast("削除に失敗しました。");
        }
      });

      footer.appendChild(delBtn);

      card.appendChild(meta);
      card.appendChild(origEl);
      card.appendChild(transEl);
      card.appendChild(footer);
      listContainer.appendChild(card);
    });
  }

  async function refreshAndRender() {
    allItems = await getFavorites();
    renderList();
  }

  function getDateStamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  }

  copyMdBtn.addEventListener("click", async () => {
    const items = getFilteredItems();
    if (items.length === 0) return showToast("出力する項目がありません。");
    const ok = await copyTextToClipboard(buildFavoritesMarkdown(items));
    showToast(ok ? "Markdownをクリップボードにコピーしました。" : "コピーに失敗しました。");
  });

  downloadMdBtn.addEventListener("click", () => {
    const items = getFilteredItems();
    if (items.length === 0) return showToast("出力する項目がありません。");
    downloadTextFile(
      buildFavoritesMarkdown(items),
      `quick-trans-favorites-${getDateStamp()}.md`,
      "text/markdown;charset=utf-8"
    );
    showToast("Markdownファイルをダウンロードしました。");
  });

  copyCsvBtn.addEventListener("click", async () => {
    const items = getFilteredItems();
    if (items.length === 0) return showToast("出力する項目がありません。");
    const ok = await copyTextToClipboard(buildFavoritesCsv(items));
    showToast(ok ? "CSVをクリップボードにコピーしました。" : "コピーに失敗しました。");
  });

  downloadCsvBtn.addEventListener("click", () => {
    const items = getFilteredItems();
    if (items.length === 0) return showToast("出力する項目がありません。");
    downloadTextFile(
      buildFavoritesCsv(items),
      `quick-trans-favorites-${getDateStamp()}.csv`,
      "text/csv;charset=utf-8"
    );
    showToast("CSVファイルをダウンロードしました。");
  });

  searchInput.addEventListener("input", renderList);

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === "local" && changes[FAVORITES_STORAGE_KEY]) {
        refreshAndRender();
      }
    });
  }

  refreshAndRender();
}
