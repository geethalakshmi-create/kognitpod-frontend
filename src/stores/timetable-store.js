const storageKey = "kognitpod-local-timetable-v1";

export function loadLocalTimetable() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (!stored || !Array.isArray(stored.classes)) return null;
    return {
      classes: stored.classes.filter((item) => item && typeof item === "object"),
      savedAt: typeof stored.savedAt === "string" ? stored.savedAt : null
    };
  } catch {
    return null;
  }
}

export function saveLocalTimetable(classes) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      classes: classes.map(({ id, day, ...item }) => ({
        ...item,
        subject: String(item.subject || ""),
        days: Array.isArray(item.days) ? item.days.filter((day) => typeof day === "string") : [],
        start: String(item.start || ""),
        end: String(item.end || ""),
        location: String(item.location || ""),
        teacher: String(item.teacher || ""),
        source: String(item.source || "manual")
      })),
      savedAt: new Date().toISOString()
    }));
    return true;
  } catch {
    return false;
  }
}
