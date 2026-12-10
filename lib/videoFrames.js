// Browser-side helpers for "Diagnose from video": everything runs on the
// device that picked the file (iPhone Safari included), so a big iPhone video
// never has to be uploaded anywhere. Frames come out as small JPEGs, the
// audio comes out as short 16 kHz mono WAV chunks ready for speech-to-text.

export const MAX_VIDEO_SECONDS = 600;
export const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

const waitFor = (target, okEvent, ms, what) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => { cleanup(); reject(new Error(what)); }, ms);
    const ok = () => { cleanup(); resolve(); };
    const bad = () => { cleanup(); reject(new Error("This device can't play that video format")); };
    const cleanup = () => { clearTimeout(t); target.removeEventListener(okEvent, ok); target.removeEventListener("error", bad); };
    target.addEventListener(okEvent, ok);
    target.addEventListener("error", bad);
  });

// Evenly spaced still frames (4–12 depending on length), each { label, data }
// with `data` the JPEG as base64.
export async function extractFrames(file, { onProgress } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.preload = "auto";
    video.src = url;
    await waitFor(video, "loadedmetadata", 20000, "The video took too long to open");
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("Couldn't read the length of that video");
    if (duration > MAX_VIDEO_SECONDS) throw new Error(`That video is ${clock(duration)} long — please use one under ${clock(MAX_VIDEO_SECONDS)}`);
    // iOS Safari won't decode frames until the element has been "played" once.
    try { await video.play(); video.pause(); } catch { /* fine — seeking may still work */ }

    const count = Math.max(4, Math.min(12, Math.round(duration / 8)));
    const seekTo = async (t) => {
      const done = waitFor(video, "seeked", 10000, "The video stopped responding while reading it");
      video.currentTime = Math.min(Math.max(t, 0), Math.max(duration - 0.1, 0));
      await done;
    };
    const frames = [];
    let maxSide = 1000;
    let quality = 0.72;
    for (let i = 0; i < count; i++) {
      const t = ((i + 0.5) / count) * duration;
      await seekTo(t);
      if (!video.videoWidth) throw new Error("This device couldn't decode the picture in that video");
      const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push({ label: clock(t), data: canvas.toDataURL("image/jpeg", quality).split(",")[1] });
      onProgress?.(i + 1, count);
      // Keep the total comfortably under the server's request limit.
      const total = frames.reduce((n, f) => n + f.data.length, 0);
      if (total > (3_300_000 * (i + 1)) / count) { quality = Math.max(0.45, quality - 0.08); maxSide = Math.max(640, maxSide - 120); }
    }
    return { frames, duration };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function wavBlob(samples, sampleRate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

// The video's sound as ~90 second WAV chunks [{ startSec, blob }], skipping
// stretches that are silent. Throws if this device can't decode the audio.
export async function extractAudioChunks(file, { chunkSeconds = 90 } = {}) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!AC || !OAC) throw new Error("No audio support on this device");
  const ctx = new AC();
  let decoded;
  try {
    const bytes = await file.arrayBuffer();
    // Callback form: older Safari has no promise version of decodeAudioData.
    // Safari calls the error callback with null (no Error object) when it can't
    // decode the file, so turn that into a real, readable error.
    decoded = await new Promise((resolve, reject) => {
      try {
        const p = ctx.decodeAudioData(bytes, resolve, (err) => reject(new Error(err?.message || "this device couldn't decode the sound in that video")));
        p?.catch?.((err) => reject(new Error(err?.message || "this device couldn't decode the sound in that video")));
      } catch (err) { reject(new Error(err?.message || "this device couldn't decode the sound in that video")); }
    });
  } finally {
    ctx.close?.();
  }
  const rate = 16000;
  const off = new OAC(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await new Promise((resolve, reject) => {
    const p = off.startRendering();
    if (p && p.then) p.then(resolve, reject); else off.oncomplete = (e) => resolve(e.renderedBuffer);
  });
  const data = rendered.getChannelData(0);
  const step = chunkSeconds * rate;
  const chunks = [];
  for (let i = 0; i < data.length; i += step) {
    const slice = data.subarray(i, Math.min(i + step, data.length));
    let sum = 0;
    for (let j = 0; j < slice.length; j += 16) sum += slice[j] * slice[j];
    const rms = Math.sqrt(sum / Math.max(1, slice.length / 16));
    if (rms < 0.004) continue; // silence — nothing to transcribe
    chunks.push({ startSec: i / rate, blob: wavBlob(slice, rate) });
  }
  return chunks;
}
