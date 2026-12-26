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

const toggleDeleteBtn = document.querySelector("#toggle-delete-lecture");
const deletePanel = document.querySelector("#lecture-delete-panel");
const cancelDeleteBtn = document.querySelector("#cancel-delete-lecture");
const confirmDeleteBtn = document.querySelector("#confirm-delete-lecture");
const deleteStatus = document.querySelector("#delete-lecture-status");

let activeBlobUrls = [];
let activeAudioObjectUrl = null;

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

async function initRawAudioSection(session, apiBase = API_BASE, authToken = api.token || localStorage.getItem("kognitpod_token")) {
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

  const headers = authToken ? { Authorization: `Bearer ${authToken}` } : {};
  const audioUrl = new URL(session.raw_audio_url, apiBase).toString();

  let res;
  try {
    res = await fetch(audioUrl, { headers });
  } catch (err) {
    console.warn("Audio fetch failed:", err);
    if (statusEl) statusEl.textContent = "Could not load audio";
    return;
  }

  if (!res.ok) {
    if (statusEl) statusEl.textContent = "Could not load audio";
    return;
  }

  const rawBlob = await res.blob();
  const mime = session.raw_audio_mime || rawBlob.type || "audio/wav";
  const blob = rawBlob.type === mime ? rawBlob : new Blob([rawBlob], { type: mime });
  bindAudioBlob(blob, filename);

  // 3. Persist locally and confirm back to Neon
  try {
    await saveLocalAudio(session.id, blob, mime);
    await fetch(`${apiBase}/api/v1/sessions/${encodeURIComponent(session.id)}/audio-saved`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        bytes: blob.size,
        mime,
        storage_kind: "indexeddb",
      }),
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
  const token = localStorage.getItem("kognitpod_token");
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

function resetDeletePanel() {
  if (deletePanel) deletePanel.hidden = true;
  if (deleteStatus) deleteStatus.textContent = "";
  if (confirmDeleteBtn) confirmDeleteBtn.disabled = false;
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

// --- Share sheet only (unchanged elsewhere) ---
const shareCopyBtn = shareDialog?.querySelector("#copy-share-link");
const shareStopBtn = shareDialog?.querySelector("#stop-sharing");
const shareOpenLink = shareDialog?.querySelector('a[href="shared-view.html"]');
const shareReadOnlyInput = shareDialog?.querySelector("#share-read-only");
const sharePhotosInput = shareDialog?.querySelector("#share-photos");

let activeShareToken = null;
let activeShareUrl = null;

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
function syncShareOpenHref() {
  if (!shareOpenLink) return;
  if (activeShareToken && typeof api.shareViewUrl === "function") {
    shareOpenLink.href = api.shareViewUrl(activeShareToken);
    shareOpenLink.target = "_blank";
    shareOpenLink.rel = "noopener noreferrer";
  } else {
    shareOpenLink.href = sessionId
      ? `shared-view.html?id=${encodeURIComponent(sessionId)}`
      : "shared-view.html";
    shareOpenLink.removeAttribute("target");
    shareOpenLink.removeAttribute("rel");
  }
}

shareButton?.addEventListener("click", () => {
  shareButton.setAttribute("aria-expanded", "true");
  syncShareOpenHref();
  setShareFeedback(
    activeShareUrl
      ? "Share link is active."
      : "Lecture sharing is not configured. No public link has been created."
  );
  resetDeletePanel();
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
    const res = await api.sessions.share(sessionId, includeImages);
    const token = res?.token ?? res?.share_token ?? res?.data?.token ?? null;
    const shareUrl =
      res?.share_url ||
      res?.url ||
      (token && typeof api.shareViewUrl === "function" ? api.shareViewUrl(token) : null);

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
  resetDeletePanel();
});
// --- End share sheet ---