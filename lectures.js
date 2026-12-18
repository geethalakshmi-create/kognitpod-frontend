const filterButtons = document.querySelectorAll("[data-course-filter]");
const lectureCards = [...document.querySelectorAll(".lecture-card")];
const searchButton = document.querySelector("#toggle-search");
const searchInput = document.querySelector("#lecture-search");
const dateFilter = document.querySelector("#lecture-date-filter");
const clearFiltersButton = document.querySelector("#clear-lecture-filters");
const emptyMessage = document.querySelector("#empty-lectures");
const recordButton = document.querySelector("#record-button");

let activeCourse = "all";

function filterLectures() {
  const query = searchInput.value.trim().toLowerCase();
  const activeDate = dateFilter.value;
  let visibleCount = 0;

  for (const card of lectureCards) {
    const matchesCourse = activeCourse === "all" || card.dataset.course === activeCourse;
    const matchesDate = activeDate === "all" || card.dataset.date === activeDate;
    const matchesQuery = !query || card.dataset.search.includes(query);
    card.hidden = !(matchesCourse && matchesDate && matchesQuery);
    if (!card.hidden) visibleCount += 1;
  }

  emptyMessage.classList.toggle("visible", visibleCount === 0);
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

searchButton.addEventListener("click", () => {
  const isExpanded = searchButton.getAttribute("aria-expanded") === "true";
  searchButton.setAttribute("aria-expanded", String(!isExpanded));
  searchInput.hidden = isExpanded;

  if (isExpanded) {
    searchInput.value = "";
    filterLectures();
  } else {
    searchInput.focus();
  }
});

searchInput.addEventListener("input", filterLectures);
dateFilter.addEventListener("change", filterLectures);

clearFiltersButton.addEventListener("click", () => {
  activeCourse = "all";
  dateFilter.value = "all";
  searchInput.value = "";
  searchInput.hidden = true;
  searchButton.setAttribute("aria-expanded", "false");
  filterButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.courseFilter === "all"));
  });
  filterLectures();
});

recordButton.addEventListener("click", () => {
  window.location.assign("./record-processing.html");
});
