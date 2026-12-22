import assert from "node:assert/strict";
import { test } from "node:test";
import { FEATURES } from "../src/app/features/index.js";
import { access } from "../src/core/cloud/open.js";
import { startApp } from "./cloud-helpers.js";
import { tick } from "./helpers.js";

const start = (changes) => startApp({ access, features: FEATURES, changes });

test("every feature mounts and gets a tab, beside Account", async () => {
  const app = await start();
  assert.deepEqual(app.tabs(), [...FEATURES.map((feature) => feature.title), "Account"]);
});

test("signed out, anyone can create an account", async () => {
  const app = await start({ onUser: (callback) => callback(null) });
  assert.equal(app.$("#login-toggle").hidden, false);
  assert.deepEqual(app.tabs(), []);
});

test("an unverified address sees nothing until verified", async () => {
  const user = { uid: "u", email: "a@example.test", emailVerified: false };
  const app = await start({ onUser: (callback) => callback(user) });
  assert.ok(app.$("#verify-panel"));
  assert.deepEqual(app.tabs(), []);
});

const owner = { id: "owner-9", owner: "owner@example.test" };
const household = async () => ({ joined: owner, invitations: [owner], members: [], people: [{ id: "owner-9", email: owner.owner }] });

test("someone in a household still works with their own data", async () => {
  const watched = new Set();
  await start({
    getHousehold: household,
    watch: (space) => {
      watched.add(space);
      return () => {};
    }
  });
  assert.deepEqual([...watched], ["demo"]);
});

test("a member's workouts and history can be seen, and a workout copied, without changing theirs", async () => {
  const theirs = {
    presets: [{ id: "p", name: "Legs", exercises: [{ exercise: "Squat", sets: 3, reps: 8 }] }, { id: "bad", name: "Broken" }],
    sets: [{ id: "s", exercise: "Squat", reps: 8, weight: 100, date: "2026-03-02", at: "2026-03-02T10:00:00.000Z" }, { id: "junk" }],
    sessions: []
  };
  const written = [];
  const app = await start({ getHousehold: household, read: async (space, list) => (space === "owner-9" ? theirs[list] : []) });
  const save = app.backend.save;
  app.backend.save = (space, ...rest) => (written.push(space), save(space, ...rest));
  const press = async (label) => {
    [...app.root.querySelectorAll("#household button")].find((button) => (button.ariaLabel ?? button.textContent) === label).click();
    await tick();
  };
  await press("View owner@example.test");
  assert.match(app.$("#member").textContent, /Legs.*Squat 3 × 8.*History.*1 set/);
  assert.doesNotMatch(app.$("#member").textContent, /Broken/);
  await press("Add to my workouts");
  assert.deepEqual(written, ["demo"]);
  assert.match(app.$("#preset-list").textContent, /Legs/);
  assert.match(app.$("#member").textContent, /you already have this/);
  await press("Back to household");
  assert.equal(app.$("#member"), null);
});

test("demo mode says sharing is off instead of offering an invite that fails", async () => {
  const { root } = await start({ demo: true });
  assert.match(root.querySelector("#household").textContent, /off in demo mode/);
  assert.equal(root.querySelector("#household-invite"), null);
});
