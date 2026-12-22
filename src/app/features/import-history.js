// Choose a CSV file, see what is in it or what is wrong with it, then confirm.
import { element } from "../../core/dom.js";
import { iconButton } from "../../core/icons.js";
import { describeImport, readHistory, TEMPLATE } from "../rules/history-csv.js";
import { dayOf, describeSet, exerciseNames } from "../rules/training.js";
import { toast } from "./toast.js";

export function importHistory(saved) {
  let sets = [];
  const file = element("input", { id: "import-file", type: "file", accept: ".csv,text/csv" });
  const result = element("div", { id: "import-result", role: "status" });

  function template() {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv" }));
    element("a", { href: url, download: "history-template.csv" }).click();
    URL.revokeObjectURL(url);
  }

  const clear = () => {
    result.replaceChildren();
    file.value = "";
  };

  function preview(text) {
    const read = readHistory(text, { today: dayOf(new Date()), names: exerciseNames(sets) });
    if (read.errors.length) {
      const more = read.errors.length - 10;
      return result.replaceChildren(
        element("p", {}, "Nothing was imported. Fix these and choose the file again:"),
        element("ul", { id: "import-errors" }, ...read.errors.slice(0, 10).map((error) => element("li", {}, error)),
          ...(more > 0 ? [element("li", {}, `And ${more} more.`)] : [])));
    }
    const have = new Set(sets.map((set) => set.id));
    const fresh = read.sets.filter((set) => !have.has(set.id));
    const skipped = read.sets.length - fresh.length;
    result.replaceChildren(
      element("p", {}, fresh.length ? `Ready to import ${describeImport(fresh)}.` : "Everything in this file is already in your history."),
      ...(skipped && fresh.length ? [element("p", {}, `${skipped} already imported will be skipped.`)] : []),
      // A few rows to check that the columns were read as meant
      element("ul", { className: "rows" }, ...fresh.slice(0, 5).map((set) => element("li", {},
        element("span", {}, `${set.date} ${set.exercise}`), element("span", {}, describeSet(set))))),
      ...(fresh.length > 5 ? [element("p", { className: "hint" }, `And ${fresh.length - 5} more.`)] : []),
      ...(fresh.length ? [iconButton("check", `Import ${fresh.length} ${fresh.length === 1 ? "set" : "sets"}`, () => {
        // Not awaited: offline, saving finishes only once the server has it, but the list updates at once
        Promise.all(fresh.map((set) => saved.save(set)))
          .catch(() => result.replaceChildren(element("p", {}, "Could not save everything. Check your connection and import the file again.")));
        clear();
        toast(`Imported ${fresh.length} ${fresh.length === 1 ? "set" : "sets"}`);
      }, { kind: "primary big" })] : []),
      iconButton("close", "Cancel", clear));
  }

  file.addEventListener("change", async () => {
    const chosen = file.files[0];
    if (!chosen) return;
    try {
      if (chosen.size > 500_000) throw new Error("Too large");
      preview(await chosen.text());
    } catch {
      result.replaceChildren(element("p", {}, "Could not read that file. Choose a CSV file under 500 KB."));
    }
    // Choosing the same file again, once fixed, should read it again
    file.value = "";
  });

  const node = element("section", { id: "history-import", className: "stack" },
    element("h3", {}, "Import history"),
    element("p", {}, "Bring in past training from a CSV file. Weights are in pounds."),
    iconButton("down", "Download template", template),
    element("label", {}, "Choose a CSV file", file),
    result);

  return { node, update: (list) => (sets = list) };
}
