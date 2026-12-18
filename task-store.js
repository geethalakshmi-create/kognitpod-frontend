const storageKey = "kognitpod-sample-task-state-v1";

export const taskDefinitions = [
  {
    id: "payoff-matrix-notes",
    title: "Confirm payoff matrix notes",
    course: "ECON 204",
    dueGroup: "today",
    dueLabel: "Today",
    sourceTitle: "Nash Equilibrium & Dominant Strategies",
    sourceTopic: "ECON 204"
  },
  {
    id: "rs-configuration",
    title: "Review R/S configuration",
    course: "CHEM 241",
    dueGroup: "today",
    dueLabel: "Today",
    sourceTitle: "Chirality & Optical Activity",
    sourceTopic: "CHEM 241"
  },
  {
    id: "marked-moments",
    title: "Review marked moments",
    course: "CHEM 241",
    dueGroup: "upcoming",
    dueLabel: "Tomorrow",
    sourceTitle: "Chirality & Optical Activity",
    sourceTopic: "CHEM 241"
  },
  {
    id: "nash-revisit",
    title: "Revisit Nash equilibrium",
    course: "ECON 204",
    dueGroup: "upcoming",
    dueLabel: "Tomorrow",
    sourceTitle: "Nash Equilibrium & Dominant Strategies",
    sourceTopic: "ECON 204"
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
  return taskDefinitions.map((task) => ({
    ...task,
    completed: completed[task.id] === true,
    sample: true
  }));
}

export function setTaskCompletion(taskId, isComplete) {
  const current = readCompletionState();
  current[taskId] = Boolean(isComplete);
  try {
    localStorage.setItem(storageKey, JSON.stringify(current));
    return true;
  } catch {
    return false;
  }
}
