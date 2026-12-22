// The editable list of a workout's exercises, used to define a workout and to adjust today's.
import { element } from "../../core/dom.js";
import { iconButton } from "../../core/icons.js";
import { readTime, timeFields } from "./time-fields.js";

export function exerciseRows({ suggestions, changed = () => {} }) {
  const rows = element("div", { className: "exercise-rows" });

  const read = () => [...rows.children].map((row) => {
    const value = (kind) => row.querySelector(`.row-${kind}`).value;
    const seconds = readTime(row);
    return {
      exercise: value("exercise").trim(),
      sets: Number(value("sets")),
      // Reps may be left out only where there is a time
      ...((seconds === undefined || value("reps") !== "") && { reps: Number(value("reps")) }),
      ...(value("to") !== "" && { repsTo: Number(value("to")) }),
      ...(seconds !== undefined && { seconds })
    };
  });

  function add({ exercise = "", sets = "", reps = "", repsTo = "", seconds } = {}) {
    const input = element("input", { className: "row-exercise", value: exercise, autocomplete: "off", autocapitalize: "sentences" });
    input.setAttribute("list", suggestions);
    const number = (kind, value) => element("input", { className: `row-${kind}`, type: "number", inputMode: "numeric", min: "1", step: "1", value: String(value) });
    const move = (icon, text, place, kind = "tile") => iconButton(icon, text, () => {
      place();
      changed();
    }, { kind });
    const row = element("div", { className: "exercise-row" },
      element("label", {}, "Exercise", input),
      element("div", { className: "three" },
        element("label", {}, "Sets", number("sets", sets)),
        element("label", {}, "Reps", number("reps", reps)),
        element("label", {}, "To (optional)", number("to", repsTo))),
      timeFields(seconds),
      element("div", { className: "tiles" },
        move("up", "Move up", () => row.previousElementSibling && rows.insertBefore(row, row.previousElementSibling)),
        move("down", "Move down", () => row.nextElementSibling && rows.insertBefore(row.nextElementSibling, row)),
        move("trash", "Remove", () => row.remove(), "tile danger")));
    // Screen readers hear which exercise each button belongs to
    const label = () => {
      for (const control of row.querySelectorAll("button")) control.setAttribute("aria-label", `${control.textContent} ${input.value.trim() || "exercise"}`);
    };
    input.addEventListener("input", label);
    label();
    rows.append(row);
    return row;
  }

  rows.addEventListener("input", changed);
  const addButton = iconButton("plus", "Add exercise", () => {
    add().querySelector("input").focus();
    changed();
  });

  return {
    nodes: [rows, addButton],
    read,
    show(exercises) {
      rows.replaceChildren();
      for (const exercise of exercises) add(exercise);
    }
  };
}
