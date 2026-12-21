import { api } from "./src/api/client.js";
import { ApiError } from "./src/api/kognitpod-api.js";
import { isAccountMode } from "./src/api/screen-mode.js";

const filterButtons = document.querySelectorAll("[data-course-filter]");
const lectureCards = [...document.querySelectorAll(".lecture-card")];
const dayGroups = [...document.querySelectorAll(".lecture-day-group")];
const searchInput = document.querySelector("#lecture-search");
const dateButton = document.querySelector("#lecture-date-button");
const dateValue = document.querySelector("#lecture-date-value");
const clearFiltersButton = document.querySelector("#clear-lecture-filters");
const emptyClearButton = document.querySelector("#empty-clear-filters");
const emptyMessage = document.querySelector("#empty-lectures");

let activeCourse = "all";
let activeDate = null; // ISO string such as "2026-12-15", or null for all dates

const dateLabelFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric"
});

function updateDateLabel() {
  if (!activeDate) {
    dateValue.textContent = "All dates";
    return;
  }
  const [year, month, day] = activeDate.split("-").map(Number);
  dateValue.textContent = dateLabelFormat.format(new Date(year, month - 1, day));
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

  // Hide a day heading when none of its lectures are showing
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
    viewDate: lectureDates[lectureDates.length - 1], // open on the month of the latest lecture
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

// Recording starts from the floating Record button (phone) or the sidebar button (desktop),
// both added by app-navigation.js, so this page has no Record button of its own.
updateDateLabel();
filterLectures();

async function syncAccountLectures() {
  if (!isAccountMode()) return;
  try {
    const sessions = await api.sessions.list();
    if (!Array.isArray(sessions)) return;
    filterLectures();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return;
    console.error("Failed to load account lectures:", error);
  }
}

syncAccountLectures();
