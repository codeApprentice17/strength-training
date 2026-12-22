// Every workout, newest first. Open one to see its exercises, or to change it.
import { element } from "../../core/dom.js";
import { iconButton } from "../../core/icons.js";
import { byWorkout, countSets, describeDay, describeSet, exerciseNames, heaviest, setsOf } from "../rules/training.js";
import { historyEditor } from "./history-editor.js";
import { importHistory } from "./import-history.js";

const some = (count, word) => `${count} ${count === 1 ? word : `${word}s`}`;

// One workout, opened to see its exercises
export function workoutCard({ name, date, count, exercises }, { open = false, oneExercise = false } = {}) {
  return element("details", { className: "workout", open },
    element("summary", {},
      element("strong", {}, name),
      element("span", { className: "hint" },
        `${describeDay(date)} · ${oneExercise ? "" : `${some(exercises.length, "exercise")}, `}${some(count, "set")}`)),
    element("ul", { className: "rows" }, ...exercises.map((done) => element("li", {},
      element("strong", {}, done.name),
      element("div", {}, ...countSets(done.sets).map((line) => element("div", {}, line)))))));
}

export const history = {
  id: "history",
  title: "History",
  mount(container, context) {
    const savedSets = context.list("sets");
    const savedSessions = context.list("sessions");
    let sets = [];
    let sessions = [];
    // Which workouts are open, so that a redraw does not close them
    const opened = new Set();
    const choice = element("select", { id: "history-exercise" });
    const best = element("p", { id: "history-best" });
    const days = element("div", { id: "history-days" });
    const imports = importHistory(savedSets);
    const editor = historyEditor({ savedSets, savedSessions, closed: () => (list.hidden = false) });
    const create = iconButton("plus", "Add past workout", () => edit());
    create.id = "history-add";

    // The editor takes the list's place
    function edit(key) {
      // All of the workout, even when only one exercise is being shown
      const workout = byWorkout(sets, sessions).find((one) => one.key === key);
      list.hidden = true;
      editor.open(workout, sessions.find((session) => session.id === key));
      container.scrollIntoView?.();
    }

    function draw() {
      const names = exerciseNames(sets);
      const chosen = names.includes(choice.value) ? choice.value : "";
      choice.replaceChildren(element("option", { value: "" }, "All exercises"),
        ...[...names].sort((a, b) => a.localeCompare(b)).map((name) => element("option", { value: name }, name)));
      choice.value = chosen;

      const shown = chosen ? setsOf(sets, chosen) : sets;
      const top = chosen ? heaviest(shown) : null;
      best.textContent = top ? `Best set: ${describeSet(top)}, ${describeDay(top.date)}` : "";
      days.replaceChildren(...byWorkout(shown, sessions).map(({ key, name, date, count, exercises }) => {
        const card = workoutCard({ name, date, count, exercises }, { open: Boolean(chosen) || opened.has(key), oneExercise: Boolean(chosen) });
        card.append(iconButton("edit", "Edit workout", () => edit(key), { label: `Edit ${name}, ${describeDay(date)}` }));
        // With one exercise chosen they are all open, which says nothing about what to reopen later
        card.addEventListener("toggle", () => {
          if (!choice.value) opened[card.open ? "add" : "delete"](key);
        });
        return card;
      }));
      if (!shown.length) days.replaceChildren(element("p", {}, "No workouts yet. Log a set on the Train screen."));
    }

    choice.addEventListener("change", draw);
    const list = element("div", { id: "history-list" },
      element("div", { className: "stack" }, create, element("label", {}, "Show", choice)), best, days, imports.node);
    container.append(element("h2", {}, "History"), editor.node, list);
    savedSets.watch((all) => {
      sets = all;
      imports.update(all);
      editor.update(all);
      draw();
    });
    savedSessions.watch((all) => {
      sessions = all;
      draw();
    });
  }
};
