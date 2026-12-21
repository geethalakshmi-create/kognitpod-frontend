import { api, ApiError } from "./src/api/client.js";
import { isDemoMode } from "./src/api/screen-mode.js";

const lectureParams = new URLSearchParams(window.location.search);
const sessionId = lectureParams.get("id");
const origin = lectureParams.get("from");
const backTarget = origin === "today" ? "today.html" : origin === "tasks" ? "tasks.html" : "lectures.html";
const backLinks = [document.querySelector("#lecture-back"), document.querySelector(".lecture-bottom-back")].filter(Boolean);
const shareButton = document.querySelector("#share-lecture");
const tabs = [...document.querySelectorAll(".lecture-detail-tabs a")];
const boardDialog = document.querySelector("#board-image-dialog");
const shareDialog = document.querySelector("#lecture-share-sheet");
const shareStatus = document.querySelector("#share-sheet-status");

let activeBlobUrls = [];

function revokeBlobUrls() {
  for (const url of activeBlobUrls) URL.revokeObjectURL(url);
  activeBlobUrls = [];
}

window.addEventListener("pagehide", revokeBlobUrls);

const sampleLectures = {
  "CHEM 241": {
    title: "Lecture 14: Chirality & Optical Activity",
    course: "CHEM 241 · Organic Chemistry",
    summary: "This sample lesson introduces how substituent priorities determine stereochemical configuration, then connects molecular symmetry to chirality.",
    points: [
      "Rank substituents by atomic number at the first point of difference.",
      "Read 1 → 2 → 3 with the lowest-priority group pointing away.",
      "Check for an internal plane of symmetry when identifying meso compounds."
    ],
    concepts: [
      {
        title: "Cahn–Ingold–Prelog R/S Rules",
        summary: "Rank substituents by atomic number. With the lowest-priority group pointing away, trace 1 → 2 → 3: clockwise is (R), and counterclockwise is (S).",
        detail: "If substituent #4 points toward you, reverse the result. Compare the atoms attached at the first point of difference when priorities are tied. This is sample study content and has not been verified against a real transcript.",
        source: "Source: Lecture 14 · Sample context"
      },
      {
        title: "Meso Compounds",
        summary: "A meso compound has stereocenters but is achiral because an internal plane of symmetry makes its mirror image superimposable.",
        detail: "Check for an internal plane of symmetry after assigning the stereocenters. Opposite configurations may cancel the molecule's overall chirality when the molecule remains superimposable on its mirror image. Sample content for review.",
        source: "Source: Lecture 14 · Sample context"
      }
    ],
    boardAvailable: true
  },
  "CHEM 241 SN1": {
    title: "Sample lecture: SN1 vs SN2 Reaction Mechanisms",
    course: "CHEM 241 · Organic Chemistry",
    summary: "This sample lesson compares unimolecular and bimolecular nucleophilic substitution, including their rate behavior and stereochemical outcomes.",
    points: [
      "SN1 proceeds through a carbocation intermediate and has a first-order rate law.",
      "SN2 occurs in one concerted step and has a second-order rate law.",
      "Nucleophile strength, substrate structure, solvent, and steric hindrance affect the pathway."
    ],
    concepts: [
      {
        title: "SN1 Mechanism",
        summary: "The leaving group departs first to form a carbocation; nucleophilic attack follows.",
        detail: "The rate depends on substrate concentration for the rate-determining ionization step. A planar carbocation can allow attack from either face. Sample study content, not verified against a real transcript.",
        source: "Source: Sample CHEM 241 lecture · Context unverified"
      },
      {
        title: "SN2 Mechanism",
        summary: "The nucleophile attacks as the leaving group departs in a single concerted step.",
        detail: "The rate depends on both substrate and nucleophile concentration. Backside attack produces inversion at a stereogenic center. Sample content for review.",
        source: "Source: Sample CHEM 241 lecture · Context unverified"
      }
    ],
    boardAvailable: false
  },
  "ECON 204": {
    title: "Sample lecture: Nash Equilibrium & Dominant Strategies",
    course: "ECON 204 · Game Theory",
    summary: "This sample lesson introduces strategy profiles, best responses, and the idea of a Nash equilibrium in a payoff setting.",
    points: [
      "A strategy is a player's planned action in a game.",
      "A best response gives the strongest payoff for the other players' choices.",
      "At a Nash equilibrium, no player benefits from changing strategy alone."
    ],
    concepts: [
      {
        title: "Nash Equilibrium",
        summary: "A Nash equilibrium is a strategy profile where each player's choice is a best response to the choices of the others.",
        detail: "Test a strategy profile by checking each player's unilateral alternatives. This explanation is sample study content and has not been verified against a real transcript.",
        source: "Source: Sample ECON lecture · Context unverified"
      },
      {
        title: "Dominant Strategies",
        summary: "A dominant strategy gives a player an equal or better payoff regardless of the other player's choice.",
        detail: "Compare the player's payoff across every possible action by the other players. This is sample content for study, not verified lecture output.",
        source: "Source: Sample ECON lecture · Context unverified"
      }
    ],
    boardAvailable: false
  }
};

function renderPoints(points) {
  const keyPointsList = document.querySelector("#key-points-list");
  if (!keyPointsList) return;
  keyPointsList.replaceChildren(...points.map((point) => {
    const item = document.createElement("li");
    item.textContent = point;
    return item;
  }));
}

function setBoardUnavailable(message) {
  const openBtn = document.querySelector("#open-board-image");
  const caption = document.querySelector(".board-caption");
  const unavailable = document.querySelector("#board-unavailable");
  if (openBtn) openBtn.hidden = true;
  if (caption) caption.hidden = true;
  if (unavailable) {
    unavailable.hidden = false;
    if (message) unavailable.textContent = message;
  }
}

async function loadBoardPhoto(id, snapId) {
  revokeBlobUrls();
  try {
    const blob = await api.sessions.photoBlob(id, snapId);
    const url = URL.createObjectURL(blob);
    activeBlobUrls.push(url);
    const openBtn = document.querySelector("#open-board-image");
    const img = boardDialog?.querySelector("img") || openBtn?.querySelector("img");
    if (img) img.src = url;
    if (openBtn) openBtn.hidden = false;
    const unavailable = document.querySelector("#board-unavailable");
    if (unavailable) unavailable.hidden = true;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    setBoardUnavailable("Board image could not be loaded.");
  }
}

function renderDemoLecture() {
  const topic = lectureParams.get("topic") || "CHEM 241";
  const lectureKey = lectureParams.get("lecture") === "sn1"
    ? "CHEM 241 SN1"
    : topic.startsWith("ECON") ? "ECON 204" : "CHEM 241";
  const lecture = sampleLectures[lectureKey];

  document.querySelector("#lecture-title").textContent = lecture.title;
  document.querySelector("#lecture-course-line").textContent = lecture.course;
  document.querySelector("#lecture-meta-line").textContent = "Sample lecture · Date and duration unavailable";
  document.querySelector("#lecture-teacher-line").textContent = "Teacher unavailable · backend data not provided";
  document.querySelector("#lecture-summary-text").textContent = lecture.summary;
  document.querySelector("#lecture-formula").innerHTML = lectureParams.get("lecture") === "sn1"
    ? "<strong>SN1/SN2 rule:</strong> SN1 is stepwise through a carbocation; SN2 is concerted with backside attack."
    : topic.startsWith("ECON")
      ? "<strong>Nash equilibrium rule:</strong> No player improves payoff by changing strategy alone."
      : "<strong>R/S rule:</strong> 1 → 2 → 3 clockwise = R, counterclockwise = S, with priority 4 away.";
  renderPoints(lecture.points);

  for (const [index, concept] of lecture.concepts.entries()) {
    const conceptId = index === 0 ? "one" : "two";
    document.querySelector(`#concept-${conceptId}-title`).textContent = concept.title;
    document.querySelector(`#concept-${conceptId}-summary`).textContent = concept.summary;
    document.querySelector(`#concept-${conceptId}-detail`).textContent = concept.detail;
    document.querySelector(`#concept-${conceptId}-source`).textContent = concept.source;
  }

  if (!lecture.boardAvailable) setBoardUnavailable();
}

async function loadAccountLecture() {
  if (!sessionId) {
    document.querySelector("#lecture-title").textContent = "Lecture not found";
    document.querySelector("#lecture-course-line").textContent = "Account lecture";
    document.querySelector("#lecture-summary-text").textContent = "Select a lecture from your Lectures list.";
    renderPoints([]);
    setBoardUnavailable("No lecture selected.");
    return;
  }

  document.querySelector("#lecture-title").textContent = "Loading lecture…";
  try {
    const session = await api.sessions.get(sessionId);
    document.querySelector("#lecture-title").textContent = session.title || "Untitled lecture";
    document.querySelector("#lecture-course-line").textContent = session.subject_name || "General";
    document.querySelector("#lecture-meta-line").textContent = session.started_at
      ? new Date(session.started_at).toLocaleString()
      : "Date unavailable";
    document.querySelector("#lecture-teacher-line").textContent = "Teacher unavailable · backend data not provided";
    document.querySelector("#lecture-summary-text").textContent = session.summary || "No summary available yet.";

    const points = Array.isArray(session.key_points) ? session.key_points : [];
    renderPoints(points.length ? points : ["No key points available yet."]);

    const firstSnapId = session.snapshots?.[0]?.id;
    if (firstSnapId) {
      await loadBoardPhoto(session.id, firstSnapId);
    } else {
      setBoardUnavailable("No board photos attached to this lecture.");
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    document.querySelector("#lecture-title").textContent = "Could not load lecture";
    document.querySelector("#lecture-summary-text").textContent =
      err instanceof ApiError ? err.message : "Failed to load this lecture.";
    setBoardUnavailable("Board image unavailable.");
  }
}

backLinks.forEach((link) => { link.href = backTarget; });

function updateActiveTab() {
  const activeHash = window.location.hash || "#overview";
  tabs.forEach((tab) => {
    if (tab.hash === activeHash) {
      tab.setAttribute("aria-current", "location");
      tab.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    } else {
      tab.removeAttribute("aria-current");
    }
  });
}

tabs.forEach((tab) => tab.addEventListener("click", () => window.setTimeout(updateActiveTab, 0)));
window.addEventListener("hashchange", updateActiveTab);
updateActiveTab();

shareButton?.addEventListener("click", () => {
  shareButton.setAttribute("aria-expanded", "true");
  shareStatus.textContent = "Lecture sharing is not configured. No public link has been created.";
  shareDialog.showModal();
});

document.querySelector("#close-share-sheet")?.addEventListener("click", () => {
  shareDialog.close();
  shareButton?.setAttribute("aria-expanded", "false");
});

shareDialog?.addEventListener("close", () => shareButton?.setAttribute("aria-expanded", "false"));

document.querySelector("#open-board-image")?.addEventListener("click", () => boardDialog.showModal());
document.querySelector("#close-board-image")?.addEventListener("click", () => boardDialog.close());
boardDialog?.addEventListener("click", (event) => {
  if (event.target === boardDialog) boardDialog.close();
});

if (isDemoMode()) {
  renderDemoLecture();
} else {
  loadAccountLecture();
}