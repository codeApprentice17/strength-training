// Define workouts ahead of time: their exercises, with sets and reps.
import { element } from "../../core/dom.js";
import { describePlan, presetProblem } from "../rules/workouts.js";
import { knownName, knownNames } from "../rules/training.js";
import { exerciseRows } from "./exercise-rows.js";
import { sharing } from "./share.js";
import { toast } from "./toast.js";
import { iconButton, withIcon } from "../../core/icons.js";

export const workouts = {
  id: "workouts",
  title: "Workouts",
  mount(container, context) {
    const saved = context.list("presets");
    let logged = [];
    let kept = [];
    // The id of the workout being edited, or undefined for a new one
    let editing;
    // While choosing several to share, the ids ticked; otherwise null
    let picked = null;
    const shares = sharing(context);
    const share = iconButton("share", "Share", () => choosing(new Set()));
    share.id = "share-start";
    const everything = element("input", { id: "share-all", type: "checkbox" });
    everything.addEventListener("change", () => {
      picked = new Set(everything.checked ? kept.map((preset) => preset.id) : []);
      drawList();
    });
    const send = iconButton("share", "Share link", () => {
      const chosen = [...kept].sort((a, b) => a.name.localeCompare(b.name)).filter((preset) => picked.has(preset.id));
      if (!chosen.length) return toast("Tick a workout to share");
      choosing(null);
      shares.create(chosen);
    }, { kind: "primary big" });
    send.id = "share-selected";
    const picking = element("div", { className: "stack", hidden: true }, send, element("label", { className: "pick" }, everything, "Select all"), iconButton("close", "Cancel", () => choosing(null)));
    const list = element("ul", { id: "preset-list", className: "rows" });
    const heading = element("h3", {});
    const name = element("input", { id: "preset-name", autocomplete: "off", autocapitalize: "words" });
    const rows = exerciseRows({ suggestions: "preset-names" });
    const names = element("datalist", { id: "preset-names" });
    const message = element("p", { id: "preset-message", role: "status" });
    const form = element("form", { id: "preset-form", className: "stack", noValidate: true, hidden: true },
      heading,
      element("label", {}, "Workout name", name),
      ...rows.nodes,
      names,
      withIcon(element("button", { type: "submit" }, "Save workout"), "check", "primary big"),
      iconButton("close", "Cancel", close),
      message);
    const create = iconButton("plus", "New workout", () => open(), { kind: "primary" });
    create.id = "preset-new";

    function open(preset) {
      editing = preset?.id;
      heading.textContent = preset ? `Edit ${preset.name}` : "New workout";
      name.value = preset?.name ?? "";
      message.textContent = "";
      rows.show(preset?.exercises ?? [{}]);
      form.hidden = false;
      choosing(null);
      list.hidden = create.hidden = share.hidden = true;
      name.focus();
    }

    function close() {
      form.hidden = true;
      list.hidden = create.hidden = false;
      share.hidden = !kept.length;
    }

    function choosing(next) {
      picked = next;
      picking.hidden = !picked;
      create.hidden = Boolean(picked);
      share.hidden = Boolean(picked) || !kept.length;
      everything.checked = false;
      shares.clear();
      drawList();
    }

    function drawList() {
      list.replaceChildren(...[...kept].sort((a, b) => a.name.localeCompare(b.name)).map((preset) => {
        const summary = element("div", {},
          element("strong", {}, preset.name),
          element("div", { className: "hint" }, preset.exercises.map((planned) => `${planned.exercise} ${describePlan(planned)}`).join(", ")));
        if (picked) {
          const tick = element("input", { type: "checkbox", checked: picked.has(preset.id) });
          tick.addEventListener("change", () => {
            picked[tick.checked ? "add" : "delete"](preset.id);
            everything.checked = kept.every((one) => picked.has(one.id));
          });
          return element("li", {}, element("label", { className: "pick" }, tick, summary));
        }
        return element("li", {}, summary,
          element("div", { className: "actions" },
            iconButton("edit", "Edit", () => open(preset), { label: `Edit ${preset.name}` }),
            iconButton("trash", "Delete", () => {
              if (!confirm(`Delete the ${preset.name} workout? Your logged sets are kept.`)) return;
              saved.remove(preset.id);
              toast(`${preset.name} deleted`);
            }, { kind: "danger", label: `Delete ${preset.name}` })));
      }));
      if (!kept.length) list.replaceChildren(element("li", {}, "No workouts yet."));
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const suggested = knownNames(logged, kept);
      const preset = {
        ...(editing && { id: editing }),
        name: name.value.trim(),
        exercises: rows.read().map((row) => ({ ...row, exercise: knownName(suggested, row.exercise) }))
      };
      message.textContent = presetProblem(preset);
      if (message.textContent) return;
      close();
      toast(`${preset.name} saved`);
      // Not awaited: offline, it finishes only once the server has it, but the list updates at once
      saved.save(preset).catch(() => {
        open(preset);
        message.textContent = "Could not save. Check your connection.";
      });
    });

    container.append(element("h2", {}, "Workouts"), element("div", { className: "actions" }, create, share), picking, shares.ready, form, list, shares.made);
    const suggest = () => names.replaceChildren(...knownNames(logged, kept).map((exercise) => element("option", { value: exercise })));
    saved.watch((presets) => {
      kept = presets;
      suggest();
      share.hidden = Boolean(picked) || !form.hidden || !presets.length;
      drawList();
    });
    context.list("sets").watch((all) => {
      logged = all;
      suggest();
    });
  }
};
