// Sending workouts as a link, and offering to add the ones a link brought.
import { element } from "../../core/dom.js";
import { iconButton } from "../../core/icons.js";
import { alreadyHave, decodeWorkouts, encodeWorkouts, freeName, isShareId, MOST_WORKOUTS } from "../rules/share.js";
import { knownName, knownNames } from "../rules/training.js";
import { describePlan } from "../rules/workouts.js";
import { toast } from "./toast.js";

const KEY = "shared-workouts";

// Puts a link's id aside on this device, so that they are still there after signing in or
// verifying an email address. True if the address held one.
export function keepShared() {
  const { hash, pathname, search } = window.location;
  if (!hash.startsWith("#share=")) return false;
  localStorage.setItem(KEY, hash.slice("#share=".length));
  window.history.replaceState(null, "", pathname + search);
  return true;
}

const PEOPLE = "Anyone with the link who has an account can add these.";

// Sending: makes a link for some workouts, lists the links made, and turns them off.
export function sharing(context) {
  const links = context.list("shares");
  const ready = element("div", { id: "share-place", className: "stack" });
  const made = element("div", { id: "share-links" });

  const address = (id) => `${window.location.origin}${window.location.pathname}#share=${id}`;
  const clear = () => ready.replaceChildren();

  // Where there is no share menu, or it would not open, the link is shown to copy
  function show(id) {
    const link = element("input", { id: "share-link", readOnly: true, value: address(id) });
    ready.replaceChildren(element("p", {}, `Copy this link and send it. ${PEOPLE}`),
      element("label", {}, "Link", link),
      iconButton("close", "Close", clear));
    link.select();
    ready.scrollIntoView?.({ block: "nearest" });
  }

  // Has to run straight from a tap, or phones refuse to open the share menu
  async function send(id) {
    if (!navigator.share) {
      show(id);
      return navigator.clipboard?.writeText(address(id)).then(() => toast("Link copied"), () => {});
    }
    try {
      await navigator.share({ title: "Workouts", url: address(id) });
    } catch (error) {
      // Closing the share menu is not a problem
      if (error.name !== "AbortError") show(id);
    }
  }

  async function create(workouts) {
    if (workouts.length > MOST_WORKOUTS) return toast(`Share up to ${MOST_WORKOUTS} workouts at a time`);
    if (navigator.onLine === false) return toast("Connect to the internet to share");
    // The id is made here, so that the share menu can open while the workouts are still being saved
    const id = crypto.randomUUID().replaceAll("-", "");
    let timer;
    // A write made offline never finishes, so give up after a while
    const saved = Promise.race([context.shared.create(id, encodeWorkouts(workouts)),
      new Promise((resolve, reject) => (timer = setTimeout(reject, 10000)))]);
    const sent = send(id);
    try {
      await saved;
      links.save({ id, names: workouts.map((workout) => workout.name), at: new Date().toISOString() })
        .catch(() => toast("Could not save the link to your list"));
    } catch (error) {
      console.warn(error);
      ready.replaceChildren(element("p", {}, "Could not save the workouts, so that link will not work. Check your connection and share again."));
    } finally {
      clearTimeout(timer);
    }
    await sent;
  }

  async function turnOff(id) {
    if (!confirm("Turn this link off? Workouts people already added stay with them.")) return;
    try {
      await context.shared.remove(id);
      await links.remove(id);
      clear();
      toast("Link turned off");
    } catch (error) {
      console.warn(error);
      toast("Could not turn the link off");
    }
  }

  links.watch((all) => {
    const newest = [...all].sort((a, b) => b.at.localeCompare(a.at));
    made.replaceChildren(...(newest.length ? [element("h3", {}, "Your shared links")] : []),
      element("ul", { className: "rows" }, ...newest.map(({ id, names }) => element("li", {},
        element("span", {}, names.join(", ")),
        element("div", { className: "actions" },
          iconButton("share", "Send", () => send(id), { label: `Send the link for ${names.join(", ")}` }),
          iconButton("close", "Turn off", () => turnOff(id), { kind: "danger", label: `Turn off the link for ${names.join(", ")}` }))))));
  });

  return { create, clear, ready, made };
}

// Someone else's workouts, ticked unless already had, and the button that adds the ticked ones. "left"
// remembers which were unticked.
export function workoutChoices({ workouts, mine, logged, left, savedPresets, added }) {
  const choices = workouts.map((workout, index) => {
    const have = alreadyHave(mine, workout);
    const tick = element("input", { type: "checkbox", checked: !have && !left.has(index), disabled: have });
    tick.addEventListener("change", () => left[tick.checked ? "delete" : "add"](index));
    return { workout, tick, have };
  });
  return [
    ...choices.map(({ workout, tick, have }) => element("label", { className: "pick" }, tick,
      element("span", {},
        element("strong", {}, workout.name), have ? " (you already have this)" : "",
        element("span", { className: "hint" }, workout.exercises.map((one) => `${one.exercise} ${describePlan(one)}`).join(", "))))),
    iconButton("plus", "Add to my workouts", () => {
      const chosen = choices.filter(({ tick }) => tick.checked);
      if (!chosen.length) return toast("Tick a workout to add");
      const taken = mine.map((one) => one.name);
      const spelled = knownNames(logged, mine);
      for (const { workout } of chosen) {
        const name = freeName(taken, workout.name);
        taken.push(name);
        // Not awaited: offline, it finishes only once the server has it, but the list updates at once
        savedPresets.save({ name, exercises: workout.exercises.map((one) => ({ ...one, exercise: knownName(spelled, one.exercise) })) })
          .catch(() => toast("Could not save. Check your connection."));
      }
      added();
      toast(`${chosen.length} ${chosen.length === 1 ? "workout" : "workouts"} added`);
    }, { kind: "primary big" })
  ];
}

// Receiving: the offer to add shared workouts, for the link put aside by keepShared or one given to
// "open". Call "update" when saved workouts or sets change.
export function sharedOffer(savedPresets, context, { from = localStorage.getItem(KEY), name = "shared-offer" } = {}) {
  const node = element("section", { id: name, className: "stack", hidden: true });
  let id = from;
  // undefined while fetching, null if there is nothing usable
  let shared;
  let problem = "";
  let mine = [];
  let logged = [];
  // Which of them are unticked
  const left = new Set();

  function done() {
    if (localStorage.getItem(KEY) === id) localStorage.removeItem(KEY);
    id = null;
    node.hidden = true;
  }

  function draw() {
    if (id === null) return;
    node.hidden = false;
    if (!shared) {
      const waiting = shared === undefined && !problem;
      return node.replaceChildren(element("p", {}, waiting ? "Opening the shared workouts…"
        : problem || "That shared link has been turned off or is not complete."),
      iconButton("close", "Dismiss", done));
    }
    node.replaceChildren(
      element("h3", {}, "Shared with you"),
      ...workoutChoices({ workouts: shared, mine, logged, left, savedPresets, added: done }),
      iconButton("close", "Not now", done));
  }

  async function load() {
    const asked = id;
    let found;
    let failure = "";
    try {
      const code = isShareId(asked) ? await context.shared.get(asked) : null;
      found = code === null ? null : decodeWorkouts(code);
    } catch (error) {
      console.warn(error);
      // A link put aside is kept, so that reloading tries again
      failure = "Could not open the shared link. Check your connection and try again.";
    }
    // Another link may have been given while this one was fetched
    if (asked !== id) return;
    [shared, problem] = [found, failure];
    draw();
  }
  if (id !== null) load();

  return {
    node,
    open(next) {
      [id, shared, problem] = [next, undefined, ""];
      left.clear();
      draw();
      return load();
    },
    update(presets, sets) {
      [mine, logged] = [presets, sets];
      draw();
    }
  };
}
