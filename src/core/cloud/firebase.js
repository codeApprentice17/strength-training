// Everything that talks to Firebase
import { roleOf } from "./roles.js";
import { freshenToken } from "./token.js";

const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";

export async function firebaseBackend(config, { offline }) {
  const [app, auth, store] = await Promise.all(["app", "auth", "firestore"].map((part) => import(`${SDK}firebase-${part}.js`)));
  const firebase = app.initializeApp(config);
  const session = auth.getAuth(firebase);
  // Without "offline", nothing is cached on disk, so signing out leaves no data on a shared computer
  const database = offline
    ? store.initializeFirestore(firebase, { localCache: store.persistentLocalCache({ tabManager: store.persistentMultipleTabManager() }) })
    : store.getFirestore(firebase);

  const entry = (space, list, id) => store.doc(database, "spaces", space, list, id);
  const household = (ownerId) => store.doc(database, "households", ownerId);
  // Those who have joined it
  const people = (ownerId) => store.collection(database, "households", ownerId, "people");
  const person = (ownerId, uid) => store.doc(database, "households", ownerId, "people", uid);
  // Which household, if any, this account has chosen to join
  const choice = (uid) => store.doc(database, "profiles", uid);
  const staff = (uid) => store.doc(database, "staff", uid);

  // A second, separate sign-in used only to create someone's login, so that the owner stays signed in
  let spare = null;
  const spareAuth = () => {
    spare ??= auth.initializeAuth(app.initializeApp(config, "invite"), { persistence: auth.inMemoryPersistence });
    return spare;
  };

  // Counts sign-in changes, so that one overtaken while its token was being replaced is dropped
  let change = 0;

  return {
    onUser: (callback) => auth.onAuthStateChanged(session, async (user) => {
      const asked = ++change;
      await freshenToken(user);
      if (asked === change) callback(user);
    }),
    signIn: (email, password) => auth.signInWithEmailAndPassword(session, email, password),
    signUp: (email, password) => auth.createUserWithEmailAndPassword(session, email, password),
    resetPassword: (email) => auth.sendPasswordResetEmail(session, email),
    sendVerification: () => auth.sendEmailVerification(session.currentUser),
    async refresh() {
      const user = session.currentUser;
      await user?.reload();
      // The database rules read verification from the token, which has to be issued again
      if (user?.emailVerified) await user.getIdToken(true);
      return user;
    },
    async signOut() {
      await auth.signOut(session);
      if (!offline) return;
      // The next person on this device must not find the last one's data
      await store.terminate(database);
      await store.clearIndexedDbPersistence(database).catch((error) => console.warn(error));
      location.reload();
    },
    updateName: (displayName) => auth.updateProfile(session.currentUser, { displayName }),
    // Firebase wants the current password again before it will change it
    async changePassword(current, next) {
      const user = session.currentUser;
      await auth.reauthenticateWithCredential(user, auth.EmailAuthProvider.credential(user.email, current));
      await auth.updatePassword(user, next);
    },

    async getHousehold(user) {
      const [chosen, own, listed] = await Promise.all([
        store.getDoc(choice(user.uid)),
        store.getDoc(household(user.uid)),
        store.getDocs(store.query(store.collection(database, "households"), store.where("members", "array-contains", user.email)))
      ]);
      const invitations = listed.docs.filter((doc) => doc.id !== user.uid).map((doc) => ({ id: doc.id, owner: doc.data().owner }));
      const members = own.data()?.members ?? [];
      let joined = invitations.find((invitation) => invitation.id === chosen.data()?.household) ?? null;
      const home = joined?.id ?? (members.length ? user.uid : null);
      let others = [];
      // Looking at each other is extra: if it cannot be looked up, the app still opens on your own data
      try {
        // Choosing it is not enough: until recorded as joined, nobody can see anybody
        if (joined && !(await store.getDoc(person(joined.id, user.uid))).exists()) joined = null;
        if (home && (joined || members.length)) {
          const listedMembers = joined ? listed.docs.find((doc) => doc.id === home).data().members : members;
          others = (await store.getDocs(people(home))).docs
            .map((doc) => ({ id: doc.id, email: doc.data().email }))
            .filter((other) => other.id !== user.uid && listedMembers.includes(other.email));
          if (joined) others.unshift({ id: joined.id, email: joined.owner });
        }
      } catch (error) {
        console.warn(error);
        joined = null;
      }
      return { joined, invitations, members, people: others };
    },
    async setMembers(user, members) {
      await store.setDoc(household(user.id), { owner: user.email, members });
      // Someone taken off is no longer joined, and has to join again if invited again
      const gone = (await store.getDocs(people(user.id))).docs.filter((doc) => !members.includes(doc.data().email));
      await Promise.all(gone.map((doc) => store.deleteDoc(doc.ref)));
    },
    join(user, ownerId) {
      const batch = store.writeBatch(database);
      batch.set(choice(user.id), { household: ownerId });
      batch.set(person(ownerId, user.id), { email: user.email });
      return batch.commit();
    },
    async leave(user, ownerId) {
      await store.deleteDoc(person(ownerId, user.id));
      await store.updateDoc(household(ownerId), { members: store.arrayRemove(user.email) });
      await store.deleteDoc(choice(user.id));
    },

    // Someone invited who already had a login joins the team here, the first time they sign in
    async staffRole(uid) {
      let found = (await store.getDoc(staff(uid))).data();
      const { email, emailVerified } = session.currentUser;
      if (!found && emailVerified) {
        const invite = store.doc(database, "invites", email);
        const invited = (await store.getDoc(invite)).data();
        if (invited) {
          found = { name: invited.name, email, role: "staff" };
          const batch = store.writeBatch(database);
          batch.set(staff(uid), found);
          batch.delete(invite);
          await batch.commit();
        }
      }
      return roleOf(found);
    },
    watchStaff: (callback, onError) =>
      store.onSnapshot(store.collection(database, "staff"),
        (snapshot) => callback(snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }))), onError),
    // Creates the login with a password nobody knows; they choose their own from the email sent next.
    // If the address already has a login, an invitation waits for it to sign in.
    async createStaff({ name, email }) {
      let uid;
      try {
        const password = `${crypto.randomUUID()}aA1!`;
        uid = (await auth.createUserWithEmailAndPassword(spareAuth(), email, password)).user.uid;
        await auth.signOut(spareAuth());
      } catch (error) {
        if (error?.code !== "auth/email-already-in-use") throw error;
        return store.setDoc(store.doc(database, "invites", email), { name });
      }
      return store.setDoc(staff(uid), { name, email, role: "staff" });
    },
    setRole: (uid, role) => store.updateDoc(staff(uid), { role }),
    // Both change at once, so there is always exactly one owner
    transferOwner(uid) {
      const batch = store.writeBatch(database);
      batch.update(staff(uid), { role: "owner" });
      batch.update(staff(session.currentUser.uid), { role: "admin", handedTo: uid });
      return batch.commit();
    },

    // Something one account puts out for others to fetch by its id
    createShare: (id, data) => store.setDoc(store.doc(database, "shared", id), data),
    getShare: async (id) => (await store.getDoc(store.doc(database, "shared", id))).data() ?? null,
    removeShare: (id) => store.deleteDoc(store.doc(database, "shared", id)),

    watch: (space, list, callback, onError) =>
      store.onSnapshot(store.collection(database, "spaces", space, list),
        (snapshot) => callback(snapshot.docs.map((doc) => doc.data())), onError),
    // One list, fetched once: for looking at someone else's
    read: async (space, list) => (await store.getDocs(store.collection(database, "spaces", space, list))).docs.map((doc) => doc.data()),
    save: (space, list, id, data) => store.setDoc(entry(space, list, id), data),
    remove: (space, list, id) => store.deleteDoc(entry(space, list, id))
  };
}
