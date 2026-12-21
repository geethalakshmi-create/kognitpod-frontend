import { api } from "./src/api/client.js";
import { isAccountMode } from "./src/api/screen-mode.js";
import { ApiError } from "./src/api/kognitpod-api.js";

// Check if opened in read-only preview mode (?mode=preview)
const isPreviewMode = new URLSearchParams(location.search).get("mode") === "preview";

// DOM elements
const courseHeading = document.querySelector("#card-course-heading");
const question = document.querySelector("#card-question");
const answer = document.querySelector("#card-answer");
const source = document.querySelector("#card-source");
const progress = document.querySelector("#card-progress");
const recallButtons = [...document.querySelectorAll("[data-rating]")];
const recallFeedback = document.querySelector("#recall-feedback");
const recallSection = document.querySelector("#recall-section");
const previousButton = document.querySelector("#previous-card");
const nextButton = document.querySelector("#next-card");
const menuButton = document.querySelector("#review-menu-button");
const reviewMenu = document.querySelector("#review-menu");
const flashcardElement = document.querySelector("#flashcard");
const frontFace = document.querySelector("#flashcard-front");
const backFace = document.querySelector("#flashcard-back");
const flashcardScene = document.querySelector(".flashcard-scene");
const allDone = document.querySelector("#cards-all-done");
const progressBar = document.querySelector("#progress-bar");

// Return navigation
const returnDestinations = {
  subjects: { href: "subjects.html", label: "Subjects" },
  insights: { href: "insights.html", label: "Insights" },
  today: { href: "today.html", label: "Today" },
  search: { href: "search.html", label: "Search" },
  mock: { href: "mock-test-review.html", label: "Mock Test Review" }
};

const returnSource = new URLSearchParams(location.search).get("from");
const returnDestination = Object.hasOwn(returnDestinations, returnSource)
  ? returnDestinations[returnSource]
  : null;

if (returnDestination) {
  const completionLink = allDone.querySelector("a");
  completionLink.href = returnDestination.href;
  completionLink.textContent = `Back to ${returnDestination.label}`;
  document.querySelector(".review-close").href = returnDestination.href;

  const menuLink = reviewMenu.querySelector("a");
  menuLink.href = returnDestination.href;
  menuLink.textContent = `Return to ${returnDestination.label}`;
}

// State
let allCards = [];
let reviewCards = [];
let currentCardIndex = 0;
const reviewedCardIds = new Set();

let isFlipped = false;
let isAdvancing = false;
let advanceTimer = null;
let contentTimer = null;

const FLIP_DURATION_MS = 600;

// Update progress
function updateProgressBar() {
  const percentage = reviewCards.length
    ? (reviewedCardIds.size / reviewCards.length) * 100
    : 0;

  progressBar.style.width = `${percentage}%`;
}

// Flip card
function setFlipped(flipped) {
  isFlipped = flipped;

  flashcardElement.classList.toggle("is-flipped", flipped);
  flashcardElement.setAttribute("aria-pressed", String(flipped));

  flashcardElement.setAttribute(
    "aria-label",
    flipped
      ? "Flashcard answer. Press to flip back to the question."
      : "Flashcard question. Press to reveal the answer."
  );

  frontFace.setAttribute("aria-hidden", String(flipped));
  backFace.setAttribute("aria-hidden", String(!flipped));

  recallSection.hidden = isPreviewMode || !flipped;
}

function toggleCardFlip() {
  if (isAdvancing) return;
  setFlipped(!isFlipped);
}

// Show current card
function renderCard() {
  if (reviewCards.length === 0) {
    showAllDone();
    return;
  }

  allDone.hidden = true;
  flashcardScene.hidden = false;
  recallSection.hidden = true;
  nextButton.hidden = false;
  previousButton.hidden = false;

  const card = reviewCards[currentCardIndex];
  const wasFlipped = isFlipped;

  clearTimeout(contentTimer);

  const applyContent = () => {
    if (courseHeading) {
      courseHeading.textContent =
        card.subject_name ||
        card.subject ||
        card.session_title ||
        card.topic ||
        "General";
    }
    question.textContent = card.question || "No question available";
    answer.textContent = card.answer || "No answer available";
    source.textContent = `Source: ${card.source || "Your flashcard"}`;
  };

  setFlipped(false);

  if (wasFlipped) {
    contentTimer = setTimeout(
      applyContent,
      FLIP_DURATION_MS / 2
    );
  } else {
    applyContent();
  }

  progress.textContent = isPreviewMode
    ? `${currentCardIndex + 1} of ${reviewCards.length} · Preview`
    : `${currentCardIndex + 1} of ${reviewCards.length}`;

  updateProgressBar();

  previousButton.disabled = currentCardIndex === 0;
  nextButton.disabled =
    currentCardIndex === reviewCards.length - 1;

  recallFeedback.textContent = "";
  isAdvancing = false;

  recallButtons.forEach((button) => {
    button.disabled = false;
    button.setAttribute("aria-pressed", "false");
  });
}

// Show completion screen
function showAllDone() {
  clearTimeout(contentTimer);
  clearTimeout(advanceTimer);

  flashcardScene.hidden = true;
  recallSection.hidden = true;
  nextButton.hidden = true;
  previousButton.hidden = true;
  allDone.hidden = false;

  if (courseHeading) {
    courseHeading.textContent = isPreviewMode ? "Preview complete" : "Review complete";
  }

  const heading = allDone.querySelector("h2");
  const message = allDone.querySelector("p");

  heading.textContent = "You're all caught up";
  message.textContent =
    "There are no more flashcards due for review right now.";

  progress.textContent =
    `${reviewedCardIds.size} of ${reviewCards.length} · Complete`;

  progressBar.style.width = "100%";
}

// Load cards from backend
async function loadCardsFromBackend() {
  if (!isAccountMode()) {
    allCards = [];
    reviewCards = [];

    showAllDone();

    allDone.querySelector("h2").textContent =
      "Sign in to review your flashcards";

    allDone.querySelector("p").textContent =
      "Your saved flashcards will appear here after you sign in.";
    return;
  }

  try {
    const response = await api.cards.list({ due: true });

    const cards = Array.isArray(response)
      ? response
      : (response?.items || []);

    allCards = cards.map((card) => ({
      ...card,
      question: card.front,
      answer: card.back,
      source: card.source || card.topic || "Your flashcard"
    }));

    reviewCards = allCards;
    currentCardIndex = 0;
    reviewedCardIds.clear();

    renderCard();

  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return;
    console.error("Failed to load flashcards:", error);

    allDone.hidden = false;
    flashcardScene.hidden = true;

    allDone.querySelector("h2").textContent =
      "Could not load flashcards";

    allDone.querySelector("p").textContent =
      error?.message || "Please check your connection and try again.";
  }
}

// Navigation
function goToNextCard(completeAtEnd = false) {
  clearTimeout(advanceTimer);

  if (currentCardIndex < reviewCards.length - 1) {
    currentCardIndex += 1;
    renderCard();
    return;
  }

  if (completeAtEnd) {
    if (reviewedCardIds.size === reviewCards.length) {
      showAllDone();
    } else {
      isAdvancing = false;
      recallFeedback.textContent =
        "Please review this card before finishing.";
    }
  }
}

function goToPreviousCard() {
  clearTimeout(advanceTimer);

  if (currentCardIndex > 0) {
    currentCardIndex -= 1;
    renderCard();
  }
}

// Save rating to backend
async function saveRating(button) {
  if (isPreviewMode || isAdvancing || !isFlipped) return;

  const card = reviewCards[currentCardIndex];
  if (!card?.id) return;

  const rating = String(button.dataset.rating || "").toLowerCase();

  const validRatings = ["again", "hard", "good", "easy"];

  if (!validRatings.includes(rating)) {
    recallFeedback.textContent = "Invalid rating.";
    return;
  }

  isAdvancing = true;
  recallFeedback.textContent = "Saving your review...";

  recallButtons.forEach((item) => {
    item.disabled = true;
  });

  try {
    await api.cards.review(card.id, rating);

    reviewedCardIds.add(card.id);
    updateProgressBar();

    recallButtons.forEach((item) => {
      item.setAttribute(
        "aria-pressed",
        String(item === button)
      );
    });

    recallFeedback.textContent =
      `${rating.charAt(0).toUpperCase() + rating.slice(1)} saved successfully.`;

    advanceTimer = setTimeout(() => {
      recallButtons.forEach((item) => {
        item.disabled = false;
      });

      goToNextCard(true);
    }, 1000);

  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return;
    console.error("Failed to save review:", error);

    isAdvancing = false;

    recallFeedback.textContent =
      error?.message || "Could not save your review. Please try again.";

    recallButtons.forEach((item) => {
      item.disabled = false;
    });
  }
}

// Flashcard events
flashcardElement.addEventListener("click", toggleCardFlip);

flashcardElement.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    toggleCardFlip();
  }
});

// Rating events
recallButtons.forEach((button) => {
  button.addEventListener("click", () => {
    saveRating(button);
  });
});

// Previous and next buttons
previousButton.addEventListener("click", goToPreviousCard);

nextButton.addEventListener("click", () => {
  goToNextCard();
});

// Menu toggle
menuButton.addEventListener("click", () => {
  const isExpanded =
    menuButton.getAttribute("aria-expanded") === "true";

  menuButton.setAttribute("aria-expanded", String(!isExpanded));
  reviewMenu.hidden = isExpanded;
});

document.addEventListener("click", (event) => {
  if (
    reviewMenu.hidden ||
    event.target.closest(".review-menu-wrap")
  ) {
    return;
  }

  reviewMenu.hidden = true;
  menuButton.setAttribute("aria-expanded", "false");
});

// Start
loadCardsFromBackend();