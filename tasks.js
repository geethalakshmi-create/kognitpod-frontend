import { listTasks, setTaskCompletion } from "./task-store.js";

const filterButtons = [...document.querySelectorAll("[data-task-filter]")];
const taskList = document.querySelector("#task-page-list");
const emptyState = document.querySelector("#task-empty-state");
const emptyMessage = document.querySelector("#task-empty-message");
const feedback = document.querySelector("#tasks-feedback");
let activeFilter = "today";

function renderTasks() {
  const allTasks = listTasks();
  const visibleTasks = activeFilter === "done"
    ? allTasks.filter((task) => task.completed)
    : allTasks.filter((task) => !task.completed && task.dueGroup === activeFilter);

  taskList.replaceChildren();
  emptyState.hidden = visibleTasks.length > 0;
  if (!visibleTasks.length) {
    emptyMessage.textContent = activeFilter === "done"
      ? "No sample tasks completed yet. Check one off when you finish it."
      : `No sample tasks due ${activeFilter === "today" ? "today" : "upcoming"}.`;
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
    due.textContent = `${task.course} · ${task.dueLabel} · Sample task`;
    const source = document.createElement("a");
    source.href = `lecture-detail.html?from=tasks&topic=${encodeURIComponent(task.course)}&v=4`;
    source.textContent = `Source lecture: ${task.sourceTitle}`;
    copy.append(title, due, source);
    row.append(control, copy);

    checkbox.addEventListener("change", () => {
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

renderTasks();
