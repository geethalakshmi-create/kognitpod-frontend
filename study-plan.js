import { api } from "./src/api/client.js";
import { ApiError } from "./src/api/kognitpod-api.js";
import { isAccountMode } from "./src/api/screen-mode.js";
import { loadStudyPlan, saveStudyPlan, replanStudyBlocks, suggestedHours, suggestedReason, weekdays } from "./src/stores/study-plan-store.js";
import { loadLocalTimetable } from "./src/stores/timetable-store.js";

const emptyState = document.querySelector("#study-plan-empty");
const content = document.querySelector("#study-plan-content");
const feedback = document.querySelector("#study-plan-feedback");
let state;
let savedState;
try {
  state = loadStudyPlan();
  savedState = structuredClone(state);
} catch (error) {
  content.hidden = true;
  document.querySelector("#replan-button").disabled = true;
  feedback.textContent = `Unable to load your study plan: ${error.message}`;
}

function persist(message) {
  let saved = false;
  try {
    saveStudyPlan(state);
    savedState = structuredClone(state);
    feedback.textContent = message;
    saved = true;
  } catch (error) {
    state = structuredClone(savedState);
    feedback.textContent = `This browser could not save the Study Plan: ${error.message}`;
  }
  render();
  return saved;
}

function renderSubjects() {
  const list = document.querySelector("#subject-plan-list");
  list.replaceChildren();

  for (const subject of state.subjects) {
    const row = document.createElement("article");
    row.className = "subject-plan-row";

    const copy = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = subject.name;
    const summary = document.createElement("p");
    const hours = suggestedHours(subject, state);
    summary.textContent = `${hours}h suggested · ${suggestedReason(subject)}`;
    copy.append(title, summary);

    const fields = document.createElement("div");
    fields.className = "subject-plan-fields";

    const confidenceLabel = document.createElement("label");
    confidenceLabel.textContent = "Confidence";
    const confidence = document.createElement("select");
    confidence.setAttribute("aria-label", `Confidence for ${subject.name}`);
    const unset = document.createElement("option");
    unset.value = "";
    unset.textContent = "Not set";
    confidence.append(unset);
    for (let value = 1; value <= 5; value += 1) {
      const option = document.createElement("option");
      option.value = String(value);
      option.textContent = `${value}/5`;
      option.selected = Number(subject.confidence) === value;
      confidence.append(option);
    }

    const examLabel = document.createElement("label");
    examLabel.textContent = "Exam date";
    const exam = document.createElement("input");
    exam.type = "date";
    exam.setAttribute("aria-label", `Exam date for ${subject.name}`);
    exam.value = subject.examDate || "";

    confidence.addEventListener("change", () => {
      subject.confidence = confidence.value ? Number(confidence.value) : null;
      persist("Subject confidence saved in this browser.");
    });
    exam.addEventListener("change", () => {
      subject.examDate = exam.value;
      persist("Subject exam date saved in this browser.");
    });

    const confidenceField = document.createElement("div");
    confidenceField.append(confidenceLabel, confidence);
    const examField = document.createElement("div");
    examField.append(examLabel, exam);
    fields.append(confidenceField, examField);

    row.append(copy, fields);
    list.append(row);
  }
}

function renderFreeWindows() {
  const list = document.querySelector("#free-window-list");
  list.replaceChildren();

  for (const day of weekdays) {
    const saved = state.freeWindows[day] || { start: "18:00", end: "21:00" };
    const row = document.createElement("div");
    row.className = "free-window-row";
    const dayName = document.createElement("strong");
    dayName.textContent = day;
    const start = document.createElement("input");
    start.type = "time";
    start.value = saved.start;
    start.dataset.day = day;
    start.dataset.windowPart = "start";
    start.setAttribute("aria-label", `${day} availability start`);
    const end = document.createElement("input");
    end.type = "time";
    end.value = saved.end;
    end.dataset.day = day;
    end.dataset.windowPart = "end";
    end.setAttribute("aria-label", `${day} availability end`);
    row.append(dayName, start, end);
    list.append(row);
  }
}

function renderCollegeClasses() {
  const list = document.querySelector("#college-class-list");
  list.replaceChildren();
  const timetable = loadLocalTimetable();
  if (!timetable?.classes.length) {
    const empty = document.createElement("p");
    empty.className = "batch2-note";
    empty.textContent = "No saved classes yet. Edit your timetable to add college classes.";
    list.append(empty);
    return;
  }

  for (const entry of timetable.classes) {
    const item = document.createElement("article");
    item.className = "schedule-item";
    const title = document.createElement("h4");
    title.textContent = entry.subject;
    const details = document.createElement("p");
    details.textContent = `${(Array.isArray(entry.days) ? entry.days : []).join(", ")} · ${entry.start}–${entry.end}${entry.location ? ` · ${entry.location}` : ""}`;
    item.append(title, details);
    list.append(item);
  }
}

function statusLabel(status) {
  return status === "done" ? "Done"
    : status === "skipped" ? "Skipped"
    : status === "deleted" ? "Deleted"
    : status === "moved" ? "Moved"
    : "Planned";
}

function renderBlocks() {
  const list = document.querySelector("#study-block-list");
  list.replaceChildren();
  const visibleBlocks = state.blocks.filter((block) => block.status !== "deleted");

  if (!visibleBlocks.length) {
    const empty = document.createElement("p");
    empty.className = "batch2-note";
    empty.textContent = "No active study blocks. Add a block or re-plan the week.";
    list.append(empty);
    return;
  }

  for (const block of visibleBlocks) {
    const item = document.createElement("article");
    item.className = `schedule-item${block.owner === "yours" ? " is-yours" : ""}`;
    const title = document.createElement("h4");
    title.textContent = block.subject;
    const details = document.createElement("p");
    details.textContent = `${block.day} · ${block.start}–${block.end} · ${statusLabel(block.status)}${block.owner === "yours" ? " · Yours" : " · App-generated"}`;
    item.append(title, details);

    if (block.status !== "done" && block.status !== "deleted") {
      const actions = document.createElement("div");
      actions.className = "schedule-item-actions";

      const done = document.createElement("button");
      done.type = "button";
      done.textContent = "Done";
      done.addEventListener("click", () => { block.status = "done"; persist("Study block marked done."); });

      const skipped = document.createElement("button");
      skipped.type = "button";
      skipped.textContent = "Skip";
      skipped.addEventListener("click", () => { block.status = "skipped"; persist("Study block skipped."); });

      const move = document.createElement("button");
      move.type = "button";
      move.textContent = "Move";
      move.addEventListener("click", () => {
        if (item.querySelector(".move-block-form")) return;
        const form = document.createElement("form");
        form.className = "move-block-form";

        const day = document.createElement("select");
        day.setAttribute("aria-label", "Move block day");
        for (const weekday of weekdays) {
          const option = document.createElement("option");
          option.value = weekday;
          option.textContent = weekday;
          option.selected = weekday === block.day;
          day.append(option);
        }
        const start = document.createElement("input");
        start.type = "time";
        start.value = block.start;
        start.setAttribute("aria-label", "Move block start");
        const end = document.createElement("input");
        end.type = "time";
        end.value = block.end;
        end.setAttribute("aria-label", "Move block end");
        const save = document.createElement("button");
        save.type = "submit";
        save.textContent = "Save move";
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = "Cancel";
        cancel.addEventListener("click", () => form.remove());

        form.append(day, start, end, save, cancel);
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          if (!start.value || !end.value || start.value >= end.value) {
            details.textContent = "End time must be later than start time.";
            return;
          }
          block.day = day.value;
          block.start = start.value;
          block.end = end.value;
          block.owner = "yours";
          block.status = "moved";
          persist("Moved study block saved and marked Yours.");
        });
        item.append(form);
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "danger-action";
      remove.textContent = "Delete";
      remove.addEventListener("click", () => { block.status = "deleted"; persist("Study block deleted."); });

      actions.append(done, skipped, move, remove);
      item.append(actions);
    }

    list.append(item);
  }
}

function renderAddBlockForm() {
  const subjectSelect = document.querySelector("#add-block-subject");
  const daySelect = document.querySelector("#add-block-day");
  subjectSelect.replaceChildren();
  daySelect.replaceChildren();

  for (const subject of state.subjects) {
    const option = document.createElement("option");
    option.value = subject.id;
    option.textContent = subject.name;
    subjectSelect.append(option);
  }
  for (const day of weekdays) {
    const option = document.createElement("option");
    option.value = day;
    option.textContent = day;
    daySelect.append(option);
  }
}

function render() {
  const hasSubjects = state.subjects.length > 0;
  emptyState.hidden = hasSubjects;
  content.hidden = !hasSubjects;
  document.querySelector("#replan-button").disabled = !hasSubjects;
  if (!hasSubjects) return;

  document.querySelector("#weekly-hours").value = String(state.weeklyHours);
  document.querySelector("#weekly-hours-note").textContent = `${state.weeklyHours} hours are available for the full week. Suggested subject time is shown below.`;
  renderSubjects();
  renderFreeWindows();
  renderCollegeClasses();
  renderBlocks();
  renderAddBlockForm();
}

const weeklyHours = document.querySelector("#weekly-hours");
weeklyHours.addEventListener("change", () => {
  const value = Number(weeklyHours.value);
  if (!weeklyHours.value || !Number.isFinite(value) || value < 1 || value > 80 || value * 2 !== Math.round(value * 2)) {
    feedback.textContent = "Enter between 1 and 80 weekly study hours.";
    weeklyHours.value = String(state.weeklyHours);
    return;
  }
  state.weeklyHours = value;
  persist("Weekly study hours saved in this browser.");
});

document.querySelector("#save-free-windows").addEventListener("click", () => {
  const rows = [...document.querySelectorAll(".free-window-row")];
  const windows = { ...state.freeWindows };
  for (const row of rows) {
    const start = row.querySelector('[data-window-part="start"]');
    const end = row.querySelector('[data-window-part="end"]');
    if (!start.value || !end.value || start.value >= end.value) {
      feedback.textContent = `${start.dataset.day}: end time must be later than start time.`;
      return;
    }
    windows[start.dataset.day] = { start: start.value, end: end.value };
  }
  state.freeWindows = windows;
  persist("Free time windows saved in this browser.");
});

document.querySelector("#replan-button").addEventListener("click", () => {
  state = replanStudyBlocks(state, loadLocalTimetable()?.classes || []);
  persist("Plan updated locally. Your blocks and completed or skipped blocks were preserved.");
});

const subjectForm = document.querySelector("#subject-form");
const subjectFeedback = document.querySelector("#subject-feedback");
function openSubjectForm() {
  subjectForm.hidden = false;
  document.querySelector("#subject-name").focus();
}
document.querySelector("#add-first-subject").addEventListener("click", openSubjectForm);
document.querySelector("#add-subject").addEventListener("click", openSubjectForm);
document.querySelector("#cancel-subject").addEventListener("click", () => {
  subjectForm.reset();
  subjectForm.hidden = true;
  subjectFeedback.textContent = "";
});
subjectForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.querySelector("#subject-name").value.trim();
  if (!name || state.subjects.some((subject) => subject.name.toLowerCase() === name.toLowerCase())) {
    subjectFeedback.textContent = "Enter a new subject name.";
    return;
  }
  const confidence = document.querySelector("#subject-confidence").value;
  state.subjects.push({
    id: globalThis.crypto?.randomUUID?.() || `subject-${Date.now()}`,
    name,
    confidence: confidence ? Number(confidence) : null,
    examDate: document.querySelector("#subject-exam").value
  });
  if (persist("Subject saved in this browser.")) {
    subjectForm.reset();
    subjectForm.hidden = true;
    subjectFeedback.textContent = "";
  }
});

const addBlockButton = document.querySelector("#add-block-button");
const addBlockForm = document.querySelector("#add-block-form");
const addBlockFeedback = document.querySelector("#add-block-feedback");
addBlockButton.addEventListener("click", () => {
  addBlockForm.hidden = false;
  document.querySelector("#add-block-subject").focus();
});
document.querySelector("#cancel-add-block").addEventListener("click", () => {
  addBlockForm.hidden = true;
  addBlockFeedback.textContent = "";
});
addBlockForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const subjectId = document.querySelector("#add-block-subject").value;
  const subject = state.subjects.find((item) => item.id === subjectId);
  const day = document.querySelector("#add-block-day").value;
  const start = document.querySelector("#add-block-start").value;
  const end = document.querySelector("#add-block-end").value;
  if (!subject || !day || !start || !end || start >= end) {
    addBlockFeedback.textContent = "Choose a subject and enter a valid start and end time.";
    return;
  }
  state.blocks.push({
    id: globalThis.crypto?.randomUUID?.() || `yours-${Date.now()}`,
    subjectId: subject.id,
    subject: subject.name,
    day,
    start,
    end,
    owner: "yours",
    status: "planned"
  });
  if (persist("Added study block marked Yours.")) {
    addBlockForm.hidden = true;
    addBlockFeedback.textContent = "";
  }
});
async function loadAccountStudyPlan() {
  if (!isAccountMode()) return;

  try {
    feedback.textContent = "Loading your account Study Plan...";

    const [subjects, settings] = await Promise.all([
      api.subjects.list(),
      api.studyPlan.settings()
    ]);

    state.subjects = subjects.map((subject) => ({
      id: subject.id,
      name: subject.name,
      confidence: subject.confidence,
      examDate: subject.exam_date || ""
    }));

    if (settings.weekly_hours != null) {
      state.weeklyHours = settings.weekly_hours;
    }

    if (Array.isArray(settings.windows)) {
      state.freeWindows = Object.fromEntries(
        settings.windows.map((window) => [
          weekdays[window.weekday],
          { start: window.start, end: window.end }
        ])
      );
    }

    savedState = structuredClone(state);
    saveStudyPlan(state);
    feedback.textContent = "Account Study Plan loaded.";
    render();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return;
    feedback.textContent = `Could not load account Study Plan: ${error.message}`;
  }
}

if (state) {
  render();
  loadAccountStudyPlan();
};
