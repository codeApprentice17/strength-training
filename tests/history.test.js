import assert from "node:assert/strict";
import { test } from "node:test";
import { FEATURES } from "../src/app/features/index.js";
import { parseCsv, readDate, readHistory, TEMPLATE } from "../src/app/rules/history-csv.js";
import { byWorkout } from "../src/app/rules/training.js";
import { access } from "../src/core/cloud/open.js";
import { startApp } from "./cloud-helpers.js";
import { tick } from "./helpers.js";

const today = "2026-12-22";

test("workouts are grouped by the session, a named import, or as freeform", () => {
  const set = (date, at, more) => ({ date, at, exercise: "Squat", reps: 5, ...more });
  const groups = byWorkout([
    set("2026-12-01", "a", { workout: "Old legs" }),
    set("2026-12-08", "b", { session: "s1", workout: "Legs" }),
    set("2026-12-08", "c"),
    set("2026-12-09", "d", { session: "gone" })
  ], [{ id: "s1", name: "Lower Body" }]);
  assert.deepEqual(groups.map((group) => [group.name, group.count]),
    [["Unfinished workout", 1], ["Freeform", 1], ["Lower Body", 1], ["Old legs", 1]]);
});

test("quoted cells and both date styles are read, and impossible dates are not", () => {
  assert.deepEqual(parseCsv('\uFEFFa,"b, ""c"""\r\nd,e'), [["a", 'b, "c"'], ["d", "e"]]);
  assert.equal(readDate("1/5/2026"), "2026-01-05");
  assert.equal(readDate("2026-02-30"), null);
  assert.equal(readDate("yesterday"), null);
});

test("the template imports cleanly, with the sets column counted out", () => {
  const { sets, errors } = readHistory(TEMPLATE, { today, names: ["bench Press"] });
  assert.deepEqual(errors, []);
  assert.equal(sets.length, 9);
  assert.equal(sets[0].exercise, "bench Press");
  assert.equal(new Set(sets.map((set) => set.id)).size, 9);
  assert.deepEqual([sets.at(-1).seconds, sets.at(-1).reps], [60, undefined]);
  assert.ok(sets.every((set) => !set.id.includes("/")));
});

test("bad rows are named by line, and nothing is imported", () => {
  const { sets, errors } = readHistory("date,exercise,weight,reps\n2026-01-05,Squat,185,5\n2027-01-01,,heavy,0\n", { today });
  assert.equal(sets.length, 0);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /Line 3: date is in the future.*exercise.*weight.*reps/);
  assert.match(readHistory("day,exercise,reps\n", { today }).errors[0], /Missing: date/);
  assert.match(readHistory("date,exercise,reps,weight (kg)\n", { today }).errors[0], /Unexpected column/);
  assert.match(readHistory("date,exercise,reps\n", { today }).errors[0], /no rows/);
});

test("a file is previewed, imported once confirmed, and not imported twice", async () => {
  const app = await startApp({ access, features: FEATURES });
  const file = app.$("#import-file");
  const choose = async (text) => {
    Object.defineProperty(file, "files", { value: [{ size: text.length, text: async () => text }], configurable: true });
    file.dispatchEvent(new app.window.Event("change"));
    await tick();
  };
  const button = () => [...app.window.document.querySelectorAll("#import-result button")].find((node) => node.textContent.startsWith("Import"));
  await choose(TEMPLATE);
  assert.match(app.$("#import-result").textContent, /Ready to import 9 sets over 2 days/);
  assert.doesNotMatch(app.$("#history-days").textContent, /Squat/);
  button().click();
  await tick();
  assert.match(app.$("#history-days").textContent, /Upper Body.*2 exercises, 5 sets/);
  assert.match(app.$("#history-days").textContent, /3 sets · 135 lb × 8/);
  assert.match(app.$("#history-days").textContent, /Freeform/);
  await choose(TEMPLATE);
  assert.match(app.$("#import-result").textContent, /already in your history/);
  assert.equal(button(), undefined);
});

test("a past workout can be added, changed and deleted", async () => {
  const app = await startApp({ access, features: FEATURES });
  const all = (selector) => [...app.window.document.querySelectorAll(selector)];
  const press = async (scope, text) => {
    all(`${scope} button`).find((button) => button.textContent === text).click();
    await tick();
  };
  const fill = async (row, values) => {
    for (const [kind, value] of Object.entries(values)) all("#edit-sets .exercise-row")[row].querySelector(`.row-${kind}`).value = value;
  };
  const save = async () => {
    await app.submit("#history-editor");
    await tick();
  };

  await press("#history-list", "Add past workout");
  app.$("#edit-name").value = "Legs";
  app.$("#edit-date").value = "2026-01-05";
  await fill(0, { exercise: "Squat", weight: "185", reps: "5" });
  await press("#history-editor", "Add set");
  await fill(1, { reps: "" });
  await save();
  assert.match(app.$("#edit-message").textContent, /Set 2: .*reps/);
  await fill(1, { reps: "3" });
  await save();
  assert.match(app.$("#history-days").textContent, /Legs.*1 exercise, 2 sets.*1 set · 185 lb × 51 set · 185 lb × 3/);

  await press("#history-days", "Edit workout");
  app.$("#edit-name").value = "Lower Body";
  await press("#edit-sets", "Remove");
  await fill(0, { weight: "" });
  await save();
  assert.match(app.$("#history-days").textContent, /Lower Body.*1 set.*1 set · 3 reps/);
  assert.doesNotMatch(app.$("#history-days").textContent, /Legs|185/);

  // Cancelling leaves it as it was
  await press("#history-days", "Edit workout");
  await press("#edit-sets", "Remove");
  await press("#history-editor", "Cancel");
  assert.match(app.$("#history-days").textContent, /3 reps/);

  await press("#history-days", "Edit workout");
  await press("#history-editor", "Delete workout");
  assert.match(app.$("#history-days").textContent, /No workouts yet/);
});
