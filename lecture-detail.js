import { api, ApiError } from "./src/api/client.js";
import { isAccountMode } from "./src/api/screen-mode.js";

const API_BASE = "https://kognitpod.onrender.com";

const lectureParams = new URLSearchParams(window.location.search);
const sessionId = lectureParams.get("id");
const origin = lectureParams.get("from");
const backTarget = origin === "today" ? "today.html" : origin === "tasks" ? "tasks.html" : "lectures.html";
const backLinks = [document.querySelector("#lecture-back"), document.querySelector(".lecture-bottom-back")].filter(Boolean);
const shareButton = document.querySelector("#share-lecture");
const tabs = [...document.querySelectorAll(".lecture-detail-tabs a")];
const tabsNav = document.querySelector(".lecture-detail-tabs");
const boardDialog = document.querySelector("#board-image-dialog");
const shareDialog = document.querySelector("#lecture-share-sheet");
const shareStatus = document.querySelector("#share-sheet-status");

let activeBlobUrls = [];
let activeAudioObjectUrl = null;
let currentSession = null;
let currentConceptBlocks = [];

function revokeBlobUrls() {
  for (const url of activeBlobUrls) URL.revokeObjectURL(url);
  activeBlobUrls = [];
  if (activeAudioObjectUrl) {
    URL.revokeObjectURL(activeAudioObjectUrl);
    activeAudioObjectUrl = null;
  }
}

window.addEventListener("pagehide", revokeBlobUrls);

const AUDIO_DB_NAME = "kognitpod_audio_db";
const AUDIO_STORE = "recordings";

function openAudioDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(AUDIO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE, { keyPath: "sessionId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getLocalAudio(id) {
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, "readonly");
    const req = tx.objectStore(AUDIO_STORE).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function saveLocalAudio(id, blob, mime) {
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, "readwrite");
    tx.objectStore(AUDIO_STORE).put({
      sessionId: id,
      blob,
      mime: mime || blob.type || "audio/wav",
      savedAt: Date.now(),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteLocalAudio(id) {
  if (!id) return;
  const db = await openAudioDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, "readwrite");
    tx.objectStore(AUDIO_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function bindAudioBlob(blob, filename) {
  const player = document.getElementById("raw-audio-player");
  const dl = document.getElementById("raw-audio-download");
  if (!player) return;

  if (activeAudioObjectUrl) {
    URL.revokeObjectURL(activeAudioObjectUrl);
  }
  activeAudioObjectUrl = URL.createObjectURL(blob);
  player.src = activeAudioObjectUrl;

  if (dl) {
    dl.href = activeAudioObjectUrl;
    dl.download = filename;
    dl.hidden = false;
  }
}

async function initRawAudioSection(session) {
  const section = document.getElementById("raw-audio-section");
  const statusEl = document.getElementById("raw-audio-status");
  if (!section || !session?.id) return;

  const filename = `${(session.title || session.id).replace(/[^a-z0-9-_]+/gi, "_")}.wav`;

  // 1. Check device storage (IndexedDB) first
  try {
    const cached = await getLocalAudio(session.id);
    if (cached?.blob) {
      bindAudioBlob(cached.blob, filename);
      if (statusEl) statusEl.textContent = "Saved on device";
      return;
    }
  } catch (err) {
    console.warn("IndexedDB read failed, falling back to backend:", err);
  }

  // 2. Otherwise fetch from backend if stitched WAV is ready
  if (!session.raw_audio_ready || !session.raw_audio_url) {
    if (statusEl) {
      statusEl.textContent =
        session.status === "processing" ? "Stitching audio…" : "Audio unavailable";
    }
    return;
  }

  if (statusEl) statusEl.textContent = "Syncing audio to device…";

  let rawBlob;
  try {
    rawBlob = await api.sessions.audioBlob(session.id, session.raw_audio_url);
  } catch (err) {
    console.warn("Audio fetch failed:", err);
    if (statusEl) statusEl.textContent = "Could not load audio";
    return;
  }

  const mime = session.raw_audio_mime || rawBlob.type || "audio/wav";
  const blob = rawBlob.type === mime ? rawBlob : new Blob([rawBlob], { type: mime });
  bindAudioBlob(blob, filename);

  // 3. Persist locally and confirm back to Neon via kognitpod-api.js
  try {
    await saveLocalAudio(session.id, blob, mime);
    await api.sessions.markAudioSaved(session.id, {
      bytes: blob.size,
      mime,
      storage_kind: "indexeddb",
    });
    if (statusEl) statusEl.textContent = "Saved on device";
  } catch (err) {
    console.warn("Failed to persist audio in IndexedDB:", err);
    if (statusEl) statusEl.textContent = "Playing from server";
  }
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDuration(seconds) {
  if (!seconds) return "0 min";
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} min`;
}

function formatTimestamp(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

function renderPoints(points) {
  const keyPointsList = document.querySelector("#key-points-list");
  if (!keyPointsList) return;

  if (!Array.isArray(points) || !points.length) {
    keyPointsList.innerHTML = "<li>No key points available.</li>";
    return;
  }

  keyPointsList.replaceChildren(
    ...points.map((point) => {
      const item = document.createElement("li");
      item.textContent = String(point ?? "");
      return item;
    })
  );
}

function wireNotebookPhotoUploads() {
  const buttons = document.querySelectorAll(".js-add-notebook-photo");
  buttons.forEach((btn) => {
    if (btn.dataset.wired === "true") return;
    btn.dataset.wired = "true";

    const blockId = btn.dataset.conceptBlockId;
    const input = document.querySelector(
      `.js-notebook-photo-input[data-concept-block-id="${CSS.escape(blockId || "")}"]`
    );
    const status = btn.parentElement?.querySelector(".js-photo-status");
    if (!input) return;

    btn.addEventListener("click", () => input.click());
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file || !sessionId) return;

      btn.disabled = true;
      if (status) status.textContent = "Uploading…";

      try {
        await api.sessions.uploadPhoto(sessionId, file, "notes", {
          concept_block_id: blockId || undefined,
          captured_at: new Date().toISOString(),
        });
        if (status) status.textContent = "Photo attached";
      } catch (err) {
        if (status) status.textContent = err?.message || "Upload failed";
      } finally {
        btn.disabled = false;
        input.value = "";
      }
    });
  });
}

function renderConcepts(blocks) {
  const target = document.querySelector("#concepts-list") || document.querySelector("#concepts");
  if (!target) return;

  if (target.id === "concepts-list") {
    target.innerHTML = "";
  } else {
    target.querySelectorAll(".concept-card, .lecture-empty-state").forEach((el) => el.remove());
  }

  if (!Array.isArray(blocks) || !blocks.length) {
    const empty = document.createElement("div");
    empty.className = "lecture-empty-state";
    empty.textContent = "No concept blocks generated for this lecture yet.";
    target.appendChild(empty);
    return;
  }

  blocks.forEach((block, i) => {
    const card = document.createElement("article");
    card.className = "concept-card app-card";

    const num = String(i + 1).padStart(2, "0");
    const blockId = block.id ?? block.concept_block_id ?? num;
    const sources = Array.isArray(block.sources) && block.sources.length ? block.sources.join(", ") : "audio";
    const formulasHtml =
      Array.isArray(block.formulas) && block.formulas.length
        ? `<div class="concept-formulas">${block.formulas.map((f) => `<pre><code>${escapeHtml(f)}</code></pre>`).join("")}</div>`
        : "";

    card.innerHTML = `
      <div class="concept-card-top">
        <span class="concept-index">${num}</span>
        <span class="verify-badge">${block.stressed ? "Stressed" : "From audio"}</span>
      </div>
      <h3>${escapeHtml(block.title || "Concept")}</h3>
      <p>${escapeHtml(block.explanation || "")}</p>
      ${formulasHtml}
      <p class="concept-source">Source: ${escapeHtml(sources)}</p>
      <div class="concept-actions">
        <button type="button" class="app-button-secondary js-add-notebook-photo" data-concept-block-id="${escapeHtml(blockId)}">
          Add notebook photo
        </button>
        <input type="file" accept="image/*" capture="environment" class="js-notebook-photo-input" data-concept-block-id="${escapeHtml(blockId)}" hidden />
        <span class="js-photo-status" aria-live="polite"></span>
      </div>
    `;
    target.appendChild(card);
  });

  wireNotebookPhotoUploads();
}

function renderDoubts(doubts) {
  const section = document.querySelector("#doubts");
  if (!section) return;

  section.querySelectorAll(".lecture-empty-state, .uncertainty-card, .doubts-list").forEach((el) => el.remove());

  if (!Array.isArray(doubts) || !doubts.length) {
    const empty = document.createElement("div");
    empty.className = "lecture-empty-state";
    empty.textContent = "No student doubts recorded for this lecture.";
    section.appendChild(empty);
    return;
  }

  doubts.forEach((d) => {
    const card = document.createElement("article");
    card.className = "uncertainty-card";
    const badge = d?.source === "whisper" ? "Whispered doubt" : "Doubt";
    const question = typeof d === "string" ? d : d?.question || "";
    const answer = typeof d === "object" && d?.answer ? d.answer : "";
    card.innerHTML = `
      <h3>${badge}${d?.covered ? " · Covered" : ""}</h3>
      <p>${escapeHtml(question)}</p>
      ${answer ? `<p><strong>Answer:</strong> ${escapeHtml(answer)}</p>` : ""}
    `;
    section.appendChild(card);
  });
}

function renderFlags(flags) {
  const section = document.querySelector("#check-this");
  if (!section) return;

  section.querySelectorAll(".uncertainty-card, .lecture-empty-state").forEach((el) => el.remove());

  if (!Array.isArray(flags) || !flags.length) {
    const empty = document.createElement("div");
    empty.className = "lecture-empty-state";
    empty.textContent = "No transcription flags reported.";
    section.appendChild(empty);
    return;
  }

  flags.forEach((f) => {
    const card = document.createElement("article");
    card.className = "uncertainty-card";
    card.innerHTML = `
      <h3>${escapeHtml(f.issue || "Verify transcript")} (${escapeHtml(f.confidence || "check")})</h3>
      <p><strong>Heard:</strong> "${escapeHtml(f.quote || "")}"</p>
      ${f.suggestion ? `<p><strong>Suggestion:</strong> ${escapeHtml(f.suggestion)}</p>` : ""}
    `;
    section.appendChild(card);
  });
}

function renderTranscript(transcriptData) {
  const section = document.querySelector("#transcript");
  const summaryEl = document.querySelector("#transcript-heading");
  const bodyEl = document.querySelector("#transcript-body");
  const details = section?.querySelector("details");
  if (!details) return;

  if (typeof transcriptData === "string") {
    if (!transcriptData.trim()) {
      if (summaryEl) summaryEl.textContent = "Transcript · unavailable";
      if (bodyEl) bodyEl.textContent = "No transcript available for this lecture.";
      return;
    }
    if (summaryEl) summaryEl.textContent = "Transcript";
    if (bodyEl) bodyEl.textContent = transcriptData;
    return;
  }

  const chunks = Array.isArray(transcriptData?.chunks) ? transcriptData.chunks : [];
  if (!chunks.length && !transcriptData?.text) {
    if (summaryEl) summaryEl.textContent = "Transcript · unavailable";
    if (bodyEl) bodyEl.textContent = "No transcript available for this lecture.";
    return;
  }

  if (summaryEl) {
    summaryEl.textContent = chunks.length
      ? `Transcript · ${chunks.length} audio track${chunks.length === 1 ? "" : "s"}`
      : "Transcript";
  }

  if (bodyEl) bodyEl.remove();
  details.querySelectorAll(".transcript-chunks").forEach((el) => el.remove());

  const container = document.createElement("div");
  container.className = "transcript-chunks";

  if (!chunks.length && transcriptData?.text) {
    const p = document.createElement("p");
    p.textContent = transcriptData.text;
    container.appendChild(p);
  } else {
    chunks.forEach((chunk, idx) => {
      const label = idx === 0 ? "Teacher mic" : idx === 1 ? "Student whisper mic" : `Track ${idx + 1}`;
      const block = document.createElement("div");
      block.style.marginTop = "1rem";

      const heading = document.createElement("h4");
      heading.textContent = label;
      block.appendChild(heading);

      const segments = Array.isArray(chunk.segments) ? chunk.segments : [];
      if (segments.length) {
        const list = document.createElement("ul");
        list.style.listStyle = "none";
        list.style.paddingLeft = "0";
        segments.forEach((seg) => {
          const li = document.createElement("li");
          li.style.marginBottom = "0.4rem";
          li.textContent = `[${formatTimestamp(seg.start)}–${formatTimestamp(Math.max(seg.start, seg.end))}] ${seg.text}`;
          list.appendChild(li);
        });
        block.appendChild(list);
      } else if (chunk.text) {
        const p = document.createElement("p");
        p.textContent = chunk.text;
        block.appendChild(p);
      }

      container.appendChild(block);
    });
  }

  details.appendChild(container);
}

function setBoardVisibility(show) {
  const boardSection = document.querySelector("#board-capture");
  const boardTab = document.querySelector('.lecture-detail-tabs a[href="#board-capture"]');
  const layout = document.querySelector(".lecture-detail-layout");
  const openBtn = document.querySelector("#open-board-image");
  const caption = document.querySelector(".board-caption");
  const unavailable = document.querySelector("#board-unavailable");

  if (boardSection) boardSection.hidden = !show;
  if (boardTab) boardTab.hidden = !show;
  if (layout) layout.classList.toggle("has-board-capture", show);

  if (openBtn) openBtn.hidden = !show;
  if (caption) caption.hidden = !show;
  if (unavailable) unavailable.hidden = true;
}

function setBoardUnavailable() {
  const previewImg = document.querySelector("#open-board-image img");
  const dialogImg = boardDialog?.querySelector("img");
  if (previewImg) previewImg.removeAttribute("src");
  if (dialogImg) dialogImg.removeAttribute("src");
  setBoardVisibility(false);
}

async function fetchNoteFallback(id) {
  const token = api.token || localStorage.getItem("kognitpod_token");
  if (!token) return null;

  const res = await fetch(`${API_BASE}/api/v1/sessions/${encodeURIComponent(id)}/note`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;

  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function loadBoardPhoto(id, snapId) {
  try {
    const blob = await api.sessions.photoBlob(id, snapId);
    const url = URL.createObjectURL(blob);
    activeBlobUrls.push(url);

    const previewImg = document.querySelector("#open-board-image img");
    const dialogImg = boardDialog?.querySelector("img");
    if (previewImg && !previewImg.getAttribute("src")) previewImg.src = url;
    if (dialogImg && !dialogImg.getAttribute("src")) dialogImg.src = url;

    setBoardVisibility(true);
    return true;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return false;
    return false;
  }
}

backLinks.forEach((link) => {
  link.href = backTarget;
});

function updateActiveTab(scrollToSection = false) {
  const activeHash = window.location.hash || "#overview";

  tabs.forEach((tab) => {
    const isActive = tab.hash === activeHash;
    if (isActive) {
      tab.setAttribute("aria-current", "location");
      if (tabsNav) {
        const left = tab.offsetLeft - tabsNav.clientWidth / 2 + tab.clientWidth / 2;
        tabsNav.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
      }
    } else {
      tab.removeAttribute("aria-current");
    }
  });

  if (scrollToSection) {
    const target = document.querySelector(activeHash);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
}

tabs.forEach((tab) => {
  tab.addEventListener("click", (event) => {
    event.preventDefault();
    history.pushState(null, "", tab.hash);
    updateActiveTab(true);
  });
});

window.addEventListener("hashchange", () => updateActiveTab(true));
updateActiveTab(false);

// --- Board modal ---
document.querySelector("#open-board-image")?.addEventListener("click", () => {
  if (boardDialog?.querySelector("img")?.getAttribute("src")) {
    boardDialog.showModal();
  }
});

document.querySelector("#close-board-image")?.addEventListener("click", () => {
  boardDialog?.close();
});

// --- Share sheet ---
const shareCopyBtn = shareDialog?.querySelector("#copy-share-link");
const shareStopBtn = shareDialog?.querySelector("#stop-sharing");
const shareOpenLink = shareDialog?.querySelector('a[href="shared-view.html"]');
const shareReadOnlyInput = shareDialog?.querySelector("#share-read-only");
const sharePhotosInput = shareDialog?.querySelector("#share-photos");
const shareScopeSelect = shareDialog?.querySelector("#share-scope");
const shareConceptRow = shareDialog?.querySelector("#share-concept-row");
const shareConceptSelect = shareDialog?.querySelector("#share-concept-select");

let activeShareToken = null;
let activeShareUrl = null;

function populateShareConceptOptions(blocks) {
  currentConceptBlocks = Array.isArray(blocks) ? blocks : [];
  if (!shareConceptSelect) return;

  shareConceptSelect.innerHTML = "";
  currentConceptBlocks.forEach((block, idx) => {
    const opt = document.createElement("option");
    const id = String(block.id ?? block.concept_block_id ?? idx + 1);
    opt.value = id;
    opt.dataset.index = String(idx);
    opt.textContent = `${String(idx + 1).padStart(2, "0")} · ${block.title || "Concept"}`;
    shareConceptSelect.appendChild(opt);
  });
}

function getShareSelection() {
  const scope = shareScopeSelect?.value === "concept" ? "concept" : "lecture";
  const conceptId = scope === "concept" ? shareConceptSelect?.value || "" : "";
  const selectedOpt = shareConceptSelect?.selectedOptions?.[0];
  const conceptIndex = scope === "concept" ? selectedOpt?.dataset.index ?? "" : "";
  return { scope, conceptId, conceptIndex };
}

function buildSharedViewUrl(baseHref) {
  const { scope, conceptId, conceptIndex } = getShareSelection();
  const url = new URL(baseHref, window.location.href);
  if (sessionId) url.searchParams.set("id", sessionId);
  url.searchParams.set("scope", scope);
  if (scope === "concept") {
    if (conceptId) url.searchParams.set("concept", conceptId);
    if (conceptIndex !== "") url.searchParams.set("concept_index", conceptIndex);
  } else {
    url.searchParams.delete("concept");
    url.searchParams.delete("concept_index");
  }
  return url.toString();
}

function syncShareOpenHref() {
  if (!shareOpenLink) return;
  const rawHref =
    activeShareToken && typeof api.shareViewUrl === "function"
      ? api.shareViewUrl(activeShareToken)
      : "shared-view.html";
  shareOpenLink.href = buildSharedViewUrl(rawHref);
  if (activeShareToken && typeof api.shareViewUrl === "function") {
    shareOpenLink.target = "_blank";
    shareOpenLink.rel = "noopener noreferrer";
  } else {
    shareOpenLink.removeAttribute("target");
    shareOpenLink.removeAttribute("rel");
  }
}

function syncShareScopeUi() {
  const isConcept = shareScopeSelect?.value === "concept" && currentConceptBlocks.length > 0;
  if (shareConceptRow) shareConceptRow.hidden = !isConcept;
  syncShareOpenHref();
}

shareScopeSelect?.addEventListener("change", syncShareScopeUi);
shareConceptSelect?.addEventListener("change", syncShareOpenHref);

function setShareFeedback(message) {
  if (shareStatus) shareStatus.textContent = message;
}

async function copyTextWithFallback(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const input = document.createElement("textarea");
    input.value = text;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    const ok = document.execCommand("copy");
    input.remove();
    return ok;
  }
}

shareButton?.addEventListener("click", () => {
  shareButton.setAttribute("aria-expanded", "true");
  syncShareScopeUi();
  setShareFeedback(
    activeShareUrl
      ? "Share link is active."
      : "Lecture sharing is not configured. No public link has been created."
  );
  shareDialog?.showModal();
});

document.querySelector("#close-share-sheet")?.addEventListener("click", () => {
  shareDialog?.close();
  shareButton?.setAttribute("aria-expanded", "false");
});

shareCopyBtn?.addEventListener("click", async () => {
  if (!sessionId) {
    setShareFeedback("No lecture ID found to share.");
    return;
  }
  shareCopyBtn.disabled = true;
  setShareFeedback("Creating share link…");

  try {
    const includeImages = Boolean(sharePhotosInput?.checked);
    const { scope, conceptId } = getShareSelection();
    const res = await api.sessions.share(sessionId, includeImages, {
      scope,
      concept_id: conceptId || undefined,
    });
    const token = res?.token ?? res?.share_token ?? res?.data?.token ?? null;
    const baseUrl =
      res?.share_url ||
      res?.url ||
      (token && typeof api.shareViewUrl === "function" ? api.shareViewUrl(token) : null);
    const shareUrl = baseUrl ? buildSharedViewUrl(baseUrl) : null;

    activeShareToken = token;
    activeShareUrl = shareUrl;
    syncShareOpenHref();

    if (!shareUrl) {
      setShareFeedback("Share created, but no link URL was returned.");
      return;
    }

    const copied = await copyTextWithFallback(shareUrl);
    setShareFeedback(copied ? "Share link copied." : `Share link: ${shareUrl}`);
  } catch (err) {
    setShareFeedback(err?.message || "Could not create share link.");
  } finally {
    shareCopyBtn.disabled = false;
  }
});

shareStopBtn?.addEventListener("click", async () => {
  if (!sessionId) return;
  shareStopBtn.disabled = true;
  setShareFeedback("Stopping share…");

  try {
    await api.sessions.unshare(sessionId);
    activeShareToken = null;
    activeShareUrl = null;
    if (shareReadOnlyInput) shareReadOnlyInput.checked = false;
    if (sharePhotosInput) sharePhotosInput.checked = false;
    syncShareOpenHref();
    setShareFeedback("Sharing stopped. No public link is active.");
  } catch (err) {
    setShareFeedback(err?.message || "Could not stop sharing.");
  } finally {
    shareStopBtn.disabled = false;
  }
});

shareDialog?.addEventListener("close", () => {
  shareButton?.setAttribute("aria-expanded", "false");
});

// --- Whole-lecture Vault sheet ("Treasure Lock") ---
const vaultTriggerBtn = document.querySelector("#vault-lecture-trigger");
const vaultDialog = document.querySelector("#lecture-vault-sheet");
const vaultCloseBtn = document.querySelector("#close-vault-sheet");
const vaultStatus = document.querySelector("#vault-sheet-status");
const archiveLectureBtn = document.querySelector("#archive-lecture-btn");
const vaultMore = document.querySelector("#lecture-vault-more");
const confirmDeleteInput = document.querySelector("#confirm-lecture-delete-input");
const confirmLectureDeleteBtn = document.querySelector("#confirm-lecture-delete");

function resetVaultDialog() {
  if (vaultMore) vaultMore.open = false;
  if (confirmDeleteInput) confirmDeleteInput.value = "";
  if (confirmLectureDeleteBtn) confirmLectureDeleteBtn.disabled = true;
  if (archiveLectureBtn) archiveLectureBtn.disabled = false;
  if (vaultStatus) {
    vaultStatus.textContent = "Move this lecture out of your daily feed without losing your notes.";
  }
}

vaultTriggerBtn?.addEventListener("click", () => {
  resetVaultDialog();
  vaultTriggerBtn.setAttribute("aria-expanded", "true");
  vaultDialog?.showModal();
});

vaultCloseBtn?.addEventListener("click", () => vaultDialog?.close());

vaultDialog?.addEventListener("close", () => {
  vaultTriggerBtn?.setAttribute("aria-expanded", "false");
  resetVaultDialog();
});

confirmDeleteInput?.addEventListener("input", () => {
  if (!confirmLectureDeleteBtn) return;
  confirmLectureDeleteBtn.disabled = confirmDeleteInput.value.trim() !== "DELETE";
});

archiveLectureBtn?.addEventListener("click", async () => {
  const targetId = currentSession?.id || sessionId;
  if (!targetId) return;

  archiveLectureBtn.disabled = true;
  if (vaultStatus) vaultStatus.textContent = "Moving lecture to Vault…";

  try {
    if (typeof api.sessions?.archive === "function") {
      await api.sessions.archive(targetId);
    } else {
      throw new Error("Archive endpoint is not configured yet. Use More → Delete for permanent removal.");
    }
    vaultDialog?.close();
    window.location.href = backTarget;
  } catch (err) {
    if (vaultStatus) vaultStatus.textContent = err?.message || "Could not move lecture to Vault.";
    archiveLectureBtn.disabled = false;
  }
});

confirmLectureDeleteBtn?.addEventListener("click", async () => {
  const targetId = currentSession?.id || sessionId;
  if (!targetId) return;

  confirmLectureDeleteBtn.disabled = true;
  if (vaultStatus) vaultStatus.textContent = "Deleting lecture permanently…";

  try {
    const deleteFn = api.sessions?.remove ?? api.sessions?.delete;
    if (typeof deleteFn !== "function") {
      throw new Error("Delete API is not available.");
    }
    await deleteFn.call(api.sessions, targetId);

    try {
      await deleteLocalAudio(targetId);
    } catch (dbErr) {
      console.warn("IndexedDB cleanup skipped:", dbErr);
    }

    revokeBlobUrls();
    vaultDialog?.close();
    window.location.href = backTarget;
  } catch (err) {
    if (vaultStatus) vaultStatus.textContent = err?.message || "Could not delete lecture.";
    confirmLectureDeleteBtn.disabled = confirmDeleteInput?.value.trim() !== "DELETE";
  }
});

// --- Shared Item Detail Sheet ---
const itemSheet = document.querySelector("#item-detail-sheet");
const itemBadge = document.querySelector("#item-sheet-badge");
const itemTitle = document.querySelector("#item-sheet-title");
const itemMeta = document.querySelector("#item-sheet-meta");
const itemForm = document.querySelector("#item-sheet-form");
const itemLabelInput = document.querySelector("#item-sheet-label");
const itemNotesInput = document.querySelector("#item-sheet-notes");
const itemSaveBtn = document.querySelector("#save-item-sheet");
const itemStatus = document.querySelector("#item-sheet-status");
const itemMore = document.querySelector("#item-sheet-more");
const revealDeleteBtn = document.querySelector("#reveal-item-delete");
const deleteConfirmBox = document.querySelector("#item-delete-confirm");
const deleteImpactEl = document.querySelector("#item-delete-impact");
const rebuildToggle = document.querySelector("#item-rebuild-toggle");
const cancelItemDeleteBtn = document.querySelector("#cancel-item-delete");
const confirmItemDeleteBtn = document.querySelector("#confirm-item-delete");

let activeSheetItem = null;

function openItemSheet(payload) {
  if (!itemSheet || !payload) return;
  activeSheetItem = payload;

  if (itemBadge) itemBadge.textContent = payload.typeLabel || payload.type;
  if (itemTitle) itemTitle.textContent = payload.title || "Details";

  if (itemMeta) {
    const rows = Array.isArray(payload.meta) ? payload.meta : [];
    itemMeta.innerHTML = rows
      .map((r) => `<div class="meta-row"><span>${escapeHtml(r.k)}</span><strong>${escapeHtml(r.v)}</strong></div>`)
      .join("");
  }

  const editable = Boolean(payload.editable);
  if (itemForm) itemForm.hidden = !editable;
  if (editable) {
    if (itemLabelInput) itemLabelInput.value = payload.label ?? "";
    if (itemNotesInput) itemNotesInput.value = payload.notes ?? "";
  }

  if (itemStatus) itemStatus.textContent = "";
  if (itemMore) itemMore.open = false;
  if (deleteConfirmBox) deleteConfirmBox.hidden = true;
  if (rebuildToggle) rebuildToggle.checked = payload.type !== "audio";
  if (confirmItemDeleteBtn) confirmItemDeleteBtn.disabled = false;

  if (deleteImpactEl) {
    deleteImpactEl.textContent =
      payload.impactText || "This removes the item and runs cleanup.";
  }

  itemSheet.showModal();
}

document.querySelector("#close-item-sheet")?.addEventListener("click", () => itemSheet?.close());
revealDeleteBtn?.addEventListener("click", () => {
  if (deleteConfirmBox) deleteConfirmBox.hidden = false;
});
cancelItemDeleteBtn?.addEventListener("click", () => {
  if (deleteConfirmBox) deleteConfirmBox.hidden = true;
});

itemForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activeSheetItem?.onSave) return;
  itemSaveBtn.disabled = true;
  itemStatus.textContent = "Saving…";
  try {
    await activeSheetItem.onSave({
      label: itemLabelInput?.value ?? "",
      notes: itemNotesInput?.value ?? "",
    });
    itemStatus.textContent = "Saved";
  } catch (err) {
    itemStatus.textContent = err?.message || "Save failed";
  } finally {
    itemSaveBtn.disabled = false;
  }
});

confirmItemDeleteBtn?.addEventListener("click", async () => {
  if (!activeSheetItem) return;
  confirmItemDeleteBtn.disabled = true;
  const shouldRebuild = Boolean(rebuildToggle?.checked);

  const runStep = (msg) => {
    if (itemStatus) itemStatus.textContent = msg;
  };

  try {
    runStep("Removing…");
    if (typeof activeSheetItem.onDelete === "function") {
      await activeSheetItem.onDelete({ rebuild: shouldRebuild, report: runStep });
    }

    if (activeSheetItem.type === "audio" || activeSheetItem.type === "lecture") {
      const targetSessionId = currentSession?.id || sessionId;
      await deleteLocalAudio(targetSessionId);
      revokeBlobUrls();
      runStep("Cleared local audio…");
    }

    if (shouldRebuild && activeSheetItem.type !== "lecture") {
      runStep("Updating notes…");
    }

    runStep("Done");
    itemSheet?.close();

    if (activeSheetItem.type === "lecture") {
      window.location.href = backTarget;
    }
  } catch (err) {
    confirmItemDeleteBtn.disabled = false;
    runStep(err?.message || "Delete failed");
  }
});

document.querySelector(".lecture-title-block")?.addEventListener("click", () => {
  if (!currentSession) return;
  openItemSheet({
    type: "lecture",
    typeLabel: "Lecture",
    title: currentSession.title || "Lecture",
    editable: true,
    label: currentSession.title || "",
    notes: currentSession.summary || "",
    meta: [
      { k: "Status", v: currentSession.status || "ready" },
      { k: "Duration", v: formatDuration(currentSession.duration_s ?? currentSession.duration_sec) },
    ],
    impactText: "Revokes share state, clears IndexedDB audio, and deletes the lecture.",
    onDelete: async ({ report }) => {
      report("Deleting session…");
      const deleteFn = api.sessions?.remove ?? api.sessions?.delete;
      if (typeof deleteFn !== "function") {
        throw new Error("Delete API is not available.");
      }
      await deleteFn.call(api.sessions, currentSession.id);
    },
  });
});

document.querySelector("#raw-audio-section .raw-audio-header")?.addEventListener("click", () => {
  openItemSheet({
    type: "audio",
    typeLabel: "Audio",
    title: "Raw Lecture Audio",
    editable: false,
    meta: [{ k: "Storage", v: document.querySelector("#raw-audio-status")?.textContent || "Unknown" }],
    impactText: "Deletes cached WAV from IndexedDB and detaches the player.",
    onDelete: () => {
      const player = document.getElementById("raw-audio-player");
      if (player) player.removeAttribute("src");
      const statusEl = document.getElementById("raw-audio-status");
      if (statusEl) statusEl.textContent = "Removed from device";
    },
  });
});

document.querySelector("#transcript summary")?.addEventListener("click", (e) => {
  if (!e.shiftKey && !e.altKey) return;
  e.preventDefault();
  openItemSheet({
    type: "transcript",
    typeLabel: "Transcript",
    title: "Lecture Transcript",
    editable: false,
    meta: [{ k: "Section", v: document.querySelector("#transcript-heading")?.textContent || "Transcript" }],
    impactText: "Clears rendered transcript view and queues re-sync.",
    onDelete: () => renderTranscript(""),
  });
});

// --- Main session loader ---
async function loadAccountLecture() {
  if (!sessionId) {
    const titleEl = document.querySelector("#lecture-title");
    if (titleEl) titleEl.textContent = "Lecture not found";
    return;
  }

  const session = await api.sessions.get(sessionId);
  currentSession = session;

  const titleEl = document.querySelector("#lecture-title");
  if (titleEl) titleEl.textContent = session.note?.title || session.title || "Untitled lecture";

  const metaEl = document.querySelector("#lecture-meta-line");
  if (metaEl) {
    const parts = [
      session.status ? `Status: ${session.status}` : null,
      session.duration_s ? formatDuration(session.duration_s) : null,
      session.mode ? `Mode: ${session.mode}` : null,
    ].filter(Boolean);
    metaEl.textContent = parts.join(" · ");
  }

  const note = session.note || (await fetchNoteFallback(sessionId));
  populateShareConceptOptions(note?.concept_blocks);
  syncShareScopeUi();

  const summaryEl = document.querySelector("#lecture-summary-text");
  if (summaryEl) summaryEl.textContent = note?.summary || "No summary available yet.";

  renderPoints(note?.key_points);
  renderConcepts(note?.concept_blocks);
  renderDoubts(note?.doubts);
  renderFlags(note?.flags);

  try {
    const transcript = await api.sessions.transcript(sessionId);
    renderTranscript(transcript);
  } catch {
    renderTranscript(note?.transcript || "");
  }

  const snaps = Array.isArray(session.snapshots) ? session.snapshots : [];
  if (snaps.length) {
    const loaded = await loadBoardPhoto(sessionId, snaps[0].id);
    if (!loaded) setBoardUnavailable();
  } else {
    setBoardUnavailable();
  }

  await initRawAudioSection(session);
}

if (isAccountMode()) {
  loadAccountLecture().catch((err) => {
    console.error("Failed to load lecture detail:", err);
    const titleEl = document.querySelector("#lecture-title");
    if (titleEl && err?.status === 401) titleEl.textContent = "Sign in to view this lecture";
  });
}