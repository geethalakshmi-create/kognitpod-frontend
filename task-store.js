const storageKey = "kognitpod-sample-task-state-v1";
const manualStorageKey = "kognitpod-manual-tasks-v1";

export const taskDefinitions = [
  {
    id: "payoff-matrix-notes",
    title: "Confirm payoff matrix notes",
    course: "ECON 204",
    dueGroup: "today",
    dueLabel: "Today",
    sourceTitle: "Nash Equilibrium & Dominant Strategies",
    sourceTopic: "ECON 204",
    type: "homework"
  },
  {
    id: "rs-configuration",
    title: "Review R/S configuration",
    course: "CHEM 241",
    dueGroup: "today",
    dueLabel: "Today",
    sourceTitle: "Chirality & Optical Activity",
    sourceTopic: "CHEM 241",
    type: "reading"
  },
  {
    id: "marked-moments",
    title: "Review marked moments",
    course: "CHEM 241",
    dueGroup: "upcoming",
    dueLabel: "Tomorrow",
    sourceTitle: "Chirality & Optical Activity",
    sourceTopic: "CHEM 241",
    type: "reminder"
  },
  {
    id: "nash-revisit",
    title: "Revisit Nash equilibrium",
    course: "ECON 204",
    dueGroup: "upcoming",
    dueLabel: "Tomorrow",
    sourceTitle: "Nash Equilibrium & Dominant Strategies",
    sourceTopic: "ECON 204",
    type: "exam"
  }
];

function readCompletionState() {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || "{}");
  } catch {
    return {};
  }
}

export function listTasks() {
  const completed = readCompletionState();
  let manual = [];
  try { manual = JSON.parse(localStorage.getItem(manualStorageKey) || "[]"); } catch {}
  const samples = taskDefinitions.map((task) => ({
    ...task,
    completed: completed[task.id] === true,
    sample: true
  }));
  return [...manual, ...samples];
}

export function setTaskCompletion(taskId, isComplete) {
  let manual = [];
  try { manual = JSON.parse(localStorage.getItem(manualStorageKey) || "[]"); } catch {}
  const manualTask = manual.find((task) => task.id === taskId);
  if (manualTask) {
    manualTask.completed = Boolean(isComplete);
    try { localStorage.setItem(manualStorageKey, JSON.stringify(manual)); return true; } catch { return false; }
  }
  const current = readCompletionState();
  current[taskId] = Boolean(isComplete);
  try {
    localStorage.setItem(storageKey, JSON.stringify(current));
    return true;
  } catch {
    return false;
  }
}

export function addManualTask(task) {
  let manual = [];
  try { manual = JSON.parse(localStorage.getItem(manualStorageKey) || "[]"); } catch {}
  const due = String(task.dueDate || "");
  const isToday = due === new Date().toISOString().slice(0, 10);
  const entry = {
    id: `manual-${Date.now()}`,
    title: String(task.title || "Untitled task"),
    course: String(task.course || "Personal"),
    dueGroup: isToday ? "today" : "upcoming",
    dueLabel: due ? new Date(`${due}T12:00:00`).toLocaleDateString(undefined, { month:"short", day:"numeric" }) : "Upcoming",
    dueDate: due,
    type: ["homework","exam","deadline","reminder","reading"].includes(task.type) ? task.type : "reminder",
    sourceTitle: "Created manually",
    sourceTopic: String(task.course || "Personal"),
    completed: false,
    sample: false
  };
  manual.push(entry);
  try { localStorage.setItem(manualStorageKey, JSON.stringify(manual)); return entry; } catch { return null; }
}
