"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";

const MODE_KEY = "wh-mode-after-refresh";

// Reloads the site so it picks up the newest version and the latest
// bookings. The sign-in cookie isn't touched, so nobody has to log in
// again, and the Office/Workshop choice is put back afterwards.
// Mainly for the phone/tablet home-screen app, which has no browser
// refresh button.
export default function RefreshButton({ mode, setMode, saving }) {
  const typed = useRef(false); // typed or ticked anything since the page loaded
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const kept = sessionStorage.getItem(MODE_KEY);
      sessionStorage.removeItem(MODE_KEY);
      if (kept === "office" || kept === "workshop") setMode(kept);
    } catch { /* storage blocked: it just opens on the usual screen */ }
    const note = () => { typed.current = true; };
    document.addEventListener("input", note);
    return () => document.removeEventListener("input", note);
  }, [setMode]);

  const refresh = () => {
    if (typed.current && !window.confirm("Refresh now? Anything you've typed but not saved will be lost.")) return;
    setBusy(true);
    try { sessionStorage.setItem(MODE_KEY, mode); } catch { /* as above */ }
    window.location.reload();
  };

  return (
    <button type="button" className="wb-btn-ghost" style={{ padding: "8px 10px", minHeight: "auto", display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}
      onClick={refresh} disabled={busy || saving} title={saving ? "Still saving" : "Get the latest version without logging out"}>
      <RotateCcw size={14} /> {busy ? "Refreshing…" : "Refresh"}
    </button>
  );
}
