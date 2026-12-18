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

function setFieldError(input, messageElement, message) {
  input.setAttribute("aria-invalid", String(Boolean(message)));
  messageElement.textContent = message;
}

function validateForm() {
  const name = nameInput.value.trim();
  const email = emailInput.value.trim();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const passwordValid = passwordInput.value.length >= 10;

  setFieldError(nameInput, nameError, !name ? "Enter your name." : "");
  setFieldError(emailInput, emailError, !email ? "Enter your university email." : !emailValid ? "Enter a valid email address." : "");
  setFieldError(passwordInput, passwordError, !passwordInput.value ? "Enter a password." : !passwordValid ? "Use at least 10 characters." : "");

  return Boolean(name) && emailValid && passwordValid;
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

form.addEventListener("submit", (event) => {
  event.preventDefault();
  formMessage.textContent = "";

  if (!validateForm()) {
    const firstInvalidField = form.querySelector('[aria-invalid="true"]');
    firstInvalidField?.focus();
    return;
  }

  createAccountButton.disabled = true;
  createAccountButton.setAttribute("aria-busy", "true");
  createAccountButton.querySelector("span").textContent = "Checking…";

  requestAnimationFrame(() => {
    createAccountButton.disabled = false;
    createAccountButton.removeAttribute("aria-busy");
    createAccountButton.querySelector("span").textContent = "Create account";
    showIntegrationMessage("Account creation isn't connected yet. No account was created.");
  });
});

document.querySelector("#sso-button").addEventListener("click", () => {
  showIntegrationMessage("University SSO isn't connected yet.");
});

document.querySelector("#demo-mode-button").addEventListener("click", (event) => {
  const demoButton = event.currentTarget;
  demoButton.disabled = true;
  demoButton.setAttribute("aria-busy", "true");
  showIntegrationMessage("Demo mode — no account created. Your information has not been registered.");
  window.setTimeout(() => {
    window.location.assign("./consent.html");
  }, 700);
});

document.querySelector("#sign-in-link").addEventListener("click", (event) => {
  event.preventDefault();
  showIntegrationMessage("The sign-in screen will be available here soon.");
});