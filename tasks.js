import { listTasks, setTaskCompletion, addManualTask } from "./src/stores/task-store.js";
import { api } from "./src/api/client.js";
import { useAccountTasks, listAccountTasks, createAccountTask } from "./src/api/task-data.js";
import { ApiError } from "./src/api/kognitpod-api.js";

const filterButtons = [...document.querySelectorAll("[data-task-filter]")];
const taskList = document.querySelector("#task-page-list");
const emptyState = document.querySelector("#task-empty-state");
const emptyMessage = document.querySelector("#task-empty-message");
const feedback = document.querySelector("#tasks-feedback");
let activeFilter = "today";
let accountMode = false;
let accountTasks = [];

function renderTasks() {
  const allTasks = accountMode ? accountTasks : listTasks();
  const visibleTasks = activeFilter === "done"
    ? allTasks.filter((task) => task.completed)
    : allTasks.filter((task) => !task.completed && task.dueGroup === activeFilter);

  taskList.replaceChildren();
  emptyState.hidden = visibleTasks.length > 0;
  if (!visibleTasks.length) {
    emptyMessage.textContent = activeFilter === "done"
      ? `No ${accountMode ? "" : "sample "}tasks completed yet. Check one off when you finish it.`
      : `No ${accountMode ? "" : "sample "}tasks due ${activeFilter === "today" ? "today" : "upcoming"}.`;
  }

  for (const task of visibleTasks) {
    const row = document.createElement("article");
    row.className = `task-page-card app-card${task.completed ? " is-complete" : ""}`;
    const control = document.createElement("label");
    control.className = "task-checkbox-label";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = task.completed;
    checkbox.setAttribute("aria-label", `Mark ${task.title} ${task.completed ? "not done" : "done"}`);
    const check = document.createElement("span");
    check.className = "task-page-checkbox";
    check.setAttribute("aria-hidden", "true");
    const checkIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    checkIcon.setAttribute("viewBox", "0 0 16 16");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "m3.5 8.2 3 3 6-6.2");
    checkIcon.append(path);
    check.append(checkIcon);
    control.append(checkbox, check);

    const copy = document.createElement("div");
    copy.className = "task-page-copy";
    const title = document.createElement("h2");
    title.textContent = task.title;
    const due = document.createElement("p");
    due.textContent = `${task.course} · ${task.dueLabel} · ${task.type || "reminder"}${accountMode ? "" : task.sample ? " · Sample task" : " · Manual task"}`;
    copy.append(title, due);
    if (!accountMode && task.sourceTitle) {
      const source = document.createElement("a");
      source.href = `lecture-detail.html?from=tasks&topic=${encodeURIComponent(task.course)}&v=4`;
      source.textContent = `Source lecture: ${task.sourceTitle}`;
      copy.append(source);
    }
    row.append(control, copy);

    checkbox.addEventListener("change", async () => {
      if (accountMode) {
        checkbox.disabled = true;
        try {
          await api.tasks.update(task.id, { done: checkbox.checked });
          task.completed = checkbox.checked;
          feedback.textContent = "Task updated.";
          renderTasks();
        } catch (error) {
          checkbox.checked = task.completed;
          checkbox.disabled = false;
          feedback.textContent = error instanceof ApiError || error instanceof Error ? error.message : "Could not update the task.";
        }
        return;
      }
      const saved = setTaskCompletion(task.id, checkbox.checked);
      feedback.textContent = saved
        ? "Task completion saved in this browser only; it is not synced to an account."
        : "This browser couldn't save the task change. It hasn't synced to an account.";
      renderTasks();
    });
    taskList.append(row);
  }
}

filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    activeFilter = button.dataset.taskFilter;
    filterButtons.forEach((item) => item.setAttribute("aria-selected", String(item === button)));
    feedback.textContent = "";
    renderTasks();
  });
});

const addTaskButton = document.querySelector("#add-task-button");
const manualTaskForm = document.querySelector("#manual-task-form");
const cancelTaskButton = document.querySelector("#cancel-task-button");
const manualTaskFeedback = document.querySelector("#manual-task-feedback");

addTaskButton?.addEventListener("click", () => {
  manualTaskForm.hidden = false;
  document.querySelector("#manual-task-title").focus();
});
cancelTaskButton?.addEventListener("click", () => {
  manualTaskForm.hidden = true;
  manualTaskForm.reset();
  manualTaskFeedback.textContent = "";
});
manualTaskForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const title = document.querySelector("#manual-task-title").value.trim();
  if (!title) {
    manualTaskFeedback.textContent = "Enter a task title.";
    return;
  }
  const task = {
    title,
    course: document.querySelector("#manual-task-course").value.trim(),
    type: document.querySelector("#manual-task-type").value,
    dueDate: document.querySelector("#manual-task-date").value
  };
  if (accountMode) {
    const submit = manualTaskForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    manualTaskFeedback.textContent = "Saving task…";
    try {
      const { warning } = await createAccountTask(task);
      manualTaskForm.reset();
      manualTaskForm.hidden = true;
      feedback.textContent = warning || "Task saved. Its course is stored in this browser only.";
    } catch (error) {
      manualTaskFeedback.textContent = error instanceof ApiError || error instanceof Error ? error.message : "Could not save the task.";
      submit.disabled = false;
      return;
    }
    try {
      accountTasks = await listAccountTasks();
      renderTasks();
    } catch (error) {
      const message = error instanceof ApiError || error instanceof Error ? error.message : "Could not refresh tasks.";
      feedback.textContent = `${feedback.textContent} Could not refresh the list: ${message}`;
    } finally {
      submit.disabled = false;
    }
    return;
  }
  const added = addManualTask(task);
  if (!added) {
    manualTaskFeedback.textContent = "This browser could not save the task.";
    return;
  }
  manualTaskForm.reset();
  manualTaskForm.hidden = true;
  feedback.textContent = "Task saved in this browser only.";
  renderTasks();
});

async function initializeTasks() {
  try {
    accountMode = useAccountTasks();
    if (accountMode) {
      const sampleLabel = document.querySelector(".tasks-sample-label");
      const intro = document.querySelector(".tasks-intro");
      const localNotice = document.querySelector(".tasks-local-notice");

      if (sampleLabel) sampleLabel.textContent = "Your tasks";
      if (intro) intro.textContent = "Your study follow-ups.";
      if (localNotice) localNotice.textContent = "Task courses are stored in this browser only and do not sync.";

      feedback.textContent = "Loading tasks…";
      if (addTaskButton) addTaskButton.disabled = true;
      accountTasks = await listAccountTasks();
      feedback.textContent = "";
      if (addTaskButton) addTaskButton.disabled = false;
    }
    renderTasks();
  } catch (error) {
    taskList.replaceChildren();
    emptyState.hidden = true;
    if (addTaskButton) addTaskButton.disabled = true;
    feedback.textContent = error instanceof ApiError || error instanceof Error ? error.message : "Could not load tasks.";
  }
}

initializeTasks();
