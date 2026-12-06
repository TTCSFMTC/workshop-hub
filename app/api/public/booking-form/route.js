import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { BUSINESSES, HEARD_FROM_OPTIONS } from "@/lib/constants";
import { sendBookingRequestNotification } from "@/lib/resend";

// The form behind the "Send booking form" WhatsApp link (/book/confirm).
// Every field is required and the terms must be agreed — nothing reaches
// office without both. Lands in Booking Requests like any online request,
// with the time they agreed to the terms saved.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  const name = str(body.name), phone = str(body.phone), email = str(body.email), address = str(body.address);
  const reg = str(body.reg).toUpperCase(), model = str(body.model), mileage = str(body.mileage), symptoms = str(body.symptoms);
  const date = str(body.date), business = BUSINESSES.includes(body.business) ? body.business : null;
  const nonRunner = body.nonRunner === "yes" ? true : body.nonRunner === "no" ? false : null;
  const heardFrom = HEARD_FROM_OPTIONS.includes(body.heardFrom) ? body.heardFrom : null;

  if (!name || !phone || !email || !address || !reg || !model || !mileage || !symptoms || nonRunner === null || !heardFrom) {
    return NextResponse.json({ error: "Please fill in every box marked *." }, { status: 400 });
  }
  if (!email.includes("@")) return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  if (body.termsAccepted !== true) {
    return NextResponse.json({ error: "Please tick to confirm you agree to our terms and conditions." }, { status: 400 });
  }
  if (!business || !DATE_RE.test(date) || Number.isNaN(new Date(date).getTime())) {
    return NextResponse.json({ error: "This link isn't complete — please ask us to send it again." }, { status: 400 });
  }

  let jobName = "";
  if (str(body.jobTypeId)) {
    const { data } = await supabaseAdmin.from("job_types").select("name").eq("id", str(body.jobTypeId)).maybeSingle();
    jobName = data?.name || "";
  }
  const requirements = [jobName || "Booked by phone"];
  const notes = [`Vehicle: ${model}`, `Mileage: ${mileage}`, symptoms].join("\n");
  const officeFlags = "Day agreed by phone — customer completed the WhatsApp booking form";

  try {
    const row = {
      name, address, phone, email, reg, business, date, requirements, is_non_runner: nonRunner, symptoms: notes,
      terms_accepted_at: new Date().toISOString(), heard_from: heardFrom,
      transport_type: "none", estimated_days: null, transport_status: "not_required",
    };
    let { error } = await supabaseAdmin.from("booking_requests").insert({ ...row, is_ingenium: false, office_flags: officeFlags });
    if (error && /is_ingenium|office_flags/.test(`${error.message} ${error.details || ""}`)) {
      ({ error } = await supabaseAdmin.from("booking_requests").insert(row));
    }
    if (error) throw error;
    try {
      await sendBookingRequestNotification({
        name, business, phone, email, reg, date, requirements, needsReview: true, isNonRunner: nonRunner, symptoms: notes, officeFlags,
      });
    } catch (e) {
      console.error("booking form email failed", e);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("booking form submit failed", e);
    return NextResponse.json({ error: "Something went wrong — please try again." }, { status: 500 });
  }
}
