// A short message that something was done, which goes away by itself. Problems stay on the screen instead.
import { element } from "../../core/dom.js";

let timer;

export function toast(text) {
  // One place for all of them, made before its first message so that screen readers announce it
  let box = document.getElementById("toast");
  if (!box) document.body.append(box = element("div", { id: "toast", role: "status" }));
  box.textContent = text;
  box.classList.add("shown");
  clearTimeout(timer);
  timer = setTimeout(() => box.classList.remove("shown"), 2500);
}
