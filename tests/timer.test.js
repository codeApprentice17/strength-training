import assert from "node:assert/strict";
import { test } from "node:test";
import { FEATURES } from "../src/app/features/index.js";
import { readHistory } from "../src/app/rules/history-csv.js";
import { decodeWorkouts, encodeWorkouts } from "../src/app/rules/share.js";
import { formatTime, parseTime, pauseClock, readClock, startClock } from "../src/app/rules/time.js";
import { describeSet, setProblem } from "../src/app/rules/training.js";
import { describePlan, presetProblem } from "../src/app/rules/workouts.js";
import { access } from "../src/core/cloud/open.js";
import { startApp } from "./cloud-helpers.js";
import { tick } from "./helpers.js";

const plank = { exercise: "Plank", sets: 2, seconds: 60 };

test("an exercise may have a time, with or without reps, everywhere it is written down", () => {
  assert.equal(presetProblem({ name: "Core", exercises: [plank] }), "");
  assert.equal(presetProblem({ name: "Core", exercises: [{ ...plank, reps: 5 }] }), "");
  assert.match(presetProblem({ name: "Core", exercises: [{ ...plank, repsTo: 5 }] }), /reps/);
  assert.match(presetProblem({ name: "Core", exercises: [{ ...plank, seconds: NaN }] }), /time/);
  assert.equal(setProblem({ exercise: "Burpee", seconds: 30, reps: 12 }), "");
  assert.match(setProblem({ exercise: "Burpee" }), /reps/);
  assert.equal(describePlan({ sets: 3, reps: 10, repsTo: 12, seconds: 30 }), "3 × 10–12 in 0:30");
  assert.equal(describeSet({ reps: 12, seconds: 30 }), "12 reps in 0:30");
  assert.equal(describeSet({ weight: 25, reps: 12, seconds: 30 }), "25 lb × 12 in 0:30");
  assert.equal(describePlan(plank), "2 × 1:00");
  assert.equal(describeSet({ seconds: 75 }), "1:15");
  assert.equal(describeSet({ weight: 25, seconds: 45 }), "25 lb × 0:45");
  assert.deepEqual([parseTime("1:30"), parseTime("90"), formatTime(5)], [90, 90, "0:05"]);
  assert.ok(Number.isNaN(parseTime("1:75")));
  const workouts = [{ name: "Core", exercises: [plank, { exercise: "Squat", sets: 3, reps: 8, repsTo: 10 }, { exercise: "Burpee", sets: 2, reps: 10, seconds: 30 }] }];
  assert.deepEqual(decodeWorkouts(encodeWorkouts(workouts)), workouts);
  const read = readHistory("date,exercise,reps,time\n2026-01-05,Plank,,1:00\n2026-01-05,Burpee,12,0:30\n", { today: "2026-02-01" });
  assert.deepEqual(read.sets.map(({ reps, seconds }) => [reps, seconds]), [[undefined, 60], [12, 30]]);
});

test("a countdown waits five seconds, keeps what was held when paused, and ends", () => {
  let clock = startClock(null, 1000);
  assert.deepEqual(readClock(clock, 30, 1000), { phase: "lead", left: 5 });
  assert.deepEqual(readClock(clock, 30, 16000), { phase: "running", left: 20 });
  clock = pauseClock(clock, 16000);
  assert.deepEqual(readClock(clock, 30, 99000), { phase: "paused", left: 20 });
  clock = startClock(clock, 99000);
  assert.deepEqual(readClock(clock, 30, 124000), { phase: "done", left: 0 });
});

test("a timed set is counted down, and logged with the time held", async (t) => {
  const app = await startApp({ access, features: FEATURES });
  const all = (selector) => [...app.window.document.querySelectorAll(selector)];
  const press = async (scope, text) => {
    all(`${scope} button`).find((button) => button.textContent === text).click();
    await tick();
  };
  await press("#screen-workouts", "New workout");
  app.$("#preset-name").value = "Core";
  const row = app.$("#preset-form .exercise-row");
  row.querySelector(".row-exercise").value = "Plank";
  row.querySelector(".row-sets").value = "2";
  row.querySelector(".row-minutes").value = "1";
  await app.submit("#preset-form");
  assert.match(app.$("#preset-list").textContent, /Plank 2 × 1:00/);

  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: new Date(2026, 0, 5, 9).getTime() });
  // Waiting on a real timeout still works, as only the clock and intervals are stood in for
  await press("#train-choose", "Core");
  await app.submit("#plan-form");
  assert.equal(app.$("#train-current .timer-time").textContent, "1:00");
  assert.equal(app.$("#set-reps"), null);
  await press("#train-current .timer", "Start");
  t.mock.timers.tick(5000 + 20000);
  assert.equal(app.$("#train-current .timer-time").textContent, "0:40");
  await press("#train-current .timer", "Pause");
  assert.equal(app.$("#train-current .timer-status").textContent, "Paused after 0:20");
  await press("#train-current", "Log set 1");
  assert.equal(app.$("#toast").textContent, "Logged 0:20");
  assert.equal(app.$("#train-current .timer-time").textContent, "1:00");

  await press("#train-current .timer", "Start");
  t.mock.timers.tick(70000);
  assert.equal(app.$("#train-current .timer-status").textContent, "Time's up");
  await press("#train-current", "Log set 2");
  assert.equal(app.$("#toast").textContent, "Logged 1:00");
  assert.equal(app.$("#train-current .timer"), null);
});

test("reps in a set time are counted down, and both are logged", async () => {
  const app = await startApp({ access, features: FEATURES });
  const press = async (scope, text) => {
    [...app.window.document.querySelectorAll(`${scope} button`)].find((button) => button.textContent === text).click();
    await tick();
  };
  await press("#screen-workouts", "New workout");
  app.$("#preset-name").value = "Circuit";
  const row = app.$("#preset-form .exercise-row");
  row.querySelector(".row-exercise").value = "Burpee";
  row.querySelector(".row-sets").value = "2";
  row.querySelector(".row-reps").value = "10";
  row.querySelector(".row-seconds").value = "30";
  await app.submit("#preset-form");
  await press("#train-choose", "Circuit");
  await app.submit("#plan-form");
  assert.equal(app.$("#train-current .timer-time").textContent, "0:30");
  // Never logged, so open for a weight, with both of the plan's numbers to change
  assert.deepEqual([app.$("#set-reps").value, app.$("#set-seconds").value], ["10", "30"]);
  app.$("#set-reps").value = "12";
  await press("#train-current", "Log set 1");
  assert.equal(app.$("#toast").textContent, "Logged 12 reps in 0:30");
});

test("Freeform counts down once a time is typed, and logs the time held", async (t) => {
  const app = await startApp({ access, features: FEATURES });
  const press = async (scope, text) => {
    [...app.window.document.querySelectorAll(`${scope} button`)].find((button) => button.textContent === text).click();
    await tick();
  };
  const type = (selector, value) => {
    app.$(selector).value = value;
    app.$(selector).dispatchEvent(new app.window.Event("input", { bubbles: true }));
  };
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: new Date(2026, 0, 5, 9).getTime() });
  await press("#train-choose", "Freeform");
  assert.equal(app.$("#log-form .timer"), null);
  type("#log-form .row-seconds", "30");
  assert.equal(app.$("#log-form .timer-time").textContent, "0:30");
  await press("#log-form .timer", "Start");
  t.mock.timers.tick(5000 + 12000);
  await press("#log-form .timer", "Pause");
  app.$("#log-exercise").value = "Plank";
  await app.submit("#log-form");
  assert.match(app.$("#log-today").textContent, /Set 1: 0:12/);
  // Ready for the next set
  assert.equal(app.$("#log-form .timer-time").textContent, "0:30");
  type("#log-form .row-seconds", "");
  assert.equal(app.$("#log-form .timer"), null);
});
