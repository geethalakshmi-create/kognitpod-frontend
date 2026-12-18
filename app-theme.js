const themeButtons = document.querySelectorAll("[data-theme-choice]");
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

function readThemePreference() {
  try {
    return localStorage.getItem("kognitpod-theme") || "dark";
  } catch {
    return "dark";
  }
}

function applyTheme(preference) {
  const resolvedTheme = preference === "system"
    ? (systemTheme.matches ? "dark" : "light")
    : preference;

  document.body.classList.toggle("app-dark", resolvedTheme === "dark");
  document.body.classList.toggle("app-light", resolvedTheme === "light");
  document.body.dataset.themePreference = preference;

  for (const button of themeButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.themeChoice === preference));
  }
}

let themePreference = readThemePreference();
applyTheme(themePreference);

themeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    themePreference = button.dataset.themeChoice;
    try {
      localStorage.setItem("kognitpod-theme", themePreference);
    } catch {
      // Theme selection remains available for this page session.
    }
    applyTheme(themePreference);
  });
});

systemTheme.addEventListener?.("change", () => {
  if (themePreference === "system") applyTheme(themePreference);
});
