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
const startButton = document.querySelector("#start-recording");
const uploadButton = document.querySelector("#upload-audio-button");
const uploadInput = document.querySelector("#upload-audio-input");
const pauseButton = document.querySelector("#pause-recording");
const resumeButton = document.querySelector("#resume-recording");
const stopButton = document.querySelector("#stop-recording");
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
  let subjects = extractSubjectsFromTimetable();

  // If not in localStorage, fetch from the backend using kognitpod_token
  if (subjects.length === 0) {
    const token = localStorage.getItem("kognitpod_token");
    if (token) {
      try {
        const res = await fetch("https://kognitpod-backend.onrender.com/api/v1/git statussubjects", {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : (data.subjects || data.courses || data.items || []);
          const unique = new Map();
          for (const item of list) {
            if (typeof item === "string") {
              const label = item.trim();
              if (label) unique.set(slugifySubject(label), label);
            } else if (item && typeof item === "object") {
              const label = [item.code, item.name || item.subject || item.title || item.subject_name]
                .filter(Boolean)
                .join(" - ")
                .trim();
              const value = item.id || item._id || item.value || slugifySubject(label);
              if (label) unique.set(value, label);
            }
          }
          subjects = [...unique.entries()].map(([value, label]) => ({ value, label }));
        }
      } catch (err) {
        console.error("Failed to fetch subjects:", err);
      }
    }
  }

  if (subjects.length === 0) return;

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
    subjectNote.textContent = "Subject is required before recording.";
  }
  if (["idle", "error", "stopped"].includes(state)) {
    startButton.disabled = !subjectIsSelected();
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

  startButton.hidden = active || nextState === "saved";
  if (uploadButton) {
    uploadButton.hidden = active || nextState === "saved";
    uploadButton.disabled = false;
  }
  pauseButton.hidden = !recording;
  resumeButton.hidden = !paused;
  stopButton.disabled = !recording && !paused;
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

function microphoneErrorMessage(error) {
  if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
    return "Microphone permission was denied. Allow microphone access in browser settings, then try again.";
  }
  if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
    return "No microphone was found. Connect a microphone or choose another recording device.";
  }
  if (error.name === "NotReadableError" || error.name === "TrackStartError") {
    return "The microphone is busy or unavailable. Close other recording apps and try again.";
  }
  return error.message || "The microphone could not be started. Check browser permissions and try again.";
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
      startButton.disabled = true;
    } else {
      sourceNote.removeAttribute("data-state");
      sourceNote.textContent = "Microphone permission is requested only when recording starts. System/tab audio is not captured.";
      startButton.disabled = !subjectIsSelected();
    }
  });
});

startButton.addEventListener("click", async () => {
  if (["recording", "paused", "saving"].includes(state) || finishing) return;
  if (!subjectIsSelected()) {
    subjectNote.dataset.state = "error";
    subjectNote.textContent = "Select a subject before starting the recording.";
    courseSelect.focus();
    return;
  }
  if (activeSource !== "microphone") {
    sourceNote.textContent = "Pendant recording is unavailable: firmware pairing is not configured.";
    return;
  }
  if (!BrowserAudioCapture.isSupported()) {
    setState("error", "Microphone recording is not supported in this browser.");
    sourceStatus.textContent = "No audio was captured. Return to Lectures or try a supported browser.";
    return;
  }

  startButton.disabled = true;
  startButton.textContent = "Requesting microphone…";
  sourceStatus.textContent = "Waiting for microphone permission.";
  actionFeedback.textContent = "";

  try {
    await capture.start({
      onLevel: setLevel,
      onState: (nextState) => {
        if (nextState === "paused") setState("paused", "Paused · Microphone capture stopped temporarily");
        if (nextState === "recording") setState("recording", "Recording · Microphone active on this device");
      }
    });
    elapsedMilliseconds = 0;
    segmentStartedAt = performance.now();
    timerInterval = window.setInterval(updateElapsed, 250);
    timerNote.textContent = "Elapsed recording time · Stored locally only";
    sourceStatus.textContent = "Microphone permission granted · Recording stays on this device.";
    setState("recording", "Recording · Microphone active on this device");
  } catch (error) {
    capture.releaseResources();
    setState("error", microphoneErrorMessage(error));
    sourceStatus.textContent = "No audio was captured. Review the message and try again.";
  } finally {
    startButton.textContent = "Start recording";
    startButton.disabled = activeSource !== "microphone";
  }
});

if (uploadButton && uploadInput) {
  uploadButton.addEventListener("click", () => {
    uploadInput.value = "";
    uploadInput.click();
  });

  uploadInput.addEventListener("change", async () => {
    const file = uploadInput.files?.[0];
    if (!file || finishing) return;

    finishing = true;
    actionFeedback.textContent = "";
    setState("saving", `Loading ${file.name}…`);
    try {
      elapsedMilliseconds = await readAudioDurationMs(file);
      renderTimer();
      timerNote.textContent = "Uploaded audio duration · Stored locally only";
      await saveAndShowSummary(file, "uploaded-audio");
    } catch (error) {
      finishing = false;
      setState("error", `Audio file couldn't be saved locally: ${error.message}`);
      sourceStatus.textContent = "No upload or transcription occurred. Review the error before trying again.";
      startButton.hidden = false;
      startButton.disabled = !subjectIsSelected();
      uploadButton.hidden = false;
      uploadButton.disabled = false;
    }
  });
}

pauseButton.addEventListener("click", () => {
  if (state !== "recording") return;
  updateElapsed();
  stopTimer();
  capture.pause();
});

resumeButton.addEventListener("click", () => {
  if (state !== "paused") return;
  capture.resume();
  segmentStartedAt = performance.now();
  timerInterval = window.setInterval(updateElapsed, 250);
});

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
  startButton.disabled = true;
  stopButton.disabled = true;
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
    startButton.hidden = false;
    startButton.disabled = false;
    return null;
  }
}

stopButton.addEventListener("click", () => {
  if (!finishing) finishRecording();
});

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