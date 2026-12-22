// Doing a workout: choose it, adjust today's plan, then one exercise at a time, then a summary.
// Where you are is kept on this device, so that closing the app loses nothing.
import { element, button } from "../../core/dom.js";
import { elapsed } from "../rules/time.js";
import { dayOf, describeDay, describeSet, knownName, knownNames, setProblem } from "../rules/training.js";
import { describePlan, exercisesProblem, lastWeight, sameExercises, sessionSets, summarize, targetReps } from "../rules/workouts.js";
import { exerciseRows } from "./exercise-rows.js";
import { freeform } from "./freeform.js";
import { setTimer } from "./set-timer.js";
import { sharedOffer } from "./share.js";
import { toast } from "./toast.js";
import { iconButton, withIcon } from "../../core/icons.js";

const WEIGHT_STEP = 5;

export const train = {
  id: "train",
  title: "Train",
  mount(container, context) {
    const savedSets = context.list("sets");
    const savedPresets = context.list("presets");
    const savedSessions = context.list("sessions");
    let sets = [];
    let presets = [];

    // { phase: "plan" | "doing" | "summary" | "freeform", ... }, or null when no workout is under way
    const key = `workout:${context.user.id}`;
    let state = JSON.parse(localStorage.getItem(key) ?? "null");
    const keep = () => (state ? localStorage.setItem(key, JSON.stringify(state)) : localStorage.removeItem(key));

    const problem = element("p", { id: "train-message", role: "status" });
    // The message is at the top, and the button pressed may be far below it
    const say = (text) => {
      problem.textContent = text;
      if (text) problem.scrollIntoView?.({ block: "nearest" });
    };
    const failed = () => say("Could not save. Check your connection.");

    const choose = element("div", { id: "train-choose" });
    const offer = sharedOffer(savedPresets, context);

    const heading = element("h2", {}, "Train");
    const names = element("datalist", { id: "plan-names" });
    const rows = exerciseRows({
      suggestions: "plan-names",
      changed: () => {
        state.exercises = rows.read();
        keep();
      }
    });
    const planTitle = element("h3", {});
    // The plan is normally followed as it is, so it is only text until "Edit plan" is tapped
    const planList = element("ul", { id: "plan-list", className: "rows" });
    const editor = element("div", { id: "plan-editor", className: "stack" }, ...rows.nodes);
    const editPlan = iconButton("edit", "Edit plan", () => go("plan", { editingPlan: true }));
    editPlan.id = "plan-edit";
    const plan = element("form", { id: "plan-form", className: "stack", noValidate: true },
      planTitle, planList, editor, names,
      withIcon(element("button", { type: "submit" }, "Start workout"), "play", "primary big"),
      editPlan,
      iconButton("close", "Cancel", () => go(null)));

    const question = element("p", {});
    const prompt = element("div", { id: "plan-prompt", className: "stack" },
      question,
      iconButton("check", "Update the workout", () => begin(true), { kind: "primary big" }),
      iconButton("play", "Just for today", () => begin(false), { kind: "big" }),
      iconButton("back", "Back to the plan", () => go("plan")));

    const current = element("div", { id: "train-current", className: "stack" });
    const summary = element("div", { id: "train-summary", className: "stack" });
    const timer = setTimer();

    const free = freeform(savedSets);
    const freeView = element("div", { id: "train-free" }, iconButton("back", "Back", () => go(null)), ...free.nodes);

    const views = { choose, plan, confirm: prompt, doing: current, summary, freeform: freeView };

    function go(phase, more) {
      state = phase ? { ...state, ...more, phase } : null;
      keep();
      problem.textContent = "";
      if (phase !== "doing") timer.stop();
      if (phase !== "freeform") free.stop();
      show();
    }

    function show() {
      const phase = state?.phase ?? "choose";
      heading.hidden = phase === "doing";
      // Only between workouts, so that it never interrupts one
      offerPlace.hidden = phase !== "choose";
      for (const [name, view] of Object.entries(views)) view.hidden = name !== phase;
      if (phase === "plan") {
        planTitle.textContent = `Today: ${state.name}`;
        rows.show(state.exercises);
        planList.replaceChildren(...state.exercises.map((planned) => element("li", {},
          element("strong", {}, planned.exercise), element("span", {}, describePlan(planned)))));
        editor.hidden = !state.editingPlan;
        planList.hidden = editPlan.hidden = Boolean(state.editingPlan);
      }
      if (phase === "confirm") question.textContent = `You changed the plan. Save the changes to ${state.name}?`;
      draw();
      stayAwake();
    }

    // Redraws what depends on saved data. The plan is left alone, so that typing is not lost.
    function draw() {
      const phase = state?.phase ?? "choose";
      if (phase === "choose") drawChoices();
      if (phase === "doing") drawCurrent();
      if (phase === "summary") drawSummary();
    }

    function drawChoices() {
      choose.replaceChildren(element("h3", {}, "What are you training today?"),
        element("div", { className: "stack" },
          ...[...presets].sort((a, b) => a.name.localeCompare(b.name)).map((preset) => {
            const choice = button(preset.name, () => {
              state = { id: crypto.randomUUID(), presetId: preset.id, name: preset.name, exercises: preset.exercises };
              go("plan");
            });
            choice.className = "primary big";
            return choice;
          }),
          button("Freeform", () => go("freeform"))),
        ...(presets.length ? [] : [element("p", { className: "hint" }, "Set up your workouts on the Workouts tab.")]));
    }

    plan.addEventListener("submit", (event) => {
      event.preventDefault();
      const suggested = knownNames(sets, presets);
      state.exercises = rows.read().map((row) => ({ ...row, exercise: knownName(suggested, row.exercise) }));
      keep();
      say(exercisesProblem(state.exercises));
      if (problem.textContent) return;
      const preset = presets.find(({ id }) => id === state.presetId);
      if (preset && !sameExercises(preset.exercises, state.exercises)) go("confirm");
      else begin(false);
    });

    function begin(update) {
      if (update) {
        savedPresets.save({ id: state.presetId, name: state.name, exercises: state.exercises }).catch(failed);
        toast(`${state.name} updated`);
      }
      const now = new Date();
      go("doing", { index: 0, date: dayOf(now), started: now.toISOString(), draft: null, editing: false, timer: null });
    }

    // Moves to another exercise, or to the summary after the last
    function moveTo(index) {
      if (index >= state.exercises.length) go("summary", { draft: null, timer: null });
      else go("doing", { index, draft: null, editing: false, timer: null });
      container.scrollIntoView?.();
    }

    // What has been typed: weight with reps, or with seconds for a timed exercise
    const typed = () => Object.fromEntries(["weight", "reps", "seconds"]
      .map((kind) => [kind, current.querySelector(`#set-${kind}`)?.value])
      .filter(([, value]) => value !== undefined));

    function stepper(label, kind, value, step, least) {
      const input = element("input", { id: `set-${kind}`, type: "number", inputMode: kind === "weight" ? "decimal" : "numeric", min: String(least), step: "any", value: String(value) });
      const remember = () => {
        state.editing = true;
        state.draft = typed();
        keep();
        timer.refresh();
      };
      const nudge = (by, text, name) => button(text, () => {
        input.value = String(Math.max(least, (Number(input.value) || 0) + by));
        remember();
      }, name);
      input.addEventListener("input", remember);
      return element("div", {},
        element("label", { htmlFor: input.id }, label),
        element("div", { className: "stepper" },
          nudge(-step, "−", `Less ${kind}`), input, nudge(step, "+", `More ${kind}`)));
    }

    function drawCurrent() {
      const planned = state.exercises[state.index];
      const done = sessionSets(sets, state.id, planned.exercise);
      const left = Math.max(0, planned.sets - done.length);
      // Once the planned sets are done, finishing is the main choice and another set the other
      const finish = iconButton("check", "Finish exercise", () => moveTo(state.index + 1), { kind: "success big" });
      finish.id = "exercise-finish";
      timer.stop();
      let entry = [
        element("p", {}, `All ${done.length} sets done.`),
        finish,
        iconButton("plus", "Add a set", () => {
          state.exercises[state.index] = { ...planned, sets: done.length + 1 };
          go("doing", { draft: null, editing: false, timer: null });
        }, { kind: "big" })
      ];
      if (left) {
        const timed = Boolean(planned.seconds);
        const counted = Boolean(planned.reps);
        const usual = {
          weight: lastWeight(sets, planned.exercise) ?? "",
          ...(counted && { reps: targetReps(planned) }),
          ...(timed && { seconds: planned.seconds })
        };
        const values = { ...usual, ...state.draft };
        // An exercise never logged has no weight to show, so it starts open for one to be entered. One that is
        // only held for a time usually has none.
        const editing = state.editing || (counted && !sets.some((set) => set.exercise.toLowerCase() === planned.exercise.toLowerCase()));
        const log = iconButton("check", `Log set ${done.length + 1}`, () => logSet(planned, editing ? typed() : values), { kind: "primary big" });
        log.id = "set-log";
        log.dataset.once = "";
        const change = iconButton("edit", `Change ${["weight", counted && "reps", timed && "time"].filter(Boolean).join(", ").replace(/, (?=[^,]*$)/, " or ")}`, () => go("doing", { editing: true }));
        change.id = "set-change";
        entry = editing ? [
          stepper("Weight (lb)", "weight", values.weight, WEIGHT_STEP, 0),
          ...(counted ? [stepper("Reps", "reps", values.reps, 1, 1)] : []),
          ...(timed ? [stepper("Time (seconds)", "seconds", values.seconds, 5, 1)] : []),
          log
        ] : [
          // The countdown already shows the time
          ...(counted
            ? [element("p", { id: "set-target" }, values.weight === "" ? `${values.reps} reps` : describeSet({ weight: values.weight, reps: values.reps }))]
            : values.weight === "" ? [] : [element("p", { id: "set-target" }, `${values.weight} lb`)]),
          log,
          change
        ];
        if (timed) {
          entry.unshift(timer.show({
            clock: state.timer,
            seconds: () => targetSeconds(planned),
            save: (clock) => {
              state.timer = clock;
              keep();
            }
          }));
        }
      }

      // Only what is needed between sets: the exercise, the set, and what to lift
      current.replaceChildren(
        // A workout left open from an earlier day says so, since its sets count towards that day
        ...(state.date === dayOf(new Date()) ? [] : [element("p", { className: "hint" }, `Started ${describeDay(state.date)}`)]),
        element("h3", { className: "exercise-name" }, planned.exercise),
        ...(left ? [element("p", { id: "set-number" }, `Set ${done.length + 1} of ${planned.sets}`)] : []),
        ...entry,
        // Each has its own place and keeps it, greyed out when there is nothing for it to do
        element("div", { className: "tiles" },
          tile("back", "Previous", state.index > 0, () => moveTo(state.index - 1)),
          // For a set logged by mistake
          tile("undo", "Undo set", done.length > 0, () => {
            savedSets.remove(done.at(-1).id).catch(failed);
            toast("Set removed");
          }),
          tile("skip", "Skip", left > 0, () => moveTo(state.index + 1))),
        // Apart from the rest and in red, as it ends the whole workout. Only while sets are still to do.
        ...(left ? [iconButton("stop", "Finish workout early", () => go("summary", { draft: null, timer: null }), { kind: "danger apart" })] : []));
    }

    function tile(name, text, usable, onClick) {
      const node = iconButton(name, text, onClick, { kind: "tile" });
      node.disabled = !usable;
      return node;
    }

    // How long this set is for: the plan, unless changed
    const targetSeconds = (planned) => Number(current.querySelector("#set-seconds")?.value || state.draft?.seconds) || planned.seconds;

    function logSet(planned, { weight, reps, seconds }) {
      // If the countdown was used, what was held; otherwise the time shown
      const held = planned.seconds ? Math.floor(elapsed(state.timer, Date.now()) / 1000) : 0;
      const set = {
        date: state.date,
        session: state.id,
        workout: state.name,
        exercise: planned.exercise,
        ...(weight !== "" && { weight: Number(weight) }),
        ...(planned.reps && { reps: Number(reps) }),
        ...(planned.seconds && { seconds: held ? Math.min(held, Number(seconds)) : Number(seconds) }),
        at: new Date().toISOString()
      };
      say(setProblem(set));
      if (problem.textContent) return;
      state.draft = null;
      state.editing = false;
      state.timer = null;
      keep();
      toast(`Logged ${describeSet(set)}`);
      // Not awaited: offline, it finishes only once the server has it, but the list updates at once
      savedSets.save(set).catch(failed);
    }

    function drawSummary() {
      const result = summarize(state, sets);
      const finish = iconButton("check", result.count ? "Finish and save workout" : "End without saving", () => {
        const { id, date, name, started } = state;
        if (result.count) savedSessions.save({ id, date, name, started, finished: new Date().toISOString() }).catch(failed);
        toast(result.count ? `${name} saved to History` : "Workout ended, nothing saved");
        go(null);
      }, { kind: "success big" });
      finish.id = "workout-finish";
      summary.replaceChildren(
        element("h3", {}, `${state.name} summary`),
        element("p", {}, `${result.count} ${result.count === 1 ? "set" : "sets"} · ${result.volume.toLocaleString("en-US")} lb lifted · ${result.minutes} min`),
        element("ul", { className: "rows" }, ...result.exercises.map((entry) => element("li", {},
          element("div", {},
            element("strong", {}, entry.exercise),
            element("div", {}, entry.done.length ? entry.done.map(describeSet).join(", ") : "Skipped"),
            element("div", { className: "hint" }, `Planned ${describePlan(entry)}`))))),
        finish,
        iconButton("back", "Back to the workout", () => go("doing")));
    }

    // Keeps the screen on while lifting, where the phone allows it
    let lock;
    async function stayAwake() {
      const wanted = ["doing", "freeform"].includes(state?.phase) && document.visibilityState === "visible";
      if (!wanted) {
        lock?.then((held) => held?.release());
        lock = undefined;
      } else if (!lock) {
        lock = navigator.wakeLock?.request("screen").then((held) => {
          held.addEventListener("release", () => (lock = undefined));
          return held;
        }, () => (lock = undefined));
      }
    }
    document.addEventListener("visibilitychange", stayAwake);

    const offerPlace = element("div", {}, offer.node);
    container.append(heading, offerPlace, problem, ...Object.values(views));
    const changed = () => {
      free.update(sets, presets);
      offer.update(presets, sets);
      names.replaceChildren(...knownNames(sets, presets).map((exercise) => element("option", { value: exercise })));
      draw();
    };
    show();
    savedSets.watch((list) => {
      sets = list;
      changed();
    });
    savedPresets.watch((list) => {
      presets = list;
      changed();
    });

    return () => {
      document.removeEventListener("visibilitychange", stayAwake);
      lock?.then((held) => held?.release());
    };
  }
};
