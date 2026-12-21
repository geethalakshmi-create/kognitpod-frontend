import { PendantPairingService } from "./src/services/pairing-service.js";

const pairingService = new PendantPairingService();
const connectButton = document.querySelector("#connect-pendant");
const connectButtonLabel = connectButton.querySelector("span");
const deviceName = document.querySelector("#device-name");
const deviceMeta = document.querySelector("#device-meta");
const pairingFeedback = document.querySelector("#pairing-feedback");
const pairingCodeForm = document.querySelector("#pair-code-form");
const pairingCodeInput = document.querySelector("#pairing-code");
const pairingCodeFeedback = document.querySelector("#pair-code-feedback");
let pairingState = pairingService.getInitialState();
let isConnecting = false;

function renderPairingState() {
  deviceName.textContent = pairingState.deviceName || "No pendant connected";
  const battery = Number.isInteger(pairingState.batteryPercentage)
    ? `Battery ${pairingState.batteryPercentage}%`
    : "Battery status unavailable";
  deviceMeta.textContent = `${battery} · ${pairingState.connectionStatus}`;
}

renderPairingState();

pairingCodeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!pairingCodeInput.value.trim()) {
    pairingCodeFeedback.textContent = "Enter the code printed by your pendant.";
    pairingCodeInput.focus();
    return;
  }
  pairingCodeInput.value = "";
  pairingCodeFeedback.textContent = "Pairing-code verification is not configured. The code was not sent, and no device was connected.";
});

connectButton.addEventListener("click", async () => {
  if (isConnecting || pairingState.connected) return;

  isConnecting = true;
  connectButton.disabled = true;
  connectButton.setAttribute("aria-busy", "true");
  connectButtonLabel.textContent = "Connecting…";
  pairingFeedback.textContent = "";

  try {
    const result = await pairingService.connect();
    if (!result.connected) {
      throw new Error("A connection to the pendant could not be confirmed.");
    }
    pairingState = result;
    renderPairingState();
    window.location.assign("./import-timetable.html");
  } catch (error) {
    pairingFeedback.textContent = error.message;
  } finally {
    isConnecting = false;
    connectButton.disabled = false;
    connectButton.removeAttribute("aria-busy");
    connectButtonLabel.textContent = pairingState.connected ? "Connected" : "Connect pendant";
  }
});