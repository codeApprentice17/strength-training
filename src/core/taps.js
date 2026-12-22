// Ignores a second tap that follows too closely, and shows that the first was taken. The pause covers
// every button, not only the one tapped, since a redraw can put a different one under the same finger.
export const PAUSE = 500;

// Tapped several times on purpose, or harmless to
const REPEATABLE = ".stepper button, .tab-bar button, [data-repeat]";

export function guardTaps(page, pause = PAUSE) {
  let waiting = false;
  // Capturing, so that an ignored tap reaches neither the button nor its form
  page.addEventListener("click", (event) => {
    const tapped = event.target.closest?.("button");
    if (!tapped || tapped.matches(REPEATABLE)) return;
    if (waiting) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    waiting = true;
    page.body.classList.add("paused");
    setTimeout(() => {
      waiting = false;
      page.body.classList.remove("paused");
    }, pause);
  }, true);
  // iPhones show the pressed style only where something listens for touches
  page.addEventListener("touchstart", () => {}, { passive: true });
}
