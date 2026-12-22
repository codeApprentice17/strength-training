// Two boxes, minutes and seconds, for typing a time.
import { element } from "../../core/dom.js";

export function timeFields(seconds, legend = "Time (optional)") {
  const box = (kind, value) => element("input", { className: `row-${kind}`, type: "number", inputMode: "numeric", min: "0", step: "1", value: String(value) });
  const minutes = box("minutes", seconds ? Math.floor(seconds / 60) : "");
  const rest = box("seconds", seconds ? seconds % 60 : "");
  return element("fieldset", { className: "time" },
    element("legend", {}, legend),
    element("div", { className: "pair" },
      element("label", {}, "Minutes", minutes),
      element("label", {}, "Seconds", rest)));
}

// The time typed within "node", in seconds: undefined if both boxes are empty, NaN if they make no time
export function readTime(node) {
  const boxes = ["minutes", "seconds"].map((kind) => node.querySelector(`.row-${kind}`));
  if (boxes.every((box) => box.value === "" && !box.validity.badInput)) return undefined;
  const [minutes, seconds] = boxes.map((box) => (box.validity.badInput ? NaN : Number(box.value)));
  return minutes * 60 + seconds || NaN;
}
