// Someone else in the household: their workouts, to copy, and their history. Nothing of theirs is changed.
import { element } from "../../core/dom.js";
import { decodeWorkouts, encodeWorkouts } from "../rules/share.js";
import { byWorkout, setProblem } from "../rules/training.js";
import { workoutCard } from "./history.js";
import { workoutChoices } from "./share.js";

// Their lists are whatever their app saved, so anything out of shape is left out
const sound = (preset) => {
  try {
    return Boolean(decodeWorkouts(encodeWorkouts([preset])));
  } catch {
    return false;
  }
};
const logged = (set) => typeof set.exercise === "string" && typeof set.date === "string" && !setProblem(set);

// "savedPresets" is your own list. "show" makes the page for a person; call "update" when your own
// saved workouts or sets change.
export function memberView(savedPresets) {
  let mine = [];
  let done = [];
  // Draws the choices on the page that is open
  let redraw = () => {};

  function show(person, read) {
    const page = element("div", { id: "member", className: "stack" }, element("h3", {}, person.email));
    const status = element("p", { role: "status" }, "Loading…");
    const choices = element("div", { className: "stack" });
    page.append(status);

    Promise.all(["presets", "sets", "sessions"].map(read)).then(([presets, sets, sessions]) => {
      const workouts = presets.filter(sound).sort((a, b) => a.name.localeCompare(b.name))
        .map(({ name, exercises }) => ({ name, exercises }));
      const left = new Set();
      redraw = () => choices.replaceChildren(...(workouts.length
        ? workoutChoices({ workouts, mine, logged: done, left, savedPresets, added: () => {} })
        : [element("p", {}, "No workouts set up yet.")]));
      redraw();
      const history = byWorkout(sets.filter(logged), sessions);
      status.remove();
      page.append(element("h4", {}, "Workouts"), choices, element("h4", {}, "History"),
        ...(history.length ? history.map((workout) => workoutCard(workout)) : [element("p", {}, "Nothing logged yet.")]));
    }).catch((error) => {
      console.warn(error);
      status.textContent = "Could not load this. Check your connection and try again.";
    });
    return page;
  }

  return {
    show,
    update(presets, sets) {
      [mine, done] = [presets, sets];
      redraw();
    }
  };
}
