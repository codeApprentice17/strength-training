import assert from "node:assert/strict";
import { test } from "node:test";
import { guardTaps } from "../src/core/taps.js";
import { newPage } from "./helpers.js";

test("only a marked button ignores a second tap, even after a redraw, and others are ready at once", async () => {
  const app = newPage();
  const taps = [];
  let sent = 0;
  const draw = () => {
    app.root.innerHTML = '<form><button type="submit" id="log" data-once>Log</button></form><button>Finish</button>';
    app.root.querySelector("form").addEventListener("submit", (event) => {
      event.preventDefault();
      sent++;
    });
    for (const button of app.root.querySelectorAll("button")) button.addEventListener("click", () => taps.push(button.textContent));
  };
  const tap = (label) => [...app.root.querySelectorAll("button")].find((button) => button.textContent === label).click();
  guardTaps(app.window.document, 20);

  draw();
  tap("Log");
  draw();
  tap("Log");
  tap("Finish");
  tap("Finish");
  assert.deepEqual(taps, ["Log", "Finish", "Finish"]);
  assert.equal(sent, 1);

  await new Promise((resolve) => setTimeout(resolve, 30));
  tap("Log");
  assert.equal(sent, 2);
});
