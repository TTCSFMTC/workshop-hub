import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { transcribeAudio } from "@/lib/openai";

export const maxDuration = 60;

async function requireSession() {
  const cookieStore = await cookies();
  return isValidSession(cookieStore.get(SESSION_COOKIE)?.value);
}

// One short WAV chunk (the browser splits a video's audio into ~90s pieces to
// stay under the request size limit) -> text. Silence comes back as "".
export async function POST(request) {
  if (!(await requireSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "Speech-to-text isn't set up (OPENAI_API_KEY missing)" }, { status: 503 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("audio");
  if (!file || typeof file === "string") return NextResponse.json({ error: "audio is required" }, { status: 400 });
  if (file.size > 4_000_000) return NextResponse.json({ error: "Audio chunk too large" }, { status: 413 });

  try {
    const text = await transcribeAudio({ buffer: Buffer.from(await file.arrayBuffer()), mimeType: "audio/wav", filename: "chunk.wav" });
    return NextResponse.json({ text });
  } catch (e) {
    if (/empty transcript/i.test(e.message || "")) return NextResponse.json({ text: "" });
    console.error("transcribe-audio failed", e);
    return NextResponse.json({ error: "Failed to transcribe the audio" }, { status: 500 });
  }
}
