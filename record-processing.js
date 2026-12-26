import { api } from "./src/api/client.js";
import { BrowserAudioCapture } from "./browser-audio-capture.js";
import { deleteLocalRecording, saveLocalRecording } from "./src/stores/local-recording-store.js";

const courseSelect = document.querySelector("#record-course");
const subjectNote = document.querySelector("#record-subject-note");
const titleInput = document.querySelector("#lecture-title");
const sourceButtons = [...document.querySelectorAll("[data-source]")];
const sourceNote = document.querySelector("#record-source-note");
const sourceStatus = document.querySelector("#record-preview-note");
const statusPill = document.querySelector("#recording-status-pill");
const statusText = document.querySelector("#recording-status");
const timer = document.querySelector("#recording-timer");
const timerNote = document.querySelector("#recording-timer-note");
const meter = document.querySelector(".audio-level-meter");
const meterBars = [...meter.querySelectorAll("span")];
const uploadButton = document.querySelector("#upload-audio-button");
const uploadInput = document.querySelector("#upload-audio-input");
const markerButtons = [document.querySelector("#mark-moment"), document.querySelector("#mark-doubt")];
const momentList = document.querySelector("#moment-list");
const momentCount = document.querySelector("#moment-count");
const momentEmpty = document.querySelector("#moment-empty");
const actionFeedback = document.querySelector("#record-action-feedback");
const closeLink = document.querySelector("#record-close");
const leaveDialog = document.querySelector("#leave-recording-dialog");
const stayButton = document.querySelector("#stay-recording");
const leaveButton = document.querySelector("#confirm-leave-recording");
const summaryPanel = document.querySelector("#record-summary");
const summaryDuration = document.querySelector("#record-summary-duration");
const summarySubject = document.querySelector("#record-summary-subject");
const summaryPlayer = document.querySelector("#record-summary-player");
const summaryAudioUnavailable = document.querySelector("#record-summary-audio-unavailable");
const summaryMomentList = document.querySelector("#record-summary-moment-list");
const continueButton = document.querySelector("#continue-processing");

const capture = new BrowserAudioCapture();
let state = "idle";
let activeSource = "microphone";
let elapsedMilliseconds = 0;
let segmentStartedAt = 0;
let timerInterval = null;
let markers = [];
let finishing = false;
let savedRecordingId = null;
let savedAudioUrl = null;

function slugifySubject(label) {
  return String(label || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function extractSubjectsFromTimetable() {
  const candidateKeys = [
    "kognitpod-timetable",
    "kognitpod-subjects",
    "timetable",
    "subjects"
  ];

  for (const key of candidateKeys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const data = JSON.parse(raw);

      const entries = Array.isArray(data)
        ? data
        : data.subjects || data.courses || data.classes || data.slots || data.entries || [];

      const unique = new Map();
      for (const item of entries) {
        if (typeof item === "string") {
          const label = item.trim();
          if (label) unique.set(slugifySubject(label), label);
        } else if (item && typeof item === "object") {
          const label = [item.code, item.name || item.subject || item.title]
            .filter(Boolean)
            .join(" - ")
            .trim();
          const value = item.id || item.value || slugifySubject(label);
          if (label) unique.set(value, label);
        }
      }

      if (unique.size > 0) {
        return [...unique.entries()].map(([value, label]) => ({ value, label }));
      }
    } catch {
      // Ignore malformed JSON and continue checking the next key
    }
  }

  return [];
}

async function loadSubjectsFromTimetable() {
  let subjects = [];

  try {
    const list = await api.subjects.list();
    const unique = new Map();

    for (const item of list || []) {
      if (typeof item === "string") {
        const label = item.trim();
        if (label) unique.set(slugifySubject(label), label);
      } else if (item && typeof item === "object") {
        const label = [item.code, item.name || item.subject || item.title]
          .filter(Boolean)
          .join(" - ")
          .trim();
        const value = item.id || item._id || slugifySubject(label);
        if (label) unique.set(value, label);
      }
    }

    subjects = [...unique.entries()].map(([value, label]) => ({ value, label }));
  } catch (err) {
    console.error("Failed to load subjects:", err);
  }

  if (subjects.length === 0) {
    subjects = extractSubjectsFromTimetable();
  }
  if (subjects.length === 0) {
    try {
      const slots = await api.timetable.list();
      const unique = new Map();
      for (const slot of slots || []) {
        const label = slot?.subject?.name || slot?.subject_name || slot?.subject || "";
        const clean = String(label).trim();
        if (!clean) continue;
        const value = slot?.subject_id || slot?.subject?.id || slugifySubject(clean);
        unique.set(value, clean);
      }
      subjects = [...unique.entries()].map(([value, label]) => ({ value, label }));
    } catch (err) {
      console.error("Failed to load subjects from timetable:", err);
    }
  }

  if (subjects.length === 0) {
    subjectNote.dataset.state = "error";
    subjectNote.textContent = "Sign in or add subjects to load your course list.";
    return;
  }

  courseSelect.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a subject";
  placeholder.selected = true;
  courseSelect.append(placeholder);

  for (const subject of subjects) {
    const option = document.createElement("option");
    option.value = subject.value;
    option.textContent = subject.label;
    courseSelect.append(option);
  }

  renderSubjectState();
}
function renderTimer() {
  const totalSeconds = Math.floor(elapsedMilliseconds / 1000);
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  timer.textContent = `${hours}:${minutes}:${seconds}`;
}

function updateElapsed() {
  if (state !== "recording") return;
  elapsedMilliseconds += performance.now() - segmentStartedAt;
  segmentStartedAt = performance.now();
  renderTimer();
}

function setLevel(level) {
  const activeBars = Math.round((level / 100) * meterBars.length);
  meter.setAttribute("aria-valuenow", String(level));
  meterBars.forEach((bar, index) => bar.classList.toggle("is-active", index < activeBars));
}

function subjectIsSelected() {
  return Boolean(courseSelect.value);
}

function renderSubjectState() {
  if (subjectIsSelected()) {
    subjectNote.dataset.state = "success";
    subjectNote.textContent = `Selected: ${courseSelect.selectedOptions[0].textContent}`;
  } else {
    subjectNote.removeAttribute("data-state");
    subjectNote.textContent = "Subject is required before uploading a lecture.";
  }
  if (uploadButton) {
    uploadButton.disabled = false;
  }
}

function setState(nextState, message) {
  state = nextState;
  statusPill.dataset.state = nextState;
  statusText.textContent = message;
  const recording = nextState === "recording";
  const paused = nextState === "paused";
  const active = recording || paused || nextState === "saving";

  if (uploadButton) {
    uploadButton.hidden = active || nextState === "saved";
    uploadButton.disabled = false;
  }
  markerButtons.forEach((button) => { button.disabled = !recording; });
  if (!recording) setLevel(0);
  courseSelect.disabled = active;
  titleInput.disabled = active;
  renderSubjectState();
}

function renderMarkers() {
  momentList.replaceChildren();
  momentCount.textContent = String(markers.length);
  momentEmpty.hidden = markers.length > 0;

  for (const marker of markers) {
    const row = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = marker.kind === "doubt" ? `Doubt · ${marker.note}` : marker.note;
    const time = document.createElement("time");
    time.dateTime = `PT${marker.seconds}S`;
    time.textContent = marker.timestamp;
    row.append(label, time);
    momentList.append(row);
  }
}

function stopTimer() {
  if (timerInterval !== null) window.clearInterval(timerInterval);
  timerInterval = null;
}

function formatTimestamp(milliseconds) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  return `${String(Math.floor(totalSeconds / 60)).padStart(2, "0")}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

function readAudioDurationMs(file) {
  return new Promise((resolve) => {
    const probeUrl = URL.createObjectURL(file);
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    const done = (ms) => {
      URL.revokeObjectURL(probeUrl);
      resolve(Number.isFinite(ms) && ms > 0 ? Math.round(ms) : 0);
    };
    audio.onloadedmetadata = () => done(audio.duration * 1000);
    audio.onerror = () => done(0);
    audio.src = probeUrl;
  });
}
function detectAudioFmt(file) {
  const name = (file?.name || "").toLowerCase();
  const type = (file?.type || "").toLowerCase();
  if (name.endsWith(".m4a") || type.includes("mp4") || type.includes("m4a")) return "m4a";
  if (name.endsWith(".wav") || type.includes("wav")) return "wav";
  if (name.endsWith(".ogg") || type.includes("ogg")) return "ogg";
  if (name.endsWith(".webm") || type.includes("webm")) return "webm";
  return "mp3";
}

async function uploadLectureToBackend(file) {
  const subjectId = courseSelect.value || undefined;
  const title = titleInput.value.trim() || file.name;

  const session = await api.sessions.create({
    source: "phone",
    title,
    subject_id: subjectId,
    started_at: new Date().toISOString(),
  });

  await api.sessions.uploadChunk(session.id, 0, file, {
    fmt: detectAudioFmt(file),
  });

  for (const m of markers) {
    await api.sessions.mark(
      session.id,
      m.seconds ?? 0,
      m.kind === "doubt" ? "doubt" : "important",
      m.note || ""
    );
  }

  await api.sessions.finish(session.id, 1);
  sessionStorage.setItem("kognitpod-active-session-id", session.id);
  return session.id;
}

async function saveAndShowSummary(audioBlob, sourceLabel) {
  const id = globalThis.crypto?.randomUUID?.() || `recording-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const subjectLabel = subjectIsSelected()
    ? courseSelect.selectedOptions[0].textContent
    : "Unassigned Subject";

  const storedId = await saveLocalRecording({
    id,
    audioBlob,
    metadata: {
      title: titleInput.value.trim() || `Lecture · ${subjectLabel}`,
      course: courseSelect.value || "unassigned",
      subjectLabel,
      source: sourceLabel,
      mimeType: audioBlob.type || "audio/mpeg",
      durationMilliseconds: elapsedMilliseconds,
      markers,
      recordedAt: new Date().toISOString()
    }
  });

  try {
    sessionStorage.setItem("kognitpod-pending-recording-id", storedId || id);
    sessionStorage.setItem("kognitpod-pending-recording-duration", String(elapsedMilliseconds));
  } catch {
    try {
      sessionStorage.removeItem("kognitpod-pending-recording-id");
      sessionStorage.removeItem("kognitpod-pending-recording-duration");
    } catch {
      // Best-effort cleanup
    }
    try {
      await deleteLocalRecording(storedId || id);
    } catch {
      throw new Error("This browser blocked the private session handoff. The recording remains in Settings for local deletion.");
    }
    throw new Error("This browser blocked the private session handoff. The local recording was removed.");
  }

  savedRecordingId = storedId || id;
  finishing = false;
  setState("saved", "Recording saved locally · Ready to continue");
  sourceStatus.textContent = "Audio is stored on this device. Click Continue to Processing.";

  if (savedAudioUrl) URL.revokeObjectURL(savedAudioUrl);
  savedAudioUrl = URL.createObjectURL(audioBlob);
  summaryDuration.textContent = elapsedMilliseconds > 0
    ? `Duration: ${formatTimestamp(elapsedMilliseconds)} recorded`
    : "Duration: Audio file attached";
  summarySubject.textContent = `Subject: ${subjectLabel}`;

  let keepAudio = false;
  try { keepAudio = localStorage.getItem("kognitpod-keep-raw-audio") === "true"; } catch {}
  summaryPlayer.hidden = !keepAudio;
  summaryAudioUnavailable.hidden = keepAudio;
  if (keepAudio) summaryPlayer.src = savedAudioUrl;

  summaryMomentList.replaceChildren();
  if (markers.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "No marks or doubts added.";
    summaryMomentList.append(empty);
  } else {
    for (const marker of markers) {
      const row = document.createElement("li");
      row.textContent = `${marker.kind === "doubt" ? "Doubt" : "Mark this"} · ${marker.timestamp}`;
      summaryMomentList.append(row);
    }
  }
  summaryPanel.hidden = false;
  return savedRecordingId;
}

courseSelect.addEventListener("change", () => {
  renderSubjectState();
});

sourceButtons.forEach((button) => {
  button.addEventListener("click", () => {
    if (["recording", "paused", "saving"].includes(state)) return;
    activeSource = button.dataset.source;
    sourceButtons.forEach((item) => {
      const selected = item === button;
      item.classList.toggle("is-selected", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    if (activeSource === "pendant") {
      sourceNote.dataset.state = "error";
      sourceNote.textContent = "Pendant recording is unavailable: firmware pairing is not configured.";
    } else {
      sourceNote.removeAttribute("data-state");
      sourceNote.textContent = "Upload an audio file to process a lecture locally on this device.";
    }
  });
});

if (uploadButton && uploadInput) {
  uploadButton.addEventListener("click", () => {
    uploadInput.value = "";
    uploadInput.click();
  });

  uploadInput.addEventListener("change", async () => {
    const file = uploadInput.files?.[0];
    if (!file || finishing) return;

    if (!subjectIsSelected()) {
      subjectNote.dataset.state = "error";
      subjectNote.textContent = "Select a subject before uploading a lecture.";
      courseSelect.focus();
      return;
    }

    finishing = true;
    actionFeedback.textContent = "";
    setState("saving", `Uploading ${file.name}…`);
    try {
      elapsedMilliseconds = await readAudioDurationMs(file);
      renderTimer();
      timerNote.textContent = "Uploaded audio duration · Syncing to account";
      await uploadLectureToBackend(file);
      await saveAndShowSummary(file, "uploaded-audio");
    } catch (error) {
      finishing = false;
      setState("error", `Upload failed: ${error.message}`);
      sourceStatus.textContent = "No server session was finalized. Fix the error and try again.";
      uploadButton.hidden = false;
      uploadButton.disabled = false;
    }
  });
}

markerButtons.forEach((button) => {
  button.addEventListener("click", () => {
    if (state !== "recording") return;
    updateElapsed();
    const doubt = button.id === "mark-doubt";
    markers.push({
      id: `${Date.now()}-${markers.length}`,
      kind: doubt ? "doubt" : "mark",
      note: doubt ? "Question to review" : "Marked moment",
      timestamp: formatTimestamp(elapsedMilliseconds),
      seconds: Math.floor(elapsedMilliseconds / 1000)
    });
    renderMarkers();
    actionFeedback.textContent = `${doubt ? "Doubt" : "Mark this"} added at ${formatTimestamp(elapsedMilliseconds)}.`;
  });
});

async function finishRecording({ discard = false } = {}) {
  if (finishing) return null;
  if (state !== "recording" && state !== "paused") return null;
  finishing = true;
  updateElapsed();
  stopTimer();
  setState("saving", discard ? "Stopping microphone…" : "Saving recording on this device…");
  markerButtons.forEach((button) => { button.disabled = true; });

  if (discard) {
    await capture.discard();
    finishing = false;
    setState("stopped", "Recording stopped · Audio discarded");
    sourceStatus.textContent = "No recording was saved.";
    renderSubjectState();
    return null;
  }

  try {
    const audioBlob = await capture.stop();
    if (!audioBlob.size) throw new Error("The browser returned an empty recording. Nothing was saved.");
    return await saveAndShowSummary(audioBlob, "browser-microphone");
  } catch (error) {
    finishing = false;
    capture.releaseResources();
    setState("error", `Recording couldn't be saved locally: ${error.message}`);
    sourceStatus.textContent = "No upload or transcription occurred. Review the error before trying again.";
    return null;
  }
}

continueButton.addEventListener("click", () => {
  if (!savedRecordingId) return;
  try {
    sessionStorage.setItem("kognitpod-pending-recording-id", savedRecordingId);
    sessionStorage.setItem("kognitpod-pending-recording-duration", String(elapsedMilliseconds));
  } catch {
    actionFeedback.textContent = "The browser blocked the session handoff. The local recording remains in Settings.";
    return;
  }
  window.location.assign("./processing.html");
});

closeLink.addEventListener("click", (event) => {
  if (state !== "recording" && state !== "paused") return;
  event.preventDefault();
  leaveDialog.showModal();
});

stayButton.addEventListener("click", () => leaveDialog.close());

leaveButton.addEventListener("click", async () => {
  leaveDialog.close();
  await finishRecording({ discard: true });
  window.location.assign(closeLink.href);
});

window.addEventListener("beforeunload", (event) => {
  if (state !== "recording" && state !== "paused") return;
  event.preventDefault();
  event.returnValue = "";
});

window.addEventListener("pagehide", () => {
  stopTimer();
  if (state === "recording" || state === "paused") capture.discard();
});

loadSubjectsFromTimetable();
renderMarkers();
setState("idle", "Ready · No audio captured");