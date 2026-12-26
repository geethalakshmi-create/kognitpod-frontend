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

function revokeBlobUrls() {
  for (const url of activeBlobUrls) URL.revokeObjectURL(url);
  activeBlobUrls = [];
}

window.addEventListener("pagehide", revokeBlobUrls);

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

function buildShareUrl() {
  const url = new URL("shared-view.html", window.location.href);
  if (sessionId) url.searchParams.set("id", sessionId);
  if (shareReadOnlyInput?.checked) url.searchParams.set("readonly", "1");
  if (sharePhotosInput?.checked) url.searchParams.set("photos", "1");
  return url.toString();
}

function syncShareOpenHref() {
  if (shareOpenLink) {
    shareOpenLink.href = sessionId
      ? `shared-view.html?id=${encodeURIComponent(sessionId)}`
      : "shared-view.html";
  }
}

shareButton?.addEventListener("click", () => {
  shareButton.setAttribute("aria-expanded", "true");
  syncShareOpenHref();
  setShareFeedback("Lecture sharing is not configured. No public link has been created.");
  resetDeletePanel();
  shareDialog?.showModal();
});

document.querySelector("#close-share-sheet")?.addEventListener("click", () => {
  shareDialog?.close();
  shareButton?.setAttribute("aria-expanded", "false");
});

shareCopyBtn?.addEventListener("click", async () => {
  const shareUrl = buildShareUrl();
  const copied = await copyTextWithFallback(shareUrl);
  setShareFeedback(
    copied
      ? "Demo link copied (backend sharing is not configured yet)."
      : "Could not copy link."
  );
});

shareStopBtn?.addEventListener("click", () => {
  if (shareReadOnlyInput) shareReadOnlyInput.checked = false;
  if (sharePhotosInput) sharePhotosInput.checked = false;
  setShareFeedback("Sharing stopped. No public link is active.");
});

shareOpenLink?.addEventListener("click", () => {
  syncShareOpenHref();
});

shareDialog?.addEventListener("close", () => {
  shareButton?.setAttribute("aria-expanded", "false");
  resetDeletePanel();
});
// --- End share sheet ---

toggleDeleteBtn?.addEventListener("click", () => {
  if (!deletePanel) return;
  deletePanel.hidden = !deletePanel.hidden;
  if (deleteStatus) deleteStatus.textContent = "";
});

cancelDeleteBtn?.addEventListener("click", resetDeletePanel);

confirmDeleteBtn?.addEventListener("click", async () => {
  if (!sessionId) return;
  confirmDeleteBtn.disabled = true;
  if (deleteStatus) deleteStatus.textContent = "Deleting…";

  try {
    const deleteFn = api.sessions.delete ?? api.sessions.remove;
    if (typeof deleteFn !== "function") {
      throw new Error("Delete endpoint is not wired in the API client.");
    }
    await deleteFn.call(api.sessions, sessionId);
    shareDialog?.close();
    window.location.replace(backTarget);
  } catch (err) {
    confirmDeleteBtn.disabled = false;
    if (deleteStatus) {
      deleteStatus.textContent = err?.message || "Could not delete lecture.";
    }
  }
});

document.querySelector("#open-board-image")?.addEventListener("click", () => boardDialog?.showModal());
document.querySelector("#close-board-image")?.addEventListener("click", () => boardDialog?.close());
boardDialog?.addEventListener("click", (event) => {
  if (event.target === boardDialog) boardDialog.close();
});

export async function loadAccountLecture(targetSessionId) {
  const id = targetSessionId || new URLSearchParams(location.search).get("id");
  if (!id) return;

  const [sessionRes, noteRes, transcriptRes] = await Promise.allSettled([
    api.sessions.get(id),
    api.sessions.getNote ? api.sessions.getNote(id) : Promise.resolve(null),
    api.sessions.getTranscript ? api.sessions.getTranscript(id) : Promise.resolve(null),
  ]);

  const session =
    sessionRes.status === "fulfilled"
      ? (sessionRes.value?.session ?? sessionRes.value?.data ?? sessionRes.value)
      : null;

  let rawNote = noteRes.status === "fulfilled" ? noteRes.value : null;
  if (!rawNote) {
    rawNote = await fetchNoteFallback(id);
  }
  if (typeof rawNote === "string") {
    try {
      rawNote = JSON.parse(rawNote);
    } catch {
      rawNote = null;
    }
  }
  const note = rawNote?.note ?? rawNote?.data ?? rawNote ?? {};

  const transcriptPayload = transcriptRes.status === "fulfilled" ? transcriptRes.value : null;

  // Title
  const title = note?.title || session?.title;
  const titleEl = document.querySelector("#lecture-title") || document.querySelector("h1");
  if (titleEl && title) {
    titleEl.textContent = title;
    document.title = `${title} | KognitPod`;
  }

  // Course & meta lines
  if (session) {
    const durationSec = session.duration_s ?? session.duration_seconds;
    const courseEl = document.querySelector("#lecture-course-line");
    const metaEl = document.querySelector("#lecture-meta-line");
    if (courseEl && (session.subject_name || session.course_name)) {
      courseEl.textContent = session.subject_name || session.course_name;
    }
    if (metaEl) {
      const parts = [
        durationSec ? formatDuration(durationSec) : null,
        session.snapshot_count ? `${session.snapshot_count} snapshot(s)` : null,
        session.chunk_count ? `${session.chunk_count} audio chunk(s)` : null,
      ].filter(Boolean);
      metaEl.textContent = parts.join(" · ");
    }
  }

  // Summary
  const summaryEl =
    document.querySelector("#lecture-summary-text") ||
    document.querySelector("#overview-summary");
  if (summaryEl) {
    summaryEl.textContent =
      note?.summary || session?.summary || session?.overview || "No summary available.";
  }

  // Key points, Concepts, Doubts, Flags
  renderPoints(note?.key_points);
  renderConcepts(note?.concept_blocks);
  renderDoubts(note?.doubts);
  renderFlags(note?.flags);

  // Transcript / board text fallback
  if (transcriptPayload) {
    renderTranscript(transcriptPayload);
  } else if (note?.transcript || note?.board_text) {
    renderTranscript(note.transcript || note.board_text);
  }

  // Board / snapshot images
  revokeBlobUrls();
  const snapshotIds = [
    ...(Array.isArray(note?.concept_blocks)
      ? note.concept_blocks.flatMap((b) => [...(b.snapshot_ids || []), ...(b.board_refs || [])])
      : []),
    ...(Array.isArray(session?.snapshots)
      ? session.snapshots.map((s) => (typeof s === "string" ? s : s?.id))
      : []),
    session?.board_snapshot_id,
    session?.board_photo_id,
  ].filter(Boolean);

  const uniqueSnaps = [...new Set(snapshotIds)];
  let loadedAnyBoard = false;
  for (const snapId of uniqueSnaps) {
    const ok = await loadBoardPhoto(id, snapId);
    if (ok) loadedAnyBoard = true;
  }
  if (!loadedAnyBoard) {
    setBoardUnavailable();
  }
}

/* ----- Deferred notebook photo upload (Offline Mode) ----- */
function wireNotebookPhotoUploads() {
  document.querySelectorAll(".js-add-notebook-photo").forEach((btn) => {
    if (btn.dataset.wired === "true") return;
    btn.dataset.wired = "true";

    const blockId = btn.dataset.conceptBlockId;
    const container = btn.closest(".concept-actions");
    const input = container?.querySelector(".js-notebook-photo-input");
    const status = container?.querySelector(".js-photo-status");
    if (!input) return;

    btn.addEventListener("click", () => {
      if (!sessionId) {
        if (status) status.textContent = "Open a real recorded lecture to attach a photo.";
        return;
      }
      input.click();
    });

    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;

      btn.disabled = true;
      if (status) status.textContent = "Uploading…";

      try {
        await api.sessions.uploadPhoto(sessionId, file, "notes", {
          concept_block_id: blockId,
          captured_at: new Date().toISOString(),
        });
        if (status) status.textContent = "Notebook photo attached.";
      } catch (err) {
        if (status) status.textContent = err?.message || "Upload failed. Try again.";
      } finally {
        btn.disabled = false;
        input.value = "";
      }
    });
  });
}

if (sessionId || isAccountMode()) {
  loadAccountLecture();
} else {
  wireNotebookPhotoUploads();
}