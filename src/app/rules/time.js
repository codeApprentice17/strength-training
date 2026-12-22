// Times for exercises held rather than counted, in whole seconds, and the countdown that runs them.

export const MOST_SECONDS = 3600;
// After Start, to get into position before the time counts
export const LEAD_MS = 5000;

export const validTime = (seconds) => Number.isInteger(seconds) && seconds > 0 && seconds <= MOST_SECONDS;

export const formatTime = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

// "1:30" or "90". NaN for anything else.
export function parseTime(text) {
  const match = /^(?:(\d+):([0-5]\d)|(\d+))$/.exec(text);
  if (!match) return NaN;
  return match[3] ? Number(match[3]) : Number(match[1]) * 60 + Number(match[2]);
}

// A countdown is { held, from? }: the milliseconds counted before, and, while running, the moment
// counting starts again. It is worked out from the clock, so it stays right after the app was away.
export const startClock = (clock, now) => ({ held: clock?.held ?? 0, from: now + LEAD_MS });

export const pauseClock = (clock, now) => ({ held: elapsed(clock, now) });

export const elapsed = (clock, now) => (clock?.held ?? 0) + (clock?.from ? Math.max(0, now - clock.from) : 0);

// What to show for a countdown of "seconds": { phase: "ready" | "lead" | "running" | "paused" | "done", left }
export function readClock(clock, seconds, now) {
  const spent = elapsed(clock, now);
  if (spent >= seconds * 1000) return { phase: "done", left: 0 };
  const left = Math.ceil(seconds - spent / 1000);
  if (clock?.from > now) return { phase: "lead", left: Math.ceil((clock.from - now) / 1000) };
  if (clock?.from) return { phase: "running", left };
  return { phase: spent ? "paused" : "ready", left };
}
