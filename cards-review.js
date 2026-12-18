const sampleCards = [
  {
    position: 6,
    question: "Why is the lowest-priority substituent placed away from the viewer before assigning stereochemistry?",
    answer: "Orienting substituent #4 away lets you read the 1 → 2 → 3 sequence directly: clockwise is (R), counterclockwise is (S).",
    source: "Lecture 13 · 09:48"
  },
  {
    position: 7,
    question: "If the lowest-priority substituent (#4) is on a wedge pointing toward you, how do you determine (R) or (S)?",
    answer: "Trace 1 → 2 → 3 as usual, then reverse the result: clockwise becomes (S) and counterclockwise becomes (R).",
    source: "Lecture 14 · 14:22"
  },
  {
    position: 8,
    question: "What does an R configuration describe about the order of substituent priorities?",
    answer: "With the lowest-priority group pointing away, priorities 1 → 2 → 3 move clockwise for an R configuration.",
    source: "Lecture 14 · 16:05"
  }
];

const question = document.querySelector("#card-question");
const answer = document.querySelector("#card-answer");
const source = document.querySelector("#card-source");
const progress = document.querySelector("#card-progress");
const recallButtons = [...document.querySelectorAll("[data-rating]")];
const recallFeedback = document.querySelector("#recall-feedback");
const previousButton = document.querySelector("#previous-card");
const nextButton = document.querySelector("#next-card");
const menuButton = document.querySelector("#review-menu-button");
const reviewMenu = document.querySelector("#review-menu");
const flipButton = document.querySelector("#flashcard-flip");
const answerSide = document.querySelector("#flashcard-answer-side");
const allDone = document.querySelector("#cards-all-done");
let currentCardIndex = 1;
let selectedRating = null;

function renderCard() {
  const card = sampleCards[currentCardIndex];
  question.textContent = card.question;
  answer.textContent = card.answer;
  source.textContent = `Source: ${card.source}`;
  progress.textContent = `${card.position} of 32`;
  previousButton.disabled = currentCardIndex === 0;
  nextButton.disabled = !selectedRating || currentCardIndex === sampleCards.length - 1;
  recallFeedback.textContent = "";
  answerSide.hidden = true;
  flipButton.hidden = false;
  flipButton.textContent = "Show answer";
  flipButton.setAttribute("aria-expanded", "false");
  allDone.hidden = true;
  recallButtons.forEach((button) => {
    button.setAttribute("aria-pressed", "false");
  });
}

recallButtons.forEach((button) => {
  button.addEventListener("click", () => {
    selectedRating = button.dataset.rating;
    recallButtons.forEach((item) => {
      item.setAttribute("aria-pressed", String(item === button));
    });
    const interval = button.querySelector("small").textContent;
    recallFeedback.textContent = `${selectedRating} selected · ${interval} is a sample interval; scheduling is not active.`;
    nextButton.disabled = false;
  });
});

previousButton.addEventListener("click", () => {
  if (currentCardIndex === 0) return;
  currentCardIndex -= 1;
  selectedRating = null;
  renderCard();
});

nextButton.addEventListener("click", () => {
  if (!selectedRating) return;
  if (currentCardIndex >= sampleCards.length - 1) {
    document.querySelector(".flashcard").hidden = true;
    document.querySelector(".recall-section").hidden = true;
    nextButton.hidden = true;
    previousButton.hidden = true;
    allDone.hidden = false;
    progress.textContent = "32 of 32 · Complete";
    return;
  }
  currentCardIndex += 1;
  selectedRating = null;
  renderCard();
});

flipButton.addEventListener("click", () => {
  const isOpen = flipButton.getAttribute("aria-expanded") === "true";
  answerSide.hidden = isOpen;
  flipButton.setAttribute("aria-expanded", String(!isOpen));
  flipButton.textContent = isOpen ? "Show answer" : "Hide answer";
});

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

renderCard();
