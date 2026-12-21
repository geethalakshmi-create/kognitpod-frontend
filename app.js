import { ApiError } from "./src/api/kognitpod-api.js";
import { api } from "./src/api/client.js";

const form = document.querySelector("#signup-form");
const nameInput = document.querySelector("#name");
const emailInput = document.querySelector("#email");
const passwordInput = document.querySelector("#password");
const nameError = document.querySelector("#name-error");
const emailError = document.querySelector("#email-error");
const passwordError = document.querySelector("#password-error");
const formMessage = document.querySelector("#form-message");
const passwordToggle = document.querySelector("#password-toggle");
const createAccountButton = document.querySelector("#create-account");
const nameGroup = document.querySelector("#name-group");
const signInLink = document.querySelector("#sign-in-link");
const authSwitchPrompt = document.querySelector("#auth-switch-prompt");
const demoButton = document.querySelector("#demo-mode-button");
const ssoButton = document.querySelector("#sso-button");
let signInMode = false;

function setFieldError(input, messageElement, message) {
  input.setAttribute("aria-invalid", String(Boolean(message)));
  messageElement.textContent = message;
}

function validateForm() {
  const name = nameInput.value.trim();
  const email = emailInput.value.trim();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const passwordValid = signInMode ? Boolean(passwordInput.value) : passwordInput.value.length >= 8 && passwordInput.value.length <= 200;

  setFieldError(nameInput, nameError, !signInMode && !name ? "Enter your name." : name.length > 120 ? "Use at most 120 characters." : "");
  setFieldError(emailInput, emailError, !email ? "Enter your university email." : !emailValid || email.length > 255 ? "Enter a valid email address." : "");
  setFieldError(passwordInput, passwordError, !passwordInput.value ? "Enter a password." : !passwordValid ? "Use between 8 and 200 characters." : "");

  return (signInMode || Boolean(name)) && name.length <= 120 && emailValid && email.length <= 255 && passwordValid;
}

function showIntegrationMessage(message) {
  formMessage.textContent = message;
}

nameInput.addEventListener("input", () => {
  if (nameInput.hasAttribute("aria-invalid")) setFieldError(nameInput, nameError, "");
  formMessage.textContent = "";
});

passwordToggle.addEventListener("click", () => {
  const isVisible = passwordInput.type === "text";
  passwordInput.type = isVisible ? "password" : "text";
  passwordToggle.setAttribute("aria-pressed", String(!isVisible));
  passwordToggle.setAttribute("aria-label", isVisible ? "Show password" : "Hide password");
  passwordInput.focus();
});

emailInput.addEventListener("input", () => {
  if (emailInput.hasAttribute("aria-invalid")) setFieldError(emailInput, emailError, "");
  formMessage.textContent = "";
});

passwordInput.addEventListener("input", () => {
  if (passwordInput.hasAttribute("aria-invalid")) setFieldError(passwordInput, passwordError, "");
  formMessage.textContent = "";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (createAccountButton.disabled) return;
  formMessage.textContent = "";

  if (!validateForm()) {
    const firstInvalidField = form.querySelector('[aria-invalid="true"]');
    firstInvalidField?.focus();
    return;
  }

  createAccountButton.disabled = true;
  signInLink.setAttribute("aria-disabled", "true");
  demoButton.disabled = true;
  ssoButton.disabled = true;
  createAccountButton.setAttribute("aria-busy", "true");
  createAccountButton.querySelector("span").textContent = signInMode ? "Signing in…" : "Creating account…";
  showIntegrationMessage("Connecting to KognitPod. The server may be waking up, so this may take a moment.");

  const previousToken = api.token;
  try {
    if (signInMode) {
      await api.login(emailInput.value.trim(), passwordInput.value);
    } else {
      await api.register({
        name: nameInput.value.trim(),
        email: emailInput.value.trim(),
        password: passwordInput.value,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
      });
    }

    let tokenStored = false;
    try {
      tokenStored = Boolean(api.token) && api.isTokenPersisted();
    } catch (error) {
      console.error("Could not verify session storage:", error);
    }
    if (!tokenStored) {
      api.token = previousToken;
      throw new Error(signInMode
        ? "Signed in, but this browser could not save your session. Enable browser storage and try again."
        : "Account created, but this browser could not save your session. Enable browser storage, then sign in.");
    }
    try {
      sessionStorage.removeItem("kognitpod-demo-mode");
    } catch (error) {
      throw new Error(signInMode
        ? "Signed in, but this browser could not exit demo mode. Enable browser session storage and try again."
        : "Account created, but this browser could not exit demo mode. Enable browser session storage, then sign in.");
    }
    passwordInput.value = "";
    window.location.assign("./consent.html");
  } catch (error) {
    showIntegrationMessage(error instanceof ApiError && error.status >= 500
      ? "The KognitPod server had a problem. Please try again in a moment."
      : error instanceof Error
      ? error.message
      : "Something went wrong. Please try again.");
  } finally {
    createAccountButton.disabled = false;
    createAccountButton.removeAttribute("aria-busy");
    createAccountButton.querySelector("span").textContent = signInMode ? "Sign in" : "Create account";
    signInLink.removeAttribute("aria-disabled");
    demoButton.disabled = false;
    ssoButton.disabled = false;
  }
});

ssoButton.addEventListener("click", () => {
  showIntegrationMessage("University SSO isn't connected yet.");
});

demoButton.addEventListener("click", () => {
  try {
    sessionStorage.setItem("kognitpod-demo-mode", "true");
  } catch (error) {
    showIntegrationMessage("Demo mode requires browser session storage. Please enable it and try again.");
    console.error("Could not start demo mode:", error);
    return;
  }
  demoButton.disabled = true;
  demoButton.setAttribute("aria-busy", "true");
  showIntegrationMessage("Demo mode — no account created. Your information has not been registered.");
  window.setTimeout(() => {
    window.location.assign("./consent.html");
  }, 700);
});

signInLink.addEventListener("click", (event) => {
  event.preventDefault();
  if (signInLink.getAttribute("aria-disabled") === "true") return;
  signInMode = !signInMode;
  nameGroup.hidden = signInMode;
  nameInput.required = !signInMode;
  passwordInput.autocomplete = signInMode ? "current-password" : "new-password";
  passwordInput.placeholder = signInMode ? "Your password" : "At least 8 characters";
  createAccountButton.querySelector("span").textContent = signInMode ? "Sign in" : "Create account";
  authSwitchPrompt.textContent = signInMode ? "New to KognitPod?" : "Already have an account?";
  signInLink.textContent = signInMode ? "Create account" : "Sign in";
  signInLink.href = signInMode ? "#register" : "#sign-in";
  [nameInput, emailInput, passwordInput].forEach((input) => input.removeAttribute("aria-invalid"));
  nameError.textContent = "";
  emailError.textContent = "";
  passwordError.textContent = "";
  formMessage.textContent = "";
  emailInput.focus();
});

if (location.hash === "#sign-in") signInLink.click();