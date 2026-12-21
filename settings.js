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
      openSettingsDialog("Could not sign out", "This browser could not remove your saved session. Please try again.");
      return;
    }
  } catch (error) {
    openSettingsDialog("Could not sign out", `This browser could not verify that your session was removed: ${error.message}`);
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
    preferenceFeedback.textContent = "This browser could not store the preference. It was not synced.";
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
  audioPreferenceNote.textContent = `Preference preview: ${audioPreference.checked ? "On" : "Off"} · ${saved ? "Stored in this browser only" : "Not stored"}; not connected to server-side audio retention.`;
});

consentPreference.addEventListener("change", () => {
  consentPreference.setAttribute("aria-checked", String(consentPreference.checked));
  const saved = saveLocalPreference("kognitpod-recording-consent", String(consentPreference.checked));
  preferenceFeedback.textContent = saved
    ? `Consent preference ${consentPreference.checked ? "enabled" : "disabled"} in this browser only. It does not update a server account.`
    : "This browser could not store the consent preference. It was not synced.";
});

languageSelect.addEventListener("change", () => {
  const saved = saveLocalPreference("kognitpod-notes-language", languageSelect.value);
  if (saved) preferenceFeedback.textContent = "Language preference saved in this browser only. Note generation is not connected.";
});

timezoneSelect.addEventListener("change", () => {
  const saved = saveLocalPreference("kognitpod-notes-timezone", timezoneSelect.value);
  if (saved) preferenceFeedback.textContent = "Timezone preference saved in this browser only.";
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
      title.textContent = recording.metadata?.title || "Local recording";
      const details = document.createElement("p");
      const recordedAt = recording.metadata?.recordedAt
        ? new Date(recording.metadata.recordedAt).toLocaleString()
        : "Time unavailable";
      details.textContent = `${recording.metadata?.course || "Course unavailable"} · ${recordedAt} · This browser only`;
      text.append(title, details);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "local-recording-delete";
      remove.textContent = "Delete";
      remove.setAttribute("aria-label", `Delete local recording ${title.textContent}`);
      remove.addEventListener("click", () => {
        pendingDeleteId = recording.id;
        deleteRecordingDialog.showModal();
      });
      card.append(text, remove);
      recordingsList.append(card);
    }
  } catch (error) {
    recordingsEmpty.hidden = false;
    recordingsEmpty.textContent = `Local recordings could not be loaded: ${error.message}`;
  }
}

document.querySelector("#export-data").addEventListener("click", () => {
  openSettingsDialog(
    "Account export unavailable",
    "This prototype has no account-data export API. No export file was created; only browser-local preferences and recordings exist here."
  );
});

document.querySelector("#delete-data").addEventListener("click", () => {
  openSettingsDialog(
    "Account deletion unavailable",
    "Account deletion requires a backend integration. Nothing has been deleted from an account or server. You can delete browser-local recordings individually above."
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
      // The local recording was removed; the tab reference is best-effort cleanup.
    }
    recordingsFeedback.textContent = "Local recording deleted from this browser. No server data was changed.";
  } catch (error) {
    recordingsFeedback.textContent = `Could not delete the local recording: ${error.message}`;
  }
  pendingDeleteId = null;
  await renderLocalRecordings();
});

renderLocalRecordings();
