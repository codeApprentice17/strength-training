// Every workout, newest first, for all exercises or one.
import { element } from "../../core/dom.js";
import { byDay, describeDay, describeSet, exerciseNames, heaviest, setsOf } from "../rules/training.js";

export const history = {
  id: "history",
  title: "History",
  mount(container, context) {
    let sets = [];
    let sessions = [];
    const choice = element("select", { id: "history-exercise" });
    const best = element("p", { id: "history-best" });
    const days = element("div", { id: "history-days" });

    function draw() {
      const names = exerciseNames(sets);
      const chosen = names.includes(choice.value) ? choice.value : "";
      choice.replaceChildren(element("option", { value: "" }, "All exercises"),
        ...[...names].sort((a, b) => a.localeCompare(b)).map((name) => element("option", { value: name }, name)));
      choice.value = chosen;

      const shown = chosen ? setsOf(sets, chosen) : sets;
      const top = chosen ? heaviest(shown) : null;
      best.textContent = top ? `Best set: ${describeSet(top)}, ${describeDay(top.date)}` : "";
      days.replaceChildren(...byDay(shown).flatMap(({ date, exercises }) => [
        element("h3", {}, describeDay(date)),
        // The workouts done that day. With one exercise chosen, its own sets are what matter.
        ...(chosen ? [] : sessions.filter((session) => session.date === date)
          .map((session) => element("p", { className: "hint" }, session.name))),
        element("ul", { className: "rows" }, ...exercises.map(({ name, sets: done }) => element("li", {},
          element("strong", {}, name),
          element("span", {}, done.map(describeSet).join(", ")))))
      ]));
      if (!shown.length) days.replaceChildren(element("p", {}, "No workouts yet. Log a set on the Train screen."));
    }

    choice.addEventListener("change", draw);
    container.append(element("h2", {}, "History"),
      element("div", { className: "stack" }, element("label", {}, "Show", choice)), best, days);
    context.list("sets").watch((list) => {
      sets = list;
      draw();
    });
    context.list("sessions").watch((list) => {
      sessions = list;
      draw();
    });
  }
};
