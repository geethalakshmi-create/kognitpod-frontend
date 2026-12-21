class KognitPodBrand extends HTMLElement {
  connectedCallback() {
    const link = document.createElement("a");
    link.className = "brand";
    link.href = this.getAttribute("href") || "./";
    link.setAttribute("aria-label", "KognitPod home");

    const mark = document.createElement("img");
    mark.className = "brand-mark";
    mark.src = this.getAttribute("mark-src") || "assets/kognitpod-mark.svg";
    mark.width = 26;
    mark.height = 26;
    mark.alt = "";

    const name = document.createElement("span");
    name.className = "brand-name";
    name.textContent = "KognitPod";

    link.append(mark, name);
    this.replaceChildren(link);
  }
}

customElements.define("kognitpod-brand", KognitPodBrand);

function createGlobalNavLink(href, label, iconId, className) {
  const link = document.createElement("a");
  link.className = `global-nav-action ${className}`;
  link.href = href;
  link.setAttribute("aria-label", label);
  if (className === "global-nav-search") link.title = label;

  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.classList.add("global-nav-icon");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `assets/app-icons.svg#${iconId}`);
  icon.append(use);
  link.append(icon);

  if (className === "global-nav-subjects") {
    const text = document.createElement("span");
    text.textContent = label;
    link.append(text);
  }

  return link;
}

function mountGlobalNavigation() {
  // Timetable setup is an onboarding step unless opened from Settings (?reimport=1).
  if (location.pathname.includes("import-timetable") && !new URLSearchParams(location.search).has("reimport")) return;

  const shell = document.querySelector("main.application-shell");
  if (!shell || shell.querySelector(":scope > .global-top-nav")) return;

  const oldHeader = [...shell.querySelectorAll("header")]
    .find((header) => header.querySelector("kognitpod-brand"));
  let brand = oldHeader?.querySelector("kognitpod-brand") || document.createElement("kognitpod-brand");
  const path = location.pathname.split("/").pop();
  const home = !path || path === "index.html"
    ? "./"
    : ["consent.html", "pair-pendant.html"].includes(path)
      ? "index.html"
      : "today.html";
  brand.setAttribute("href", home);

  if (oldHeader) {
    oldHeader.querySelectorAll('a[href="search.html"], a[href="subjects.html"]').forEach((link) => link.remove());
    brand.remove();
    if (!oldHeader.textContent.trim() && !oldHeader.querySelector("a, button, input")) oldHeader.remove();
  }

  const nav = document.createElement("header");
  nav.className = "global-top-nav";
  nav.setAttribute("aria-label", "Global navigation");
  nav.append(
    brand,
    createGlobalNavLink("search.html", "Search", "search", "global-nav-search"),
    createGlobalNavLink("subjects.html", "Subjects", "subjects", "global-nav-subjects")
  );
  shell.insertBefore(nav, shell.firstChild);

  document.querySelectorAll('.app-desktop-sidebar a[href="subjects.html"]').forEach((link) => link.remove());
}

mountGlobalNavigation();