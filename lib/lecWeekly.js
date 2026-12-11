import "server-only";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { loadPartsContext, bookingBoms } from "@/lib/bookingParts";

// Jobs list for the engine-parts supplier (Lymm Engine Components): registration,
// make/model and job only, never Ingenium jobs, never customer details or prices.
export const LEC_TO = "roxanne@lymmengineparts.co.uk";
export const LEC_CC = "chris@w4x4.co.uk";

export const addDays = (iso, n) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
export const dowOf = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sun
const fmt = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const todayUK = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });

// Monday following `iso` (always in the future — a Saturday gives +2).
export const nextMonday = (iso) => addDays(iso, ((8 - dowOf(iso)) % 7) || 7);

// Third working day (Mon–Fri) of the month after `iso`'s month. Jobs dated
// later than this are held back and go out in the email on the 1st.
export const monthCutoff = (iso) => {
  const [y, m] = iso.split("-").map(Number);
  let d = `${new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)}`;
  for (let seen = 0; ; d = addDays(d, 1)) {
    if (dowOf(d) !== 0 && dowOf(d) !== 6 && ++seen === 3) return d;
  }
};
export const fmtLec = fmt;

export async function loadNames() {
  const [{ data: jobTypes, error: e2 }, { data: extras, error: e3 }] = await Promise.all([
    supabaseAdmin.from("job_types").select("id, name"),
    supabaseAdmin.from("booking_job_types").select("booking_id, job_type_id"),
  ]);
  if (e2 || e3) throw e2 || e3;
  const name = Object.fromEntries(jobTypes.map((j) => [j.id, j.name]));
  const extraNames = {};
  (extras || []).forEach((x) => { (extraNames[x.booking_id] = extraNames[x.booking_id] || []).push(name[x.job_type_id]); });
  return { name, extraNames };
}

const toJob = (b, name, extraNames) => ({
  date: b.date,
  reg: b.reg || "—",
  vehicle: b.vehicle_model || "—",
  names: [name[b.job_type_id], ...(extraNames[b.id] || [])].filter(Boolean),
});
// Kits we already have on the shelf: the next N matching bookings are held back
// from Roxanne's emails (counters live in lec_holds; a held booking is recorded
// in lec_held_bookings so it is only ever counted once).
async function loadHolds() {
  const [{ data: holds, error: e1 }, { data: held, error: e2 }] = await Promise.all([
    supabaseAdmin.from("lec_holds").select("key, pattern, remaining"),
    supabaseAdmin.from("lec_held_bookings").select("booking_id"),
  ]);
  if (e1 || e2) throw e1 || e2;
  return { holds: (holds || []).map((h) => ({ ...h, re: new RegExp(h.pattern, "i"), left: h.remaining })), held: new Set((held || []).map((h) => h.booking_id)) };
}
// Walks jobs (already in date order) and decides which are held back. Returns
// the ids to drop plus the ones that newly use up a hold (committed only once
// the email has actually gone).
function decideHolds(jobs, { holds, held }) {
  const dropped = new Set();
  const newHolds = [];
  for (const j of jobs) {
    if (held.has(j.id)) { dropped.add(j.id); continue; }
    const h = holds.find((x) => x.left > 0 && j.names.some((n) => x.re.test(n)));
    if (h) { h.left -= 1; dropped.add(j.id); newHolds.push({ bookingId: j.id, key: h.key }); }
  }
  return { dropped, newHolds };
}
export async function commitLecHolds(newHolds) {
  if (!newHolds?.length) return;
  const { error } = await supabaseAdmin.from("lec_held_bookings").upsert(newHolds.map((h) => ({ booking_id: h.bookingId, hold_key: h.key })), { onConflict: "booking_id" });
  if (error) throw error;
  const perKey = {};
  newHolds.forEach((h) => { perKey[h.key] = (perKey[h.key] || 0) + 1; });
  for (const [key, n] of Object.entries(perKey)) {
    const { data: row } = await supabaseAdmin.from("lec_holds").select("remaining").eq("key", key).maybeSingle();
    if (row) await supabaseAdmin.from("lec_holds").update({ remaining: Math.max(0, row.remaining - n) }).eq("key", key);
  }
}

// A chain / timing belt / wet belt KIT (e.g. "Ford 1.0 Belt Kit", "Pure Tech Wet Belt Kit", "Timing Chain Kit DIGT 1.2 Petrol").
const isKitPart = (name) => /\bkit\b/i.test(name || "") && /chain|belt/i.test(name || "");
// Turbo jobs go to GP Turbochargers (lib/gpTurbo.js), never to Roxanne. The
// engine rebuilds that merely mention a turbo in their name are still rebuilds.
export const isTurboName = (n) => /turbo/i.test(n || "") && !/rebuild/i.test(n || "");
// A job with the turbo part taken out; null when nothing but turbo was on it.
const withoutTurbo = (j) => {
  if (!j.names.some(isTurboName)) return j;
  const names = j.names.filter((n) => !isTurboName(n));
  return names.length ? { ...j, names } : null;
};
const isIngenium = (j) => j.names.some((n) => /ingenium/i.test(n));
// Engine rebuilds are specific, one-off jobs: they stay off Roxanne's Saturday
// list and never trigger an extra-job email — Chris sorts those parts himself.
const HELD_BACK = /rebuild/i;
const isHeldBack = (j) => j.names.some((n) => HELD_BACK.test(n));

// Saturday email (mode "weekly"): the two full weeks starting the coming
// Monday, but only up to the third working day of next month — anything after
// that is held back for the email on the 1st (mode "first"), which covers the
// next two weeks from the 1st.
export async function buildLecWeeklyJobs({ mode = "weekly", today = todayUK() } = {}) {
  const first = mode === "first";
  const start = first ? today : nextMonday(today);
  const weekTwo = addDays(start, 7);
  const fullEnd = addDays(start, 13);
  const cutoff = monthCutoff(today);
  const capped = !first && cutoff < fullEnd;
  const end = capped ? cutoff : fullEnd;
  const { data: bookings, error } = end < start ? { data: [], error: null } : await supabaseAdmin
    .from("bookings")
    .select("id, date, reg, vehicle_model, job_type_id, provisional, customer_cancelled, workshop_completed, completed")
    .gte("date", start).lte("date", end).eq("customer_cancelled", false).order("date");
  if (error) throw error;
  const { name, extraNames } = await loadNames();
  const candidates = bookings
    .filter((b) => !b.provisional && !b.completed && !b.workshop_completed)
    .map((b) => ({ id: b.id, ...toJob(b, name, extraNames) }))
    .map(withoutTurbo)
    .filter((j) => j && !isIngenium(j) && !isHeldBack(j));
  const { dropped, newHolds } = decideHolds(candidates, await loadHolds());
  const jobs = candidates
    .filter((j) => !dropped.has(j.id))
    .map((j) => ({ date: j.date, reg: j.reg, vehicle: j.vehicle, job: j.names.join(" + ") || "Job not set" }));
  const weeks = first
    ? [
        { title: `${fmt(start)} – ${fmt(addDays(start, 6))}`, jobs: jobs.filter((j) => j.date < weekTwo) },
        { title: `${fmt(weekTwo)} – ${fmt(fullEnd)}`, jobs: jobs.filter((j) => j.date >= weekTwo) },
      ]
    : [
        { title: `Week commencing Monday ${fmt(start)}`, jobs: jobs.filter((j) => j.date < weekTwo) },
        ...(end >= weekTwo ? [{ title: `Week commencing Monday ${fmt(weekTwo)}`, jobs: jobs.filter((j) => j.date >= weekTwo) }] : []),
      ];
  return { newHolds, weeks, total: jobs.length, first, heldFrom: capped ? addDays(end, 1) : null, upTo: capped ? end : null };
}

// The Saturday list that hasn't gone yet: today if it's Saturday before the
// 08:00 UTC run, otherwise the coming Saturday.
export function nextSaturdayRun(today = todayUK(), now = new Date()) {
  const dow = dowOf(today);
  if (dow === 6 && now.getUTCHours() < 8) return today;
  return addDays(today, (6 - dow + 7) % 7 || 7);
}

// Extra-job email rule: Roxanne only gets an extra email when the new booking
// lands in the present week or on the Monday straight after it. Anything later
// is picked up by the next Saturday email, so it waits for that. On Saturday
// (after the list has gone) and Sunday the "present week" is the coming week,
// since that weekend's list is already with her.
export function needsInstantEmail(date, today = todayUK(), now = new Date()) {
  if (!date || date < today) return false;
  return date <= nextMonday(nextSaturdayRun(today, now));
}

// One booking, for the instant "another job booked" email — only when it lands
// in the present week or the Monday after (see needsInstantEmail), and it isn't
// Ingenium, an engine rebuild or a provisional hold. Includes the parts the job
// needs so Roxanne can line them up.
export async function lecJobForBooking(bookingId) {
  const { data: b, error } = await supabaseAdmin
    .from("bookings")
    .select("id, date, reg, vehicle_model, job_type_id, provisional, customer_cancelled, workshop_completed, completed")
    .eq("id", bookingId).maybeSingle();
  if (error) throw error;
  if (!b || b.provisional || b.customer_cancelled || b.completed) return null;
  const today = todayUK();
  if (!needsInstantEmail(b.date, today)) return null;
  const { name, extraNames } = await loadNames();
  const j = withoutTurbo(toJob(b, name, extraNames));
  if (!j || isIngenium(j) || isHeldBack(j)) return null;
  // Kit already on the shelf? Then no email — and use up one of the holds.
  const { dropped, newHolds } = decideHolds([{ id: b.id, ...j }], await loadHolds());
  if (dropped.has(b.id)) { await commitLecHolds(newHolds); return null; }
  const bom = (await bookingBoms([b], await loadPartsContext())).get(b.id);
  return {
    reg: j.reg, vehicle: j.vehicle, job: j.names.join(" + ") || "Job not set",
    date: b.date,
    when: b.date < nextMonday(today) ? "this week"
      : b.date === nextMonday(today) && dowOf(today) >= 1 && dowOf(today) <= 5 ? "Monday"
      : b.date < addDays(nextMonday(today), 7) ? "next week" : "Monday week",
    // Roxanne only needs the timing chain / belt / wet belt kit — not the oil, filters or other bits.
    parts: (bom?.lines || []).filter((l) => isKitPart(l.name)).map((l) => ({ name: l.name, partNumber: l.partNumber, qty: l.qty, unit: l.unit })),
  };
}
