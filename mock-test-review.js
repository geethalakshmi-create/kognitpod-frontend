import { api } from "./src/api/client.js";
import { ApiError } from "./src/api/kognitpod-api.js";
import { isAccountMode } from "./src/api/screen-mode.js";

const form = document.querySelector("#mock-upload-form");
const subjectSelect = document.querySelector("#mock-subject");
const questionText = document.querySelector("#mock-question-text");
const answerKey = document.querySelector("#mock-answer-key");
const uploadInput = document.querySelector("#mock-upload");
const feedback = document.querySelector("#mock-feedback");
const uploadState = document.querySelector("#mock-upload-state");
const resultsState = document.querySelector("#mock-results-state");

function isUnauthorized(error) {
  return error instanceof ApiError && error.status === 401;
}

function renderReviewList(items) {
  if (!Array.isArray(items) || items.length === 0) return;
  const latest = items[0];
  if (latest?.status === "ready" && uploadState && resultsState) {
    uploadState.hidden = true;
    resultsState.hidden = false;
  }
}

async function loadAccountReviews() {
  if (!isAccountMode()) return;
  try {
    const items = await api.testReviews.list();
    renderReviewList(items);
  } catch (error) {
    if (isUnauthorized(error)) return;
    if (feedback) {
      feedback.textContent = `Could not load test reviews: ${error.message}`;
    }
  }
}

form?.addEventListener("submit", async (event) => {
  if (!isAccountMode()) return;
  event.preventDefault();

  const photos = Array.from(uploadInput?.files || []);
  const typed_text = questionText?.value?.trim() || "";
  const answer_key = answerKey?.value?.trim() || "";
  const title = subjectSelect?.value ? `${subjectSelect.value} Mock Test` : "";

  if (!photos.length && !typed_text) {
    if (feedback) feedback.textContent = "Add question text or at least one photo first.";
    return;
  }

  try {
    if (feedback) feedback.textContent = "Uploading mock test for review...";
    const created = await api.testReviews.create({
      photos,
      typed_text,
      answer_key,
      title,
    });

    if (feedback) feedback.textContent = "Grading in progress...";
    const finished = await api.testReviews.waitUntilReady(created.id);
    if (finished.status === "failed") {
      if (feedback) feedback.textContent = "Review processing failed. Try reprocessing.";
      return;
    }

    await loadAccountReviews();
    if (feedback) feedback.textContent = "Test review ready.";
  } catch (error) {
    if (isUnauthorized(error)) return;
    if (feedback) feedback.textContent = `Review failed: ${error.message}`;
  }
});

loadAccountReviews();
