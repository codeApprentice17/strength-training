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
  const as = await start("open", {
    "households/ann": { owner: "ann@example.test", members: ["bob@example.test"] },
    "spaces/ann/tasks/1": { id: "1" }
  });

  test("data is private to its owner and their household", async () => {
    await assertSucceeds(getDoc(doc(as("ann"), "spaces/ann/tasks/1")));
    await assertSucceeds(setDoc(doc(as("bob"), "spaces/ann/anything/2"), { id: "2" }));
    await assertSucceeds(setDoc(doc(as("cat"), "spaces/cat/tasks/1"), { id: "1" }));
    await assertFails(getDoc(doc(as("cat"), "spaces/ann/tasks/1")));
    await assertFails(getDoc(doc(as("ann", false), "spaces/ann/tasks/1")));
    await assertFails(getDoc(doc(as(null), "spaces/ann/tasks/1")));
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
    await assertSucceeds(updateDoc(doc(as("bob"), "households/ann"), { members: [] }));
    await assertFails(getDoc(doc(as("bob"), "spaces/ann/tasks/1")));
  });
});
