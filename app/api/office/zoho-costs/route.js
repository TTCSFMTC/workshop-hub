import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { profitAndLoss, reportsConnected } from "@/lib/zoho";
import { ZOHO_ORG_IDS } from "@/lib/constants";

export const maxDuration = 60;

// One month's costs as Zoho Books has them (accrual basis, ex VAT), summed
// across both companies, for the Profit & Loss. Held for 5 minutes so that
// switching tabs doesn't hit Zoho every time.
const cache = new Map();

export async function GET(request) {
  const cookieStore = await cookies();
  if (!isValidSession(cookieStore.get(SESSION_COOKIE)?.value)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const month = new URL(request.url).searchParams.get("month") || "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Bad month" }, { status: 400 });
  if (!reportsConnected()) return NextResponse.json({ connected: false });

  const hit = cache.get(month);
  if (hit && Date.now() - hit.at < 5 * 60_000) return NextResponse.json(hit.body);

  try {
    const [y, m] = month.split("-").map(Number);
    const from = `${month}-01`;
    const to = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
    const costs = new Map();
    let sales = 0;
    for (const orgId of Object.values(ZOHO_ORG_IDS)) {
      const report = await profitAndLoss(orgId, from, to);
      sales += report.sales;
      for (const [name, total] of report.costs) costs.set(name, (costs.get(name) || 0) + total);
    }
    const body = {
      connected: true,
      sales: Math.round(sales * 100) / 100,
      accounts: [...costs].map(([name, total]) => ({ name, total: Math.round(total * 100) / 100 })),
      fetchedAt: new Date().toISOString(),
    };
    cache.set(month, { at: Date.now(), body });
    return NextResponse.json(body);
  } catch (e) {
    console.error("Zoho profit and loss read failed", e);
    return NextResponse.json({ error: "Couldn't read costs from Zoho — check server logs" }, { status: 500 });
  }
}
