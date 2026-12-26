import { api } from "./src/api/client.js";
import { ApiError } from "./src/api/kognitpod-api.js";
import { isAccountMode } from "./src/api/screen-mode.js";

import { deleteLocalRecording, getLocalRecording } from "./src/stores/local-recording-store.js";

const activeSessionKey = "kognitpod-active-session-id";
const sessionKey = "kognitpod-pending-recording-id";
const recordingCard = document.querySelector("#local-recording-card");
const recordingDetails = document.querySelector("#local-recording-details");
const audioPlayer = document.querySelector("#local-recording-audio");
const downloadLink = document.querySelector("#download-local-recording");
const processingState = document.querySelector("#processing-state");
const lectureTitle = document.querySelector("#processing-lecture-title");
const deleteDialog = document.querySelector("#delete-local-dialog");
const deleteButton = document.querySelector("#delete-local-recording");
const stages = [...document.querySelectorAll("[data-stage]")];
let recordingId = null;
let audioUrl = null;

function setProcessingUnavailable(message) {
  processingState.textContent = message;
  const uploadStage = stages.find((stage) => stage.dataset.stage === "uploaded");
  if (uploadStage) {
    uploadStage.dataset.state = "failed";
    uploadStage.querySelector(".stage-state").textContent = "Unavailable";
  }
  for (const stage of stages.filter((item) => item !== uploadStage)) {
    stage.dataset.state = "waiting";
    stage.querySelector(".stage-state").textContent = "Not started";
  }
}

function formatDuration(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)} min ${seconds % 60} sec`;
}

async function loadLocalRecording() {
  try {
    recordingId = sessionStorage.getItem(sessionKey);
  } catch {
    setProcessingUnavailable("This browser blocked access to the local session reference. No processing has started.");
    return;
  }

  if (!recordingId) {
    setProcessingUnavailable("No local recording was passed to this page. Start a microphone recording first.");
    return;
  }

  try {
    const recording = await getLocalRecording(recordingId);
    if (!recording?.audioBlob) {
      setProcessingUnavailable("The local audio could not be found. It may have been cleared by the browser.");
      return;
    }

    const metadata = recording.metadata || {};
    lectureTitle.textContent = metadata.title || "Untitled recording";
    recordingDetails.textContent = `${metadata.subjectLabel || metadata.course || "Subject not selected"} · ${formatDuration(metadata.durationMilliseconds || 0)} · Saved on this device only`;
    audioUrl = URL.createObjectURL(recording.audioBlob);
    audioPlayer.src = audioUrl;
    downloadLink.href = audioUrl;
    downloadLink.download = `${(metadata.title || "kognitpod-recording").replace(/[^a-z0-9-_]+/gi, "-")}.webm`;
    recordingCard.hidden = false;
    setProcessingUnavailable("Processing service is not configured. This recording remains on this device and has not been uploaded or transcribed.");
  } catch (error) {
    setProcessingUnavailable(`Could not read the local recording: ${error.message}`);
  }
}

function resetToNoRecording(message) {
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = null;
  audioPlayer.removeAttribute("src");
  audioPlayer.load();
  recordingCard.hidden = true;
  lectureTitle.textContent = "No recording selected";
  recordingDetails.textContent = "";
  try {
    sessionStorage.removeItem(sessionKey);
    sessionStorage.removeItem("kognitpod-pending-recording-duration");
  } catch {
    // The local file was removed even if the session reference cannot be cleared.
  }
  recordingId = null;
  setProcessingUnavailable(message);
}

deleteButton.addEventListener("click", () => deleteDialog.showModal());
document.querySelector("#cancel-delete-local").addEventListener("click", () => deleteDialog.close());
document.querySelector("#confirm-delete-local").addEventListener("click", async () => {
  deleteDialog.close();
  try {
    if (recordingId) await deleteLocalRecording(recordingId);
    const hasActiveServerSession = Boolean(sessionStorage.getItem(activeSessionKey));
    resetToNoRecording(
      hasActiveServerSession
      ? "Local recording deleted. Your uploaded lecture session remains on the server."
      : "Local recording deleted. No server data was changed."
);
  } catch (error) {
    setProcessingUnavailable(`Could not delete the local recording: ${error.message}`);
  }
});

const retryButton = document.querySelector("#retry-processing");

function applyBackendSession(session) {
  if (!session) return;
  if (session.title) lectureTitle.textContent = session.title;

  const status = String(session.status || "uploaded").toLowerCase();
  const stageOrder = [
    "uploaded",
    "transcribing",
    "reading-photos",
    "writing-notes",
    "checking",
    "making-cards",
  ];

  const activeIndex =
    status === "ready" || status === "completed"
      ? stageOrder.length
      : Math.max(0, stageOrder.indexOf(status));

  stages.forEach((stage, idx) => {
    const label = stage.querySelector(".stage-state");
    if (status === "failed" && idx === activeIndex) {
      stage.dataset.state = "failed";
      if (label) label.textContent = "Failed";
    } else if (idx < activeIndex) {
      stage.dataset.state = "complete";
      if (label) label.textContent = "Complete";
    } else if (idx === activeIndex) {
      stage.dataset.state = "in-progress";
      if (label) label.textContent = "In progress";
    } else {
      stage.dataset.state = "waiting";
      if (label) label.textContent = "Waiting";
    }
  });

  if (status === "ready" || status === "completed") {
    processingState.textContent = "Lecture processing complete.";
    retryButton.hidden = true;
  } else if (status === "failed") {
    processingState.textContent = session.error || "Processing failed on the server.";
    retryButton.hidden = false;
  } else {
    processingState.textContent = `Processing on server (${status})…`;
    retryButton.hidden = true;
  }
}

retryButton.addEventListener("click", async () => {
  let activeSessionId = null;
  try {
    activeSessionId = sessionStorage.getItem(activeSessionKey);
  } catch {
    activeSessionId = null;
  }
  if (!activeSessionId) return;

  retryButton.hidden = true;
  processingState.textContent = "Retrying server processing…";
  try {
    await api.sessions.reprocess(activeSessionId);
    const finalSession = await api.sessions.waitUntilReady(activeSessionId, {
      onUpdate: applyBackendSession,
    });
    applyBackendSession(finalSession);
  } catch (error) {
    setProcessingUnavailable(`Retry failed: ${error.message}`);
  }
});
async function initProcessingPage() {
  let activeSessionId = null;
  try {
    activeSessionId = sessionStorage.getItem(activeSessionKey);
  } catch {
    activeSessionId = null;
  }

  if (!activeSessionId) {
    await loadLocalRecording();
    return;
  }

  recordingCard.hidden = true;
  processingState.textContent = "Connecting to server session…";

  try {
    const initial = await api.sessions.get(activeSessionId);
    applyBackendSession(initial);

    if (initial?.status !== "ready" && initial?.status !== "failed") {
      const finalSession = await api.sessions.waitUntilReady(activeSessionId, {
        onUpdate: applyBackendSession,
      });
      applyBackendSession(finalSession);
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return;
    setProcessingUnavailable(`Could not load server session: ${error.message}`);
  }
}

initProcessingPage();
