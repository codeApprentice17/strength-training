// Reading past training from a CSV file, one row for each exercise, weight and reps.
import { parseTime, validTime } from "./time.js";
import { describeDay, knownName } from "./training.js";

const COLUMNS = ["date", "workout", "exercise", "weight", "reps", "sets", "time"];
const REQUIRED = ["date", "exercise"];
// Saving far more than this at once would stall a phone
export const MOST_SETS = 2000;

export const TEMPLATE = [
  COLUMNS.join(","),
  "2026-01-05,Upper Body,Bench press,135,8,3,",
  "2026-01-05,Upper Body,Pull-up,,10,2,",
  "2026-01-07,,Squat,185,5,1,",
  "2026-01-07,,Plank,,,3,1:00"
].join("\r\n") + "\r\n";

// Rows of cells. Quoted cells may hold commas, line breaks and doubled quotes.
export function parseCsv(text) {
  const rows = [[""]];
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    const row = rows.at(-1);
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char;
      else if (source[i + 1] === '"') row[row.length - 1] += source[++i];
      else quoted = false;
    } else if (char === '"' && row.at(-1) === "") quoted = true;
    else if (char === ",") row.push("");
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      rows.push([""]);
    } else row[row.length - 1] += char;
  }
  return rows;
}

// "2026-01-05", or "1/5/2026" as spreadsheets like to rewrite it. Null unless it is a real day.
export function readDate(text) {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!iso && !us) return null;
  const [year, month, day] = (iso ? [iso[1], iso[2], iso[3]] : [us[3], us[1], us[2]]).map(Number);
  const real = new Date(Date.UTC(year, month - 1, day));
  if (year < 1970 || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) return null;
  return real.toISOString().slice(0, 10);
}

const whole = (text, most) => (/^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= most ? Number(text) : null);

// { sets, errors }. Nothing is to be imported while there are errors.
export function readHistory(text, { today, names = [] }) {
  const [header, ...rows] = parseCsv(text);
  const columns = header.map((cell) => cell.trim().toLowerCase());
  const missing = REQUIRED.filter((column) => !columns.includes(column));
  if (!columns.includes("reps") && !columns.includes("time")) missing.push("reps");
  if (missing.length) return { sets: [], errors: [`The first line must name the columns. Missing: ${missing.join(", ")}.`] };
  // An unexpected column, such as "weight (kg)", would otherwise be left out without a word
  const unknown = columns.filter((column, index) => column && (!COLUMNS.includes(column) || columns.indexOf(column) !== index));
  if (unknown.length) return { sets: [], errors: [`Unexpected column: ${unknown.join(", ")}. Use only ${COLUMNS.join(", ")}.`] };

  const sets = [];
  const errors = [];
  const seen = new Map();
  const spelled = [...names];
  rows.forEach((row, index) => {
    if (row.every((cell) => !cell.trim())) return;
    const line = index + 2;
    const cell = (column) => (row[columns.indexOf(column)] ?? "").trim();
    const wrong = [];
    const date = readDate(cell("date"));
    if (!date) wrong.push("date must look like 2026-01-31 or 1/31/2026");
    else if (date > today) wrong.push("date is in the future");
    const typed = cell("exercise");
    if (!typed || typed.length > 100) wrong.push("exercise needs a name of up to 100 characters");
    const workout = cell("workout");
    if (workout.length > 60) wrong.push("workout name is over 60 characters");
    const weight = cell("weight") === "" ? undefined : Number(cell("weight"));
    if (weight !== undefined && !(/^\d+(\.\d+)?$/.test(cell("weight")) && weight <= 2000)) wrong.push("weight must be a number of pounds up to 2000, or empty");
    const seconds = cell("time") === "" ? undefined : parseTime(cell("time"));
    // Reps may be left empty only where there is a time
    const counted = seconds === undefined || cell("reps") !== "";
    const reps = counted ? whole(cell("reps"), 1000) : undefined;
    if (counted && !reps) wrong.push("reps must be a whole number from 1 to 1000");
    if (seconds !== undefined && !validTime(seconds)) wrong.push("time must look like 1:30 or 90, up to an hour");
    const count = cell("sets") === "" ? 1 : whole(cell("sets"), 50);
    if (!count) wrong.push("sets must be a whole number from 1 to 50, or empty");
    if (row.slice(columns.length).some((extra) => extra.trim())) wrong.push("has more values than there are columns");
    if (wrong.length) return errors.push(`Line ${line}: ${wrong.join("; ")}.`);

    const exercise = knownName(spelled, typed);
    if (!spelled.includes(exercise)) spelled.push(exercise);
    for (let n = 0; n < count && sets.length <= MOST_SETS; n++) {
      // The id comes from what the set is, so that importing the same file again adds nothing
      const what = [date, workout.toLowerCase(), exercise.toLowerCase(), weight ?? "", [reps, seconds && `${seconds}s`].filter(Boolean).join("/")].join("|");
      seen.set(what, (seen.get(what) ?? 0) + 1);
      sets.push({
        id: `csv-${encodeURIComponent(`${what}|${seen.get(what)}`)}`,
        date,
        exercise,
        ...(weight !== undefined && { weight }),
        ...(reps && { reps }),
        ...(seconds && { seconds }),
        ...(workout && { workout }),
        // The time of day is not known; this only keeps the file's order
        at: new Date(Date.parse(`${date}T12:00:00Z`) + sets.length).toISOString()
      });
    }
  });
  if (sets.length > MOST_SETS) errors.push(`The file has more than ${MOST_SETS} sets. Split it into smaller files.`);
  if (!sets.length && !errors.length) errors.push("The file has no rows to import.");
  return { sets: errors.length ? [] : sets, errors };
}

export function describeImport(sets) {
  const dates = sets.map((set) => set.date).sort();
  const days = new Set(dates).size;
  const range = dates[0] === dates.at(-1) ? describeDay(dates[0]) : `${describeDay(dates[0])} to ${describeDay(dates.at(-1))}`;
  return `${sets.length} ${sets.length === 1 ? "set" : "sets"} over ${days} ${days === 1 ? "day" : "days"}, ${range}`;
}
