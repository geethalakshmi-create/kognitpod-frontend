import { api } from "./src/api/client.js";

const params = new URLSearchParams(window.location.search);
const sessionId = params.get("id");
const scope = params.get("scope") === "concept" ? "concept" : "lecture";
const conceptId = params.get("concept") || "";
const conceptIndex = Number(params.get("concept_index"));

const badgeEl = document.querySelector(".shared-document .batch2-label");
const sampleEl = document.querySelector("#shared-sample");
const dynamicEl = document.querySelector("#shared-dynamic");
const courseEl = document.querySelector("#shared-course");
const titleEl = document.querySelector("#shared-title");
const sectionsEl = document.querySelector("#shared-sections");

function makeCard(heading, bodyText, extraHtml = "") {
  const sec = document.createElement("section");
  sec.className = "batch2-card app-card shared-note";
  sec.innerHTML = `<h2>${heading}</h2><p>${bodyText}</p>${extraHtml}`;
  return sec;
}

function escapeText(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function renderShared() {
  if (!sessionId || !api.sessions?.get) return;

  try {
    const session = await api.sessions.get(sessionId);
    const note = session?.note || {};
    const blocks = Array.isArray(note.concept_blocks) ? note.concept_blocks : [];

    if (sampleEl) sampleEl.hidden = true;
    if (dynamicEl) dynamicEl.hidden = false;
    if (courseEl) courseEl.textContent = session.course || session.mode || "Shared KognitPod item";
    if (sectionsEl) sectionsEl.innerHTML = "";

    if (scope === "concept") {
      const matched =
        blocks.find((b, i) => String(b.id ?? b.concept_block_id ?? i + 1) === conceptId) ||
        (Number.isInteger(conceptIndex) ? blocks[conceptIndex] : null) ||
        blocks[0];

      if (badgeEl) badgeEl.textContent = "Read-only shared concept";
      if (titleEl) titleEl.textContent = matched?.title || "Shared concept";
      if (sectionsEl) {
        const formulas = Array.isArray(matched?.formulas) && matched.formulas.length
          ? `<pre><code>${escapeText(matched.formulas.join("\n"))}</code></pre>`
          : "";
        sectionsEl.appendChild(
          makeCard(
            session.title || "From lecture",
            escapeText(matched?.explanation || "No explanation available."),
            formulas
          )
        );
      }
      return;
    }

    if (badgeEl) badgeEl.textContent = "Read-only shared lecture";
    if (titleEl) titleEl.textContent = note.title || session.title || "Shared lecture";
    if (sectionsEl) {
      sectionsEl.appendChild(
        makeCard("Lecture notes", escapeText(note.summary || "No summary available."))
      );
      blocks.forEach((b, i) => {
        sectionsEl.appendChild(
          makeCard(
            `Concept ${String(i + 1).padStart(2, "0")}: ${escapeText(b.title || "Concept")}`,
            escapeText(b.explanation || "")
          )
        );
      });
    }
  } catch {
    // Keep the read-only ECON 204 sample visible if unauthenticated or unavailable.
  }
}

renderShared();