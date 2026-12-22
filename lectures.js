import { api } from "./src/api/client.js";
import { ApiError } from "./src/api/kognitpod-api.js";
import { isAccountMode } from "./src/api/screen-mode.js";

const filterButtons = document.querySelectorAll("[data-course-filter]");
const allChip = document.querySelector("#all-lectures-chip");
const listContainer = document.querySelector("#lecture-list");
const searchInput = document.querySelector("#lecture-search");
const dateButton = document.querySelector("#lecture-date-button");
const dateValue = document.querySelector("#lecture-date-value");
const clearFiltersButton = document.querySelector("#clear-lecture-filters");
const emptyClearButton = document.querySelector("#empty-clear-filters");
const emptyMessage = document.querySelector("#empty-lectures");

let lectureCards = [];
let dayGroups = [];
let activeCourse = "all";
let activeDate = null;

const dateLabelFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric"
});

const dayHeadingFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric"
});

function updateDateLabel() {
  if (!activeDate) {
    dateValue.textContent = "All dates";
    return;
  }
  const [year, month, day] = activeDate.split("-").map(Number);
  dateValue.textContent = dateLabelFormat.format(new Date(year, month - 1, day));
}

function formatDuration(seconds) {
  if (!seconds) return "0 min";
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} min`;
}

function filterLectures() {
  const query = searchInput.value.trim().toLowerCase();
  let visibleCount = 0;

  for (const card of lectureCards) {
    const matchesCourse = activeCourse === "all" || card.dataset.course === activeCourse;
    const matchesDate = !activeDate || card.dataset.iso === activeDate;
    const matchesQuery = !query || card.dataset.search.includes(query);
    card.hidden = !(matchesCourse && matchesDate && matchesQuery);
    if (!card.hidden) visibleCount += 1;
  }

  for (const group of dayGroups) {
    group.hidden = !group.querySelector(".lecture-card:not([hidden])");
  }

  emptyMessage.classList.toggle("visible", visibleCount === 0);
}

function clearFilters() {
  activeCourse = "all";
  activeDate = null;
  searchInput.value = "";
  filterButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.courseFilter === "all"));
  });
  updateDateLabel();
  filterLectures();
}

function openDatePicker() {
  if (!window.KognitPodDatePicker) return;

  const lectureDates = lectureCards.map((card) => card.dataset.iso).filter(Boolean).sort();

  dateButton.setAttribute("aria-expanded", "true");
  window.KognitPodDatePicker.open({
    value: activeDate,
    viewDate: lectureDates[lectureDates.length - 1],
    marked: lectureDates,
    markedLabel: "has lectures",
    returnFocus: dateButton,
    onConfirm(iso) {
      activeDate = iso;
      updateDateLabel();
      filterLectures();
    },
    onClose() {
      dateButton.setAttribute("aria-expanded", "false");
    }
  });
}

function renderAccountLectures(sessions) {
  if (!listContainer) return;

  listContainer.innerHTML = "";
  lectureCards = [];
  dayGroups = [];

  if (allChip) {
    allChip.textContent = `All (${sessions.length})`;
  }

  const byDate = new Map();
  for (const s of sessions) {
    const iso = (s.started_at || "").slice(0, 10) || "unknown";
    if (!byDate.has(iso)) byDate.set(iso, []);
    byDate.get(iso).push(s);
  }

  for (const [iso, items] of byDate) {
    const section = document.createElement("section");
    section.className = "lecture-day-group";

    const heading = document.createElement("h2");
    heading.className = "lecture-day-heading";
    if (iso !== "unknown") {
      const [y, m, d] = iso.split("-").map(Number);
      heading.textContent = dayHeadingFormat.format(new Date(y, m - 1, d));
    } else {
      heading.textContent = "Recent lectures";
    }
    section.appendChild(heading);

    for (const s of items) {
      const card = document.createElement("a");
      card.className = "lecture-card app-card";
      card.href = `lecture-detail.html?id=${encodeURIComponent(s.id)}&from=lectures`;
      card.dataset.course = s.subject_id || "general";
      card.dataset.iso = iso;
      card.dataset.search = `${s.title || ""} ${s.status || ""}`.toLowerCase();

      const statusLabel = s.status ? s.status.charAt(0).toUpperCase() + s.status.slice(1) : "Ready";
      const statusClass = s.status === "ready" ? "ready" : "warning";
      const tracks = s.chunk_count ?? 0;

      card.innerHTML = `
        <div class="lecture-card-top">
          <span class="lecture-course">${s.subject_id || "General"}</span>
          <span class="lecture-status ${statusClass}">${statusLabel}</span>
        </div>
        <h3>${s.title || "Untitled lecture"}</h3>
        <div class="lecture-card-meta">
          <span>${formatDuration(s.duration_s)}</span>
          <span>${tracks} audio track${tracks === 1 ? "" : "s"}</span>
        </div>
      `;

      section.appendChild(card);
      lectureCards.push(card);
    }

    listContainer.appendChild(section);
    dayGroups.push(section);
  }

  filterLectures();
}

filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    activeCourse = button.dataset.courseFilter;
    filterButtons.forEach((item) => {
      item.setAttribute("aria-pressed", String(item === button));
    });
    filterLectures();
  });
});

searchInput.addEventListener("input", filterLectures);
dateButton.addEventListener("click", openDatePicker);
clearFiltersButton.addEventListener("click", clearFilters);
emptyClearButton.addEventListener("click", clearFilters);

updateDateLabel();

async function syncAccountLectures() {
  if (!isAccountMode()) {
    filterLectures();
    return;
  }
  try {
    const sessions = await api.sessions.list();
    if (!Array.isArray(sessions)) return;
    renderAccountLectures(sessions);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return;
    console.error("Failed to load account lectures:", error);
  }
}

syncAccountLectures();