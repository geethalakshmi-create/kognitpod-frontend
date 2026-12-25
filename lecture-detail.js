import { api, ApiError } from "./src/api/client.js";
import { isAccountMode } from "./src/api/screen-mode.js";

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

function revokeBlobUrls() {
  for (const url of activeBlobUrls) URL.revokeObjectURL(url);
  activeBlobUrls = [];
}

window.addEventListener("pagehide", revokeBlobUrls);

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
  keyPointsList.replaceChildren(...points.map((point) => {
    const item = document.createElement("li");
    item.textContent = point;
    return item;
  }));
}

function renderConcepts(blocks) {
  const section = document.querySelector("#concepts");
  if (!section) return;

  // Keep the heading row, replace sample concept cards
  const existing = section.querySelectorAll(".concept-card");
  existing.forEach((el) => el.remove());

  if (!blocks.length) {
    const empty = document.createElement("div");
    empty.className = "lecture-empty-state";
    empty.textContent = "No concept blocks generated for this lecture yet.";
    section.appendChild(empty);
    return;
  }

  blocks.forEach((block, i) => {
    const card = document.createElement("article");
    card.className = "concept-card app-card";

    const num = String(i + 1).padStart(2, "0");
    const blockId = block.id ?? block.concept_block_id ?? num;
    const sources = Array.isArray(block.sources) ? block.sources.join(", ") : "audio";
    const formulasHtml = Array.isArray(block.formulas) && block.formulas.length
      ? `<div class="concept-formulas">${block.formulas.map((f) => `<pre><code>${f}</code></pre>`).join("")}</div>`
      : "";

    card.innerHTML = `
      <div class="concept-card-top">
        <span class="concept-index">${num}</span>
        <span class="verify-badge">${block.stressed ? "Stressed" : "From audio"}</span>
      </div>
      <h3>${block.title || "Concept"}</h3>
      <p>${block.explanation || ""}</p>
      ${formulasHtml}
      <p class="concept-source">Source: ${sources}</p>
      <div class="concept-actions">
        <button type="button" class="app-button-secondary js-add-notebook-photo" data-concept-block-id="${blockId}">
          Add notebook photo
        </button>
        <input type="file" accept="image/*" capture="environment" class="js-notebook-photo-input" data-concept-block-id="${blockId}" hidden />
        <span class="js-photo-status" aria-live="polite"></span>
      </div>
    `;
    section.appendChild(card);
  });

  if (typeof wireNotebookPhotoUploads === "function") {
    wireNotebookPhotoUploads();
  }
}


function renderDoubts(doubts) {
  const section = document.querySelector("#doubts");
  if (!section) return;

  const oldContent = section.querySelectorAll(".lecture-empty-state, .uncertainty-card");
  oldContent.forEach((el) => el.remove());

  if (!doubts.length) {
    const empty = document.createElement("div");
    empty.className = "lecture-empty-state";
    empty.textContent = "No student doubts recorded for this lecture.";
    section.appendChild(empty);
    return;
  }

  doubts.forEach((d) => {
    const card = document.createElement("article");
    card.className = "uncertainty-card";
    const badge = d.source === "whisper" ? "Whispered doubt" : "Doubt";
    card.innerHTML = `
      <h3>${badge}${d.covered ? " · Covered" : ""}</h3>
      <p>${d.question || ""}</p>
      ${d.answer ? `<p><strong>Answer:</strong> ${d.answer}</p>` : ""}
    `;
    section.appendChild(card);
  });
}

function renderFlags(flags) {
  const section = document.querySelector("#check-this");
  if (!section) return;

  const oldCards = section.querySelectorAll(".uncertainty-card, .lecture-empty-state");
  oldCards.forEach((el) => el.remove());

  if (!flags.length) {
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
      <h3>${f.issue || "Verify transcript"} (${f.confidence || "check"})</h3>
      <p><strong>Heard:</strong> "${f.quote || ""}"</p>
      ${f.suggestion ? `<p><strong>Suggestion:</strong> ${f.suggestion}</p>` : ""}
    `;
    section.appendChild(card);
  });
}

function renderTranscript(transcriptData) {
  const section = document.querySelector("#transcript");
  const summaryEl = document.querySelector("#transcript-heading");
  const details = section?.querySelector("details");
  if (!details) return;

  const chunks = Array.isArray(transcriptData?.chunks) ? transcriptData.chunks : [];
  if (!chunks.length && !transcriptData?.text) {
    if (summaryEl) summaryEl.textContent = "Transcript · unavailable";
    return;
  }

  if (summaryEl) summaryEl.textContent = `Transcript · ${chunks.length} audio track${chunks.length === 1 ? "" : "s"}`;

  const container = document.createElement("div");
  container.className = "transcript-chunks";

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

  // Replace the placeholder <p> inside <details>
  const placeholderP = details.querySelector("p");
  if (placeholderP) placeholderP.remove();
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

async function loadBoardPhoto(id, snapId) {
  revokeBlobUrls();
  try {
    const blob = await api.sessions.photoBlob(id, snapId);
    const url = URL.createObjectURL(blob);
    activeBlobUrls.push(url);

    const previewImg = document.querySelector("#open-board-image img");
    const dialogImg = boardDialog?.querySelector("img");
    if (previewImg) previewImg.src = url;
    if (dialogImg) dialogImg.src = url;

    setBoardVisibility(true);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    setBoardUnavailable();
  }
}
backLinks.forEach((link) => { link.href = backTarget; });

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

shareButton?.addEventListener("click", () => {
  shareButton.setAttribute("aria-expanded", "true");
  shareStatus.textContent = "Lecture sharing is not configured. No public link has been created.";
  shareDialog.showModal();
});

document.querySelector("#close-share-sheet")?.addEventListener("click", () => {
  shareDialog.close();
  shareButton?.setAttribute("aria-expanded", "false");
});

shareDialog?.addEventListener("close", () => shareButton?.setAttribute("aria-expanded", "false"));

document.querySelector("#open-board-image")?.addEventListener("click", () => boardDialog.showModal());
document.querySelector("#close-board-image")?.addEventListener("click", () => boardDialog.close());
boardDialog?.addEventListener("click", (event) => {
  if (event.target === boardDialog) boardDialog.close();
});

export async function loadAccountLecture(sessionId) {
  const id = sessionId || new URLSearchParams(location.search).get("id");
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
  if (typeof rawNote === "string") {
    try { rawNote = JSON.parse(rawNote); } catch { rawNote = null; }
  }
  const note = rawNote?.note ?? rawNote?.data ?? rawNote;

  const transcriptPayload =
    transcriptRes.status === "fulfilled" ? transcriptRes.value : null;
  const transcriptText =
    typeof transcriptPayload === "string"
      ? transcriptPayload
      : (transcriptPayload?.text ?? note?.transcript ?? "");

  const title = note?.title || session?.title;
  const titleEl = document.querySelector("#lecture-title") || document.querySelector("h1");
  if (titleEl && title) titleEl.textContent = title;

  const metaEl = document.querySelector("#lecture-meta");
  if (metaEl && session) {
    const durationSec = session.duration_s ?? session.duration_seconds;
    const parts = [
      session.subject_name || session.course_name,
      durationSec ? formatDuration(durationSec) : null,
      session.snapshot_count ? `${session.snapshot_count} snapshot(s)` : null,
    ].filter(Boolean);
    if (parts.length) metaEl.textContent = parts.join(" · ");
  }

  const overviewEl = document.querySelector("#overview-summary") || document.querySelector("#overview p");
  const summary = note?.summary || session?.summary || session?.overview;
  if (overviewEl && summary) overviewEl.textContent = summary;

  if (Array.isArray(note?.key_points)) renderPoints(note.key_points);
  if (Array.isArray(note?.concept_blocks)) renderConcepts(note.concept_blocks);
  if (Array.isArray(note?.doubts)) renderDoubts(note.doubts);
  if (Array.isArray(note?.flags)) renderFlags(note.flags);

  if (transcriptText) {
    renderTranscript(transcriptText);
  } else if (note?.board_text) {
    renderTranscript(note.board_text);
  }

  const snapshotIds = [
    ...(Array.isArray(note?.concept_blocks)
      ? note.concept_blocks.flatMap((b) => b.snapshot_ids || [])
      : []),
    session?.board_snapshot_id,
    session?.board_photo_id,
  ].filter(Boolean);

  const uniqueSnaps = [...new Set(snapshotIds)];
  for (const snapId of uniqueSnaps) {
    if (typeof loadBoardPhoto === "function") {
      await loadBoardPhoto(id, snapId);
    }
  }
}/* ----- Deferred notebook photo upload (Offline Mode) ----- */
if (sessionId || isAccountMode()) {
  loadAccountLecture();
}
function wireNotebookPhotoUploads() {
  document.querySelectorAll(".js-add-notebook-photo").forEach((btn) => {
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

wireNotebookPhotoUploads();