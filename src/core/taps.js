// A button marked "data-once" ignores a second tap that follows too closely, and dims to show that the
// first was taken. It is for buttons such as "Log set", where the screen barely changes, so that an extra
// tap is easy to make. Every other button is ready as soon as it appears.
export const PAUSE = 500;

export function guardTaps(page, pause = PAUSE) {
  // By id, since a redraw can replace the button that was tapped
  const waiting = new Set();
  // Capturing, so that an ignored tap reaches neither the button nor its form
  page.addEventListener("click", (event) => {
    const tapped = event.target.closest?.("button[data-once]");
    if (!tapped) return;
    const id = tapped.id;
    if (waiting.has(id)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    waiting.add(id);
    page.body.classList.add(`paused-${id}`);
    setTimeout(() => {
      waiting.delete(id);
      page.body.classList.remove(`paused-${id}`);
    }, pause);
  }, true);
  // iPhones show the pressed style only where something listens for touches
  page.addEventListener("touchstart", () => {}, { passive: true });
}
