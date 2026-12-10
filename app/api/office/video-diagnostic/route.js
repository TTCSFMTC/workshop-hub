import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { generateVideoDiagnostic } from "@/lib/anthropic";

export const maxDuration = 60;

async function requireSession() {
  const cookieStore = await cookies();
  return isValidSession(cookieStore.get(SESSION_COOKIE)?.value);
}

// Backs the workshop job card's "Diagnose from video" button. The browser has
// already pulled still frames out of the video and transcribed its audio; this
// just asks Claude to turn them into a draft diagnostic for the technician.
export async function POST(request) {
  if (!(await requireSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const frames = Array.isArray(body?.frames) ? body.frames : [];
  if (frames.length === 0 || frames.length > 14) return NextResponse.json({ error: "Between 1 and 14 frames are required" }, { status: 400 });
  if (frames.some((f) => typeof f?.data !== "string" || typeof f?.label !== "string")) return NextResponse.json({ error: "Bad frame data" }, { status: 400 });
  if (frames.reduce((n, f) => n + f.data.length, 0) > 3_800_000) return NextResponse.json({ error: "Frames are too large — try a shorter video" }, { status: 413 });

  try {
    const diagnostic = await generateVideoDiagnostic({
      vehicleReg: body.vehicleReg, vehicleModel: body.vehicleModel, jobTypeName: body.jobTypeName,
      symptoms: body.symptoms, existingFindings: body.existingFindings, transcript: body.transcript, frames,
    });
    return NextResponse.json({ diagnostic });
  } catch (e) {
    console.error("video diagnostic failed", e);
    return NextResponse.json({ error: "Failed to read the video — check server logs" }, { status: 500 });
  }
}
