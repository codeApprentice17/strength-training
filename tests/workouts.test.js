import assert from "node:assert/strict";
import { test } from "node:test";
import { FEATURES } from "../src/app/features/index.js";
import { presetProblem, summarize, targetReps, lastWeight } from "../src/app/rules/workouts.js";
import { access } from "../src/core/cloud/open.js";
import { startApp } from "./cloud-helpers.js";
import { tick } from "./helpers.js";

const squat = { exercise: "Squat", sets: 2, reps: 5 };

test("a workout needs a name and exercises with whole sets and reps, each listed once", () => {
  assert.match(presetProblem({ name: "", exercises: [squat] }), /Name/);
  assert.match(presetProblem({ name: "Legs", exercises: [] }), /at least one/);
  assert.match(presetProblem({ name: "Legs", exercises: [{ ...squat, sets: 0 }] }), /whole/);
  assert.match(presetProblem({ name: "Legs", exercises: [{ ...squat, repsTo: 5 }] }), /range/);
  assert.match(presetProblem({ name: "Legs", exercises: [squat, { ...squat, exercise: "squat" }] }), /twice/);
  assert.equal(presetProblem({ name: "Legs", exercises: [{ ...squat, repsTo: 8 }] }), "");
});

test("a range starts at its middle, rounded up", () => {
  assert.equal(targetReps({ reps: 8, repsTo: 12 }), 10);
  assert.equal(targetReps({ reps: 8, repsTo: 11 }), 10);
  assert.equal(targetReps({ reps: 5 }), 5);
});

test("the summary counts this workout's sets, and the last weight is the latest used", () => {
  const set = (session, at, weight) => ({ session, exercise: "Squat", date: "2026-12-22", at, weight, reps: 5 });
  const logged = [set("now", "2026-12-22T10:10:00.000Z", 42.5), set("old", "2026-12-22T09:00:00.000Z", 100)];
  const result = summarize({ id: "now", started: "2026-12-22T10:00:00.000Z", exercises: [squat] }, logged);
  assert.deepEqual([result.count, result.volume, result.minutes], [1, 212.5, 10]);
  assert.equal(lastWeight(logged, "squat"), 42.5);
});

async function setUp() {
  const app = await startApp({ access, features: FEATURES });
  const all = (selector) => [...app.window.document.querySelectorAll(selector)];
  const press = async (scope, text) => {
    const found = all(`${scope} button`).find((button) => button.textContent === text);
    assert.ok(found, `no "${text}" button in ${scope}`);
    found.click();
    await tick();
  };
  const fill = (row, values) => {
    for (const [kind, value] of Object.entries(values)) row.querySelector(`.row-${kind}`).value = value;
  };
  // A workout of two exercises, the first with a rep range
  await press("#screen-workouts", "New workout");
  app.$("#preset-name").value = "Lower Body";
  await press("#preset-form", "Add exercise");
  const [first, second] = all("#preset-form .exercise-row");
  fill(first, { exercise: "Squat", sets: "2", reps: "8", to: "12" });
  fill(second, { exercise: "Lunge", sets: "1", reps: "6" });
  await app.submit("#preset-form");
  await tick();
  return { ...app, all, press, fill };
}

test("a workout runs one exercise at a time, then is summarized and saved", async () => {
  const app = await setUp();
  await app.press("#train-choose", "Lower Body");
  await app.submit("#plan-form");
  // Nothing was changed, so there is nothing to ask
  assert.equal(app.$("#plan-prompt").hidden, true);
  assert.equal(app.$(".exercise-name").textContent, "Squat");
  // Never logged, so there is a weight to enter
  assert.equal(app.$("#set-reps").value, "10");
  app.$("#set-weight").value = "135";
  await app.press("#train-current", "+");
  assert.equal(app.$("#set-weight").value, "140");
  await app.press("#train-current", "Log set 1");
  // The weight just used carries to the next set, shown as text until it is changed
  assert.equal(app.$("#set-weight"), null);
  assert.equal(app.$("#set-target").textContent, "140 lb × 10");
  await app.press("#train-current", "Change weight or reps");
  app.$("#set-reps").value = "7";
  await app.press("#train-current", "Log set 2");
  // Stays put, with nothing more expected than was planned
  assert.equal(app.$(".exercise-name").textContent, "Squat");
  assert.equal(app.$("#set-log"), null);
  assert.doesNotMatch(app.$("#train-current").textContent, /Finish workout early/);
  await app.press("#train-current", "Add a set");
  assert.equal(app.$("#set-log").textContent, "Log set 3");
  await app.press("#train-current", "Log set 3");
  await app.press("#train-current", "Finish exercise");
  assert.equal(app.$(".exercise-name").textContent, "Lunge");
  await app.press("#train-current", "Log set 1");
  await app.press("#train-current", "Finish exercise");
  assert.match(app.$("#train-summary").textContent, /4 sets · 3,780 lb lifted/);
  assert.match(app.$("#train-summary").textContent, /140 lb × 10, 140 lb × 7/);
  await app.press("#train-summary", "Finish and save workout");
  assert.equal(app.$("#toast").textContent, "Lower Body saved to History");
  assert.equal(app.$("#train-choose").hidden, false);
  assert.match(app.$("#history-days").textContent, /Lower Body/);
});

test("a changed plan can be kept for today only, or saved to the workout", async () => {
  const app = await setUp();
  for (const [answer, saved] of [["Just for today", /Squat 2 × 8–12/], ["Update the workout", /Squat 4 × 8–12/]]) {
    await app.press("#train-choose", "Lower Body");
    assert.equal(app.$("#plan-editor").hidden, true);
    assert.match(app.$("#plan-list").textContent, /Squat/);
    await app.press("#plan-form", "Edit plan");
    assert.equal(app.$("#plan-editor").hidden, false);
    app.$("#plan-form .row-sets").value = "4";
    await app.submit("#plan-form");
    await app.press("#plan-prompt", answer);
    assert.equal(app.$("#set-number").textContent, "Set 1 of 4");
    assert.match(app.$("#preset-list").textContent, saved);
    await app.press("#train-current", "Finish workout early");
    await app.press("#train-summary", "End without saving");
  }
});

test("a workout under way is still there after the app is reopened", async () => {
  const app = await setUp();
  await app.press("#train-choose", "Lower Body");
  await app.submit("#plan-form");
  await app.press("#train-current", "Skip");
  const state = JSON.parse(app.window.localStorage.getItem("workout:demo"));
  assert.deepEqual([state.phase, state.index], ["doing", 1]);
});

test("exercises in a workout can be reordered and removed", async () => {
  const app = await setUp();
  await app.press("#screen-workouts", "Edit");
  const names = () => app.all("#preset-form .row-exercise").map((input) => input.value);
  const rowPress = (row, text) => [...app.all("#preset-form .exercise-row")[row].querySelectorAll("button")].find((button) => button.textContent === text).click();
  rowPress(1, "Move up");
  assert.deepEqual(names(), ["Lunge", "Squat"]);
  rowPress(0, "Move down");
  assert.deepEqual(names(), ["Squat", "Lunge"]);
  rowPress(0, "Remove");
  assert.deepEqual(names(), ["Lunge"]);
});
