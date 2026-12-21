import { listTasks, setTaskCompletion } from "./src/stores/task-store.js";
import { loadLocalTimetable } from "./src/stores/timetable-store.js";
import { api } from "./src/api/client.js";
import { isAccountMode } from "./src/api/screen-mode.js";
import { useAccountTasks, listAccountTasks } from "./src/api/task-data.js";
import { ApiError } from "./src/api/kognitpod-api.js";

const todayFeedback = document.querySelector("#today-feedback");
const todayTaskList = document.querySelector("#today-task-list");
const todayTaskEmpty = document.querySelector("#today-task-empty");
const offlineBanner = document.querySelector("#today-offline-banner");

function formatTime(value) {
  const [hours, minutes] = value.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${period}`;
}

function renderNeedsCheck(sessions) {
  const countLabel = document.querySelector("#check-count-label");
  const courseEl = document.querySelector("#check-course");
  const titleEl = document.querySelector("#check-title");
  const descEl = document.querySelector("#check-description");
  const actionEl = document.querySelector("#check-action");
  if (!titleEl) return;

  // Collect all flags across recorded sessions
  const allFlags = [];
  for (const session of sessions) {
    const flags = Array.isArray(session.note?.flags)
      ? session.note.flags
      : Array.isArray(session.flags)
        ? session.flags
        : [];
    for (const flag of flags) {
      allFlags.push({ flag, session });
    }
  }

  if (!allFlags.length) {
    if (countLabel) countLabel.textContent = "0 items";
    if (courseEl) courseEl.textContent = "All caught up";
    titleEl.textContent = "Nothing needs your check";
    if (descEl) descEl.textContent = "No flagged transcript or board issues in your recent lectures.";
    if (actionEl) actionEl.hidden = true;
    return;
  }

  const { flag, session } = allFlags[0];
  if (countLabel) {
    countLabel.textContent = `${allFlags.length} item${allFlags.length === 1 ? "" : "s"}`;
  }
  if (courseEl) {
    courseEl.textContent = session.subject_name || session.subject_id || session.title || "Lecture";
  }
  titleEl.textContent = flag.issue || "Verify transcript";
  if (descEl) {
    const quotePart = flag.quote ? `Heard: "${flag.quote}"` : "";
    const suggestionPart = flag.suggestion ? `Suggestion: ${flag.suggestion}` : "";
    descEl.textContent = [quotePart, suggestionPart].filter(Boolean).join(" · ") || "Open this lecture to verify the flagged section.";
  }
  if (actionEl) {
    actionEl.href = `lecture-detail.html?id=${encodeURIComponent(session.id)}&from=today#check-this`;
    actionEl.textContent = "Review";
    actionEl.hidden = false;
  }
}

async function renderDueCards() {
  const countEl = document.querySelector("#due-count");
  const metaEl = document.querySelector("#due-summary-meta");
  if (!countEl || !metaEl) return;

  if (!isAccountMode()) {
    countEl.textContent = "0";
    metaEl.textContent = "Sign in to see due cards";
    return;
  }

  try {
    const response = await api.cards.list({ due: true });
    const cards = Array.isArray(response) ? response : (response?.items || []);
    countEl.textContent = String(cards.length);

    if (!cards.length) {
      metaEl.textContent = "All caught up for today";
      return;
    }

    const subjects = new Set(
      cards.map((c) => c.subject_name || c.subject || c.session_title || c.topic || "General")
    );
    metaEl.textContent = `Review workload · ${subjects.size} ${subjects.size === 1 ? "topic" : "topics"}`;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return;
    console.error("Could not load due cards:", error);
    countEl.textContent = "—";
    metaEl.textContent = "Could not load card count";
  }
}

async function renderNextClass() {
  const sourceLabel = document.querySelector("#up-next-source-label");
  const course = document.querySelector("#up-next-course");
  const time = document.querySelector("#up-next-time");
  const title = document.querySelector("#up-next-title");
  const details = document.querySelector("#up-next-details");
  const openLink = document.querySelector(".up-next-card .text-action");

  // 1. Grab the user's saved timetable and find the next class by day & hour
  const saved = loadLocalTimetable();
  let nextClass = null;
  let dayLabel = "Today";

  if (saved?.classes?.length) {
    const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const now = new Date();
    const todayName = days[now.getDay()];
    const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const classes = saved.classes;

    nextClass = classes
      .filter((entry) => entry.days.includes(todayName) && entry.end > currentTime)
      .sort((a, b) => a.start.localeCompare(b.start))[0];

    if (!nextClass) {
      for (let offset = 1; offset <= 7 && !nextClass; offset += 1) {
        const dayName = days[(now.getDay() + offset) % 7];
        nextClass = classes
          .filter((entry) => entry.days.includes(dayName))
          .sort((a, b) => a.start.localeCompare(b.start))[0];
        if (nextClass) dayLabel = offset === 1 ? "Tomorrow" : dayName;
      }
    }
  }

  // 2. Fetch real recorded lectures from the backend
  let sessions = [];
  if (isAccountMode()) {
    try {
      const response = await api.sessions.list();
      sessions = Array.isArray(response) ? response : (response?.items || []);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      console.error("Could not load lectures for Up next:", error);
    }
  }

  // Update "Needs your check" from the same fetched sessions
  renderNeedsCheck(sessions);

  // 3. If we have a next class from the timetable, pair it with the LAST lecture of that same subject
  if (nextClass) {
    const subjectName = nextClass.subject.trim();
    const subjectLower = subjectName.toLowerCase();

    const lastMatch = sessions.find((s) => {
      const sSub = (s.subject_name || s.subject_id || "").toLowerCase();
      const sTitle = (s.title || "").toLowerCase();
      return sSub === subjectLower || sSub.includes(subjectLower) || sTitle.includes(subjectLower);
    });

    if (sourceLabel) {
      sourceLabel.textContent = lastMatch ? "From timetable · last class linked" : "From your timetable";
      sourceLabel.hidden = false;
    }

    course.textContent = subjectName;
    time.textContent = `${dayLabel} · ${formatTime(nextClass.start)}`;

    if (lastMatch) {
      title.textContent = lastMatch.title || `Last ${subjectName} class`;
      details.textContent = [
        nextClass.location,
        lastMatch.summary
          ? lastMatch.summary.slice(0, 90) + (lastMatch.summary.length > 90 ? "…" : "")
          : "Review your last recorded lecture before class."
      ].filter(Boolean).join(" · ");
      openLink.href = `lecture-detail.html?id=${encodeURIComponent(lastMatch.id)}&from=today`;
      openLink.textContent = "Open last lecture";
      openLink.hidden = false;
    } else {
      title.textContent = subjectName;
      details.textContent = [
        nextClass.location,
        "No previous lecture recorded for this subject yet."
      ].filter(Boolean).join(" · ");
      openLink.href = "record-processing.html";
      openLink.textContent = "Record this class";
      openLink.hidden = false;
    }
    return;
  }

  // 4. Fallback if no timetable is saved yet: show the latest recorded lecture
  const latest = sessions[0];
  if (latest) {
    if (sourceLabel) {
      sourceLabel.textContent = "Latest lecture";
      sourceLabel.hidden = false;
    }
    course.textContent = latest.subject_name || latest.subject_id || "General";
    time.textContent = latest.started_at
      ? new Date(latest.started_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })
      : "";
    title.textContent = latest.title || "Untitled lecture";
    details.textContent = latest.summary
      ? latest.summary.slice(0, 100) + (latest.summary.length > 100 ? "…" : "")
      : "Open to review your notes and concepts.";
    openLink.href = `lecture-detail.html?id=${encodeURIComponent(latest.id)}&from=today`;
    openLink.textContent = "Open lecture";
    openLink.hidden = false;
    return;
  }

  // 5. Clean empty state
  if (sourceLabel) sourceLabel.hidden = true;
  course.textContent = "Up next";
  time.textContent = "Nothing scheduled";
  title.textContent = "You're clear for now";
  details.textContent = "Add your timetable or record a lecture to see what's next.";
  openLink.href = "record-processing.html";
  openLink.textContent = "Record a lecture";
  openLink.hidden = false;
}

async function renderTodayTasks() {
  let accountMode;
  let tasks;
  try {
    accountMode = useAccountTasks();
    if (accountMode) {
      todayTaskEmpty.hidden = false;
      todayTaskEmpty.textContent = "Loading tasks…";
    }
    tasks = (accountMode ? await listAccountTasks() : listTasks()).filter((task) => task.dueGroup === "today");
  } catch (error) {
    todayTaskList.querySelectorAll(".task-row").forEach((row) => row.remove());
    todayTaskEmpty.hidden = false;
    todayTaskEmpty.textContent = error instanceof ApiError || error instanceof Error ? error.message : "Could not load tasks.";
    return;
  }
  if (accountMode) todayTaskEmpty.textContent = "No tasks due today.";
  todayTaskEmpty.hidden = tasks.length > 0;
  todayTaskList.querySelectorAll(".task-row").forEach((row) => row.remove());

  for (const task of tasks) {
    const row = document.createElement("label");
    row.className = "task-row";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.name = task.id;
    checkbox.checked = task.completed;
    const visual = document.createElement("span");
    visual.className = "task-checkbox";
    visual.setAttribute("aria-hidden", "true");
    const check = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    check.setAttribute("viewBox", "0 0 16 16");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "m3.5 8.2 3 3 6-6.2");
    check.append(path);
    visual.append(check);
    const copy = document.createElement("span");
    copy.className = "task-copy";
    const title = document.createElement("strong");
    title.textContent = task.title;
    const meta = document.createElement("small");
    meta.textContent = `${task.course} · ${task.dueLabel}`;
    copy.append(title, meta);
    row.append(checkbox, visual, copy);
    checkbox.addEventListener("change", async () => {
      if (accountMode) {
        checkbox.disabled = true;
        try {
          await api.tasks.update(task.id, { done: checkbox.checked });
          task.completed = checkbox.checked;
          todayFeedback.textContent = `${task.title} updated.`;
        } catch (error) {
          checkbox.checked = task.completed;
          todayFeedback.textContent = error instanceof ApiError || error instanceof Error ? error.message : "Could not update the task.";
        } finally {
          checkbox.disabled = false;
          todayFeedback.hidden = false;
        }
        return;
      }
      const saved = setTaskCompletion(task.id, checkbox.checked);
      todayFeedback.textContent = saved
        ? `${task.title} updated in this browser only.`
        : "This browser could not save the task change. It has not synced to an account.";
      todayFeedback.hidden = false;
    });
    todayTaskList.append(row);
  }
}

renderTodayTasks();
renderNextClass();
renderDueCards();

function renderStudyBlocks() {
  const container = document.querySelector("#today-study-blocks");
  if (!container) return;
  const section = container.closest(".today-section");
  const grid = document.querySelector(".today-dashboard-grid");
  let blocks = [];
  try {
    const stored = JSON.parse(localStorage.getItem("kognitpod-study-plan-v1") || "null");
    blocks = Array.isArray(stored?.blocks) ? stored.blocks : [];
  } catch (error) {
    console.error("Could not load today's study blocks:", error);
    container.textContent = "Study blocks could not be loaded from this browser.";
    return;
  }
  const todayName = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][new Date().getDay()];
  const todayBlocks = blocks.filter((block) => block && block.day === todayName && ["planned", "moved"].includes(block.status));
  grid.classList.toggle("has-study-blocks", todayBlocks.length > 0);
  if (todayBlocks.length) grid.insertBefore(section, grid.querySelector(".due-summary"));
  if (!todayBlocks.length) {
    const empty = document.createElement("p");
    empty.className = "task-list-empty";
    empty.textContent = "No study blocks planned for today.";
    container.replaceChildren(empty);
    return;
  }
  container.replaceChildren(...todayBlocks.map((block) => {
    const row = document.createElement("div");
    row.className = "tomorrow-row";
    const mark = document.createElement("span");
    mark.className = "tomorrow-mark";
    mark.setAttribute("aria-hidden", "true");
    const copy = document.createElement("p");
    const title = document.createElement("strong");
    title.textContent = block.subject || "Study";
    const details = document.createElement("small");
    details.textContent = `${block.start}–${block.end}${block.owner === "yours" ? " · Yours" : " · Personal study block"}`;
    copy.append(title, details);
    row.append(mark, copy);
    return row;
  }));
}
renderStudyBlocks();

function updateOfflineBanner() {
  offlineBanner.hidden = navigator.onLine;
}

window.addEventListener("online", updateOfflineBanner);
window.addEventListener("offline", updateOfflineBanner);
updateOfflineBanner();

document.querySelectorAll("[data-notice]").forEach((button) => {
  button.addEventListener("click", () => {
    todayFeedback.textContent = button.dataset.notice;
    todayFeedback.hidden = false;
  });
});