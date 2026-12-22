import assert from "node:assert/strict";
import { test } from "node:test";
import { guardTaps } from "../src/core/taps.js";
import { newPage } from "./helpers.js";

test("a second tap too soon is ignored, even on another button, except where repeats are meant", async () => {
  const app = newPage();
  app.root.innerHTML = '<form><button type="submit">Log</button></form><button>Finish</button><div class="stepper"><button>+</button></div>';
  const [log, finish, plus] = app.root.querySelectorAll("button");
  const taps = [];
  let sent = 0;
  app.root.querySelector("form").addEventListener("submit", (event) => {
    event.preventDefault();
    sent++;
  });
  for (const button of [log, finish, plus]) button.addEventListener("click", () => taps.push(button.textContent));
  guardTaps(app.window.document, 20);

  log.click();
  log.click();
  finish.click();
  plus.click();
  plus.click();
  assert.deepEqual(taps, ["Log", "+", "+"]);
  assert.equal(sent, 1);

  await new Promise((resolve) => setTimeout(resolve, 30));
  finish.click();
  assert.equal(taps.at(-1), "Finish");
});
