import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { supabase } from "@/lib/supabaseClient";
import { listInvoices } from "@/lib/zoho";
import { ZOHO_ORG_IDS } from "@/lib/constants";

export const maxDuration = 60;

// Reads every invoice back from Zoho and records its current total on the
// booking, so an invoice edited, nilled or voided in Zoho shows in the Hub.
// The Hub calls this when the office screen opens and every 10 minutes after.
let lastRun = 0;

export async function POST() {
  const cookieStore = await cookies();
  if (!isValidSession(cookieStore.get(SESSION_COOKIE)?.value)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (Date.now() - lastRun < 60_000) return NextResponse.json({ ok: true, skipped: true });
  lastRun = Date.now();

  try {
    let updated = 0;
    for (const [business, orgId] of Object.entries(ZOHO_ORG_IDS)) {
      const { data: rows, error } = await supabase.from("bookings")
        .select("id, zoho_invoice_id, invoice_total, invoice_status")
        .eq("business", business).not("zoho_invoice_id", "is", null);
      if (error) throw new Error(error.message);
      if (!rows?.length) continue;
      const invoices = new Map((await listInvoices(orgId)).map((i) => [i.invoice_id, i]));
      for (const row of rows) {
        const inv = invoices.get(row.zoho_invoice_id);
        if (!inv) continue; // not found in Zoho — leave the booking as it is
        const total = inv.status === "void" ? 0 : Number(inv.total);
        if (row.invoice_total !== null && Number(row.invoice_total) === total && row.invoice_status === inv.status) continue;
        const { error: e } = await supabase.from("bookings")
          .update({ invoice_total: total, invoice_status: inv.status, invoice_synced_at: new Date().toISOString() })
          .eq("id", row.id);
        if (e) throw new Error(e.message);
        updated += 1;
      }
    }
    return NextResponse.json({ ok: true, updated });
  } catch (e) {
    lastRun = 0;
    console.error("Zoho invoice sync failed", e);
    return NextResponse.json({ error: "Couldn't read invoices back from Zoho — check server logs" }, { status: 500 });
  }
}
