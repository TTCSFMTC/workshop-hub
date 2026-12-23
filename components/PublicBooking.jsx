"use client";

import { isClosedDay, CLOSED_MESSAGE, isEmergencyOnlyDay, EMERGENCY_ONLY_MESSAGE, HOLIDAY_NOTICE_UNTIL } from "@/lib/holidayClosure";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { ChevronLeft, ChevronRight, Check, Wrench, AlertTriangle, HelpCircle, CalendarClock } from "lucide-react";
import { fetchJobTypes } from "@/lib/data";
import { offerPrice } from "@/lib/offers";
import { BUSINESSES, HEARD_FROM_OPTIONS } from "@/lib/constants";

// Matches PUBLIC_DAILY_CAP in lib/bookingCapacity.js: the old 3, plus 25%.
const DAILY_CAP = 4;
const MIN_NOTICE_DAYS = 7;
// JLR Ingenium has its own availability — matches ingeniumSlotsFor in
// lib/ingenium.js: one a day Mon–Thu, three on Friday, one on Saturday (8 a week).
const INGENIUM_SLOTS = { 0: 0, 1: 1, 2: 1, 3: 1, 4: 1, 5: 3, 6: 1 };
const ingeniumSlotsFor = (iso) => INGENIUM_SLOTS[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? 0;
// Matches WORKSHOP_DAYS / estimatedDaysFor in app/api/public/book/route.js —
// shown here purely so the customer sees the same total before submitting;
// the server recomputes it independently rather than trusting this value.
const WORKSHOP_DAYS = 3;
const TRANSPORT_OPTIONS = [
  { value: "none", label: "I'll drop it off and collect it myself", days: WORKSHOP_DAYS },
  { value: "collect", label: "Please collect it — I'll collect it from the workshop", days: WORKSHOP_DAYS + 1 },
  { value: "collect_deliver", label: "Please collect it and deliver it back to me", days: WORKSHOP_DAYS + 2 },
];
const CONTACT_PHONE = "07880005914";
const TERMS_URL = "https://www.warrington4x4.co.uk/terms-and-conditions";
const todayISO = () => new Date().toISOString().slice(0, 10);
const addDaysISO = (iso, days) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
const fmtDate = (iso) => {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
};

// All of the sub-components below live at module scope rather than nested
// inside PublicBooking() — a component defined inside another component's
// body gets a new function identity on every render of the parent, which
// makes React treat it as a completely different component and remount its
// DOM node from scratch. For a text input that means losing focus (and the
// cursor position) after every single keystroke, since the parent re-renders
// on every keystroke to update the controlled value.

const ContactEscapeHatch = () => (
  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
    <a href={`tel:${CONTACT_PHONE}`} className="pb-btn" style={{ width: "auto", padding: "10px 16px", fontSize: 13 }}>Need it sooner? Call us</a>
    <a href={`https://wa.me/44${CONTACT_PHONE.slice(1)}`} target="_blank" rel="noreferrer" className="pb-btn" style={{ width: "auto", padding: "10px 16px", fontSize: 13, background: "#25D366", color: "#0b1a10" }}>Message us on WhatsApp</a>
  </div>
);

const ContactFields = ({ form, setForm }) => (
  <>
    <div><label className="pb-label">Name</label><input className="pb-input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></div>
    <div>
      <label className="pb-label">Which business are you booking with?</label>
      <select className="pb-input" value={form.business} onChange={(e) => setForm((f) => ({ ...f, business: e.target.value }))}>
        {BUSINESSES.map((b) => <option key={b} value={b}>{b}</option>)}
      </select>
    </div>
    <div><label className="pb-label">Email address</label><input type="email" className="pb-input" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} /></div>
    <div><label className="pb-label">Address</label><input className="pb-input" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} /></div>
    <div><label className="pb-label">Mobile number</label><input className="pb-input" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} /></div>
    <div><label className="pb-label">Vehicle registration</label><input className="pb-input" value={form.reg} onChange={(e) => setForm((f) => ({ ...f, reg: e.target.value.toUpperCase() }))} /></div>
    <div className={`pb-check ${form.isNonRunner ? "on" : ""}`} onClick={() => setForm((f) => ({ ...f, isNonRunner: !f.isNonRunner }))}>
      <div style={{ width: 18, height: 18, borderRadius: 4, border: "2px solid currentColor", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{form.isNonRunner && <Check size={12} />}</div>
      Is it a non-runner?
    </div>
    <div>
      <label className="pb-label">Symptoms / engine management lights</label>
      <textarea
        className="pb-textarea" rows={3} placeholder="e.g. rattling on cold start, engine management light on"
        value={form.symptoms} onChange={(e) => setForm((f) => ({ ...f, symptoms: e.target.value }))}
      />
    </div>
    <div>
      <label className="pb-label">How did you hear about us?</label>
      <select className="pb-input" value={form.heardFrom} onChange={(e) => setForm((f) => ({ ...f, heardFrom: e.target.value }))}>
        <option value="">Please choose…</option>
        {HEARD_FROM_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  </>
);

// Reserve day, asked for on the standard and "other" routes so office has a
// fallback if the first choice is taken (Chris, 18 Dec 2026).
const ClosedWarning = ({ iso, emergency = false }) => isClosedDay(iso) ? (
  <div style={{ fontSize: 12, color: "var(--red)", marginTop: 6 }}>{CLOSED_MESSAGE} Please pick another day.</div>
) : !emergency && isEmergencyOnlyDay(iso) ? (
  <div style={{ fontSize: 12, color: "var(--red)", marginTop: 6 }}>{EMERGENCY_ONLY_MESSAGE} Please pick another day.</div>
) : null;

// Shown when a customer taps an emergency-only day on the standard calendar.
const EmergencyOnlyPanel = ({ onEmergency }) => (
  <div className="pb-panel" style={{ borderColor: "var(--red)", background: "#2a1414", display: "flex", flexDirection: "column", gap: 10 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--red)" }}>
      <AlertTriangle size={16} /> {EMERGENCY_ONLY_MESSAGE}
    </div>
    <div style={{ fontSize: 13 }}>Please pick another day, or request an emergency appointment instead.</div>
    <button className="pb-btn" onClick={onEmergency}>Request an emergency appointment</button>
  </div>
);

// Christmas closure notice at the top of the form (see HOLIDAY_NOTICE_UNTIL).
const HolidayNotice = () => todayISO() > HOLIDAY_NOTICE_UNTIL ? null : (
  <div className="pb-panel" style={{ borderColor: "#c0392b", background: "#2a1414", display: "flex", flexDirection: "column", gap: 8, fontSize: 14, lineHeight: 1.45 }}>
    <div style={{ fontWeight: 800, fontSize: 16, color: "#ff8a7a" }}>We're closed for Christmas, but we're still being notified of your bookings for the new year.</div>
    <div>Please choose your <strong>first choice day and a second choice</strong> in case your first is taken. The first day we can book in is <strong>Monday 4 January</strong>.</div>
    <div><strong>Jobs booked in for the first two weeks of January qualify for our Christmas offer.</strong> Spaces are limited, first come, first served.</div>
  </div>
);

const ReserveDate = ({ selectedDay, reserveDate, setReserveDate }) => (
  <div>
    <label className="pb-label"><CalendarClock size={11} style={{ display: "inline", marginRight: 3 }} />Second choice day (in case your first choice is taken)</label>
    <input type="date" className="pb-input" min={todayISO()} value={reserveDate} onChange={(e) => setReserveDate(e.target.value)} />
    {reserveDate && reserveDate === selectedDay && (
      <div style={{ fontSize: 12, color: "var(--red)", marginTop: 6 }}>Please pick a different day from your first choice.</div>
    )}
    <ClosedWarning iso={reserveDate} />
  </div>
);

// Shown when the customer picks a date inside the notice window — they can
// still fill the form in and try (the server has the final say and offers
// the same call/WhatsApp escape hatch if it's genuinely too soon), but this
// steers them toward Emergency or a direct call up front instead of just
// silently blocking the day like before.
const EmergencyNudge = () => (
  <div className="pb-panel" style={{ borderColor: "var(--amber)", background: "#2a2210", display: "flex", flexDirection: "column", gap: 10 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--amber2)" }}>
      <AlertTriangle size={16} /> That's a bit soon for a standard booking
    </div>
    <div style={{ fontSize: 13 }}>
      You can still send your request below and our office will confirm whether we can fit you in — or call us on{" "}
      <a href={`tel:${CONTACT_PHONE}`} style={{ color: "var(--amber2)" }}>{CONTACT_PHONE}</a>. We also have emergency appointments.
    </div>
    <ContactEscapeHatch />
  </div>
);

// The checkbox stays disabled until the customer has actually clicked
// through to the terms — ticking it is meant to follow reading it, not
// substitute for reading it. termsViewed only ever goes true (there's no
// way to "unread" it once clicked), so re-opening the link a second time
// doesn't reset anything.
const TermsGate = ({ termsViewed, setTermsViewed, termsAccepted, setTermsAccepted }) => (
  <div>
    <a
      href={TERMS_URL} target="_blank" rel="noreferrer" onClick={() => setTermsViewed(true)}
      style={{ color: "var(--amber2)", fontSize: 13, display: "inline-block", marginBottom: 8 }}
    >
      Read our Terms & Conditions ↗
    </a>
    <div
      className={`pb-check ${termsAccepted ? "on" : ""}`}
      style={!termsViewed ? { opacity: 0.5, cursor: "not-allowed" } : {}}
      onClick={() => { if (termsViewed) setTermsAccepted((v) => !v); }}
    >
      <div style={{ width: 18, height: 18, borderRadius: 4, border: "2px solid currentColor", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{termsAccepted && <Check size={12} />}</div>
      I have read and accept the Terms &amp; Conditions
    </div>
    {!termsViewed && <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>Please open and read the Terms &amp; Conditions above first.</div>}
  </div>
);

// Only shown for a Timing Chain Specialists chain job — see isChainJob in
// PublicBooking() and the matching server-side check in
// app/api/public/book/route.js, which recomputes eligibility itself rather
// than trusting whatever the client sends.
const TransportChoice = ({ transportType, setTransportType }) => (
  <div>
    <label className="pb-label">How will your vehicle get to us?</label>
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {TRANSPORT_OPTIONS.map((opt) => {
        const on = transportType === opt.value;
        return (
          <div key={opt.value} className={`pb-check ${on ? "on" : ""}`} onClick={() => setTransportType(opt.value)}>
            <div style={{ width: 18, height: 18, borderRadius: 9, border: "2px solid currentColor", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              {on && <div style={{ width: 8, height: 8, borderRadius: 4, background: "currentColor" }} />}
            </div>
            <div>
              <div>{opt.label}</div>
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>{opt.days} days total, workshop to workshop</div>
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

const ResultAndSubmit = ({ result, canSubmit, submitting, submit, termsViewed, setTermsViewed, termsAccepted, setTermsAccepted }) => (
  <>
    <TermsGate termsViewed={termsViewed} setTermsViewed={setTermsViewed} termsAccepted={termsAccepted} setTermsAccepted={setTermsAccepted} />
    {result?.error && <div style={{ color: "var(--red)", fontSize: 13 }}>{result.error}</div>}
    {result?.error && result.offerContact && <ContactEscapeHatch />}
    {result?.ok && <div style={{ color: "var(--green)", fontSize: 14, fontWeight: 700 }}>Thanks — your booking request has been logged. It isn't confirmed yet: our office will review it and be in touch to confirm.</div>}
    <button className="pb-btn" disabled={!canSubmit || submitting} onClick={submit}>{submitting ? "Sending…" : "Request this booking"}</button>
  </>
);

// mode "standard": every future day can be requested and none ever shows Full —
// a day with anything booked reads "Limited availability", and office approves
// every request. mode "ingenium": JLR Ingenium slots (no minimum notice), where a
// day with no slot left reads "Not available" and the customer can ask for another date.
// Shorter wording for phones, where a day cell is only ~40px wide.
const SHORT_LABELS = { "Availability": "Avail.", "Limited availability": "Limited", "Emergency only": "Emerg. only", "Needs 7 days notice": "7 days notice" };

const Calendar = ({ year, month, monthCursor, setMonthCursor, cells, availability, capFor, minBookableISO, selectedDay, openDay, mode = "standard" }) => (
  <div className="pb-panel pb-cal">
    <div className="pb-calhead" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
      <button className="pb-btn pb-calnav" style={{ width: "auto", padding: "8px 12px" }} onClick={() => setMonthCursor(new Date(year, month - 1, 1))}><ChevronLeft size={16} /></button>
      <div className="pb-caltitle" style={{ fontWeight: 700 }}>{monthCursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</div>
      <button className="pb-btn pb-calnav" style={{ width: "auto", padding: "8px 12px" }} onClick={() => setMonthCursor(new Date(year, month + 1, 1))}><ChevronRight size={16} /></button>
    </div>
    <div className="pb-calweek" style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gap: 2, marginBottom: 4 }}>
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} style={{ fontSize: 10, color: "var(--muted)", textAlign: "center" }}>{d}</div>)}
    </div>
    <div className="pb-calgrid" style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gap: 4 }}>
      {cells.map((d, i) => {
        if (!d) return <div key={i} style={{ visibility: "hidden" }} />;
        const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const count = availability[iso] || 0;
        const dayCap = capFor(iso);
        const ingenium = mode === "ingenium";
        const isFull = ingenium && count >= dayCap;
        const isPast = iso < todayISO();
        const isClosed = !isPast && isClosedDay(iso);
        const isEmergOnly = !isPast && !isClosed && isEmergencyOnlyDay(iso);
        const isTooSoon = !ingenium && !isPast && !isClosed && !isEmergOnly && iso < minBookableISO;
        const statusClass = isFull ? "full" : !ingenium && count > 0 ? "amber" : "green";
        const statusLabel = isPast ? "" : isClosed ? "Closed" : isEmergOnly ? "Emergency only" : isTooSoon ? "Needs 7 days notice" : isFull ? "Not available" : ingenium ? (dayCap > 1 ? `${dayCap - count} available` : "Available") : count > 0 ? "Limited availability" : "Availability";
        return (
          <div key={i} className={`pb-day ${isFull ? "full" : ""} ${isPast ? "past" : ""} ${isClosed ? "closed" : ""} ${isEmergOnly ? "emerg" : ""} ${isTooSoon ? "soon" : ""} ${iso === selectedDay ? "selected" : ""}`} onClick={() => openDay(iso, count)}>
            <div className="pb-daynum">{d}</div>
            <div className={`pb-slots ${isPast ? "" : isClosed ? "closed" : isEmergOnly ? "emerg" : isTooSoon ? "soon" : statusClass}`}>{SHORT_LABELS[statusLabel] ? <><span className="pb-long">{statusLabel}</span><span className="pb-short">{SHORT_LABELS[statusLabel]}</span></> : statusLabel}</div>
          </div>
        );
      })}
    </div>
  </div>
);

export default function PublicBooking() {
  // Three distinct intake paths rather than one combined form — a real job
  // type + single date, an emergency (two preferred dates, no notice/
  // capacity rules), or a free-text "something else" request. Kept separate
  // rather than combinable checkboxes since mixing e.g. a real job type with
  // Emergency doesn't mean anything coherent.
  const [path, setPath] = useState(null); // null | "standard" | "emergency" | "other"
  const [monthCursor, setMonthCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [availability, setAvailability] = useState({});
  const [dayCaps, setDayCaps] = useState({}); // per-date cap, shrunk when a technician's on holiday
  const [jobTypes, setJobTypes] = useState([]);
  const [selectedDay, setSelectedDay] = useState(null);
  const [form, setForm] = useState({ name: "", address: "", phone: "", email: "", reg: "", business: BUSINESSES[0], requirements: [], otherDetails: "", isNonRunner: false, symptoms: "", heardFrom: "" });
  const [emergencyDate1, setEmergencyDate1] = useState("");
  const [emergencyDate2, setEmergencyDate2] = useState("");
  const [reserveDate, setReserveDate] = useState("");
  const [emergOnlyPick, setEmergOnlyPick] = useState(""); // an emergency-only day the customer tapped
  const [transportType, setTransportType] = useState("none"); // "none" | "collect" | "collect_deliver" — chain jobs only, see TransportChoice
  // Standard path only: the customer's registration is checked first so JLR
  // Ingenium cars get their own availability. null until checked.
  const [vehicleCheck, setVehicleCheck] = useState(null); // null | { isIngenium: bool, make?: string }
  const [checkingReg, setCheckingReg] = useState(false);
  const [regError, setRegError] = useState("");
  const [ingAvail, setIngAvail] = useState({});
  const [ingCaps, setIngCaps] = useState({});
  const [calLoading, setCalLoading] = useState(false); // dims the calendar while a month's availability is fetched
  const [dateOff, setDateOff] = useState(false); // "my date isn't available" — Ingenium only
  const [requestedDate, setRequestedDate] = useState("");
  const [termsViewed, setTermsViewed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null); // { ok: true } | { error: string, offerContact?: bool }

  const year = monthCursor.getFullYear(), month = monthCursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = []; for (let i = 0; i < startOffset; i++) cells.push(null); for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  useEffect(() => {
    // Only the job types office has marked as safe for customer self-service
    // show up here — everything else still needs a real conversation.
    fetchJobTypes().then((jts) => setJobTypes(jts.filter((jt) => jt.publicBookable))).catch(() => setJobTypes([]));
  }, []);

  const isIng = path === "standard" && !!vehicleCheck?.isIngenium;

  useEffect(() => {
    if (path === "emergency") return; // no calendar in this path
    const start = `${year}-${String(month + 1).padStart(2, "0")}-01`;
    const end = `${year}-${String(month + 1).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;
    setCalLoading(true);
    if (isIng) {
      fetch(`/api/public/availability?start=${start}&end=${end}&ingenium=1`)
        .then((r) => r.json())
        .then((d) => { setIngAvail(d.counts || {}); setIngCaps(d.caps || {}); })
        .catch(() => { setIngAvail({}); setIngCaps({}); })
        .finally(() => setCalLoading(false));
      return;
    }
    fetch(`/api/public/availability?start=${start}&end=${end}`)
      .then((r) => r.json())
      .then((d) => { setAvailability(d.counts || {}); setDayCaps(d.caps || {}); })
      .catch(() => { setAvailability({}); setDayCaps({}); })
      .finally(() => setCalLoading(false));
  }, [year, month, daysInMonth, path, isIng]);

  const capFor = (iso) => dayCaps[iso] ?? DAILY_CAP;
  const calAvailability = isIng ? ingAvail : availability;
  const calCapFor = isIng ? (iso) => ingCaps[iso] ?? ingeniumSlotsFor(iso) : capFor;

  const checkReg = async () => {
    const reg = form.reg.trim();
    if (reg.length < 2) { setRegError("Please enter your registration."); return; }
    setCheckingReg(true); setRegError("");
    try {
      const res = await fetch("/api/public/vehicle-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reg }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setRegError(data.error || "Couldn't check that registration."); setCheckingReg(false); return; }
      setVehicleCheck({ isIngenium: !!data.isIngenium, make: data.make || null });
    } catch {
      // Couldn't look it up — carry on with the normal calendar rather than block them.
      setVehicleCheck({ isIngenium: false });
    }
    setCheckingReg(false);
  };

  const toggleRequirement = (name) => {
    setForm((f) => ({
      ...f,
      requirements: f.requirements.includes(name) ? f.requirements.filter((r) => r !== name) : [...f.requirements, name],
    }));
  };
  const minBookableISO = addDaysISO(todayISO(), MIN_NOTICE_DAYS);
  // Same "chain" substring match the server uses for needsReview/transport
  // eligibility — keeping this in sync matters less than it looks, since
  // the server never trusts transportType unless it agrees anyway.
  const isChainJob = form.requirements.some((r) => r.toLowerCase().includes("chain"));
  const showTransportChoice = path === "standard" && form.business === "Timing Chain Specialists" && isChainJob;

  const openDay = (iso, count) => {
    // Every future day can be requested — inside the notice window just shows a
    // nudge, and a busy day never reads as full (office approves everything).
    // The one exception is an Ingenium day with no slot left, where the "my date
    // isn't available" tick box below the calendar is the way to ask for another.
    if (iso < todayISO()) return;
    if (isClosedDay(iso)) return;
    if (isEmergencyOnlyDay(iso)) { setEmergOnlyPick(iso); setSelectedDay(null); return; }
    setEmergOnlyPick("");
    if (isIng && count >= calCapFor(iso)) return;
    setSelectedDay(iso);
    setDateOff(false); setRequestedDate("");
    setResult(null);
  };

  const resetAll = () => {
    setPath(null);
    setResult(null);
    setSelectedDay(null);
    setForm({ name: "", address: "", phone: "", email: "", reg: "", business: BUSINESSES[0], requirements: [], otherDetails: "", isNonRunner: false, symptoms: "", heardFrom: "" });
    setEmergencyDate1(""); setEmergencyDate2(""); setReserveDate(""); setEmergOnlyPick("");
    setVehicleCheck(null); setRegError(""); setDateOff(false); setRequestedDate("");
    setTransportType("none");
    setTermsViewed(false); setTermsAccepted(false);
  };

  const canSubmit = (() => {
    if (!form.name.trim() || !form.phone.trim() || !form.reg.trim() || !form.email.trim() || !form.symptoms.trim() || !form.heardFrom) return false;
    if (!termsAccepted) return false;
    if (path === "emergency") return !!emergencyDate1 && !!emergencyDate2 && !isClosedDay(emergencyDate1) && !isClosedDay(emergencyDate2);
    if (isClosedDay(selectedDay) || isEmergencyOnlyDay(selectedDay)) return false;
    const reserveOk = !!reserveDate && reserveDate !== selectedDay && !isClosedDay(reserveDate) && !isEmergencyOnlyDay(reserveDate);
    if (path === "other") return !!selectedDay && reserveOk && form.otherDetails.trim().length > 0;
    if (path === "standard") return !!selectedDay && reserveOk && form.requirements.length > 0;
    return false;
  })();

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setResult(null);
    const base = {
      name: form.name.trim(), address: form.address.trim(), phone: form.phone.trim(), email: form.email.trim(),
      reg: form.reg.trim().toUpperCase(), business: form.business, isNonRunner: form.isNonRunner, symptoms: form.symptoms.trim(), heardFrom: form.heardFrom,
      termsAccepted,
    };
    const payload =
      path === "emergency" ? { ...base, isEmergency: true, date: emergencyDate1, secondDate: emergencyDate2 } :
      path === "other" ? { ...base, date: selectedDay, secondDate: reserveDate, requirements: ["Other"], otherDetails: form.otherDetails.trim() } :
      { ...base, date: selectedDay, secondDate: reserveDate, requirements: form.requirements, transportType: showTransportChoice ? transportType : "none", ingeniumFlow: isIng, dateNotAvailable: isIng && dateOff };
    try {
      const res = await fetch("/api/public/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setResult({ error: data.error || "Something went wrong.", offerContact: !!data.offerContact });
      } else {
        setResult({ ok: true });
        if (selectedDay && !isIng) setAvailability((a) => ({ ...a, [selectedDay]: (a[selectedDay] || 0) + 1 }));
      }
    } catch {
      setResult({ error: "Network error — please try again." });
    }
    setSubmitting(false);
  };

  return (
    <div style={{ "--bg": "#16181a", "--panel": "#1e2124", "--panel2": "#25292c", "--line": "#33383c", "--text": "#e7e3da", "--muted": "#9aa0a6", "--amber": "#f5a623", "--amber2": "#ffcf6b", "--red": "#e2574c", "--green": "#5fb87a" }} className="pb-root">
      <style>{`
        .pb-root { background: var(--bg); color: var(--text); font-family: ui-sans-serif, system-ui, sans-serif; min-height: 100vh; }
        .pb-header { padding: 20px; border-bottom: 1px solid var(--line); font-weight: 800; font-size: 18px; display:flex; align-items:center; gap:8px; }
        .pb-body { padding: 20px; max-width: 640px; margin: 0 auto; display:flex; flex-direction:column; gap: 20px; }
        .pb-panel { background: var(--panel); border:1px solid var(--line); border-radius:12px; padding:16px; }
        .pb-day { min-height:56px; border:1px solid var(--line); border-radius:6px; padding:6px; cursor:pointer; display:flex; flex-direction:column; gap:4px; }
        .pb-day.full { opacity: 0.4; cursor: not-allowed; }
        .pb-day.past { opacity: 0.25; cursor: not-allowed; }
        .pb-day.closed { opacity: 0.55; cursor: not-allowed; background: rgba(192,57,43,0.12); }
        .pb-slots.closed { color: var(--red); }
        .pb-day.emerg { border-color: var(--red); border-style: dashed; }
        .pb-slots.emerg { color: var(--red); font-weight: 600; }
        .pb-day.soon { border-style: dashed; }
        .pb-day.selected { border-color: var(--amber); box-shadow: inset 0 0 0 1px var(--amber); }
        .pb-daynum { font-size:12px; font-weight:600; color: var(--muted); }
        .pb-slots { font-size:10px; overflow-wrap:anywhere; hyphens:auto; }
        .pb-short { display:none; }
        /* Phone turned sideways: squash the month so all of it fits on screen at once —
           day number and status sit on one line in a short cell. */
        @media (orientation: landscape) and (max-height: 500px) {
          .pb-cal { padding: 8px 12px !important; }
          .pb-calhead { margin-bottom: 4px !important; }
          .pb-calnav { padding: 4px 10px !important; }
          .pb-caltitle { font-size: 14px; }
          .pb-calweek { margin-bottom: 2px !important; }
          .pb-calgrid { gap: 3px !important; }
          .pb-day { min-height: 0; height: 34px; padding: 2px 6px; flex-direction: row; align-items: center; gap: 6px; overflow: hidden; }
          .pb-daynum { font-size: 12px; }
          .pb-slots { font-size: 10px; line-height: 1.1; overflow: hidden; }
          .pb-long { display: none; } .pb-short { display: inline; }
        }
        @media (max-width: 480px) { .pb-day { padding:4px 3px; } .pb-slots { font-size:9px; letter-spacing:-0.2px; } .pb-long { display:none; } .pb-short { display:inline; } }
        .pb-slots.green { color: var(--green); }
        .pb-slots.amber { color: var(--amber2); }
        .pb-slots.full { color: var(--red); }
        .pb-slots.soon { color: var(--muted); }
        .pb-input, .pb-textarea { width:100%; background: var(--panel2); border:1px solid var(--line); color:var(--text); border-radius:8px; padding:12px; font-size:16px; font-family:inherit; }
        .pb-label { font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:var(--muted); margin-bottom:5px; display:block; font-weight:600; }
        .pb-check { display:flex; align-items:center; gap:10px; padding:12px 14px; border-radius:8px; border:1px solid var(--line); background: var(--panel2); cursor:pointer; font-size:14px; }
        .pb-check.on { background:#1c2f22; border-color: var(--green); color: var(--green); font-weight:700; }
        .pb-btn { background: var(--amber); color:#1a1508; font-weight:700; border:none; border-radius:8px; padding:14px 16px; font-size:15px; cursor:pointer; width:100%; }
        .pb-btn:disabled { opacity:0.5; cursor:not-allowed; }
        .pb-option { background: var(--panel); border:1px solid var(--line); border-radius:12px; padding:18px; cursor:pointer; display:flex; align-items:flex-start; gap:14px; text-align:left; width:100%; }
        .pb-option:hover { border-color: var(--amber); }
        .pb-back { background:none; border:none; color: var(--muted); cursor:pointer; font-size:13px; padding:0; display:flex; align-items:center; gap:4px; }
      `}</style>

      <div className="pb-header"><Wrench size={20} color="var(--amber)" /> Book your vehicle in</div>

      <div className="pb-body">
        <HolidayNotice />
        {path === null && (
          <>
            <button className="pb-option" onClick={() => setPath("standard")}>
              <Check size={20} color="var(--green)" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>Choose from our common jobs</div>
                <div style={{ fontSize: 13, color: "var(--muted)" }}>Pick a job type and a date — the quickest way to book.</div>
              </div>
            </button>
            <button className="pb-option" onClick={() => setPath("emergency")}>
              <AlertTriangle size={20} color="var(--red)" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>Emergency appointment</div>
                <div style={{ fontSize: 13, color: "var(--muted)" }}>Give us two preferred dates and we'll call you back to confirm — no need to wait for a free slot.</div>
              </div>
            </button>
            <button className="pb-option" onClick={() => setPath("other")}>
              <HelpCircle size={20} color="var(--amber2)" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>Something else</div>
                <div style={{ fontSize: 13, color: "var(--muted)" }}>Not on our common jobs list? Tell us what you need and pick a date.</div>
              </div>
            </button>
          </>
        )}

        {path !== null && (
          <button className="pb-back" onClick={resetAll}><ChevronLeft size={14} /> Back to options</button>
        )}

        {path === "standard" && !vehicleCheck && (
          <div className="pb-panel">
            <div style={{ fontWeight: 700, marginBottom: 4 }}>Enter your registration to check availability</div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>We'll show you the dates that suit your vehicle.</div>
            <input
              className="pb-input" placeholder="e.g. AB12 CDE" value={form.reg} autoFocus
              onChange={(e) => setForm((f) => ({ ...f, reg: e.target.value.toUpperCase() }))}
              onKeyDown={(e) => { if (e.key === "Enter") checkReg(); }}
            />
            {regError && <div style={{ color: "var(--red)", fontSize: 13, marginTop: 8 }}>{regError}</div>}
            <button className="pb-btn" style={{ marginTop: 12 }} disabled={checkingReg || form.reg.trim().length < 2} onClick={checkReg}>
              {checkingReg ? "Checking…" : "Check availability"}
            </button>
          </div>
        )}

        {path === "standard" && vehicleCheck && (
          <>
            {isIng ? (
              <div className="pb-panel" style={{ borderColor: "var(--green)", background: "#1c2f22", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div style={{ color: "var(--green)", fontWeight: 700, fontSize: 14 }}>
                  <Check size={16} style={{ display: "inline", marginRight: 6, verticalAlign: "-3px" }} />
                  Good news — we have availability for your {vehicleCheck.make ? vehicleCheck.make.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : "vehicle"}. Pick a day below.
                </div>
                <button className="pb-back" onClick={() => { setVehicleCheck(null); setSelectedDay(null); setDateOff(false); setRequestedDate(""); }}>Change registration</button>
              </div>
            ) : (
              <button className="pb-back" onClick={() => { setVehicleCheck(null); setSelectedDay(null); }}>Registration {form.reg} — change</button>
            )}
            <div style={calLoading ? { opacity: 0.5, pointerEvents: "none", transition: "opacity 0.1s" } : undefined}>
              <Calendar year={year} month={month} monthCursor={monthCursor} setMonthCursor={setMonthCursor} cells={cells}
                availability={calAvailability} capFor={calCapFor} minBookableISO={isIng ? todayISO() : minBookableISO} selectedDay={selectedDay} openDay={openDay} mode={isIng ? "ingenium" : "standard"} />
            </div>
            {isIng && (
              <div className="pb-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div
                  className={`pb-check ${dateOff ? "on" : ""}`}
                  onClick={() => {
                    if (dateOff) { setDateOff(false); setSelectedDay(null); setRequestedDate(""); }
                    else { setDateOff(true); setSelectedDay(requestedDate || null); }
                  }}
                >
                  <div style={{ width: 18, height: 18, borderRadius: 4, border: "2px solid currentColor", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{dateOff && <Check size={12} />}</div>
                  My date isn't available
                </div>
                {dateOff && (
                  <div>
                    <label className="pb-label"><CalendarClock size={11} style={{ display: "inline", marginRight: 3 }} />What date would you like to book in?</label>
                    <input type="date" className="pb-input" min={todayISO()} value={requestedDate} onChange={(e) => { setRequestedDate(e.target.value); setSelectedDay(e.target.value || null); setResult(null); }} />
                    <ClosedWarning iso={requestedDate} />
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>We'll check it and confirm with you — it isn't booked until our office approves it.</div>
                  </div>
                )}
              </div>
            )}
            {emergOnlyPick && !selectedDay && <EmergencyOnlyPanel onEmergency={() => { const d = emergOnlyPick; resetAll(); setPath("emergency"); setEmergencyDate1(d); }} />}
            {!isIng && selectedDay && selectedDay < minBookableISO && <EmergencyNudge />}
            {selectedDay && (
              <div className="pb-panel">
                <div style={{ fontWeight: 700, marginBottom: 14 }}>{dateOff ? "Request for" : "Booking for"} {fmtDate(selectedDay)}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <ContactFields form={form} setForm={setForm} />
                  <div>
                    <label className="pb-label">Requirement (select any that apply)</label>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {jobTypes.map((jt) => {
                        const on = form.requirements.includes(jt.name);
                        return (
                          <div key={jt.id} className={`pb-check ${on ? "on" : ""}`} onClick={() => toggleRequirement(jt.name)}>
                            <div style={{ width: 18, height: 18, borderRadius: 4, border: "2px solid currentColor", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{on && <Check size={12} />}</div>
                            <span>
                              {jt.name}
                              {offerPrice(jt.id, selectedDay) != null && (
                                <span style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#0f6b3a" }}>
                                  Christmas offer £{offerPrice(jt.id, selectedDay).toLocaleString("en-GB")}
                                  {jt.standardPrice ? ` (normally £${Number(jt.standardPrice).toLocaleString("en-GB")})` : ""}*
                                </span>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    {jobTypes.some((jt) => offerPrice(jt.id, selectedDay) != null) && (
                      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>
                        *Christmas offer prices are subject to a registration check and are held for work completed by 15 January.
                      </div>
                    )}
                  </div>
                  <ReserveDate selectedDay={selectedDay} reserveDate={reserveDate} setReserveDate={setReserveDate} />
                  {showTransportChoice && <TransportChoice transportType={transportType} setTransportType={setTransportType} />}
                  <ResultAndSubmit result={result} canSubmit={canSubmit} submitting={submitting} submit={submit} termsViewed={termsViewed} setTermsViewed={setTermsViewed} termsAccepted={termsAccepted} setTermsAccepted={setTermsAccepted} />
                </div>
              </div>
            )}
          </>
        )}

        {path === "other" && (
          <>
            <Calendar year={year} month={month} monthCursor={monthCursor} setMonthCursor={setMonthCursor} cells={cells}
              availability={availability} capFor={capFor} minBookableISO={minBookableISO} selectedDay={selectedDay} openDay={openDay} />
            {emergOnlyPick && !selectedDay && <EmergencyOnlyPanel onEmergency={() => { const d = emergOnlyPick; resetAll(); setPath("emergency"); setEmergencyDate1(d); }} />}
            {selectedDay && selectedDay < minBookableISO && <EmergencyNudge />}
            {selectedDay && (
              <div className="pb-panel">
                <div style={{ fontWeight: 700, marginBottom: 14 }}>Booking for {fmtDate(selectedDay)}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <ContactFields form={form} setForm={setForm} />
                  <div>
                    <label className="pb-label">What do you need?</label>
                    <textarea
                      className="pb-textarea" rows={3} placeholder="e.g. a wet belt replacement on a Ford EcoBoost"
                      value={form.otherDetails} onChange={(e) => setForm((f) => ({ ...f, otherDetails: e.target.value }))}
                    />
                  </div>
                  <ReserveDate selectedDay={selectedDay} reserveDate={reserveDate} setReserveDate={setReserveDate} />
                  <ResultAndSubmit result={result} canSubmit={canSubmit} submitting={submitting} submit={submit} termsViewed={termsViewed} setTermsViewed={setTermsViewed} termsAccepted={termsAccepted} setTermsAccepted={setTermsAccepted} />
                </div>
              </div>
            )}
          </>
        )}

        {path === "emergency" && (
          <div className="pb-panel">
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, fontWeight: 700 }}>
              <AlertTriangle size={16} color="var(--red)" /> Emergency appointment
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 14 }}>
              Give us two dates that would work — we'll call you back to confirm rather than an automatic slot.
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <ContactFields form={form} setForm={setForm} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label className="pb-label"><CalendarClock size={11} style={{ display: "inline", marginRight: 3 }} />First choice</label>
                  <input type="date" className="pb-input" min={todayISO()} value={emergencyDate1} onChange={(e) => setEmergencyDate1(e.target.value)} />
                  <ClosedWarning iso={emergencyDate1} emergency />
                </div>
                <div>
                  <label className="pb-label"><CalendarClock size={11} style={{ display: "inline", marginRight: 3 }} />Second choice</label>
                  <input type="date" className="pb-input" min={todayISO()} value={emergencyDate2} onChange={(e) => setEmergencyDate2(e.target.value)} />
                  <ClosedWarning iso={emergencyDate2} emergency />
                </div>
              </div>
              <ResultAndSubmit result={result} canSubmit={canSubmit} submitting={submitting} submit={submit} termsViewed={termsViewed} setTermsViewed={setTermsViewed} termsAccepted={termsAccepted} setTermsAccepted={setTermsAccepted} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
