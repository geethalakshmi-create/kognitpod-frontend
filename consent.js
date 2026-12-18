const privacyCopy = Object.freeze({
  rawAudioTitle: "Raw audio retention",
  rawAudioDescription: "Intended policy: erase raw lecture audio after transcription. This preview does not record, upload, or enforce deletion.",
  modelPrivacyTitle: "AI text processing",
  modelPrivacyDescription: "Transcribed text may be sent to an AI service when connected. This preview sends no text to an AI service.",
  consentStatement: "I confirm I will follow my institution's classroom recording policy and consent to transcription processing."
});

for (const [key, value] of Object.entries(privacyCopy)) {
  const target = document.querySelector(`[data-copy="${key}"]`);
  if (target) target.textContent = value;
}

const consentCheckbox = document.querySelector("#recording-consent");
const agreeButton = document.querySelector("#agree-pair");

consentCheckbox.addEventListener("change", () => {
  agreeButton.disabled = !consentCheckbox.checked;
});

agreeButton.addEventListener("click", () => {
  if (!consentCheckbox.checked) return;
  window.location.assign("./pair-pendant.html");
});
