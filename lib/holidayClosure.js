// Days the workshop is shut and can't be booked (inclusive). Shared by the
// public booking form and /api/public/book so both agree.
// Christmas 2026: closed 24 Dec – 1 Jan, first bookable day Mon 4 Jan 2027.
export const CLOSED_RANGES = [
  { start: "2026-12-24", end: "2027-01-03", label: "Closed", reopens: "2027-01-04" },
];

export const closureFor = (iso) => (iso ? CLOSED_RANGES.find((r) => iso >= r.start && iso <= r.end) || null : null);
export const isClosedDay = (iso) => !!closureFor(iso);
export const CLOSED_MESSAGE = "We're closed 24 December to 3 January. The first day we can book is Monday 4 January.";

// Days only emergency appointments can be requested (inclusive) — the
// standard and "something else" paths can't pick them.
export const EMERGENCY_ONLY_RANGES = [
  { start: "2026-12-19", end: "2026-12-23" },
];
export const isEmergencyOnlyDay = (iso) => !!iso && EMERGENCY_ONLY_RANGES.some((r) => iso >= r.start && iso <= r.end);
export const EMERGENCY_ONLY_MESSAGE = "19 to 23 December is for emergency appointments only.";

// Notice at the top of the public booking form over the Christmas closure.
// Shown up to and including this date, then it goes by itself.
export const HOLIDAY_NOTICE_UNTIL = "2027-01-03";
