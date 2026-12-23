import { api } from "./src/api/client.js";
import { isAccountMode } from "./src/api/screen-mode.js";
import { ApiError } from "./src/api/kognitpod-api.js";

function message(error) {
  return error instanceof Error ? error.message : "The request failed.";
}

function text(tag, value, className) {
  const element = document.createElement(tag);
  element.textContent = value;
  if (className) element.className = className;
  return element;
}

function setText(selector, value) {
  const element = document.querySelector(selector);
  if (element) element.textContent = value;
}

function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

async function subjectsPage() {
  const list = document.querySelector("#subject-list");
  const empty = document.querySelector("#subject-empty");
  const search = document.querySelector("#subject-search");
  setText(".batch2-label", "Subjects");
  setText(".batch2-main > .batch2-note", "Your account subjects.");
  if (empty) {
    empty.textContent = "Loading subjects…";
    empty.classList.add("visible");
  }
  const subjects = await api.subjects.list();
  function render() {
    const query = (search?.value ?? "").trim().toLowerCase();
    const visible = subjects.filter((subject) =>
      `${subject.name ?? ""} ${subject.code ?? ""}`.toLowerCase().includes(query)
    );
    list?.replaceChildren();
    for (const subject of visible) {
      const link = document.createElement("a");
      link.className = "batch2-card app-card";
      link.href = `subject.html?subject=${encodeURIComponent(subject.id)}`;
      link.append(text("h2", subject.name ?? "Untitled subject"));
      if (subject.code) link.append(text("p", subject.code));
      link.append(
        text(
          "p",
          `Confidence ${subject.confidence ?? "not set"}${subject.confidence == null ? "" : "/5"} · Exam ${subject.exam_date || "not set"}`
        )
      );
      list?.append(link);
    }
    if (empty) {
      empty.textContent = subjects.length ? "No subjects match your search." : "No subjects yet.";
      empty.classList.toggle("visible", visible.length === 0);
    }
  }
  search?.addEventListener("input", render);
  render();
}

async function subjectPage() {
  const title = document.querySelector("#subject-title");
  if (title) title.textContent = "Loading subject…";
  setText(".batch2-main > .batch2-note", "Revision guides are currently unavailable for account data.");
  document.querySelector(".batch2-main > .batch2-card")?.replaceChildren(text("p", "Loading…"));
  document.querySelector(".batch2-detail-grid")?.replaceChildren(text("p", "Revision topics and open doubts are currently unavailable."));
  for (const id of ["study-cards-link", "mock-review-link"]) {
    const link = document.getElementById(id);
    if (!link) continue;
    link.removeAttribute("href");
    link.setAttribute("aria-disabled", "true");
    link.textContent = id === "study-cards-link" ? "Study Cards unavailable" : "Mock Test Review unavailable";
  }
  const id = new URLSearchParams(location.search).get("subject");
  if (!id) throw new Error("No subject selected.");
  const subject = (await api.subjects.list()).find((item) => item.id === id);
  if (!subject) throw new Error("This subject was not found.");
  if (title) title.textContent = subject.name;
  document.querySelector(".batch2-main > .batch2-card")?.replaceChildren(
    text("h2", subject.code || "Subject"),
    text("p", `Confidence: ${subject.confidence == null ? "Not set" : `${subject.confidence}/5`}`),
    text("p", `Exam date: ${subject.exam_date || "Not set"}`)
  );
}

async function calendarPage() {
  const grid = document.querySelector("#calendar-grid");
  const label = document.querySelector("#week-label");
  setText(".batch2-label", "Calendar");
  const subscription = document.querySelector("#sample-subscription-url")?.closest("section");
  if (subscription) {
    subscription.replaceChildren(
      text("h2", "Calendar subscription"),
      text("p", "Calendar subscription details are currently unavailable.", "batch2-note")
    );
  }
  const notice = text("p", "Loading calendar…", "batch2-note");
  notice.id = "account-calendar-notice";
  grid?.before(notice);
  const [slots, tasks] = await Promise.all([api.timetable.list(), api.tasks.list()]);
  let offset = 0;

  async function render() {
    const base = new Date();
    base.setHours(0, 0, 0, 0);
    base.setDate(base.getDate() - ((base.getDay() + 6) % 7) + offset * 7);
    const end = new Date(base);
    end.setDate(base.getDate() + 6);

    if (label) {
      label.textContent = `Week of ${base.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
    }

    let blocks = [];
    try {
      const res = await api.studyPlan.list(localDate(base), localDate(end));
      blocks = Array.isArray(res) ? res : (res?.blocks || []);
      notice.textContent = blocks.length ? "" : "No personal study blocks scheduled for this week.";
      notice.hidden = !notice.textContent;
    } catch {
      notice.textContent = "Could not load personal study blocks right now.";
      notice.hidden = false;
    }

    grid?.replaceChildren();
    for (let day = 0; day < 7; day++) {
      const date = new Date(base);
      date.setDate(base.getDate() + day);
      const dayKey = localDate(date);
      const section = document.createElement("section");
      section.className = `calendar-day app-card${date.toDateString() === new Date().toDateString() ? " is-today" : ""}`;
      section.append(text("h3", date.toLocaleDateString(undefined, { weekday: "short", day: "numeric" })));
      for (const slot of slots.filter((item) => item.weekday === day)) {
        const subjectName = slot.subject?.name ?? "Class";
        section.append(text("p", `${subjectName} · ${slot.start_time}–${slot.end_time} · Class`, "calendar-event class"));
      }
      for (const block of blocks.filter((item) => {
        if (item.status === "deleted") return false;
        const startRaw = item.start_at || item.starts_at;
        if (startRaw) return localDate(new Date(startRaw)) === dayKey;
        if (item.date) return item.date.slice(0, 10) === dayKey;
        if (item.weekday != null) return item.weekday === day;
        return false;
      })) {
        const title = block.subject?.name || block.subject_name || block.subject || "Study block";
        const s = block.start_at || item.starts_at;
        const e = block.end_at || block.ends_at;
        const start = s ? new Date(s).toTimeString().slice(0, 5) : (block.start_time || block.start || "");
        const endT = e ? new Date(e).toTimeString().slice(0, 5) : (block.end_time || block.end || "");
        section.append(text("p", `${title} · ${start}–${endT} · Study`, "calendar-event study"));
      }
      for (const task of tasks.filter(
        (item) =>
          item.due_at &&
          ["deadline", "exam"].includes(item.kind) &&
          !Number.isNaN(new Date(item.due_at).getTime()) &&
          localDate(new Date(item.due_at)) === dayKey
      )) {
        section.append(text("p", `${task.title} · ${task.kind}`, `calendar-event ${task.kind}`));
      }
      grid?.append(section);
    }
  }
  document.querySelector("#previous-week")?.addEventListener("click", () => { offset--; render(); });
  document.querySelector("#next-week")?.addEventListener("click", () => { offset++; render(); });
  await render();
}
try {
  if (!isAccountMode()) {
    await import("./src/ui/batch2.js?v=3");
  } else if (document.querySelector("#subject-list")) {
    await subjectsPage();
  } else if (document.querySelector("#subject-title")) {
    await subjectPage();
  } else if (document.querySelector("#calendar-grid")) {
    await calendarPage();
  }
} catch (error) {
  const target =
    document.querySelector("#subject-empty") ||
    document.querySelector("#account-calendar-notice") ||
    document.querySelector(".batch2-detail-grid");
  if (!target) throw error;
  target.replaceChildren(text("p", message(error)));
  target.classList.add("visible");
  const title = document.querySelector("#subject-title");
  if (title && title.textContent === "Loading subject…") title.textContent = "Subject unavailable";
}