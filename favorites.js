let hofExportActionMode = "copy";
let hofExportActionReady = Promise.resolve();
let syncHofExportActionUiFn = null;

// favorites.html から開かれた場合の一覧画面UI初期化
let filterTodayOnly = false;
let currentTodayCount = 0;

if (document.getElementById("favoritesList")) {
  const searchBtn = document.getElementById("searchBtn");
  const topBarEl = document.querySelector(".top-bar");
  const topBarLeftGroup = topBarEl ? topBarEl.querySelector(".top-bar-left-group") : null;
  const topBarRightGroup = topBarEl ? topBarEl.querySelector(".top-bar-right-group") : null;
  const topBarCenter = topBarEl ? topBarEl.querySelector(".top-bar-center") : null;
  const FAV_SELECTED_TAGS_KEY = "qtvFavoritesSelectedTags";
  const FAV_ALL_TAGS_HIGHLIGHT_MODE_KEY = "qtvFavoritesAllTagsHighlightMode";
  const FAV_ALL_TAGS_TOKEN = "__ALL__";
  const FAV_UNTAGGED_TOKEN = "__UNTAGGED__";
  const activeFavScopeLabel = document.getElementById("activeFavScopeLabel");
  const toggleTagPanelBtn = document.getElementById("toggleTagPanelBtn");
  const favTagModalBackdrop = document.getElementById("favTagModalBackdrop");
  const closeFavTagModalBtn = document.getElementById("closeFavTagModalBtn");
  const applyFavTagModalBtn = document.getElementById("applyFavTagModalBtn");
  const selectAllFavTagsBtn = document.getElementById("selectAllFavTagsBtn");
  const clearFavTagsBtn = document.getElementById("clearFavTagsBtn");
  const favTagModalList = document.getElementById("favTagModalList");
  const favTagValidationMsg = document.getElementById("favTagValidationMsg");
  const favTagMatchSummary = document.getElementById("favTagMatchSummary");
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
  let isModalAllTagSelection = true;
  let selectedFavTags = new Set([FAV_ALL_TAGS_TOKEN]);
  let draftSelectedFavTags = new Set([FAV_ALL_TAGS_TOKEN]);
  let expandedFavParentTags = new Set();
  let expandedTagPanelParent = "";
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

  async function loadSortOrder() {
    const val = await readFavStorageKey(FAVORITES_SORT_ORDER_KEY, "newest");
    const valid = ["newest", "oldest", "en_asc", "en_desc", "weak"].includes(val)
      ? val
      : "newest";
    currentSortOrder = valid;
    if (sortSelect) sortSelect.value = valid;
    return valid;
  }

  function saveSortOrder(order) {
    void writeFavStorageKey(FAVORITES_SORT_ORDER_KEY, order);
  }

  async function loadSelectedFavTags() {
    const [val, savedHighlightMode] = await Promise.all([
      readFavStorageKey(FAV_SELECTED_TAGS_KEY, null),
      readFavStorageKey(FAV_ALL_TAGS_HIGHLIGHT_MODE_KEY, null)
    ]);
    if (Array.isArray(val) && val.length > 0) {
      const cleaned = val.map((k) => String(k || "").trim()).filter(Boolean);
      selectedFavTags = cleaned.length > 0 ? new Set(cleaned) : new Set([FAV_ALL_TAGS_TOKEN]);
    } else {
      selectedFavTags = new Set([FAV_ALL_TAGS_TOKEN]);
    }
    isModalAllTagSelection =
      typeof savedHighlightMode === "boolean"
        ? savedHighlightMode
        : selectedFavTags.has(FAV_ALL_TAGS_TOKEN);
    return selectedFavTags;
  }

  function saveSelectedFavTags() {
    void writeFavStorageKey(FAV_SELECTED_TAGS_KEY, Array.from(selectedFavTags));
    void writeFavStorageKey(FAV_ALL_TAGS_HIGHLIGHT_MODE_KEY, isModalAllTagSelection);
  }

  function syncTagEditModeButton() {
    if (!toggleTagEditModeBtn) return;
    toggleTagEditModeBtn.classList.toggle("is-active", isTagEditMode);
    toggleTagEditModeBtn.setAttribute("aria-pressed", String(isTagEditMode));
    toggleTagEditModeBtn.innerHTML = isTagEditMode
      ? '✓<span class="tag-btn-label"> 編集完了</span>'
      : '✏️<span class="tag-btn-label"> タグ編集</span>';
    const label = isTagEditMode ? "編集完了" : "タグ編集";
    toggleTagEditModeBtn.title = label;
    toggleTagEditModeBtn.setAttribute("aria-label", label);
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
      const nextSelected = new Set();
      if (res.oldTag.includes("/")) {
        for (const key of selectedFavTags) {
          nextSelected.add(key === res.oldTag ? res.newTag : key);
        }
      } else {
        const oldPrefix = `${res.oldTag}/`;
        const oldNoChild = getFavNoChildTagKey(res.oldTag);
        for (const key of selectedFavTags) {
          if (key === res.oldTag) {
            nextSelected.add(res.newTag);
          } else if (key === oldNoChild) {
            nextSelected.add(getFavNoChildTagKey(res.newTag));
          } else if (key.startsWith(oldPrefix)) {
            nextSelected.add(`${res.newTag}/${key.slice(oldPrefix.length)}`);
          } else {
            nextSelected.add(key);
          }
        }
      }
      selectedFavTags = nextSelected.size > 0 ? nextSelected : new Set([FAV_ALL_TAGS_TOKEN]);
      if (!res.oldTag.includes("/") && expandedTagPanelParent === res.oldTag) {
        expandedTagPanelParent = res.newTag;
      }
      saveSelectedFavTags();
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
    placeholder.textContent = "親タグ選択";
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

  function renderTagReorderPanel(parentTags, childTags, activeParentForSub = "") {
    if (!tagReorderPanel) return;
    tagReorderPanel.innerHTML = "";
    tagReorderPanel.classList.remove("is-open");
    if (!isTagEditMode) return;

    const hasSortableParents = parentTags.length > 0;
    const hasSortableChildren =
      Boolean(activeParentForSub) && parentTags.includes(activeParentForSub) && childTags.length > 0;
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
          title: `子タグの並び替え（#${activeParentForSub}）`,
          items: childTags,
          formatLabel: (tag) => `#${tag.slice(activeParentForSub.length + 1)}`,
          scope: "child",
          parentTag: activeParentForSub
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

      if (!itemMatchesSelectedFavTags(item, selectedFavTags)) {
        return false;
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
    const nowDate = new Date();
    const baseItems = filterTodayOnly
      ? allItems.filter((item) => isSameLocalDate(item.createdAt, nowDate))
      : allItems;

    return baseItems.filter((item) => itemMatchesSelectedFavTags(item, selectedFavTags));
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

  function getFavNoChildTagKey(parentName) {
    return QtvCommon.makeNoChildTagKey(parentName);
  }

  function parseFavNoChildTagKey(key) {
    return QtvCommon.parseNoChildTagKey(key);
  }

  function getFavTokenParentName(token) {
    return QtvCommon.getParentNameFromTagKey(token);
  }

  function getFavChildSelectionTokens(parentName, availableTags = getAllAvailableTags()) {
    const childTags = getChildTagNames(parentName, availableTags);
    const keys = [...childTags];
    if (childTags.length > 0) {
      const noChildKey = getFavNoChildTagKey(parentName);
      if (getFavTagMatchedCount(new Set([noChildKey])) > 0) {
        keys.push(noChildKey);
      }
    }
    return keys;
  }

  function getFavAllAvailableTagKeys(availableTags = getAllAvailableTags()) {
    const parentTags = getParentTagNames(availableTags);
    const keys = [];
    parentTags.forEach((parentName) => {
      keys.push(parentName);
      getFavChildSelectionTokens(parentName, availableTags).forEach((childKey) => {
        keys.push(childKey);
      });
    });
    return keys;
  }

  function itemMatchesFavTagKey(item, key) {
    const itemTags = Array.isArray(item && item.tags) ? item.tags : [];
    if (key === FAV_UNTAGGED_TOKEN) {
      return itemTags.length === 0;
    }
    const noChildParent = parseFavNoChildTagKey(key);
    if (noChildParent) {
      const belongsToParent = itemTags.some(
        (tag) => tag === noChildParent || tag.startsWith(`${noChildParent}/`)
      );
      return belongsToParent && !itemTags.some((tag) => tag.startsWith(`${noChildParent}/`));
    }
    if (key.includes("/")) {
      return itemTags.includes(key);
    }
    return itemTags.some((tag) => tag === key || tag.startsWith(`${key}/`));
  }

  function itemMatchesSelectedFavTags(item, tagSet = selectedFavTags) {
    if (!tagSet || tagSet.size === 0 || tagSet.has(FAV_ALL_TAGS_TOKEN)) {
      return true;
    }
    for (const key of tagSet) {
      if (itemMatchesFavTagKey(item, key)) return true;
    }
    return false;
  }

  function getFavTagMatchedCount(tagSet) {
    if (!tagSet || tagSet.size === 0) return 0;
    if (tagSet.has(FAV_ALL_TAGS_TOKEN)) return allItems.length;
    return allItems.filter((item) => itemMatchesSelectedFavTags(item, tagSet)).length;
  }

  function sanitizeSelectedFavTags(rawKeys, availableTags = getAllAvailableTags()) {
    if (!Array.isArray(rawKeys) || rawKeys.length === 0) {
      return new Set([FAV_ALL_TAGS_TOKEN]);
    }
    if (rawKeys.includes(FAV_ALL_TAGS_TOKEN)) {
      return new Set([FAV_ALL_TAGS_TOKEN]);
    }
    const validSet = new Set([...getFavAllAvailableTagKeys(availableTags), FAV_UNTAGGED_TOKEN]);
    const cleaned = rawKeys
      .map((k) => String(k || "").trim())
      .filter((k) => validSet.has(k));
    return cleaned.length > 0 ? new Set(cleaned) : new Set([FAV_ALL_TAGS_TOKEN]);
  }

  function isFavParentTagActive(parentName) {
    if (selectedFavTags.has(FAV_ALL_TAGS_TOKEN)) return false;
    if (selectedFavTags.has(parentName)) return true;
    const prefix = `${parentName}/`;
    const noChildKey = getFavNoChildTagKey(parentName);
    for (const key of selectedFavTags) {
      if (key === noChildKey || key.startsWith(prefix)) return true;
    }
    return false;
  }

  function formatFavScopeLabel(count) {
    const safeCount = Number.isFinite(count) ? count : getFilteredItems().length;
    if (selectedFavTags.has(FAV_ALL_TAGS_TOKEN) || selectedFavTags.size === 0) {
      return `すべて（${safeCount}件）`;
    }
    if (selectedFavTags.size === 1) {
      const only = Array.from(selectedFavTags)[0];
      if (only === FAV_UNTAGGED_TOKEN) {
        return `タグ未設定（${safeCount}件）`;
      }
      const noChildParent = parseFavNoChildTagKey(only);
      if (noChildParent) {
        return `#${noChildParent}（未設定・${safeCount}件）`;
      }
      return `#${only}（${safeCount}件）`;
    }
    return `${selectedFavTags.size}タグ選択中（${safeCount}件）`;
  }

  function syncActiveFavScopeLabel(count) {
    if (!activeFavScopeLabel) return;
    activeFavScopeLabel.textContent = formatFavScopeLabel(count);
  }

  const toggleTopBarLeftBtn = document.getElementById("toggleTopBarLeftBtn");
  let isTopBarLeftExpanded = false;

  function isFavTopBarWrapped() {
    if (!topBarEl) return false;
    return (
      topBarEl.classList.contains("is-compact-header") ||
      topBarEl.classList.contains("is-left-wrapped")
    );
  }

  function syncTopBarLeftCollapseUi() {
    if (!topBarEl) return;
    const isWrapped = isFavTopBarWrapped();
    if (!isWrapped) {
      isTopBarLeftExpanded = false;
    }
    const isExpanded = isWrapped ? isTopBarLeftExpanded : isTagPanelOpen;
    topBarEl.classList.toggle("is-left-expanded", isWrapped && isTopBarLeftExpanded);
    if (toggleTopBarLeftBtn) {
      toggleTopBarLeftBtn.classList.toggle("is-expanded", isExpanded);
      toggleTopBarLeftBtn.setAttribute("aria-expanded", String(isExpanded));
      const label = isWrapped ? "操作ボタン・タグパネルを開閉" : "タグパネルを開閉";
      toggleTopBarLeftBtn.title = label;
      toggleTopBarLeftBtn.setAttribute("aria-label", label);
    }
    if (tagPanel) {
      tagPanel.style.display = isTagPanelOpen ? "" : "none";
    }
  }

  if (toggleTopBarLeftBtn) {
    toggleTopBarLeftBtn.addEventListener("click", () => {
      if (isFavTopBarWrapped()) {
        const nextOpen = !(isTopBarLeftExpanded && isTagPanelOpen);
        isTopBarLeftExpanded = nextOpen;
        isTagPanelOpen = nextOpen;
      } else {
        isTagPanelOpen = !isTagPanelOpen;
      }
      syncTopBarLeftCollapseUi();
    });
  }

  let favHeaderLayoutRafId = 0;
  function updateFavHeaderCompactLayout() {
    if (!topBarEl || !topBarCenter || !topBarRightGroup) return;
    topBarEl.classList.remove("is-compact-header", "is-left-wrapped");

    const centerRect = topBarCenter.getBoundingClientRect();
    const rightRect = topBarRightGroup.getBoundingClientRect();
    const collisionGap = 8;

    if (rightRect.width > 0 && centerRect.width > 0 && rightRect.left < centerRect.right + collisionGap) {
      topBarEl.classList.add("is-compact-header");
      syncTopBarLeftCollapseUi();
      return;
    }

    if (topBarLeftGroup) {
      const leftRect = topBarLeftGroup.getBoundingClientRect();
      const leftHitsCenter = leftRect.width > 0 && centerRect.width > 0 && leftRect.right > centerRect.left - collisionGap;
      const leftWrappedRow = leftRect.top - rightRect.top > 4;
      if (leftHitsCenter || leftWrappedRow) {
        topBarEl.classList.add("is-left-wrapped");
      }
    }
    syncTopBarLeftCollapseUi();
  }

  function scheduleFavHeaderCompactLayout() {
    if (favHeaderLayoutRafId) cancelAnimationFrame(favHeaderLayoutRafId);
    favHeaderLayoutRafId = requestAnimationFrame(() => {
      favHeaderLayoutRafId = 0;
      updateFavHeaderCompactLayout();
    });
  }

  function syncTagPanelBadge() {
    syncActiveFavScopeLabel();
    scheduleFavHeaderCompactLayout();
  }

  function syncTagPanelVisibility() {
    syncTopBarLeftCollapseUi();
    syncTagPanelBadge();
  }

  // --- Favorites Tag Selection Modal ---
  function isFavDraftTokenChecked(token) {
    if (draftSelectedFavTags.has(FAV_ALL_TAGS_TOKEN)) return true;
    if (draftSelectedFavTags.has(token)) return true;
    const parentName = parseFavNoChildTagKey(token) || getFavTokenParentName(token);
    return Boolean(parentName && draftSelectedFavTags.has(parentName));
  }

  function expandFavParentsForDraftKeys() {
    if (!draftSelectedFavTags || draftSelectedFavTags.has(FAV_ALL_TAGS_TOKEN)) return;
    QtvCommon.collectParentNamesForChildKeys(draftSelectedFavTags).forEach((parentName) => {
      expandedFavParentTags.add(parentName);
    });
  }

  function toggleFavDraftToken(token, checked) {
    const availableTags = getAllAvailableTags();
    if (draftSelectedFavTags.has(FAV_ALL_TAGS_TOKEN)) {
      draftSelectedFavTags = new Set([
        ...getFavAllAvailableTagKeys(availableTags),
        FAV_UNTAGGED_TOKEN
      ]);
    }

    if (token === FAV_UNTAGGED_TOKEN) {
      if (checked) draftSelectedFavTags.add(token);
      else draftSelectedFavTags.delete(token);
      return;
    }

    if (!token.includes("/") && !parseFavNoChildTagKey(token)) {
      const childTokens = getFavChildSelectionTokens(token, availableTags);
      if (checked) {
        draftSelectedFavTags.add(token);
        childTokens.forEach((childToken) => draftSelectedFavTags.add(childToken));
      } else {
        draftSelectedFavTags.delete(token);
        childTokens.forEach((childToken) => draftSelectedFavTags.delete(childToken));
      }
      expandFavParentsForDraftKeys();
      return;
    }

    const parentName = getFavTokenParentName(token);
    if (checked) {
      draftSelectedFavTags.add(token);
    } else {
      draftSelectedFavTags.delete(token);
      if (parentName) draftSelectedFavTags.delete(parentName);
    }
    expandFavParentsForDraftKeys();
  }

  function setFavTagValidationMessage(message = "") {
    if (favTagValidationMsg) favTagValidationMsg.textContent = message;
  }

  function updateFavDraftTagSummary() {
    if (!favTagMatchSummary) return;
    if (draftSelectedFavTags.size === 0) {
      favTagMatchSummary.textContent = "未選択（0タグ）";
      return;
    }
    const matchedCount = getFavTagMatchedCount(draftSelectedFavTags);
    const labelCount = draftSelectedFavTags.has(FAV_ALL_TAGS_TOKEN)
      ? getFavAllAvailableTagKeys().length + 1
      : draftSelectedFavTags.size;
    favTagMatchSummary.textContent = `${matchedCount}件（${labelCount}タグ）`;
  }

  function renderFavTagModalList() {
    if (!favTagModalList) return;
    favTagModalList.innerHTML = "";
    const availableTags = getAllAvailableTags();
    const parentTags = getParentTagNames(availableTags);

    const createRow = (token, labelText, count, isChild, onToggle) => {
      const label = document.createElement("label");
      label.className = "tag-check-item" + (isChild ? " is-child" : "");

      const left = document.createElement("span");
      left.className = "tag-check-left";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.setAttribute("data-tag-token", token);
      checkbox.checked = isFavDraftTokenChecked(token);
      checkbox.addEventListener("change", () => {
        onToggle(checkbox.checked);
        setFavTagValidationMessage("");
        if (token === FAV_UNTAGGED_TOKEN) {
          updateFavDraftTagSummary();
        } else {
          renderFavTagModalList();
        }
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

    parentTags.forEach((parentName) => {
      const childTags = getChildTagNames(parentName, availableTags);
      const hasChildren = childTags.length > 0;
      const noChildKey = getFavNoChildTagKey(parentName);
      const noChildCount = getFavTagMatchedCount(new Set([noChildKey]));
      const showNoChildRow = hasChildren && noChildCount > 0;
      const isExpanded = hasChildren && expandedFavParentTags.has(parentName);

      const container = document.createElement("div");
      const row = document.createElement("div");
      row.className = "tag-parent-row";
      const parentLabel = createRow(
        parentName,
        `#${parentName}`,
        getFavTagMatchedCount(new Set([parentName])),
        false,
        (checked) => {
          toggleFavDraftToken(parentName, checked);
        }
      );
      row.appendChild(parentLabel);

      let childrenGroup = null;
      if (hasChildren) {
        const expandBtn = document.createElement("button");
        expandBtn.type = "button";
        expandBtn.className = "tag-expand-btn" + (isExpanded ? " is-expanded" : "");
        const chevron = document.createElement("span");
        chevron.className = "collapse-chevron";
        chevron.setAttribute("aria-hidden", "true");
        expandBtn.appendChild(chevron);
        expandBtn.setAttribute("aria-expanded", String(isExpanded));
        expandBtn.setAttribute("aria-label", `${parentName}の子タグを${isExpanded ? "閉じる" : "開く"}`);

        childrenGroup = document.createElement("div");
        childrenGroup.className = "tag-children-group" + (isExpanded ? " is-expanded" : "");
        expandBtn.addEventListener("click", () => {
          const nextExpanded = !expandedFavParentTags.has(parentName);
          if (nextExpanded) expandedFavParentTags.add(parentName);
          else expandedFavParentTags.delete(parentName);
          expandBtn.classList.toggle("is-expanded", nextExpanded);
          expandBtn.setAttribute("aria-expanded", String(nextExpanded));
          expandBtn.setAttribute(
            "aria-label",
            `${parentName}の子タグを${nextExpanded ? "閉じる" : "開く"}`
          );
          childrenGroup.classList.toggle("is-expanded", nextExpanded);
        });
        row.appendChild(expandBtn);

        if (showNoChildRow) {
          childrenGroup.appendChild(
            createRow(noChildKey, "（子タグ未設定）", noChildCount, true, (checked) => {
              toggleFavDraftToken(noChildKey, checked);
            })
          );
        }
        childTags.forEach((childKey) => {
          const childName = childKey.slice(parentName.length + 1);
          childrenGroup.appendChild(
            createRow(
              childKey,
              `#${childName}`,
              getFavTagMatchedCount(new Set([childKey])),
              true,
              (checked) => {
                toggleFavDraftToken(childKey, checked);
              }
            )
          );
        });
      }

      container.appendChild(row);
      if (childrenGroup) container.appendChild(childrenGroup);
      favTagModalList.appendChild(container);
    });

    const untaggedCount = getFavTagMatchedCount(new Set([FAV_UNTAGGED_TOKEN]));
    favTagModalList.appendChild(
      createRow(FAV_UNTAGGED_TOKEN, "タグ未設定", untaggedCount, false, (checked) => {
        toggleFavDraftToken(FAV_UNTAGGED_TOKEN, checked);
      })
    );

    updateFavDraftTagSummary();
  }

  function openFavTagModal() {
    draftSelectedFavTags = new Set(selectedFavTags);
    expandedFavParentTags = new Set();
    expandFavParentsForDraftKeys();
    setFavTagValidationMessage("");
    renderFavTagModalList();
    if (favTagModalBackdrop) {
      favTagModalBackdrop.classList.add("is-open");
      closeFavTagModalBtn?.focus();
    }
  }

  function closeFavTagModal() {
    setFavTagValidationMessage("");
    if (favTagModalBackdrop) {
      favTagModalBackdrop.classList.remove("is-open");
    }
  }

  function applyFavTagModalSelection() {
    if (draftSelectedFavTags.size === 0) {
      setFavTagValidationMessage("1つ以上のタグを選択してください。");
      return;
    }
    const availableTags = getAllAvailableTags();
    const allKeys = [...getFavAllAvailableTagKeys(availableTags), FAV_UNTAGGED_TOKEN];
    const hasAll =
      draftSelectedFavTags.has(FAV_ALL_TAGS_TOKEN) ||
      (allKeys.length > 0 && allKeys.every((key) => draftSelectedFavTags.has(key)));

    selectedFavTags = hasAll ? new Set([FAV_ALL_TAGS_TOKEN]) : new Set(draftSelectedFavTags);
    isModalAllTagSelection = hasAll;
    expandedTagPanelParent = "";
    selectedItemIds.clear();
    currentPage = 1;
    saveSelectedFavTags();
    closeFavTagModal();
    renderTagFilters();
    renderList();
  }

  if (toggleTagPanelBtn) {
    toggleTagPanelBtn.addEventListener("click", openFavTagModal);
  }
  closeFavTagModalBtn?.addEventListener("click", closeFavTagModal);
  applyFavTagModalBtn?.addEventListener("click", applyFavTagModalSelection);
  favTagModalBackdrop?.addEventListener("click", (event) => {
    if (event.target === favTagModalBackdrop) closeFavTagModal();
  });
  selectAllFavTagsBtn?.addEventListener("click", () => {
    draftSelectedFavTags = new Set([FAV_ALL_TAGS_TOKEN]);
    setFavTagValidationMessage("");
    renderFavTagModalList();
  });
  clearFavTagsBtn?.addEventListener("click", () => {
    draftSelectedFavTags = new Set();
    setFavTagValidationMessage("");
    renderFavTagModalList();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && favTagModalBackdrop?.classList.contains("is-open")) {
      event.preventDefault();
      closeFavTagModal();
    }
  });
  syncTagPanelVisibility();

  function renderTagFilters() {
    const availableTags = getAllAvailableTags();
    const parentTags = getParentTagNames(availableTags);
    selectedFavTags = sanitizeSelectedFavTags(Array.from(selectedFavTags), availableTags);
    syncTagPanelBadge();
    if (!tagFilterList) return;
    tagFilterList.innerHTML = "";
    if (subTagFilterList) {
      subTagFilterList.innerHTML = "";
      subTagFilterList.style.display = "none";
    }

    const activeParentForSub =
      expandedTagPanelParent && parentTags.includes(expandedTagPanelParent)
        ? expandedTagPanelParent
        : "";
    if (!activeParentForSub && expandedTagPanelParent) {
      expandedTagPanelParent = "";
    }
    const childTags = activeParentForSub
      ? getChildTagNames(activeParentForSub, availableTags)
      : [];

    const isAllSelected = selectedFavTags.has(FAV_ALL_TAGS_TOKEN);

    const createFilterChip = (
      label,
      filterKey,
      { isSubTag = false, removableTagName = null, isActive = false } = {}
    ) => {
      const chip = document.createElement("span");
      chip.className =
        (isSubTag ? "sub-filter-chip" : "filter-chip") +
        (isActive ? " active" : "");
      chip.textContent = label;
      chip.addEventListener("click", () => {
        if (isTagEditMode) {
          if (removableTagName) {
            openTagRenameModal(removableTagName, chip.querySelector(".tag-edit-btn"));
          }
          return;
        }
        if (
          !isSubTag &&
          isActive &&
          filterKey !== FAV_ALL_TAGS_TOKEN &&
          filterKey !== FAV_UNTAGGED_TOKEN &&
          expandedTagPanelParent !== filterKey
        ) {
          expandedTagPanelParent = filterKey;
          renderTagFilters();
          return;
        }
        selectedItemIds.clear();
        currentPage = 1;
        isModalAllTagSelection = false;
        selectedFavTags = new Set([filterKey]);
        if (!isSubTag) {
          expandedTagPanelParent =
            filterKey !== FAV_ALL_TAGS_TOKEN && filterKey !== FAV_UNTAGGED_TOKEN
              ? filterKey
              : "";
        }
        saveSelectedFavTags();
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
          const result = await deleteCustomTag(removableTagName);
          const deleted = typeof result === "boolean" ? result : Boolean(result && result.ok);
          const partial = Boolean(result && result.partial);
          if (!deleted && !partial) {
            showToast(`タグ「#${removableTagName}」を削除できませんでした。`);
            return;
          }
          if (!removableTagName.includes("/")) {
            selectedFavTags.delete(removableTagName);
            selectedFavTags.delete(getFavNoChildTagKey(removableTagName));
            const prefix = `${removableTagName}/`;
            for (const key of Array.from(selectedFavTags)) {
              if (key.startsWith(prefix)) selectedFavTags.delete(key);
            }
            if (expandedTagPanelParent === removableTagName) {
              expandedTagPanelParent = "";
            }
          } else {
            selectedFavTags.delete(removableTagName);
          }
          if (selectedFavTags.size === 0) {
            selectedFavTags = new Set([FAV_ALL_TAGS_TOKEN]);
            isModalAllTagSelection = false;
            expandedTagPanelParent = "";
          }
          saveSelectedFavTags();
          await refreshAndRender();
          if (partial && result && !result.favoritesSaved) {
            showToast(`タグ「#${removableTagName}」は削除しましたが、お気に入り側の反映に失敗しました。`);
          } else {
            showToast(`タグ「#${removableTagName}」を削除しました。`);
          }
        });
        chip.appendChild(delX);
      }

      return chip;
    };

    tagFilterList.appendChild(
      createFilterChip("すべて", FAV_ALL_TAGS_TOKEN, {
        isActive: isAllSelected && !isModalAllTagSelection
      })
    );
    tagFilterList.appendChild(
      createFilterChip("未設定", FAV_UNTAGGED_TOKEN, {
        isActive:
          (isAllSelected && isModalAllTagSelection) ||
          selectedFavTags.has(FAV_UNTAGGED_TOKEN)
      })
    );

    parentTags.forEach((tag) => {
      tagFilterList.appendChild(
        createFilterChip(`#${tag}`, tag, {
          removableTagName: tag,
          isActive: (isAllSelected && isModalAllTagSelection) || isFavParentTagActive(tag)
        })
      );
    });

    if (subTagFilterList && activeParentForSub && childTags.length > 0) {
      const noChildKey = getFavNoChildTagKey(activeParentForSub);
      const subTagSelectionKeys = getFavChildSelectionTokens(activeParentForSub, availableTags);
      const isParentSelectedWithoutChildren =
        selectedFavTags.has(activeParentForSub) &&
        !subTagSelectionKeys.some((key) => selectedFavTags.has(key));
      const isSubTagAllSelected =
        !isAllSelected &&
        (isParentSelectedWithoutChildren ||
          (!selectedFavTags.has(activeParentForSub) &&
            subTagSelectionKeys.length > 0 &&
            subTagSelectionKeys.every((key) => selectedFavTags.has(key))));
      const isAllTagsFromModal = isAllSelected && isModalAllTagSelection;
      const hasUnassignedSubTagItem = allItems.some((item) => {
        const itemTags = Array.isArray(item.tags) ? item.tags : [];
        const belongsToParent = itemTags.some(
          (tag) => tag === activeParentForSub || tag.startsWith(`${activeParentForSub}/`)
        );
        return belongsToParent && !itemTags.some((tag) => tag.startsWith(`${activeParentForSub}/`));
      });

      subTagFilterList.style.display = "flex";
      subTagFilterList.appendChild(
        createFilterChip("すべて", activeParentForSub, {
          isSubTag: true,
          isActive: isSubTagAllSelected
        })
      );
      if (hasUnassignedSubTagItem) {
        subTagFilterList.appendChild(
          createFilterChip("未設定", noChildKey, {
            isSubTag: true,
            isActive: isAllTagsFromModal || selectedFavTags.has(noChildKey)
          })
        );
      }
      childTags.forEach((tag) => {
        const childName = tag.slice(activeParentForSub.length + 1);
        subTagFilterList.appendChild(
          createFilterChip(`#${childName}`, tag, {
            isSubTag: true,
            removableTagName: tag,
            isActive: isAllTagsFromModal || selectedFavTags.has(tag)
          })
        );
      });
    }
    renderTagReorderPanel(parentTags, childTags, activeParentForSub);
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

    countLabel.textContent = `${filtered.length}件`;
    syncActiveFavScopeLabel(filtered.length);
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
      const memoLabelText = hasMemo ? "メモ編集" : "メモ";
      memoToggleBtn.innerHTML = `<span class="fav-btn-emoji" aria-hidden="true">📝</span><span class="fav-btn-label"> ${memoLabelText}</span>`;
      memoToggleBtn.title = memoLabelText;
      memoToggleBtn.setAttribute("aria-label", memoLabelText);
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
      editJaBtn.innerHTML = '<span class="fav-btn-emoji" aria-hidden="true">✏️</span><span class="fav-btn-label"> 編集</span>';
      editJaBtn.title = "編集";
      editJaBtn.setAttribute("aria-label", "編集");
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
        memoDisplayEl.setAttribute("role", "button");
        memoDisplayEl.tabIndex = 0;
        memoDisplayEl.title = "クリックしてメモを読み上げ";
        appendHighlightedMemo(memoDisplayEl, "📝 ", item.memo);
        const playMemo = (event) => {
          event.stopPropagation();
          speakFavoriteMemo(item.memo).catch((error) => {
            console.error("Failed to speak favorite memo.", error);
            showToast("メモ音声の再生に失敗しました。");
          });
        };
        memoDisplayEl.addEventListener("click", playMemo);
        memoDisplayEl.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            playMemo(event);
          }
        });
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
          selectedFavTags = new Set([normalizedTag]);
          expandedTagPanelParent = isSubTag
            ? normalizedTag.slice(0, separatorIndex)
            : normalizedTag;
          saveSelectedFavTags();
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
          `「${labelText}」をゴミ箱に移動しますか？（3日後に自動で完全削除されます）`
        );
        if (!confirmed) return;

        const ok = await deleteFavoriteItem(item.id);
        if (ok) {
          await refreshAndRender();
          if (typeof window.__qtvUpdateTrashBadge === "function") {
            window.__qtvUpdateTrashBadge();
          }
          showToast("ゴミ箱に移動しました。");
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
  window.__qtvRefreshList = refreshAndRender;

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
        `選択した ${idsToDelete.length} 件のお気に入りをゴミ箱に移動しますか？（3日後に自動で完全削除されます）`
      );
      if (!confirmed) return;

      const idSet = new Set(idsToDelete);
      const removedItems = allItems.filter((item) => idSet.has(item.id));
      const nextList = allItems.filter((item) => !idSet.has(item.id));
      const ok = await saveFavoritesList(nextList);
      if (ok) {
        if (removedItems.length > 0 && typeof moveItemsToTrash === "function") {
          await moveItemsToTrash(removedItems);
        }
        idsToDelete.forEach((id) => {
          selectedItemIds.delete(id);
          openMemoCardIds.delete(id);
        });
        await refreshAndRender();
        if (typeof window.__qtvUpdateTrashBadge === "function") {
          window.__qtvUpdateTrashBadge();
        }
        showToast(`${idsToDelete.length}件をゴミ箱に移動しました。`);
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
    const saved = await readFavStorageKey(FAVORITES_EXPORT_ACTION_KEY, "copy");
    exportActionMode = saved === "download" ? "download" : "copy";
    syncExportActionUi();
  }

  const exportActionModeReady = loadExportActionMode();

  async function toggleExportActionMode() {
    await exportActionModeReady;
    exportActionMode = exportActionMode === "copy" ? "download" : "copy";
    syncExportActionUi();
    const saved = await writeFavStorageKey(FAVORITES_EXPORT_ACTION_KEY, exportActionMode);
    if (!saved) {
      showToast("出力設定の保存に失敗しました。");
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

  window.addEventListener("resize", scheduleFavHeaderCompactLayout, { passive: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => scheduleFavHeaderCompactLayout());
  }
  Promise.all([loadSortOrder(), loadSelectedFavTags()]).then(() => {
    refreshAndRender();
    scheduleFavHeaderCompactLayout();
  });
}

// favorites.html 上の「🧠 復習を始める」「🎧 リスニング」ボタン連携
{
  const openReviewFromListBtn = document.getElementById("openReviewFromListBtn");
  if (openReviewFromListBtn) {
    openReviewFromListBtn.addEventListener("click", () => {
      QtvCommon.navigateToPage("review.html", { newTab: true });
    });
  }

  const openListeningFromListBtn = document.getElementById("openListeningFromListBtn");
  if (openListeningFromListBtn) {
    openListeningFromListBtn.addEventListener("click", () => {
      QtvCommon.navigateToPage("listening.html", { newTab: true });
    });
  }
}

function initFavoritesSettingsMenu() {
  QtvCommon.initSharedSettingsModal();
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
  dailyBadge.innerHTML =
    `<span class="daily-badge-full">本日追加 ${todayCount} / ${DAILY_ADD_LIMIT}件</span>` +
    `<span class="daily-badge-compact">追加 ${todayCount}件</span>`;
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
  const saved = await readFavStorageKey(HALL_OF_FAME_EXPORT_ACTION_KEY, "copy");
  hofExportActionMode = saved === "download" ? "download" : "copy";
  syncHofExportActionUi();
}

async function toggleHofExportActionMode() {
  await hofExportActionReady;
  hofExportActionMode = hofExportActionMode === "copy" ? "download" : "copy";
  syncHofExportActionUi();
  const saved = await writeFavStorageKey(HALL_OF_FAME_EXPORT_ACTION_KEY, hofExportActionMode);
  if (!saved && typeof window.__qtvShowToast === "function") {
    window.__qtvShowToast("殿堂入りの出力設定の保存に失敗しました。");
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

  toggleBtn.textContent = "🏆";
  toggleBtn.classList.toggle("has-items", count > 0);
  toggleBtn.title = count > 0 ? `殿堂入り（${count}件）` : "殿堂入り";
  toggleBtn.setAttribute("aria-label", count > 0 ? `殿堂入り（${count}件）` : "殿堂入り");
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
    const bulkImportBackdrop = document.getElementById("bulkImportBackdrop");
    if (bulkImportBackdrop) {
      bulkImportBackdrop.classList.remove("is-open");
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
    "- 「メモ」のテキストでは、==強調== このように記述することで文字をハイライト表示させることができる",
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
  const backdropEl = document.getElementById("bulkImportBackdrop");
  const sectionEl = document.getElementById("bulkImportSection");
  const closeBtn = document.getElementById("closeBulkImportBtn");
  const textarea = document.getElementById("bulkImportTextarea");
  const commonTagSelect = document.getElementById("bulkImportCommonTagSelect");
  const commonSubTagSelect = document.getElementById("bulkImportCommonSubTagSelect");
  const submitBtn = document.getElementById("bulkImportSubmitBtn");
  const clearBtn = document.getElementById("bulkImportClearBtn");

  if (!toggleBtn || !backdropEl || !sectionEl || !textarea || !submitBtn || !clearBtn) return;

  const closeBulkImportModal = () => {
    backdropEl.classList.remove("is-open");
    document.body.style.overflow = "";
  };

  const openBulkImportModal = async () => {
    const hofBackdrop = document.getElementById("hallOfFameBackdrop");
    if (hofBackdrop) {
      hofBackdrop.classList.remove("is-open");
    }
    backdropEl.classList.add("is-open");
    document.body.style.overflow = "hidden";
    await syncBulkImportCommonTagOptions(await getCustomTags());
    textarea.focus();
  };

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

  toggleBtn.addEventListener("click", () => {
    if (backdropEl.classList.contains("is-open")) {
      closeBulkImportModal();
    } else {
      void openBulkImportModal();
    }
  });

  if (closeBtn) {
    closeBtn.addEventListener("click", closeBulkImportModal);
  }
  backdropEl.addEventListener("click", (event) => {
    if (event.target === backdropEl) {
      closeBulkImportModal();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && backdropEl.classList.contains("is-open")) {
      closeBulkImportModal();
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
      closeBulkImportModal();
      notify(`${totalCount}件を登録しました（新規${addedCount}件 / 更新${updatedCount}件）`);
    } finally {
      submitBtn.disabled = false;
    }
  });
}

const favThemeToggleBtn = document.getElementById("themeToggleBtn");

function applyFavoritesTheme(theme) {
  QtvCommon.applyTheme(theme, {
    toggleBtn: favThemeToggleBtn,
    updateThemeMeta: true,
    onApplied: () => {
      const dailyBadge = document.getElementById("dailyAddedBadge");
      if (dailyBadge) syncDailyBadgeStyle(dailyBadge, currentTodayCount);
    }
  });
}

function formatTrashRemainingText(deletedAt) {
  const remainingMs = TRASH_RETENTION_MS - (Date.now() - Number(deletedAt || 0));
  if (remainingMs <= 0) return "まもなく自動削除";
  const remainingHours = Math.ceil(remainingMs / (60 * 60 * 1000));
  if (remainingHours >= 24) {
    return `あと${Math.ceil(remainingHours / 24)}日で自動削除`;
  }
  return `あと${remainingHours}時間で自動削除`;
}

function initTrashUI() {
  const openBtn = document.getElementById("openTrashBtn");
  const backdrop = document.getElementById("trashModalBackdrop");
  const closeBtn = document.getElementById("closeTrashModalBtn");
  const emptyBtn = document.getElementById("emptyTrashBtn");
  const emptyMsg = document.getElementById("trashEmptyMsg");
  const listEl = document.getElementById("trashList");
  const settingsBackdrop = document.getElementById("reviewSettingsBackdrop");

  async function updateTrashBadge() {
    if (typeof getTrashItems !== "function") return [];
    const items = await getTrashItems();
    if (emptyBtn) emptyBtn.disabled = items.length === 0;
    return items;
  }

  window.__qtvUpdateTrashBadge = () => {
    void updateTrashBadge();
  };

  async function renderTrashList() {
    if (!listEl || typeof getTrashItems !== "function") return;
    const items = await updateTrashBadge();
    listEl.innerHTML = "";
    if (emptyMsg) {
      emptyMsg.style.display = items.length === 0 ? "block" : "none";
    }
    if (items.length === 0) return;

    items.forEach((item) => {
      const { enText, jaText } = typeof getItemEnJa === "function"
        ? getItemEnJa(item)
        : { enText: item.originalText || "", jaText: item.translatedText || "" };

      const card = document.createElement("div");
      card.className = "trash-item-card";

      const enEl = document.createElement("div");
      enEl.className = "trash-item-en";
      enEl.textContent = enText;

      const jaEl = document.createElement("div");
      jaEl.className = "trash-item-ja";
      jaEl.textContent = jaText;

      const footer = document.createElement("div");
      footer.className = "trash-item-footer";

      const expireEl = document.createElement("span");
      expireEl.className = "trash-item-expire";
      expireEl.textContent = formatTrashRemainingText(item.deletedAt);

      const actions = document.createElement("div");
      actions.className = "trash-item-actions";

      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "trash-restore-btn";
      restoreBtn.textContent = "復元";
      restoreBtn.addEventListener("click", async () => {
        const res = await restoreTrashItem(item.id);
        if (res && res.ok) {
          if (typeof window.__qtvRefreshList === "function") {
            await window.__qtvRefreshList();
          } else if (typeof window.__qtvRenderList === "function") {
            window.__qtvRenderList();
          }
          await renderTrashList();
          showToast("お気に入りに復元しました。");
        } else {
          showToast("復元に失敗しました。");
        }
      });

      const permanentDeleteBtn = document.createElement("button");
      permanentDeleteBtn.type = "button";
      permanentDeleteBtn.className = "btn-danger";
      permanentDeleteBtn.textContent = "完全削除";
      permanentDeleteBtn.addEventListener("click", async () => {
        const label = enText || jaText || "この項目";
        const confirmed = window.confirm(
          `「${label}」を完全に削除しますか？この操作は元に戻せません。`
        );
        if (!confirmed) return;
        const ok = await deleteTrashItemPermanently(item.id);
        if (ok) {
          await renderTrashList();
          showToast("完全に削除しました。");
        } else {
          showToast("完全削除に失敗しました。");
        }
      });

      actions.append(restoreBtn, permanentDeleteBtn);
      footer.append(expireEl, actions);
      card.append(enEl, jaEl, footer);
      listEl.appendChild(card);
    });
  }

  function openTrashModal() {
    if (settingsBackdrop) settingsBackdrop.classList.remove("is-open");
    if (backdrop) {
      backdrop.classList.add("is-open");
      void renderTrashList();
      closeBtn?.focus();
    }
  }

  function closeTrashModal() {
    if (backdrop) backdrop.classList.remove("is-open");
  }

  openBtn?.addEventListener("click", openTrashModal);
  closeBtn?.addEventListener("click", closeTrashModal);
  backdrop?.addEventListener("click", (event) => {
    if (event.target === backdrop) closeTrashModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && backdrop?.classList.contains("is-open")) {
      event.preventDefault();
      closeTrashModal();
    }
  });
  emptyBtn?.addEventListener("click", async () => {
    const items = await getTrashItems();
    if (items.length === 0) return;
    const confirmed = window.confirm(
      `ゴミ箱内の ${items.length} 件をすべて完全に削除しますか？この操作は元に戻せません。`
    );
    if (!confirmed) return;
    const ok = await emptyTrash();
    if (ok) {
      await renderTrashList();
      showToast("ゴミ箱を空にしました。");
    } else {
      showToast("ゴミ箱の削除に失敗しました。");
    }
  });

  void updateTrashBadge();
}

if (document.getElementById("favoritesList")) {
  QtvCommon.initThemeSync({
    toggleBtn: favThemeToggleBtn,
    updateThemeMeta: true,
    onApplied: () => {
      const dailyBadge = document.getElementById("dailyAddedBadge");
      if (dailyBadge) syncDailyBadgeStyle(dailyBadge, currentTodayCount);
    }
  });
  QtvCommon.onStorageChanged((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes.qtvFavorites || changes.qtvHallOfFame) {
      updateListDailyCountBadge();
    }
    if (changes.qtvTrash && typeof window.__qtvUpdateTrashBadge === "function") {
      window.__qtvUpdateTrashBadge();
    }
  });

  updateListDailyCountBadge();
  initHallOfFameUI();
  initBulkImportUI();
  initFavoritesSettingsMenu();
  initTrashUI();
}
