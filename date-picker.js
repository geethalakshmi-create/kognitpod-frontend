/* ==========================================================================
   KognitPod: date-picker.js
   A centred modal date picker (Material Design style, forest green).

   Usage:
     KognitPodDatePicker.open({
       value: "2026-12-15",          // selected date (ISO yyyy-mm-dd) or null
       viewDate: "2026-12-01",       // month to show when nothing is selected
       marked: ["2026-12-15"],       // dates that get a small dot
       markedLabel: "has lectures",  // read out by screen readers for dots
       minYear: 2020, maxYear: 2035, // optional year list range
       returnFocus: buttonElement,   // focus goes back here on close
       onConfirm(iso) {},            // OK pressed
       onCancel() {},                // Cancel, Esc or click outside
       onClose() {}                  // always called after closing
     });

   Keyboard: arrows move by day/week, Home/End jump to the week start/end,
   PageUp/PageDown change month (with Shift: year), Esc cancels, Enter selects.
   ========================================================================== */
(function () {
  "use strict";

  const MONTH = new Intl.DateTimeFormat("en-US", { month: "long" });
  const FULL = new Intl.DateTimeFormat("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric"
  });
  const SHORT = new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric"
  });
  const INITIALS = ["S", "M", "T", "W", "T", "F", "S"];
  const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  const ICON_DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  const ICON_PREV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';
  const ICON_NEXT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

  const pad = (n) => String(n).padStart(2, "0");
  const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromIso = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const firstOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
  const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
  const sameMonth = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
  const addDays = (iso, n) => {
    const d = fromIso(iso);
    d.setDate(d.getDate() + n);
    return toIso(d);
  };
  const reduceMotion = () =>
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let current = null;

  function open(options) {
    options = options || {};
    if (current) current.dismiss();

    const todayIso = toIso(new Date());
    const todayYear = new Date().getFullYear();
    const marked = new Set(options.marked || []);
    const markedLabel = options.markedLabel || "has events";

    let selected = options.value || null;
    let view = firstOfMonth(fromIso(selected || options.viewDate || todayIso));
    let mode = "days";
    let closed = false;
    const previousOverflow = document.body.style.overflow;

    function defaultFocus() {
      if (selected && sameMonth(fromIso(selected), view)) return selected;
      if (sameMonth(fromIso(todayIso), view)) return todayIso;
      return toIso(view);
    }
    let focusIso = defaultFocus();

    /* ---------- Markup ---------- */
    const backdrop = document.createElement("div");
    backdrop.className = "dp-backdrop";
    backdrop.innerHTML = `
      <div class="dp-dialog" role="dialog" aria-modal="true" aria-labelledby="dp-title">
        <div class="dp-header">
          <p class="dp-title" id="dp-title">Select date</p>
          <p class="dp-selected" data-dp="selected" aria-live="polite"></p>
        </div>
        <div class="dp-nav">
          <button class="dp-month-button" type="button" data-dp="month" aria-expanded="false">
            <span data-dp="month-text"></span>${ICON_DOWN}
          </button>
          <div class="dp-arrows">
            <button class="dp-icon-button" type="button" data-dp="prev" aria-label="Previous month">${ICON_PREV}</button>
            <button class="dp-icon-button" type="button" data-dp="next" aria-label="Next month">${ICON_NEXT}</button>
          </div>
        </div>
        <div class="dp-body">
          <div class="dp-weekdays" data-dp="weekdays" aria-hidden="true">
            ${INITIALS.map((l) => `<span>${l}</span>`).join("")}
          </div>
          <div class="dp-grid" data-dp="grid" role="group"></div>
          <div class="dp-years" data-dp="years" role="group" aria-label="Choose year" hidden></div>
        </div>
        <div class="dp-actions">
          <button class="dp-btn" type="button" data-dp="cancel">Cancel</button>
          <button class="dp-btn" type="button" data-dp="ok">OK</button>
        </div>
      </div>`;

    const q = (name) => backdrop.querySelector(`[data-dp="${name}"]`);
    const dialog = backdrop.querySelector(".dp-dialog");
    const selectedText = q("selected");
    const monthButton = q("month");
    const monthText = q("month-text");
    const prevButton = q("prev");
    const nextButton = q("next");
    const weekdays = q("weekdays");
    const grid = q("grid");
    const years = q("years");
    const okButton = q("ok");
    const cancelButton = q("cancel");

    /* ---------- Rendering ---------- */
    function updateHeader() {
      selectedText.textContent = selected ? SHORT.format(fromIso(selected)) : "Choose a date";
      okButton.disabled = !selected;
      const label = `${MONTH.format(view)} ${view.getFullYear()}`;
      monthText.textContent = label;
      monthButton.setAttribute(
        "aria-label",
        mode === "years" ? `${label}, choose day` : `${label}, choose year`
      );
      monthButton.setAttribute("aria-expanded", String(mode === "years"));
    }

    function renderDays() {
      const y = view.getFullYear();
      const m = view.getMonth();
      grid.textContent = "";

      const blanks = new Date(y, m, 1).getDay();
      for (let i = 0; i < blanks; i += 1) {
        const blank = document.createElement("span");
        blank.className = "dp-blank";
        grid.append(blank);
      }

      for (let day = 1; day <= daysInMonth(y, m); day += 1) {
        const date = new Date(y, m, day);
        const iso = toIso(date);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "dp-day";
        button.textContent = String(day);
        button.dataset.iso = iso;
        button.tabIndex = iso === focusIso ? 0 : -1;
        button.setAttribute(
          "aria-label",
          FULL.format(date) + (marked.has(iso) ? `, ${markedLabel}` : "")
        );
        button.setAttribute("aria-pressed", String(iso === selected));
        if (iso === todayIso) button.classList.add("is-today");
        if (iso === selected) button.classList.add("is-selected");
        if (marked.has(iso)) button.classList.add("has-mark");
        grid.append(button);
      }
      updateHeader();
    }

    function renderYears() {
      const min = Math.min(options.minYear != null ? options.minYear : todayYear - 30, view.getFullYear());
      const max = Math.max(options.maxYear != null ? options.maxYear : todayYear + 10, view.getFullYear());
      years.textContent = "";
      for (let year = min; year <= max; year += 1) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "dp-year";
        button.textContent = String(year);
        button.dataset.year = String(year);
        button.setAttribute("aria-pressed", String(year === view.getFullYear()));
        if (year === todayYear) button.classList.add("is-today");
        years.append(button);
      }
    }

    function showMode(next) {
      mode = next;
      const showYears = mode === "years";
      weekdays.hidden = showYears;
      grid.hidden = showYears;
      years.hidden = !showYears;
      if (showYears) {
        renderYears();
        const active = years.querySelector('[aria-pressed="true"]');
        if (active) {
          years.scrollTop = active.offsetTop - years.clientHeight / 2 + active.offsetHeight / 2;
        }
      }
      updateHeader();
    }

    function animateGrid(direction) {
      if (reduceMotion() || typeof grid.animate !== "function") return;
      grid.animate(
        [
          { opacity: 0, transform: `translateX(${direction * 14}px)` },
          { opacity: 1, transform: "none" }
        ],
        { duration: 180, easing: "ease-out" }
      );
    }

    function focusDay(iso) {
      const target = grid.querySelector(`[data-iso="${iso}"]`);
      if (target) target.focus();
    }

    function goToMonth(date, direction, keepFocusDay) {
      view = firstOfMonth(date);
      const wantedDay = keepFocusDay || fromIso(focusIso).getDate();
      const day = Math.min(wantedDay, daysInMonth(view.getFullYear(), view.getMonth()));
      focusIso = toIso(new Date(view.getFullYear(), view.getMonth(), day));
      renderDays();
      if (direction) animateGrid(direction);
    }

    function moveFocus(iso) {
      const target = fromIso(iso);
      if (!sameMonth(target, view)) {
        view = firstOfMonth(target);
        focusIso = iso;
        renderDays();
      } else {
        const previous = grid.querySelector('.dp-day[tabindex="0"]');
        if (previous) previous.tabIndex = -1;
        focusIso = iso;
        const next = grid.querySelector(`[data-iso="${iso}"]`);
        if (next) next.tabIndex = 0;
      }
      focusDay(iso);
    }

    function select(iso) {
      const previous = grid.querySelector(".dp-day.is-selected");
      if (previous) {
        previous.classList.remove("is-selected");
        previous.setAttribute("aria-pressed", "false");
      }
      selected = iso;
      const next = grid.querySelector(`[data-iso="${iso}"]`);
      if (next) {
        next.classList.add("is-selected");
        next.setAttribute("aria-pressed", "true");
      }
      updateHeader();
    }

    /* ---------- Closing ---------- */
    function finish(result) {
      if (closed) return;
      closed = true;
      current = null;
      document.removeEventListener("keydown", onKeydown, true);
      backdrop.classList.remove("is-open");

      const cleanup = () => {
        backdrop.remove();
        document.body.style.overflow = previousOverflow;
        if (options.returnFocus && typeof options.returnFocus.focus === "function") {
          options.returnFocus.focus();
        }
        if (result === "ok" && typeof options.onConfirm === "function") options.onConfirm(selected);
        if (result !== "ok" && typeof options.onCancel === "function") options.onCancel();
        if (typeof options.onClose === "function") options.onClose();
      };

      if (reduceMotion()) cleanup();
      else window.setTimeout(cleanup, 180);
    }

    /* ---------- Events ---------- */
    dialog.addEventListener("click", (event) => {
      const day = event.target.closest(".dp-day");
      if (day) {
        focusIso = day.dataset.iso;
        select(day.dataset.iso);
        return;
      }
      const year = event.target.closest(".dp-year");
      if (year) {
        const next = new Date(Number(year.dataset.year), view.getMonth(), 1);
        showMode("days");
        goToMonth(next, 0);
        return;
      }
      if (event.target.closest('[data-dp="month"]')) {
        showMode(mode === "years" ? "days" : "years");
      }
    });

    prevButton.addEventListener("click", () => {
      if (mode === "years") return;
      goToMonth(new Date(view.getFullYear(), view.getMonth() - 1, 1), -1);
    });
    nextButton.addEventListener("click", () => {
      if (mode === "years") return;
      goToMonth(new Date(view.getFullYear(), view.getMonth() + 1, 1), 1);
    });
    okButton.addEventListener("click", () => {
      if (selected) finish("ok");
    });
    cancelButton.addEventListener("click", () => finish("cancel"));
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) finish("cancel");
    });

    grid.addEventListener("keydown", (event) => {
      const day = event.target.closest(".dp-day");
      if (!day) return;
      const iso = day.dataset.iso;
      const weekday = fromIso(iso).getDay();
      let handled = true;

      switch (event.key) {
        case "ArrowLeft": moveFocus(addDays(iso, -1)); break;
        case "ArrowRight": moveFocus(addDays(iso, 1)); break;
        case "ArrowUp": moveFocus(addDays(iso, -7)); break;
        case "ArrowDown": moveFocus(addDays(iso, 7)); break;
        case "Home": moveFocus(addDays(iso, -weekday)); break;
        case "End": moveFocus(addDays(iso, 6 - weekday)); break;
        case "PageUp":
        case "PageDown": {
          const step = event.key === "PageUp" ? -1 : 1;
          const base = fromIso(iso);
          const target = event.shiftKey
            ? new Date(base.getFullYear() + step, base.getMonth(), 1)
            : new Date(base.getFullYear(), base.getMonth() + step, 1);
          goToMonth(target, step, base.getDate());
          focusDay(focusIso);
          break;
        }
        default: handled = false;
      }
      if (handled) event.preventDefault();
    });

    function onKeydown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish("cancel");
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = [...dialog.querySelectorAll("button:not([disabled])")].filter(
        (el) => el.tabIndex !== -1 && !el.closest("[hidden]")
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeydown, true);

    /* ---------- Open ---------- */
    document.body.append(backdrop);
    document.body.style.overflow = "hidden";
    renderDays();

    window.requestAnimationFrame(() => {
      backdrop.classList.add("is-open");
      focusDay(focusIso);
    });

    current = { dismiss: () => finish("cancel") };
    return current;
  }

  window.KognitPodDatePicker = { open };
})();