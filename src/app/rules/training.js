// Training rules. A saved set is { id, date, exercise, weight?, reps, at }, with weight in pounds. A timed
// set has "seconds" too, or, as for a plank, instead of reps.
// Business rules take what they need as arguments and touch no page or database, so they test easily.
import { formatTime, validTime } from "./time.js";

// The calendar day where the person is, not in UTC, so an evening workout stays on its own day
export const dayOf = (moment) =>
  [moment.getFullYear(), moment.getMonth() + 1, moment.getDate()].map((part) => String(part).padStart(2, "0")).join("-");

export function setProblem({ exercise, weight, reps, seconds }) {
  if (!exercise) return "Enter the exercise.";
  if (weight !== undefined && !(Number.isFinite(weight) && weight >= 0)) return "Enter the weight as a number, or leave it blank.";
  if ((seconds === undefined || reps !== undefined) && !(Number.isInteger(reps) && reps > 0)) return "Enter the reps as a whole number.";
  if (seconds !== undefined && !validTime(seconds)) return "Enter a time of up to an hour.";
  return "";
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const inOrder = (sets) => [...sets].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));

// Each name once, the most recently used first
export function exerciseNames(sets) {
  const names = new Map();
  for (const { exercise } of inOrder(sets).reverse()) {
    if (!names.has(exercise.toLowerCase())) names.set(exercise.toLowerCase(), exercise);
  }
  return [...names.values()];
}

// Every exercise to suggest: those logged, then those only planned in a preset so far
export function knownNames(sets, presets) {
  const names = exerciseNames(sets);
  for (const { exercise } of presets.flatMap((preset) => preset.exercises)) {
    if (!names.some((name) => same(name, exercise))) names.push(exercise);
  }
  return names;
}

// The spelling already in use, so that "bench press" joins "Bench press"
export const knownName = (names, typed) => names.find((name) => same(name, typed)) ?? typed;

export const setsOf = (sets, exercise) => sets.filter((set) => same(set.exercise, exercise));

// Newest day first. Within a day, exercises and their sets are in the order they were done.
export function byDay(sets) {
  const days = new Map();
  for (const set of inOrder(sets)) {
    if (!days.has(set.date)) days.set(set.date, new Map());
    const exercises = days.get(set.date);
    const key = set.exercise.toLowerCase();
    if (!exercises.has(key)) exercises.set(key, { name: set.exercise, sets: [] });
    exercises.get(key).sets.push(set);
  }
  return [...days].reverse().map(([date, exercises]) => ({ date, exercises: [...exercises.values()] }));
}

// The sets of this exercise on the latest day before today, or null
export const lastTime = (sets, exercise, today) =>
  byDay(setsOf(sets, exercise).filter((set) => set.date < today))[0] ?? null;

// The most weight, then the most reps at it
export const heaviest = (sets) =>
  [...sets].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0) || (b.reps ?? 0) - (a.reps ?? 0) ||
    (b.seconds ?? 0) - (a.seconds ?? 0))[0] ?? null;

export function describeSet({ weight, reps, seconds }) {
  const time = seconds ? formatTime(seconds) : "";
  const done = reps && time ? `${reps} in ${time}` : reps || time;
  if (weight !== undefined) return `${weight} lb × ${done}`;
  if (!reps) return time;
  return `${reps} ${reps === 1 ? "rep" : "reps"}${time ? ` in ${time}` : ""}`;
}

// Each workout done, newest first. A set belongs to the workout it was logged in; sets logged
// outside one are "Freeform". Imported history names its workout on each set.
export function byWorkout(sets, sessions) {
  const groups = new Map();
  for (const set of inOrder(sets)) {
    const key = set.session ?? `${set.date}|${(set.workout ?? "").toLowerCase()}`;
    if (!groups.has(key)) {
      const session = sessions.find(({ id }) => id === set.session);
      // A workout still under way has no saved session yet
      const name = session?.name ?? set.workout ?? (set.session ? "Unfinished workout" : "Freeform");
      groups.set(key, { key, name, date: set.date, sets: [] });
    }
    groups.get(key).sets.push(set);
  }
  return [...groups.values()].reverse()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(({ sets: done, ...group }) => ({ ...group, sets: done, count: done.length, exercises: byDay(done)[0].exercises }));
}

// Sets of the same weight and reps are counted together, in the order each was first done
export function countSets(sets) {
  const counts = new Map();
  for (const set of sets) {
    const lifted = describeSet(set);
    counts.set(lifted, (counts.get(lifted) ?? 0) + 1);
  }
  return [...counts].map(([lifted, count]) => `${count} ${count === 1 ? "set" : "sets"} · ${lifted}`);
}

export function describeDay(date) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}
