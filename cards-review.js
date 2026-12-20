// Sample cards data with unique IDs
const sampleCards = [
  {
    id: "card-1",
    position: 6,
    question: "Why is the lowest-priority substituent placed away from the viewer before assigning stereochemistry?",
    answer: "Orienting substituent #4 away lets you read the 1 → 2 → 3 sequence directly: clockwise is (R), counterclockwise is (S).",
    source: "Lecture 13 · 09:48"
  },
  {
    id: "card-2",
    position: 7,
    question: "If the lowest-priority substituent (#4) is on a wedge pointing toward you, how do you determine (R) or (S)?",
    answer: "Trace 1 → 2 → 3 as usual, then reverse the result: clockwise becomes (S) and counterclockwise becomes (R).",
    source: "Lecture 14 · 14:22"
  },
  {
    id: "card-3",
    position: 8,
    question: "What does an R configuration describe about the order of substituent priorities?",
    answer: "With the lowest-priority group pointing away, priorities 1 → 2 → 3 move clockwise for an R configuration.",
    source: "Lecture 14 · 16:05"
  }
];

// LocalStorage key for review history
const REVIEW_STORAGE_KEY = "kognitpod-card-reviews-v1";
const REVIEW_INTERVALS = {
  "Again": 60 * 1000,           // 1 minute
  "Hard": 12 * 60 * 60 * 1000,  // 12 hours
  "Good": 24 * 60 * 60 * 1000,  // 1 day
  "Easy": 4 * 24 * 60 * 60 * 1000 // 4 days
};

// Initialize cards with review history from localStorage
function initializeCards() {
  const reviews = getReviewHistory();
  return sampleCards.map(card => {
    const cardReviewData = reviews[card.id];
    return {
      ...card,
      reviews: cardReviewData?.reviews || [],
      nextReviewDate: cardReviewData?.nextReviewDate || Date.now(),
      reviewCount: cardReviewData?.reviewCount || 0
    };
  });
}

// Get review history from localStorage
function getReviewHistory() {
  try {
    return JSON.parse(localStorage.getItem(REVIEW_STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

// Save review for a card
function saveCardReview(cardId, rating) {
  try {
    const reviews = getReviewHistory();
    if (!reviews[cardId]) {
      reviews[cardId] = { reviews: [], nextReviewDate: Date.now(), reviewCount: 0 };
    }

    reviews[cardId].reviews.push({
      rating: rating,
      timestamp: Date.now()
    });

    // Calculate next review date based on rating interval
    reviews[cardId].nextReviewDate = Date.now() + REVIEW_INTERVALS[rating];
    reviews[cardId].reviewCount = (reviews[cardId].reviewCount || 0) + 1;

    localStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify(reviews));
    return reviews[cardId];
  } catch (error) {
    console.error("Failed to save card review:", error);
    return null;
  }
}

// Get cards that are due for review (or all cards if none are due)
function getCardsForReview(cards) {
  const now = Date.now();
  const dueCards = cards.filter(card => card.nextReviewDate <= now);

  // If no cards are due today, show all cards for initial learning
  return dueCards.length > 0 ? dueCards : cards;
}

// Get review interval label for display
function getIntervalLabel(rating) {
  switch (rating) {
    case "Again": return "1m";
    case "Hard": return "12h";
    case "Good": return "1d";
    case "Easy": return "4d";
    default: return "";
  }
}

// Update progress bar
function updateProgressBar() {
  if (reviewCards.length === 0) return;
  const percentage = (reviewedCardIds.size / reviewCards.length) * 100;
  progressBar.style.width = `${percentage}%`;
}

// DOM elements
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

// State management
let allCards = [];
let reviewCards = [];
let currentCardIndex = 0;
const reviewedCardIds = new Set();
let isFlipped = false;
let isAdvancing = false;
let advanceTimer = null;
let contentTimer = null;
const FLIP_DURATION_MS = 600;

// Apply flipped state to the card and its accessibility attributes
function setFlipped(flipped) {
  isFlipped = flipped;
  flashcardElement.classList.toggle("is-flipped", flipped);
  flashcardElement.setAttribute("aria-pressed", String(flipped));
  flashcardElement.setAttribute(
    "aria-label",
    flipped ? "Flashcard answer. Press to flip back to the question." : "Flashcard question. Press to reveal the answer."
  );
  frontFace.setAttribute("aria-hidden", String(flipped));
  backFace.setAttribute("aria-hidden", String(!flipped));
  recallSection.hidden = !flipped;
}

// Initialize and render card
function renderCard() {
  if (reviewCards.length === 0) {
    showAllDone();
    return;
  }

  const card = reviewCards[currentCardIndex];
  const wasFlipped = isFlipped;

  // Always return to the front. If the answer side is showing, swap the text
  // halfway through the flip back so the next answer is never seen.
  clearTimeout(contentTimer);
  const applyContent = () => {
    question.textContent = card.question;
    answer.textContent = card.answer;
    source.textContent = `Source: ${card.source}`;
  };
  setFlipped(false);
  if (wasFlipped) {
    contentTimer = setTimeout(applyContent, FLIP_DURATION_MS / 2);
  } else {
    applyContent();
  }

  const totalCards = reviewCards.length;
  progress.textContent = `${currentCardIndex + 1} of ${totalCards}`;
  updateProgressBar();

  previousButton.disabled = currentCardIndex === 0;
  nextButton.disabled = currentCardIndex === totalCards - 1;

  recallFeedback.textContent = "";
  isAdvancing = false;

  recallButtons.forEach((button) => {
    button.setAttribute("aria-pressed", "false");
  });
}

// Show all done message
function showAllDone() {
  clearTimeout(contentTimer);
  flashcardScene.hidden = true;
  document.querySelector(".recall-section").hidden = true;
  nextButton.hidden = true;
  previousButton.hidden = true;
  allDone.hidden = false;
  progress.textContent = `${reviewedCardIds.size} of ${reviewCards.length} · Complete`;
  progressBar.style.width = "100%";
}

// Flip the card between question and answer
function toggleCardFlip() {
  if (isAdvancing) return;
  setFlipped(!isFlipped);
}

// Advance to next card
function goToNextCard(completeAtEnd = false) {
  clearTimeout(advanceTimer);
  if (currentCardIndex < reviewCards.length - 1) {
    currentCardIndex += 1;
    renderCard();
  } else if (completeAtEnd) {
    if (reviewedCardIds.size === reviewCards.length) showAllDone();
    else renderCard();
  }
}

// Go to previous card
function goToPreviousCard() {
  clearTimeout(advanceTimer);
  if (currentCardIndex > 0) {
    currentCardIndex -= 1;
    renderCard();
  }
}

// Whole card is clickable and keyboard accessible
flashcardElement.addEventListener("click", toggleCardFlip);
flashcardElement.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    toggleCardFlip();
  }
});

// Rating button handlers
recallButtons.forEach((button) => {
  button.addEventListener("click", () => {
    if (isAdvancing || !isFlipped) return;
    isAdvancing = true;

    const rating = button.dataset.rating;
    const card = reviewCards[currentCardIndex];

    const savedReview = saveCardReview(card.id, rating);
    if (savedReview) reviewedCardIds.add(card.id);
    updateProgressBar();

    recallButtons.forEach((item) => {
      item.setAttribute("aria-pressed", String(item === button));
    });

    recallFeedback.textContent = `${rating} selected · This card will return in ${getIntervalLabel(rating)}`;
    advanceTimer = setTimeout(() => goToNextCard(true), 1000);
  });
});

previousButton.addEventListener("click", () => {
  goToPreviousCard();
});

nextButton.addEventListener("click", () => {
  goToNextCard();
});

// Menu button toggle
menuButton.addEventListener("click", () => {
  const isExpanded = menuButton.getAttribute("aria-expanded") === "true";
  menuButton.setAttribute("aria-expanded", String(!isExpanded));
  reviewMenu.hidden = isExpanded;
});

document.addEventListener("click", (event) => {
  if (reviewMenu.hidden || event.target.closest(".review-menu-wrap")) return;
  reviewMenu.hidden = true;
  menuButton.setAttribute("aria-expanded", "false");
});

// Initialize app
allCards = initializeCards();
reviewCards = getCardsForReview(allCards);
renderCard();
