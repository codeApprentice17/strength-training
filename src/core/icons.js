// Buttons with a small drawing beside the words, so that they can be told apart at a glance.
// The words stay, so nothing depends on knowing a symbol or seeing a color.
import { button } from "./dom.js";

const PATHS = {
  check: "M4 12l5 5L20 6",
  play: "M7 4l13 8-13 8z",
  edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  plus: "M12 4v16M4 12h16",
  back: "M19 12H5M11 6l-6 6 6 6",
  undo: "M9 4L4 9l5 5M4 9h10a6 6 0 0 1 0 12H9",
  skip: "M5 5l10 7-10 7zM19 5v14",
  stop: "M6 6h12v12H6z",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  close: "M6 6l12 12M18 6L6 18",
  share: "M12 15V3M7 8l5-5 5 5M5 12v8h14v-8",
  // Tabs, named after their screen
  train: "M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12",
  history: "M12 7v5l4 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  workouts: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  account: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 8 0 0 1 16 0"
};

export const hasIcon = (name) => name in PATHS;

function icon(name) {
  const make = (tag, attributes) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  };
  const drawing = make("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", class: "icon" });
  drawing.append(make("path", { d: PATHS[name] }));
  return drawing;
}

// "kind" is the button's style: "primary big", "success big", "danger", "tile" and so on
export function withIcon(node, name, kind = "") {
  node.className = kind;
  node.prepend(icon(name));
  return node;
}

export const iconButton = (name, text, onClick, { kind, label } = {}) => withIcon(button(text, onClick, label), name, kind);
