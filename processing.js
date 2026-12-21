import { api } from "./src/api/client.js";
import { ApiError } from "./src/api/kognitpod-api.js";
import { isAccountMode } from "./src/api/screen-mode.js";

import { deleteLocalRecording, getLocalRecording } from "./src/stores/local-recording-store.js";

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
    resetToNoRecording("Local recording deleted. No server data was changed.");
  } catch (error) {
    setProcessingUnavailable(`Could not delete the local recording: ${error.message}`);
  }
});

const retryButton = document.querySelector("#retry-processing");

function setDemoStageState(state) {
  stages.forEach((stage) => {
    stage.dataset.state = "waiting";
    stage.querySelector(".stage-state").textContent = "Not started";
  });

  const stateNames = { processing:["uploaded","in-progress"], failed:["uploaded","failed"], completed:["uploaded","complete"] };
  if (state === "processing") {
    stages.slice(0,2).forEach((stage,index)=>{ stage.dataset.state=index===0?"complete":"in-progress"; stage.querySelector(".stage-state").textContent=index===0?"Complete":"Current demo"; });
    processingState.textContent="Demo processing: the sample workflow is paused before any transcription or AI work.";
  } else if (state === "failed") {
    stages[0].dataset.state="complete"; stages[0].querySelector(".stage-state").textContent="Complete";
    stages[1].dataset.state="failed"; stages[1].querySelector(".stage-state").textContent="Demo failure";
    processingState.textContent="Demo failure: transcription could not start because no processing service is configured. Your local recording was not changed.";
  } else {
    stages.forEach(stage=>{stage.dataset.state="complete";stage.querySelector(".stage-state").textContent="Demo complete";});
    processingState.textContent="Demo completed state only. No real transcription, note writing or card generation occurred.";
  }
  retryButton.hidden = state !== "failed";
}

document.querySelectorAll("[data-processing-state]").forEach(button=>button.addEventListener("click",()=>setDemoStageState(button.dataset.processingState)));
retryButton.addEventListener("click",()=>setDemoStageState("processing"));

loadLocalRecording();

async function checkAccountSessionStatus() {
  if (!isAccountMode() || !recordingId) return;
  try {
    await api.sessions.get(recordingId);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return;
    console.error("Failed to fetch session status:", error);
  }
}

checkAccountSessionStatus();
