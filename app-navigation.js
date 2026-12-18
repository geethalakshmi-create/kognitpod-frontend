const navigationItems = [
  { id: "today", label: "Today", icon: "today", href: "today.html" },
  { id: "lectures", label: "Lectures", icon: "lectures", href: "lectures.html" },
  { id: "cards", label: "Cards", icon: "cards", href: "cards-review.html" },
  { id: "tasks", label: "Tasks", icon: "tasks", href: "tasks.html" },
  { id: "me", label: "Me", icon: "person", href: "settings.html" }
];

class KognitPodBottomNav extends HTMLElement {
  connectedCallback() {
    const active = this.getAttribute("active");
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

      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.classList.add("app-icon");
      icon.setAttribute("aria-hidden", "true");
      const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      use.setAttribute("href", `assets/app-icons.svg#${item.icon}`);
      icon.append(use);

      const label = document.createElement("span");
      label.textContent = itemLabel;
      control.append(icon, label);
      nav.append(control);
    }

    const status = document.createElement("p");
    status.className = "app-nav-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.hidden = true;

    this.replaceChildren(nav, status);

    if (!document.querySelector(".app-desktop-sidebar")) {
      const desktopNav = document.createElement("aside");
      desktopNav.className = "app-desktop-sidebar";
      desktopNav.setAttribute("aria-label", "Desktop application navigation");
      const desktopItems = [
        ["Today", "today.html"],
        ["Lectures", "lectures.html"],
        ["Cards", "cards-review.html"],
        ["Tasks", "tasks.html"],
        ["Me", "settings.html"],
        ["Ask", "ask-your-notes.html"],
        ["Subjects", "subjects.html"]
      ];
      for (const [label, href] of desktopItems) {
        const link = document.createElement("a");
        link.href = href;
        link.textContent = label;
        if ((active === "today" && href === "today.html") ||
            (active === "lectures" && href === "lectures.html") ||
            (active === "cards" && href === "cards-review.html") ||
            (active === "tasks" && href === "tasks.html") ||
            (active === "me" && href === "settings.html") ||
            (href === "subjects.html" && location.pathname.endsWith("subjects.html")) ||
            (href === "subjects.html" && location.pathname.endsWith("subject.html"))) {
          link.setAttribute("aria-current", "page");
        }
        desktopNav.append(link);
      }
      this.prepend(desktopNav);
    }

    nav.addEventListener("click", (event) => {
      const pendingButton = event.target.closest("[data-pending-view]");
      if (!pendingButton) return;
      status.textContent = `${pendingButton.dataset.pendingView} view isn't implemented in this preview.`;
      status.hidden = false;
    });
  }
}

customElements.define("kognitpod-bottom-nav", KognitPodBottomNav);
