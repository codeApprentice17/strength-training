// The security rules, run against the Firestore emulator: "npm run test:rules" (needs Java).
import { readFileSync } from "node:fs";
import { after, describe, test } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";

const environments = [];
after(() => Promise.all(environments.map((environment) => environment.cleanup())));

const rulesFile = () => new URL("../firestore.rules", import.meta.url);

// Loads one rules file, and seeds it with records the rules themselves would not let us write
async function start(access, records) {
  const environment = await initializeTestEnvironment({
    projectId: `demo-${access}`,
    firestore: { rules: readFileSync(rulesFile(access), "utf8") }
  });
  environments.push(environment);
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    for (const [path, data] of Object.entries(records)) await setDoc(doc(context.firestore(), path), data);
  });
  return (uid, verified = true) => uid
    ? environment.authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: verified }).firestore()
    : environment.unauthenticatedContext().firestore();
}

describe("open", async () => {
  // Ann invited Bob, Cat and Dan. Bob and Cat have joined; Dan has not.
  const as = await start("open", {
    "households/ann": { owner: "ann@example.test", members: ["bob@example.test", "cat@example.test", "dan@example.test"] },
    "households/ann/people/bob": { email: "bob@example.test" },
    "households/ann/people/cat": { email: "cat@example.test" },
    "profiles/bob": { household: "ann" },
    "profiles/cat": { household: "ann" },
    "spaces/ann/sets/1": { id: "1" },
    "spaces/bob/sets/1": { id: "1" },
    "spaces/cat/presets/1": { id: "1" },
    "spaces/dan/sets/1": { id: "1" },
    "spaces/ann/shares/1": { id: "1" }
  });
  const read = (uid, path, verified) => getDoc(doc(as(uid, verified), `spaces/${path}`));

  test("everyone who has joined can look at each other's workouts", async () => {
    await assertSucceeds(read("bob", "ann/sets/1"));
    await assertSucceeds(read("ann", "bob/sets/1"));
    await assertSucceeds(read("bob", "cat/presets/1"));
    await assertSucceeds(read("cat", "bob/sets/1"));
    await assertSucceeds(getDocs(collection(as("bob"), "spaces/cat/presets")));
    await assertSucceeds(getDocs(collection(as("ann"), "households/ann/people")));
    await assertSucceeds(getDocs(collection(as("bob"), "households/ann/people")));
  });

  test("nobody else can, nor see anyone before joining, nor change what is not theirs", async () => {
    for (const [uid, path] of [["dan", "ann/sets/1"], ["dan", "bob/sets/1"], ["ann", "dan/sets/1"], ["bob", "dan/sets/1"],
      ["eve", "ann/sets/1"], ["bob", "ann/shares/1"]]) await assertFails(read(uid, path));
    await assertFails(read("bob", "ann/sets/1", false));
    await assertFails(read(null, "ann/sets/1"));
    await assertFails(setDoc(doc(as("bob"), "spaces/ann/sets/2"), { id: "2" }));
    await assertFails(setDoc(doc(as("ann"), "spaces/bob/sets/2"), { id: "2" }));
    await assertFails(deleteDoc(doc(as("cat"), "spaces/bob/sets/1")));
    await assertFails(getDocs(collection(as("dan"), "households/ann/people")));
    await assertSucceeds(setDoc(doc(as("bob"), "spaces/bob/anything/2"), { id: "2" }));
  });

  test("joining is for someone invited, and for themselves", async () => {
    const person = (by, uid) => doc(as(by), `households/ann/people/${uid}`);
    await assertFails(setDoc(person("eve", "eve"), { email: "eve@example.test" }));
    await assertFails(setDoc(person("ann", "dan"), { email: "dan@example.test" }));
    await assertFails(setDoc(person("dan", "dan"), { email: "bob@example.test" }));
    await assertSucceeds(setDoc(person("dan", "dan"), { email: "dan@example.test" }));
  });

  test("a shared link can be fetched by id, but only its sender makes or removes it", async () => {
    const link = (uid, verified) => doc(as(uid, verified), "shared/abc");
    await assertFails(setDoc(link("cat"), { owner: "ann", code: "x" }));
    await assertFails(setDoc(link("ann"), { owner: "ann", code: "x", extra: 1 }));
    await assertFails(setDoc(link("ann"), { owner: "ann", code: "x".repeat(200001) }));
    await assertSucceeds(setDoc(link("ann"), { owner: "ann", code: "x" }));
    await assertSucceeds(getDoc(link("cat")));
    await assertFails(getDoc(link("cat", false)));
    await assertFails(getDoc(link(null)));
    await assertFails(getDocs(collection(as("ann"), "shared")));
    await assertFails(setDoc(link("ann"), { owner: "ann", code: "y" }));
    await assertFails(deleteDoc(link("cat")));
    await assertSucceeds(deleteDoc(link("ann")));
  });

  test("only the owner invites, and a member can only leave", async () => {
    await assertFails(updateDoc(doc(as("bob"), "households/ann"), { members: ["bob@example.test", "cat@example.test"] }));
    await assertFails(setDoc(doc(as("cat"), "households/ann"), { owner: "cat@example.test", members: [] }));
    await assertSucceeds(updateDoc(doc(as("bob"), "households/ann"), { members: ["cat@example.test", "dan@example.test"] }));
    // Off the list, the record of having joined counts for nothing, both ways
    await assertFails(getDoc(doc(as("bob"), "spaces/ann/sets/1")));
    await assertFails(getDoc(doc(as("bob"), "spaces/cat/presets/1")));
    await assertFails(getDoc(doc(as("ann"), "spaces/bob/sets/1")));
    await assertSucceeds(deleteDoc(doc(as("ann"), "households/ann/people/bob")));
  });
});
