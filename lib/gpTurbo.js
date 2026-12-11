import "server-only";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { loadNames, isTurboName, todayUK, LEC_CC } from "@/lib/lecWeekly";
import { sendGpTurboEmail } from "@/lib/resend";

// Turbo supplier: GP Turbochargers Ltd (Sandra). Turbo jobs are kept off the
// Lymm Engine Components lists. GP are only emailed when the office presses
// "Send to GP Turbochargers" on the calendar (an old turbo has to go back, so
// it is never automatic). Reg, make/model and date only — no customer details.
export const GP_TO = "gary@gptesting.co.uk";
export const GP_CC = LEC_CC;

// Sends the request for ONE booking and records the date it was asked for.
export async function sendGpTurboRequest(bookingId) {
  const { data: b, error } = await supabaseAdmin
    .from("bookings")
    .select("id, date, reg, vehicle_model, job_type_id, provisional, customer_cancelled, workshop_completed, completed, turbo_requested_date")
    .eq("id", bookingId).maybeSingle();
  if (error) throw error;
  if (!b) return { ok: false, error: "Booking not found" };
  if (b.provisional || b.customer_cancelled || b.completed || b.workshop_completed) return { ok: false, error: "This booking isn't live any more" };
  if (!b.date || b.date < todayUK()) return { ok: false, error: "This booking's date has passed" };
  const { name, extraNames } = await loadNames();
  const turbos = [name[b.job_type_id], ...(extraNames[b.id] || [])].filter((n) => n && isTurboName(n));
  if (!turbos.length) return { ok: false, error: "No turbo job on this booking" };
  await sendGpTurboEmail({
    to: GP_TO, cc: GP_CC,
    job: { reg: b.reg || "—", vehicle: b.vehicle_model || "—", date: b.date, turbo: turbos.join(" + ") },
    changed: !!b.turbo_requested_date && b.turbo_requested_date !== b.date,
  });
  const { error: uerr } = await supabaseAdmin.from("bookings").update({ turbo_requested_date: b.date }).eq("id", b.id);
  if (uerr) console.error("gp turbo: couldn't record the request", b.id, uerr);
  return { ok: true, to: GP_TO };
}
