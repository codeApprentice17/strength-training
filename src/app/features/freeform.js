// Logging without a plan: add one set at a time. Each set is saved as it is added.
import { element, button } from "../../core/dom.js";
import { elapsed, validTime } from "../rules/time.js";
import { byDay, dayOf, describeDay, describeSet, knownName, knownNames, lastTime, setProblem } from "../rules/training.js";
import { setTimer } from "./set-timer.js";
import { readTime, timeFields } from "./time-fields.js";
import { toast } from "./toast.js";

// "saved" is the list of sets. Call "update" whenever the sets or workouts change.
export function freeform(saved) {
  let sets = [];
  let presets = [];
  const exercise = element("input", { id: "log-exercise", autocomplete: "off", autocapitalize: "sentences" });
  exercise.setAttribute("list", "log-names");
  const names = element("datalist", { id: "log-names" });
  const weight = element("input", { id: "log-weight", type: "number", inputMode: "decimal", min: "0", step: "any" });
  const reps = element("input", { id: "log-reps", type: "number", inputMode: "numeric", min: "1", step: "1" });
  const time = timeFields();
  // The countdown appears once a time is typed
  const timer = setTimer();
  const countdown = element("div", {});
  let clock = null;
  const previous = element("p", { id: "log-previous", className: "hint" });
  const message = element("p", { id: "log-message", role: "status" });
  const today = element("div", { id: "log-today" });
  const submit = element("button", { type: "submit", id: "log-add", className: "primary" }, "Add set");
  submit.dataset.once = "";
  const form = element("form", { id: "log-form", className: "stack", noValidate: true },
    element("label", {}, "Exercise", exercise),
    names,
    previous,
    element("div", { className: "pair" },
      element("label", {}, "Weight (lb)", weight),
      element("label", {}, "Reps", reps)),
    time,
    countdown,
    submit,
    message);

  function showPrevious() {
    const last = lastTime(sets, exercise.value.trim(), dayOf(new Date()));
    previous.textContent = last
      ? `Last time, ${describeDay(last.date)}: ${last.exercises[0].sets.map(describeSet).join(", ")}`
      : "";
  }

  function drawTimer() {
    if (!validTime(readTime(time))) {
      timer.stop();
      countdown.replaceChildren();
      clock = null;
    } else if (countdown.firstChild) timer.refresh();
    else {
      countdown.append(timer.show({ clock, seconds: () => readTime(time), save: (next) => (clock = next) }));
    }
  }

  // Back to the start, keeping the time typed
  function resetTimer() {
    timer.stop();
    countdown.replaceChildren();
    clock = null;
    drawTimer();
  }

  function update(logged, workouts) {
    [sets, presets] = [logged, workouts];
    names.replaceChildren(...knownNames(sets, presets).map((name) => element("option", { value: name })));
    showPrevious();
    const day = byDay(sets.filter((set) => set.date === dayOf(new Date())))[0];
    today.replaceChildren(...(day?.exercises ?? []).flatMap(({ name, sets: done }) => [
      element("h3", {}, name),
      element("ol", { className: "rows" }, ...done.map((set, index) => element("li", {},
        element("span", {}, `Set ${index + 1}: ${describeSet(set)}`),
        button("Delete", () => {
          if (!confirm(`Delete ${name}, ${describeSet(set)}?`)) return;
          saved.remove(set.id);
          toast("Set deleted");
        }, `Delete ${name} set ${index + 1}`))))
    ]));
    if (!day) today.replaceChildren(element("p", {}, "No sets yet today."));
  }

  exercise.addEventListener("input", showPrevious);
  time.addEventListener("input", drawTimer);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const now = new Date();
    // A number box holding something that is not a number reads as empty, which must not pass as blank
    const blank = weight.value === "" && !weight.validity.badInput;
    // If the countdown was used, what was held; otherwise the time typed
    const typed = readTime(time);
    const held = Math.floor(elapsed(clock, Date.now()) / 1000);
    const seconds = held && validTime(typed) ? Math.min(held, typed) : typed;
    const set = {
      date: dayOf(now),
      exercise: knownName(knownNames(sets, presets), exercise.value.trim()),
      ...(!blank && { weight: weight.value === "" ? NaN : Number(weight.value) }),
      ...((seconds === undefined || reps.value !== "") && { reps: Number(reps.value) }),
      ...(seconds !== undefined && { seconds }),
      at: now.toISOString()
    };
    message.textContent = setProblem(set);
    if (message.textContent) return;
    // The fields stay filled, so that repeating a set takes one tap
    toast(`Added ${set.exercise}, ${describeSet(set)}`);
    resetTimer();
    // Not awaited: offline, it finishes only once the server has it, but the list updates at once
    saved.save(set).catch(() => (message.textContent = "Could not save. Check your connection."));
  });

  return { nodes: [form, element("h3", {}, "Today"), today], update, stop: resetTimer };
}
