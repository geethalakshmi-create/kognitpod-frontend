import { loadLocalTimetable, saveLocalTimetable } from "./src/stores/timetable-store.js";
import { api } from "./src/api/client.js";
import { isAccountMode } from "./src/api/screen-mode.js";
import { ApiError } from "./src/api/kognitpod-api.js";

const MAX_ICS_BYTES = 5 * 1024 * 1024;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const methodTabs = [...document.querySelectorAll("[data-method]")];
const methodPanels = [...document.querySelectorAll("[data-panel]")];
const calendarFileInput = document.querySelector("#calendar-file");
const calendarFileFeedback = document.querySelector("#calendar-file-feedback");
const uploadLabel = document.querySelector("#upload-label");
const removeCalendarFileButton = document.querySelector("#remove-calendar-file");
const calendarUrlInput = document.querySelector("#calendar-url");
const calendarUrlFeedback = document.querySelector("#calendar-url-feedback");
const photoInput = document.querySelector("#timetable-photo");
const photoPreview = document.querySelector("#photo-preview");
const photoPreviewImage = document.querySelector("#photo-preview-image");
const photoUploadLabel = document.querySelector("#photo-upload-label");
const photoFeedback = document.querySelector("#photo-feedback");
const removePhotoButton = document.querySelector("#remove-timetable-photo");
const classForm = document.querySelector("#manual-class-form");
const scheduleReview = document.querySelector("#schedule-review");
const scheduleList = document.querySelector("#schedule-class-list");
const scheduleEmpty = document.querySelector("#schedule-empty");
const scheduleSummary = document.querySelector("#schedule-summary");
const scheduleFeedback = document.querySelector("#schedule-feedback");
const saveButton = document.querySelector("#save-timetable");
const saveFeedback = document.querySelector("#save-feedback");
const offlineNotice = document.querySelector("#offline-notice");
const manualFormFeedback = document.querySelector("#manual-form-feedback");
const manualSubmit = document.querySelector("#manual-submit");
const cancelEditButton = document.querySelector("#cancel-edit-class");
let accountMode = api.loggedIn;
let accountUser;
let accountSubjects = [];
let accountSlots = [];
let teacherLabels = {};
let loadError = null;
try {
  accountMode = isAccountMode();
  if (accountMode) {
    saveButton.disabled = true;
    scheduleReview.hidden = true;
    saveFeedback.textContent = "Loading your timetable…";
    [accountUser, accountSubjects, accountSlots] = await Promise.all([api.me(), api.subjects.list(), api.timetable.list()]);
    teacherLabels = JSON.parse(localStorage.getItem("kognitpod-timetable-teachers-v1") || "{}");
    if (!teacherLabels || typeof teacherLabels !== "object" || Array.isArray(teacherLabels)) throw new Error("Saved teacher labels have an unrecognised format.");
  }
} catch (error) {
  loadError = error;
}
const savedTimetable = accountMode
  ? { classes: accountSlots.map((slot) => ({
    id: slot.id,
    subject: slot.subject.name,
    subjectId: slot.subject_id,
    days: [weekdays[(slot.weekday + 1) % 7]],
    start: slot.start_time,
    end: slot.end_time,
    location: slot.room,
    teacher: teacherLabels[accountUser?.id]?.[slot.id] || "",
    source: "manual"
  })) }
  : loadLocalTimetable();
const replaceTimetable = document.querySelector("#replace-timetable");
const replaceTimetableWrap = document.querySelector("#replace-timetable-wrap");
const isReimport = (accountMode ? Boolean(savedTimetable?.classes.length) : Boolean(savedTimetable)) || new URLSearchParams(location.search).has("reimport");

if (replaceTimetableWrap) replaceTimetableWrap.hidden = !isReimport;
if (replaceTimetable) replaceTimetable.checked = isReimport;
if (isReimport) {
  document.querySelector(".timetable-header .app-back").remove();
  document.querySelector(".timetable-header .app-progress").remove();
  document.querySelector(".timetable-step-label").remove();
}

const state = {
  classes: savedTimetable?.classes.map((entry, index) => ({ ...entry, id: accountMode ? entry.id : `saved-${index}` })) || [],
  nextId: (savedTimetable?.classes.length || 0) + 1,
  showReview: true,
  editingId: null,
  isParsing: false,
  isSaving: false,
  saved: false,
  calendarFileName: savedTimetable?.classes.some((entry) => entry.source === "calendar") ? "Saved calendar entries" : "",
  photoUrl: null
};

if (accountMode) {
  calendarFileInput.disabled = true;
  setStatus(calendarFileFeedback, "Timetable file import is currently unavailable for account data.", "warning");
  setStatus(calendarUrlFeedback, "Calendar URL sync is not supported.", "warning");
  document.querySelector('label[for="class-teacher"]').append(" · Saved in this browser only; not synced");
  document.querySelector('label[for="class-subject"]').append(" · New names create a subject in your account");
  replaceTimetableWrap.hidden = true;
}
uploadLabel.textContent = state.calendarFileName || "Choose .ics file";
removeCalendarFileButton.hidden = !state.calendarFileName;

function setStatus(element, message, kind = "info") {
  element.textContent = message;
  if (message) element.dataset.state = kind;
  else element.removeAttribute("data-state");
}

function selectMethod(method, focusPanel = false) {
  for (const tab of methodTabs) {
    const active = tab.dataset.method === method;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  }

  for (const panel of methodPanels) {
    panel.hidden = panel.dataset.panel !== method;
  }

  if (focusPanel) document.querySelector(`[data-panel="${method}"] h2`)?.focus();
}

methodTabs.forEach((tab, index) => {
  tab.addEventListener("click", () => selectMethod(tab.dataset.method));
  tab.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let nextIndex = index;
    if (event.key === "ArrowLeft") nextIndex = (index + methodTabs.length - 1) % methodTabs.length;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % methodTabs.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = methodTabs.length - 1;
    methodTabs[nextIndex].focus();
    selectMethod(methodTabs[nextIndex].dataset.method);
  });
});

function unfoldCalendarLines(text) {
  return text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function decodeCalendarText(value) {
  return value
    .replace(/\\[nN]/g, " ")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function parseCalendarDate(value) {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(value);
  if (!match) return null;

  const [, year, month, day, hours, minutes, seconds = "00", utc] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  let weekday = weekdays[date.getUTCDay()];
  let localHour = Number(hours);
  let localMinute = Number(minutes);

  if (utc) {
    const localDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), localHour, localMinute, Number(seconds)));
    weekday = weekdays[localDate.getDay()];
    localHour = localDate.getHours();
    localMinute = localDate.getMinutes();
  }

  return {
    weekday,
    time: `${String(localHour).padStart(2, "0")}:${String(localMinute).padStart(2, "0")}`,
    utc: Boolean(utc)
  };
}

function parseCalendarText(text) {
  const lines = unfoldCalendarLines(text);
  if (!lines.some((line) => line.toUpperCase() === "BEGIN:VCALENDAR") ||
      !lines.some((line) => line.toUpperCase() === "END:VCALENDAR")) {
    throw new Error("This file doesn't look like a complete .ics calendar. Choose a valid calendar export or add classes manually.");
  }

  const events = [];
  let currentEvent = null;

  for (const line of lines) {
    const upperLine = line.toUpperCase();
    if (upperLine === "BEGIN:VEVENT") {
      currentEvent = {};
      continue;
    }
    if (upperLine === "END:VEVENT") {
      if (currentEvent) events.push(currentEvent);
      currentEvent = null;
      continue;
    }
    if (!currentEvent) continue;

    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const property = line.slice(0, separator).split(";")[0].toUpperCase();
    if (["SUMMARY", "DTSTART", "DTEND", "LOCATION", "RRULE", "STATUS"].includes(property)) {
      currentEvent[property] = line.slice(separator + 1).trim();
    }
  }

  const classes = [];
  let skipped = 0;
  let utcTimeUsed = false;
  const dayCodes = { MO: "Monday", TU: "Tuesday", WE: "Wednesday", TH: "Thursday", FR: "Friday", SA: "Saturday", SU: "Sunday" };

  for (const event of events) {
    if (event.STATUS?.toUpperCase() === "CANCELLED") continue;
    const summary = event.SUMMARY ? decodeCalendarText(event.SUMMARY) : "";
    const start = event.DTSTART ? parseCalendarDate(event.DTSTART) : null;
    const end = event.DTEND ? parseCalendarDate(event.DTEND) : null;
    if (!summary || !start || !end || start.time >= end.time) {
      skipped += 1;
      continue;
    }

    const recurrence = event.RRULE || "";
    if (recurrence && !/FREQ=WEEKLY/i.test(recurrence)) {
      skipped += 1;
      continue;
    }
    const byDay = /(?:^|;)BYDAY=([^;]+)/i.exec(recurrence)?.[1];
    const days = byDay
      ? byDay.split(",").map((code) => dayCodes[code.trim().slice(-2)]).filter(Boolean)
      : [start.weekday];
    const location = event.LOCATION ? decodeCalendarText(event.LOCATION) : "";

    for (const day of [...new Set(days)]) {
      classes.push({
        id: state.nextId++,
        subject: summary,
        days: [day],
        start: start.time,
        end: end.time,
        location,
        teacher: "",
        source: "calendar"
      });
    }
    utcTimeUsed ||= start.utc || end.utc;
  }

  return { classes, skipped, eventCount: events.length, utcTimeUsed };
}

function daysOverlap(left, right) {
  return left.days.some((day) => right.days.includes(day));
}

function findScheduleOverlap(classes) {
  for (let firstIndex = 0; firstIndex < classes.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < classes.length; secondIndex += 1) {
      const first = classes[firstIndex];
      const second = classes[secondIndex];
      if (daysOverlap(first, second) && first.start < second.end && second.start < first.end) {
        return { first, second };
      }
    }
  }
  return null;
}

function formatTime(value) {
  const [hours, minutes] = value.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  const hour = hours % 12 || 12;
  return `${hour}:${String(minutes).padStart(2, "0")} ${period}`;
}

function renderSchedule() {
  scheduleReview.hidden = !state.showReview;
  const hasClasses = state.classes.length > 0;
  scheduleEmpty.hidden = hasClasses;
  scheduleList.replaceChildren();
  scheduleSummary.textContent = hasClasses
    ? `${state.classes.length} class${state.classes.length === 1 ? "" : "es"} · ${state.saved ? (accountMode ? "Saved to account" : "Saved on this browser") : "Review before saving"}`
    : "No classes to review yet";

  for (const entry of state.classes) {
    const article = document.createElement("article");
    article.className = "schedule-class";

    const text = document.createElement("div");
    const subject = document.createElement("h3");
    subject.textContent = entry.subject;
    const details = document.createElement("p");
    const optional = [entry.location, entry.teacher].filter(Boolean).join(" · ");
    details.textContent = `${entry.days.join(", ")} · ${formatTime(entry.start)}–${formatTime(entry.end)}${optional ? ` · ${optional}` : ""}${entry.source === "calendar" ? " · Imported preview" : ""}`;
    text.append(subject, details);

    const actions = document.createElement("div");
    actions.className = "schedule-class-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Edit";
    edit.setAttribute("aria-label", `Edit ${entry.subject}`);
    edit.addEventListener("click", () => beginEdit(entry));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${entry.subject}`);
    remove.addEventListener("click", () => removeClass(entry.id));
    actions.append(edit, remove);
    article.append(text, actions);
    scheduleList.append(article);
  }

  const overlap = findScheduleOverlap(state.classes);
  if (overlap) {
    setStatus(scheduleFeedback, `${overlap.first.subject} overlaps ${overlap.second.subject} on ${overlap.first.days.filter((day) => overlap.second.days.includes(day)).join(", ")}. Edit one class to continue.`, "error");
  } else {
    setStatus(scheduleFeedback, "");
  }
  updateSaveButton();
}

function updateSaveButton() {
  saveButton.disabled = Boolean(loadError) || (!accountMode && state.classes.length === 0) || state.isParsing || state.isSaving || Boolean(findScheduleOverlap(state.classes));
  saveButton.textContent = state.isSaving
    ? (accountMode ? "Saving…" : "Saving locally…")
    : isReimport ? "Save changes" : "Save timetable";
}

function clearManualForm() {
  classForm.reset();
  document.querySelector("#editing-class-id").value = "";
  state.editingId = null;
  manualSubmit.textContent = "Add class";
  cancelEditButton.hidden = true;
  setStatus(manualFormFeedback, "");
  classForm.querySelectorAll("[aria-invalid='true']").forEach((input) => input.removeAttribute("aria-invalid"));
}

function beginEdit(entry) {
  selectMethod("manual");
  state.editingId = entry.id;
  document.querySelector("#editing-class-id").value = String(entry.id);
  document.querySelector("#class-subject").value = entry.subject;
  document.querySelector("#class-day").value = entry.days[0] || "";
  document.querySelector("#class-start").value = entry.start;
  document.querySelector("#class-end").value = entry.end;
  document.querySelector("#class-location").value = entry.location || "";
  document.querySelector("#class-teacher").value = entry.teacher || "";
  manualSubmit.textContent = "Update class";
  cancelEditButton.hidden = false;
  document.querySelector("#class-subject").focus();
}

function removeClass(id) {
  state.classes = state.classes.filter((entry) => entry.id !== id);
  state.saved = false;
  if (state.editingId === id) clearManualForm();
  state.showReview = true;
  renderSchedule();
}

function validateManualEntry(entry) {
  const fields = {
    subject: document.querySelector("#class-subject"),
    day: document.querySelector("#class-day"),
    start: document.querySelector("#class-start"),
    end: document.querySelector("#class-end")
  };
  const emptyField = Object.entries(fields).find(([key]) => !entry[key]);
  if (emptyField) {
    fields[emptyField[0]].setAttribute("aria-invalid", "true");
    setStatus(manualFormFeedback, "Add a course name, day, start time, and end time.", "error");
    fields[emptyField[0]].focus();
    return false;
  }

  if (entry.start >= entry.end) {
    fields.start.setAttribute("aria-invalid", "true");
    fields.end.setAttribute("aria-invalid", "true");
    setStatus(manualFormFeedback, "End time must be later than start time.", "error");
    fields.end.focus();
    return false;
  }

  const candidate = { ...entry, days: [entry.day] };
  const comparison = state.classes.filter((existing) => existing.id !== state.editingId);
  const overlap = findScheduleOverlap([...comparison, candidate]);
  if (overlap) {
    setStatus(manualFormFeedback, `${overlap.first.subject} overlaps ${overlap.second.subject} on ${entry.day}. Choose a different time.`, "error");
    fields.start.focus();
    return false;
  }

  return true;
}

classForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const entry = {
    subject: document.querySelector("#class-subject").value.trim(),
    day: document.querySelector("#class-day").value,
    start: document.querySelector("#class-start").value,
    end: document.querySelector("#class-end").value,
    location: document.querySelector("#class-location").value.trim(),
    teacher: document.querySelector("#class-teacher").value.trim(),
    source: "manual"
  };

  classForm.querySelectorAll("[aria-invalid='true']").forEach((input) => input.removeAttribute("aria-invalid"));
  if (!validateManualEntry(entry)) return;

  const confirmationMessage = state.editingId
    ? `${entry.subject} updated in this page preview.`
    : `${entry.subject} added to this page preview.`;

  if (state.editingId) {
    state.classes = state.classes.map((existing) => existing.id === state.editingId
      ? { ...existing, ...entry, days: [...new Set([entry.day, ...existing.days.slice(1)])] }
      : existing);
  } else {
    state.classes.push({ id: state.nextId++, ...entry, days: [entry.day] });
  }

  state.saved = false;
  state.showReview = true;
  renderSchedule();
  clearManualForm();
  setStatus(manualFormFeedback, confirmationMessage, "success");
  selectMethod("manual");
});

cancelEditButton.addEventListener("click", clearManualForm);

calendarFileInput.addEventListener("change", async () => {
  const file = calendarFileInput.files?.[0];
  setStatus(calendarFileFeedback, "");
  calendarFileInput.removeAttribute("aria-invalid");

  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".ics")) {
    calendarFileInput.value = "";
    calendarFileInput.setAttribute("aria-invalid", "true");
    uploadLabel.textContent = state.calendarFileName || "Choose .ics file";
    removeCalendarFileButton.hidden = !state.calendarFileName;
    setStatus(calendarFileFeedback, "Choose a file ending in .ics. Other formats aren't supported.", "error");
    return;
  }
  if (file.size > MAX_ICS_BYTES) {
    calendarFileInput.value = "";
    calendarFileInput.setAttribute("aria-invalid", "true");
    uploadLabel.textContent = state.calendarFileName || "Choose .ics file";
    removeCalendarFileButton.hidden = !state.calendarFileName;
    setStatus(calendarFileFeedback, "This file is larger than 5 MB. Export a smaller .ics file or add classes manually.", "error");
    return;
  }

  uploadLabel.textContent = file.name;
  removeCalendarFileButton.hidden = false;
  state.isParsing = true;
  updateSaveButton();
  setStatus(calendarFileFeedback, "Reading this file locally…", "warning");
  calendarFileInput.setAttribute("aria-busy", "true");

  try {
    const parsed = parseCalendarText(await file.text());
    if (replaceTimetable?.checked) {
      state.classes = parsed.classes;
    } else {
      state.classes = [...state.classes.filter((entry) => entry.source !== "calendar"), ...parsed.classes];
    }
    state.calendarFileName = file.name;
    state.saved = false;
    state.showReview = true;
    const skippedMessage = parsed.skipped ? ` ${parsed.skipped} event${parsed.skipped === 1 ? " was" : "s were"} skipped because the date, time, or recurrence format isn't supported.` : "";
    const utcMessage = parsed.utcTimeUsed ? " Times are shown in your device's local time; verify them." : "";
    if (!parsed.classes.length) {
      setStatus(calendarFileFeedback, `No timed class events were found. Add classes manually.${skippedMessage}`, "warning");
    } else {
      setStatus(calendarFileFeedback, `${parsed.classes.length} event${parsed.classes.length === 1 ? "" : "s"} parsed locally for review. Nothing was uploaded.${skippedMessage}${utcMessage}`, "success");
    }
  } catch (error) {
    calendarFileInput.value = "";
    uploadLabel.textContent = state.calendarFileName || "Choose .ics file";
    removeCalendarFileButton.hidden = !state.calendarFileName;
    state.showReview = true;
    setStatus(calendarFileFeedback, `${error.message} You can try another .ics file or add classes manually.`, "error");
  } finally {
    state.isParsing = false;
    calendarFileInput.removeAttribute("aria-busy");
    renderSchedule();
  }
});

removeCalendarFileButton.addEventListener("click", () => {
  calendarFileInput.value = "";
  state.calendarFileName = "";
  state.saved = false;
  uploadLabel.textContent = "Choose .ics file";
  removeCalendarFileButton.hidden = true;
  state.classes = state.classes.filter((entry) => entry.source !== "calendar");
  state.showReview = true;
  setStatus(calendarFileFeedback, "Calendar file removed from this page.", "info");
  renderSchedule();
});

calendarUrlInput.addEventListener("change", () => {
  if (accountMode) {
    setStatus(calendarUrlFeedback, "Calendar URL sync is not supported.", "warning");
    return;
  }
  const value = calendarUrlInput.value.trim();
  setStatus(calendarUrlFeedback, "");
  calendarUrlInput.removeAttribute("aria-invalid");
  if (!value) return;

  try {
    const url = new URL(value);
    if (!url.hostname || !["http:", "https:"].includes(url.protocol)) throw new Error("Invalid URL");
  } catch {
    calendarUrlInput.setAttribute("aria-invalid", "true");
    setStatus(calendarUrlFeedback, "Enter a valid http or https calendar URL. This link won't be sent or stored.", "error");
    return;
  }

  setStatus(calendarUrlFeedback, "The URL format looks valid, but calendar subscription sync isn't configured. Nothing was fetched.", "warning");
});

calendarUrlInput.addEventListener("input", () => {
  calendarUrlInput.removeAttribute("aria-invalid");
  setStatus(calendarUrlFeedback, "");
});

photoInput.addEventListener("change", async () => {
  const file = photoInput.files?.[0];
  setStatus(photoFeedback, "");
  photoInput.removeAttribute("aria-invalid");
  if (state.photoUrl) URL.revokeObjectURL(state.photoUrl);
  state.photoUrl = null;
  photoPreview.hidden = true;
  photoUploadLabel.textContent = "Take a photo or choose an image";
  if (!file) return;

  const supportedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!supportedTypes.includes(file.type)) {
    photoInput.value = "";
    photoInput.setAttribute("aria-invalid", "true");
    setStatus(photoFeedback, "Choose a JPG, PNG, or WebP image. This format isn't supported.", "error");
    return;
  }
  if (file.size > MAX_PHOTO_BYTES) {
    photoInput.value = "";
    photoInput.setAttribute("aria-invalid", "true");
    setStatus(photoFeedback, "This image is larger than 10 MB. Choose a smaller image or add classes manually.", "error");
    return;
  }

  state.photoUrl = URL.createObjectURL(file);
  photoPreviewImage.src = state.photoUrl;
  photoPreview.hidden = false;
  photoUploadLabel.textContent = file.name;

  if (!accountMode) {
    setStatus(photoFeedback, "Image preview ready. Timetable photo extraction (OCR) isn't configured; no classes were detected. Add classes manually.", "warning");
    return;
  }

  state.isParsing = true;
  updateSaveButton();
  setStatus(photoFeedback, "Reading timetable from image…", "warning");
  try {
    const result = await api.timetable.importImage(file, { commit: false, replace: false });
    const slots = Array.isArray(result) ? result : (result?.proposed || result?.slots || result?.items || []);
    const parsedClasses = slots.map((slot) => ({
      id: state.nextId++,
      subject: slot.subject?.name || slot.subject_name || slot.subject || "Untitled",
      days: [typeof slot.weekday === "number" ? weekdays[(slot.weekday + 1) % 7] : slot.day],
      start: slot.start_time || slot.start,
      end: slot.end_time || slot.end,
      location: slot.room || slot.location || "",
      teacher: "",
      source: "photo"
    }));
    state.classes = parsedClasses;
    state.saved = false;
    state.showReview = true;
    setStatus(
      photoFeedback,
      parsedClasses.length
        ? `Found ${parsedClasses.length} class${parsedClasses.length === 1 ? "" : "es"}. Review below and click Save timetable.`
        : "No classes could be read from that image. Try a clearer photo or add classes manually.",
      parsedClasses.length ? "success" : "warning"
    );
  } catch (error) {
    const reason = error instanceof ApiError || error instanceof Error ? error.message : "Could not read the image.";
    setStatus(photoFeedback, reason, "error");
  } finally {
    state.isParsing = false;
    renderSchedule();
  }
});

removePhotoButton.addEventListener("click", () => {
  photoInput.value = "";
  photoPreview.hidden = true;
  photoUploadLabel.textContent = "Take a photo or choose an image";
  if (state.photoUrl) URL.revokeObjectURL(state.photoUrl);
  state.photoUrl = null;
  setStatus(photoFeedback, "Image removed from this page.", "info");
});

saveButton.addEventListener("click", async () => {
  if (state.isSaving) return;
  if (loadError || (!accountMode && !state.classes.length) || state.isParsing || findScheduleOverlap(state.classes)) {
    setStatus(saveFeedback, "Add valid classes and resolve any overlapping times before continuing.", "error");
    return;
  }

  state.isSaving = true;
  updateSaveButton();
  if (accountMode) {
    setStatus(saveFeedback, "Saving timetable…", "warning");
    try {
      const byName = new Map();
      for (const subject of accountSubjects) {
        const key = subject.name.trim().toLowerCase();
        byName.set(key, [...(byName.get(key) || []), subject]);
      }
      const desired = state.classes.map((entry) => {
        const matches = byName.get(entry.subject.trim().toLowerCase()) || [];
        const existing = matches.find((subject) => subject.id === entry.subjectId);
        const subject = existing || (matches.length === 1 ? matches[0] : null);
        if (!subject && matches.length) throw new Error(`"${entry.subject}" matches more than one subject. Use a unique subject name.`);
        return { entry, subject, fields: {
          weekday: (weekdays.indexOf(entry.days[0]) + 6) % 7,
          start_time: entry.start,
          end_time: entry.end,
          room: entry.location
        } };
      });
      const userLabels = { ...(teacherLabels[accountUser.id] || {}) };
      const persistLabels = () => {
        teacherLabels[accountUser.id] = userLabels;
        localStorage.setItem("kognitpod-timetable-teachers-v1", JSON.stringify(teacherLabels));
      };
      for (const item of desired) {
        const { entry, fields } = item;
        if (!item.subject) {
          const key = entry.subject.trim().toLowerCase();
          const existing = byName.get(key);
          if (existing?.length) item.subject = existing[0];
          else {
            item.subject = await api.subjects.create({ name: entry.subject });
            accountSubjects.push(item.subject);
            byName.set(key, [item.subject]);
          }
        }
        fields.subject_id = item.subject.id;
        const original = accountSlots.find((slot) => slot.id === entry.id);
        let id = original?.id;
        if (original) {
          if (Object.entries(fields).some(([key, value]) => original[key] !== value)) {
            await api.timetable.updateSlot(id, fields);
            Object.assign(original, fields);
          }
        } else {
          const created = await api.timetable.addSlot(fields);
          id = created.id;
          entry.id = id;
          accountSlots.push(created);
        }
        userLabels[id] = entry.teacher;
        persistLabels();
      }
      for (const slot of [...accountSlots]) {
        if (state.classes.some((entry) => entry.id === slot.id)) continue;
        await api.timetable.removeSlot(slot.id);
        accountSlots = accountSlots.filter((item) => item.id !== slot.id);
        delete userLabels[slot.id];
        persistLabels();
      }
      window.location.assign(new URLSearchParams(location.search).has("reimport") ? "./calendar.html" : "./today.html");
    } catch (error) {
      const reason = error instanceof ApiError || error instanceof Error ? error.message : "The request failed.";
      setStatus(saveFeedback, `Could not finish saving: ${reason} Some changes may already be saved; review and retry.`, "error");
      state.isSaving = false;
      updateSaveButton();
    }
    return;
  }
  setStatus(saveFeedback, "Saving timetable in this browser…", "warning");
  const saved = saveLocalTimetable(state.classes);
  state.isSaving = false;

  if (!saved) {
    setStatus(saveFeedback, "This browser could not store your timetable. Free up local storage and try again.", "error");
    updateSaveButton();
    return;
  }

  window.location.assign(new URLSearchParams(location.search).has("reimport") ? "./calendar.html" : "./today.html");
});

function updateOfflineNotice() {
  offlineNotice.hidden = navigator.onLine;
  offlineNotice.textContent = navigator.onLine
    ? ""
    : accountMode ? "You're offline. Account timetable changes cannot be saved until you reconnect." : "You're offline. Timetable changes can still be saved on this device, but won't sync to an account.";
}

window.addEventListener("online", updateOfflineNotice);
window.addEventListener("offline", updateOfflineNotice);
updateOfflineNotice();
updateSaveButton();
renderSchedule();
if (loadError) {
  saveButton.disabled = true;
  classForm.querySelectorAll("input, select, button").forEach((element) => { element.disabled = true; });
  setStatus(saveFeedback, loadError instanceof Error ? loadError.message : "Could not load the timetable.", "error");
} else {
  setStatus(saveFeedback, "");
}