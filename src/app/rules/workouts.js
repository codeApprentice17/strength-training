// Workouts. A saved workout is a "preset": { id, name, exercises: [{ exercise, sets, reps, repsTo? }] },
// where repsTo is the top of a rep range. A timed exercise has "seconds", with reps to do
// in that time or, as for a plank, without. A finished one is a "session": { id, date, name, started, finished }.
import { formatTime, validTime } from "./time.js";
import { setsOf } from "./training.js";

const count = (value) => Number.isInteger(value) && value > 0;

export function exercisesProblem(exercises) {
  if (!exercises.length) return "Add at least one exercise.";
  const seen = new Set();
  for (const [index, { exercise, sets, reps, repsTo, seconds }] of exercises.entries()) {
    if (!exercise) return `Enter the name of exercise ${index + 1}.`;
    // A time may stand alone; otherwise, or for a range, there have to be reps
    const needsReps = seconds === undefined || reps !== undefined || repsTo !== undefined;
    if (!count(sets) || (needsReps && !count(reps))) return `Enter sets and reps for ${exercise} as whole numbers.`;
    if (seconds !== undefined && !validTime(seconds)) return `For ${exercise}, enter a time of up to an hour.`;
    if (repsTo !== undefined && !(count(repsTo) && repsTo > reps)) return `For ${exercise}, the top of the range must be more than ${reps}.`;
    // Sets are counted by name, so a second entry would count the same sets again
    if (seen.has(exercise.toLowerCase())) return `${exercise} is listed twice.`;
    seen.add(exercise.toLowerCase());
  }
  return "";
}

export const presetProblem = ({ name, exercises }) => (name ? exercisesProblem(exercises) : "Name the workout.");

// The reps to start from: the middle of a range, rounded up
export const targetReps = ({ reps, repsTo }) => (repsTo ? Math.ceil((reps + repsTo) / 2) : reps);

export function describePlan({ sets, reps, repsTo, seconds }) {
  const range = repsTo ? `${reps}–${repsTo}` : reps;
  if (!seconds) return `${sets} × ${range}`;
  return `${sets} × ${reps ? `${range} in ` : ""}${formatTime(seconds)}`;
}

const comparable = (exercises) => JSON.stringify(exercises.map(({ exercise, sets, reps, repsTo, seconds }) => [exercise, sets, reps ?? null, repsTo ?? null, seconds ?? null]));
export const sameExercises = (a, b) => comparable(a) === comparable(b);

// The most recent weight used for an exercise, or undefined
export const lastWeight = (logged, exercise) =>
  setsOf(logged, exercise).sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at)).at(-1)?.weight;

// The sets of one exercise logged in one workout, in the order done
export const sessionSets = (logged, session, exercise) =>
  setsOf(logged, exercise).filter((set) => set.session === session).sort((a, b) => a.at.localeCompare(b.at));

// What was done against what was planned. Time runs to the last set, not to when "Finish" is tapped.
export function summarize({ id, started, exercises }, logged) {
  const done = logged.filter((set) => set.session === id);
  const last = done.map((set) => set.at).sort().at(-1);
  return {
    exercises: exercises.map((planned) => ({ ...planned, done: sessionSets(logged, id, planned.exercise) })),
    count: done.length,
    // Added in hundredths, so that half plates do not drift
    volume: done.reduce((total, { weight = 0, reps = 0 }) => total + Math.round(weight * 100) * reps, 0) / 100,
    minutes: last ? Math.max(1, Math.round((Date.parse(last) - Date.parse(started)) / 60000)) : 0
  };
}
