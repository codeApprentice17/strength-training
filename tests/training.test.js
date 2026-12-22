import assert from "node:assert/strict";
import { test } from "node:test";
import { FEATURES } from "../src/app/features/index.js";
import { byDay, countSets, dayOf, exerciseNames, heaviest, knownName, knownNames, lastTime, setProblem } from "../src/app/rules/training.js";
import { access } from "../src/core/cloud/open.js";
import { startApp } from "./cloud-helpers.js";
import { tick } from "./helpers.js";

const set = (id, date, exercise, weight, reps) => ({ id, date, exercise, weight, reps, at: `${date}T12:00:0${id}.000Z` });
const sets = [
  set(1, "2026-12-01", "Squat", 185, 5),
  set(2, "2026-12-08", "Bench press", 135, 8),
  set(3, "2026-12-08", "Squat", 195, 3),
  set(4, "2026-12-08", "Squat", 195, 5)
];

test("matching sets are counted together, and different ones listed apart", () => {
  const lifted = (weight, reps) => ({ weight, reps });
  assert.deepEqual(countSets([lifted(135, 8), lifted(145, 8), lifted(135, 8), lifted(135, 6)]),
    ["2 sets · 135 lb × 8", "1 set · 145 lb × 8", "1 set · 135 lb × 6"]);
});

test("a set needs an exercise, whole reps and a sensible weight, which may be left out", () => {
  assert.match(setProblem({ exercise: "", reps: 5 }), /exercise/);
  assert.match(setProblem({ exercise: "Squat", reps: 0 }), /reps/);
  assert.match(setProblem({ exercise: "Squat", reps: 2.5 }), /reps/);
  assert.match(setProblem({ exercise: "Squat", weight: -5, reps: 5 }), /weight/);
  assert.match(setProblem({ exercise: "Squat", weight: NaN, reps: 5 }), /weight/);
  assert.equal(setProblem({ exercise: "Pull-up", reps: 5 }), "");
});

test("a day is the local calendar day", () => {
  assert.equal(dayOf(new Date(2026, 0, 5, 23, 30)), "2026-01-05");
});

test("names are most recent first, and a different capital is the same exercise", () => {
  assert.deepEqual(exerciseNames(sets), ["Squat", "Bench press"]);
  const names = knownNames(sets, [{ exercises: [{ exercise: "squat" }, { exercise: "Deadlift" }] }]);
  assert.deepEqual(names, ["Squat", "Bench press", "Deadlift"]);
  assert.equal(knownName(names, "bench PRESS"), "Bench press");
  assert.equal(knownName(names, "Row"), "Row");
});

test("days are newest first, with exercises in the order done", () => {
  const days = byDay(sets);
  assert.deepEqual(days.map((day) => day.date), ["2026-12-08", "2026-12-01"]);
  assert.deepEqual(days[0].exercises.map((exercise) => exercise.name), ["Bench press", "Squat"]);
});

test("last time is the latest day before today, and best is weight then reps", () => {
  assert.equal(lastTime(sets, "squat", "2026-12-08").date, "2026-12-01");
  assert.equal(lastTime(sets, "Squat", "2026-12-22").date, "2026-12-08");
  assert.equal(lastTime(sets, "Deadlift", "2026-12-22"), null);
  assert.equal(heaviest(sets).id, 4);
});

test("a set can be added, shows in history, and can be deleted", async () => {
  const app = await startApp({ access, features: FEATURES });
  [...app.window.document.querySelectorAll("#train-choose button")].find((button) => button.textContent === "Freeform").click();
  const add = async (exercise, weight, reps) => {
    app.$("#log-exercise").value = exercise;
    app.$("#log-weight").value = weight;
    app.$("#log-reps").value = reps;
    await app.submit("#log-form");
  };
  await add("Squat", "185", "5");
  await add("squat", "", "8");
  await tick();
  assert.match(app.$("#log-today").textContent, /Set 1: 185 lb × 5.*Set 2: 8 reps/);
  assert.match(app.$("#history-days").textContent, /Squat1 set · 185 lb × 51 set · 8 reps/);
  await add("Squat", "185", "");
  assert.match(app.$("#log-message").textContent, /reps/);
  app.$("#log-today button").click();
  await tick();
  assert.doesNotMatch(app.$("#log-today").textContent, /185/);
});
