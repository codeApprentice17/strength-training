// Add a past workout, or change or delete one: its name, its date and each of its sets.
// Nothing is saved until "Save", so "Cancel" undoes everything.
import { element } from "../../core/dom.js";
import { iconButton, withIcon } from "../../core/icons.js";
import { dayOf, exerciseNames, knownName, setProblem } from "../rules/training.js";
import { readTime, timeFields } from "./time-fields.js";
import { toast } from "./toast.js";

export function historyEditor({ savedSets, savedSessions, closed }) {
  let logged = [];
  // The workout being edited: { sets, session? }. A new one has no sets yet.
  let editing;
  const heading = element("h3", {});
  const name = element("input", { id: "edit-name", autocomplete: "off", maxLength: 60 });
  const date = element("input", { id: "edit-date", type: "date" });
  const rows = element("div", { id: "edit-sets", className: "exercise-rows" });
  const names = element("datalist", { id: "edit-names" });
  const message = element("p", { id: "edit-message", role: "status" });
  const remove = iconButton("trash", "Delete workout", destroy, { kind: "danger apart" });
  const addButton = iconButton("plus", "Add set", () => {
    // Starts as a copy of the last one, which is usually the closest
    const last = rows.lastElementChild;
    add(last ? read(last) : {});
  });
  const form = element("form", { id: "history-editor", className: "stack", noValidate: true, hidden: true },
    heading,
    element("label", {}, "Workout name (optional)", name),
    element("label", {}, "Date", date),
    rows, names, addButton,
    withIcon(element("button", { type: "submit" }, "Save changes"), "check", "primary big"),
    iconButton("close", "Cancel", close),
    message,
    remove);

  const field = (row, kind) => row.querySelector(`.row-${kind}`);
  const read = (row) => {
    const weight = field(row, "weight");
    // A number box holding something that is not a number reads as empty, which must not pass as blank
    const blank = weight.value === "" && !weight.validity.badInput;
    const seconds = readTime(row);
    const reps = field(row, "reps").value;
    return {
      exercise: field(row, "exercise").value.trim(),
      ...(!blank && { weight: weight.value === "" ? NaN : Number(weight.value) }),
      ...((seconds === undefined || reps !== "") && { reps: Number(reps) }),
      ...(seconds !== undefined && { seconds })
    };
  };

  function add({ id = "", exercise = "", weight = "", reps = "", seconds } = {}) {
    const input = element("input", { className: "row-exercise", value: exercise, autocomplete: "off" });
    input.setAttribute("list", "edit-names");
    const number = (kind, value, mode) => element("input", { className: `row-${kind}`, type: "number", inputMode: mode, min: "0", step: "any", value: String(value) });
    const row = element("div", { className: "exercise-row" },
      element("label", {}, "Exercise", input),
      element("div", { className: "three" },
        element("label", {}, "Weight (lb)", number("weight", weight, "decimal")),
        element("label", {}, "Reps", number("reps", reps, "numeric")),
        iconButton("trash", "Remove", () => row.remove(), { kind: "danger" })),
      timeFields(seconds));
    row.dataset.id = id;
    rows.append(row);
  }

  // "workout" is one from byWorkout, or nothing to add a new one
  function open(workout, session) {
    editing = { sets: workout?.sets ?? [], session };
    heading.textContent = workout ? `Edit ${workout.name}` : "Add a past workout";
    name.value = session?.name ?? editing.sets[0]?.workout ?? "";
    date.value = workout?.date ?? dayOf(new Date());
    date.max = dayOf(new Date());
    message.textContent = "";
    rows.replaceChildren();
    for (const set of workout ? editing.sets : [{}]) add(set);
    remove.hidden = !workout;
    form.hidden = false;
  }

  function close() {
    form.hidden = true;
    closed();
  }

  function destroy() {
    if (!confirm(`Delete this workout and its ${editing.sets.length} logged sets?`)) return;
    for (const set of editing.sets) savedSets.remove(set.id);
    if (editing.session) savedSessions.remove(editing.session.id);
    toast("Workout deleted");
    close();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { sets: before, session } = editing;
    const title = name.value.trim();
    const suggested = exerciseNames(logged);
    // New sets follow the ones already there
    const start = Math.max(Date.parse(`${date.value}T12:00:00Z`) || 0, ...before.map((set) => Date.parse(set.at)));
    let problem = date.value && date.value <= dayOf(new Date()) ? "" : "Choose a date, today or earlier.";
    if (!rows.children.length) problem ||= "Add at least one set, or delete the workout.";
    const after = [...rows.children].map((row, index) => {
      const old = before.find((set) => set.id === row.dataset.id);
      const typed = read(row);
      problem ||= setProblem(typed) && `Set ${index + 1}: ${setProblem(typed)}`;
      const { weight, reps, seconds, workout, session: belongs, ...kept } = old ?? { at: new Date(start + index + 1).toISOString() };
      return {
        ...kept,
        ...typed,
        exercise: knownName(suggested, typed.exercise),
        date: date.value,
        ...(title && { workout: title }),
        // Without a name it is freeform, which belongs to no workout
        ...(title && session && { session: session.id })
      };
    });
    message.textContent = problem;
    if (problem) return;

    const failed = () => toast("Could not save. Check your connection.");
    const stay = new Set(after.map((set) => set.id));
    for (const set of before) if (!stay.has(set.id)) savedSets.remove(set.id).catch(failed);
    for (const set of after) savedSets.save(set).catch(failed);
    if (session) {
      if (title) savedSessions.save({ ...session, name: title, date: date.value }).catch(failed);
      else savedSessions.remove(session.id).catch(failed);
    }
    toast("Workout saved");
    close();
  });

  return {
    node: form,
    open,
    update(sets) {
      logged = sets;
      names.replaceChildren(...exerciseNames(sets).map((exercise) => element("option", { value: exercise })));
    }
  };
}
