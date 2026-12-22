// Workouts put out as a link, "#share=<id>", with a copy kept in the database under that id. Only names,
// sets and reps go in: nothing about what was lifted. Anyone can write such a copy, so all of it is checked.
import { presetProblem, sameExercises } from "./workouts.js";

export const MOST_WORKOUTS = 100;
const MOST_EXERCISES = 50;

// Base64 of text in any language
const pack = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unpack = (code) => new TextDecoder("utf-8", { fatal: true })
  .decode(Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0)));

export const encodeWorkouts = (workouts) => pack(JSON.stringify(workouts.map(({ name, exercises }) =>
  [name, exercises.map(({ exercise, sets, reps, repsTo, seconds }) =>
    seconds ? [exercise, sets, reps ?? null, repsTo ?? null, seconds] : [exercise, sets, reps, ...(repsTo ? [repsTo] : [])])])));

const text = (value, most) => typeof value === "string" && value.trim() && value.length <= most;

// The workouts in the code, or null if any part of it is not as it should be
export function decodeWorkouts(code) {
  try {
    const list = JSON.parse(unpack(code));
    if (!list.length || list.length > MOST_WORKOUTS) return null;
    const workouts = list.map(([name, exercises]) => ({
      name,
      exercises: exercises.map(([exercise, sets, reps, repsTo, seconds]) => ({
        exercise, sets, ...(reps !== null && { reps }), ...(repsTo !== undefined && repsTo !== null && { repsTo }),
        ...(seconds !== undefined && { seconds })
      }))
    }));
    const sound = workouts.every((workout) => text(workout.name, 60) && workout.exercises.length <= MOST_EXERCISES &&
      workout.exercises.every((one) => text(one.exercise, 100) && one.sets <= 50 && !(one.reps > 1000) && !(one.repsTo > 1000)) &&
      !presetProblem(workout));
    return sound ? workouts : null;
  } catch {
    return null;
  }
}

export const isShareId = (id) => /^[0-9a-f]{32}$/.test(id);

// The id in something pasted: a whole link, perhaps with words around it, or the id on its own
export const linkedId = (pasted) => /(?:#share=|^)([0-9a-f]{32})(?![0-9a-f])/.exec(pasted.trim())?.[1] ?? null;

export const alreadyHave = (mine, shared) =>
  mine.some((one) => one.name === shared.name && sameExercises(one.exercises, shared.exercises));

// A name not yet in use, so that a shared workout sits beside one of the same name
export function freeName(taken, name) {
  const used = new Set(taken.map((one) => one.toLowerCase()));
  let free = name;
  for (let n = 2; used.has(free.toLowerCase()); n++) free = `${name} ${n}`;
  return free;
}
