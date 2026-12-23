import { api } from "./src/api/client.js";
import { ApiError } from "./src/api/kognitpod-api.js";
import { isAccountMode } from "./src/api/screen-mode.js";
import { loadStudyPlan, saveStudyPlan, suggestedHours, suggestedReason, weekdays } from "./src/stores/study-plan-store.js";
import { loadLocalTimetable } from "./src/stores/timetable-store.js";

const emptyState = document.querySelector("#study-plan-empty");
const content = document.querySelector("#study-plan-content");
const feedback = document.querySelector("#study-plan-status");
let state;
let savedState;
try {
  state = loadStudyPlan();
  savedState = structuredClone(state);
  if (isAccountMode()) {
    const planLabel = document.querySelector(".batch2-label");
    if (planLabel) planLabel.textContent = "Your study plan";
    const introNote = document.querySelector(".study-plan-main > .batch2-note");
    if (introNote) {
      introNote.textContent = "Synced with your account. Re-planning replaces planned app-generated blocks only; blocks marked “Yours” stay in place.";
    }
    if (feedback) feedback.textContent = "Your weekly plan is ready";
  }
} catch (error) {
  content.hidden = true;
  document.querySelector("#replan-button").disabled = true;
  if (feedback) feedback.textContent = `Unable to load your study plan: ${error.message}`;
}

function toMinutes(hhmm) {
  const [h, m] = String(hhmm || "0:0").split(":").map(Number);
  return h * 60 + m;
}

function toHHMM(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function currentWeekBounds() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start, end, from: localDate(start), to: localDate(end) };
}

function dateForWeekday(dayName) {
  const { start } = currentWeekBounds();
  const idx = weekdays.indexOf(dayName);
  const target = new Date(start);
  target.setDate(start.getDate() + (idx >= 0 ? idx : 0));
  return localDate(target);
}

function isoForDayAndTime(dayName, timeStr) {
  const dateStr = dateForWeekday(dayName);
  return new Date(`${dateStr}T${timeStr}:00`).toISOString();
}

function mapApiBlock(block) {
  let day = block.day;
  if (!day && block.weekday != null) day = weekdays[block.weekday];
  const startRaw = block.start_at || block.starts_at || block.start_time || block.start;
  const endRaw = block.end_at || block.ends_at || block.end_time || block.end;
  if (!day && startRaw && startRaw.includes("T")) {
    const d = new Date(startRaw);
    if (!Number.isNaN(d.getTime())) day = weekdays[(d.getDay() + 6) % 7];
  }
  const start = startRaw && startRaw.includes("T") ? new Date(startRaw).toTimeString().slice(0, 5) : (startRaw || "18:00");
  const end = endRaw && endRaw.includes("T") ? new Date(endRaw).toTimeString().slice(0, 5) : (endRaw || "19:00");
  return {
    id: block.id,
    subjectId: block.subject_id || block.subject?.id || "",
    subject: block.subject?.name || block.subject_name || block.subject || "Study block",
    day: day || weekdays[0],
    start: String(start).slice(0, 5),
    end: String(end).slice(0, 5),
    owner: block.owner || (block.source === "manual" || block.is_manual ? "yours" : "app"),
    status: block.status || "planned"
  };
}

function buildWeightedWeeklyPlan(currentState, collegeClasses = []) {
  const keptBlocks = currentState.blocks.filter(
    (b) => b.owner === "yours" || b.status === "done" || b.status === "skipped" || b.status === "deleted"
  );

  const activeSubjects = currentState.subjects || [];
  const targetMinutes = Math.max(30, Math.round(Number(currentState.weeklyHours || 0) * 60));
  if (!activeSubjects.length) {
    return { ...currentState, blocks: keptBlocks };
  }

  // 1. Weight each subject by confidence (lower = higher weight) + exam proximity
  const now = Date.now();
  const weights = activeSubjects.map((subject) => {
    const conf = Number(subject.confidence) >= 1 && Number(subject.confidence) <= 5
      ? Number(subject.confidence)
      : 3;
    let weight = 6 - conf; // 1/5 -> 5, 2/5 -> 4, 3/5 -> 3, 4/5 -> 2, 5/5 -> 1
    if (subject.examDate) {
      const daysUntil = (new Date(subject.examDate).getTime() - now) / (1000 * 60 * 60 * 24);
      if (daysUntil >= 0 && daysUntil <= 14) weight *= 1.5;
      else if (daysUntil > 14 && daysUntil <= 30) weight *= 1.2;
    }
    return { subject, weight };
  });

  const totalWeight = weights.reduce((sum, item) => sum + item.weight, 0) || 1;

  // 2. Allocate minutes in 30-min increments so sum matches targetHours exactly
  const allocations = weights.map(({ subject, weight }) => ({
    subject,
    minutes: Math.max(30, Math.round(((weight / totalWeight) * targetMinutes) / 30) * 30)
  }));

  let allocatedSum = allocations.reduce((sum, a) => sum + a.minutes, 0);
  while (allocatedSum > targetMinutes) {
    const biggest = allocations.sort((a, b) => b.minutes - a.minutes)[0];
    if (!biggest || biggest.minutes <= 30) break;
    biggest.minutes -= 30;
    allocatedSum -= 30;
  }
  while (allocatedSum < targetMinutes) {
    const smallest = allocations.sort((a, b) => a.minutes - b.minutes)[0];
    if (!smallest) break;
    smallest.minutes += 30;
    allocatedSum += 30;
  }

  // 3. Slice into 60-min (or 30-min) chunks, interleaved round-robin by subject
  const subjectQueues = allocations.map(({ subject, minutes }) => {
    const chunks = [];
    let rem = minutes;
    while (rem > 0) {
      const size = rem >= 60 ? 60 : 30;
      chunks.push({ subject, duration: size });
      rem -= size;
    }
    return chunks;
  });

  const queue = [];
  let added = true;
  while (added) {
    added = false;
    for (const q of subjectQueues) {
      if (q.length > 0) {
        queue.push(q.shift());
        added = true;
      }
    }
  }

  // 4. Track busy slots per day (college classes + kept blocks)
  const busyByDay = {};
  for (const day of weekdays) busyByDay[day] = [];

  for (const cls of collegeClasses) {
    const days = Array.isArray(cls.days) ? cls.days : [];
    const s = toMinutes(cls.start);
    const e = toMinutes(cls.end);
    for (const d of days) {
      if (busyByDay[d]) busyByDay[d].push([s, e]);
    }
  }
  for (const blk of keptBlocks) {
    if (blk.status === "deleted") continue;
    if (busyByDay[blk.day]) busyByDay[blk.day].push([toMinutes(blk.start), toMinutes(blk.end)]);
  }

  // 5. Place chunks round-robin across days inside saved free windows
  const dayCursors = weekdays.map((day) => {
    const win = currentState.freeWindows[day] || { start: "18:00", end: "21:00" };
    return {
      day,
      cursor: toMinutes(win.start),
      end: toMinutes(win.end)
    };
  });

  const newBlocks = [];
  let dayIdx = 0;

  for (const chunk of queue) {
    let placed = false;
    for (let attempt = 0; attempt < dayCursors.length; attempt += 1) {
      const slot = dayCursors[(dayIdx + attempt) % dayCursors.length];
      let candidate = slot.cursor;

      while (candidate + chunk.duration <= slot.end) {
        const conflict = busyByDay[slot.day].find(([bs, be]) => overlaps(candidate, candidate + chunk.duration, bs, be));
        if (!conflict) {
          const endMin = candidate + chunk.duration;
          newBlocks.push({
            id: globalThis.crypto?.randomUUID?.() || `plan-${Date.now()}-${newBlocks.length}`,
            subjectId: chunk.subject.id,
            subject: chunk.subject.name,
            day: slot.day,
            start: toHHMM(candidate),
            end: toHHMM(endMin),
            owner: "app",
            status: "planned"
          });
          busyByDay[slot.day].push([candidate, endMin]);
          slot.cursor = endMin;
          dayIdx = (dayIdx + attempt + 1) % dayCursors.length;
          placed = true;
          break;
        }
        candidate = conflict[1];
      }
      if (placed) break;
    }
  }

  return {
    ...currentState,
    blocks: [...keptBlocks, ...newBlocks]
  };
}
function windowsToApiPayload() {
  return weekdays.map((day, weekday) => {
    const win = state.freeWindows?.[day] || { start: "18:00", end: "21:00" };
    return { weekday, start: win.start, end: win.end };
  });
}

async function syncAccountInputsBeforeReplan() {
  if (!isAccountMode()) return;

  await Promise.all(
    state.subjects.map((subject) =>
      api.subjects.update(subject.id, {
        confidence: subject.confidence,
        exam_date: subject.examDate || null,
      })
    )
  );

  await api.studyPlan.saveSettings({
    weekly_hours: Number(state.weeklyHours),
    windows: windowsToApiPayload(),
  });
}
function updateScheduledSummary() {
  const summaryEl = document.querySelector("#plan-scheduled-summary");
  if (!summaryEl) return;

  const activeBlocks = (state.blocks || []).filter(
    (b) => b.status === "planned" || b.status === "moved" || b.status === "done"
  );
  const totalMinutes = activeBlocks.reduce((sum, b) => sum + Math.max(0, toMinutes(b.end) - toMinutes(b.start)), 0);
  const scheduledHours = (totalMinutes / 60).toFixed(1);
  const targetHours = Number(state.weeklyHours || 0).toFixed(1);
  const daysUsed = new Set(activeBlocks.map((b) => b.day)).size;

  if (!activeBlocks.length) {
    summaryEl.textContent = `0.0h of ${targetHours}h scheduled. Click Re-plan to fill your week.`;
    return;
  }

  const diff = Number(state.weeklyHours || 0) - totalMinutes / 60;
  if (diff > 0.25) {
    summaryEl.textContent = `${scheduledHours}h of ${targetHours}h scheduled across ${daysUsed} ${daysUsed === 1 ? "day" : "days"} · Add ${diff.toFixed(1)}h more free time to fit your full target.`;
  } else {
    summaryEl.textContent = `${scheduledHours}h of ${targetHours}h scheduled across ${daysUsed} ${daysUsed === 1 ? "day" : "days"}.`;
  }
}

function persist(message) {
  let saved = false;
  try {
    saveStudyPlan(state);
    savedState = structuredClone(state);
    if (feedback) feedback.textContent = message;
    saved = true;
  } catch (error) {
    state = structuredClone(savedState);
    if (feedback) feedback.textContent = `This browser could not save the Study Plan: ${error.message}`;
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
      done.addEventListener("click", async () => {
        block.status = "done";
        if (isAccountMode()) {
          try {
            await api.studyPlan.updateBlock(block.id, { status: "done" });
          } catch (error) {
            if (feedback) feedback.textContent = `Could not update block: ${error.message}`;
            return;
          }
        }
        persist("Study block marked done.");
      });

      const skipped = document.createElement("button");
      skipped.type = "button";
      skipped.textContent = "Skip";
      skipped.addEventListener("click", async () => {
        block.status = "skipped";
        if (isAccountMode()) {
          try {
            await api.studyPlan.updateBlock(block.id, { status: "skipped" });
          } catch (error) {
            if (feedback) feedback.textContent = `Could not update block: ${error.message}`;
            return;
          }
        }
        persist("Study block skipped.");
      });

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
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          if (!start.value || !end.value || start.value >= end.value) {
            details.textContent = "End time must be later than start time.";
            return;
          }
          if (isAccountMode()) {
            try {
              await api.studyPlan.updateBlock(block.id, {
                start_at: isoForDayAndTime(day.value, start.value),
                end_at: isoForDayAndTime(day.value, end.value),
                status: "moved"
              });
            } catch (error) {
              details.textContent = `Could not move block: ${error.message}`;
              return;
            }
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
      remove.addEventListener("click", async () => {
        block.status = "deleted";
        if (isAccountMode()) {
          try {
            await api.studyPlan.updateBlock(block.id, { status: "deleted" });
          } catch (error) {
            if (feedback) feedback.textContent = `Could not update block: ${error.message}`;
            return;
          }
        }
        persist("Study block deleted.");
      });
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
  document.querySelector("#weekly-hours-note").textContent = `${state.weeklyHours} hours targeted for the full week. Suggested subject time is shown below.`;
  updateScheduledSummary();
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
  persist("Weekly study hours saved. Click Re-plan to distribute across your week.");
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

document.querySelector("#replan-button").addEventListener("click", async () => {
  if (!isAccountMode()) {
    state = buildWeightedWeeklyPlan(state, loadLocalTimetable()?.classes || []);
    persist("");
    return;
  }
  try {
    if (feedback) feedback.textContent = "Saving changes & re-planning…";
    await syncAccountInputsBeforeReplan();
    await api.studyPlan.generate(7);
    const { from, to } = currentWeekBounds();
    const res = await api.studyPlan.list(from, to);
    const apiBlocks = Array.isArray(res) ? res : (res?.blocks || []);
    state.blocks = apiBlocks.map(mapApiBlock);
    persist("Your weekly plan is ready");
  } catch (error) {
    const is422 = error instanceof ApiError ? error.status === 422 : String(error?.message || "").includes("422");
    if (is422) {
      state = buildWeightedWeeklyPlan(state, loadLocalTimetable()?.classes || []);
      persist("Updated locally (server rejected block sync).");
      return;
    }
    if (feedback) feedback.textContent = `Could not re-plan: ${error.message}`;
  }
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
const cancelAddBlock = document.querySelector("#cancel-add-block");
addBlockButton?.addEventListener("click", () => {
  if (!addBlockForm) return;
  addBlockForm.hidden = false;
  document.querySelector("#add-block-subject")?.focus();
});
cancelAddBlock?.addEventListener("click", () => {
  if (addBlockForm) addBlockForm.hidden = true;
  if (addBlockFeedback) addBlockFeedback.textContent = "";
});
addBlockForm?.addEventListener("submit", async (event) => {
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

  let newBlock = {
    id: globalThis.crypto?.randomUUID?.() || `yours-${Date.now()}`,
    subjectId: subject.id,
    subject: subject.name,
    day,
    start,
    end,
    owner: "yours",
    status: "planned"
  };

  if (isAccountMode()) {
    try {
      const created = await api.studyPlan.addBlock({
        subject_id: subject.id,
        start_at: isoForDayAndTime(day, start),
        end_at: isoForDayAndTime(day, end),
        note: ""
      });
      if (created?.id) newBlock = mapApiBlock(created);
    } catch (error) {
      const is422 = error instanceof ApiError ? error.status === 422 : String(error?.message || "").includes("422");
      if (!is422) {
        addBlockFeedback.textContent = `Could not add block: ${error.message}`;
        return;
      }
      addBlockFeedback.textContent = "Saved locally (server rejected block).";
    }
  }

  state.blocks.push(newBlock);
  if (persist("Added study block marked Yours.")) {
    addBlockForm.hidden = true;
    addBlockFeedback.textContent = "";
  }
});

async function loadAccountStudyPlan() {
  if (!isAccountMode()) return;

  try {
    if (feedback) feedback.textContent = "Syncing your plan…";

    const { from, to } = currentWeekBounds();
    const [subjects, settings, planRes] = await Promise.all([
      api.subjects.list(),
      api.studyPlan.settings(),
      api.studyPlan.list(from, to)
    ]);
    const apiBlocks = Array.isArray(planRes) ? planRes : (planRes?.blocks || []);
    state.blocks = apiBlocks.map(mapApiBlock);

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

    const planLabel = document.querySelector(".batch2-label");
    if (planLabel) planLabel.textContent = "Your study plan";

    const introNote = document.querySelector(".study-plan-main > .batch2-note");
    if (introNote) {
      introNote.textContent = "Your custom blocks stay locked when you re-plan.";
    }

    savedState = structuredClone(state);
    saveStudyPlan(state);
    if (feedback) {
      feedback.textContent = "Your weekly plan is ready";
    }
    render();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return;
    if (feedback) {
      feedback.textContent = `Could not load account Study Plan: ${error.message}`;
    }
  }
}

if (state) {
  render();
  loadAccountStudyPlan();
}