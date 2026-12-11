import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { sendGpTurboRequest } from "@/lib/gpTurbo";

// Office presses "Send to GP Turbochargers" on a booking with a turbo job.
export async function POST(request) {
  const store = await cookies();
  if (!isValidSession(store.get(SESSION_COOKIE)?.value)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body?.bookingId) return NextResponse.json({ error: "bookingId required" }, { status: 400 });
  try {
    const r = await sendGpTurboRequest(body.bookingId);
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  } catch (e) {
    console.error("gp turbo email failed", e);
    return NextResponse.json({ error: "Failed to send" }, { status: 500 });
  }
}
