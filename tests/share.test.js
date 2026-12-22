import assert from "node:assert/strict";
import { test } from "node:test";
import { FEATURES } from "../src/app/features/index.js";
import { decodeWorkouts, encodeWorkouts, freeName, isShareId, linkedId } from "../src/app/rules/share.js";
import { access } from "../src/core/cloud/open.js";
import { demoBackend } from "../src/core/cloud/demo.js";
import { startShell } from "../src/core/cloud/start.js";
import { newPage, tick } from "./helpers.js";

const legs = { id: "private-id", name: "Legs – día 1", exercises: [{ exercise: "Squat", sets: 3, reps: 8, repsTo: 12 }] };
const arms = { id: "other", name: "Arms", exercises: [{ exercise: "Curl", sets: 2, reps: 10 }] };

test("a link carries names, sets and reps and nothing else", () => {
  const code = encodeWorkouts([legs, arms]);
  assert.match(code, /^[\w-]+$/);
  assert.deepEqual(decodeWorkouts(code), [legs, arms].map(({ name, exercises }) => ({ name, exercises })));
});

test("an altered or oversized link is refused whole", () => {
  const code = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  for (const bad of ["nonsense!", code([]), code({}), code([["A", [["Squat", 0, 5]]]]), code([["A", [["Squat", 99, 5]]]]),
    code([[{}, [["Squat", 1, 5]]]]), code(Array(101).fill(["A", [["Squat", 1, 5]]]))]) {
    assert.equal(decodeWorkouts(bad), null);
  }
  assert.equal(freeName(["Arms", "arms 2"], "Arms"), "Arms 3");
});

const ID = "0123456789abcdef0123456789abcdef";

async function open({ link, shared, presets = [] } = {}) {
  const page = newPage();
  if (link) page.window.localStorage.setItem("shared-workouts", link);
  const backend = { ...demoBackend(page.window.localStorage), demo: false };
  for (const preset of presets) await backend.save("demo", "presets", preset.id, preset);
  if (shared) await backend.createShare(ID, { owner: "someone", code: encodeWorkouts(shared) });
  startShell({ app: { name: "Test" }, access, features: FEATURES, backend, root: page.root });
  await tick();
  const all = (selector) => [...page.window.document.querySelectorAll(selector)];
  const press = async (scope, text) => {
    all(`${scope} button`).find((button) => button.textContent === text).click();
    await tick();
  };
  return { ...page, all, press, backend };
}

test("shared workouts are previewed and added only when asked, beside one of the same name", async () => {
  const mine = { id: "mine", name: "Arms", exercises: [{ exercise: "Dip", sets: 1, reps: 5 }] };
  const app = await open({ link: ID, shared: [legs, arms], presets: [mine] });
  assert.match(app.$("#shared-offer").textContent, /Legs – día 1.*Squat 3 × 8–12.*Arms/);
  assert.equal(app.all("#preset-list li").length, 1);
  await app.press("#shared-offer", "Add to my workouts");
  assert.deepEqual(app.all("#preset-list strong").map((node) => node.textContent), ["Arms", "Arms 2", "Legs – día 1"]);
  assert.equal(app.$("#shared-offer").hidden, true);
  assert.equal(app.window.localStorage.getItem("shared-workouts"), null);
});

test("a link that was turned off, or is not an id, says so", async () => {
  for (const link of [ID, "../../spaces"]) {
    const app = await open({ link });
    assert.match(app.$("#shared-offer").textContent, /turned off or is not complete/);
  }
});

test("ticked workouts, or all of them, make a short link, which can be turned off", async () => {
  const app = await open({ presets: [legs, arms] });
  const made = async () => {
    await tick();
    const id = app.$("#share-link").value.split("#share=")[1];
    assert.ok(isShareId(id));
    return { id, names: decodeWorkouts((await app.backend.getShare(id)).code).map((workout) => workout.name) };
  };
  const tickBox = async (node) => {
    node.click();
    await tick();
  };
  await app.press("#screen-workouts", "Share");
  await tickBox(app.all("#preset-list input")[0]);
  await app.press("#screen-workouts", "Share link");
  assert.deepEqual((await made()).names, ["Arms"]);
  await app.press("#screen-workouts", "Share");
  await tickBox(app.$("#share-all"));
  assert.ok(app.all("#preset-list input").every((input) => input.checked));
  await app.press("#screen-workouts", "Share link");
  const all = await made();
  assert.deepEqual(all.names, ["Arms", "Legs – día 1"]);
  assert.equal(app.all("#share-links li").length, 2);
  app.$('#share-links button[aria-label="Turn off the link for Arms, Legs – día 1"]').click();
  await tick();
  assert.equal(await app.backend.getShare(all.id), null);
  assert.equal(app.all("#share-links li").length, 1);
});

test("sharing opens the phone's share menu with the link", async () => {
  const app = await open({ presets: [legs] });
  const sent = [];
  const before = globalThis.navigator;
  Object.defineProperty(globalThis, "navigator", { value: { share: async (data) => sent.push(data) }, configurable: true });
  try {
    await app.press("#screen-workouts", "Share");
    app.$("#share-all").click();
    await app.press("#screen-workouts", "Share link");
    await tick();
    assert.ok(isShareId(sent[0].url.split("#share=")[1]));
    assert.equal(app.$("#share-link"), null);
    assert.equal(app.all("#share-links li").length, 1);
  } finally {
    Object.defineProperty(globalThis, "navigator", { value: before, configurable: true });
  }
});

test("a link pasted into the installed app offers the same workouts", async () => {
  assert.equal(linkedId(` Workouts https://example.test/#share=${ID} `), ID);
  assert.equal(linkedId(ID), ID);
  assert.equal(linkedId(`https://example.test/#share=${ID}0`), null);
  const app = await open({ shared: [arms] });
  const paste = async (value) => {
    await app.press("#screen-workouts", "Add from a link");
    app.$("#link-address").value = value;
    await app.press("#link-form", "Open link");
    await tick();
  };
  await paste("https://example.test/");
  assert.match(app.$("#link-message").textContent, /not a shared workout link/);
  await paste(`https://example.test/#share=${ID}`);
  assert.match(app.$("#pasted-offer").textContent, /Arms.*Curl 2 × 10/);
  await app.press("#pasted-offer", "Add to my workouts");
  assert.deepEqual(app.all("#preset-list strong").map((node) => node.textContent), ["Arms"]);
  assert.equal(app.$("#pasted-offer").hidden, true);
});
