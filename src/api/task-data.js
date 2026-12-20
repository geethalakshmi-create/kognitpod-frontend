import { api } from "./client.js";

const courseKey = "kognitpod-task-courses-v1";

export function useAccountTasks() {
  return api.loggedIn && sessionStorage.getItem("kognitpod-demo-mode") !== "true";
}

function localDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function readCourses() {
  const raw = localStorage.getItem(courseKey);
  if (!raw) return {};
  const courses = JSON.parse(raw);
  if (!courses || typeof courses !== "object" || Array.isArray(courses)) {
    throw new Error("Saved task courses have an unrecognised format.");
  }
  return courses;
}

export async function listAccountTasks() {
  const [tasks, user] = await Promise.all([api.tasks.list(), api.me()]);
  const courses = readCourses()[user.id] || {};
  const today = localDate(new Date());
  return tasks.map((task) => {
    const due = task.due_at ? new Date(task.due_at) : null;
    const validDue = due && !Number.isNaN(due.getTime());
    const day = validDue ? localDate(due) : "";
    return {
      id: task.id,
      title: task.title,
      course: courses[task.id] || "Personal",
      dueGroup: day && day <= today ? "today" : "upcoming",
      dueLabel: validDue ? due.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "No due date",
      type: task.kind,
      completed: task.done,
      sessionId: task.session_id
    };
  });
}

export async function createAccountTask({ title, type, dueDate, course }) {
  let courses;
  let user;
  if (course) {
    user = await api.me();
    courses = readCourses();
  }
  const task = await api.tasks.create({
    title,
    kind: type,
    due_at: dueDate ? new Date(`${dueDate}T12:00:00`).toISOString() : null
  });
  let warning = "";
  if (course) {
    try {
      courses[user.id] = { ...courses[user.id], [task.id]: course };
      localStorage.setItem(courseKey, JSON.stringify(courses));
    } catch (error) {
      warning = `The task was created, but its course could not be saved in this browser: ${error.message}`;
    }
  }
  return { task, warning };
}
