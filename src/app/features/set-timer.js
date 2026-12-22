// The countdown for a timed set: a ring that empties, Start, Pause, Reset, and a beep when the time is up.
import { element } from "../../core/dom.js";
import { iconButton } from "../../core/icons.js";
import { elapsed, formatTime, pauseClock, readClock, startClock } from "../rules/time.js";

// Phones only let a page make sound if it was set up during a tap, so this is called from Start
let audio;
function unlockSound() {
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  if (Audio) audio ??= new Audio();
  audio?.resume();
}

function alarm() {
  navigator.vibrate?.([400, 200, 400, 200, 400]);
  if (!audio) return;
  audio.resume();
  for (const at of [0, 0.4, 0.8]) {
    const tone = audio.createOscillator();
    tone.frequency.value = 880;
    tone.connect(audio.destination);
    tone.start(audio.currentTime + at);
    tone.stop(audio.currentTime + at + 0.25);
  }
}

// The length of a circle of this radius, which is what the ring is drawn along
const RADIUS = 54;
const AROUND = 2 * Math.PI * RADIUS;

// A circle that shows how much of the time is left. The number is in its middle.
function ring(number) {
  const shape = (tag, attributes) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  };
  const circle = (name) => shape("circle", { class: name, cx: 60, cy: 60, r: RADIUS });
  const left = circle("ring-left");
  left.setAttribute("stroke-dasharray", AROUND);
  const drawing = shape("svg", { viewBox: "0 0 120 120", "aria-hidden": "true" });
  drawing.append(circle("ring-track"), left);
  return {
    node: element("div", { className: "ring" }, drawing, number),
    // "share" of the time still to go, from 1 down to 0
    fill: (share) => left.setAttribute("stroke-dashoffset", String(AROUND * (1 - share)))
  };
}

export function setTimer() {
  let ticking;
  let redraw = () => {};
  const stop = () => {
    clearInterval(ticking);
    ticking = undefined;
  };

  // "clock" is where the countdown stands, "seconds" answers how long it is for, and "save" keeps what the
  // clock changes to. Called again on each redraw.
  function show({ clock, seconds, save }) {
    stop();
    const time = element("p", { className: "timer-time" });
    const status = element("p", { className: "timer-status", role: "status" });
    const controls = element("div", { className: "pair" });
    const dial = ring(time);
    const node = element("div", { className: "timer stack" }, dial.node, status, controls);
    let shown;

    const change = (next) => {
      clock = next;
      save(next);
      draw();
    };

    function draw() {
      const { phase, left } = readClock(clock, seconds(), Date.now());
      // The count before starting is a plain number, so that it is not taken for the time itself
      time.textContent = phase === "lead" ? String(left) : formatTime(left);
      dial.fill(Math.max(0, 1 - elapsed(clock, Date.now()) / (seconds() * 1000)));
      // Ticks only while counting
      if (phase === "lead" || phase === "running") ticking ??= setInterval(draw, 200);
      else stop();
      node.dataset.phase = phase;
      // Stopped early, the set is logged with what was held
      const held = formatTime(Math.floor(elapsed(clock, Date.now()) / 1000));
      if (phase === "paused") status.textContent = `Paused after ${held}`;
      if (phase === shown) return;
      shown = phase;
      if (phase !== "paused") status.textContent = { lead: "Get ready", running: "Go", done: "Time's up" }[phase] ?? "";
      const running = phase === "lead" || phase === "running";
      controls.replaceChildren(
        running
          ? iconButton("stop", "Pause", () => change(pauseClock(clock, Date.now())), { kind: "big" })
          : iconButton("play", phase === "paused" ? "Resume" : "Start", () => {
            unlockSound();
            change(startClock(clock, Date.now()));
          }, { kind: "big" }),
        iconButton("undo", "Reset", () => change(null), { kind: "big" }));
      controls.firstChild.disabled = phase === "done";
      // Only as it runs out, not each time a finished one is drawn again
      if (phase === "done" && clock?.from) {
        clock = { held: seconds() * 1000 };
        save(clock);
        alarm();
      }
    }

    redraw = draw;
    draw();
    return node;
  }

  // "refresh" is for when the length has been changed
  return { show, stop, refresh: () => redraw() };
}
