/* ==========================================================================
   KognitPod: app-navigation.js
   Phone: bottom tab bar (Today, Lectures, Cards, Tasks, Me) + floating Record
          button on Today and Lectures.
   Desktop: left sidebar with the same five items, then Study tools
          (Subjects, Ask your notes).
   Needs these ids in assets/app-icons.svg:
   today, lectures, cards, tasks, person, microphone, subjects, ask
   ========================================================================== */

const SVG_NS = "http://www.w3.org/2000/svg";

const navigationItems = [
  { id: "today", label: "Today", icon: "today", href: "today.html" },
  { id: "lectures", label: "Lectures", icon: "lectures", href: "lectures.html" },
  { id: "cards", label: "Cards", icon: "cards", href: "cards-review.html" },
  { id: "tasks", label: "Tasks", icon: "tasks", href: "tasks.html" },
  { id: "me", label: "Me", icon: "person", href: "settings.html" }
];

const desktopMainItems = navigationItems;

const desktopStudyItems = [
  { id: "subjects", label: "Subjects", icon: "subjects", href: "subjects.html" },
  { id: "ask", label: "Ask your notes", icon: "ask", href: "ask-your-notes.html" }
];

function getRouteName() {
  return location.pathname.split("/").pop() || "index.html";
}

function getActiveNavigationId() {
  const routeItems = {
    "today.html": "today",
    "lectures.html": "lectures",
    "lecture-detail.html": "lectures",
    "record-processing.html": "lectures",
    "processing.html": "lectures",
    "cards-review.html": "cards",
    "mock-test-review.html": "cards",
    "tasks.html": "tasks",
    "calendar.html": "tasks",
    "study-plan.html": "tasks",
    "insights.html": "tasks",
    "settings.html": "me",
    "pair-pendant.html": "me",
    "import-timetable.html": "me",
    "subjects.html": "subjects",
    "subject.html": "subjects",
    "ask-your-notes.html": "ask"
  };

  return routeItems[getRouteName()] || null;
}

function createIcon(name) {
  const icon = document.createElementNS(SVG_NS, "svg");
  icon.classList.add("app-icon");
  icon.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `assets/app-icons.svg#${name}`);
  icon.append(use);
  return icon;
}

class KognitPodBottomNav extends HTMLElement {
  connectedCallback() {
    const active = getActiveNavigationId();

    /* ----- Phone: bottom tab bar ----- */
    const nav = document.createElement("nav");
    nav.className = "app-bottom-nav";
    nav.setAttribute("aria-label", "Main navigation");

    for (const item of navigationItems) {
      const itemLabel = item.id === "me"
        ? this.getAttribute("more-label") || item.label
        : item.label;
      const control = document.createElement(item.href ? "a" : "button");
      control.className = "app-nav-item";
      if (item.href) {
        control.href = item.href;
      } else {
        control.type = "button";
        control.dataset.pendingView = itemLabel;
      }
      if (item.id === active) control.setAttribute("aria-current", "page");

      const label = document.createElement("span");
      label.textContent = itemLabel;
      control.append(createIcon(item.icon), label);
      nav.append(control);
    }

    const status = document.createElement("p");
    status.className = "app-nav-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.hidden = true;

    /* ----- Desktop: sidebar ----- */
    const sidebars = [...document.querySelectorAll(".app-desktop-sidebar")];
    const desktopNav = sidebars.shift() || document.createElement("aside");
    for (const duplicate of sidebars) duplicate.remove();
    desktopNav.className = "app-desktop-sidebar";
    desktopNav.setAttribute("aria-label", "Desktop application navigation");
    desktopNav.replaceChildren();

    const brand = document.createElement("a");
    brand.className = "app-desktop-brand";
    brand.href = "today.html";
    brand.setAttribute("aria-label", "KognitPod home");

    const mark = document.createElement("img");
    mark.src = "assets/kognitpod-mark.svg";
    mark.width = 28;
    mark.height = 28;
    mark.alt = "";

    const name = document.createElement("span");
    name.textContent = "KognitPod";
    brand.append(mark, name);

    const record = document.createElement("a");
    record.className = "app-desktop-record";
    record.href = "record-processing.html";
    const recordLabel = document.createElement("span");
    recordLabel.textContent = "Record a lecture";
    record.append(createIcon("microphone"), recordLabel);

    desktopNav.append(brand, record);

    const addDesktopLink = (item) => {
      const link = document.createElement("a");
      link.href = item.href;
      const label = document.createElement("span");
      label.textContent = item.label;
      link.append(createIcon(item.icon), label);
      if (item.id === active) link.setAttribute("aria-current", "page");
      desktopNav.append(link);
    };

    desktopMainItems.forEach(addDesktopLink);

    const groupLabel = document.createElement("p");
    groupLabel.className = "app-desktop-group-label";
    groupLabel.textContent = "Study tools";
    desktopNav.append(groupLabel);

    desktopStudyItems.forEach(addDesktopLink);

    const children = [desktopNav, nav, status];

    /* ----- Phone: floating Record button on Today and Lectures ----- */
    const route = getRouteName();
    if (route === "today.html" || route === "lectures.html") {
      const fab = document.createElement("a");
      fab.className = "app-fab-record";
      fab.href = "record-processing.html";
      const fabLabel = document.createElement("span");
      fabLabel.textContent = "Record";
      fab.append(createIcon("microphone"), fabLabel);
      children.push(fab);
    }

    this.replaceChildren(...children);

    nav.addEventListener("click", (event) => {
      const pendingButton = event.target.closest("[data-pending-view]");
      if (!pendingButton) return;
      status.textContent = `${pendingButton.dataset.pendingView} view isn't implemented in this preview.`;
      status.hidden = false;
    });
  }
}

customElements.define("kognitpod-bottom-nav", KognitPodBottomNav);

function mountNavigationHost() {
  // Timetable setup is an onboarding step unless opened from Settings (?reimport=1).
  if (location.pathname.includes("import-timetable") && !new URLSearchParams(location.search).has("reimport")) return;

  const root = document.querySelector("main.application-shell");
  if (!root || root.querySelector("kognitpod-bottom-nav")) return;

  root.append(document.createElement("kognitpod-bottom-nav"));
}

mountNavigationHost();