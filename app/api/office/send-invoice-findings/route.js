import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { supabase } from "@/lib/supabaseClient";
import { generateCustomerFindings } from "@/lib/anthropic";
import { downloadInvoicePdf, markInvoiceSent } from "@/lib/zoho";
import { generateCustomerFindingsPdf } from "@/lib/intakePdf";
import { uploadFileAndShare } from "@/lib/googleDrive";
import { ZOHO_ORG_IDS } from "@/lib/constants";

export const maxDuration = 60;

async function requireSession() {
  const cookieStore = await cookies();
  return isValidSession(cookieStore.get(SESSION_COOKIE)?.value);
}

// The SEND step next to IN / DONE / COMP. Two actions, so nothing reaches the
// customer without a person reading it first:
//  - "draft": AI turns the job card's diagnosis findings into a plain-English
//    customer version. Sends nothing.
//  - "send": only runs when the caller says the text was approved ("approved":
//    true); builds the customer findings PDF, puts it and the Zoho invoice PDF
//    on Drive as private share links, records what was sent on the booking and
//    returns the two links for the office to send by WhatsApp (WhatsApp click-
//    to-chat can't attach files, so the PDFs go as links).
export async function POST(request) {
  if (!(await requireSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body?.bookingId) return NextResponse.json({ error: "bookingId is required" }, { status: 400 });

  const { data: booking, error: e1 } = await supabase.from("bookings")
    .select("id, business, customer_name, phone, reg, job_type_id, zoho_invoice_id, zoho_invoice_number")
    .eq("id", body.bookingId).maybeSingle();
  if (e1 || !booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });

  if (body.action === "draft") {
    const { data: card } = await supabase.from("job_cards").select("*").eq("booking_id", booking.id).maybeSingle();
    if (!card?.diagnosis_findings?.trim()) {
      return NextResponse.json({ draft: "", note: "There are no diagnosis findings on this job's card yet — you can write the customer text yourself, or send the invoice without findings." });
    }
    let jobTypeName = null;
    if (booking.job_type_id) {
      const { data: jt } = await supabase.from("job_types").select("name").eq("id", booking.job_type_id).maybeSingle();
      jobTypeName = jt?.name || null;
    }
    try {
      const draft = await generateCustomerFindings({
        vehicleReg: card.reg || booking.reg, vehicleModel: [card.make, card.model].filter(Boolean).join(" "), jobTypeName,
        symptoms: card.symptoms, diagnosisFindings: card.diagnosis_findings, customerName: booking.customer_name,
      });
      return NextResponse.json({ draft });
    } catch (e) {
      console.error("customer findings draft failed", e);
      return NextResponse.json({ error: "Couldn't draft the customer wording — check server logs. You can still type it yourself." }, { status: 500 });
    }
  }

  if (body.action === "send") {
    if (body.approved !== true) return NextResponse.json({ error: "This must be approved before it can be sent" }, { status: 400 });
    if (!booking.zoho_invoice_id) return NextResponse.json({ error: "This booking hasn't been invoiced yet" }, { status: 400 });
    const orgId = ZOHO_ORG_IDS[booking.business];
    if (!orgId) return NextResponse.json({ error: `No Zoho organization configured for "${booking.business}"` }, { status: 400 });
    const to = String(body.to || booking.phone || "").trim();
    if (!to) return NextResponse.json({ error: "There's no phone number to send this to" }, { status: 400 });
    const text = String(body.text || "").trim();
    if (!text) return NextResponse.json({ error: "There's no findings text to send" }, { status: 400 });

    let invoiceUrl, findingsUrl;
    try {
      const invoicePdf = await downloadInvoicePdf(orgId, booking.zoho_invoice_id);
      const { data: card } = await supabase.from("job_cards").select("make, model, mileage_in, mileage_out").eq("booking_id", booking.id).maybeSingle();
      let jobTypeName = null;
      if (booking.job_type_id) {
        const { data: jt } = await supabase.from("job_types").select("name").eq("id", booking.job_type_id).maybeSingle();
        jobTypeName = jt?.name || null;
      }
      const findingsPdf = await generateCustomerFindingsPdf({
        business: booking.business, customerName: booking.customer_name, reg: booking.reg,
        vehicleModel: [card?.make, card?.model].filter(Boolean).join(" "), jobTypeName, text, mileageIn: card?.mileage_in, mileageOut: card?.mileage_out,
      });
      const label = booking.reg || booking.customer_name || "vehicle";
      const [inv, fnd] = await Promise.all([
        uploadFileAndShare({ name: `${label} - invoice${booking.zoho_invoice_number ? ` ${booking.zoho_invoice_number}` : ""}.pdf`, mimeType: "application/pdf", buffer: Buffer.from(invoicePdf) }),
        uploadFileAndShare({ name: `${label} - what we found.pdf`, mimeType: "application/pdf", buffer: Buffer.from(findingsPdf) }),
      ]);
      invoiceUrl = inv.url; findingsUrl = fnd.url;
    } catch (e) {
      console.error("send-invoice-findings failed", e);
      const reason = String(e?.message || e).replace(/\s+/g, " ").slice(0, 300);
      return NextResponse.json({ error: `Couldn't prepare the PDFs — ${reason}` }, { status: 500 });
    }
    try { await markInvoiceSent(orgId, booking.zoho_invoice_id); } catch (e) { console.error("Zoho mark-as-sent failed", e); }
    const sentAt = new Date().toISOString();
    await supabase.from("bookings").update({ findings_sent_at: sentAt, findings_sent_text: text, findings_sent_to: to }).eq("id", booking.id);
    return NextResponse.json({ ok: true, to, invoiceUrl, findingsUrl, sentAt: new Date(sentAt).getTime() });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
