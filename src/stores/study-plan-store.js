const storageKey = "kognitpod-study-plan-v1";
export const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function defaultWindows() {
  return Object.fromEntries(weekdays.map((day) => [day, { start: "18:00", end: "21:00" }]));
}

export function loadStudyPlan() {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) return { weeklyHours: 8, freeWindows: defaultWindows(), subjects: [], blocks: [] };
  const state = JSON.parse(raw);
  if (!state || typeof state !== "object" || !Array.isArray(state.subjects) || !Array.isArray(state.blocks) ||
      !state.freeWindows || typeof state.freeWindows !== "object" ||
      !Number.isFinite(Number(state.weeklyHours)) ||
      state.subjects.some((subject) => !subject || typeof subject.id !== "string" || typeof subject.name !== "string") ||
      state.blocks.some((block) => !block || typeof block !== "object")) {
    throw new Error("The saved study plan has an unrecognised format. It has not been changed.");
  }
  return state;
}

export function saveStudyPlan(state) {
  localStorage.setItem(storageKey, JSON.stringify(state));
}

function minutes(time) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time || "")) return NaN;
  const [hours, mins] = time.split(":").map(Number);
  return hours * 60 + mins;
}

function timeString(value) {
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

function examSoon(subject) {
  if (!subject.examDate) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const date = new Date(`${subject.examDate}T00:00:00`);
  const days = (date - today) / 86400000;
  return Number.isFinite(days) && days >= 0 && days <= 14;
}

function weight(subject) {
  const confidence = Number(subject.confidence);
  return (confidence >= 1 && confidence <= 5 ? 6 - confidence : 1) + (examSoon(subject) ? 2 : 0);
}

export function suggestedHours(subject, state) {
  const total = state.subjects.reduce((sum, item) => sum + weight(item), 0);
  return total ? Math.round((Number(state.weeklyHours) * weight(subject) / total) * 10) / 10 : 0;
}

export function suggestedReason(subject) {
  const confidence = Number(subject.confidence);
  const basis = confidence >= 1 && confidence <= 5
    ? `Confidence ${confidence}/5`
    : "Confidence not set";
  return `${basis}${examSoon(subject) ? " and an exam within 14 days" : ""} inform this local estimate.`;
}

export function replanStudyBlocks(state, classes = []) {
  // Keep user-owned, completed and skipped blocks exactly as they are.
  const retained = state.blocks.filter((block) =>
    block.owner !== "app" || !["planned", undefined].includes(block.status)
  );
  const occupied = [...retained.filter((block) => !["deleted", "skipped"].includes(block.status))];
  for (const entry of classes) {
    for (const day of Array.isArray(entry.days) ? entry.days : []) occupied.push({ day, start: entry.start, end: entry.end });
  }
  const generated = [];
  let remaining = Math.max(0, Math.round(Number(state.weeklyHours) * 60) -
    retained.filter((block) => !["deleted", "skipped"].includes(block.status))
      .reduce((sum, block) => sum + Math.max(0, (minutes(block.end) - minutes(block.start)) || 0), 0));
  const allocated = new Map(state.subjects.map((subject) => [subject.id, 0]));
  for (const day of weekdays) {
    const window = state.freeWindows[day];
    let start = minutes(window?.start);
    const end = minutes(window?.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) continue;
    while (remaining >= 30 && start + 30 <= end && state.subjects.length) {
      const conflicts = occupied.filter((block) => block.day === day &&
        Number.isFinite(minutes(block.start)) && Number.isFinite(minutes(block.end)) &&
        start < minutes(block.end) && minutes(block.start) < end)
        .sort((a, b) => minutes(a.start) - minutes(b.start));
      const conflict = conflicts[0];
      if (conflict && minutes(conflict.start) <= start) {
        start = minutes(conflict.end);
        continue;
      }
      const duration = Math.min(60, remaining, end - start,
        conflict ? minutes(conflict.start) - start : Infinity);
      if (duration < 30) {
        start = minutes(conflict.end);
        continue;
      }
      const subject = [...state.subjects].sort((a, b) =>
        allocated.get(a.id) / weight(a) - allocated.get(b.id) / weight(b)
      )[0];
      const block = {
        id: globalThis.crypto?.randomUUID?.() || `app-${Date.now()}-${day}-${start}`,
        subjectId: subject.id, subject: subject.name, day,
        start: timeString(start), end: timeString(start + duration),
        owner: "app", status: "planned"
      };
      generated.push(block);
      occupied.push(block);
      allocated.set(subject.id, allocated.get(subject.id) + duration);
      remaining -= duration;
      start += duration;
    }
  }
  return { ...state, blocks: [...retained, ...generated] };
}
