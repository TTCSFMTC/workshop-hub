"use client";

import { useState, useRef } from "react";
import { Wrench, Check, AlertTriangle, FileText, X } from "lucide-react";
import { HEARD_FROM_OPTIONS } from "@/lib/constants";

// The customer's side of "Send booking form": every box is required and the
// terms tick box must be ticked before the form can be sent, so office never
// gets half the details or a booking without the terms agreed.
const TERMS_URL = "https://www.warrington4x4.co.uk/terms.html";
const fmtDate = (iso) => {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
};
const EMPTY = { name: "", phone: "", email: "", address: "", reg: "", model: "", mileage: "", nonRunner: "", symptoms: "", heardFrom: "" };

const Field = ({ label, children }) => (
  <div><label className="bf-label">{label} <span style={{ color: "var(--red)" }}>*</span></label>{children}</div>
);

export default function BookingFormLink({ date, business, jobTypeId, jobName, phone, termsHtml }) {
  const [f, setF] = useState({ ...EMPTY, phone: phone || "" });
  const [agreed, setAgreed] = useState(false);
  // The agree box stays locked until they've opened the full terms, scrolled
  // to the very bottom and ticked "I have read to the end" there.
  const [termsOpen, setTermsOpen] = useState(false);
  const [atBottom, setAtBottom] = useState(false);
  const [readTerms, setReadTerms] = useState(false);
  const scrollRef = useRef(null);
  const checkBottom = () => {
    const el = scrollRef.current;
    if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 30) setAtBottom(true);
  };
  const [tried, setTried] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: k === "reg" ? e.target.value.toUpperCase() : e.target.value }));

  const missing = Object.entries(f).filter(([, v]) => !String(v).trim()).map(([k]) => k);
  const ok = missing.length === 0 && f.email.includes("@") && readTerms && agreed;
  const bad = (k) => tried && (!String(f[k]).trim() || (k === "email" && !f.email.includes("@")));

  const submit = async () => {
    setTried(true);
    if (!ok) { setError(missing.length > 0 ? "Please fill in every box marked *." : !readTerms ? "Please open and read the terms and conditions to the bottom first." : "Please tick to confirm you agree to our terms and conditions."); return; }
    setSubmitting(true); setError("");
    try {
      const res = await fetch("/api/public/booking-form", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, date, business, jobTypeId, termsAccepted: agreed }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Something went wrong — please try again.");
      setDone(true);
      window.scrollTo(0, 0);
    } catch (e) {
      setError(e.message);
    }
    setSubmitting(false);
  };

  return (
    <div className="bf-root" style={{ "--bg": "#16181a", "--panel": "#1e2124", "--panel2": "#25292c", "--line": "#33383c", "--text": "#e7e3da", "--muted": "#9aa0a6", "--amber": "#f5a623", "--amber2": "#ffcf6b", "--red": "#e2574c", "--green": "#5fb87a" }}>
      <style>{`
        .bf-root { background: var(--bg); color: var(--text); font-family: ui-sans-serif, system-ui, sans-serif; min-height: 100vh; }
        .bf-header { padding: 20px; border-bottom: 1px solid var(--line); font-weight: 800; font-size: 18px; display:flex; align-items:center; gap:8px; }
        .bf-body { padding: 20px 16px 40px; max-width: 640px; margin: 0 auto; display:flex; flex-direction:column; gap: 16px; }
        .bf-panel { background: var(--panel); border:1px solid var(--line); border-radius:12px; padding:16px; display:flex; flex-direction:column; gap:14px; }
        .bf-input { width:100%; box-sizing:border-box; background: var(--panel2); border:1px solid var(--line); color:var(--text); border-radius:8px; padding:12px; font-size:16px; font-family:inherit; }
        .bf-input.bad { border-color: var(--red); }
        .bf-label { font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:var(--muted); margin-bottom:5px; display:block; font-weight:600; }
        .bf-yn { display:flex; gap:8px; }
        .bf-yn button { flex:1; padding:12px; border-radius:8px; border:1px solid var(--line); background: var(--panel2); color: var(--text); font-size:15px; cursor:pointer; }
        .bf-yn button.on { border-color: var(--amber); background:#2a2210; color: var(--amber2); font-weight:700; }
        .bf-yn.bad button { border-color: var(--red); }
        .bf-terms { border:2px solid var(--amber); background:#221c0e; border-radius:12px; padding:16px; display:flex; flex-direction:column; gap:10px; font-size:14px; line-height:1.5; }
        .bf-terms ul { margin:0; padding-left:18px; display:flex; flex-direction:column; gap:8px; }
        .bf-tick { display:flex; align-items:flex-start; gap:12px; padding:14px; border-radius:8px; border:2px solid var(--line); background: var(--panel2); cursor:pointer; font-size:15px; font-weight:600; }
        .bf-tick.on { background:#1c2f22; border-color: var(--green); color: var(--green); }
        .bf-tick.bad { border-color: var(--red); }
        .bf-tick.locked { opacity:0.45; cursor:not-allowed; }
        .bf-read { display:flex; align-items:center; justify-content:center; gap:8px; padding:14px; border-radius:8px; border:2px solid var(--amber); background:transparent; color: var(--amber2); font-weight:800; font-size:15px; cursor:pointer; width:100%; }
        .bf-read.done { border-color: var(--green); color: var(--green); }
        .bf-overlay { position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:50; display:flex; align-items:center; justify-content:center; padding:12px; }
        .bf-sheet { background: var(--panel); border:1px solid var(--line); border-radius:12px; width:100%; max-width:720px; height:100%; max-height:92vh; display:flex; flex-direction:column; }
        .bf-sheet-head { padding:14px 16px; border-bottom:1px solid var(--line); display:flex; align-items:center; justify-content:space-between; font-weight:800; }
        .bf-scroll { flex:1; overflow-y:auto; padding:16px 18px 24px; font-size:14px; line-height:1.6; -webkit-overflow-scrolling:touch; }
        .bf-scroll h1 { font-size:20px; margin:0 0 12px; } .bf-scroll h2 { font-size:17px; margin:22px 0 8px; color: var(--amber2); } .bf-scroll h3 { font-size:15px; margin:16px 0 6px; }
        .bf-scroll p { margin:0 0 10px; } .bf-scroll ul, .bf-scroll ol { margin:0 0 10px; padding-left:20px; }
        .bf-sheet-foot { padding:14px 16px; border-top:1px solid var(--line); display:flex; flex-direction:column; gap:10px; }
        .bf-box { width:22px; height:22px; border-radius:4px; border:2px solid currentColor; display:flex; align-items:center; justify-content:center; flex-shrink:0; margin-top:1px; }
        .bf-btn { background: var(--amber); color:#1a1508; font-weight:800; border:none; border-radius:8px; padding:16px; font-size:16px; cursor:pointer; width:100%; }
        .bf-btn:disabled { opacity:0.5; cursor:not-allowed; }
        .bf-warn { background:#3a1715; border:2px solid var(--red); color:#ffb4ab; border-radius:12px; padding:14px 16px; font-weight:800; font-size:15px; display:flex; gap:10px; align-items:flex-start; }
        a { color: var(--amber2); }
      `}</style>

      <div className="bf-header"><Wrench size={20} color="var(--amber)" /> {business}</div>

      <div className="bf-body">
        {done ? (
          <div className="bf-panel" style={{ borderColor: "var(--green)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, fontSize: 18, color: "var(--green)" }}><Check size={22} /> Thank you, {f.name.split(" ")[0]}</div>
            <div>We&apos;ve received your details and your agreement to our terms and conditions.</div>
            <div>We&apos;ll be in touch shortly to confirm your booking{date ? ` for ${fmtDate(date)}` : ""}.</div>
            <div>We&apos;ll send you a message nearer the time.</div>
            <div style={{ background: "var(--panel2)", borderRadius: 8, padding: 12, lineHeight: 1.5 }}>
              <div className="bf-label" style={{ marginBottom: 4 }}>Our address</div>
              Warrington 4x4 / The Timing Chain Specialists,<br />Unit 27 Tatton Court, Woolston,<br />Warrington WA1 4RR
            </div>
            <div>Unless agreed otherwise beforehand, please arrive between <strong>9.30 and 10am</strong> on the day.</div>
            <div style={{ background: "var(--panel2)", borderRadius: 8, padding: 12, fontSize: 14, lineHeight: 1.5 }}>
                <div className="bf-label" style={{ marginBottom: 4 }}>Paying for your work</div>
                We&apos;re sorry, but we&apos;re unable to accept credit or debit cards. We&apos;re happy to take <strong>bank transfer</strong>, <strong>cash</strong> or <strong>Payment Assist</strong>.
              </div>
          </div>
        ) : (
          <>
            <div className="bf-warn"><AlertTriangle size={20} style={{ flexShrink: 0 }} /> YOUR BOOKING IS NOT CONFIRMED until you complete this form and agree to our terms and conditions.</div>

            <div className="bf-panel">
              <div style={{ fontSize: 15 }}>
                {date ? <>We have you pencilled in for <strong>{fmtDate(date)}</strong>{jobName ? <> for <strong>{jobName}</strong></> : null}.</> : "Please fill in your details below."}
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)" }}>Boxes marked <span style={{ color: "var(--red)" }}>*</span> must be filled in.</div>
            </div>

            <div className="bf-panel">
              <Field label="Full name"><input className={`bf-input ${bad("name") ? "bad" : ""}`} value={f.name} onChange={set("name")} autoComplete="name" /></Field>
              <Field label="Mobile number"><input className={`bf-input ${bad("phone") ? "bad" : ""}`} type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" /></Field>
              <Field label="Email address"><input className={`bf-input ${bad("email") ? "bad" : ""}`} type="email" value={f.email} onChange={set("email")} autoComplete="email" /></Field>
              <Field label="Full address"><textarea className={`bf-input ${bad("address") ? "bad" : ""}`} rows={2} value={f.address} onChange={set("address")} autoComplete="street-address" /></Field>
              <Field label="Vehicle registration"><input className={`bf-input ${bad("reg") ? "bad" : ""}`} value={f.reg} onChange={set("reg")} /></Field>
              <Field label="Vehicle make & model"><input className={`bf-input ${bad("model") ? "bad" : ""}`} placeholder="e.g. Land Rover Discovery Sport" value={f.model} onChange={set("model")} /></Field>
              <Field label="Current mileage"><input className={`bf-input ${bad("mileage") ? "bad" : ""}`} inputMode="numeric" value={f.mileage} onChange={set("mileage")} /></Field>
              <Field label="Is the vehicle a non-runner?">
                <div className={`bf-yn ${bad("nonRunner") ? "bad" : ""}`}>
                  <button type="button" className={f.nonRunner === "no" ? "on" : ""} onClick={() => setF((p) => ({ ...p, nonRunner: "no" }))}>No, it drives</button>
                  <button type="button" className={f.nonRunner === "yes" ? "on" : ""} onClick={() => setF((p) => ({ ...p, nonRunner: "yes" }))}>Yes, non-runner</button>
                </div>
              </Field>
              <Field label="Current symptoms or concerns">
                <textarea className={`bf-input ${bad("symptoms") ? "bad" : ""}`} rows={3} placeholder="e.g. engine management light on, rattle on cold start, oil leak, loss of power, warning messages" value={f.symptoms} onChange={set("symptoms")} />
              </Field>
              <Field label="How did you hear about us?">
                <select className={`bf-input ${bad("heardFrom") ? "bad" : ""}`} value={f.heardFrom} onChange={set("heardFrom")}>
                  <option value="">Please choose…</option>
                  {HEARD_FROM_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </Field>
            </div>

            <div className="bf-terms">
              <div style={{ fontWeight: 800, fontSize: 16, color: "var(--amber2)" }}>Please read before you agree</div>
              <ul>
                <li><strong>Visual health check:</strong> as part of your visit we carry out a visual vehicle health check. It is not a comprehensive strip-down inspection, so our findings are limited to what can reasonably be seen, heard, tested or assessed at the time.</li>
                <li><strong>Diagnostics and extra inspections:</strong> if you ask us to inspect components, systems or faults that aren&apos;t part of the work booked in, an inspection fee of <strong>£75</strong> applies (up to one hour), then <strong>£75 per hour</strong> after that. No additional chargeable work is carried out without your authorisation.</li>
                <li><strong>Used vehicles:</strong> hidden, intermittent or pre-existing faults may not be apparent at inspection, and we cannot guarantee the future condition, reliability or lifespan of any vehicle or component. Nothing here affects your statutory rights.</li>
                <li><strong>Payment:</strong> we take bank transfer, cash or Payment Assist. We do not take debit or credit cards.</li>
              </ul>
              <button type="button" className={`bf-read ${readTerms ? "done" : ""}`} onClick={() => { setTermsOpen(true); setTimeout(checkBottom, 300); }}>
                {readTerms ? <><Check size={18} /> Terms read to the end</> : <><FileText size={18} /> Read the full Terms &amp; Conditions <span style={{ color: "var(--red)" }}>*</span></>}
              </button>
              {!readTerms && <div style={{ fontSize: 12, color: "var(--muted)" }}>You must open the terms and scroll to the bottom before you can tick to agree.</div>}
              <div className={`bf-tick ${agreed ? "on" : ""} ${!readTerms ? "locked" : ""} ${tried && !agreed ? "bad" : ""}`} role="checkbox" aria-checked={agreed} aria-disabled={!readTerms} tabIndex={0}
                onClick={() => { if (readTerms) setAgreed((v) => !v); else setTermsOpen(true); }}
                onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (readTerms) setAgreed((v) => !v); else setTermsOpen(true); } }}>
                <div className="bf-box">{agreed && <Check size={16} />}</div>
                <span>I have read, understood and agree to the Terms &amp; Conditions and Inspection Disclaimer, including the limits of a visual inspection. <span style={{ color: "var(--red)" }}>*</span></span>
              </div>
            </div>

            {termsOpen && (
              <div className="bf-overlay">
                <div className="bf-sheet">
                  <div className="bf-sheet-head"><span>Terms &amp; Conditions</span><button type="button" onClick={() => setTermsOpen(false)} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }} aria-label="Close"><X size={22} /></button></div>
                  <div className="bf-scroll" ref={scrollRef} onScroll={checkBottom}>
                    {termsHtml
                      ? <div dangerouslySetInnerHTML={{ __html: termsHtml }} />
                      : <p>Please read our full Terms &amp; Conditions and Inspection Disclaimer here: <a href={TERMS_URL} target="_blank" rel="noreferrer">{TERMS_URL}</a></p>}
                    <div className={`bf-tick ${readTerms ? "on" : ""} ${!atBottom ? "locked" : ""}`} style={{ marginTop: 20 }} role="checkbox" aria-checked={readTerms} aria-disabled={!atBottom} tabIndex={0}
                      onClick={() => { if (atBottom) { setReadTerms(true); setTermsOpen(false); } }}
                      onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && atBottom) { e.preventDefault(); setReadTerms(true); setTermsOpen(false); } }}>
                      <div className="bf-box">{readTerms && <Check size={16} />}</div>
                      <span>I have read the Terms &amp; Conditions to the end</span>
                    </div>
                  </div>
                  {!atBottom && <div className="bf-sheet-foot" style={{ fontSize: 13, color: "var(--muted)" }}>Scroll to the bottom to continue.</div>}
                </div>
              </div>
            )}

            {error && <div style={{ color: "var(--red)", fontWeight: 700 }}>{error}</div>}
            <button className="bf-btn" disabled={submitting} onClick={submit}>{submitting ? "Sending…" : "Send my details and confirm I agree"}</button>
            <div className="bf-panel" style={{ fontSize: 14, lineHeight: 1.5 }}>
              <div className="bf-label" style={{ marginBottom: 4 }}>Paying for your work</div>
              We&apos;re sorry, but we&apos;re unable to accept credit or debit cards. We&apos;re happy to take <strong>bank transfer</strong>, <strong>cash</strong> or <strong>Payment Assist</strong>.
            </div>
          </>
        )}
      </div>
    </div>
  );
}
