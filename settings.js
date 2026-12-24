import { deleteLocalRecording, listLocalRecordings } from "./src/stores/local-recording-store.js?v=2";
import { api } from "./src/api/client.js";

const audioPreference = document.querySelector("#keep-raw-audio");
const audioPreferenceNote = document.querySelector("#audio-preference-note");
const consentPreference = document.querySelector("#recording-consent-setting");
const languageSelect = document.querySelector("#notes-language");
const timezoneSelect = document.querySelector("#notes-timezone");
const preferenceFeedback = document.querySelector("#settings-preference-feedback");
const settingsDialog = document.querySelector("#settings-dialog");
const dialogTitle = document.querySelector("#dialog-title");
const dialogDescription = document.querySelector("#dialog-description");
const recordingsList = document.querySelector("#local-recordings-list");
const recordingsEmpty = document.querySelector("#local-recordings-empty");
const recordingsFeedback = document.querySelector("#local-recordings-feedback");
const deleteRecordingDialog = document.querySelector("#delete-recording-dialog");
const signOutButton = document.querySelector("#sign-out");
signOutButton.hidden = !api.loggedIn;
signOutButton.addEventListener("click", () => {
  api.logout();
  try {
    if (!api.isTokenPersisted()) {
      openSettingsDialog("Could not sign out", "We couldn't clear your session. Please try again.");
      return;
    }
  } catch (error) {
    openSettingsDialog("Could not sign out", `We couldn't confirm you were signed out: ${error.message}`);
    return;
  }
  window.location.assign("./index.html#sign-in");
});
let pendingDeleteId = null;

function readLocalPreference(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function saveLocalPreference(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    preferenceFeedback.textContent = "Couldn't save this setting right now.";
    return false;
  }
}

function openSettingsDialog(title, description) {
  dialogTitle.textContent = title;
  dialogDescription.textContent = description;
  settingsDialog.showModal();
}

audioPreference.checked = readLocalPreference("kognitpod-keep-raw-audio", "false") === "true";
audioPreference.setAttribute("aria-checked", String(audioPreference.checked));
consentPreference.checked = readLocalPreference("kognitpod-recording-consent", "false") === "true";
consentPreference.setAttribute("aria-checked", String(consentPreference.checked));
languageSelect.value = readLocalPreference("kognitpod-notes-language", "en");
timezoneSelect.value = readLocalPreference("kognitpod-notes-timezone", "local");

audioPreference.addEventListener("change", () => {
  audioPreference.setAttribute("aria-checked", String(audioPreference.checked));
  const saved = saveLocalPreference("kognitpod-keep-raw-audio", String(audioPreference.checked));
  audioPreferenceNote.textContent = saved
    ? `Raw audio ${audioPreference.checked ? "kept" : "removed"} after transcription · Saved on this device.`
    : "Couldn't update this setting.";
});

consentPreference.addEventListener("change", () => {
  consentPreference.setAttribute("aria-checked", String(consentPreference.checked));
  const saved = saveLocalPreference("kognitpod-recording-consent", String(consentPreference.checked));
  preferenceFeedback.textContent = saved
    ? `Recording consent ${consentPreference.checked ? "enabled" : "turned off"}.`
    : "Couldn't save your consent choice.";
});

languageSelect.addEventListener("change", () => {
  const saved = saveLocalPreference("kognitpod-notes-language", languageSelect.value);
  if (saved) preferenceFeedback.textContent = "Notes language updated.";
});

timezoneSelect.addEventListener("change", () => {
  const saved = saveLocalPreference("kognitpod-notes-timezone", timezoneSelect.value);
  if (saved) preferenceFeedback.textContent = "Timezone updated.";
});

async function renderLocalRecordings() {
  recordingsList.replaceChildren();
  try {
    const recordings = await listLocalRecordings();
    recordingsEmpty.hidden = recordings.length > 0;
    for (const recording of recordings) {
      const card = document.createElement("article");
      card.className = "local-recording-row app-card";
      const text = document.createElement("div");
      const title = document.createElement("h3");
      title.textContent = recording.metadata?.title || "Untitled recording";
      const details = document.createElement("p");
      const recordedAt = recording.metadata?.recordedAt
        ? new Date(recording.metadata.recordedAt).toLocaleString()
        : "Date unavailable";
      const course = recording.metadata?.course ? `${recording.metadata.course} · ` : "";
      details.textContent = `${course}${recordedAt}`;
      text.append(title, details);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "local-recording-delete";
      remove.textContent = "Delete";
      remove.setAttribute("aria-label", `Delete recording ${title.textContent}`);
      remove.addEventListener("click", () => {
        pendingDeleteId = recording.id;
        deleteRecordingDialog.showModal();
      });
      card.append(text, remove);
      recordingsList.append(card);
    }
  } catch (error) {
    recordingsEmpty.hidden = false;
    recordingsEmpty.textContent = `Couldn't load recordings: ${error.message}`;
  }
}

document.querySelector("#export-data").addEventListener("click", () => {
  openSettingsDialog(
    "Export not available yet",
    "Account export isn't set up in this version. Your saved preferences and recordings stay on this device."
  );
});

document.querySelector("#delete-data").addEventListener("click", () => {
  openSettingsDialog(
    "Account deletion unavailable",
    "Account deletion isn't available yet. You can still delete individual recordings from the list above."
  );
});

document.querySelector("#close-dialog").addEventListener("click", () => settingsDialog.close());
document.querySelector("#cancel-delete-recording").addEventListener("click", () => {
  pendingDeleteId = null;
  deleteRecordingDialog.close();
});
document.querySelector("#confirm-delete-recording").addEventListener("click", async () => {
  deleteRecordingDialog.close();
  if (!pendingDeleteId) return;
  try {
    await deleteLocalRecording(pendingDeleteId);
    try {
      if (sessionStorage.getItem("kognitpod-pending-recording-id") === pendingDeleteId) {
        sessionStorage.removeItem("kognitpod-pending-recording-id");
        sessionStorage.removeItem("kognitpod-pending-recording-duration");
      }
    } catch {
      // Best-effort cleanup of pending tab state.
    }
    recordingsFeedback.textContent = "Recording deleted.";
  } catch (error) {
    recordingsFeedback.textContent = `Couldn't delete recording: ${error.message}`;
  }
  pendingDeleteId = null;
  await renderLocalRecordings();
});

renderLocalRecordings();