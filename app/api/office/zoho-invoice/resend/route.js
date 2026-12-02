import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { supabase } from "@/lib/supabaseClient";
import { emailInvoice, cleanEmail } from "@/lib/zoho";
import { ZOHO_ORG_IDS } from "@/lib/constants";

async function requireSession() {
  const cookieStore = await cookies();
  return isValidSession(cookieStore.get(SESSION_COOKIE)?.value);
}

// Re-sends the email for a Zoho invoice that already exists — the invoice
// itself is never changed (no edit, no new invoice, no new number). Called by
// the "Resend invoice email" button on a booking; the person pressing it
// confirms (or corrects) the address first, and `to` wins over the email on
// the booking so a wrong address on file can be fixed without touching Zoho.
export async function POST(request) {
  if (!(await requireSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body?.bookingId) return NextResponse.json({ error: "bookingId is required" }, { status: 400 });

  const { data: booking, error: e1 } = await supabase.from("bookings").select("id, business, email, zoho_invoice_id, zoho_invoice_number").eq("id", body.bookingId).maybeSingle();
  if (e1 || !booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (!booking.zoho_invoice_id) return NextResponse.json({ error: "This booking hasn't been invoiced yet" }, { status: 400 });

  const orgId = ZOHO_ORG_IDS[booking.business];
  if (!orgId) return NextResponse.json({ error: `No Zoho organization configured for "${booking.business}"` }, { status: 400 });

  const to = cleanEmail(body.to || booking.email);
  if (!to) return NextResponse.json({ error: "That doesn't look like a valid email address" }, { status: 400 });

  try {
    await emailInvoice(orgId, booking.zoho_invoice_id, [to]);
    return NextResponse.json({ ok: true, to, invoiceNumber: booking.zoho_invoice_number || null });
  } catch (e) {
    console.error("Zoho invoice resend failed", e);
    const reason = String(e?.message || e).replace(/\s+/g, " ").slice(0, 400);
    return NextResponse.json({ error: `Zoho couldn't send the invoice — ${reason}` }, { status: 500 });
  }
}
