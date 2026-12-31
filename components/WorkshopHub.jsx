"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Calendar, Plus, ClipboardPaste, Package, Wrench, AlertTriangle, X, ChevronLeft, ChevronRight, ChevronDown,
  MapPin, Phone, Video, Car, FileText, Truck, Settings as SettingsIcon, ListChecks, Check, TrendingDown, TrendingUp, BarChart3, Thermometer,
  Mail, PoundSterling, Search, ArrowLeft, Mic, MicOff, PenLine, RotateCcw, Lock, Languages, Ban, Bookmark,
  User, Building2, LayoutGrid, LogOut, Inbox, ThumbsDown, MessageCircle, History, Minus, List, Trash2, Printer, Sun, Star, Download, Receipt, CalendarX, Clock,
} from "lucide-react";
import { QuotesTab } from "./QuotesTab";
import { ChainBeltTab } from "./ChainBeltTab";
import WorkPackPrintout from "./WorkPackPrintout";
import RefreshButton from "./RefreshButton";
import { offerPrice } from "@/lib/offers";
import {
  fetchAll, fetchParts, fetchJobTypes, fetchBookings, fetchJobCards, fetchJobApprovals, fetchSettings, fetchPriceHistory, fetchStockBatches, fetchBrands, fetchHolidays, fetchBonusRates, fetchStaffWages, fetchFixedCosts, fetchAuditLog, insertAuditLog,
  insertPart, updatePart, deletePart, insertJobType, renameJobType, updateJobTypeColor, updateJobTypeBrand, updateJobTypeStandardPrice, updateJobTypeLabourHours, updateJobTypePublicBookable, updateJobTypeInvoiceDescription, deleteJobType, insertBrand, deleteBrand, renameBrand, addBomLine, updateBomLine, removeBomLine,
  insertHoliday, deleteHoliday, updateHolidayPaid, fetchWeeklyPartsOrdered, setWeeklyPartOrdered, fetchSickness, insertSickness, deleteSickness, fetchLateness, insertLateness, deleteLateness, fetchAdSpend, fetchStaffStartDates, upsertStaffStartDate, deleteStaffStartDate,
  insertBonusRate, updateBonusRate, updateBonusRateJobTypes, deleteBonusRate, insertBonusAdjustment, deleteBonusAdjustment, upsertStaffWage, deleteStaffWage,
  insertFixedCost, updateFixedCost, deleteFixedCost,
  fetchPLSnapshots, upsertPLSnapshot, deletePLSnapshot,
  saveSettings, insertBooking, updateBookingRow, deleteBookingRow, addBookingJobType, removeBookingJobType,
  setBookingExtraPart, removeBookingExtraPart, setBookingJobTypePrice, removeBookingJobTypePrice, setBookingBomQtyOverride, removeBookingBomQtyOverride,
  setBookingBomCostOverride, removeBookingBomCostOverride,
  insertBookingExtraCost, removeBookingExtraCost as removeBookingExtraCostRow,
  insertBookingCustomPart, removeBookingCustomPart as removeBookingCustomPartRow,
  upsertJobCardRow, updateJobCardRow, deleteJobCardRow,
  insertPriceHistory, deletePriceHistory, updatePriceHistorySupplier, insertStockBatch, updateStockBatchQtyRemaining, markStockBatchDelivered, deleteStockBatch, updateStockBatchSupplier, updateStockBatch, updateDeliveredStockBatch,
  insertJobApproval, updateJobApprovalRow, deleteJobApproval,
  fetchSuppliers, insertSupplier, updateSupplier, deleteSupplier,
  fetchSupplierInvoices, updateSupplierInvoice, deleteSupplierInvoice,
  fetchQuotes, updateQuote, deleteQuote,
  subscribeTable,
} from "@/lib/data";
import { CALENDAR_COLORS } from "@/lib/calendarColors";
import { BUSINESSES, REVIEW_LINKS, BANK_DETAILS, HEARD_FROM_OPTIONS } from "@/lib/constants";
import * as XLSX from "xlsx";
import { BookingShareActions } from "./BookingShareActions";
import { SupplierInvoicesTab } from "./SupplierInvoicesTab";
import { extractFrames, extractAudioChunks, clock } from "@/lib/videoFrames";

// ============================================================
// Shared constants & helpers
// ============================================================
const REORDER_WEEKS = 1;
// Engine oil takes 10 days from ordering to arrive, so it's flagged for reorder
// when there's less than 10 days' cover left, not the usual 1 week.
const OIL_LEAD_DAYS = 10;
// The 0W-30 (main workshop oil) is reordered when the shelf gets down to this
// many litres, because it takes OIL_LEAD_DAYS to arrive and a drum order is the
// only way to stay ahead of the jobs.
const OIL_ORDER_AT_LITRES = 200;
const isMainOil = (p) => isEngineOilPart(p) && /0w-?30/i.test(p?.name || "");
// Everything else Ingenium (kits, VVT pulleys, gaskets, filters) takes a week to arrive.
const INGENIUM_LEAD_DAYS = (kind) => (kind === "oil" ? OIL_LEAD_DAYS : 7);
const isEngineOilPart = (p) => /oil/i.test(p?.name || "") && /litre|ltr/i.test(p?.unit || "") && !/gear|filter|pump|seal|pick/i.test(p?.name || "");
// The Ingenium stock tab only deals with these five kinds of part (the chain kit,
// VVT pulley, cover gasket, oil filter and oil that every Ingenium chain job uses).
function ingeniumStockKind(p) {
  const n = p?.name || "";
  if (isEngineOilPart(p)) return "oil";
  if (/oil filter/i.test(n)) return "filter";
  if (/cover gasket/i.test(n)) return "gasket";
  if (/vvt|camshaft adjuster|pulley/i.test(n)) return "vvt";
  if (/timing chain kit|chain kit/i.test(n)) return "kit";
  return null;
}
const INGENIUM_KIND_LABELS = { kit: "Febi timing chain kits", vvt: "VVT pulleys (camshaft adjusters)", gasket: "Timing cover gaskets", filter: "Oil filters", oil: "Engine oil (0W-30), litres approx." };

// Which thermostat housing a model takes — lets the booking form pick the
// right stock part automatically instead of staff having to remember which
// of the two look-alike parts fits which model. Keyed on the Model field
// alone (not "Make Model") so it still matches once Make became its own
// dropdown driven by the brands list — Land Rover's brand entry is spelled
// "Landrover" there, which would never match a "Land Rover ..." string.
const THERMOSTAT_MODEL_MAP = {
  "Range Rover Evoque": "p_thermostat_housing_a",
  "Discovery Sport": "p_thermostat_housing_a",
  "E-Pace": "p_thermostat_housing_a",
  "Range Rover Velar": "p_thermostat_housing_b",
  "F-Pace": "p_thermostat_housing_b",
  "XE": "p_thermostat_housing_b",
  "XF": "p_thermostat_housing_b",
  "Discovery 5": "p_thermostat_housing_b",
};
const VEHICLE_MODELS = Object.keys(THERMOSTAT_MODEL_MAP);
const PAYMENT_METHODS = ["Cash", "Debit Card", "Bank Transfer", "Payment Assist"];
const uid = (p) => `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
const todayISO = () => new Date().toISOString().slice(0, 10);

// A website request stays in Booking Requests until office confirms it, so it
// has to be tied to the day held for it in the diary: by id where "Offer
// another date" made the hold, otherwise by the same reg booked since the
// request came in.
const REQUESTS_CHANGED = "booking-requests-changed";
const holdIdFor = (req) => `bk_req_${req.id}`;
const sameReg = (a, b) => {
  const key = (v) => String(v || "").toUpperCase().replace(/\s+/g, "");
  return key(a) !== "" && key(a) === key(b);
};
const isRequestFor = (req, b) => b.id === holdIdFor(req) || (sameReg(req.reg, b.reg) && Number(b.createdAt) >= Date.parse(req.created_at));
const diaryBookingFor = (req, bookings) => {
  const matches = bookings.filter((b) => !b.customerCancelled && isRequestFor(req, b));
  return matches.find((b) => b.provisional) || matches[0] || null;
};
const markRequestConverted = (id) => fetch("/api/office/booking-requests", {
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ id, status: "converted" }),
});
// Called only once a booking has been confirmed and saved.
const clearRequestFor = async (booking) => {
  try {
    const { requests = [] } = await (await fetch("/api/office/booking-requests")).json();
    const exact = requests.filter((r) => holdIdFor(r) === booking.id);
    for (const r of exact.length ? exact : requests.filter((r) => isRequestFor(r, booking))) await markRequestConverted(r.id);
    window.dispatchEvent(new Event(REQUESTS_CHANGED));
  } catch (e) {
    // The booking is saved; the request just stays listed to be cleared by hand.
    console.error("failed to clear the booking request", e);
  }
};
// Forces a real reason before a stock correction or order change goes
// through — an empty answer just re-prompts rather than being accepted as
// blank, and cancelling out of the prompt aborts the whole action (so the
// change never happens without a reason logged, not just skips the log).
const promptReason = (question) => {
  let reason = window.prompt(question);
  while (reason !== null && !reason.trim()) reason = window.prompt(`${question}\n(An answer is required — Cancel instead if you don't want to make this change.)`);
  return reason === null ? null : reason.trim();
};
const fmtDate = (iso) => {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
};
// Pure calendar-day arithmetic, done entirely in UTC so it can't be thrown off
// by the browser's local timezone/DST (e.g. BST parsing "T00:00:00" as local
// midnight, which is the previous day in UTC — shifting every date by one).
const addDaysISO = (iso, days) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
// Every calendar day a multi-day booking spans, e.g. days=3 from 2026-07-08 -> [07-08, 07-09, 07-10].
// A job's "N days" are WORKING days: Monday to Friday, never Saturday or
// Sunday. The drop-off day always counts as day 1 (even if it's a Saturday);
// every day after that skips the weekend.
const isWeekendISO = (iso) => { const d = new Date(`${iso}T00:00:00Z`).getUTCDay(); return d === 0 || d === 6; };
const workingDatesFrom = (startISO, n) => {
  const out = [startISO];
  let cur = startISO;
  while (out.length < Math.max(1, n || 1)) { cur = addDaysISO(cur, 1); if (!isWeekendISO(cur)) out.push(cur); }
  return out;
};
const lastWorkingDay = (startISO, n) => workingDatesFrom(startISO, n).slice(-1)[0];
const bookingDates = (b) => workingDatesFrom(b.date, b.days || 1);
// Weekdays only between two dates inclusive — a holiday spanning a weekend
// shouldn't count those two days, since nobody's rostered to work them
// anyway. Same UTC-throughout approach as addDaysISO above, for the same
// DST-safety reason.
const weekdayCount = (dateFrom, dateTo) => {
  const [fy, fm, fd] = dateFrom.split("-").map(Number);
  const [ty, tm, td] = dateTo.split("-").map(Number);
  let count = 0;
  for (let t = Date.UTC(fy, fm - 1, fd), end = Date.UTC(ty, tm - 1, td); t <= end; t += 86400000) {
    const day = new Date(t).getUTCDay();
    if (day !== 0 && day !== 6) count++;
  }
  return count;
};
// Per-staff holiday colour, keyed by first name (case-insensitive) so the
// calendar star and Holidays tab agree on who's who at a glance.
const STAFF_HOLIDAY_COLORS = { ervin: "var(--red)", ernesto: "var(--blue)", chris: "var(--green)", charlie: "#b48cf5", sam: "#2fc4b2", angela: "#f06fa8" };
const STAFF_HOLIDAY_NAMES = ["Chris", "Ernesto", "Ervin", "Charlie", "Sam", "Angela"];
const HOLIDAY_ENTITLEMENT = 28;
// Anyone on a different yearly allowance (days per holiday year, e.g. part
// time) — keyed by lower-case first name. Everyone else gets HOLIDAY_ENTITLEMENT.
const HOLIDAY_ENTITLEMENT_BY_PERSON = { sam: 17 };
const entitlementFor = (name) => HOLIDAY_ENTITLEMENT_BY_PERSON[String(name || "").toLowerCase()] ?? HOLIDAY_ENTITLEMENT;
// The monthly team bonus pot is shared between Ernesto and Ervin only — other
// people on the wages list (anyone else's basic) never get a bonus share.
const BONUS_STAFF = ["ernesto", "ervin"];
const getsBonus = (w) => BONUS_STAFF.includes(String(w?.name || "").trim().toLowerCase());
const bonusShareFor = (w, bonusPerPerson) => (getsBonus(w) ? bonusPerPerson : 0);
// The holiday year runs 1 August to 31 July. Holiday is accrued one twelfth
// of the entitlement (28/12 days) for each FULL month worked in it. Everyone
// is assumed to have been here since the start of the holiday year unless a
// later start date is given here (YYYY-MM-DD), e.g. { charlie: "2026-09-01" }.
// (Start dates are now entered per person on the Holidays tab and saved in the staff_start_dates table.)
const holidayYearStart = (today = todayISO()) => {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  return `${m >= 8 ? y : y - 1}-08-01`;
};
// Full calendar months worked between a start date and today, within the
// holiday year that began on yearStart (a part-month at the start doesn't count).
const fullMonthsWorked = (startISO, yearStart, today = todayISO()) => {
  let count = 0;
  let [y, m] = yearStart.split("-").map(Number);
  for (let i = 0; i < 12; i++) {
    const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
    const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    if (monthStart >= startISO && monthEnd < today) count++;
    m++; if (m > 12) { m = 1; y++; }
  }
  return count;
};
const holidayColor = (name) => STAFF_HOLIDAY_COLORS[(name || "").trim().toLowerCase()] || "var(--amber)";

// ============================================================
// Stock batches — FIFO cost basis
//
// A part's stock/cost price is derived from its delivered batches, oldest
// first, rather than stored directly: an existing cheaper batch keeps being
// "the" reported cost price until it's actually used up, then the next
// batch takes over. Parts that have never had a delivered batch (brand new,
// never ordered) fall back to their raw (zero) stock/costPrice.
// ============================================================
function derivePartFromBatches(part, batches) {
  const allDelivered = batches.filter((b) => b.partId === part.id && b.status === "delivered").sort((a, b) => (a.deliveredAt < b.deliveredAt ? -1 : 1));
  if (allDelivered.length === 0) return part;
  const active = allDelivered.filter((b) => b.qtyRemaining > 0);
  const stock = +allDelivered.reduce((sum, b) => sum + b.qtyRemaining, 0).toFixed(2);
  const costPrice = active.length > 0 ? active[0].price : allDelivered[allDelivered.length - 1].price;
  return { ...part, stock, costPrice };
}
// Deducting qty from a part's stock (booking created, or edited to use
// more) — walks delivered batches oldest-first, splitting across batches if
// one alone doesn't cover it. Returns the {batchId, qtyRemaining} writes
// needed; doesn't go negative if the request exceeds what's tracked.
function allocateFIFO(batches, partId, qty) {
  const active = batches.filter((b) => b.partId === partId && b.status === "delivered" && b.qtyRemaining > 0).sort((a, b) => (a.deliveredAt < b.deliveredAt ? -1 : 1));
  const updates = [];
  let remaining = qty;
  for (const b of active) {
    if (remaining <= 0) break;
    const take = Math.min(b.qtyRemaining, remaining);
    updates.push({ batchId: b.id, qtyRemaining: +(b.qtyRemaining - take).toFixed(2) });
    remaining = +(remaining - take).toFixed(2);
  }
  return updates;
}
// Returning qty to stock (booking deleted, or edited to use less) — added
// back into the oldest existing delivered batch for that part, since a
// booking doesn't track exactly which batch(es) it originally drew from.
// An approximation, not a perfect lot-reversal, but keeps totals correct.
function returnFIFO(batches, partId, qty) {
  const existing = batches.filter((b) => b.partId === partId && b.status === "delivered").sort((a, b) => (a.deliveredAt < b.deliveredAt ? -1 : 1));
  if (existing.length === 0) return [];
  const b = existing[0];
  return [{ batchId: b.id, qtyRemaining: +(b.qtyRemaining + qty).toFixed(2) }];
}
function applyBatchUpdates(batches, updates) {
  const map = new Map(updates.map((u) => [u.batchId, u.qtyRemaining]));
  return batches.map((b) => (map.has(b.id) ? { ...b, qtyRemaining: map.get(b.id) } : b));
}
// Whole-day difference between two ISO dates (toIso - fromIso), UTC-based like addDaysISO
// so it can't be thrown off by DST.
const daysBetweenISO = (fromIso, toIso) => {
  const [y1, m1, d1] = fromIso.split("-").map(Number);
  const [y2, m2, d2] = toIso.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
};

// Pushes just a date + job-type colour to the public Google Calendar — never
// the customer/vehicle detail this app holds. Failures are logged but never
// block the booking itself; Google being briefly unreachable shouldn't stop
// reception taking a booking.
async function syncBookingToGoogle({ googleEventId, date, days, jobTypeName, colorId }) {
  try {
    const endDate = addDaysISO(lastWorkingDay(date, days), 1);
    const res = await fetch("/api/calendar-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "upsert", googleEventId, date, endDate, summary: jobTypeName, colorId }),
    });
    if (!res.ok) throw new Error(await res.text());
    return (await res.json()).googleEventId;
  } catch (e) {
    console.error("Google Calendar sync failed", e);
    return googleEventId || null;
  }
}
async function deleteBookingFromGoogle(googleEventId) {
  if (!googleEventId) return;
  try {
    await fetch("/api/calendar-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", googleEventId }),
    });
  } catch (e) {
    console.error("Google Calendar delete failed", e);
  }
}

function extractPhone(text) {
  const m = text.match(/(\+44\s?7\d{3}|\b07\d{3})[\s-]?\d{3}[\s-]?\d{3}\b/);
  return m ? m[0].replace(/\s+/g, " ").trim() : "";
}
function extractReg(text) {
  const m = text.match(/\b[A-Z]{2}[0-9]{2}\s?[A-Z]{3}\b/i);
  return m ? m[0].toUpperCase().replace(/\s+/g, " ") : "";
}
function extractEmail(text) {
  const m = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
  return m ? m[0] : "";
}
// UK-only: turns "07911 123456" or "+44 7911 123456" into the digits-only,
// country-code-prefixed form wa.me needs ("447911123456").
function whatsappNumber(phone) {
  let digits = phone.replace(/[^\d+]/g, "").replace(/^\+/, "");
  if (digits.startsWith("0")) digits = "44" + digits.slice(1);
  else if (!digits.startsWith("44")) digits = "44" + digits;
  return digits;
}
const firstName = (name) => (name || "").trim().split(/\s+/)[0] || "there";

function whatsappLink(phone, message) {
  return `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(message)}`;
}

// "Push again" for an extra-work approval that's already been sent but not
// answered — rebuilt from the saved approval (price, stock, link) so nobody
// has to retype or hunt for anything. Opens WhatsApp; returns false when the
// booking has no phone number to send it to.
function pushApprovalAgain(approval, booking, card) {
  if (!booking?.phone) { alert("This booking has no phone number on file — add one first."); return false; }
  const vehicle = [card?.make, card?.model].filter(Boolean).join(" ") || booking.vehicleModel || "vehicle";
  const url = `${window.location.origin}/approve/${approval.token}`;
  const msg = `Hi ${firstName(card?.customerName || booking.customerName)}, just a quick reminder about the extra work we found on your ${vehicle} (${card?.reg || booking.reg || ""}).\n\nPrice: £${Number(approval.price || 0).toFixed(2)}\n\nCould you please tap the link and approve or decline so we know whether to go ahead?\n${url}`;
  window.open(whatsappLink(booking.phone, msg), "_blank");
  return true;
}

// Sent when a website booking request can't have the date asked for — offers
// a date we can do instead, rather than a flat decline.
function offerDateMessage(req, newDate) {
  return `Hi ${firstName(req.name)},

Thanks for your booking request with ${req.business}${req.date ? ` for ${fmtDate(req.date)}` : ""}. Unfortunately we're not able to fit your vehicle${req.reg ? ` (${req.reg})` : ""} in on that day, but we could do ${fmtDate(newDate)} instead.

Would that date work for you? Just reply here to confirm and we'll get you booked in.

Many thanks,
${req.business}`;
}

// The record of the agreed price lives in this message, so it's only ever
// sendable once a job value has been entered — callers must check
// booking.jobValue before opening this link.
//
// Timing Chain Specialists customers don't drop the car off with us in
// person — a collection driver handles that end, and we won't be there to
// take the locking wheel nut from them directly — so the closing line has
// to be different from Warrington 4x4's "see you at 10am" version.
function confirmationMessage(b) {
  const closing = b.business === "Timing Chain Specialists"
    ? "As your vehicle will be collected rather than dropped off with us in person, please make sure your locking wheel nut is left in the centre cupholder ready for the driver. We'll of course keep in touch with you throughout the work."
    : "We'll be there to greet you on the day — please bring your locking wheel nut (not just the key) with you, and aim to arrive around 10am, or at the time previously arranged.";
  return `Hi ${firstName(b.customerName)},

Many thanks for sending all that through, and for reading through our terms and conditions.

I can confirm your vehicle${b.reg ? ` (${b.reg})` : ""} is booked in on ${fmtDate(b.date)} for approximately ${b.days || 1} working day(s) — that's just an estimate, and we'll keep you updated throughout.

We've agreed a retail price of £${(b.jobValue || 0).toFixed(2)} for this work.

The forms of payment we accept are cash, bank transfer or Payment Assist.

Between now and then, if anything changes or comes up, please just let us know.

Our address is:
Warrington 4x4 / The Timing Chain Specialists,
Unit 27 Tatton Court, Woolston, Warrington WA1 4RR.

${closing}

Many thanks,
${b.business}`;
}

// "Send booking form" on the Calendar — office clicks a day, types the
// customer's number and WhatsApp opens with this ready to send. The customer
// fills the lines in and sends it back; office pastes the reply into New
// booking ("Paste the customer's WhatsApp message"), which picks the labelled
// lines back out (see parseLabelled / heardFromFromText below).
function bookingFormMessage(business, date, first) {
  return `Hi${first ? ` ${first}` : ""}, thanks for getting in touch with ${business}.

We can book you in on ${fmtDate(date)}. To confirm, please copy this message, fill in your details and send it back to us:

Name:
Mobile number:
Email:
Address:
Vehicle reg:
Make & model:
Symptoms / warning lights:
Is it a non-runner? (yes/no):
How did you hear about us? (Facebook advert / Facebook group / Google / Recommended / Used you before / Other):

Please also read our terms and conditions before we confirm:
https://www.warrington4x4.co.uk/terms

Many thanks,
${business}`;
}
// Value after "Label:" on its own line in a filled-in booking form, or "".
function parseLabelled(text, labelRe) {
  for (const line of (text || "").split("\n")) {
    const m = line.match(new RegExp(`^\\s*(?:${labelRe})[^:]*:\\s*(.*)$`, "i"));
    if (m && m[1].trim()) return m[1].trim();
  }
  return "";
}
function heardFromFromText(text) {
  const v = parseLabelled(text, "how did you hear").toLowerCase();
  if (!v) return "";
  if (/group/.test(v)) return "Facebook group or post";
  if (/facebook|instagram|insta|fb|advert|\bad\b/.test(v)) return "Facebook / Instagram advert";
  if (/map|review/.test(v)) return "Google Maps / reviews";
  if (/google|search/.test(v)) return "Google search";
  if (/website|web site/.test(v)) return "Our website";
  if (/recommend|friend|family|word of mouth|told/.test(v)) return "Recommended by someone";
  if (/before|used you|previous|again|repeat/.test(v)) return "Used you before";
  return "Other";
}

function SendBookingFormModal({ date, jobTypes, brands, onHold, onClose }) {
  const [phone, setPhone] = useState("");
  const [first, setFirst] = useState("");
  const [business, setBusiness] = useState(BUSINESSES[0]);
  const [day, setDay] = useState(date);
  // Sending the form also holds the day as a provisional booking (white on the
  // calendar, counts toward the day) until the customer confirms — then tick
  // "Customer confirmed" on its calendar card to cement it.
  const [hold, setHold] = useState(true);
  const [jobTypeId, setJobTypeId] = useState("");
  const [reg, setReg] = useState("");
  const ok = phone.replace(/\D/g, "").length >= 10 && !!day && (!hold || !!jobTypeId);
  const send = () => {
    if (hold) {
      const jt = jobTypes.find((j) => j.id === jobTypeId);
      const price = Number(jt?.standardPrice) || 0;
      onHold({
        business, reg: reg.trim(), vehicleModel: "", customerName: first.trim() || reg.trim() || `Awaiting form reply (${phone.trim()})`, phone: phone.trim(), email: "",
        symptoms: `Booking form sent by WhatsApp for ${fmtDate(day)} — awaiting the customer's reply.`,
        jobTypeId, date: day, days: defaultDaysForJobType(jt, brands) || MIN_BOOKING_DAYS,
        jobValue: price, labourCost: 0, transportCost: 0,
        jobTypePrices: price > 0 ? [{ jobTypeId, price }] : [],
        pickupRequired: false, pickupAddress: "", postcode: "", distanceMiles: null,
        provisional: true,
      });
    }
    window.open(whatsappLink(phone, bookingFormMessage(business, day, first.trim())), "_blank");
    onClose();
  };
  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", fontWeight: 700 }}>Send booking form by WhatsApp</div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div><label className="wb-label">Customer&apos;s first name</label><input className="wb-input" autoFocus placeholder="optional — used in the greeting" value={first} onChange={(e) => setFirst(e.target.value)} /></div>
          <div><label className="wb-label">Customer&apos;s mobile number</label><input className="wb-input" type="tel" placeholder="07…" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div><label className="wb-label">Day</label><input type="date" className="wb-input" value={day} onChange={(e) => setDay(e.target.value)} /></div>
          <div><label className="wb-label">Business</label><select className="wb-select" value={business} onChange={(e) => setBusiness(e.target.value)}>{BUSINESSES.map((b) => <option key={b} value={b}>{b}</option>)}</select></div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
            <input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} /> Hold this day provisionally until they confirm
          </label>
          {hold && (
            <>
              <div>
                <label className="wb-label">Job type</label>
                <select className="wb-select" value={jobTypeId} onChange={(e) => setJobTypeId(e.target.value)}>
                  <option value="">Select…</option>
                  {pickableJobTypes(jobTypes).map((jt) => <option key={jt.id} value={jt.id}>{jt.name}</option>)}
                </select>
              </div>
              <div><label className="wb-label">Registration (if you have it)</label><input className="wb-input" value={reg} onChange={(e) => setReg(e.target.value.toUpperCase())} placeholder="optional" /></div>
            </>
          )}
          <div style={{ fontSize: 11, color: "var(--muted)" }}>Opens WhatsApp with the booking form for {day ? fmtDate(day) : "that day"}. When they send it back, paste their reply into New booking{hold ? ", then tick \"Customer confirmed\" on the provisional booking to lock the day in" : ""}.</div>
        </div>
        <div style={{ padding: 16, borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="wb-btn-ghost" onClick={onClose}>Cancel</button>
          <button className="wb-btn" disabled={!ok} style={{ background: "#25D366", color: "#0b1a10", ...(ok ? {} : { opacity: 0.5, cursor: "not-allowed" }) }}
            onClick={send}>
            <MessageCircle size={14} /> Open WhatsApp
          </button>
        </div>
      </div>
    </div>
  );
}

function reminderMessage(b) {
  const reminder = b.business === "Timing Chain Specialists"
    ? "just a reminder, please make sure your locking wheel nut is left in the centre cupholder ready for our collection driver."
    : "just a reminder, please bring your locking wheel nut. We'll meet you in reception at 10am, or at the time previously arranged.";
  // Customers who drive in need the parking warning; TCS cars are collected by our driver.
  const parking = b.business === "Timing Chain Specialists" ? ""
    : "\n\nPlease do not park across numbers 26 or 28 — both have articulated lorries and flat bed rubble trucks coming and going, so there is a high risk of damage.";
  return `Hello ${firstName(b.customerName)},

I hope you are well, just checking in before we finalise the details — ${reminder} Just let us know if anything has changed since we booked you in.${parking}

Our address is:
Warrington 4x4 / The Timing Chain Specialists,
Unit 27 Tatton Court, Woolston, Warrington WA1 4RR.`;
}

function transportPriceRequestMessage(b, contactName) {
  return `Hi ${firstName(contactName)}, we have a customer wanting a car collecting on ${fmtDate(addDaysISO(b.date, -1))} for a job starting ${fmtDate(b.date)}.

Vehicle: ${b.vehicleModel || "not specified"}
Postcode: ${b.postcode || ""}

Please could you let me know a price and whether you're able to do this?`;
}

function invoiceFindingsMessage(b, jobTypes, invoiceUrl, findingsUrl) {
  const veh = [b.vehicleModel, b.reg].filter(Boolean).join(" ");
  return `Hi ${firstName(b.customerName)}, thanks for choosing ${b.business || "us"}.${veh ? ` Here are the documents for your ${veh}:` : " Here are your documents:"}

Your invoice (PDF): ${invoiceUrl}

What we found (PDF): ${findingsUrl}

Any questions, just reply here.`;
}

function workshopCompletedMessage(b) {
  return `Great news ${firstName(b.customerName)}, your vehicle has been completed! It's ready for collection — please contact the office to arrange a time, or if you have any questions.

As we do have limited space at the workshop, we'd be very grateful if you could arrange for your vehicle to be collected as soon as possible. If weekdays are difficult with work or family commitments, you're very welcome to collect on a Saturday or Sunday, or after hours — we just ask that this is arranged with us in advance and paid for beforehand.

One request: with banks' ever-increasing fraud prevention, new payees set up on the day are currently taking an average of 30-40 minutes for the funds to go through. Could you please set us up as a payee before you collect? You don't need to pay us now, just set it up, so that when you arrive the payment goes straight through and saves you time at the workshop. Our bank details are:

Account name: Christopher Wilson T/A Warrington 4x4 (business account)
Sort code: ${BANK_DETAILS.sortCode}
Account number: ${BANK_DETAILS.accountNumber}`;
}

// Ford EcoBoost jobs (wet belt, timing chain, oil pump): the car doesn't warn about
// the coolant straight away — it can take a couple of days of driving to alert the
// owner that it needs topping up with water. Every other job gets the usual
// settling-in wording.
const isEcoBoostBooking = (b, jobTypes) => [b.jobTypeId, ...(b.extraJobTypeIds || [])].filter(Boolean).some((id) => /ecoboost/i.test((jobTypes || []).find((j) => j.id === id)?.name || ""));
const SETTLING_IN_STANDARD = "After major repairs it's common to see a brief settling-in period — you might notice a coolant or engine management light as residual air works through the system. This is usually normal, but do let us know if you're ever concerned.";
const SETTLING_IN_ECOBOOST = "On the Ford EcoBoost it can take a couple of days of driving for the car to alert you that the coolant needs topping up with water, as residual air works through the system. Keep an eye on the dash and the coolant level over the next few days and top it up if the warning comes on. This is usually normal, but do let us know if you're ever concerned.";
const settlingInParagraph = (b, jobTypes) => (isEcoBoostBooking(b, jobTypes) ? SETTLING_IN_ECOBOOST : SETTLING_IN_STANDARD);

// Sent the moment COMP is ticked — thanks the customer, flags that a brief
// settling-in period (coolant/EML light as residual air clears) is normal
// after major repairs, and asks for a review. Separate from the automated
// 2-day/4-day follow-up nudges, which still run afterward for anyone who
// doesn't respond to this one.
function collectionThankYouMessage(b, jobTypes) {
  const link = REVIEW_LINKS[b.business] || "";
  return `Thank you for choosing ${b.business}! We really appreciate the trust you've placed in us.

${settlingInParagraph(b, jobTypes)}

We'd recommend servicing every 12 months or 8,000 miles, whichever comes first.

If you were happy with the service, we'd really appreciate a quick Google review: ${link}

Thanks again for your support!`;
}

// Sent instead of the two separate messages when COMP is pressed on a job that
// was never marked DONE — covers both the "completed" and the "thank you".
function completedAndCollectedMessage(b, jobTypes) {
  const link = REVIEW_LINKS[b.business] || "";
  return `Great news ${firstName(b.customerName)}, your vehicle has been completed and collected — thank you for choosing ${b.business}! We really appreciate the trust you've placed in us.

If any payment is still outstanding, our bank details are:

Account name: Christopher Wilson T/A Warrington 4x4 (business account)
Sort code: ${BANK_DETAILS.sortCode}
Account number: ${BANK_DETAILS.accountNumber}

${settlingInParagraph(b, jobTypes)}

We'd recommend servicing every 12 months or 8,000 miles, whichever comes first.

If you were happy with the service, we'd really appreciate a quick Google review: ${link}

Thanks again for your support!`;
}

// Bookings due a 2-days-before reminder: within the next 2 days, originally
// booked with more than 2 days' notice (short-notice bookings never had a
// meaningful "2 days before" window), and not already reminded.
function reminderCandidates(bookings) {
  const today = todayISO();
  return bookings.filter((b) => {
    if (b.reminderSent || !b.phone) return false;
    const daysUntilAppt = daysBetweenISO(today, b.date);
    if (daysUntilAppt < 0 || daysUntilAppt > 2) return false;
    const bookedOn = new Date(b.createdAt).toISOString().slice(0, 10);
    return daysBetweenISO(bookedOn, b.date) > 2;
  });
}

function followUpMessage(b) {
  return `Hi ${firstName(b.customerName)}, just checking in now it's been a couple of days since we finished the work on your vehicle — how's everything running? If all good, we'd really appreciate a quick Google review: ${REVIEW_LINKS[b.business] || ""}. And if anything doesn't feel right, just let us know.`;
}

// Bookings due a post-completion follow-up: marked complete at least 2 days
// ago and not already followed up on. Uses completed_at (stamped when the
// checkbox is ticked) rather than the booking's date/days, since jobs often
// finish early or late relative to the scheduled span.
function followUpCandidates(bookings) {
  const today = todayISO();
  return bookings.filter((b) => {
    if (!b.completed || !b.completedAt || b.followupSent || !b.phone) return false;
    const completedOn = new Date(b.completedAt).toISOString().slice(0, 10);
    return daysBetweenISO(completedOn, today) >= 2;
  });
}

// The dedicated 4-days-later review ask — separate from the 2-day check-in
// above, with its own fixed wording per business.
function reviewFollowUpMessage(b) {
  const link = REVIEW_LINKS[b.business] || "";
  return `Just a friendly reminder to leave us a Google review if you haven't already. ⭐

Your feedback really helps our small family business and gives other drivers the confidence to choose us.

It only takes a minute, and we genuinely appreciate every review.

Here's the link... ${link}

Thank you for your support! 🚗`;
}

// Bookings due the 4-day review check: marked complete at least 4 days ago
// and not yet resolved (either a reminder was sent, or Office confirmed the
// customer had already left a review).
function reviewFollowUpCandidates(bookings) {
  const today = todayISO();
  return bookings.filter((b) => {
    if (!b.completed || !b.completedAt || b.reviewFollowupDone || !b.phone) return false;
    const completedOn = new Date(b.completedAt).toISOString().slice(0, 10);
    return daysBetweenISO(completedOn, today) >= 4;
  });
}

function guessName(text, phone) {
  const firstLine = text.split("\n").map((l) => l.trim()).find((l) => l.length > 0) || "";
  const cleaned = firstLine.replace(phone, "").trim();
  if (cleaned.length > 0 && cleaned.length < 40 && !/\d{4,}/.test(cleaned)) return cleaned;
  return "";
}

const POSTCODE_AREA_COORDS = {
  WA: [53.39, -2.60], WN: [53.55, -2.63], PR: [53.76, -2.70], L: [53.41, -2.98], M: [53.48, -2.24],
  SK: [53.33, -2.10], OL: [53.58, -2.12], BL: [53.58, -2.43], BB: [53.75, -2.48], LA: [54.05, -2.80],
  CH: [53.19, -2.89], CW: [53.16, -2.44], ST: [53.00, -2.19], SY: [52.71, -2.75], TF: [52.68, -2.45],
  WV: [52.59, -2.13], DY: [52.49, -2.13], B: [52.48, -1.90], CV: [52.41, -1.51], WS: [52.59, -1.98],
  NG: [52.95, -1.15], DE: [52.92, -1.48], LE: [52.63, -1.13], NN: [52.24, -0.90], PE: [52.57, -0.24],
  CB: [52.20, 0.12], IP: [52.06, 1.16], NR: [52.63, 1.30], CO: [51.89, 0.90], SS: [51.54, 0.71],
  RM: [51.58, 0.18], E: [51.53, -0.04], EC: [51.52, -0.09], WC: [51.52, -0.12], N: [51.57, -0.11],
  NW: [51.55, -0.20], W: [51.51, -0.20], SW: [51.48, -0.16], SE: [51.47, -0.06], EN: [51.65, -0.08],
  HA: [51.58, -0.34], UB: [51.53, -0.44], TW: [51.45, -0.36], KT: [51.35, -0.28], CR: [51.37, -0.10],
  BR: [51.40, 0.05], DA: [51.45, 0.19], SM: [51.36, -0.20], WD: [51.66, -0.42], AL: [51.75, -0.34],
  LU: [51.88, -0.42], MK: [52.04, -0.76], OX: [51.75, -1.26], RG: [51.46, -0.97], SL: [51.51, -0.60],
  GU: [51.24, -0.58], SN: [51.56, -1.78], BA: [51.38, -2.36], BS: [51.45, -2.59], GL: [51.86, -2.24],
  HR: [52.06, -2.72], WR: [52.19, -2.22], TA: [51.02, -3.10], EX: [50.72, -3.53], PL: [50.37, -4.14],
  TR: [50.26, -5.05], DT: [50.71, -2.44], BH: [50.72, -1.88], SP: [51.07, -1.79], SO: [50.91, -1.40],
  PO: [50.80, -1.09], BN: [50.83, -0.14], RH: [51.11, -0.20], TN: [51.13, 0.26], ME: [51.39, 0.55],
  CT: [51.28, 1.08], HP: [51.63, -0.75], CM: [51.74, 0.47], SG: [51.90, -0.20],
  CF: [51.48, -3.18], NP: [51.59, -2.99], SA: [51.62, -3.94], LD: [52.24, -3.38], LL: [53.05, -3.70],
  HG: [54.00, -1.54], LS: [53.80, -1.55], BD: [53.79, -1.75], HX: [53.72, -1.87],
  HD: [53.65, -1.78], WF: [53.68, -1.50], YO: [53.96, -1.08], DN: [53.52, -1.13], S: [53.38, -1.47],
  DL: [54.52, -1.55], TS: [54.57, -1.23], SR: [54.91, -1.38], DH: [54.78, -1.58], NE: [54.98, -1.61],
  CA: [54.89, -2.93], DG: [55.07, -3.60], KA: [55.61, -4.50], G: [55.86, -4.25], PA: [55.85, -4.42],
  EH: [55.95, -3.19], FK: [56.00, -3.78], KY: [56.20, -3.16], DD: [56.46, -2.97], AB: [57.15, -2.10],
  IV: [57.48, -4.22], PH: [56.70, -3.90], TD: [55.60, -2.78], ML: [55.78, -3.99], BT: [54.60, -5.93],
};
// Digits only, and drops a leading "44" (with or without a "+") down to the
// "0" a UK number would normally start with, so "+44 7911 123456" and
// "07911123456" match the same booking.
function normalizePhone(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("44")) digits = "0" + digits.slice(2);
  return digits;
}
function postcodeArea(pc) {
  if (!pc) return null;
  const m = pc.toUpperCase().replace(/\s+/g, "").match(/^([A-Z]{1,2})[0-9]/);
  return m ? m[1] : null;
}
function estimateDistanceMiles(fromPostcode, toPostcode) {
  const a = postcodeArea(fromPostcode), b = postcodeArea(toPostcode);
  const fromCoord = a && POSTCODE_AREA_COORDS[a], toCoord = b && POSTCODE_AREA_COORDS[b];
  if (!fromCoord || !toCoord) return null;
  const [lat1, lon1] = fromCoord, [lat2, lon2] = toCoord;
  const R = 3958.8, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 1.15);
}

const DEFAULT_SETTINGS = {
  workshopPostcode: "WA1",
  vatRegistered: false,
  collectionInfoUrl: "",
  transportCompanies: [{ name: "Transport company 1", email: "" }, { name: "Transport company 2", email: "" }],
  transportContactName: "Paul",
  transportContactPhone: "",
  transportContactEmail: "",
  monthlyTarget: 40000,
  nonProductivesCost: 5000,
  workingDaysPerMonth: 25,
};

// Standard pricing for a JLR Ingenium Diesel Timing Chain Replacement —
// pre-filled on new bookings of this specific job type, and offered as a
// one-click fix for existing bookings of this type that were never priced.
// Renamed from plain "Timing Chain Replacement" — keep this matching the
// current name, or it silently stops firing again like it did last time.
const STANDARD_TIMING_CHAIN_PRICE = { jobValue: 1495, labourCost: 220 };
const isTimingChainReplacement = (jt) => jt?.name === "Ingenium Diesel Timing Chain Replacement";

// Standard labour-only default, pre-filled on a new booking's "Labour £"
// box the moment a job type is picked (see NewBookingModal) — separate
// from STANDARD_TIMING_CHAIN_PRICE above, which also sets a job value and
// only applies to one specific job type. This covers any job type whose
// name/brand matches, so it keeps working as new job types get added.
function defaultLabourCostForJobType(jt, brands) {
  if (!jt) return null;
  const brandName = brands.find((b) => b.id === jt.brandId)?.name || "";
  const name = (jt.name || "").toLowerCase();
  if (brandName === "JLR" && name.includes("timing chain")) return 220;
  if (brandName === "Ford" && name.includes("wet belt")) return 120;
  if (name.includes("timing belt")) return 110;
  return null;
}

// Staff wages — basic monthly salary equates to a 40hr week, plus flat
// rates for weekend work on top (bonus rates are configurable per job
// type via the Bonus rates list instead, since that list needs to grow).
const DEFAULT_BASIC_WAGE = 2063;
const WEEKEND_FULL_DAY_RATE = 150;
const WEEKEND_HALF_DAY_RATE = 75;

// "Days in for" defaults per the shop's own standard turnaround for a few
// well-known job types — saves re-typing it (and mistyping it) on every
// booking. Brand-driven rather than matched on job type name alone, since
// names are free text staff can phrase however they like; only falls back
// to a name check where brand alone would be too broad (e.g. every Ford
// job isn't a 2-day wet belt). Returns null (no default) for anything else,
// so an unmatched job type just leaves "Days in for" as whatever it was.
// Nothing the workshop does is a one-day job, so a booking is never shorter
// than this — new bookings start here and the Days boxes won't go below it.
const MIN_BOOKING_DAYS = 2;
function defaultDaysForJobType(jt, brands) {
  if (!jt) return null;
  const brandName = brands.find((b) => b.id === jt.brandId)?.name || "";
  const name = (jt.name || "").toLowerCase();
  if ((brandName === "Landrover" || brandName === "Jaguar" || brandName === "JLR") && name.includes("timing chain")) return 3;
  if (brandName === "Ford" && name.includes("wet belt") && (name.includes("transit") || name.includes("ranger"))) return 3;
  // Every Ford EcoBoost job (wet belt, chain, oil pump) is 3 working days — there is no 2-day EcoBoost.
  if (brandName === "Ford" && name.includes("ecoboost")) return 3;
  if (brandName === "Ford" && name.includes("wet belt")) return 2;
  if (brandName === "Nissan") return 2;
  if (brandName === "Peugeot" && (name.includes("pure tech") || name.includes("wetbelt") || name.includes("wet belt"))) return 2;
  if (brandName === "Vauxhall") return 2;
  if (brandName === "VAG") return 2;
  if (brandName === "Renault") return 2;
  return null;
}

// Vehicle model on a booking is one free-text field (e.g. "Jaguar F Pace")
// — split it so the job card's separate Make/Model boxes start pre-filled
// instead of blank. Checked against known multi-word makes first (this is
// a JLR specialist, so "Land Rover" turning into make "Land" would be a
// constant annoyance, not a rare edge case) before falling back to a
// first-word split; still just a starting guess the technician can correct.
const MULTI_WORD_MAKES = ["Land Rover", "Alfa Romeo", "Aston Martin", "Rolls Royce"];
const guessMakeModel = (vehicleModel) => {
  const trimmed = (vehicleModel || "").trim();
  const knownMake = MULTI_WORD_MAKES.find((m) => trimmed.toLowerCase().startsWith(m.toLowerCase()));
  if (knownMake) return { make: knownMake, model: trimmed.slice(knownMake.length).trim() };
  const parts = trimmed.split(/\s+/);
  return { make: parts[0] || "", model: parts.slice(1).join(" ") };
};

const BLANK_CARD = (booking) => {
  const { make, model } = guessMakeModel(booking?.vehicleModel);
  return {
    id: uid("jc"),
    bookingId: booking?.id || null,
    business: booking?.business || BUSINESSES[0],
    createdAt: Date.now(),
    dateIn: booking?.date || todayISO(),
    dateOut: "",
    requiredBy: "",
    technician: "",
    make, model, reg: booking?.reg || "",
    mileageIn: "", mileageOut: "",
    customerName: booking?.customerName || "", contact: booking?.phone || "",
    jobStatus: { customerAuthReceived: false },
    authRefNotes: "",
    symptoms: booking?.symptoms || "",
    technicianInterpretation: "",
    preDiagnostic: { preScanCompleted: false },
    diagnosisFindings: "",
    postDiagnostic: { postScanCompleted: false },
    postChecks: { roadTestCompleted: false },
  };
};

// ============================================================
// Root component
// ============================================================
export default function WorkshopHub() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [rawParts, setRawParts] = useState([]);
  const [jobTypes, setJobTypes] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [jobCards, setJobCards] = useState([]);
  const [jobApprovals, setJobApprovals] = useState([]);
  const [priceHistory, setPriceHistory] = useState([]);
  const [stockBatches, setStockBatches] = useState([]);
  const [brands, setBrands] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [sickness, setSickness] = useState([]);
  const [lateness, setLateness] = useState([]);
  const [staffStartDates, setStaffStartDates] = useState({});
  const [bonusRates, setBonusRates] = useState([]);
  const [staffWages, setStaffWages] = useState([]);
  const [fixedCosts, setFixedCosts] = useState([]);
  const [plSnapshots, setPlSnapshots] = useState([]);
  const [auditLog, setAuditLog] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [supplierInvoices, setSupplierInvoices] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [mode, setMode] = useState("workshop");
  const [saveState, setSaveState] = useState("idle");

  // Every part's stock/cost price is derived from its delivered stock
  // batches (oldest-first), not stored directly — see lib/stockBatches
  // helpers below. Everything downstream (Stock tab, profit calc, Zoho
  // invoicing, job type recipes) just reads part.stock/part.costPrice as
  // before, unaware this is now computed rather than a raw column.
  const parts = useMemo(() => rawParts.map((p) => derivePartFromBatches(p, stockBatches)), [rawParts, stockBatches]);

  useEffect(() => {
    (async () => {
      try {
        const d = await fetchAll();
        setRawParts(d.parts);
        setJobTypes(d.jobTypes);
        setBookings(d.bookings);
        if (d.settings) setSettings({ ...DEFAULT_SETTINGS, ...d.settings });
        setJobCards(d.jobCards);
        setJobApprovals(d.jobApprovals);
        setPriceHistory(d.priceHistory);
        setStockBatches(d.stockBatches);
        setBrands(d.brands);
        setHolidays(d.holidays);
        setBonusRates(d.bonusRates);
        setStaffWages(d.staffWages);
        setFixedCosts(d.fixedCosts);
        setPlSnapshots(d.plSnapshots);
        setAuditLog(d.auditLog);
      } catch (e) {
        console.error("Failed to load Workshop Hub data", e);
      }
      // Fetched separately from the bundle above — these two tables are the
      // newest in the schema, so isolating them means a not-yet-run
      // migration only leaves the Supplier Invoices tab empty instead of
      // taking down every other table's initial load with it.
      try {
        setSuppliers(await fetchSuppliers());
        setSupplierInvoices(await fetchSupplierInvoices());
      } catch (e) {
        console.error("Failed to load supplier invoice data", e);
      }
      // Same isolation reasoning as suppliers/supplierInvoices above — the
      // Quotes tab is newer than the rest of the schema.
      try {
        setQuotes(await fetchQuotes());
      } catch (e) {
        console.error("Failed to load quotes data", e);
      }
      setReady(true);
    })();
  }, []);

  // Realtime — a change made in Office mode on one device shows up in
  // Workshop mode on another, without a manual refresh.
  useEffect(() => {
    if (!ready) return;
    const unsubs = [
      subscribeTable("parts", async () => setRawParts(await fetchParts())),
      subscribeTable("job_types", async () => setJobTypes(await fetchJobTypes())),
      subscribeTable("job_type_parts", async () => setJobTypes(await fetchJobTypes())),
      subscribeTable("bookings", async () => setBookings(await fetchBookings())),
      subscribeTable("booking_job_types", async () => setBookings(await fetchBookings())),
      subscribeTable("booking_extra_parts", async () => setBookings(await fetchBookings())),
      subscribeTable("booking_job_type_prices", async () => setBookings(await fetchBookings())),
      subscribeTable("booking_bom_qty_overrides", async () => setBookings(await fetchBookings())),
      subscribeTable("booking_bom_cost_overrides", async () => setBookings(await fetchBookings())),
      subscribeTable("booking_custom_parts", async () => setBookings(await fetchBookings())),
      subscribeTable("job_cards", async () => setJobCards(await fetchJobCards())),
      subscribeTable("job_approvals", async () => setJobApprovals(await fetchJobApprovals())),
      subscribeTable("part_price_history", async () => setPriceHistory(await fetchPriceHistory())),
      subscribeTable("stock_batches", async () => setStockBatches(await fetchStockBatches())),
      subscribeTable("brands", async () => setBrands(await fetchBrands())),
      subscribeTable("holidays", async () => setHolidays(await fetchHolidays())),
      subscribeTable("sickness", async () => setSickness(await fetchSickness().catch(() => []))),
      subscribeTable("lateness", async () => setLateness(await fetchLateness().catch(() => []))),
      subscribeTable("staff_start_dates", async () => setStaffStartDates(await fetchStaffStartDates().catch(() => ({})))),
      subscribeTable("bonus_rates", async () => setBonusRates(await fetchBonusRates())),
      subscribeTable("bonus_adjustments", async () => setBonusRates(await fetchBonusRates())),
      subscribeTable("staff_wages", async () => setStaffWages(await fetchStaffWages())),
      subscribeTable("fixed_costs", async () => setFixedCosts(await fetchFixedCosts())),
      subscribeTable("pl_snapshots", async () => setPlSnapshots(await fetchPLSnapshots())),
      subscribeTable("audit_log", async () => setAuditLog(await fetchAuditLog())),
      subscribeTable("settings", async () => { const s = await fetchSettings(); if (s) setSettings({ ...DEFAULT_SETTINGS, ...s }); }),
      subscribeTable("suppliers", async () => setSuppliers(await fetchSuppliers())),
      subscribeTable("supplier_invoices", async () => setSupplierInvoices(await fetchSupplierInvoices())),
      subscribeTable("quotes", async () => setQuotes(await fetchQuotes())),
    ];
    return () => unsubs.forEach((u) => u());
  }, [ready]);

  // Sickness is fetched on its own (not part of the main load) so the app still
  // starts normally before its table has been created.
  useEffect(() => {
    if (!ready) return;
    fetchSickness().then(setSickness).catch(() => {});
    fetchLateness().then(setLateness).catch(() => {});
    fetchStaffStartDates().then(setStaffStartDates).catch(() => {});
  }, [ready]);

  const withSaveState = useCallback(async (fn) => {
    setSaveState("saving");
    try {
      await fn();
      setSaveState("saved");
      setTimeout(() => setSaveState("idle"), 1000);
    } catch (e) {
      console.error(e);
      setSaveState("idle");
    }
  }, []);

  // Customer-cancelled bookings are kept in the list (for the Cancellations
  // tab) but never use parts, so every stock calculation below ignores them.
  const activeBookings = useMemo(() => bookings.filter((b) => !b.customerCancelled), [bookings]);

  const partUsageWeekly = useMemo(() => {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 28);
    const usage = {}; parts.forEach((p) => (usage[p.id] = 0));
    activeBookings.forEach((b) => {
      const bd = new Date(b.date + "T00:00:00");
      if (bd < cutoff) return;
      const jt = jobTypes.find((j) => j.id === b.jobTypeId);
      if (!jt) return;
      jt.bom.forEach((l) => { usage[l.partId] = (usage[l.partId] || 0) + l.qty; });
    });
    const weekly = {}; Object.keys(usage).forEach((k) => (weekly[k] = usage[k] / 4));
    return weekly;
  }, [activeBookings, jobTypes, parts]);

  // How many finished jobs used each part over the last 90 days (and how many
  // units) — drives the "most used" ranking on the stocktake sheet.
  const partUsageRecent = useMemo(() => {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 90);
    const usage = {};
    activeBookings.forEach((b) => {
      if (!(b.workshopCompleted || b.completed)) return;
      if (new Date(b.date + "T00:00:00") < cutoff) return;
      fullBookingBom(b, jobTypes).forEach((l) => {
        const u = (usage[l.partId] = usage[l.partId] || { jobs: 0, units: 0 });
        u.jobs += 1; u.units += l.qty;
      });
    });
    return usage;
  }, [activeBookings, jobTypes]);

  // What's already spoken for by jobs that are booked in but not yet
  // workshop completed — stock isn't actually deducted until completion
  // (see addBooking/updateBooking below), so physical stock alone can look
  // fine while every unit of it is already earmarked for work that's
  // already on the diary. This is what actually answers "do I have enough
  // for what I've already booked in", separate from the historical
  // usage-rate reorder alert above.
  const partCommittedToUpcoming = useMemo(() => {
    const committed = {};
    activeBookings.forEach((b) => {
      // A collected booking is done regardless of whether workshopCompleted
      // ever got ticked on the way there — some older/imported bookings went
      // straight to completed without it, and counting those as still-
      // pending demand would double-count parts that were already used.
      if (b.workshopCompleted || b.completed) return;
      fullBookingBom(b, jobTypes).forEach((l) => { committed[l.partId] = (committed[l.partId] || 0) + l.qty; });
    });
    return committed;
  }, [activeBookings, jobTypes]);

  // Stock already ordered from a supplier but not yet delivered — still
  // counts toward covering upcoming bookings even though it's not
  // physically here yet, so it shouldn't be left out of "remaining".
  const partOnOrder = useMemo(() => {
    const onOrder = {};
    stockBatches.filter((b) => b.status === "ordered").forEach((b) => { onOrder[b.partId] = (onOrder[b.partId] || 0) + b.qtyRemaining; });
    return onOrder;
  }, [stockBatches]);

  // Walks every not-yet-completed booking in date order, running down each
  // part's available stock (physical + on order) as demand comes due, to
  // find the first booking whose parts won't be covered by what's in hand —
  // i.e. the actual date by which more needs to be ordered, rather than just
  // "is it low right now" (stockRows/lowStockItems above are a snapshot, not
  // a timeline). Only the earliest shortfall per part is kept — once it's
  // flagged there, ordering more fixes every booking after it too.
  const partsForecastShortfalls = useMemo(() => {
    const available = {};
    // Pending orders with a known due date only count as available once
    // the simulated date reaches that due date — a batch due on the 3rd
    // shouldn't be treated as already covering a job that needs it on the
    // 1st. Orders with no due date set can't be gated on time, so (as
    // before) they're assumed available from the start.
    const pendingByPart = {};
    parts.forEach((p) => { available[p.id] = p.stock; pendingByPart[p.id] = []; });
    stockBatches.filter((b) => b.status === "ordered").forEach((b) => {
      if (!(b.partId in available)) return;
      if (b.dueDate) pendingByPart[b.partId].push({ dueDate: b.dueDate, qty: b.qtyRemaining });
      else available[b.partId] += b.qtyRemaining;
    });
    Object.values(pendingByPart).forEach((list) => list.sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1)));

    const upcoming = activeBookings
      .filter((b) => !b.workshopCompleted && !b.completed && b.date)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const shortfalls = {};
    upcoming.forEach((b) => {
      fullBookingBom(b, jobTypes).forEach((l) => {
        if (!(l.partId in available)) return;
        const pending = pendingByPart[l.partId];
        while (pending.length > 0 && pending[0].dueDate <= b.date) available[l.partId] += pending.shift().qty;
        const before = available[l.partId];
        available[l.partId] -= l.qty;
        if (available[l.partId] < 0) {
          // Every booking left uncovered is kept (with its reg), not just
          // the first — so when ordering, the full list of cars it's for is
          // to hand.
          const uncovered = before < 0 ? l.qty : -available[l.partId];
          if (!shortfalls[l.partId]) {
            const part = parts.find((p) => p.id === l.partId);
            shortfalls[l.partId] = {
              partId: l.partId,
              partName: part?.name || l.partId,
              shortBy: 0,
              date: b.date,
              bookingId: b.id,
              customerName: b.customerName,
              bookings: [],
            };
          }
          shortfalls[l.partId].shortBy = -available[l.partId];
          shortfalls[l.partId].bookings.push({ bookingId: b.id, reg: b.reg, customerName: b.customerName, date: b.date, qty: uncovered });
        }
      });
    });
    return Object.values(shortfalls).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }, [activeBookings, jobTypes, parts, stockBatches]);

  const shortfallByPart = useMemo(() => Object.fromEntries(partsForecastShortfalls.map((x) => [x.partId, x])), [partsForecastShortfalls]);

  const stockRows = useMemo(() => parts.map((p) => {
    const weekly = partUsageWeekly[p.id] || 0;
    const weeksLeft = weekly > 0 ? p.stock / weekly : Infinity;
    const committed = partCommittedToUpcoming[p.id] || 0;
    const onOrder = partOnOrder[p.id] || 0;
    const recent = partUsageRecent[p.id] || { jobs: 0, units: 0 };
    return { ...p, weekly, weeksLeft, needsOrder: weeksLeft < (isEngineOilPart(p) ? OIL_LEAD_DAYS / 7 : REORDER_WEEKS), committed, onOrder, availableAfterUpcoming: p.stock + onOrder - committed, jobsUsed: recent.jobs, unitsUsed: recent.units, shortBookings: shortfallByPart[p.id]?.bookings || [] };
  }), [parts, partUsageWeekly, partCommittedToUpcoming, partOnOrder, partUsageRecent, shortfallByPart]);
  const lowStockItems = stockRows.filter((r) => r.needsOrder);
  // Ingenium stock: the parts in Ingenium job types' recipes that are kept in a
  // separate stock (chain kits, VVT pulleys, cover gaskets, oil filters, oil).
  const ingeniumStockIds = useMemo(() => {
    const ids = new Set();
    jobTypes.filter((j) => /ingenium/i.test(j.name)).forEach((j) => (j.bom || []).forEach((l) => {
      const part = parts.find((x) => x.id === l.partId);
      if (part && ingeniumStockKind(part)) ids.add(part.id);
    }));
    return ids;
  }, [jobTypes, parts]);
  const ingeniumStockRows = useMemo(() => stockRows.filter((r) => ingeniumStockIds.has(r.id)), [stockRows, ingeniumStockIds]);
  // Ingenium jobs whose whole recipe is Ingenium stock and is physically on the
  // shelf (walked in date order so one kit isn't counted for two cars) show as
  // "Parts arrived" automatically. Anything with a part bought in for the job
  // (e.g. a rebuild's bearings) is left for a manual tick.
  const autoPartsIn = useMemo(() => {
    const covered = new Set();
    const avail = {};
    parts.forEach((p) => { avail[p.id] = p.stock; });
    activeBookings
      .filter((b) => !b.workshopCompleted && !b.completed && !b.provisional && b.date && isIngeniumBooking(b, jobTypes) && !isRebuildBooking(b, jobTypes))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .forEach((b) => {
        const lines = fullBookingBom(b, jobTypes).filter((l) => l.qty > 0);
        if (lines.length === 0 || !lines.every((l) => ingeniumStockIds.has(l.partId))) return;
        if (!lines.every((l) => (avail[l.partId] || 0) >= l.qty)) return;
        lines.forEach((l) => { avail[l.partId] -= l.qty; });
        covered.add(b.id);
      });
    return covered;
  }, [activeBookings, jobTypes, parts, ingeniumStockIds]);


  // Shown once per calendar day (not per session, unlike the reorder alert
  // above) — a fresh check each morning of what the diary now needs, without
  // nagging again every time someone flips between Office and Workshop mode.
  const [forecastShownDate, setForecastShownDate] = useState(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("wb-parts-forecast-shown-date");
  });
  const [showForecastAlert, setShowForecastAlert] = useState(false);
  // The one stock pop-up that's left: on the last working day before a job comes
  // in (Friday for a Monday job), flag any booking whose parts still haven't been
  // ticked "Parts arrived" on the calendar's New customers in view. Shown once a
  // day; ticking the last one clears it.
  const partsNotInTomorrow = useMemo(() => {
    const today = todayISO();
    const dow = new Date(`${today}T00:00:00`).getDay();
    if (dow === 0 || dow === 6) return [];
    let next = addDaysISO(today, 1);
    while ([0, 6].includes(new Date(`${next}T00:00:00`).getDay())) next = addDaysISO(next, 1);
    return bookings.filter((b) => b.date === next && !b.provisional && !b.partsArrived && !autoPartsIn.has(b.id) && !b.completed && !b.noShow && !b.customerCancelled);
  }, [bookings, autoPartsIn]);
  useEffect(() => {
    if (partsNotInTomorrow.length > 0 && forecastShownDate !== todayISO()) setShowForecastAlert(true);
  }, [partsNotInTomorrow.map((b) => b.id).join(","), forecastShownDate]);
  const dismissForecastAlert = () => {
    const today = todayISO();
    localStorage.setItem("wb-parts-forecast-shown-date", today);
    setForecastShownDate(today);
    setShowForecastAlert(false);
  };

  // Pops up whenever a part crosses into "needs reorder" — lives at this
  // level (not inside OfficeMode) so switching to Workshop and back doesn't
  // forget a dismissal by remounting the component. Persisted to
  // localStorage (not just in-memory) so dismissing it actually sticks
  // across page reloads / relaunching the app, not just within one tab
  // session — previously it reset to empty on every load, making "Dismiss"
  // look broken since the alert came straight back next time you opened it.
  const [dismissedReorderIds, setDismissedReorderIds] = useState(() => {
    if (typeof window === "undefined") return new Set();
    try {
      return new Set(JSON.parse(localStorage.getItem("wb-dismissed-reorder-ids") || "[]"));
    } catch {
      return new Set();
    }
  });
  useEffect(() => {
    localStorage.setItem("wb-dismissed-reorder-ids", JSON.stringify([...dismissedReorderIds]));
  }, [dismissedReorderIds]);
  // Once a dismissed part is restocked (no longer low), forget its dismissal
  // so a future shortage of that same part alerts again instead of staying
  // silenced forever. Gated on `ready` — parts start out as [] before the
  // initial fetch resolves, which looks identical to "nothing low stock"
  // and would otherwise wipe out a just-loaded dismissal before the real
  // data ever arrives.
  useEffect(() => {
    if (!ready) return;
    const lowIds = new Set(lowStockItems.map((r) => r.id));
    setDismissedReorderIds((prev) => {
      const next = new Set([...prev].filter((id) => lowIds.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [ready, lowStockItems.map((r) => r.id).join(",")]);
  const pendingReorder = lowStockItems.filter((r) => !dismissedReorderIds.has(r.id));
  // The low-stock reorder pop-up is switched off — parts are ordered directly
  // with LEC now, so the Stock tab (badge + list) is the only place it shows.
  const [showReorderAlert, setShowReorderAlert] = useState(false);

  // Booking a job no longer touches physical stock — parts are only taken
  // out of the FIFO batches once the job is actually marked workshop
  // completed (see updateBooking below), so stock reflects what's actually
  // been used rather than what's merely been booked in.
  // Tells Lymm Engine Components (by email, server-side) about a job taken for
  // the present week or the Monday after — later jobs go on the Saturday email.
  // The server decides whether it qualifies; a failure here never affects the booking.
  const notifyLec = (bookingId, kind) => {
    fetch("/api/office/lec-notify", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingId, kind }),
    }).catch(() => {});
  };

  const addBooking = (booking, { id } = {}) => withSaveState(async () => {
    const jt = jobTypes.find((j) => j.id === booking.jobTypeId);
    const newBooking = { ...booking, id: id || uid("bk"), createdAt: Date.now() };
    const extraIds = newBooking.extraJobTypeIds || [];
    const extraParts = newBooking.extraParts || [];
    const jobTypePrices = newBooking.jobTypePrices || [];
    const bomQtyOverrides = newBooking.bomQtyOverrides || [];
    const customParts = newBooking.customParts || [];

    setBookings((prev) => [...prev, newBooking]);

    try {
      // booking_job_types has a foreign key on bookings, so the insert must
      // land first — firing it in parallel races the FK check and 409s.
      await insertBooking(newBooking);
      await Promise.all([
        ...extraIds.map((jtId) => addBookingJobType(newBooking.id, jtId)),
        ...extraParts.map((l) => setBookingExtraPart(newBooking.id, l.partId, l.qty)),
        ...jobTypePrices.map((l) => setBookingJobTypePrice(newBooking.id, l.jobTypeId, l.price)),
        ...bomQtyOverrides.map((l) => setBookingBomQtyOverride(newBooking.id, l.partId, l.qty)),
        ...customParts.map((c) => insertBookingCustomPart({ ...c, bookingId: newBooking.id })),
      ]);
    } catch (e) {
      // The booking went on screen the moment it was added (so office isn't
      // blocked waiting on the network) but never actually reached Supabase.
      // Left in place, it would just silently vanish next time anything
      // triggers a realtime refetch — on this device or any other — with no
      // indication anything went wrong. Roll it back and say so loudly
      // instead, so a flaky connection (a brand new device's first request,
      // in particular) fails obviously and immediately rather than quietly
      // losing a booking a customer may already have been told is confirmed.
      setBookings((prev) => prev.filter((b) => b.id !== newBooking.id));
      // Includes the actual error text (not just "something went wrong") —
      // this is what caught a missing-migration bug within minutes instead
      // of it looking like a mystery connection issue.
      const detail = [e?.message, e?.details, e?.hint].filter(Boolean).join(" — ") || String(e);
      alert(`Failed to save the booking for ${newBooking.customerName || "this customer"} — nothing was saved.\n\n${detail}`);
      throw e;
    }

    if (!newBooking.provisional) notifyLec(newBooking.id, "new");

    // A real booking for someone we were only holding a provisional day for
    // (booking form sent by WhatsApp, then they came back): same mobile number
    // means the hold was for this job, so drop it. If both have a reg and the
    // regs differ it's a different car, so the hold stays.
    if (!newBooking.provisional) {
      const digits = (v) => String(v || "").replace(/\D/g, "").slice(-10);
      const regKey = (v) => String(v || "").toLowerCase().replace(/\s+/g, "");
      const ph = digits(newBooking.phone);
      if (ph.length === 10) {
        const holds = bookings.filter((x) => x.provisional && x.id !== newBooking.id && !x.completed && !x.customerCancelled
          && digits(x.phone) === ph && !(regKey(x.reg) && regKey(newBooking.reg) && regKey(x.reg) !== regKey(newBooking.reg)));
        for (const h of holds) await removeBooking(h.id);
        if (holds.length) await clearRequestFor(newBooking);
      }
    }

    const googleEventId = await syncBookingToGoogle({ googleEventId: null, date: newBooking.date, days: newBooking.days, jobTypeName: jt?.name, colorId: jt?.color });
    if (googleEventId) {
      setBookings((prev) => prev.map((b) => (b.id === newBooking.id ? { ...b, googleEventId } : b)));
      await updateBookingRow(newBooking.id, { googleEventId });
    }
  });

  const removeBooking = (id) => withSaveState(async () => {
    const b = bookings.find((x) => x.id === id);
    let batchUpdates = [];
    // Only give stock back if it was actually taken — that only happens once
    // a booking's been marked workshop completed.
    if (b && b.workshopCompleted) {
      const bom = fullBookingBom(b, jobTypes);
      let working = stockBatches;
      for (const l of bom) {
        const updates = returnFIFO(working, l.partId, l.qty);
        batchUpdates.push(...updates);
        working = applyBatchUpdates(working, updates);
      }
      setStockBatches(working);
    }
    setBookings((prev) => prev.filter((x) => x.id !== id));

    await Promise.all([
      deleteBookingRow(id), // cascades booking_job_types + booking_extra_parts rows too
      ...batchUpdates.map((u) => updateStockBatchQtyRemaining(u.batchId, u.qtyRemaining)),
      deleteBookingFromGoogle(b?.googleEventId),
    ]);
  });

  // Ad-hoc costs added to a booking as they come in — a part bought outside
  // the standard recipe, a call-out, anything Parts/Labour/Transport don't
  // already cover. Kept as an itemised list rather than folded into one of
  // those three boxes, so what was actually added (and why) stays visible
  // rather than just inflating a number.
  const addBookingExtraCost = (bookingId, description, amount) => withSaveState(async () => {
    const entry = { id: uid("bec"), bookingId, description, amount, createdAt: new Date().toISOString() };
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? { ...b, extraCosts: [...(b.extraCosts || []), entry] } : b)));
    await insertBookingExtraCost(entry);
  });
  const removeBookingExtraCost = (bookingId, costId) => withSaveState(async () => {
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? { ...b, extraCosts: (b.extraCosts || []).filter((c) => c.id !== costId) } : b)));
    await removeBookingExtraCostRow(costId);
  });

  const updateBooking = (id, patch) => withSaveState(async () => {
    const before = bookings.find((b) => b.id === id);
    setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));

    // bookings-table patch never includes extraJobTypeIds/extraParts/jobTypePrices/
    // bomQtyOverrides/bomCostOverrides — those live in their own junction tables, reconciled separately below.
    const { extraJobTypeIds, extraParts, jobTypePrices, bomQtyOverrides, bomCostOverrides, customParts, ...rowPatch } = patch;

    // Stock is only taken out (or given back) at the workshop-completed
    // transition, not at booking time — see addBooking. Three cases:
    //  - first time marked workshop completed: deduct the full recipe now
    //  - un-marking workshop completed: give the full recipe back
    //  - recipe edited on a booking that's already been workshop completed:
    //    stock was already taken, so reconcile just the delta
    let batchUpdates = [];
    if (before) {
      const completingNow = patch.workshopCompleted === true && !before.workshopCompleted;
      const uncompletingNow = patch.workshopCompleted === false && before.workshopCompleted;
      let working = stockBatches;

      if (completingNow) {
        const bom = fullBookingBom({ ...before, ...patch }, jobTypes);
        for (const l of bom) {
          const updates = allocateFIFO(working, l.partId, l.qty);
          batchUpdates.push(...updates);
          working = applyBatchUpdates(working, updates);
        }
        setStockBatches(working);
      } else if (uncompletingNow) {
        const bom = fullBookingBom(before, jobTypes);
        for (const l of bom) {
          const updates = returnFIFO(working, l.partId, l.qty);
          batchUpdates.push(...updates);
          working = applyBatchUpdates(working, updates);
        }
        setStockBatches(working);
      } else if (before.workshopCompleted && ("jobTypeId" in patch || "extraJobTypeIds" in patch || "extraParts" in patch || "bomQtyOverrides" in patch)) {
        const beforeBom = fullBookingBom(before, jobTypes);
        const afterBom = fullBookingBom({ ...before, ...patch }, jobTypes);
        const allPartIds = new Set([...beforeBom.map((l) => l.partId), ...afterBom.map((l) => l.partId)]);
        for (const partId of allPartIds) {
          const oldQty = beforeBom.find((l) => l.partId === partId)?.qty || 0;
          const newQty = afterBom.find((l) => l.partId === partId)?.qty || 0;
          const delta = oldQty - newQty; // positive = return to stock, negative = allocate more
          if (delta === 0) continue;
          const updates = delta > 0 ? returnFIFO(working, partId, delta) : allocateFIFO(working, partId, -delta);
          batchUpdates.push(...updates);
          working = applyBatchUpdates(working, updates);
        }
        setStockBatches(working);
      }
    }

    const jobs = [
      Object.keys(rowPatch).length > 0 ? updateBookingRow(id, rowPatch) : null,
      ...batchUpdates.map((u) => updateStockBatchQtyRemaining(u.batchId, u.qtyRemaining)),
    ];
    if (extraJobTypeIds) {
      const beforeExtras = before?.extraJobTypeIds || [];
      const added = extraJobTypeIds.filter((jtId) => !beforeExtras.includes(jtId));
      const removed = beforeExtras.filter((jtId) => !extraJobTypeIds.includes(jtId));
      jobs.push(...added.map((jtId) => addBookingJobType(id, jtId)), ...removed.map((jtId) => removeBookingJobType(id, jtId)));
    }
    if (extraParts) {
      const beforeParts = before?.extraParts || [];
      const removed = beforeParts.filter((l) => !extraParts.some((n) => n.partId === l.partId));
      jobs.push(...extraParts.map((l) => setBookingExtraPart(id, l.partId, l.qty)), ...removed.map((l) => removeBookingExtraPart(id, l.partId)));
    }
    if (jobTypePrices) {
      const beforePrices = before?.jobTypePrices || [];
      const removed = beforePrices.filter((l) => !jobTypePrices.some((n) => n.jobTypeId === l.jobTypeId));
      jobs.push(...jobTypePrices.map((l) => setBookingJobTypePrice(id, l.jobTypeId, l.price)), ...removed.map((l) => removeBookingJobTypePrice(id, l.jobTypeId)));
    }
    if (bomQtyOverrides) {
      const beforeOverrides = before?.bomQtyOverrides || [];
      const removed = beforeOverrides.filter((l) => !bomQtyOverrides.some((n) => n.partId === l.partId));
      jobs.push(...bomQtyOverrides.map((l) => setBookingBomQtyOverride(id, l.partId, l.qty)), ...removed.map((l) => removeBookingBomQtyOverride(id, l.partId)));
    }
    if (bomCostOverrides) {
      const beforeOverrides = before?.bomCostOverrides || [];
      const removed = beforeOverrides.filter((l) => !bomCostOverrides.some((n) => n.partId === l.partId));
      jobs.push(...bomCostOverrides.map((l) => setBookingBomCostOverride(id, l.partId, l.cost)), ...removed.map((l) => removeBookingBomCostOverride(id, l.partId)));
    }
    if (customParts) {
      const beforeCustom = before?.customParts || [];
      const added = customParts.filter((c) => !beforeCustom.some((b) => b.id === c.id));
      const removed = beforeCustom.filter((b) => !customParts.some((c) => c.id === b.id));
      jobs.push(...added.map((c) => insertBookingCustomPart({ ...c, bookingId: id })), ...removed.map((c) => removeBookingCustomPartRow(c.id)));
    }
    await Promise.all(jobs.filter(Boolean));

    // A provisional hold confirmed, or a booking moved to a different date, can
    // bring a job inside the two-week window — let the engine-parts supplier know.
    if (before && !before.customerCancelled) {
      if (before.provisional && patch.provisional === false) {
        notifyLec(id, "confirmed");
        await clearRequestFor(before);
      }
      else if ("date" in patch && patch.date && patch.date !== before.date && !before.provisional) notifyLec(id, "moved");
    }

    if ("date" in patch || "jobTypeId" in patch || "days" in patch) {
      const current = { ...before, ...patch };
      const jt = jobTypes.find((j) => j.id === current.jobTypeId);
      const googleEventId = await syncBookingToGoogle({ googleEventId: current.googleEventId, date: current.date, days: current.days, jobTypeName: jt?.name, colorId: jt?.color });
      if (googleEventId && googleEventId !== current.googleEventId) {
        setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, googleEventId } : b)));
        await updateBookingRow(id, { googleEventId });
      }
    }
  });

  // Plain quantity correction (stocktake found more/less, wastage) — no
  // price involved, unlike ordering. Adding creates one new delivered batch
  // at the part's current derived cost price; removing deducts FIFO from
  // existing batches, same as a booking using the part up.
  const receiveStock = (partId, qty) => withSaveState(async () => {
    if (qty > 0) {
      const part = parts.find((p) => p.id === partId);
      const now = new Date().toISOString();
      const newBatch = { id: uid("sb"), partId, qtyOrdered: qty, qtyRemaining: qty, price: part?.costPrice || 0, supplier: "", status: "delivered", orderedAt: now, deliveredAt: now };
      setStockBatches((prev) => [...prev, newBatch]);
      await insertStockBatch(newBatch);
    } else if (qty < 0) {
      const updates = allocateFIFO(stockBatches, partId, -qty);
      setStockBatches((prev) => applyBatchUpdates(prev, updates));
      await Promise.all(updates.map((u) => updateStockBatchQtyRemaining(u.batchId, u.qtyRemaining)));
    }
  });

  // Places an order at a price — doesn't count as physical stock yet.
  const orderStock = (partId, qty, price, dueDate, supplier) => withSaveState(async () => {
    const newBatch = { id: uid("sb"), partId, qtyOrdered: qty, qtyRemaining: qty, price, supplier: supplier || "", status: "ordered", orderedAt: new Date().toISOString(), deliveredAt: null, dueDate: dueDate || null };
    setStockBatches((prev) => [...prev, newBatch]);
    await insertStockBatch(newBatch);
  });

  // Marks an order as physically arrived — from this point it counts toward
  // physical stock and joins the FIFO cost queue. Also logs it to price
  // history so the existing reorder-alert "12-month low" feature stays fed
  // without a separate manual entry.
  const deliverStock = (batchId) => withSaveState(async () => {
    const batch = stockBatches.find((b) => b.id === batchId);
    if (!batch) return;
    const deliveredAt = new Date().toISOString();
    setStockBatches((prev) => prev.map((b) => (b.id === batchId ? { ...b, status: "delivered", deliveredAt } : b)));
    const historyEntry = { id: uid("ph"), partId: batch.partId, price: batch.price, qty: batch.qtyOrdered, supplier: batch.supplier || null, recordedAt: deliveredAt };
    setPriceHistory((prev) => [...prev, historyEntry]);
    await Promise.all([markStockBatchDelivered(batchId, deliveredAt), insertPriceHistory(historyEntry)]);
  });

  // A supplier confirms an order then cancels it at the last minute often
  // enough that this needs to be a one-click undo — the order never
  // physically arrived, so there's no stock or FIFO price queue to unwind,
  // just the pending batch record itself.
  const cancelOrder = (batchId) => withSaveState(async () => {
    setStockBatches((prev) => prev.filter((b) => b.id !== batchId));
    await deleteStockBatch(batchId);
  });

  // Corrects a pending order still awaiting delivery — wrong qty/price typed
  // in, supplier came back with a different price, or there genuinely wasn't
  // enough in stock to justify the original quantity. Only touches orders
  // that haven't been delivered yet (see updateStockBatch in lib/data).
  const amendOrder = (batchId, fields) => withSaveState(async () => {
    setStockBatches((prev) => prev.map((b) => (b.id === batchId ? { ...b, ...(fields.qty !== undefined ? { qtyOrdered: fields.qty, qtyRemaining: fields.qty } : {}), ...(fields.price !== undefined ? { price: fields.price } : {}), ...(fields.supplier !== undefined ? { supplier: fields.supplier } : {}), ...(fields.dueDate !== undefined ? { dueDate: fields.dueDate } : {}) } : b)));
    await updateStockBatch(batchId, fields);
  });

  // Corrects an order that has already come in (wrong quantity counted in,
  // wrong price typed, wrong supplier). Changing the quantity received moves
  // what's left on the shelf by the same amount — what's already been used on
  // jobs stays used — so stock and the FIFO cost queue both stay right.
  const amendDeliveredOrder = (batchId, fields) => withSaveState(async () => {
    const batch = stockBatches.find((b) => b.id === batchId);
    if (!batch) return;
    const next = { ...batch };
    if (fields.qty !== undefined) {
      next.qtyRemaining = Math.max(0, +(batch.qtyRemaining + (fields.qty - batch.qtyOrdered)).toFixed(2));
      next.qtyOrdered = fields.qty;
    }
    if (fields.price !== undefined) next.price = fields.price;
    if (fields.supplier !== undefined) next.supplier = fields.supplier || "";
    setStockBatches((prev) => prev.map((b) => (b.id === batchId ? next : b)));
    await updateDeliveredStockBatch(batchId, { qtyOrdered: next.qtyOrdered, qtyRemaining: next.qtyRemaining, price: next.price, supplier: next.supplier });
  });

  const addAuditLog = (summary, reason) => withSaveState(async () => {
    const entry = { id: uid("al"), summary, reason, createdAt: new Date().toISOString() };
    setAuditLog((prev) => [entry, ...prev]);
    await insertAuditLog(entry);
  });

  const updatePartField = (partId, patch) => withSaveState(async () => {
    setRawParts((prev) => prev.map((p) => (p.id === partId ? { ...p, ...patch } : p)));
    await updatePart(partId, patch);
  });

  // Manually logging a price seen elsewhere (for the reorder alert's
  // "12-month low" trend) — no longer changes the part's actual cost price,
  // since that's derived from delivered stock batches now. Purely a log.
  const recordPrice = (partId, price, qty, supplier) => withSaveState(async () => {
    const entry = { id: uid("ph"), partId, price, qty: qty || null, supplier: supplier || null, recordedAt: new Date().toISOString() };
    setPriceHistory((prev) => [...prev, entry]);
    await insertPriceHistory(entry);
  });

  const addPart = (name, unit) => withSaveState(async () => {
    const part = { id: uid("p"), name, unit, stock: 0, costPrice: 0 };
    setRawParts((prev) => [...prev, part]);
    await insertPart(part);
  });

  const removePart = (partId) => withSaveState(async () => {
    setRawParts((prev) => prev.filter((p) => p.id !== partId));
    setStockBatches((prev) => prev.filter((b) => b.partId !== partId)); // DB cascades this delete too
    setJobTypes((prev) => prev.map((jt) => ({ ...jt, bom: jt.bom.filter((l) => l.partId !== partId) })));
    await deletePart(partId);
  });

  const addJobTypeFn = (name, brandId) => withSaveState(async () => {
    const jobType = { id: uid("jt"), name, bom: [], brandId: brandId || null };
    setJobTypes((prev) => [...prev, jobType]);
    await insertJobType(jobType);
  });

  // One-off "Other — type the job…" jobs: created/renamed/removed straight from the booking form.
  const customJobTypes = {
    create: async (name) => {
      const jobType = { id: `jt_custom_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, bom: [], brandId: null, invoiceDescription: name, publicBookable: false };
      setJobTypes((prev) => [...prev, jobType]);
      await insertJobType(jobType);
      return jobType.id;
    },
    rename: async (id, name) => {
      setJobTypes((prev) => prev.map((j) => (j.id === id ? { ...j, name, invoiceDescription: name } : j)));
      await renameJobType(id, name);
      await updateJobTypeInvoiceDescription(id, name);
    },
    remove: (id) => { setJobTypes((prev) => prev.filter((j) => j.id !== id)); deleteJobType(id).catch((e) => console.error(e)); },
  };

  const renameJobTypeFn = (jtId, name) => withSaveState(async () => {
    setJobTypes((prev) => prev.map((j) => (j.id === jtId ? { ...j, name } : j)));
    await renameJobType(jtId, name);
  });

  const updateJobTypeColorFn = (jtId, color) => withSaveState(async () => {
    setJobTypes((prev) => prev.map((j) => (j.id === jtId ? { ...j, color } : j)));
    await updateJobTypeColor(jtId, color);
  });

  const updateJobTypeBrandFn = (jtId, brandId) => withSaveState(async () => {
    setJobTypes((prev) => prev.map((j) => (j.id === jtId ? { ...j, brandId } : j)));
    await updateJobTypeBrand(jtId, brandId);
  });

  const updateJobTypeStandardPriceFn = (jtId, price) => withSaveState(async () => {
    setJobTypes((prev) => prev.map((j) => (j.id === jtId ? { ...j, standardPrice: price } : j)));
    await updateJobTypeStandardPrice(jtId, price);
  });

  const updateJobTypeLabourHoursFn = (jtId, hours) => withSaveState(async () => {
    setJobTypes((prev) => prev.map((j) => (j.id === jtId ? { ...j, labourHours: hours } : j)));
    await updateJobTypeLabourHours(jtId, hours);
  });

  const updateJobTypeInvoiceDescriptionFn = (jtId, text) => withSaveState(async () => {
    setJobTypes((prev) => prev.map((j) => (j.id === jtId ? { ...j, invoiceDescription: text } : j)));
    await updateJobTypeInvoiceDescription(jtId, text);
  });

  const updateJobTypePublicBookableFn = (jtId, publicBookable) => withSaveState(async () => {
    setJobTypes((prev) => prev.map((j) => (j.id === jtId ? { ...j, publicBookable } : j)));
    await updateJobTypePublicBookable(jtId, publicBookable);
  });

  const removeJobTypeFn = (jtId) => withSaveState(async () => {
    setJobTypes((prev) => prev.filter((j) => j.id !== jtId));
    await deleteJobType(jtId);
  });

  const addBrandFn = (name) => withSaveState(async () => {
    const brand = { id: uid("brand"), name };
    setBrands((prev) => [...prev, brand]);
    await insertBrand(brand);
  });

  const removeBrandFn = (brandId) => withSaveState(async () => {
    setBrands((prev) => prev.filter((b) => b.id !== brandId));
    // DB has job_types.brand_id on delete set null, so this mirrors that
    // locally rather than waiting on a realtime refetch to catch up.
    setJobTypes((prev) => prev.map((j) => (j.brandId === brandId ? { ...j, brandId: null } : j)));
    await deleteBrand(brandId);
  });

  const renameBrandFn = (brandId, name) => withSaveState(async () => {
    setBrands((prev) => prev.map((b) => (b.id === brandId ? { ...b, name } : b)));
    await renameBrand(brandId, name);
  });

  const addSupplierFn = (name, contactEmail, contactName) => withSaveState(async () => {
    const supplier = { id: uid("sup"), name, contactEmail, contactName };
    setSuppliers((prev) => [...prev, supplier]);
    await insertSupplier(supplier);
  });

  const updateSupplierFn = (id, patch) => withSaveState(async () => {
    setSuppliers((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    await updateSupplier(id, patch);
  });

  const removeSupplierFn = (id) => withSaveState(async () => {
    setSuppliers((prev) => prev.filter((s) => s.id !== id));
    await deleteSupplier(id);
  });

  const updateSupplierInvoiceFn = (id, patch) => withSaveState(async () => {
    setSupplierInvoices((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
    await updateSupplierInvoice(id, patch);
  });

  const removeSupplierInvoiceFn = (id) => withSaveState(async () => {
    setSupplierInvoices((prev) => prev.filter((i) => i.id !== id));
    await deleteSupplierInvoice(id);
  });

  const updateQuoteFn = (id, patch) => withSaveState(async () => {
    setQuotes((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
    await updateQuote(id, patch);
  });

  const removeQuoteFn = (id) => withSaveState(async () => {
    setQuotes((prev) => prev.filter((q) => q.id !== id));
    await deleteQuote(id);
  });

  const addHolidayFn = (name, dateFrom, dateTo, paid = true) => withSaveState(async () => {
    const holiday = { id: uid("hol"), name, dateFrom, dateTo, paid };
    setHolidays((prev) => [...prev, holiday]);
    try {
      await insertHoliday(holiday);
    } catch (e) {
      setHolidays((prev) => prev.filter((h) => h.id !== holiday.id));
      alert(`Couldn't save that ${paid ? "holiday" : "unpaid leave"}${paid ? "" : " — has migration 061 been run in Supabase?"}\n\n${e.message || e}`);
    }
  });

  const setHolidayPaidFn = (id, paid) => withSaveState(async () => {
    const before = holidays.find((h) => h.id === id)?.paid ?? true;
    setHolidays((prev) => prev.map((h) => (h.id === id ? { ...h, paid } : h)));
    try {
      await updateHolidayPaid(id, paid);
    } catch (e) {
      setHolidays((prev) => prev.map((h) => (h.id === id ? { ...h, paid: before } : h)));
      alert(`Couldn't change that — has migration 061 been run in Supabase?\n\n${e.message || e}`);
    }
  });

  const setStaffStartDateFn = (name, date) => withSaveState(async () => {
    const key = name.toLowerCase();
    const before = staffStartDates[key];
    setStaffStartDates((prev) => { const next = { ...prev }; if (date) next[key] = date; else delete next[key]; return next; });
    try {
      if (date) await upsertStaffStartDate(name, date); else await deleteStaffStartDate(name);
    } catch (e) {
      setStaffStartDates((prev) => { const next = { ...prev }; if (before) next[key] = before; else delete next[key]; return next; });
      alert("That start date did NOT save — the start dates table hasn't been created in the database yet (run migration 060 in Supabase), or the connection dropped.");
      throw e;
    }
  });

  const addSicknessFn = (name, dateFrom, dateTo, notes) => withSaveState(async () => {
    const entry = { id: uid("sick"), name, dateFrom, dateTo, notes: notes || "" };
    setSickness((prev) => [entry, ...prev]);
    try {
      await insertSickness(entry);
    } catch (e) {
      // Never leave a record on screen that didn't actually save.
      setSickness((prev) => prev.filter((x) => x.id !== entry.id));
      alert("That sickness record did NOT save — the Sickness table hasn't been created in the database yet (run migration 059 in Supabase), or the connection dropped.");
      throw e;
    }
  });
  const removeSicknessFn = (id) => withSaveState(async () => {
    setSickness((prev) => prev.filter((x) => x.id !== id));
    await deleteSickness(id);
  });

  // One record per time someone is late — marking the same person twice in a
  // day is allowed (each time counts).
  const addLatenessFn = (name, date, minutes, notes) => withSaveState(async () => {
    const entry = { id: uid("late"), name, date, minutes: minutes || null, notes: notes || "" };
    setLateness((prev) => [entry, ...prev]);
    try {
      await insertLateness(entry);
    } catch (e) {
      // Never leave a record on screen that didn't actually save.
      setLateness((prev) => prev.filter((x) => x.id !== entry.id));
      alert("That late mark did NOT save — the Lateness table hasn't been created in the database yet (run migration 067 in Supabase), or the connection dropped.");
      throw e;
    }
  });
  const removeLatenessFn = (id) => withSaveState(async () => {
    setLateness((prev) => prev.filter((x) => x.id !== id));
    await deleteLateness(id);
  });

  const removeHolidayFn = (holidayId) => withSaveState(async () => {
    setHolidays((prev) => prev.filter((h) => h.id !== holidayId));
    await deleteHoliday(holidayId);
  });

  const addBonusRateFn = (name, rate, jobTypeIds = []) => withSaveState(async () => {
    const br = { id: uid("br"), name, rate, jobTypeIds };
    setBonusRates((prev) => [...prev, br]);
    await insertBonusRate(br);
  });

  const updateBonusRateFn = (id, rate) => withSaveState(async () => {
    setBonusRates((prev) => prev.map((b) => (b.id === id ? { ...b, rate } : b)));
    await updateBonusRate(id, rate);
  });

  const updateBonusRateJobTypesFn = (id, jobTypeIds) => withSaveState(async () => {
    setBonusRates((prev) => prev.map((b) => (b.id === id ? { ...b, jobTypeIds } : b)));
    await updateBonusRateJobTypes(id, jobTypeIds);
  });

  const removeBonusRateFn = (id) => withSaveState(async () => {
    setBonusRates((prev) => prev.filter((b) => b.id !== id));
    await deleteBonusRate(id);
  });

  // A job added by hand to a month's bonus pot (e.g. an engine rebuild that
  // isn't picked up automatically) — rides along on its bonus type's
  // `adjustments`, so every place that counts the pot picks it up.
  const addBonusAdjustmentFn = (bonusRateId, month, count, description) => withSaveState(async () => {
    const adj = { id: uid("ba"), bonusRateId, month, count, description };
    setBonusRates((prev) => prev.map((b) => (b.id === bonusRateId ? { ...b, adjustments: [...(b.adjustments || []), { id: adj.id, month, count, description }] } : b)));
    await insertBonusAdjustment(adj);
  });

  const removeBonusAdjustmentFn = (bonusRateId, id) => withSaveState(async () => {
    setBonusRates((prev) => prev.map((b) => (b.id === bonusRateId ? { ...b, adjustments: (b.adjustments || []).filter((a) => a.id !== id) } : b)));
    await deleteBonusAdjustment(id);
  });

  // Callers always pass the row's existing id when editing (so this is a
  // true update, not a duplicate) and a freshly generated one only when
  // adding a new person for a month — see StaffWagesSection.
  const staffWagesAuto = useMemo(() => staffWages.map(withPayRule), [staffWages]);

  const upsertStaffWageFn = (wage) => withSaveState(async () => {
    setStaffWages((prev) => (prev.some((w) => w.id === wage.id) ? prev.map((w) => (w.id === wage.id ? wage : w)) : [...prev, wage]));
    await upsertStaffWage(wage);
  });

  const removeStaffWageFn = (id) => withSaveState(async () => {
    setStaffWages((prev) => prev.filter((w) => w.id !== id));
    await deleteStaffWage(id);
  });

  // Corrects a supplier name once it's actually known, on either a delivered
  // purchase (part_price_history) or a still-pending order (stock_batches) —
  // Suppliers tab passes the right one of these depending on the row's kind.
  const updatePriceHistorySupplierFn = (id, supplier) => withSaveState(async () => {
    setPriceHistory((prev) => prev.map((h) => (h.id === id ? { ...h, supplier } : h)));
    await updatePriceHistorySupplier(id, supplier);
  });

  const updateStockBatchSupplierFn = (id, supplier) => withSaveState(async () => {
    setStockBatches((prev) => prev.map((b) => (b.id === id ? { ...b, supplier } : b)));
    await updateStockBatchSupplier(id, supplier);
  });

  const addFixedCostFn = (name, amount) => withSaveState(async () => {
    const fc = { id: uid("fc"), name, amount };
    setFixedCosts((prev) => [...prev, fc]);
    await insertFixedCost(fc);
  });

  const updateFixedCostFn = (id, fields) => withSaveState(async () => {
    setFixedCosts((prev) => prev.map((f) => (f.id === id ? { ...f, ...fields } : f)));
    await updateFixedCost(id, fields);
  });

  const removeFixedCostFn = (id) => withSaveState(async () => {
    setFixedCosts((prev) => prev.filter((f) => f.id !== id));
    await deleteFixedCost(id);
  });

  // Freezing a month saves its whole computed P&L as one JSON snapshot —
  // upserted on month, so re-freezing (a correction found after the fact)
  // just overwrites the same row rather than accumulating duplicates.
  const freezePLSnapshotFn = (month, snapshot) => withSaveState(async () => {
    const existing = plSnapshots.find((s) => s.month === month);
    const row = { id: existing?.id || uid("pls"), month, snapshot, frozenAt: new Date().toISOString() };
    setPlSnapshots((prev) => [...prev.filter((s) => s.month !== month), row]);
    await upsertPLSnapshot(row);
  });
  const unfreezePLSnapshotFn = (id) => withSaveState(async () => {
    setPlSnapshots((prev) => prev.filter((s) => s.id !== id));
    await deletePLSnapshot(id);
  });

  const addBomLineFn = (jtId, partId) => withSaveState(async () => {
    setJobTypes((prev) => prev.map((jt) => {
      if (jt.id !== jtId || jt.bom.some((l) => l.partId === partId)) return jt;
      return { ...jt, bom: [...jt.bom, { partId, qty: 1 }] };
    }));
    await addBomLine(jtId, partId, 1);
  });

  const updateBomQtyFn = (jtId, partId, qty) => withSaveState(async () => {
    setJobTypes((prev) => prev.map((jt) => (jt.id !== jtId ? jt : { ...jt, bom: jt.bom.map((l) => (l.partId === partId ? { ...l, qty } : l)) })));
    await updateBomLine(jtId, partId, qty);
  });

  const removeBomLineFn = (jtId, partId) => withSaveState(async () => {
    setJobTypes((prev) => prev.map((jt) => (jt.id !== jtId ? jt : { ...jt, bom: jt.bom.filter((l) => l.partId !== partId) })));
    await removeBomLine(jtId, partId);
  });

  const updateSettingsField = (patch) => withSaveState(async () => {
    const next = { ...settings, ...patch };
    setSettings(next);
    await saveSettings(next);
  });

  const upsertJobCard = (card) => withSaveState(async () => {
    setJobCards((prev) => {
      const exists = prev.some((c) => c.id === card.id);
      return exists ? prev.map((c) => (c.id === card.id ? card : c)) : [card, ...prev];
    });
    await upsertJobCardRow(card);
  });

  const updateJobCard = (id, patch) => withSaveState(async () => {
    setJobCards((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    await updateJobCardRow(id, patch);
  });

  // For customers who cancel after a job card's already been started —
  // deletes the technician's work record only. The underlying booking (if
  // any) is untouched; office can cancel/delete that separately.
  const removeJobCard = (id) => withSaveState(async () => {
    setJobCards((prev) => prev.filter((c) => c.id !== id));
    await deleteJobCardRow(id);
  });

  // Technician flags extra work found during diagnosis — raw notes only,
  // no price, nothing sent to the customer yet. Office reviews it (see the
  // pending-approvals banner), sets a price, and sends it on.
  const addJobApproval = (jobCardId, bookingId, description) => withSaveState(async () => {
    const approval = { id: uid("ja"), jobCardId, bookingId, description, status: "draft" };
    setJobApprovals((prev) => [approval, ...prev]);
    await insertJobApproval(approval);
  });

  const updateJobApproval = (id, patch) => withSaveState(async () => {
    setJobApprovals((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    await updateJobApprovalRow(id, patch);
  });

  const removeJobApproval = (id) => withSaveState(async () => {
    setJobApprovals((prev) => prev.filter((a) => a.id !== id));
    await deleteJobApproval(id);
  });

  const logout = async () => {
    await fetch("/api/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  };

  if (!ready) {
    return <div style={{ background: "#16181a", color: "#d8d4cc", minHeight: 480, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "ui-monospace, monospace" }}>loading…</div>;
  }

  return (
    <div style={{ "--bg": "#16181a", "--panel": "#1e2124", "--panel2": "#25292c", "--line": "#33383c", "--text": "#e7e3da", "--muted": "#9aa0a6", "--amber": "#f5a623", "--amber2": "#ffcf6b", "--red": "#e2574c", "--green": "#5fb87a", "--blue": "#4a90e2" }} className="wh-root">
      <style>{`
        .wh-root { background: var(--bg); color: var(--text); font-family: var(--font-inter), 'Inter', ui-sans-serif, system-ui, sans-serif; min-height: 100vh; -webkit-tap-highlight-color: transparent; }
        .wh-mono { font-family: ui-monospace, 'SF Mono', Menlo, monospace; }
        /* Room under the last row so the bottom of every page (e.g. the last person's holiday box) can scroll clear of the Dock / window edge. */
        .wh-root { padding-bottom: 120px; }
        .wh-topbar { display:flex; align-items:center; justify-content:space-between; padding:14px 18px; border-bottom:1px solid var(--line); position:sticky; top:0; background:#16181a; z-index:20; }
        /* Phones: the buttons drop to their own line instead of running off the side. */
        @media (max-width: 560px) {
          .wh-topbar { flex-wrap: wrap; gap: 10px; }
          .wh-topbar-tools { width: 100%; flex-wrap: wrap; gap: 8px !important; }
          .wh-topbar-tools > .wh-mono { order: 9; }
          .wh-topbar .wh-modebtn { padding: 10px 11px; }
        }
        .wh-title { font-weight:800; font-size:17px; display:flex; align-items:center; gap:8px; }
        .wh-modeswitch { display:flex; border:1px solid var(--line); border-radius:10px; overflow:hidden; }
        .wh-modebtn { padding:10px 16px; font-size:13px; font-weight:700; background:var(--panel); color:var(--muted); cursor:pointer; display:flex; align-items:center; gap:6px; border:none; }
        .wh-modebtn.active { background: var(--amber); color:#1a1508; }
        .wb-callerbox { padding:14px 18px 0; }
        .wb-callerdropdown { position:absolute; top:calc(100% + 6px); left:0; right:0; z-index:60; padding:8px; max-height:360px; overflow-y:auto; }
        .wb-callerresult { padding:8px; border-radius:8px; cursor:pointer; }
        .wb-callerresult:hover { background: var(--panel2); }
        .wb-callerresult + .wb-callerresult { border-top:1px solid var(--line); margin-top:2px; padding-top:10px; }
        .wb-callerlink { font-size:12px; color:var(--amber2); text-decoration:none; padding:6px 4px; border-radius:6px; }
        .wb-callerlink:hover { background: var(--panel2); }
        .wb-tabs { display:flex; flex-wrap:wrap; gap:2px 1px; padding:8px 8px 0; border-bottom:1px solid var(--line); }
        .wb-tab { padding:7px 8px; font-size:11.5px; font-weight:600; color:var(--muted); border-bottom:2px solid transparent; cursor:pointer; display:flex; align-items:center; gap:3px; white-space:nowrap; }
        .wb-tab.active { color:var(--amber2); border-bottom-color: var(--amber); }
        .wb-cal-layout { display:grid; grid-template-columns: 1fr 340px; gap:18px; }
        .wb-daypanel-close { display:none; }
@media (max-width: 800px) {
  .wb-cal-layout { grid-template-columns: 1fr; }
  .wb-body { padding:12px; }
  .wb-day { min-height:56px; padding:4px; }
  .wb-daypanel { position:fixed; top:0; left:0; bottom:0; width:100%; z-index:45; border-radius:0; overflow-y:auto; transform:translateX(-100%); transition:transform 0.2s ease; visibility:hidden; }
  .wb-daypanel.open { transform:translateX(0); visibility:visible; }
  .wb-daypanel-close { display:flex; background:none; border:1px solid var(--line); border-radius:8px; color:var(--text); cursor:pointer; padding:8px; align-items:center; justify-content:center; }
}
        .wb-panel, .jc-card { background: var(--panel); border:1px solid var(--line); border-radius:12px; padding:16px; }
        .wb-btn, .jc-btn { background: var(--amber); color:#1a1508; font-weight:700; border:none; border-radius:8px; padding:12px 16px; font-size:14px; display:inline-flex; align-items:center; gap:7px; cursor:pointer; min-height:44px; }
        .wb-btn:hover { background: var(--amber2); }
        .wb-btn-ghost, .jc-btn-ghost { background:transparent; border:1px solid var(--line); color:var(--text); border-radius:8px; padding:12px 16px; font-size:14px; display:inline-flex; align-items:center; gap:7px; cursor:pointer; min-height:44px; }
        .jc-btn-sm { background: var(--panel2); border:1px solid var(--line); color:var(--text); border-radius:8px; padding:8px 12px; font-size:13px; display:inline-flex; align-items:center; gap:6px; cursor:pointer; min-height:36px; }
        .wb-input, .wb-select, .wb-textarea, .jc-input, .jc-textarea, .jc-select { width:100%; background: var(--panel2); border:1px solid var(--line); color:var(--text); border-radius:8px; padding:12px 12px; font-size:16px; font-family:inherit; }
        .wb-input:focus, .wb-select:focus, .wb-textarea:focus, .jc-input:focus, .jc-textarea:focus { outline:none; border-color: var(--amber); }
        .wb-label, .jc-label { font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:var(--muted); margin-bottom:5px; display:block; font-weight:600; }
        .wb-day { min-height:78px; min-width:0; overflow:hidden; border:1px solid var(--line); padding:6px; cursor:pointer; }
        .wb-day:hover { background: var(--panel2); }
        .wb-day.selected { border-color: var(--amber); box-shadow: inset 0 0 0 1px var(--amber); }
        .wb-day.today .wb-daynum { color: var(--amber2); }
        .wb-daynum { font-size:11px; color:var(--muted); font-weight:600; }
        .wb-chip, .jc-chip { font-size:10px; background:#2b2410; color:var(--amber2); border-radius:3px; padding:1px 5px; margin-top:3px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .wb-newin { font-size:10px; line-height:1.3; border:2px solid #2979ff; border-radius:4px; padding:3px 5px; margin-top:4px; background:rgba(41,121,255,0.08); overflow:hidden; }
        .wb-newin strong { display:block; font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .wb-newin span { display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--muted); }
        .wb-day-dots { display:none; flex-wrap:wrap; gap:2px; margin-top:4px; }
        .wb-day-dot { width:6px; height:6px; border-radius:50%; background:var(--amber2); flex-shrink:0; }
        .wb-day-more { font-size:8px; color:var(--muted); }
        @media (max-width: 800px) {
          .wb-grid-newin { grid-template-columns: 1fr !important; }
          .wb-grid-newin .wb-day-empty, .wb-weekdays-newin { display:none; }
          .wb-grid-newin .wb-day { min-height:0; }
          .wb-newin { font-size:12px; }
          .wb-newin strong { font-size:13px; }
        }
        @media (max-width: 600px) {
          .wb-day { padding:3px 2px; min-height:40px; }
          .wb-day .wb-chip { display:none; }
          .wb-day .wb-day-dots { display:flex; }
          .wb-daynum { font-size:10px; }
        }
        .wb-badge-low { background:#3a1210; color:var(--red); border:1px solid #5a2320; font-size:10px; padding:2px 7px; border-radius:20px; font-weight:700; }
        .wb-badge-ok { background:#10281a; color:var(--green); border:1px solid #1f4530; font-size:10px; padding:2px 7px; border-radius:20px; font-weight:700; }
        .wb-badge-pending { background:#2b2410; color:var(--amber2); border:1px solid #4a3d18; font-size:10px; padding:2px 7px; border-radius:20px; font-weight:700; white-space:nowrap; }
        .wb-modal-backdrop { position:fixed; inset:0; background:rgba(0,0,0,0.6); display:flex; align-items:flex-start; justify-content:center; padding:30px 14px; z-index:50; overflow-y:auto; }
        .wb-modal { background: var(--panel); border:1px solid var(--line); border-radius:10px; width:100%; max-width:640px; }
        table.wb-table { width:100%; border-collapse:collapse; font-size:13px; }
        table.wb-table th { text-align:left; color:var(--muted); font-size:10px; text-transform:uppercase; letter-spacing:0.08em; padding:8px 10px; border-bottom:1px solid var(--line); }
        table.wb-table td { padding:9px 10px; border-bottom:1px solid #2a2d30; }
        table.wb-table tbody tr:hover { background: var(--panel2); }
        .jc-section-title { font-size:14px; font-weight:800; color:var(--amber2); display:flex; align-items:center; gap:8px; margin-bottom:12px; text-transform:uppercase; letter-spacing:0.04em; }
        .jc-toggle { display:flex; align-items:center; gap:10px; padding:13px 14px; border-radius:8px; border:1px solid var(--line); background: var(--panel2); cursor:pointer; font-size:14px; min-height:48px; }
        .jc-toggle.on { background:#1c2f22; border-color: var(--green); color: var(--green); font-weight:700; }
        .jc-list-item { background: var(--panel); border:1px solid var(--line); border-radius:12px; padding:16px; cursor:pointer; }
        .jc-list-item:active { border-color: var(--amber); }
        .jc-chip.locked { background:#241512; color:var(--red); }
        .jc-chip.w4 { background:#241d10; color:var(--amber2); }
        .req-banner { background:#241512; border:1px solid #4a2420; color: var(--red); border-radius:8px; padding:10px 12px; font-size:12px; display:flex; align-items:center; gap:8px; }
        .req-banner.ok { background:#10281a; border-color:#1f4530; color: var(--green); }
        .print-job-card { display: none; }
        .print-job-cards { display: none; }
        .print-still-to-finish { display: none; }
        .print-outstanding-parts { display: none; }
        .print-wages-statement { display: none; }
        .print-stocktake { display: none; }
        .print-work-pack { display: none; }
        @media print {
          body * { visibility: hidden; }
          .print-job-card, .print-job-card *,
          .print-job-cards, .print-job-cards *,
          .print-still-to-finish, .print-still-to-finish *,
          .print-outstanding-parts, .print-outstanding-parts *,
          .print-wages-statement, .print-wages-statement *,
          .print-stocktake, .print-stocktake * { visibility: visible; }
          .print-work-pack, .print-work-pack * { visibility: visible; }
          .print-job-card { display: block; position: absolute; top: 0; left: 0; width: 100%; }
          .print-job-cards { display: block; position: absolute; top: 0; left: 0; width: 100%; }
          .print-still-to-finish { display: block; position: absolute; top: 0; left: 0; width: 100%; }
          .print-outstanding-parts { display: block; position: absolute; top: 0; left: 0; width: 100%; }
          .print-wages-statement { display: block; position: absolute; top: 0; left: 0; width: 100%; }
          .print-stocktake { display: block; position: absolute; top: 0; left: 0; width: 100%; }
          .print-work-pack { display: block; position: absolute; top: 0; left: 0; width: 100%; }
          .print-stocktake thead { display: table-header-group; }
          .print-stocktake tr { break-inside: avoid; page-break-inside: avoid; }
          /* Hidden isn't gone: visibility:hidden keeps the whole app's height, which
             printed as blank extra pages after the job card. Take everything
             except the printouts (and the wrappers they sit inside) out of the
             layout entirely. */
          html, body { height: auto !important; min-height: 0 !important; overflow: visible !important; }
          .wh-root { height: auto !important; min-height: 0 !important; overflow: visible !important; }
          .wh-root *:not([class^="print-"]):not([class^="print-"] *):not(:has([class^="print-"])) { display: none !important; }
          /* A job card is a single sheet — never spill onto a second page. */
          .print-job-card, .print-job-card-page { max-height: 94vh; overflow: hidden; }
          .print-job-card-page { page-break-inside: avoid; break-inside: avoid; }
          .print-job-card-page { page-break-after: always; break-after: page; }
          .print-job-card-page:last-child { page-break-after: auto; break-after: auto; }
          /* Workshop pack: one A4 page each — work job card, job breakdown, tick sheet. */
          .print-work-pack-page { max-height: 94vh; overflow: hidden; page-break-inside: avoid; break-inside: avoid; page-break-after: always; break-after: page; }
          .print-work-pack-page:last-child { page-break-after: auto; break-after: auto; }
        }
      `}</style>

      <div className="wh-topbar">
        <div className="wh-title"><Wrench size={20} color="var(--amber)" /> Workshop Hub</div>
        <div className="wh-topbar-tools" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ fontSize: 11, color: "var(--muted)" }} className="wh-mono">{saveState === "saving" ? "saving…" : saveState === "saved" ? "saved ✓" : " "}</div>
          <div className="wh-modeswitch">
            <button className={`wh-modebtn ${mode === "office" ? "active" : ""}`} onClick={() => setMode("office")}><Building2 size={14} /> Office</button>
            <button className={`wh-modebtn ${mode === "workshop" ? "active" : ""}`} onClick={() => setMode("workshop")}><LayoutGrid size={14} /> Workshop</button>
          </div>
          <RefreshButton mode={mode} setMode={setMode} saving={saveState === "saving"} />
          <button className="wb-btn-ghost" style={{ padding: "8px 10px", minHeight: "auto" }} onClick={logout} title="Log out"><LogOut size={14} /></button>
        </div>
      </div>

      <TechHoursHost jobTypes={jobTypes} />

      {mode === "office" ? (
        <OfficeMode
          parts={parts} jobTypes={jobTypes}
          addPart={addPart} removePart={removePart} updatePartField={updatePartField}
          addJobType={addJobTypeFn} renameJobType={renameJobTypeFn} updateJobTypeColor={updateJobTypeColorFn}
          addBomLine={addBomLineFn} updateBomQty={updateBomQtyFn} removeBomLine={removeBomLineFn}
          brands={brands} addBrand={addBrandFn} removeBrand={removeBrandFn} renameBrand={renameBrandFn} updateJobTypeBrand={updateJobTypeBrandFn} removeJobType={removeJobTypeFn}
          updateJobTypeStandardPrice={updateJobTypeStandardPriceFn}
          updateJobTypeLabourHours={updateJobTypeLabourHoursFn}
          updateJobTypePublicBookable={updateJobTypePublicBookableFn}
          updateJobTypeInvoiceDescription={updateJobTypeInvoiceDescriptionFn}
          customJobTypes={customJobTypes}
          holidays={holidays} addHoliday={addHolidayFn} removeHoliday={removeHolidayFn} setHolidayPaid={setHolidayPaidFn}
          sickness={sickness} addSickness={addSicknessFn} removeSickness={removeSicknessFn}
          lateness={lateness} addLateness={addLatenessFn} removeLateness={removeLatenessFn}
          staffStartDates={staffStartDates} setStaffStartDate={setStaffStartDateFn}
          bonusRates={bonusRates} addBonusRate={addBonusRateFn} updateBonusRate={updateBonusRateFn} updateBonusRateJobTypes={updateBonusRateJobTypesFn} removeBonusRate={removeBonusRateFn}
          addBonusAdjustment={addBonusAdjustmentFn} removeBonusAdjustment={removeBonusAdjustmentFn}
          staffWages={staffWagesAuto} upsertStaffWage={upsertStaffWageFn} removeStaffWage={removeStaffWageFn}
          fixedCosts={fixedCosts} addFixedCost={addFixedCostFn} updateFixedCost={updateFixedCostFn} removeFixedCost={removeFixedCostFn}
          plSnapshots={plSnapshots} freezePLSnapshot={freezePLSnapshotFn} unfreezePLSnapshot={unfreezePLSnapshotFn}
          bookings={bookings.filter((b) => !b.customerCancelled)} allBookings={bookings} addBooking={addBooking} removeBooking={removeBooking} updateBooking={updateBooking}
          addBookingExtraCost={addBookingExtraCost} removeBookingExtraCost={removeBookingExtraCost}
          settings={settings} updateSettingsField={updateSettingsField}
          stockRows={stockRows} lowStockItems={lowStockItems} receiveStock={receiveStock}
          stockBatches={stockBatches} orderStock={orderStock} deliverStock={deliverStock} cancelOrder={cancelOrder} amendOrder={amendOrder} amendDeliveredOrder={amendDeliveredOrder}
          priceHistory={priceHistory} recordPrice={recordPrice}
          updatePriceHistorySupplier={updatePriceHistorySupplierFn} updateStockBatchSupplier={updateStockBatchSupplierFn}
          auditLog={auditLog} addAuditLog={addAuditLog}
          pendingReorder={pendingReorder} showReorderAlert={showReorderAlert}
          setShowReorderAlert={setShowReorderAlert} setDismissedReorderIds={setDismissedReorderIds}
          partsNotInTomorrow={partsNotInTomorrow} showForecastAlert={showForecastAlert} dismissForecastAlert={dismissForecastAlert}
          autoPartsIn={autoPartsIn} ingeniumStockRows={ingeniumStockRows} shortfallByPart={shortfallByPart}
          jobCards={jobCards} jobApprovals={jobApprovals} updateJobApproval={updateJobApproval} removeJobApproval={removeJobApproval}
          suppliers={suppliers} addSupplier={addSupplierFn} updateSupplierField={updateSupplierFn} removeSupplier={removeSupplierFn}
          supplierInvoices={supplierInvoices} updateSupplierInvoiceField={updateSupplierInvoiceFn} removeSupplierInvoice={removeSupplierInvoiceFn}
          quotes={quotes} updateQuoteField={updateQuoteFn} removeQuote={removeQuoteFn}
        />
      ) : (
        <WorkshopMode
          bookings={bookings.filter((b) => !b.customerCancelled)} jobTypes={jobTypes} parts={parts} settings={settings}
          jobCards={jobCards} upsertJobCard={upsertJobCard} updateJobCard={updateJobCard} removeJobCard={removeJobCard} updateBooking={updateBooking}
          jobApprovals={jobApprovals} addJobApproval={addJobApproval} removeJobApproval={removeJobApproval}
        />
      )}
    </div>
  );
}

// ============================================================
// OFFICE MODE (reception / desktop)
// ============================================================
function OfficeMode({
  parts, jobTypes, addPart, removePart, updatePartField, addJobType, renameJobType, updateJobTypeColor, addBomLine, updateBomQty, removeBomLine,
  bookings, allBookings, addBooking, removeBooking, updateBooking, addBookingExtraCost, removeBookingExtraCost, settings, updateSettingsField, stockRows, lowStockItems, receiveStock,
  stockBatches, orderStock, deliverStock, cancelOrder, amendOrder, amendDeliveredOrder,
  priceHistory, recordPrice, pendingReorder, showReorderAlert, setShowReorderAlert, setDismissedReorderIds,
  updatePriceHistorySupplier, updateStockBatchSupplier,
  auditLog, addAuditLog,
  partsNotInTomorrow, showForecastAlert, dismissForecastAlert, autoPartsIn, ingeniumStockRows, shortfallByPart,
  jobCards, jobApprovals, updateJobApproval, removeJobApproval,
  brands, addBrand, removeBrand, renameBrand, updateJobTypeBrand, removeJobType, updateJobTypeStandardPrice, updateJobTypeLabourHours, updateJobTypePublicBookable, updateJobTypeInvoiceDescription, customJobTypes,
  holidays, addHoliday, removeHoliday, setHolidayPaid, sickness, addSickness, removeSickness, lateness, addLateness, removeLateness, staffStartDates, setStaffStartDate,
  bonusRates, addBonusRate, updateBonusRate, updateBonusRateJobTypes, removeBonusRate, addBonusAdjustment, removeBonusAdjustment,
  staffWages, upsertStaffWage, removeStaffWage,
  fixedCosts, addFixedCost, updateFixedCost, removeFixedCost,
  plSnapshots, freezePLSnapshot, unfreezePLSnapshot,
  suppliers, addSupplier, updateSupplierField, removeSupplier,
  supplierInvoices, updateSupplierInvoiceField, removeSupplierInvoice,
  quotes, updateQuoteField, removeQuote,
}) {
  const [tab, setTab] = useState("calendar");
  const [monthCursor, setMonthCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [selectedDay, setSelectedDay] = useState(todayISO());
  const [showNewBooking, setShowNewBooking] = useState(false);
  const [showProvisionalBooking, setShowProvisionalBooking] = useState(false);
  const [rebookOpen, setRebookOpen] = useState(false);
  const [rebookSeed, setRebookSeed] = useState(null);
  const [editingBooking, setEditingBooking] = useState(null);
  const [printJob, setPrintJob] = useState(null);
  const [printJobs, setPrintJobs] = useState(null);
  const [printStillToFinish, setPrintStillToFinish] = useState(false);
  const [printVehicles, setPrintVehicles] = useState(false);
  const [printOutstandingParts, setPrintOutstandingParts] = useState(false);
  const [printWagesMonth, setPrintWagesMonth] = useState(null);
  const [bookingRequests, setBookingRequests] = useState([]);
  // "Who's calling?" — lets office staff check an incoming caller's number
  // against past bookings before or during the call, and falls back to a
  // few external lookup links when the number isn't in the system at all.
  const [callerQuery, setCallerQuery] = useState("");
  const [callerBoxOpen, setCallerBoxOpen] = useState(false);
  // "Find a customer by reg" — searches every booking ever taken (not just
  // current ones), ignoring spaces and case, so "sd02bar" finds "SD02 BAR".
  const [regQuery, setRegQuery] = useState("");
  const [regBoxOpen, setRegBoxOpen] = useState(false);
  // Set while converting a pending request into a real booking — prefills
  // NewBookingModal without treating it as an edit, and tells the onSave
  // handler below which request to mark converted once it's saved.
  const [acceptingRequest, setAcceptingRequest] = useState(null);
  // Jumped to from the Calendar's "Customer cancelled" flow — set to the
  // freed date so the Cancellations tab can scroll straight to that row
  // instead of making office hunt for it in the list.
  const [cancellationFocusDate, setCancellationFocusDate] = useState(null);
  const openCancellationsForDate = (date) => { setCancellationFocusDate(date); setTab("cancellations"); };
  const openCancellationsCount = useMemo(() => allBookings.filter((b) => b.customerCancelled && !b.cancellationFilled).length, [allBookings]);

  // Public /book submissions land in booking_requests, not bookings — this
  // is the one place office actually sees them, since nothing auto-converts
  // a request into a real booking. Refetched on mount and after every
  // accept/decline rather than realtime, since this is a low-volume,
  // session-gated admin table rather than one of the anon-RLS tables the
  // rest of the app subscribes to.
  const refreshBookingRequests = () => {
    fetch("/api/office/booking-requests")
      .then((r) => r.json())
      .then((d) => setBookingRequests(d.requests || []))
      .catch(() => {});
  };
  useEffect(() => {
    refreshBookingRequests();
    window.addEventListener(REQUESTS_CHANGED, refreshBookingRequests);
    return () => window.removeEventListener(REQUESTS_CHANGED, refreshBookingRequests);
  }, []);

  // Pull invoice totals back from Zoho (edits, nils, voids) on opening and
  // every 10 minutes; changed bookings arrive through the realtime feed.
  useEffect(() => {
    const sync = () => fetch("/api/office/zoho-invoice/sync", { method: "POST" }).catch(() => {});
    sync();
    const timer = setInterval(sync, 10 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  // Permanently deletes a website request (duplicates, junk). The request
  // itself can't come back, but what it said and why it went is written to
  // Corrections & Deletions so it isn't just gone without trace.
  const deleteRequest = (req) => {
    const reason = promptReason(`Permanently delete the request from ${req.name}${req.reg ? ` (${req.reg})` : ""}? Why? (e.g. "duplicate") — it will be recorded in Corrections & Deletions.`);
    if (reason === null) return;
    fetch("/api/office/booking-requests", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: req.id }),
    }).then((r) => {
      if (!r.ok) alert("Couldn't delete that request — try again.");
      else addAuditLog(
        `Deleted website booking request: ${[req.name, req.reg, req.phone, req.email].filter(Boolean).join(", ")} — wanted ${req.date ? fmtDate(req.date) : "no date"}, ${(req.requirements || []).join(", ") || "no job given"}${req.symptoms ? ` — "${req.symptoms}"` : ""}`,
        reason
      );
      refreshBookingRequests();
    });
  };

  // "Offer another date": hold the offered day as a provisional booking (white
  // on the calendar, counts toward the day) and open the WhatsApp offer. The
  // request stays in Booking Requests until office confirms it, in case the
  // customer comes back with a problem. Offering again moves the same hold.
  const offerRequestDate = (req, newDate) => {
    if (!newDate) return;
    const jt = jobTypes.find((j) => (req.requirements || []).some((r) => r.toLowerCase() === j.name.toLowerCase()));
    window.open(whatsappLink(req.phone, offerDateMessage(req, newDate)), "_blank");
    const offerLine = `Offered ${fmtDate(newDate)} instead of ${req.date ? fmtDate(req.date) : "the date asked for"} — awaiting customer reply.`;
    const held = diaryBookingFor(req, bookings);
    if (held?.provisional) {
      const kept = (held.symptoms || "").split("\n").filter((l) => l && !l.startsWith("Offered "));
      updateBooking(held.id, { date: newDate, symptoms: [...kept, offerLine].join("\n") });
      return;
    }
    if (!jt) {
      alert(`Couldn't match "${(req.requirements || []).join(", ") || "this request"}" to a job type, so no provisional hold was made. Add the hold with the Provisional button on the Calendar.`);
      return;
    }
    const price = Number(jt.standardPrice) || 0;
    addBooking({
      business: req.business, reg: req.reg || "", vehicleModel: "", customerName: req.name || req.reg || "", phone: req.phone || "", email: req.email || "",
      symptoms: [req.is_non_runner ? "NON-RUNNER" : null, req.symptoms || null, offerLine].filter(Boolean).join("\n"),
      jobTypeId: jt.id, date: newDate, days: defaultDaysForJobType(jt, brands) || MIN_BOOKING_DAYS,
      jobValue: price, labourCost: 0, transportCost: 0,
      jobTypePrices: price > 0 ? [{ jobTypeId: jt.id, price }] : [],
      pickupRequired: false, pickupAddress: req.address || "", postcode: "", distanceMiles: null,
      provisional: true,
    }, { id: holdIdFor(req) });
  };

  const declineRequest = (id) => {
    fetch("/api/office/booking-requests", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "declined" }),
    }).then(refreshBookingRequests);
  };

  // Jumps to a booking's day on the Calendar tab — shared by the Jobs
  // table and the Profitability tab's outstanding-pricing list, so
  // clicking either one lands you on the same booking the same way.
  const openBookingOnCalendar = (b) => {
    setMonthCursor(new Date(new Date(b.date).getFullYear(), new Date(b.date).getMonth(), 1));
    setSelectedDay(b.date);
    setTab("calendar");
  };

  // Matches for the "Who's calling?" box — needs at least 3 digits typed
  // before it searches, so it doesn't dump the whole booking list on a
  // single keystroke. Most recent visit first.
  const callerDigits = normalizePhone(callerQuery);
  const callerMatches = useMemo(() => {
    if (callerDigits.length < 3) return [];
    return bookings
      .filter((b) => normalizePhone(b.phone).includes(callerDigits))
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 8);
  }, [bookings, callerDigits]);

  const normReg = (r) => String(r || "").replace(/\s+/g, "").toUpperCase();
  const regNeedle = normReg(regQuery);
  const regMatches = useMemo(() => {
    if (regNeedle.length < 2) return [];
    return allBookings
      .filter((b) => normReg(b.reg).includes(regNeedle) || (regNeedle.length >= 3 && String(b.customerName || "").toUpperCase().replace(/\s+/g, "").includes(regNeedle)))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      .slice(0, 10);
  }, [allBookings, regNeedle]);

  // Fires the OS print dialog the moment a new booking is saved — each job
  // card then lands in a physical pile at reception for the next available
  // tech to pick up, one card per booking taken.
  useEffect(() => {
    if (!printJob) return;
    const t = setTimeout(() => window.print(), 50);
    const clear = () => setPrintJob(null);
    window.addEventListener("afterprint", clear);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", clear); };
  }, [printJob]);

  // Same pattern, for reprinting several job cards at once from the Jobs
  // tab (e.g. every car currently in) — one physical stack in one go
  // instead of opening and printing each booking one at a time.
  useEffect(() => {
    if (!printJobs || printJobs.length === 0) return;
    const t = setTimeout(() => window.print(), 50);
    const clear = () => setPrintJobs(null);
    window.addEventListener("afterprint", clear);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", clear); };
  }, [printJobs]);

  // Same pattern again, for the daily "jobs still to finish" sheet.
  useEffect(() => {
    if (!printStillToFinish) return;
    const t = setTimeout(() => window.print(), 50);
    const clear = () => setPrintStillToFinish(false);
    window.addEventListener("afterprint", clear);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", clear); };
  }, [printStillToFinish]);

  // Same pattern again, for the daily "vehicles in the workshop" list.
  useEffect(() => {
    if (!printVehicles) return;
    const t = setTimeout(() => window.print(), 50);
    const clear = () => setPrintVehicles(false);
    window.addEventListener("afterprint", clear);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", clear); };
  }, [printVehicles]);

  // Same pattern again, for the daily "outstanding parts" sheet.
  useEffect(() => {
    if (!printOutstandingParts) return;
    const t = setTimeout(() => window.print(), 50);
    const clear = () => setPrintOutstandingParts(false);
    window.addEventListener("afterprint", clear);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", clear); };
  }, [printOutstandingParts]);

  // Same pattern again, for the end-of-month wages & commission statement.
  useEffect(() => {
    if (!printWagesMonth) return;
    const t = setTimeout(() => window.print(), 50);
    const clear = () => setPrintWagesMonth(null);
    window.addEventListener("afterprint", clear);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", clear); };
  }, [printWagesMonth]);

  return (
    <div>
      <div className="wb-callerbox" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <div style={{ position: "relative", maxWidth: 320, width: "100%" }}>
          <Search size={14} color="var(--muted)" style={{ position: "absolute", left: 12, top: 14 }} />
          <input
            className="wb-input"
            style={{ paddingLeft: 34 }}
            placeholder="Find a customer — type their reg…"
            value={regQuery}
            onChange={(e) => setRegQuery(e.target.value)}
            onFocus={() => setRegBoxOpen(true)}
            onBlur={() => setTimeout(() => setRegBoxOpen(false), 150)}
          />
          {regBoxOpen && regNeedle.length >= 2 && (
            <div className="wb-callerdropdown wb-panel">
              {regMatches.length > 0 ? (
                regMatches.map((b) => (
                  <div
                    key={b.id}
                    className="wb-callerresult"
                    onMouseDown={() => { if (b.customerCancelled) openCancellationsForDate(b.date); else openBookingOnCalendar(b); setRegQuery(""); setRegBoxOpen(false); }}
                  >
                    <div style={{ fontWeight: 600 }}>
                      {b.reg || "(no reg)"} <span style={{ fontWeight: 400, color: "var(--muted)" }}>— {b.customerName || "(no name)"}</span>
                      {b.customerCancelled && <span style={{ marginLeft: 6, fontSize: 10, color: "var(--red)", fontWeight: 700 }}>CANCELLED</span>}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>
                      {[b.vehicleModel, jobTypes.find((j) => j.id === b.jobTypeId)?.name].filter(Boolean).join(" · ")}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>{fmtDate(b.date)}{b.phone ? ` · ${b.phone}` : ""}{b.completed ? " · collected" : b.workshopCompleted ? " · done" : b.arrived ? " · in the workshop" : ""}</div>
                  </div>
                ))
              ) : (
                <div style={{ fontSize: 12, color: "var(--muted)", padding: 4 }}>No booking found for that reg.</div>
              )}
            </div>
          )}
        </div>
        <div style={{ position: "relative", maxWidth: 320, width: "100%" }}>
          <Phone size={14} color="var(--muted)" style={{ position: "absolute", left: 12, top: 14 }} />
          <input
            className="wb-input"
            style={{ paddingLeft: 34 }}
            placeholder="Who's calling? Type their number…"
            value={callerQuery}
            onChange={(e) => setCallerQuery(e.target.value)}
            onFocus={() => setCallerBoxOpen(true)}
            onBlur={() => setTimeout(() => setCallerBoxOpen(false), 150)}
          />
          {callerBoxOpen && callerDigits.length >= 3 && (
            <div className="wb-callerdropdown wb-panel">
              {callerMatches.length > 0 ? (
                callerMatches.map((b) => (
                  <div
                    key={b.id}
                    className="wb-callerresult"
                    onMouseDown={() => { openBookingOnCalendar(b); setCallerQuery(""); setCallerBoxOpen(false); }}
                  >
                    <div style={{ fontWeight: 600 }}>{b.customerName || "(no name)"}</div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>{b.reg} · {b.date} · {b.phone}</div>
                    {b.symptoms && <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>{b.symptoms}</div>}
                  </div>
                ))
              ) : (
                <div style={{ padding: 4 }}>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 8 }}>
                    No matching booking. There's no reliable free service to auto-identify a UK mobile — try these instead:
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <a className="wb-callerlink" href={`https://www.google.com/search?q=${encodeURIComponent(callerQuery)}`} target="_blank" rel="noreferrer">Google search the number</a>
                    <a className="wb-callerlink" href={`https://wa.me/${callerDigits.startsWith("0") ? "44" + callerDigits.slice(1) : callerDigits}`} target="_blank" rel="noreferrer">Check WhatsApp (name/photo if they're on it)</a>
                    <a className="wb-callerlink" href={`https://www.truecaller.com/search/gb/${callerDigits}`} target="_blank" rel="noreferrer">Truecaller web lookup</a>
                    <a className="wb-callerlink" href={`https://www.192.com/search/telephone/results/?number=${callerDigits}`} target="_blank" rel="noreferrer">192.com lookup</a>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="wb-tabs">
        {[["calendar", "Calendar", Calendar], ["jobs", "Jobs", List], ["requests", "Booking Requests", Inbox], ["cancellations", "Cancellations", CalendarX], ["stock", "Stock & Reorder", Package], ["ingstock", "Ingenium Stock", Package], ["quotes", "Quotes", Receipt], ["chainbelt", "Chain & Belt Quote", Wrench], ["supplierinvoices", "Supplier Invoices", FileText], ["suppliers", "Suppliers", Truck], ["jobtypes", "Job Types", ListChecks], ["holidays", "Holidays", Sun], ["sickness", "Sickness", Thermometer], ["wages", "Wages Report", Receipt], ["forecast", "Forecast", TrendingUp], ["monthly", "Monthly Totals", BarChart3], ["profitability", "Profitability", PoundSterling], ["audit", "Corrections & Deletions", History], ["settings", "Settings", SettingsIcon]].map(([key, label, Icon]) => (
          <div key={key} className={`wb-tab ${tab === key ? "active" : ""}`} onClick={() => setTab(key)}>
            <Icon size={14} /> {label}
            {key === "stock" && lowStockItems.length > 0 && <span className="wb-badge-low" style={{ marginLeft: 4 }}>{lowStockItems.length}</span>}
            {key === "requests" && bookingRequests.length > 0 && <span className="wb-badge-low" style={{ marginLeft: 4 }}>{bookingRequests.length}</span>}
            {key === "cancellations" && openCancellationsCount > 0 && <span className="wb-badge-low" style={{ marginLeft: 4 }}>{openCancellationsCount}</span>}
            {key === "supplierinvoices" && supplierInvoices.filter((i) => i.status === "needs_review").length > 0 && (
              <span className="wb-badge-low" style={{ marginLeft: 4 }}>{supplierInvoices.filter((i) => i.status === "needs_review").length}</span>
            )}
            {key === "quotes" && quotes.filter((q) => q.status === "needs_review").length > 0 && (
              <span className="wb-badge-low" style={{ marginLeft: 4 }}>{quotes.filter((q) => q.status === "needs_review").length}</span>
            )}
          </div>
        ))}
      </div>
      <div className="wb-body">
        {["calendar", "stock", "ingstock"].includes(tab) && <OilOrderBanner rows={stockRows} />}
        {tab === "calendar" && (
          <CalendarTab monthCursor={monthCursor} setMonthCursor={setMonthCursor} bookings={bookings} selectedDay={selectedDay} setSelectedDay={setSelectedDay}
            onNewBooking={() => setShowNewBooking(true)} onProvisionalBooking={() => setShowProvisionalBooking(true)} onRebook={(seed) => { setRebookSeed(seed || null); setRebookOpen(true); }} onEditBooking={(b) => setEditingBooking(b)} onPrintJob={setPrintJob}
            jobTypes={jobTypes} parts={parts} settings={settings} removeBooking={removeBooking} updateBooking={updateBooking}
            addBookingExtraCost={addBookingExtraCost} removeBookingExtraCost={removeBookingExtraCost}
            jobCards={jobCards} jobApprovals={jobApprovals} updateJobApproval={updateJobApproval} removeJobApproval={removeJobApproval}
            holidays={holidays} onOpenCancellations={openCancellationsForDate} autoPartsIn={autoPartsIn} brands={brands} addBooking={addBooking} />
        )}
        {tab === "cancellations" && (
          <CancellationsTab
            allBookings={allBookings} jobTypes={jobTypes} updateBooking={updateBooking}
            onOpenBooking={openBookingOnCalendar} focusDate={cancellationFocusDate} clearFocusDate={() => setCancellationFocusDate(null)}
          />
        )}
        {tab === "jobs" && (
          <JobsTableTab
            bookings={bookings} jobTypes={jobTypes} parts={parts} updateBooking={updateBooking}
            onOpenBooking={openBookingOnCalendar}
            onPrintSelected={setPrintJobs}
            onPrintStillToFinish={() => setPrintStillToFinish(true)}
            onPrintVehicles={() => setPrintVehicles(true)}
          />
        )}
        {tab === "requests" && (
          <BookingRequestsTab
            requests={bookingRequests} jobTypes={jobTypes} bookings={bookings} holidays={holidays}
            onAccept={(req) => setAcceptingRequest(req)}
            onDecline={(req) => {
              const held = diaryBookingFor(req, bookings);
              const hold = held?.provisional ? held : null;
              if (!confirm(`Decline the request from ${req.name}?${hold ? ` The day held on ${fmtDate(hold.date)} will be taken out of the diary.` : ""}`)) return;
              if (hold) removeBooking(hold.id);
              declineRequest(req.id);
            }}
            onConfirmHold={(req, hold) => { if (confirm(`Customer confirmed? This books ${req.name} in on ${fmtDate(hold.date)} and clears the request.`)) updateBooking(hold.id, { provisional: false }); }}
            onClearRequest={(req) => { if (confirm(`Clear the request from ${req.name}? The booking stays in the diary.`)) markRequestConverted(req.id).then(refreshBookingRequests); }}
            onDelete={deleteRequest}
            onOfferDate={offerRequestDate}
            onRefresh={refreshBookingRequests}
          />
        )}
        {tab === "stock" && (
          <StockTab bookings={bookings} stockRows={stockRows} jobTypes={jobTypes} receiveStock={receiveStock} updatePartField={updatePartField} removePart={removePart}
            stockBatches={stockBatches} orderStock={orderStock} deliverStock={deliverStock} cancelOrder={cancelOrder} amendOrder={amendOrder} amendDeliveredOrder={amendDeliveredOrder}
            priceHistory={priceHistory} recordPrice={recordPrice} brands={brands} addBrand={addBrand} removeBrand={removeBrand} renameBrand={renameBrand}
            addAuditLog={addAuditLog} onPrintOutstandingParts={() => setPrintOutstandingParts(true)} />
        )}
        {tab === "ingstock" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <IngeniumStockSummary rows={ingeniumStockRows} shortfallByPart={shortfallByPart} />
            <IngeniumMasterStock rows={ingeniumStockRows} receiveStock={receiveStock} addAuditLog={addAuditLog} />
            <StockTab bookings={bookings} stockRows={ingeniumStockRows} jobTypes={jobTypes} receiveStock={receiveStock} updatePartField={updatePartField} removePart={removePart}
              stockBatches={stockBatches} orderStock={orderStock} deliverStock={deliverStock} cancelOrder={cancelOrder} amendOrder={amendOrder} amendDeliveredOrder={amendDeliveredOrder}
              priceHistory={priceHistory} recordPrice={recordPrice} brands={brands} addBrand={addBrand} removeBrand={removeBrand} renameBrand={renameBrand}
              addAuditLog={addAuditLog} onPrintOutstandingParts={() => setPrintOutstandingParts(true)} />
          </div>
        )}
        {tab === "quotes" && (
          <QuotesTab quotes={quotes} updateQuoteField={updateQuoteField} removeQuote={removeQuote} />
        )}
        {tab === "chainbelt" && <ChainBeltTab jobTypes={jobTypes} />}
        {tab === "supplierinvoices" && (
          <SupplierInvoicesTab
            suppliers={suppliers} addSupplier={addSupplier} updateSupplierField={updateSupplierField} removeSupplier={removeSupplier}
            supplierInvoices={supplierInvoices} updateSupplierInvoiceField={updateSupplierInvoiceField} removeSupplierInvoice={removeSupplierInvoice}
            stockBatches={stockBatches} parts={parts}
          />
        )}
        {tab === "suppliers" && (
          <SuppliersTab priceHistory={priceHistory} parts={parts} brands={brands} jobTypes={jobTypes} stockBatches={stockBatches}
            updatePriceHistorySupplier={updatePriceHistorySupplier} updateStockBatchSupplier={updateStockBatchSupplier} />
        )}
        {tab === "jobtypes" && (
          <JobTypesTab jobTypes={jobTypes} parts={parts} bookings={bookings} addPart={addPart} addJobType={addJobType} renameJobType={renameJobType}
            updateJobTypeColor={updateJobTypeColor} addBomLine={addBomLine} updateBomQty={updateBomQty} removeBomLine={removeBomLine}
            brands={brands} updateJobTypeBrand={updateJobTypeBrand} removeJobType={removeJobType}
            updateJobTypeStandardPrice={updateJobTypeStandardPrice} updateJobTypeLabourHours={updateJobTypeLabourHours} updateJobTypePublicBookable={updateJobTypePublicBookable} updateJobTypeInvoiceDescription={updateJobTypeInvoiceDescription} />
        )}
        {tab === "holidays" && (
          <HolidaysTab holidays={holidays} addHoliday={addHoliday} removeHoliday={removeHoliday} setHolidayPaid={setHolidayPaid} staffStartDates={staffStartDates} setStaffStartDate={setStaffStartDate} />
        )}
        {tab === "wages" && (
          <ProfitabilityGate>
            <WagesReportTab holidays={holidays} sickness={sickness} />
          </ProfitabilityGate>
        )}
        {tab === "sickness" && (
          <ProfitabilityGate>
            <SicknessTab sickness={sickness} addSickness={addSickness} removeSickness={removeSickness} lateness={lateness} addLateness={addLateness} removeLateness={removeLateness} />
          </ProfitabilityGate>
        )}
        {tab === "forecast" && (
          <ProfitabilityGate>
            <ForecastTab bookings={bookings} jobTypes={jobTypes} parts={parts} bonusRates={bonusRates} staffWages={staffWages} settings={settings} onOpenBooking={openBookingOnCalendar} />
          </ProfitabilityGate>
        )}
        {tab === "monthly" && (
          <ProfitabilityGate>
            <MonthlyTotalsTab bookings={bookings} jobTypes={jobTypes} parts={parts} settings={settings} staffWages={staffWages} bonusRates={bonusRates} fixedCosts={fixedCosts} plSnapshots={plSnapshots} />
          </ProfitabilityGate>
        )}
        {tab === "profitability" && (
          <ProfitabilityGate>
            <ProfitabilityTab
              holidays={holidays} sickness={sickness}
              bookings={bookings} jobTypes={jobTypes} parts={parts} settings={settings} updateBooking={updateBooking}
              addBookingExtraCost={addBookingExtraCost} removeBookingExtraCost={removeBookingExtraCost}
              bonusRates={bonusRates} addBonusRate={addBonusRate} updateBonusRate={updateBonusRate} updateBonusRateJobTypes={updateBonusRateJobTypes} removeBonusRate={removeBonusRate}
              addBonusAdjustment={addBonusAdjustment} removeBonusAdjustment={removeBonusAdjustment}
              staffWages={staffWages} upsertStaffWage={upsertStaffWage} removeStaffWage={removeStaffWage}
              onPrintWagesStatement={setPrintWagesMonth}
              fixedCosts={fixedCosts} addFixedCost={addFixedCost} updateFixedCost={updateFixedCost} removeFixedCost={removeFixedCost}
              plSnapshots={plSnapshots} freezePLSnapshot={freezePLSnapshot} unfreezePLSnapshot={unfreezePLSnapshot}
            />
          </ProfitabilityGate>
        )}
        {tab === "audit" && (
          <ProfitabilityGate>
            <AuditLogTab auditLog={auditLog} />
          </ProfitabilityGate>
        )}
        {tab === "settings" && <SettingsTab settings={settings} updateSettingsField={updateSettingsField} />}
      </div>
      {showProvisionalBooking && (
        <ProvisionalBookingModal
          jobTypes={jobTypes} brands={brands} defaultDate={selectedDay}
          onClose={() => setShowProvisionalBooking(false)}
          onSave={(b) => { addBooking(b); setShowProvisionalBooking(false); setSelectedDay(b.date); }}
        />
      )}
      {rebookOpen && (
        <RebookModal
          bookings={bookings} jobTypes={jobTypes} brands={brands} parts={parts} stockRows={stockRows} defaultDate={selectedDay} seed={rebookSeed}
          onClose={() => { setRebookOpen(false); setRebookSeed(null); }}
          onSave={(b) => {
            const warn = workloadWarning(bookings, jobTypes, { ...b, id: "__new" });
            if (warn && !window.confirm(`${warn}\n\nBook it anyway?`)) return;
            addBooking(b);
            setPrintJob(b);
            if (b.phone && b.jobValue > 0) window.open(whatsappLink(b.phone, confirmationMessage(b)), "_blank");
            setRebookOpen(false); setRebookSeed(null); setSelectedDay(b.date);
          }}
        />
      )}
      {(showNewBooking || editingBooking || acceptingRequest) && (
        <NewBookingModal
          jobTypes={jobTypes} parts={parts} settings={settings} brands={brands} defaultDate={selectedDay} booking={editingBooking} stockRows={stockRows} onSetLabourHours={updateJobTypeLabourHours} customJobTypes={customJobTypes}
          initialValues={acceptingRequest ? {
            customerName: acceptingRequest.name, phone: acceptingRequest.phone, email: acceptingRequest.email, reg: acceptingRequest.reg,
            business: acceptingRequest.business, date: acceptingRequest.date, pickupAddress: acceptingRequest.address,
            heardFrom: acceptingRequest.heard_from || "",
            symptoms: [
              acceptingRequest.is_non_runner ? "NON-RUNNER" : null,
              acceptingRequest.needs_collection_quote ? "NEEDS A QUOTE TO COLLECT" : null,
              acceptingRequest.symptoms || null,
              acceptingRequest.is_emergency
                ? `Emergency appointment — 2nd choice date ${acceptingRequest.second_date || "—"}`
                : acceptingRequest.other_details
                ? acceptingRequest.other_details
                : (acceptingRequest.requirements || []).join(", "),
            ].filter(Boolean).join("\n"),
            jobTypeId: jobTypes.find((jt) => (acceptingRequest.requirements || []).some((r) => r.toLowerCase() === jt.name.toLowerCase()))?.id,
          } : undefined}
          onClose={() => { setShowNewBooking(false); setEditingBooking(null); setAcceptingRequest(null); }}
          onSave={(b) => {
            const warn = workloadWarning(bookings, jobTypes, { ...b, id: editingBooking?.id || "__new" });
            if (warn && !window.confirm(`${warn}\n\nBook it anyway?`)) return;
            if (editingBooking) {
              updateBooking(editingBooking.id, b);
            } else {
              addBooking(b);
              setPrintJob(b);
              // Same moment the job card prints, open the WhatsApp confirmation
              // ready to send so none get missed. Needs a phone number and an
              // agreed price (the confirmation quotes it); without either it
              // can't be sent from here.
              if (b.phone && b.jobValue > 0) {
                window.open(whatsappLink(b.phone, confirmationMessage(b)), "_blank");
              }
            }
            if (acceptingRequest) {
              fetch("/api/office/booking-requests", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: acceptingRequest.id, status: "converted" }),
              }).then(refreshBookingRequests);
            }
            setShowNewBooking(false); setEditingBooking(null); setAcceptingRequest(null); setSelectedDay(b.date);
          }}
        />
      )}
      {printJob && <JobCardPrintout booking={printJob} jobTypes={jobTypes} />}
      {printJobs && printJobs.length > 0 && <JobCardsPrintout bookings={printJobs} jobTypes={jobTypes} />}
      {printStillToFinish && <JobsStillToFinishPrintout rows={stillToFinishRows(bookings, jobTypes)} />}
      {printVehicles && <WorkshopVehiclesPrintout rows={workshopVehicleRows(bookings, jobTypes)} />}
      {printOutstandingParts && <OutstandingPartsPrintout rows={outstandingPartsRows(stockBatches, parts)} />}
      {printWagesMonth && <WagesStatementPrintout month={printWagesMonth} bookings={bookings} bonusRates={bonusRates} staffWages={staffWages} jobTypes={jobTypes} />}
      {showForecastAlert && partsNotInTomorrow.length > 0 && (
        <PartsNotInModal
          rows={partsNotInTomorrow} jobTypes={jobTypes} updateBooking={updateBooking}
          onOpenBooking={(b) => { dismissForecastAlert(); openBookingOnCalendar({ date: b.date }); }}
          onClose={dismissForecastAlert}
        />
      )}
    </div>
  );
}

// Printed the moment a new booking is saved (see OfficeMode's onSave) so it
// can go straight into a physical pile at reception — techs work through the
// pile one job card at a time. Plain black-on-white regardless of the app's
// dark theme, since it's meant for a printer, not a screen.
// Everything a car is booked in for, one entry each: every job type on the
// booking plus any one-off "Other" lines (e.g. a water pump) typed onto it.
const bookedInForList = (booking, jobTypes) => {
  const jt = jobTypes.find((j) => j.id === booking.jobTypeId);
  const extraJts = (booking.extraJobTypeIds || []).map((id) => jobTypes.find((j) => j.id === id)).filter(Boolean);
  return [jt?.name, ...extraJts.map((e) => e.name), ...(booking.customParts || []).map((c) => c.description)].filter(Boolean);
};

function JobCardBody({ booking, jobTypes }) {
  const bookedIn = bookedInForList(booking, jobTypes);
  // The customer's requested-by date is the last day of the booked-in
  // span, not a separate field — a job entered as 3 days from Mon is
  // wanted back by Wed, so this is computed from date+days rather than
  // needing office to type it in a second time.
  const requiredByDate = booking.date ? lastWorkingDay(booking.date, booking.days) : "";
  const rows = [
    ["Business", booking.business],
    ["Booking date", booking.date ? fmtDate(booking.date) : ""],
    ["Required by", requiredByDate ? fmtDate(requiredByDate) : ""],
    ["Customer name", booking.customerName],
    ["Address", booking.pickupAddress],
    ["Phone", booking.phone],
    ["Vehicle registration", booking.reg],
    ["Vehicle model", booking.vehicleModel],
    ["Booked in for", bookedIn.length ? <div>{bookedIn.map((n, i) => <div key={i} style={{ fontWeight: 700 }}>{bookedIn.length > 1 ? `${i + 1}. ` : ""}{n}</div>)}</div> : ""],
  ].filter(([, value]) => value);

  return (
    <div style={{ padding: 20, color: "#000", background: "#fff", fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
      <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 2 }}>{booking.business}</div>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", color: "#555", marginBottom: 12 }}>JOB CARD</div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginBottom: 12 }}>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <td style={{ padding: "3px 10px 3px 0", fontWeight: 700, verticalAlign: "top", whiteSpace: "nowrap" }}>{label}</td>
              <td style={{ padding: "3px 0", borderBottom: "1px solid #ccc" }}>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 3 }}>Customer notes</div>
      <div style={{ border: "1px solid #000", borderRadius: 4, padding: 6, minHeight: 50, fontSize: 11, whiteSpace: "pre-wrap", marginBottom: 12 }}>
        {booking.symptoms || "—"}
      </div>
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 3 }}>Comments</div>
      <div style={{ border: "1px solid #000", borderRadius: 4, minHeight: 110 }} />
    </div>
  );
}

function JobCardPrintout({ booking, jobTypes }) {
  return (
    <div className="print-job-card">
      <JobCardBody booking={booking} jobTypes={jobTypes} />
    </div>
  );
}

// Bulk version for the Jobs tab — print a stack of job cards (e.g. every
// car currently in) in one go. Each booking gets its own page: unlike the
// single-card case above, these can't all sit at position:absolute;top:0
// or they'd print stacked on top of each other, so this uses a separate
// container that lays its children out normally and breaks the page after
// each one instead.
function JobCardsPrintout({ bookings, jobTypes }) {
  return (
    <div className="print-job-cards">
      {bookings.map((b) => (
        <div key={b.id} className="print-job-card-page">
          <JobCardBody booking={b} jobTypes={jobTypes} />
        </div>
      ))}
    </div>
  );
}

// A single sheet listing every job still outstanding, oldest first —
// printed each morning and worked through top to bottom, rather than one
// card per booking like JobCardsPrintout above.
// Cars physically on site right now: marked IN (arrived) and not yet collected —
// includes finished ones waiting for the customer. Oldest arrival first.
function workshopVehicleRows(bookings, jobTypes) {
  const jtIndex = Object.fromEntries(jobTypes.map((j) => [j.id, j.name]));
  const inDate = (b) => (b.arrivedAt ? new Date(b.arrivedAt).toISOString().slice(0, 10) : b.date);
  return bookings
    .filter((b) => b.arrived && !b.completed && !b.customerCancelled && b.date)
    .sort((a, b) => (inDate(a) < inDate(b) ? -1 : inDate(a) > inDate(b) ? 1 : (a.date < b.date ? -1 : 1)))
    .map((b) => {
      const names = [b.jobTypeId, ...(b.extraJobTypeIds || [])].map((id) => jtIndex[id]).filter(Boolean);
      return {
        id: b.id,
        dateIn: fmtDate(inDate(b)),
        reg: b.reg || "—",
        vehicle: b.vehicleModel || "",
        customer: b.customerName || "Unnamed",
        phone: b.phone || "",
        job: names.join(" + ") || "—",
        due: fmtDate(lastWorkingDay(b.date, b.days)),
        status: b.workshopCompleted ? "DONE — awaiting collection" : "In progress",
        done: !!b.workshopCompleted,
      };
    });
}
const VEH_COLS = ["In", "Reg", "Vehicle", "Customer", "Job", "Due out", "Status", "Notes"];
function WorkshopVehiclesPrintout({ rows }) {
  const td = { padding: "7px 8px", borderBottom: "1px solid #ccc", verticalAlign: "top" };
  return (
    <div className="print-still-to-finish">
      <div style={{ padding: 24, color: "#000", background: "#fff", fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
        <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 2 }}>Vehicles in the workshop — {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
        <div style={{ fontSize: 11, color: "#555", marginBottom: 16 }}>
          Printed {new Date().toLocaleString("en-GB")} — {rows.length} car{rows.length !== 1 ? "s" : ""} on site, oldest arrival first
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
          <thead>
            <tr>{VEH_COLS.map((h) => <th key={h} style={{ textAlign: "left", borderBottom: "2px solid #000", padding: "5px 8px", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={td}>{r.dateIn}</td>
                <td style={{ ...td, fontWeight: 800, fontSize: 13 }}>{r.reg}</td>
                <td style={td}>{r.vehicle}</td>
                <td style={td}>{r.customer}{r.phone ? <div style={{ color: "#555" }}>{r.phone}</div> : null}</td>
                <td style={td}>{r.job}</td>
                <td style={td}>{r.due}</td>
                <td style={{ ...td, fontWeight: 700 }}>{r.status}</td>
                <td style={{ ...td, width: 140 }}><div style={{ borderBottom: "1px solid #999", height: 18 }} /></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={VEH_COLS.length} style={{ padding: "10px 8px", color: "#555" }}>No cars marked as in the workshop.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
const STF_COLS = ["Booked in", "Required by", "Customer", "Reg", "Vehicle", "Business", "Job type", "Status"];
const STF_KEYS = ["dateLabel", "requiredByLabel", "customerName", "reg", "vehicleModel", "business", "jobTypeLabel", "status"];
function JobsStillToFinishPrintout({ rows }) {
  return (
    <div className="print-still-to-finish">
      <div style={{ padding: 24, color: "#000", background: "#fff", fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
        <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 2 }}>Jobs still to finish</div>
        <div style={{ fontSize: 11, color: "#555", marginBottom: 16 }}>Printed {new Date().toLocaleString("en-GB")} — oldest first</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
          <thead>
            <tr>
              {STF_COLS.map((h) => (
                <th key={h} style={{ textAlign: "left", borderBottom: "2px solid #000", padding: "5px 8px", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                {STF_KEYS.map((k) => (
                  <td key={k} style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>{r[k]}</td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={STF_COLS.length} style={{ padding: "10px 8px", color: "#555" }}>Nothing outstanding — every booked job is workshop completed.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Same pattern again, for stock orders placed but not yet delivered.
const OP_COLS = ["Part", "Qty", "Price", "Supplier", "Ordered", "Due"];
const OP_KEYS = ["partName", "qty", "price", "supplier", "orderedLabel", "dueLabel"];
function OutstandingPartsPrintout({ rows }) {
  return (
    <div className="print-outstanding-parts">
      <div style={{ padding: 24, color: "#000", background: "#fff", fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
        <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 2 }}>Outstanding parts</div>
        <div style={{ fontSize: 11, color: "#555", marginBottom: 16 }}>Printed {new Date().toLocaleString("en-GB")} — soonest due first</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
          <thead>
            <tr>
              {OP_COLS.map((h) => (
                <th key={h} style={{ textAlign: "left", borderBottom: "2px solid #000", padding: "5px 8px", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                {OP_KEYS.map((k) => (
                  <td key={k} style={{ padding: "5px 8px", borderBottom: "1px solid #ccc", color: "#000" }}>
                    {r[k]}
                  </td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={OP_COLS.length} style={{ padding: "10px 8px", color: "#555" }}>Nothing on order — everything's been delivered.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// End-of-month wages & commission statement — basic wages/efficiency and
// the team bonus pot exactly as shown on screen, plus (since the on-screen
// pot is just a count per bonus type) the actual jobs behind each count:
// customer, reg, and which job type earned it.
function WagesStatementPrintout({ month, bookings, bonusRates, staffWages, jobTypes }) {
  const monthRows = staffWages.filter((w) => w.month === month);
  const bonusCounts = computeBonusCounts(bookings, bonusRates, month);
  const bonusJobs = computeBonusJobs(bookings, bonusRates, jobTypes, month);
  const totalBonusPot = bonusPotFor(bonusRates, bonusCounts);
  const bonusSharers = monthRows.filter(getsBonus);
  const bonusPerPerson = bonusSharers.length > 0 ? totalBonusPot / bonusSharers.length : 0;
  const rowTotal = (w) => (w.basic || 0) + (w.weekendFullDays || 0) * WEEKEND_FULL_DAY_RATE + (w.weekendHalfDays || 0) * WEEKEND_HALF_DAY_RATE + bonusShareFor(w, bonusPerPerson);
  const totalOutlay = monthRows.reduce((sum, w) => sum + rowTotal(w), 0);
  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  return (
    <div className="print-wages-statement">
      <div style={{ padding: 24, color: "#000", background: "#fff", fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
        <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 2 }}>Wages & commission statement — {monthLabel}</div>
        <div style={{ fontSize: 11, color: "#555", marginBottom: 20 }}>Printed {new Date().toLocaleString("en-GB")}</div>

        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Staff wages & efficiency</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, marginBottom: 20 }}>
          <thead>
            <tr>
              {["Name", month >= PAY_COST_FROM ? "Take-home £" : "Basic £", "Weekend full days", "Weekend half days", "Bonus share", "Total £"].map((h) => (
                <th key={h} style={{ textAlign: "left", borderBottom: "2px solid #000", padding: "5px 8px", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthRows.map((w) => (
              <tr key={w.id}>
                <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc", fontWeight: 700 }}>{w.name}</td>
                <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>£{(w.basic || 0).toFixed(2)}</td>
                <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>{w.weekendFullDays || 0}</td>
                <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>{w.weekendHalfDays || 0}</td>
                <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>£{bonusShareFor(w, bonusPerPerson).toFixed(2)}</td>
                <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc", fontWeight: 700 }}>£{rowTotal(w).toFixed(2)}</td>
              </tr>
            ))}
            {monthRows.length === 0 && (
              <tr><td colSpan={6} style={{ padding: "10px 8px", color: "#555" }}>Nobody added for this month.</td></tr>
            )}
          </tbody>
          {monthRows.length > 0 && (
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td colSpan={5} style={{ padding: "6px 8px 0 0", borderTop: "2px solid #000" }}>Total wage outlay</td>
                <td style={{ padding: "6px 8px 0", borderTop: "2px solid #000" }}>£{totalOutlay.toFixed(2)}</td>
              </tr>
            </tfoot>
          )}
        </table>

        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Team bonus pot</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, marginBottom: 8 }}>
          <thead>
            <tr>
              {["Bonus type", "Count", "Rate", "Subtotal"].map((h) => (
                <th key={h} style={{ textAlign: "left", borderBottom: "2px solid #000", padding: "5px 8px", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bonusRates.map((br) => {
              const count = bonusCounts[br.id] || 0;
              return (
                <tr key={br.id}>
                  <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>{br.name}</td>
                  <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>{count}</td>
                  <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>£{br.rate.toFixed(2)}</td>
                  <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>£{(count * br.rate).toFixed(2)}</td>
                </tr>
              );
            })}
            {(() => {
              const c = bonusComboAdjustment(bonusRates, bonusCounts);
              if (!c.count) return null;
              return (
                <tr>
                  <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>Piston jet + thermostat on the same job (pays £{BONUS_COMBO_PAIR_RATE} together)</td>
                  <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>{c.count}</td>
                  <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>−£{Math.abs(c.each).toFixed(2)}</td>
                  <td style={{ padding: "5px 8px", borderBottom: "1px solid #ccc" }}>−£{Math.abs(c.total).toFixed(2)}</td>
                </tr>
              );
            })()}
          </tbody>
          <tfoot>
            <tr style={{ fontWeight: 700 }}>
              <td colSpan={3} style={{ padding: "6px 8px 0 0", borderTop: "2px solid #000" }}>Total bonus pot — split {bonusSharers.length || 0} way{bonusSharers.length === 1 ? "" : "s"} between Ernesto &amp; Ervin (£{bonusPerPerson.toFixed(2)} each)</td>
              <td style={{ padding: "6px 8px 0", borderTop: "2px solid #000" }}>£{totalBonusPot.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>

        {bonusRates.map((br) => {
          const jobs = bonusJobs[br.id] || [];
          if (jobs.length === 0) return null;
          // Batched by specific job type — e.g. every diesel Ingenium
          // together, then every Eco Blue together — rather than mixed in
          // whatever order they were completed. Uses the same order the
          // bonus rate's own job type list is configured in (diesel
          // Ingeniums first, etc.) rather than inventing a new one.
          const typeNames = [];
          const seen = new Set();
          (br.jobTypeIds || []).forEach((jtId) => {
            const name = jobTypes.find((j) => j.id === jtId)?.name;
            if (name && !seen.has(name)) { seen.add(name); typeNames.push(name); }
          });
          jobs.forEach((j) => { if (!seen.has(j.jobTypeName)) { seen.add(j.jobTypeName); typeNames.push(j.jobTypeName); } });

          return (
            <div key={br.id} style={{ marginBottom: 16, breakInside: "avoid" }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>{br.name} — jobs this month</div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                <thead>
                  <tr>
                    {["Customer", "Reg"].map((h) => (
                      <th key={h} style={{ textAlign: "left", borderBottom: "1px solid #000", padding: "4px 8px", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {typeNames.map((typeName) => {
                    const typeJobs = jobs.filter((j) => j.jobTypeName === typeName);
                    if (typeJobs.length === 0) return null;
                    return (
                      <React.Fragment key={typeName}>
                        <tr>
                          <td colSpan={2} style={{ padding: "6px 8px 3px", fontWeight: 700, fontSize: 10.5, background: "#f5f5f5" }}>{typeName} ({typeJobs.length})</td>
                        </tr>
                        {typeJobs.map((j, i) => (
                          <tr key={i}>
                            <td style={{ padding: "4px 8px", borderBottom: "1px solid #eee" }}>{j.customerName}</td>
                            <td style={{ padding: "4px 8px", borderBottom: "1px solid #eee" }}>{j.reg}</td>
                          </tr>
                        ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Pops up when parts drop below reorder cover. Shows what's needed plus the
// 12-month low from that part's price history, and offers to copy a ready
// -made summary to paste to Claude in chat for a live price comparison —
// there's no search API wired into the app itself, so this is the bridge.
function ReorderAlertModal({ items, priceHistory, stockBatches, orderStock, deliverStock, onClose, onDismiss }) {
  const [copiedId, setCopiedId] = useState(null);
  const yearAgo = Date.now() - 365 * 24 * 60 * 60 * 1000;
  const [orderAmounts, setOrderAmounts] = useState({}); // { [partId]: { qty, price } }

  const rows = items.map((item) => {
    const history = priceHistory.filter((h) => h.partId === item.id).sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : 1));
    const last = history[history.length - 1] || null;
    const recent = history.filter((h) => new Date(h.recordedAt).getTime() >= yearAgo);
    const lowest12mo = recent.length ? Math.min(...recent.map((h) => h.price)) : null;
    return {
      item,
      lastOrderQty: last?.qty ?? null,
      lastPrice: last?.price ?? item.costPrice,
      lowest12mo,
    };
  });

  // What's already been ordered for each of these parts, so the alert
  // doesn't nag about something that's already on its way — and a
  // "Received" button right here to log it arriving without going to the
  // Stock tab. Once it's marked received, physical stock goes up and this
  // part drops off the low-stock list on its own (or shrinks the shortfall
  // if only some of it just arrived).
  const pendingByPart = useMemo(() => {
    const map = {};
    stockBatches.filter((b) => b.status === "ordered").forEach((b) => { (map[b.partId] = map[b.partId] || []).push(b); });
    return map;
  }, [stockBatches]);

  const copyDetails = async (r) => {
    const text = `Check current prices for: ${r.item.name}${r.item.partNumber ? ` (part number ${r.item.partNumber})` : ""}, last ordered ${r.lastOrderQty ?? "?"} @ £${r.lastPrice.toFixed(2)}${r.lowest12mo !== null ? `, 12-month low £${r.lowest12mo.toFixed(2)}` : ""}.`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(r.item.id);
      setTimeout(() => setCopiedId((prev) => (prev === r.item.id ? null : prev)), 2000);
    } catch {
      // Clipboard access can be blocked (unfocused tab, permissions, older browsers)
      // — fall back to a manual copy so the feature still works.
      prompt("Copy this and paste it to Claude in chat:", text);
    }
  };

  const placeOrder = (r) => {
    const qty = parseFloat(orderAmounts[r.item.id]?.qty);
    const price = parseFloat(orderAmounts[r.item.id]?.price) || r.lastPrice;
    if (!qty || qty <= 0 || !price || price < 0) return;
    orderStock(r.item.id, qty, price, null, null);
    setOrderAmounts((prev) => ({ ...prev, [r.item.id]: { qty: "", price: "" } }));
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8, color: "var(--red)" }}>
            <AlertTriangle size={16} /> Parts order needed
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          {rows.map((r) => {
            const pending = pendingByPart[r.item.id] || [];
            return (
              <div key={r.item.id} className="wb-panel" style={{ padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{r.item.name}</div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>
                      {r.item.partNumber ? `${r.item.partNumber} · ` : ""}Last ordered {r.lastOrderQty ?? "?"} @ £{r.lastPrice.toFixed(2)}{r.lowest12mo !== null ? ` · 12-mo low £${r.lowest12mo.toFixed(2)}` : ""}
                    </div>
                  </div>
                  <button className="wb-btn-ghost" style={{ padding: "6px 10px", minHeight: 30, whiteSpace: "nowrap" }} onClick={() => copyDetails(r)}>
                    {copiedId === r.item.id ? "Copied ✓" : "Search for a better price?"}
                  </button>
                </div>

                <div style={{ marginTop: 10, fontSize: 11, color: "var(--muted)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  {pending.length > 0 ? "Already on order" : "Nothing on order yet"}
                </div>
                {pending.length > 0 && (
                  <div style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 6 }}>
                    {pending.map((b) => (
                      <div key={b.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
                        <span className="wh-mono">{b.qtyRemaining} @ £{b.price.toFixed(2)}</span>
                        {b.supplier && <span style={{ color: "var(--muted)" }}>from {b.supplier}</span>}
                        <button className="wb-btn-ghost" style={{ padding: "4px 10px", minHeight: 28, fontSize: 11, whiteSpace: "nowrap" }} onClick={() => deliverStock(b.id)}>
                          <Truck size={11} style={{ display: "inline", marginRight: 3 }} />Received
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ marginTop: 10, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>Order</span>
                  <input
                    type="number" className="wb-input" style={{ width: 60 }} placeholder="qty"
                    value={orderAmounts[r.item.id]?.qty || ""}
                    onChange={(e) => setOrderAmounts((prev) => ({ ...prev, [r.item.id]: { ...prev[r.item.id], qty: e.target.value } }))}
                  />
                  <input
                    type="number" step="0.01" className="wb-input" style={{ width: 80 }} placeholder={`£${r.lastPrice.toFixed(2)}`}
                    value={orderAmounts[r.item.id]?.price || ""}
                    onChange={(e) => setOrderAmounts((prev) => ({ ...prev, [r.item.id]: { ...prev[r.item.id], price: e.target.value } }))}
                  />
                  <button className="wb-btn-ghost" style={{ padding: "6px 12px", minHeight: 30 }} onClick={() => placeOrder(r)}>Order</button>
                </div>
              </div>
            );
          })}
          <div style={{ fontSize: 11, color: "var(--muted)" }}>
            "Search for a better price?" copies the part's details — paste them to Claude in chat to get a live comparison across suppliers.
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="wb-btn-ghost" onClick={onClose}>Not now</button>
            <button className="wb-btn" onClick={onDismiss}>Dismiss</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Daily heads-up: which parts will run out before an already-booked job
// needs them, and on which day that first bites — computed by walking the
// diary chronologically (see partsForecastShortfalls at the root), not just
// today's stock level. Clicking a row jumps straight to that booking on the
// Calendar so it's obvious which job is at risk.
function PartsForecastModal({ shortfalls, onOpenBooking, onClose }) {
  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8, color: "var(--red)" }}>
            <AlertTriangle size={16} /> Parts needed for booked-in jobs
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            Based on what's already booked in, not just today's stock level — order these before the date shown or that job will be short.
          </div>
          {shortfalls.map((s) => (
            <div
              key={s.partId} className="wb-panel" style={{ padding: 12, cursor: "pointer" }}
              onClick={() => onOpenBooking(s)}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{s.partName}</div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--red)" }}>Short by {s.shortBy}</div>
              </div>
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                Needed by {fmtDate(s.date)} — tap to open on Calendar
              </div>
              <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 2 }}>
                {(s.bookings || []).map((sb) => (
                  <div key={sb.bookingId} style={{ fontSize: 12, display: "flex", gap: 8 }}>
                    <strong className="wh-mono">{sb.reg || "No reg"}</strong>
                    <span style={{ color: "var(--muted)" }}>{sb.customerName ? `${sb.customerName} · ` : ""}{fmtDate(sb.date)}{sb.qty ? ` · ${sb.qty} short` : ""}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button className="wb-btn" onClick={onClose}>Got it</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Big, tap-friendly status buttons tracking a booking through the
// workshop: red IN once the vehicle's arrived, orange DONE once the
// workshop's finished the job, green COMP once the customer's collected
// it. Filled when on, outlined when not — click to toggle either way.
function TrafficLightButton({ on, color, textOn, label, title, onClick }) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{
        minWidth: 56, minHeight: 40, padding: "8px 10px", borderRadius: 8,
        fontSize: 13, fontWeight: 800, letterSpacing: "0.03em", cursor: "pointer",
        border: `2px solid ${color}`, background: on ? color : "transparent", color: on ? textOn : color,
      }}
    >
      {label}
    </button>
  );
}

// ---- Technician hours ------------------------------------------------------
// Every job records which lead technician worked on it and for how long. The
// trainees work alongside a lead, so hours are only asked for the leads and each
// team's basic pay is shared over its lead's hours. From LABOUR_SHARE_FROM,
// Profitability does this per month, so each job's labour figure moves until the
// month has ended. Change the teams here.
const TEAMS = { Ernesto: ["Charlie"], Ervin: ["Mili", "Sam"] };
const TECHNICIANS = Object.keys(TEAMS);
const inTeam = (lead, name) => [lead, ...TEAMS[lead]].some((t) => t.toLowerCase() === String(name || "").trim().toLowerCase());
const LABOUR_SHARE_FROM = "2026-12";
const techHoursTotal = (b) => (b.techHours || []).reduce((sum, t) => sum + (t.hours || 0), 0);
const techHoursText = (b) => (b.techHours || []).map((t) => `${t.name} ${t.hours}h`).join(", ");

// The pop-up is mounted once (TechHoursHost) and opened from anywhere.
let openTechHours = null;
const editTechHours = (booking, updateBooking) => openTechHours?.({ booking, onSave: (patch) => updateBooking(booking.id, patch) });
// Productivity = book hours ÷ real hours, so over 100% is quicker than book.
const hasBookAndReal = (b) => b.bookHours > 0 && techHoursTotal(b) > 0;
// Runs `proceed` straight away if the hours are already recorded, otherwise asks
// first. Cancelling the pop-up leaves the job as it was.
const withTechHours = (booking, proceed) => {
  if (hasBookAndReal(booking) || !openTechHours) return proceed({});
  openTechHours({ booking, onSave: proceed });
};

function TechHoursModal({ booking, jobTypes, onSave, onClose }) {
  // Book time starts from the standard times on the booking's job types.
  const [book, setBook] = useState(() => {
    if (booking.bookHours > 0) return String(booking.bookHours);
    const standard = [booking.jobTypeId, ...(booking.extraJobTypeIds || [])].reduce((sum, id) => sum + (jobHours((jobTypes || []).find((j) => j.id === id)) || 0), 0);
    return standard > 0 ? String(standard) : "";
  });
  const bookHours = parseFloat(book) || 0;
  const [hours, setHours] = useState(() => Object.fromEntries((booking.techHours || []).map((t) => [t.name, String(t.hours)])));
  const list = TECHNICIANS.map((name) => ({ name, hours: parseFloat(hours[name]) || 0 })).filter((t) => t.hours > 0);
  const total = list.reduce((sum, t) => sum + t.hours, 0);
  const ready = total > 0 && bookHours > 0;
  const save = () => { if (ready) { onClose(); onSave({ techHours: list, bookHours }); } };
  return (
    <div className="wb-modal-backdrop" style={{ zIndex: 140, alignItems: "center" }} onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="wb-modal" style={{ maxWidth: 380, padding: 18 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Who worked on it, and how long?</div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>
          {booking.customerName || "Unnamed"} {booking.reg ? `· ${booking.reg}` : ""}. Enter the book time for the job, then the real time for whoever did it — Ernesto, Ervin or both. Their trainees are included automatically.
        </div>
        <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12, paddingBottom: 12, borderBottom: "1px solid var(--line)", fontSize: 14, fontWeight: 700 }}>
          <span>Book time</span>
          <input type="number" step="0.5" min="0" inputMode="decimal" className="wb-input" style={{ width: 110 }} placeholder="hours" value={book} onChange={(e) => setBook(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
        </label>
        <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Real time</div>
        {TECHNICIANS.map((name) => (
          <label key={name} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 8, fontSize: 14 }}>
            <span>{name} <span style={{ color: "var(--muted)", fontSize: 12 }}>(with {TEAMS[name].join(" and ")})</span></span>
            <input
              type="number" step="0.5" min="0" inputMode="decimal" className="wb-input" style={{ width: 110 }} placeholder="hours"
              value={hours[name] || ""} onChange={(e) => setHours((p) => ({ ...p, [name]: e.target.value }))}
              onKeyDown={(e) => { if (e.key === "Enter") save(); }}
            />
          </label>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 14 }}>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>Real {total}h{ready ? ` · ${Math.round((bookHours / total) * 100)}% productive` : ""}</span>
          <span style={{ display: "flex", gap: 8 }}>
            <button className="wb-btn-ghost" onClick={onClose}>Cancel</button>
            <button className="wb-btn" disabled={!ready} onClick={save}>Save</button>
          </span>
        </div>
      </div>
    </div>
  );
}

function TechHoursHost({ jobTypes }) {
  const [request, setRequest] = useState(null);
  useEffect(() => { openTechHours = setRequest; return () => { openTechHours = null; }; }, []);
  return request ? <TechHoursModal key={request.booking.id} {...request} jobTypes={jobTypes} onClose={() => setRequest(null)} /> : null;
}

// DONE / COMP behaviour lives here so the calendar buttons and the Jobs tab
// ticks can never drift apart.
function toggleWorkshopDone(booking, updateBooking) {
  if (booking.workshopCompleted) return updateBooking(booking.id, { workshopCompleted: false, workshopCompletedAt: null });
  withTechHours(booking, (hoursPatch) => {
    updateBooking(booking.id, { workshopCompleted: true, workshopCompletedAt: Date.now(), ...hoursPatch });
    if (booking.phone) window.open(whatsappLink(booking.phone, workshopCompletedMessage(booking)), "_blank");
  });
}
function toggleCollectedComplete(booking, updateBooking, jobTypes) {
  if (booking.completed) return updateBooking(booking.id, { completed: false, completedAt: null });
  // Completing straight from "not done" counts as DONE too (stock comes
  // off, it can be invoiced) and sends one joint WhatsApp covering both the
  // "vehicle is ready" and the collection thank-you, instead of two.
  withTechHours(booking, (hoursPatch) => {
    updateBooking(booking.id, { completed: true, completedAt: Date.now(), followupSent: false, ...(booking.workshopCompleted ? {} : { workshopCompleted: true, workshopCompletedAt: Date.now() }), ...hoursPatch });
    if (booking.phone) window.open(whatsappLink(booking.phone, booking.workshopCompleted ? collectionThankYouMessage(booking, jobTypes) : completedAndCollectedMessage(booking, jobTypes)), "_blank");
  });
}

function TrafficLightButtons({ booking, updateBooking, showCollected = true, onMarkArrived, jobTypes, onSend }) {
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <TrafficLightButton
        on={booking.arrived} color="var(--red)" textOn="#fff" label="IN"
        title={booking.arrived ? "Mark as not yet arrived" : "Mark vehicle arrived"}
        onClick={() => {
          // Turning it on goes through the intake confirmation pop-up when
          // one's supplied (Office side only) — undo stays a plain toggle.
          if (!booking.arrived && onMarkArrived) { onMarkArrived(booking); return; }
          updateBooking(booking.id, booking.arrived ? { arrived: false, arrivedAt: null } : { arrived: true, arrivedAt: Date.now() });
        }}
      />
      <TrafficLightButton
        on={booking.workshopCompleted} color="#ffb84d" textOn="#1a1508" label="DONE"
        title={booking.workshopCompleted ? "Mark as not yet workshop completed" : "Mark workshop completed — ready for collection, can be invoiced"}
        onClick={() => toggleWorkshopDone(booking, updateBooking)}
      />
      {showCollected && (
        <TrafficLightButton
          on={booking.completed} color="var(--green)" textOn="#fff" label="COLLECTED & PAID"
          title={booking.completed ? "Mark as not yet collected and paid" : "Mark collected and paid — counts in Profitability"}
          onClick={() => toggleCollectedComplete(booking, updateBooking, jobTypes)}
        />
      )}
      {onSend && (
        <TrafficLightButton
          on={!!booking.findingsSentAt} color="#4da3ff" textOn="#06121f" label="SEND"
          title={booking.findingsSentAt ? "Invoice + findings already sent to the customer — click to review or send again" : "Send the customer their invoice and the diagnostic findings (you read and approve it first)"}
          onClick={() => onSend(booking)}
        />
      )}
      {booking.workshopCompleted && (
        <button
          onClick={(e) => { e.stopPropagation(); editTechHours(booking, updateBooking); }}
          title={techHoursTotal(booking) > 0 ? techHoursText(booking) : "Add technicians and hours"}
          style={{ alignSelf: "center", background: "none", border: "1px solid var(--line)", borderRadius: 6, padding: "4px 8px", cursor: "pointer", fontSize: 11, fontFamily: "inherit", whiteSpace: "nowrap", color: techHoursTotal(booking) > 0 ? "var(--muted)" : "var(--red)" }}
        >
          {techHoursTotal(booking) > 0 ? `${techHoursTotal(booking)}h` : "Add hours"}
        </button>
      )}
    </div>
  );
}

// The colour/label for whichever traffic-light stage a booking has
// currently reached — shared by the calendar chip, the day-panel name,
// and the Jobs table, so they can never fall out of sync with each other.
// Engine rebuilds can only be done by Ervin, so they get their own solid purple
// on the calendar — nothing else uses it — to see at a glance what's in.
const REBUILD_PURPLE = "#a23dff";
// Ingenium jobs (Land Rover/Jaguar): bright green border on the drop-off day's
// calendar chip only (not the whole job, not the later days).
const INGENIUM_GREEN = "#39ff14";
const isIngeniumBooking = (b, jobTypes) => [b.jobTypeId, ...(b.extraJobTypeIds || [])].some((id) => /ingenium/i.test(jobTypes.find((j) => j.id === id)?.name || ""));
// Rough "how long does this take" for booking customers in — shown only on the
// calendar's "New customers in" view. Matched on the job type name; rebuilds
// (loads of scope) and anything not listed get no estimate.
const WORKSHOP_DAY_HOURS = 9; // a day is "full" once the day's drop-offs reach this
// Built-in labour times, matched on the job type name. A time saved on the job
// type itself (labourHours) always wins over these.
function builtinJobHours(jt) {
  const n = jt?.name || "";
  if (!n || /rebuild/i.test(n)) return null;
  if (/ecoboost/i.test(n) && /oil light/i.test(n)) return 1.5 * WORKSHOP_DAY_HOURS;
  if (/ecoboost/i.test(n) && !/oil pump/i.test(n)) return WORKSHOP_DAY_HOURS;
  if (/ecoblue/i.test(n)) return 5;
  if (/pure\s?tech/i.test(n)) return 4;
  if (/^nissan/i.test(n) && !/service/i.test(n)) return 4;
  if (/\bjlr\b|ingenium/i.test(n)) return 4;
  // Every other timing belt / chain / wet belt job (VAG, Vauxhall, Peugeot, Hyundai, Renault, Toyota, Fiat…)
  if (/timing|chain|\bbelt\b/i.test(n)) return 4;
  return null;
}
function jobHours(jt) {
  if (jt && jt.labourHours != null) return jt.labourHours > 0 ? jt.labourHours : null; // 0 = "no time for this one"
  return builtinJobHours(jt);
}
// True when a job type has no labour time yet (and isn't a rebuild, which is
// deliberately left open) — the New booking form then asks for one.
const needsLabourTime = (jt) => !!jt && jt.labourHours == null && !/rebuild/i.test(jt.name || "") && builtinJobHours(jt) == null;
function jobTimeEstimate(jt) {
  const h = jobHours(jt);
  if (h == null) return null;
  if (h === WORKSHOP_DAY_HOURS) return "1 day";
  if (h === 1.5 * WORKSHOP_DAY_HOURS) return "1½ days";
  return `${h} hrs`;
}
function LabourTimePrompt({ jt, onSave, onClose }) {
  const [val, setVal] = useState("");
  const n = parseFloat(val);
  const ok = Number.isFinite(n) && n >= 0;
  const save = () => { if (ok) onSave(jt.id, n); };
  return (
    <div className="wb-modal-backdrop" style={{ zIndex: 120, alignItems: "center" }} onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="wb-modal" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>Labour time</div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>
          How many hours of labour is <strong style={{ color: "var(--text)" }}>{jt.name}</strong>? It's saved on the job type and shown on the New customers in view (a full day = {WORKSHOP_DAY_HOURS} hrs). Enter 0 for no time.
        </div>
        <input
          type="number" step="0.5" min="0" autoFocus className="wb-input" placeholder="Hours, e.g. 4" value={val}
          onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); }}
        />
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
          <button className="wb-btn-ghost" onClick={onClose}>Not now</button>
          <button className="wb-btn" disabled={!ok} onClick={save}>Save</button>
        </div>
      </div>
    </div>
  );
}
const isRebuildBooking = (b, jobTypes) => [b.jobTypeId, ...(b.extraJobTypeIds || [])].some((id) => /rebuild/i.test(jobTypes.find((j) => j.id === id)?.name || ""));

// ---- Workload per person -------------------------------------------------
// Ervin does the engine rebuilds, Mili (Abdullah) does the Ford EcoBoost jobs,
// Ernesto and Charlie share everything else. Limits are easy to change here.
const WORKLOAD_LIMITS = { ervinRebuilds: 3, miliHours: WORKSHOP_DAY_HOURS, teamHours: 2 * WORKSHOP_DAY_HOURS };
const isEcoboostBooking = (b, jobTypes) => /ecoboost/i.test(jobTypes.find((j) => j.id === b.jobTypeId)?.name || "");
const workloadOwner = (b, jobTypes) => (isRebuildBooking(b, jobTypes) ? "ervin" : isEcoboostBooking(b, jobTypes) ? "mili" : "team");
const bookingJobHours = (b, jobTypes) => jobHours(jobTypes.find((j) => j.id === b.jobTypeId)) || 0;
// What each group has on a given day. Rebuilds count once for every day they're
// on (they run for days); hours count on the drop-off day. Provisional holds
// count too — they're holding the slot. Pass `candidate` to see the day as it
// would be with that booking added (or edited, if it has an existing id).
// A job is "done" once it's workshop-completed, collected or invoiced — from
// then on it stops taking up anyone's time. Today and future days only count
// jobs still outstanding, and an outstanding job that was due in earlier rolls
// forward onto today, so the load moves as jobs are added and invoiced off.
const bookingIsDone = (b) => !!(b.completed || b.workshopCompleted || b.zohoInvoiceId);
function dayWorkload(bookings, iso, jobTypes, candidate) {
  const list = candidate ? [...bookings.filter((b) => b.id !== candidate.id), candidate] : bookings;
  const w = { ervin: 0, mili: 0, team: 0 };
  const today = todayISO();
  list.forEach((b) => {
    if (b.customerCancelled || b.noShow) return;
    const done = bookingIsDone(b);
    if (iso >= today && done) return;
    const owner = workloadOwner(b, jobTypes);
    if (owner === "ervin") {
      const dates = bookingDates(b);
      if (dates.includes(iso) || (iso === today && !done && dates.length > 0 && dates[dates.length - 1] < today)) w.ervin += 1;
    } else if (b.date === iso || (iso === today && !done && b.date < today)) w[owner] += bookingJobHours(b, jobTypes);
  });
  w.full = w.ervin >= WORKLOAD_LIMITS.ervinRebuilds || w.mili >= WORKLOAD_LIMITS.miliHours || w.team >= WORKLOAD_LIMITS.teamHours;
  return w;
}
// Plain-English warning if saving `candidate` would push someone over their
// limit on any of its days; null when it's fine. A single job that is bigger
// than a day on its own (e.g. 1½-day oil-light job) doesn't warn by itself.
function workloadWarning(bookings, jobTypes, candidate) {
  const owner = workloadOwner(candidate, jobTypes);
  const L = WORKLOAD_LIMITS;
  const days = owner === "ervin" ? bookingDates(candidate) : [candidate.date];
  for (const iso of days) {
    const before = dayWorkload(bookings, iso, jobTypes, { ...candidate, id: candidate.id, customerCancelled: true });
    const after = dayWorkload(bookings, iso, jobTypes, candidate);
    if (owner === "ervin" && after.ervin > L.ervinRebuilds) return `Ervin would have ${after.ervin} rebuilds on at once on ${fmtDate(iso)} (his limit is ${L.ervinRebuilds}).`;
    if (owner === "mili" && before.mili > 0 && after.mili > L.miliHours) return `Mili already has ${before.mili} hrs of EcoBoost work on ${fmtDate(iso)} — this takes him to ${after.mili} hrs (a day is ${L.miliHours}).`;
    if (owner === "team" && before.team > 0 && after.team > L.teamHours) return `Ernesto and Charlie already have ${before.team} hrs on ${fmtDate(iso)} — this takes them to ${after.team} hrs (a day for two is ${L.teamHours}).`;
  }
  return null;
}

function bookingStatus(b) {
  if (b.completed) return { color: "var(--green)", label: "Collected" };
  if (b.workshopCompleted) return { color: "#ffb84d", label: "Workshop completed" };
  if (b.arrived) return { color: "var(--red)", label: "Arrived" };
  return { color: null, label: "Not started" };
}

// Everything the workshop still has physically outstanding — same "not
// workshop completed, not collected" cutoff used for capacity elsewhere
// (see realBookingCountForDate), since a job only waiting on collection
// isn't work still to do. Oldest booking date first, so the most overdue
// job is what a technician picks up first from the printed/PDF list.
function stillToFinishRows(bookings, jobTypes) {
  const jtIndex = Object.fromEntries(jobTypes.map((j) => [j.id, j.name]));
  return bookings
    .filter((b) => !b.workshopCompleted && !b.completed && b.date)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((b) => {
      const jt = jtIndex[b.jobTypeId];
      const extraNames = (b.extraJobTypeIds || []).map((id) => jtIndex[id]).filter(Boolean);
      const jobTypeLabel = [jt, ...extraNames].filter(Boolean).join(" + ") || "—";
      const requiredBy = lastWorkingDay(b.date, b.days);
      return {
        id: b.id,
        dateLabel: fmtDate(b.date),
        requiredByLabel: fmtDate(requiredBy),
        customerName: b.customerName || "Unnamed",
        reg: b.reg || "—",
        vehicleModel: b.vehicleModel || "",
        business: b.business || "",
        jobTypeLabel,
        status: b.arrived ? "Arrived" : "Not started",
      };
    });
}

// Every stock order placed but not yet delivered, with its supplier — so
// office can see in one place what's still owed and by when. Soonest due
// date first; orders with no due date set sort to the very end instead of
// jumping the queue.
function outstandingPartsRows(stockBatches, parts) {
  const partIndex = Object.fromEntries(parts.map((p) => [p.id, p.name]));
  return stockBatches
    .filter((b) => b.status === "ordered")
    .sort((a, b) => {
      const ad = a.dueDate || "9999-12-31";
      const bd = b.dueDate || "9999-12-31";
      if (ad !== bd) return ad < bd ? -1 : 1;
      return a.orderedAt < b.orderedAt ? -1 : a.orderedAt > b.orderedAt ? 1 : 0;
    })
    .map((b) => ({
      id: b.id,
      partName: partIndex[b.partId] || "Unknown part",
      qty: b.qtyRemaining,
      price: `£${Number(b.price).toFixed(2)}`,
      supplier: b.supplier || "—",
      orderedLabel: fmtDate(b.orderedAt.slice(0, 10)),
      dueLabel: b.dueDate ? fmtDate(b.dueDate) : "—",
    }));
}

// The legal/evidence record captured with the customer present at
// drop-off — separate from the workshop's own internal job card, which
// stays purely diagnostic. Office fills this in the moment the "IN"
// button is pressed, before any work starts.
function IntakeConfirmationModal({ booking, jobTypes, onClose, onConfirmed }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const [preScanCompleted, setPreScanCompleted] = useState(false);
  const [videoFile, setVideoFile] = useState(null);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [name, setName] = useState(booking.customerName || "");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");

  const jt = jobTypes.find((j) => j.id === booking.jobTypeId);
  const extraJts = (booking.extraJobTypeIds || []).map((id) => jobTypes.find((j) => j.id === id)).filter(Boolean);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const ratio = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * ratio; canvas.height = 160 * ratio; ctx.scale(ratio, ratio);
    ctx.strokeStyle = "#e7e3da"; ctx.lineWidth = 2.5; ctx.lineCap = "round";
  }, []);

  const getPos = (e) => { const canvas = canvasRef.current; const rect = canvas.getBoundingClientRect(); const p = e.touches ? e.touches[0] : e; return { x: p.clientX - rect.left, y: p.clientY - rect.top }; };
  const start = (e) => { e.preventDefault(); drawingRef.current = true; const ctx = canvasRef.current.getContext("2d"); const p = getPos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
  const move = (e) => { if (!drawingRef.current) return; e.preventDefault(); const ctx = canvasRef.current.getContext("2d"); const p = getPos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); setHasDrawn(true); };
  const end = () => { drawingRef.current = false; };
  const clearSig = () => { const canvas = canvasRef.current; canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height); setHasDrawn(false); };

  // Uploads straight from the browser to the Drive session URL our server
  // handed back — the video's bytes never pass through our own API route.
  const uploadVideo = async () => {
    setStatus("Uploading video…");
    const sessionRes = await fetch("/api/office/intake-video-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileName: `${booking.reg || booking.customerName || "vehicle"} - drop-off video.${(videoFile.name.split(".").pop() || "mp4")}`, mimeType: videoFile.type || "video/mp4" }),
    });
    const sessionData = await sessionRes.json();
    if (!sessionRes.ok) throw new Error(sessionData.error || "Failed to start video upload");

    const putRes = await fetch(sessionData.uploadUrl, { method: "PUT", headers: { "Content-Type": videoFile.type || "video/mp4" }, body: videoFile });
    const putData = await putRes.json();
    if (!putRes.ok || !putData.id) throw new Error("Video upload failed");
    return putData.id;
  };

  const confirm = async () => {
    if (!hasDrawn) { alert("Please have the customer sign before confirming."); return; }
    if (!name.trim()) { alert("Please add the customer's printed name."); return; }
    setSaving(true);
    setStatus("");
    try {
      const videoFileId = videoFile ? await uploadVideo() : null;
      setStatus("Saving confirmation…");
      const signatureDataUrl = canvasRef.current.toDataURL("image/png");
      const res = await fetch("/api/office/intake-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: booking.id, preScanCompleted, signatureName: name.trim(), signatureDataUrl, videoFileId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save the intake confirmation");
      onConfirmed();
    } catch (e) {
      alert(e.message || "Failed to save the intake confirmation — check your connection and try again.");
    }
    setSaving(false);
    setStatus("");
  };

  return (
    <div className="wb-modal-backdrop">
      <div className="wb-modal" style={{ maxWidth: 520 }}>
        <div style={{ padding: 20 }}>
          <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 4 }}>Vehicle drop-off confirmation</div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 16 }}>Complete this with the customer present, before any work starts.</div>

          <div className="jc-card" style={{ marginBottom: 12 }}>
            <div className="jc-section-title"><User size={14} /> Customer details</div>
            <div style={{ fontSize: 13, lineHeight: 1.6 }}>
              <div><strong>{booking.customerName || "Unnamed"}</strong></div>
              {booking.phone && <div>{booking.phone}</div>}
              {booking.email && <div>{booking.email}</div>}
              {booking.reg && <div className="wh-mono">{booking.reg}</div>}
              {booking.vehicleModel && <div>{booking.vehicleModel}</div>}
            </div>
          </div>

          <div className="jc-card" style={{ marginBottom: 12 }}>
            <div className="jc-section-title">Symptoms</div>
            <div style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>{booking.symptoms || "—"}</div>
          </div>

          <div className="jc-card" style={{ marginBottom: 12 }}>
            <div className="jc-section-title">Confirmation of work needed</div>
            <div style={{ fontSize: 13 }}>
              {jt?.name || "—"}{extraJts.length > 0 && ` + ${extraJts.map((e) => e.name).join(" + ")}`}
            </div>
            {booking.jobValue ? <div style={{ fontSize: 13, color: "var(--amber2)", marginTop: 4 }} className="wh-mono">£{Number(booking.jobValue).toFixed(2)}</div> : null}
            {invoiceDiffers(booking) && <div style={{ fontSize: 13, color: "var(--red)", fontWeight: 700 }}>Zoho invoice now £{booking.invoiceTotal.toFixed(2)}{booking.invoiceStatus === "void" ? " (voided)" : ""}</div>}
          </div>

          <div className="jc-card" style={{ marginBottom: 12 }}>
            <Toggle label="Pre scan completed" on={preScanCompleted} onClick={() => setPreScanCompleted((v) => !v)} />
            <div style={{ marginTop: 12 }}>
              <label className="jc-label">Drop-off video (optional)</label>
              <input type="file" accept="video/*" className="jc-input" onChange={(e) => setVideoFile(e.target.files?.[0] || null)} />
              {videoFile && <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>{videoFile.name}</div>}
            </div>
          </div>

          <div className="jc-card">
            <div className="jc-section-title"><PenLine size={14} /> Customer signature</div>
            <div style={{ marginBottom: 10 }}><label className="jc-label">Customer printed name</label><input className="jc-input" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <canvas ref={canvasRef} style={{ width: "100%", height: 160, background: "var(--panel2)", border: "1px dashed var(--line)", borderRadius: 10, touchAction: "none" }}
              onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerLeave={end} />
            <button className="wb-btn-ghost" style={{ marginTop: 10 }} onClick={clearSig}><RotateCcw size={14} /> Clear</button>
          </div>
        </div>
        <div style={{ padding: 16, borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8 }}>
          {status && <span style={{ fontSize: 12, color: "var(--muted)", marginRight: "auto" }}>{status}</span>}
          <button className="wb-btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="wb-btn" disabled={saving} onClick={confirm}>{saving ? "Saving…" : "Confirm arrival"}</button>
        </div>
      </div>
    </div>
  );
}

// Parts tracking on a "New customers in" card. Tick when the parts land; a
// parts cost box then appears for the figure off the invoice — saved to the
// job's parts cost (the same figure the Profitability tab uses). The + under
// the tick adds any additional parts (kept as the job's additional costs, so
// they show in the job pricing too); the x beside one removes it.
function PartsArrivedControl({ booking, autoIn, updateBooking, addBookingExtraCost, removeBookingExtraCost }) {
  const saved = booking.partsCostOverride;
  const [cost, setCost] = useState(saved != null ? String(saved) : "");
  const [adding, setAdding] = useState(false);
  const [desc, setDesc] = useState("");
  const [amt, setAmt] = useState("");
  useEffect(() => { setCost(saved != null ? String(saved) : ""); }, [saved]);
  const parsed = cost.trim() === "" ? null : parseFloat(cost);
  const valid = parsed === null || (Number.isFinite(parsed) && parsed >= 0);
  const dirty = valid && parsed !== (saved ?? null);
  const addAmount = parseFloat(amt);
  const canAdd = desc.trim() !== "" && Number.isFinite(addAmount) && addAmount > 0;
  const submitAdd = () => {
    if (!canAdd) return;
    addBookingExtraCost(booking.id, desc.trim(), addAmount);
    setDesc(""); setAmt(""); setAdding(false);
  };
  const small = { width: "100%", minWidth: 0, boxSizing: "border-box", fontSize: 11, padding: "3px 5px" };
  const tiny = { padding: "3px 8px", fontSize: 11 };
  return (
    <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 4, whiteSpace: "normal" }}>
      <label
        style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 700, cursor: autoIn && !booking.partsArrived ? "default" : "pointer", color: booking.partsArrived || autoIn ? "var(--green)" : "var(--muted)" }}
        title={autoIn && !booking.partsArrived ? "Ticked automatically — everything this job needs is in the Ingenium stock" : "Tick when the parts for this job have arrived"}
      >
        <input type="checkbox" checked={!!booking.partsArrived || !!autoIn} disabled={!!autoIn && !booking.partsArrived} onChange={() => updateBooking(booking.id, { partsArrived: !booking.partsArrived })} style={{ width: 15, height: 15, cursor: "pointer", accentColor: "#3db86a" }} />
        {autoIn && !booking.partsArrived ? "Parts in (Ingenium stock)" : "Parts arrived"}
      </label>
      {booking.partsArrived && (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <div style={{ fontSize: 11, color: "var(--muted)", flexShrink: 0 }}>Parts cost £</div>
            <input
              type="number" step="0.01" min="0" className="wb-input" style={small} placeholder="from invoice"
              value={cost} onChange={(e) => setCost(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && dirty) updateBooking(booking.id, { partsCostOverride: parsed }); }}
            />
            <button className="wb-btn" style={tiny} disabled={!dirty} onClick={() => updateBooking(booking.id, { partsCostOverride: parsed })}>Save</button>
          </div>
          {saved != null && !dirty && <div style={{ fontSize: 10, color: "var(--green)", marginTop: 2 }}>Saved to the job: £{saved.toFixed(2)}</div>}
        </div>
      )}
      {(booking.extraCosts || []).map((c) => (
        <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, background: "var(--panel2)", borderRadius: 4, padding: "2px 5px" }}>
          <div style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={c.description}>{c.description}</div>
          <div className="wh-mono" style={{ flexShrink: 0 }}>£{c.amount.toFixed(2)}</div>
          <X size={12} style={{ cursor: "pointer", color: "var(--muted)", flexShrink: 0 }} title="Remove this part" onClick={() => removeBookingExtraCost(booking.id, c.id)} />
        </div>
      ))}
      {adding ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <input className="wb-input" style={small} placeholder="Additional part" value={desc} onChange={(e) => setDesc(e.target.value)} autoFocus />
          <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <input
              type="number" step="0.01" min="0" className="wb-input" style={small} placeholder="£ cost" value={amt}
              onChange={(e) => setAmt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitAdd(); }}
            />
            <button className="wb-btn" style={tiny} disabled={!canAdd} onClick={submitAdd}>Add</button>
            <button className="wb-btn-ghost" style={tiny} onClick={() => { setAdding(false); setDesc(""); setAmt(""); }}>Cancel</button>
          </div>
        </div>
      ) : (
        <button className="wb-btn-ghost" style={{ ...tiny, alignSelf: "flex-start", display: "flex", alignItems: "center", gap: 3 }} onClick={() => setAdding(true)} title="Add an additional part">
          <Plus size={12} /> Part
        </button>
      )}
    </div>
  );
}

// The only stock pop-up still in use: the day before a job comes in (the last
// working day before it), lists the bookings whose parts haven't been ticked
// "Parts arrived" yet, so someone chases LEC. Ticking one here marks it in.
function PartsNotInModal({ rows, jobTypes, updateBooking, onOpenBooking, onClose }) {
  const jtName = (id) => jobTypes.find((j) => j.id === id)?.name || "Job not set";
  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8, color: "var(--red)" }}>
            <AlertTriangle size={16} /> Parts not in for {fmtDate(rows[0].date)}
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            These cars come in on {fmtDate(rows[0].date)} and their parts haven't been ticked as arrived. Tick one when it lands.
          </div>
          {rows.map((b) => (
            <div key={b.id} className="wb-panel" style={{ padding: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{b.customerName || "Unnamed"}</div>
                <strong className="wh-mono" style={{ fontSize: 12 }}>{b.reg || "No reg"}</strong>
              </div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{[b.vehicleModel, jtName(b.jobTypeId)].filter(Boolean).join(" · ")}</div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, gap: 8, flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                  <input type="checkbox" checked={false} onChange={() => updateBooking(b.id, { partsArrived: true })} style={{ width: 16, height: 16, accentColor: "#3db86a" }} />
                  Parts have arrived
                </label>
                <button className="wb-btn-ghost" onClick={() => onOpenBooking(b)}>Open on Calendar</button>
              </div>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button className="wb-btn" onClick={onClose}>Got it</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Top of the Ingenium Stock tab: one line per kind of part (chain kits, VVT
// pulleys, cover gaskets, oil filters, oil) plus the oil reorder timing — oil
// takes 10 days from ordering, and most jobs (Ingenium and Ford) use 0W-30, so
// "booked in" counts every upcoming job, not just Ingenium ones.
// Type the true on-the-shelf number against each Ingenium part and save the
// lot in one go (same receiveStock + Corrections log as the Stocktake).
function IngeniumMasterStock({ rows, receiveStock, addAuditLog }) {
  const [counts, setCounts] = useState({});
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const t = setTimeout(() => window.print(), 50);
    const clear = () => setPrinting(false);
    window.addEventListener("afterprint", clear);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", clear); };
  }, [printing]);
  const kindOrder = Object.keys(INGENIUM_KIND_LABELS);
  const sorted = [...rows].sort((a, b) => kindOrder.indexOf(ingeniumStockKind(a)) - kindOrder.indexOf(ingeniumStockKind(b)) || a.name.localeCompare(b.name));
  const changes = sorted
    .filter((r) => counts[r.id] !== undefined && counts[r.id] !== "" && Number.isFinite(parseFloat(counts[r.id])) && parseFloat(counts[r.id]) >= 0)
    .map((r) => ({ r, counted: parseFloat(counts[r.id]), diff: +(parseFloat(counts[r.id]) - r.stock).toFixed(2) }))
    .filter((c) => c.diff !== 0);
  const apply = () => {
    if (changes.length === 0) return;
    const reason = promptReason(`Why are you setting ${changes.length} part${changes.length !== 1 ? "s" : ""}? (e.g. "Master stock count ${fmtDate(todayISO())}")`);
    if (reason === null) return;
    changes.forEach(({ r, counted, diff }) => {
      receiveStock(r.id, diff);
      addAuditLog(`Master stock set: ${r.name} ${r.stock} → ${counted} (${diff > 0 ? "+" : ""}${diff})`, reason);
    });
    setCounts({});
  };
  return (
    <div className="wb-panel">
      {printing && createPortal(<StocktakePrintout rows={sorted} title="Ingenium master stock sheet" showType />, document.body)}
      <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8, marginBottom: 4, justifyContent: "space-between" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}><ListChecks size={16} color="var(--amber)" /> Set master stock</span>
        <button className="wb-btn-ghost" onClick={() => setPrinting(true)} disabled={sorted.length === 0} title="Print every Ingenium part with what the system shows and a blank box to write your count in"><Printer size={14} /> Print count sheet</button>
      </div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 10 }}>
        Type what's really on the shelf against each part, then press Save. Leave a part blank to leave it as it is. Oil is in litres.
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="wb-table">
          <thead><tr><th>Part</th><th>Type</th><th>System shows</th><th>True stock</th><th>Change</th></tr></thead>
          <tbody>
            {sorted.map((r) => {
              const raw = counts[r.id];
              const n = raw === undefined || raw === "" ? null : parseFloat(raw);
              const diff = n === null || !Number.isFinite(n) ? null : +(n - r.stock).toFixed(2);
              return (
                <tr key={r.id}>
                  <td>{r.name}{r.partNumber ? <span style={{ color: "var(--muted)", fontSize: 11 }}> · {r.partNumber}</span> : null}</td>
                  <td style={{ fontSize: 11, color: "var(--muted)" }}>{INGENIUM_KIND_LABELS[ingeniumStockKind(r)]}</td>
                  <td className="wh-mono">{r.stock}</td>
                  <td><input type="number" min="0" step="any" className="wb-input" style={{ width: 90 }} value={raw ?? ""} onChange={(e) => setCounts((prev) => ({ ...prev, [r.id]: e.target.value }))} /></td>
                  <td className="wh-mono" style={{ color: diff === null || diff === 0 ? "var(--muted)" : diff < 0 ? "var(--red)" : "var(--green)" }}>
                    {diff === null ? "" : diff === 0 ? "✓" : diff > 0 ? `+${diff}` : diff}
                  </td>
                </tr>
              );
            })}
            {sorted.length === 0 && <tr><td colSpan={5} style={{ textAlign: "center", color: "var(--muted)", padding: 16 }}>No Ingenium parts found.</td></tr>}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontSize: 12, color: "var(--muted)" }}>{changes.length === 0 ? "No changes entered yet." : `${changes.length} part${changes.length !== 1 ? "s" : ""} will be changed.`}</div>
        <button className="wb-btn" disabled={changes.length === 0} onClick={apply}>Save master stock</button>
      </div>
    </div>
  );
}

function IngeniumStockSummary({ rows, shortfallByPart }) {
  const kinds = Object.keys(INGENIUM_KIND_LABELS).map((kind) => {
    const list = rows.filter((r) => ingeniumStockKind(r) === kind);
    const sum = (k) => list.reduce((s, r) => s + (r[k] || 0), 0);
    return { kind, label: INGENIUM_KIND_LABELS[kind], list, stock: sum("stock"), committed: sum("committed"), onOrder: sum("onOrder"), weekly: sum("weekly"), short: list.some((r) => shortfallByPart[r.id]), lead: INGENIUM_LEAD_DAYS(kind),
      firstShort: list.map((r) => shortfallByPart[r.id]).filter(Boolean).sort((a, b) => (a.date < b.date ? -1 : 1))[0] };
  });
  const oil = kinds.find((k) => k.kind === "oil");
  const oilShort = oil.list.map((r) => shortfallByPart[r.id]).filter(Boolean).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const orderBy = oilShort ? addDaysISO(oilShort.date, -OIL_LEAD_DAYS) : null;
  const fmt = (k, n) => (k === "oil" ? `≈ ${Math.round(n)} L` : String(Math.round(n * 100) / 100));
  const weeksCover = oil.weekly > 0 ? oil.stock / oil.weekly : null;
  return (
    <div className="wb-panel">
      <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}><Package size={16} color="var(--amber)" /> Ingenium stock</div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 10 }}>
        Only the Ingenium parts kept in stock. Jobs that only need these are ticked "Parts in" on the calendar automatically while there's enough on the shelf.
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr style={{ textAlign: "left", color: "var(--muted)", fontSize: 11 }}>
            <th style={{ padding: "4px 6px" }}>Part type</th><th style={{ padding: "4px 6px" }}>In stock</th><th style={{ padding: "4px 6px" }}>Booked in</th><th style={{ padding: "4px 6px" }}>On order</th><th style={{ padding: "4px 6px" }}>Arrives in</th><th style={{ padding: "4px 6px" }}>Status</th>
          </tr>
        </thead>
        <tbody>
          {kinds.map((k) => (
            <tr key={k.kind} style={{ borderTop: "1px solid var(--line)" }}>
              <td style={{ padding: "6px" }}>{k.label}</td>
              <td className="wh-mono" style={{ padding: "6px", fontWeight: 700 }}>{fmt(k.kind, k.stock)}</td>
              <td className="wh-mono" style={{ padding: "6px" }}>{fmt(k.kind, k.committed)}</td>
              <td className="wh-mono" style={{ padding: "6px" }}>{fmt(k.kind, k.onOrder)}</td>
              <td style={{ padding: "6px" }}>{k.lead} days</td>
              <td style={{ padding: "6px", fontWeight: 700, color: k.short ? "var(--red)" : "var(--green)" }}>
                {k.short
                  ? (addDaysISO(k.firstShort.date, -k.lead) <= todayISO() ? "Order now" : `Order by ${fmtDate(addDaysISO(k.firstShort.date, -k.lead))}`)
                  : k.list.length === 0 ? "—" : "Covered"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ marginTop: 10, fontSize: 12, padding: "8px 10px", borderRadius: 6, border: `1px solid ${oilShort && orderBy <= todayISO() ? "var(--red)" : "var(--line)"}`, background: "var(--panel2)" }}>
        <strong>Oil takes {OIL_LEAD_DAYS} days from ordering — order when the 0W-30 reaches {OIL_ORDER_AT_LITRES} L.</strong>{" "}
        {oilShort
          ? (orderBy <= todayISO()
              ? <span style={{ color: "var(--red)", fontWeight: 700 }}>Order oil now — jobs from {fmtDate(oilShort.date)} are ≈ {Math.ceil(oilShort.shortBy)} L short.</span>
              : <span>Order by <strong>{fmtDate(orderBy)}</strong> so it lands before the {fmtDate(oilShort.date)} job that would otherwise run short (≈ {Math.ceil(oilShort.shortBy)} L).</span>)
          : <span>Covered for everything booked in{weeksCover != null ? ` — at recent use (≈ ${Math.round(oil.weekly)} L a week) that's about ${weeksCover.toFixed(1)} weeks of oil` : ""}. Order again when cover drops under {OIL_LEAD_DAYS} days.</span>}
      </div>
    </div>
  );
}

function CalendarTab({ monthCursor, setMonthCursor, bookings, selectedDay, setSelectedDay, onNewBooking, onProvisionalBooking, onRebook, onEditBooking, onPrintJob, jobTypes, parts, settings, removeBooking, updateBooking, addBookingExtraCost, removeBookingExtraCost, jobCards, jobApprovals, updateJobApproval, removeJobApproval, holidays, onOpenCancellations, autoPartsIn, brands, addBooking }) {
  const partsIndex = useMemo(() => Object.fromEntries(parts.map((p) => [p.id, p.name])), [parts]);
  const year = monthCursor.getFullYear(), month = monthCursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = []; for (let i = 0; i < startOffset; i++) cells.push(null); for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  const bookingsByDay = useMemo(() => {
    const map = {};
    bookings.forEach((b) => bookingDates(b).forEach((iso) => { map[iso] = map[iso] || []; map[iso].push(b); }));
    return map;
  }, [bookings]);
  // "New customers in" view: only cars being dropped off that day (not ones
  // carried over from earlier days, not provisional holds), each with a short
  // summary of the car and the job.
  const [newInOnly, setNewInOnly] = useState(false);
  const isNewIn = (b, iso) => b.date === iso && !b.provisional;
  const dayBookings = (bookingsByDay[selectedDay] || []).filter((b) => !newInOnly || isNewIn(b, selectedDay));
  const newInThisMonth = useMemo(() => {
    const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;
    return bookings.filter((b) => !b.provisional && b.date && b.date.slice(0, 7) === prefix).length;
  }, [bookings, year, month]);
  const jtNameOf = (id) => jobTypes.find((j) => j.id === id)?.name || "";
  // On mobile the day panel normally sits below the whole month grid, so
  // tapping a tiny customer chip meant scrolling right past it to do
  // anything — this makes it open as a full-screen overlay instead.
  const [mobileDayOpen, setMobileDayOpen] = useState(false);
  const [intakeBooking, setIntakeBooking] = useState(null);
  const [sendBookingId, setSendBookingId] = useState(null);
  // A collected job is done and out the door — the full card (symptoms,
  // parts used, edit/print/no-show icons, share links) is just noise once
  // that's happened, so it collapses down to the name, the traffic-light
  // buttons (in case COMP needs undoing), and pricing (still worth checking
  // at a glance). Expanding one back is per-booking and doesn't persist —
  // same "quick peek, not a setting" pattern as the other collapse toggles
  // in this app (Job Types, Stock rows).
  const [expandedCompleted, setExpandedCompleted] = useState(() => new Set());
  const [sendFormOpen, setSendFormOpen] = useState(false);
  const toggleCompletedExpanded = (id) => setExpandedCompleted((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <PendingApprovalBanner jobApprovals={jobApprovals} jobCards={jobCards} bookings={bookings} jobTypes={jobTypes} updateJobApproval={updateJobApproval} removeJobApproval={removeJobApproval} />
      <TwoDayReminderBanner bookings={bookings} updateBooking={updateBooking} />
      <PaymentAssistCallBanner bookings={bookings} updateBooking={updateBooking} />
      <GpTurboBanner bookings={bookings} jobTypes={jobTypes} updateBooking={updateBooking} />
      <FollowUpBanner bookings={bookings} updateBooking={updateBooking} />
      <ReviewFollowUpBanner bookings={bookings} updateBooking={updateBooking} />
      {sendFormOpen && <SendBookingFormModal date={selectedDay || todayISO()} jobTypes={jobTypes} brands={brands || []} onHold={addBooking} onClose={() => setSendFormOpen(false)} />}
      <div className="wb-cal-layout">
      <div className="wb-panel">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="wb-btn" onClick={onNewBooking}><Plus size={14} /> New booking</button>
            <button className="wb-btn-ghost" onClick={() => onRebook && onRebook(null)} title="Pick a past customer and book them in again without retyping their details"><RotateCcw size={14} /> Rebook customer</button>
            <button className="wb-btn-ghost" onClick={onProvisionalBooking} title="Hold a date offered to a customer who hasn't confirmed yet"><Bookmark size={14} /> Provisional</button>
            <button className="wb-btn-ghost" style={{ color: "#25D366", borderColor: "#1f4530" }} onClick={() => setSendFormOpen(true)} title="WhatsApp the customer a booking form for the selected day"><MessageCircle size={14} /> Send booking form</button>
            <button
              className={newInOnly ? "wb-btn" : "wb-btn-ghost"} onClick={() => setNewInOnly((v) => !v)}
              title="Show only the cars being dropped off each day, with a summary of the car and job"
            ><Car size={14} /> New customers in</button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button className="wb-btn-ghost" onClick={() => setMonthCursor(new Date(year, month - 1, 1))}><ChevronLeft size={14} /></button>
            <div style={{ fontWeight: 700, fontSize: 15, minWidth: 150, textAlign: "center" }}>{monthCursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</div>
            <button className="wb-btn-ghost" onClick={() => setMonthCursor(new Date(year, month + 1, 1))}><ChevronRight size={14} /></button>
          </div>
        </div>
        {newInOnly && (() => {
          const L = WORKLOAD_LIMITS;
          // Everything still outstanding (booked or in the workshop, not yet done / invoiced), whatever its date.
          const live = (b) => !b.customerCancelled && !b.noShow && !bookingIsDone(b);
          const rebuildsOn = bookings.filter((b) => live(b) && isRebuildBooking(b, jobTypes));
          const ahead = (owner) => bookings.filter((b) => live(b) && workloadOwner(b, jobTypes) === owner);
          const sumH = (list) => Math.round(list.reduce((s, b) => s + bookingJobHours(b, jobTypes), 0) * 10) / 10;
          const miliJobs = ahead("mili"), teamJobs = ahead("team");
          const pill = (bad) => ({ border: `1px solid ${bad ? "#e2574c" : "var(--line)"}`, color: bad ? "#e2574c" : "var(--text)", borderRadius: 6, padding: "4px 9px", fontSize: 12 });
          return (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              <span style={pill(rebuildsOn.length >= L.ervinRebuilds)} title={rebuildsOn.map((b) => `${b.customerName || "Booking"} ${b.reg || ""}`).join("\n") || "No open rebuilds"}>
                <strong>Ervin</strong> · {rebuildsOn.length} rebuild{rebuildsOn.length === 1 ? "" : "s"} open (max {L.ervinRebuilds})
              </span>
              <span style={pill(false)} title={miliJobs.map((b) => `${fmtDate(b.date)} ${b.customerName || "Booking"}`).join("\n") || "No EcoBoost jobs booked"}>
                <strong>Mili</strong> · {miliJobs.length} EcoBoost job{miliJobs.length === 1 ? "" : "s"} outstanding · {sumH(miliJobs)} hrs
              </span>
              <span style={pill(false)} title={teamJobs.map((b) => `${fmtDate(b.date)} ${b.customerName || "Booking"}`).join("\n") || "Nothing booked"}>
                <strong>Ernesto &amp; Charlie</strong> · {teamJobs.length} job{teamJobs.length === 1 ? "" : "s"} outstanding · {sumH(teamJobs)} hrs
              </span>
            </div>
          );
        })()}
        {newInOnly && (
          <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>
            <strong style={{ color: "#2979ff" }}>{newInThisMonth}</strong> new customer{newInThisMonth !== 1 ? "s" : ""} in this month — showing only the day each car is dropped off. <span style={{ color: "var(--red)", fontWeight: 700 }}>Red border</span> = job completed.
          </div>
        )}
        <div className={newInOnly ? "wb-weekdays-newin" : undefined} style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 2, marginBottom: 4 }}>
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} style={{ fontSize: 10, color: "var(--muted)", textAlign: "center", padding: "4px 0" }}>{d}</div>)}
        </div>
        <div className={newInOnly ? "wb-grid-newin" : undefined} style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 2 }}>
          {cells.map((d, i) => {
            if (!d) return <div key={i} className={`wb-day ${newInOnly ? "wb-day-empty" : ""}`} style={{ visibility: "hidden" }} />;
            const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
            const dayBk = (bookingsByDay[iso] || []).filter((b) => !newInOnly || isNewIn(b, iso));
            const isToday = iso === todayISO();
            // Red star for any day someone's off — a quick visual check
            // before booking a job in, not tied to any particular booking.
            const onHoliday = (holidays || []).filter((h) => iso >= h.dateFrom && iso <= h.dateTo);
            return (
              <div
                key={i} className={`wb-day ${iso === selectedDay ? "selected" : ""} ${isToday ? "today" : ""} ${newInOnly && dayBk.length === 0 ? "wb-day-empty" : ""}`}
                onClick={() => { setSelectedDay(iso); if (dayBk.length > 0) setMobileDayOpen(true); }}
                style={{ position: "relative" }}
                title={onHoliday.length > 0 ? `Holiday: ${onHoliday.map((h) => h.name).join(", ")}` : undefined}
              >
                {onHoliday.length > 0 && (
                  <div style={{ position: "absolute", top: 3, right: 3, display: "flex", gap: 2 }}>
                    {onHoliday.map((h) => (
                      <Star key={h.id} size={14} fill={holidayColor(h.name)} color={holidayColor(h.name)} />
                    ))}
                  </div>
                )}
                {newInOnly ? (() => {
                  const wl = dayWorkload(bookings, iso, jobTypes);
                  const L = WORKLOAD_LIMITS;
                  const col = wl.full ? "#e2574c" : "#3db86a";
                  const r1 = (n) => Math.round(n * 10) / 10;
                  const chip = (label, val, max, unit) => val > 0 && (
                    <span style={{ fontSize: 10, fontWeight: 700, color: val >= max ? "#e2574c" : "#3db86a" }}>{label} {r1(val)}/{max}{unit}</span>
                  );
                  return (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }} title={`Ervin ${wl.ervin}/${L.ervinRebuilds} rebuilds · Mili ${r1(wl.mili)}/${L.miliHours} hrs · Ernesto & Charlie ${r1(wl.team)}/${L.teamHours} hrs${wl.full ? " — day is full" : ""}`}>
                      <span className="wb-daynum" style={dayBk.length > 0 ? { border: `2px solid ${col}`, borderRadius: 999, padding: "1px 8px", color: col, fontWeight: 800 } : undefined}>
                        {`${new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short" })} ${d}`}
                      </span>
                      {dayBk.length > 0 && (<>
                        {chip("Ervin", wl.ervin, L.ervinRebuilds, "")}
                        {chip("Mili", wl.mili, L.miliHours, "h")}
                        {chip("E+C", wl.team, L.teamHours, "h")}
                      </>)}
                    </div>
                  );
                })() : <div className="wb-daynum">{d}</div>}
                {newInOnly && dayBk.map((b) => {
                  const extra = (b.extraJobTypeIds || []).length;
                  return (
                    <div
                      key={b.id} className="wb-newin"
                      style={{
                        ...(b.workshopCompleted || b.completed ? { borderColor: "var(--red)", background: "rgba(226,87,76,0.10)" } : (b.partsArrived || autoPartsIn?.has(b.id)) ? { borderColor: "var(--green)", background: "rgba(61,184,106,0.10)" } : {}),
                        ...(isIngeniumBooking(b, jobTypes) ? { border: `3px solid ${INGENIUM_GREEN}` } : {}),
                      }}
                      title={`${b.customerName || "Booking"} — ${b.vehicleModel || ""} ${b.reg || ""} — ${jtNameOf(b.jobTypeId)}${b.workshopCompleted || b.completed ? " — completed" : ""}`}
                    >
                      <strong>{b.customerName || "Booking"}</strong>
                      <span>{[b.reg, b.vehicleModel].filter(Boolean).join(" · ") || "car not recorded"}</span>
                      <span style={{ color: "var(--text)" }}>{jtNameOf(b.jobTypeId) || "Job not set"}{extra > 0 ? ` +${extra}` : ""} · {b.days || 1}d</span>
                      {jobTimeEstimate(jobTypes.find((j) => j.id === b.jobTypeId)) && <span style={{ color: "var(--amber2)", fontWeight: 700 }}>Est. {jobTimeEstimate(jobTypes.find((j) => j.id === b.jobTypeId))}</span>}
                      <PartsArrivedControl booking={b} autoIn={!!autoPartsIn?.has(b.id)} updateBooking={updateBooking} addBookingExtraCost={addBookingExtraCost} removeBookingExtraCost={removeBookingExtraCost} />
                    </div>
                  );
                })}
                {!newInOnly && dayBk.slice(0, 8).map((b) => {
                  const st = bookingStatus(b);
                  // The drop-off day (a multi-day booking's first day) gets
                  // a bright blue border on top of the normal status/yellow
                  // colouring, so a glance at the month view shows what's
                  // coming in that day without losing the status colour.
                  const isDropOffDay = iso === b.date;
                  const rebuild = isRebuildBooking(b, jobTypes);
                  const ingenium = isIngeniumBooking(b, jobTypes);
                  return (
                    <span
                      key={b.id}
                      className={`wb-chip ${b.business === "Timing Chain Specialists" ? "tcs" : ""}`}
                      style={
                        b.provisional
                          ? { background: "#ffffff", color: "#1a1a1a", border: "1px solid #d0d0d0" }
                          : {
                              ...(st.color ? { color: st.color, background: "transparent", border: `1px solid ${st.color}` } : {}),
                              ...(rebuild ? { background: REBUILD_PURPLE, color: "#fff", border: `1px solid ${REBUILD_PURPLE}`, fontWeight: 800 } : {}),
                              ...(isDropOffDay ? { border: "2px solid #2979ff" } : {}),
                              ...(ingenium && isDropOffDay ? { border: `3px solid ${INGENIUM_GREEN}` } : {}),
                            }
                      }
                      title={b.provisional ? "Provisional — not yet confirmed" : `${rebuild ? "ENGINE REBUILD (Ervin) — " : ""}${ingenium && isDropOffDay ? "INGENIUM — " : ""}${isDropOffDay ? "Drop-off day" : st.label}`}
                    >
                      {rebuild ? "🔧 " : ""}{b.customerName || "Booking"}
                    </span>
                  );
                })}
                {!newInOnly && dayBk.length > 8 && <span style={{ fontSize: 10, color: "var(--muted)" }}>+{dayBk.length - 8} more</span>}
                {!newInOnly && dayBk.length > 0 && (
                  <div className="wb-day-dots">
                    {dayBk.slice(0, 8).map((b) => {
                      const st = bookingStatus(b);
                      const style = b.provisional ? { background: "#ffffff", border: "1px solid #999" } : st.color ? { background: st.color } : undefined;
                      return <span key={b.id} className="wb-day-dot" style={style} title={b.provisional ? "Provisional — not yet confirmed" : b.customerName || "Booking"} />;
                    })}
                    {dayBk.length > 8 && <span className="wb-day-more">+{dayBk.length - 8}</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className={`wb-panel wb-daypanel ${mobileDayOpen ? "open" : ""}`}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>{fmtDate(selectedDay)}</div>
          <button className="wb-daypanel-close" onClick={() => setMobileDayOpen(false)} title="Close"><X size={18} /></button>
        </div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 14 }}>{dayBookings.length} {newInOnly ? "new customer" : "booking"}{dayBookings.length !== 1 ? "s" : ""}{newInOnly ? " in" : ""}</div>
        {dayBookings.length === 0 && <div style={{ fontSize: 12, color: "var(--muted)", padding: "20px 0", textAlign: "center" }}>No bookings this day yet.</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {dayBookings.map((b) => {
            const jt = jobTypes.find((j) => j.id === b.jobTypeId);
            const extraJts = (b.extraJobTypeIds || []).map((id) => jobTypes.find((j) => j.id === id)).filter(Boolean);
            const combinedParts = fullBookingBom(b, jobTypes);
            const minimised = b.completed && !expandedCompleted.has(b.id);
            return (
              <div key={b.id} style={{ border: b.provisional ? "1px solid #fff" : "1px solid var(--line)", borderRadius: 6, padding: 10, background: "var(--panel2)" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 6, cursor: b.completed ? "pointer" : "default" }}
                    onClick={b.completed ? () => toggleCompletedExpanded(b.id) : undefined}
                    title={b.completed ? (minimised ? "Show full booking details" : "Minimise — job's collected, done and out the door") : undefined}
                  >
                    {b.completed && (
                      <ChevronDown size={13} style={{ transform: minimised ? "rotate(-90deg)" : "rotate(0deg)", transition: "transform 0.1s", color: "var(--muted)", flexShrink: 0 }} />
                    )}
                    <div style={{ fontWeight: 700, fontSize: 13, color: b.provisional ? "#fff" : bookingStatus(b).color || "var(--text)" }}>
                      {b.customerName || "Unnamed"}
                    </div>
                  </div>
                  {isRebuildBooking(b, jobTypes) && (
                    <div style={{ alignSelf: "flex-start", fontSize: 11, fontWeight: 800, color: "#fff", background: REBUILD_PURPLE, borderRadius: 4, padding: "2px 8px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                      🔧 Engine rebuild — Ervin
                    </div>
                  )}
                  {!minimised && b.provisional && (
                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#fff", display: "flex", alignItems: "center", gap: 4, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                        <Bookmark size={12} /> Provisional — not yet confirmed
                      </div>
                      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "#fff", cursor: "pointer" }} title="Tick once the customer has confirmed — locks the day in">
                        <input type="checkbox" checked={false} onChange={() => { if (confirm(`Customer confirmed? This locks ${b.customerName || "this booking"} in on ${fmtDate(b.date)}.`)) updateBooking(b.id, { provisional: false }); }} />
                        Customer confirmed
                      </label>
                    </div>
                  )}
                  {!minimised && b.noShow && (
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--red, #e2574c)", display: "flex", alignItems: "center", gap: 4, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                      <Ban size={12} /> No-show
                    </div>
                  )}
                  <TrafficLightButtons booking={b} updateBooking={updateBooking} onMarkArrived={setIntakeBooking} jobTypes={jobTypes} onSend={(bk) => setSendBookingId(bk.id)} />
                  {/* Left-aligned, directly under the name — not pushed to the far right edge of
                      the card, which was unreachable one-handed on the mobile/iPad layout. */}
                  {!minimised && (
                  <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                    <button
                      onClick={() => {
                        if (!b.jobValue) { alert("Set a job value before sending the WhatsApp confirmation — it becomes the record of the agreed price."); return; }
                        if (!b.phone) { alert("This booking has no phone number set."); return; }
                        window.open(whatsappLink(b.phone, confirmationMessage(b)), "_blank");
                      }}
                      title="Send WhatsApp confirmation"
                      style={{ background: "none", border: "none", color: "#25D366", cursor: "pointer", display: "flex" }}
                    >
                      <MessageCircle size={15} />
                    </button>
                    {!b.provisional && onRebook && <button onClick={() => onRebook(b)} title="Rebook this customer" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", display: "flex" }}><RotateCcw size={13} /></button>}
                    <button onClick={() => onEditBooking(b)} title="Edit booking" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><PenLine size={13} /></button>
                    <button
                      onClick={async () => {
                        if (b.noShow) {
                          if (window.confirm(`Un-mark ${b.customerName || "this booking"} as a no-show?`)) updateBooking(b.id, { noShow: false, noShowAt: null });
                          return;
                        }
                        if (!window.confirm(`Mark ${b.customerName || "this booking"} as a no-show${b.email ? " and email them" : ""}?`)) return;
                        updateBooking(b.id, { noShow: true, noShowAt: Date.now() });
                        if (!b.email) return;
                        try {
                          const res = await fetch("/api/office/no-show-email", {
                            method: "POST", headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ to: b.email, business: b.business, customerName: b.customerName }),
                          });
                          if (!res.ok) throw new Error();
                        } catch {
                          alert("Marked as a no-show, but the email failed to send — please try again or contact them directly.");
                        }
                      }}
                      title={b.noShow ? "Marked as a no-show — click to un-mark" : "Customer no-show — mark and email"}
                      style={{ background: "none", border: "none", color: "var(--red, #e2574c)", cursor: "pointer", opacity: b.noShow ? 1 : 0.85 }}
                    >
                      <Ban size={13} strokeWidth={b.noShow ? 3 : 2} />
                    </button>
                    <button onClick={() => onPrintJob(b)} title="Print job card" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><Printer size={13} /></button>
                    <button
                      onClick={() => {
                        if (!window.confirm(`Mark ${b.customerName || "this booking"} as a customer cancellation? This frees up ${fmtDate(b.date)} and moves them to the Cancellations list.`)) return;
                        updateBooking(b.id, {
                          customerCancelled: true, customerCancelledAt: Date.now(),
                          ...(b.workshopCompleted ? { workshopCompleted: false, workshopCompletedAt: null } : {}),
                        });
                        if (window.confirm("Try to fill this slot from the waiting list now?")) onOpenCancellations(b.date);
                      }}
                      title="Customer cancelled — frees up this date"
                      style={{ background: "none", border: "none", color: "var(--amber)", cursor: "pointer" }}
                    >
                      <CalendarX size={13} />
                    </button>
                    <button
                      onClick={() => { if (window.confirm(`Delete ${b.customerName || "this booking"}? This can't be undone.`)) removeBooking(b.id); }}
                      title="Delete booking"
                      style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}
                    ><X size={13} /></button>
                  </div>
                  )}
                  {!minimised && <BookingShareActions booking={b} jobTypes={jobTypes} />}
                </div>
                {!minimised && b.vehicleModel && (
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#38bdf8", marginTop: 6 }}>
                    {b.vehicleModel}
                  </div>
                )}
                {!minimised && (
                <BookingJobLine booking={b} jobTypes={jobTypes} parts={parts}>
                  {jt?.name || "—"}{extraJts.length > 0 && ` + ${extraJts.map((e) => e.name).join(" + ")}`}
                </BookingJobLine>
                )}
                {!minimised && newInOnly && jobTimeEstimate(jt) && (
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--amber2)", marginTop: 2 }}>Est. time: {jobTimeEstimate(jt)}</div>
                )}
                {!minimised && b.paymentMethod && (
                  // Deliberately shown up front, not tucked inside the collapsible
                  // Job pricing panel — the whole point is that whoever picks up
                  // payment can see what was agreed without hunting for it.
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--green)", marginTop: 4, display: "flex", alignItems: "center", gap: 4 }}>
                    <PoundSterling size={11} /> {b.paymentMethod} agreed
                  </div>
                )}
                {!minimised && b.days > 1 && (
                  <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 2 }}>
                    {selectedDay === b.date ? `In for ${b.days} days (${fmtDate(b.date)} – ${fmtDate(lastWorkingDay(b.date, b.days))})` : `Day ${bookingDates(b).indexOf(selectedDay) + 1} of ${b.days}`}
                  </div>
                )}
                {!minimised && (
                <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4, display: "flex", flexDirection: "column", gap: 2 }}>
                  {b.phone && <span><Phone size={10} style={{ display: "inline", marginRight: 4 }} />{b.phone}</span>}
                  {b.reg && <span><Car size={10} style={{ display: "inline", marginRight: 4 }} />{b.reg}</span>}
                  {b.symptoms && <span><FileText size={10} style={{ display: "inline", marginRight: 4 }} />{b.symptoms}</span>}
                  {b.business === "Timing Chain Specialists" && b.postcode && (
                    <span><Truck size={10} style={{ display: "inline", marginRight: 4 }} />Collection — {b.postcode} {typeof b.distanceMiles === "number" ? `(~${b.distanceMiles} mi)` : ""}
                      {typeof b.distanceMiles === "number" && (b.distanceMiles <= 150 ? <span style={{ color: "var(--green)" }}> · free</span> : <span style={{ color: "var(--red)" }}> · quote needed</span>)}
                    </span>
                  )}
                  <span style={{ fontSize: 10 }}>{b.business}</span>
                </div>
                )}
                {!minimised && (combinedParts.length > 0 || (b.customParts || []).length > 0) && (
                  <div style={{ marginTop: 8, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                    <div style={{ fontSize: 10, color: "var(--muted)", marginBottom: 3 }}>Parts used</div>
                    <div className="wh-mono" style={{ fontSize: 11, display: "flex", flexDirection: "column", gap: 1 }}>
                      {combinedParts.map((l) => <span key={l.partId}>{l.qty}× {partsIndex[l.partId] || l.partId}</span>)}
                      {(b.customParts || []).map((c) => <span key={c.id}>1× {c.description}</span>)}
                    </div>
                  </div>
                )}
                <JobCostBlock booking={b} jt={jt} jobTypes={jobTypes} parts={parts} settings={settings} updateBooking={updateBooking} addBookingExtraCost={addBookingExtraCost} removeBookingExtraCost={removeBookingExtraCost} />
                {!minimised && (
                <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 8, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                  Find this vehicle by reg (<strong className="wh-mono">{b.reg || "no reg"}</strong>) under Workshop mode to open its job card.
                </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      </div>
      {sendBookingId && bookings.find((x) => x.id === sendBookingId) && (
        <SendInvoiceFindingsModal
          booking={bookings.find((x) => x.id === sendBookingId)}
          jobTypes={jobTypes} parts={parts}
          updateBooking={updateBooking}
          onClose={() => setSendBookingId(null)}
        />
      )}
      {intakeBooking && (
        <IntakeConfirmationModal
          booking={intakeBooking}
          jobTypes={jobTypes}
          onClose={() => setIntakeBooking(null)}
          onConfirmed={() => setIntakeBooking(null)}
        />
      )}
    </div>
  );
}

// The SEND step: the customer gets their invoice (PDF attached) plus a plain-
// English version of the diagnostic findings. The AI only drafts; nothing is
// emailed until the office has read the text, edited it if needed and ticked
// "I've read this and it's OK to send".
function SendInvoiceFindingsModal({ booking, jobTypes, parts, updateBooking, onClose }) {
  const [to, setTo] = useState(String(booking.phone || "").trim());
  const [text, setText] = useState(booking.findingsSentText || "");
  const [drafting, setDrafting] = useState(!booking.findingsSentText);
  const [note, setNote] = useState("");
  const [approved, setApproved] = useState(false);
  const [sending, setSending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(null); // { to, invoiceUrl, findingsUrl }

  const draft = async () => {
    setDrafting(true); setError(""); setNote("");
    try {
      const res = await fetch("/api/office/send-invoice-findings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "draft", bookingId: booking.id }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || "Couldn't draft the wording.");
      else { setText(data.draft || ""); if (data.note) setNote(data.note); setApproved(false); }
    } catch { setError("Couldn't draft the wording — check your connection."); }
    setDrafting(false);
  };
  useEffect(() => { if (!booking.findingsSentText) draft(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const createInvoice = async () => {
    setCreating(true); setError("");
    const { data, error: err } = await sendBookingToZoho(booking, jobTypes, parts);
    if (err) setError(err);
    else updateBooking(booking.id, { zohoInvoiceId: data.invoiceId, zohoInvoiceNumber: data.invoiceNumber, zohoInvoiceUrl: data.invoiceUrl });
    setCreating(false);
  };
  const send = async () => {
    setSending(true); setError("");
    try {
      const res = await fetch("/api/office/send-invoice-findings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "send", bookingId: booking.id, to: to.trim(), text, approved: true }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || "It couldn't be sent.");
      else { updateBooking(booking.id, { findingsSentAt: data.sentAt, findingsSentText: text, findingsSentTo: data.to }); setDone({ to: data.to, invoiceUrl: data.invoiceUrl, findingsUrl: data.findingsUrl }); }
    } catch { setError("It couldn't be sent — check your connection and try again."); }
    setSending(false);
  };

  const hasInvoice = !!booking.zohoInvoiceId;
  const canSend = hasInvoice && !!to.trim() && !!text.trim() && approved && !sending && !drafting;
  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", fontWeight: 700 }}>
          Send invoice + diagnostic — {booking.customerName || "customer"} {booking.reg ? `· ${booking.reg}` : ""}
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          {done ? (
            <>
              <div style={{ color: "var(--green)", fontWeight: 600 }}><Check size={14} style={{ display: "inline", marginRight: 4 }} />Both PDFs are ready — tap to send them on WhatsApp.</div>
              <a className="wb-btn" href={whatsappLink(done.to, invoiceFindingsMessage(booking, jobTypes, done.invoiceUrl, done.findingsUrl))} target="_blank" rel="noopener noreferrer" style={{ background: "#25D366", color: "#0b1a10", textDecoration: "none", textAlign: "center" }}>Open WhatsApp to {done.to}</a>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>The message contains a link to the invoice PDF{booking.zohoInvoiceNumber ? ` (#${booking.zohoInvoiceNumber})` : ""} and a link to the findings PDF. The links are private to anyone without them.</div>
              <div style={{ background: "var(--panel2)", borderRadius: 8, padding: 10, fontSize: 13, whiteSpace: "pre-wrap" }}>{text}</div>
              <button className="wb-btn" onClick={onClose}>Close</button>
            </>
          ) : (
            <>
              {booking.findingsSentAt && (
                <div style={{ fontSize: 12, color: "var(--muted)", background: "var(--panel2)", borderRadius: 6, padding: "6px 8px" }}>
                  Already sent to {booking.findingsSentTo || "the customer"} on {new Date(booking.findingsSentAt).toLocaleDateString("en-GB")}. Sending again will send them a second copy.
                </div>
              )}
              <div style={{ fontSize: 13 }}>
                <strong>1. Invoice:</strong>{" "}
                {hasInvoice
                  ? <span style={{ color: "var(--green)" }}><Check size={12} style={{ display: "inline" }} /> Zoho invoice {booking.zohoInvoiceNumber ? `#${booking.zohoInvoiceNumber}` : ""} ready — attached as a PDF</span>
                  : (
                    <span>
                      not created yet.{" "}
                      <button className="wb-btn-ghost" onClick={createInvoice} disabled={creating || !booking.jobValue}>{creating ? "Creating…" : "Create Zoho invoice"}</button>
                      {!booking.jobValue && <span style={{ color: "var(--red)", fontSize: 12 }}> Enter the job value first (Job pricing).</span>}
                    </span>
                  )}
              </div>
              <div><label className="wb-label">Customer WhatsApp number</label><input className="wb-input" type="tel" value={to} onChange={(e) => setTo(e.target.value)} placeholder="07…" /></div>
              <div>
                <label className="wb-label" style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>2. What we found (the customer sees this — edit freely)</span>
                  <span style={{ cursor: "pointer", color: "var(--accent)" }} onClick={() => !drafting && draft()}>{drafting ? "Drafting…" : "Redraft from job card"}</span>
                </label>
                <textarea className="wb-input" rows={9} style={{ width: "100%", fontFamily: "inherit", lineHeight: 1.45 }} value={drafting ? "Drafting from the job card findings…" : text} disabled={drafting} onChange={(e) => { setText(e.target.value); setApproved(false); }} />
                {note && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>{note}</div>}
              </div>
              <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, cursor: "pointer", background: approved ? "rgba(61,184,106,0.12)" : "var(--panel2)", borderRadius: 8, padding: 10 }}>
                <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} style={{ marginTop: 2 }} />
                <span><strong>I&apos;ve read this and it&apos;s OK to send.</strong> It goes to the customer exactly as shown above, as a PDF with the invoice PDF.</span>
              </label>
              {error && <div style={{ color: "var(--red)", fontSize: 13 }}>{error}</div>}
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button className="wb-btn-ghost" onClick={onClose}>Cancel</button>
                <button className="wb-btn" onClick={send} disabled={!canSend}>{sending ? "Preparing PDFs…" : "Make PDFs + WhatsApp"}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Two lists that feed each other: every "customer cancelled" booking stays
// on record (not deleted) so the date it freed up can be offered to someone
// else, and every booking ticked "notify if an earlier slot comes up" is the
// pool of people to offer it to. Picking one and sending the WhatsApp just
// records who was asked — the actual move only happens once office ticks
// "they said yes", since a reply over WhatsApp isn't something this app can
// see for itself.
function CancellationsTab({ allBookings, jobTypes, updateBooking, onOpenBooking, focusDate, clearFocusDate }) {
  const jtName = (id) => jobTypes.find((j) => j.id === id)?.name || "—";
  // What a waiting customer is bringing in — the car, the job and how long it
  // needs — so office can tell at a glance whether a freed slot suits them.
  const carOf = (b) => [b.vehicleModel, b.reg].filter(Boolean).join(" · ") || "car not recorded";
  const daysOf = (b) => `${b.days || 1} day${(b.days || 1) !== 1 ? "s" : ""}`;
  const [offerPicks, setOfferPicks] = useState({}); // { [cancellationId]: waitingBookingId } — chosen but not yet sent

  const openCancellations = useMemo(
    () => allBookings.filter((b) => b.customerCancelled && !b.cancellationFilled).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    [allBookings]
  );
  const waitingList = useMemo(
    () => allBookings.filter((b) => b.notifyIfEarlierSlot && !b.customerCancelled && !b.completed).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    [allBookings]
  );
  // Anyone offered a freed slot — a waiting-list customer or one of the next
  // Ingenium jobs below — is looked up from the full booking list.
  const bookingById = useMemo(() => Object.fromEntries(allBookings.map((b) => [b.id, b])), [allBookings]);
  // Ingenium jobs are the easiest to slot into a freed day, so the next few
  // still-to-start ones after the freed date are always suggested first,
  // whether or not they ticked "notify me of an earlier slot".
  const isIngenium = (b) => /ingenium/i.test(jtName(b.jobTypeId));
  const nextIngeniumFor = (c) => allBookings
    .filter((b) => b.id !== c.id && b.business === c.business && !b.customerCancelled && !b.completed && !b.workshopCompleted && !b.arrived && !b.provisional && b.date > c.date && isIngenium(b))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .slice(0, 5);

  const rowRefs = useRef({});
  useEffect(() => {
    if (!focusDate) return;
    const row = Object.values(rowRefs.current).find((el) => el?.dataset?.date === focusDate);
    if (row) row.scrollIntoView({ behavior: "smooth", block: "center" });
    const t = setTimeout(() => clearFocusDate?.(), 4000);
    return () => clearTimeout(t);
  }, [focusDate]);

  const sendOffer = (cancellation, waiting) => {
    const message = `Hi ${firstName(waiting.customerName)}, we've had a cancellation on ${fmtDate(cancellation.date)} — would you like to move your existing date (currently ${fmtDate(waiting.date)}) to this one instead? Please confirm and we'll get you switched over.`;
    if (!waiting.phone) { alert(`${waiting.customerName || "This customer"} has no phone number on file.`); return; }
    window.open(whatsappLink(waiting.phone, message), "_blank");
    updateBooking(cancellation.id, { cancellationOfferedTo: waiting.id, cancellationOfferedAt: Date.now() });
  };
  const confirmMove = (cancellation, waiting) => {
    if (!window.confirm(`Move ${waiting.customerName || "this customer"} from ${fmtDate(waiting.date)} to ${fmtDate(cancellation.date)}? Only do this once they've confirmed over WhatsApp.`)) return;
    updateBooking(waiting.id, { date: cancellation.date, notifyIfEarlierSlot: false });
    updateBooking(cancellation.id, { cancellationFilled: true });
  };
  const tryOther = (cancellation) => updateBooking(cancellation.id, { cancellationOfferedTo: null, cancellationOfferedAt: null });
  const removeFromWaitingList = (b) => { if (window.confirm(`Take ${b.customerName || "this customer"} off the waiting list?`)) updateBooking(b.id, { notifyIfEarlierSlot: false }); };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
          <CalendarX size={16} color="var(--amber)" /> Open cancellations
        </div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 14 }}>
          Dates freed up by a customer cancelling — soonest first. Offer one to the next Ingenium job or someone on the waiting list below, and only tick it filled once they've actually confirmed.
        </div>
        {openCancellations.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--muted)", padding: "10px 0" }}>No open cancellations right now.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {openCancellations.map((c) => {
              const offered = c.cancellationOfferedTo ? bookingById[c.cancellationOfferedTo] : null;
              const nextIngenium = nextIngeniumFor(c);
              const eligibleWaiting = waitingList.filter((w) => w.business === c.business && !nextIngenium.some((n) => n.id === w.id));
              const pickedId = offerPicks[c.id] || "";
              return (
                <div
                  key={c.id}
                  ref={(el) => { rowRefs.current[c.id] = el; }}
                  data-date={c.date}
                  className="wb-panel"
                  style={{ padding: 12, borderColor: focusDate === c.date ? "var(--amber)" : undefined }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, alignItems: "baseline" }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{fmtDate(c.date)} <span style={{ fontWeight: 400, color: "var(--muted)", fontSize: 12 }}>· {c.business}</span></div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>
                      Was {c.customerName || "Unnamed"} — {carOf(c)} — {jtName(c.jobTypeId)} ({daysOf(c)}) — cancelled {c.customerCancelledAt ? fmtDate(new Date(c.customerCancelledAt).toISOString().slice(0, 10)) : ""}
                    </div>
                  </div>
                  {offered ? (
                    <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
                      <span>Offered to <strong>{offered.customerName || "Unnamed"}</strong> ({carOf(offered)} — {jtName(offered.jobTypeId)}, currently {fmtDate(offered.date)}) — awaiting their reply.</span>
                      <button className="wb-btn" style={{ padding: "6px 10px", minHeight: 30 }} onClick={() => confirmMove(c, offered)}><Check size={13} /> They said yes — move them</button>
                      <button className="wb-btn-ghost" style={{ padding: "6px 10px", minHeight: 30 }} onClick={() => tryOther(c)}>Try someone else</button>
                    </div>
                  ) : (
                    <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <select className="wb-select" style={{ maxWidth: 280 }} value={pickedId} onChange={(e) => setOfferPicks((prev) => ({ ...prev, [c.id]: e.target.value }))}>
                        <option value="">Select who to offer it to…</option>
                        {nextIngenium.length > 0 && (
                          <optgroup label="Next Ingenium jobs (easy to fit in)">
                            {nextIngenium.map((w) => <option key={w.id} value={w.id}>{w.customerName || "Unnamed"} — {carOf(w)} — {jtName(w.jobTypeId)} ({daysOf(w)}) — currently {fmtDate(w.date)}{w.notifyIfEarlierSlot ? " ★ waiting" : ""}</option>)}
                          </optgroup>
                        )}
                        <optgroup label="Waiting list">
                          {eligibleWaiting.length === 0 && <option value="" disabled>No one else waiting for {c.business}</option>}
                          {eligibleWaiting.map((w) => <option key={w.id} value={w.id}>{w.customerName || "Unnamed"} — {carOf(w)} — {jtName(w.jobTypeId)} ({daysOf(w)}) — currently {fmtDate(w.date)}</option>)}
                        </optgroup>
                      </select>
                      <button
                        className="wb-btn-ghost" disabled={!pickedId} style={!pickedId ? { opacity: 0.5, cursor: "not-allowed" } : {}}
                        onClick={() => { const w = bookingById[pickedId]; if (w) sendOffer(c, w); }}
                      ><MessageCircle size={13} /> WhatsApp offer</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
          <Bookmark size={16} color="var(--amber)" /> Waiting for an earlier slot
        </div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 14 }}>
          Ticked on the booking form — still diarised on their own date below until offered and moved above.
        </div>
        {waitingList.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--muted)", padding: "10px 0" }}>No one's asked to be notified of an earlier slot right now.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {waitingList.map((w) => (
              <div key={w.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 13, padding: "8px 10px", borderRadius: 6, background: "var(--panel2)" }}>
                <div>
                  <strong>{w.customerName || "Unnamed"}</strong> <span style={{ color: "var(--muted)" }}>{carOf(w)} · {jtName(w.jobTypeId)} ({daysOf(w)}) · currently {fmtDate(w.date)} · {w.business}</span>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="wb-btn-ghost" style={{ padding: "5px 9px", minHeight: 28, fontSize: 12 }} onClick={() => onOpenBooking(w)}>Open on Calendar</button>
                  <button className="wb-btn-ghost" style={{ padding: "5px 9px", minHeight: 28, fontSize: 12 }} onClick={() => removeFromWaitingList(w)}><X size={12} /> Remove</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// A scannable list of every job and its traffic-light status, for when
// clicking through the calendar day by day is slower than just wanting to
// see what's in, what's done, and what's ready to collect. Hides collected
// jobs by default — those are done and out the door — but they're a tick
// away.
function JobsTableTab({ bookings, jobTypes, parts, updateBooking, onOpenBooking, onPrintSelected, onPrintStillToFinish, onPrintVehicles }) {
  const [showCollected, setShowCollected] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  // Which rows are ticked for a bulk reprint — e.g. tick every car
  // currently "Arrived" top to bottom, then print the lot in one go
  // instead of opening and printing each booking one at a time.
  const [selected, setSelected] = useState(() => new Set());
  const jtIndex = useMemo(() => Object.fromEntries(jobTypes.map((j) => [j.id, j.name])), [jobTypes]);
  const rows = useMemo(() => {
    return bookings
      .filter((b) => showCollected || !b.completed)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }, [bookings, showCollected]);
  const allVisibleSelected = rows.length > 0 && rows.every((b) => selected.has(b.id));
  // Complete & invoice: same as COMP, then the Zoho invoice is raised straight
  // away (once only — never a second one if the job already has an invoice).
  const [invoicingIds, setInvoicingIds] = useState(() => new Set());
  const completeAndInvoice = async (b) => {
    const turningOn = !b.completed;
    toggleCollectedComplete(b, updateBooking, jobTypes);
    if (!turningOn || b.zohoInvoiceId || invoicingIds.has(b.id)) return;
    if (!(b.jobValue > 0)) { alert(`${b.customerName || "This job"} has no job value set, so no Zoho invoice was created. It's marked complete — set the price and use "Create Zoho invoice" on the booking.`); return; }
    setInvoicingIds((prev) => new Set(prev).add(b.id));
    const { data, error } = await sendBookingToZoho(b, jobTypes, parts);
    setInvoicingIds((prev) => { const next = new Set(prev); next.delete(b.id); return next; });
    if (error) { alert(`${error}\n\n${b.customerName || "The job"} is marked complete but NOT invoiced — use "Create Zoho invoice" on the booking.`); return; }
    updateBooking(b.id, { zohoInvoiceId: data.invoiceId, zohoInvoiceNumber: data.invoiceNumber, zohoInvoiceUrl: data.invoiceUrl });
  };
  const toggleRow = (id) => setSelected((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  const toggleAllVisible = () => setSelected((prev) => {
    if (allVisibleSelected) return new Set();
    return new Set(rows.map((b) => b.id));
  });
  const printSelected = () => {
    const chosen = rows.filter((b) => selected.has(b.id));
    if (chosen.length === 0) return;
    onPrintSelected(chosen);
    setSelected(new Set());
  };

  // Downloads a PDF of every outstanding job (oldest first) — separate from
  // the print button, which sends the same sheet to the reception printer
  // instead of a file that can be forwarded to a technician directly.
  const downloadStillToFinishPdf = async () => {
    setDownloadingPdf(true);
    try {
      const stfRows = stillToFinishRows(bookings, jobTypes);
      const res = await fetch("/api/office/jobs-still-to-finish-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: stfRows, generatedAt: new Date().toISOString() }),
      });
      if (!res.ok) { alert("Failed to generate the PDF."); return; }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `jobs-still-to-finish-${todayISO()}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert("Failed to generate the PDF — check your connection and try again.");
    }
    setDownloadingPdf(false);
  };

  return (
    <div className="wb-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>Jobs</div>
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={showCollected} onChange={(e) => setShowCollected(e.target.checked)} /> Show collected
          </label>
          <button className="wb-btn-ghost" onClick={onPrintStillToFinish} title="Print every outstanding job, oldest first">
            <Printer size={13} /> Print daily list
          </button>
          <button className="wb-btn" onClick={onPrintVehicles} title="Print the cars physically in the workshop right now, in date order">
            <Printer size={13} /> Print vehicles in workshop
          </button>
          <button className="wb-btn-ghost" disabled={downloadingPdf} style={downloadingPdf ? { opacity: 0.5, cursor: "not-allowed" } : {}} onClick={downloadStillToFinishPdf} title="Download the same list as a PDF to send to the guys">
            <Download size={13} /> {downloadingPdf ? "Generating…" : "Download PDF"}
          </button>
          <button className="wb-btn" disabled={selected.size === 0} style={selected.size === 0 ? { opacity: 0.5, cursor: "not-allowed" } : {}} onClick={printSelected}>
            <Printer size={13} /> Print selected{selected.size > 0 ? ` (${selected.size})` : ""}
          </button>
        </div>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="wb-table">
          <thead>
            <tr>
              <th style={{ width: 30 }}><input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible} /></th>
              <th>Date</th><th>Customer</th><th>Reg</th><th>Business</th><th>Job type</th><th>Status</th>
              <th style={{ textAlign: "center" }}>Done</th><th style={{ textAlign: "center" }}>Collected &amp; paid (+ invoice)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => {
              const st = bookingStatus(b);
              return (
                <tr key={b.id} onClick={() => onOpenBooking(b)} style={{ cursor: "pointer" }}>
                  <td onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={selected.has(b.id)} onChange={() => toggleRow(b.id)} /></td>
                  <td>{fmtDate(b.date)}</td>
                  <td>{b.customerName || "Unnamed"}</td>
                  <td className="wh-mono">{b.reg || "—"}</td>
                  <td>{b.business}</td>
                  <td>{jtIndex[b.jobTypeId] || "—"}</td>
                  <td><span style={{ color: st.color || "var(--muted)", fontWeight: 700 }}>{st.label}</span></td>
                  <td style={{ textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" style={{ width: 24, height: 24, cursor: "pointer", accentColor: "#ffb84d" }} checked={!!b.workshopCompleted} onChange={() => toggleWorkshopDone(b, updateBooking)} title={b.workshopCompleted ? "Mark as not yet done" : "Done — same as DONE on the calendar"} />
                  </td>
                  <td style={{ textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" style={{ width: 24, height: 24, cursor: "pointer", accentColor: "var(--green)" }} checked={!!b.completed} disabled={invoicingIds.has(b.id)} onChange={() => completeAndInvoice(b)} title={b.completed ? "Mark as not yet complete" : "Complete and send the invoice to Zoho"} />
                    {b.zohoInvoiceId && <div style={{ fontSize: 10, color: "var(--green)", fontWeight: 700 }}>Invoiced{b.zohoInvoiceNumber ? ` #${b.zohoInvoiceNumber}` : ""}</div>}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={9} style={{ textAlign: "center", color: "var(--muted)", padding: 20 }}>No jobs to show.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Technician-flagged extra work waiting on office to price, mark whether
// it's in stock, and send the AI-written distance approval report. Nothing
// reaches the customer until office fills in price and hits send — the
// technician's job is only to describe what was found.
function PendingApprovalBanner({ jobApprovals, jobCards, bookings, jobTypes, updateJobApproval, removeJobApproval }) {
  const pending = useMemo(() => jobApprovals.filter((a) => a.status === "draft"), [jobApprovals]);
  const [drafts, setDrafts] = useState({});
  const [sendingId, setSendingId] = useState(null);
  const [errorId, setErrorId] = useState(null);

  if (pending.length === 0) return null;

  const setDraft = (id, patch) => setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const send = async (approval) => {
    const draft = drafts[approval.id] || {};
    const price = Number(draft.price);
    if (!price || price <= 0) { setErrorId(approval.id); return; }
    if (!bookings.find((b) => b.id === approval.bookingId)?.phone) { alert("This booking has no phone number on file — add one first, as approval requests go out over WhatsApp."); return; }
    setErrorId(null);
    setSendingId(approval.id);
    try {
      const res = await fetch("/api/office/send-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalId: approval.id, price, cost: Number(draft.cost) > 0 ? Number(draft.cost) : undefined, inStock: !!draft.inStock }),
      });
      const data = await res.json();
      if (!res.ok) { alert(data.error || "Failed to generate the approval report."); setSendingId(null); return; }
      // Optimistic — realtime will bring in the server's ai_writeup/status once it lands.
      updateJobApproval(approval.id, { price, ...(Number(draft.cost) > 0 ? { cost: Number(draft.cost) } : {}), inStock: !!draft.inStock, status: "sent", sentAt: Date.now() });

      // Goes to the customer over WhatsApp only — no email. The link opens
      // the full write-up with approve/decline.
      const card = jobCards.find((c) => c.id === approval.jobCardId);
      const booking = bookings.find((b) => b.id === approval.bookingId);
      const cardVehicle = [card?.make, card?.model].filter(Boolean).join(" ");
      const msg = `Hi ${firstName(card?.customerName || booking?.customerName)}, we've found some extra work needed on your ${cardVehicle || booking?.vehicleModel || "vehicle"} (${card?.reg || booking?.reg || ""}) while carrying out the booked job.\n\nPrice for the extra work: £${price.toFixed(2)}\n${draft.inStock ? "The part is in stock, so we can do it while your vehicle is still with us." : "The part isn't in stock, so it would need to be ordered."}\n\nPlease tap the link to see the details and approve or decline:\n${data.approveUrl}`;
      window.open(whatsappLink(booking.phone, msg), "_blank");
    } catch {
      alert("Failed to send the approval report — check your connection and try again.");
    }
    setSendingId(null);
  };

  return (
    <div className="wb-panel" style={{ borderColor: "var(--amber)" }}>
      <div style={{ fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", gap: 8, marginBottom: 10, color: "var(--amber2)" }}>
        <AlertTriangle size={15} /> {pending.length} extra-work request{pending.length !== 1 ? "s" : ""} waiting on a price
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {pending.map((a) => {
          const card = jobCards.find((c) => c.id === a.jobCardId);
          const booking = bookings.find((b) => b.id === a.bookingId);
          const jt = booking && jobTypes.find((j) => j.id === booking.jobTypeId);
          const draft = drafts[a.id] || {};
          return (
            <div key={a.id} style={{ border: "1px solid var(--line)", borderRadius: 6, padding: 10, background: "var(--panel2)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 6 }}>
                <div>
                  <strong style={{ fontSize: 13 }}>{card?.customerName || "Unknown customer"}</strong>{" "}
                  <span style={{ color: "var(--muted)", fontSize: 12 }}>{card?.reg ? `— ${card.reg}` : ""}{jt ? ` · ${jt.name}` : ""}</span>
                </div>
                <button onClick={() => { if (confirm("Discard this extra-work request? The technician's note will be deleted.")) removeJobApproval(a.id); }} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={14} /></button>
              </div>
              <div style={{ fontSize: 12, color: "var(--text)", marginBottom: 10, whiteSpace: "pre-wrap" }}>{a.description}</div>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                <input type="number" min="0" step="0.01" placeholder="Price £" className="wb-input" style={{ width: 100 }}
                  value={draft.price ?? ""} onChange={(e) => setDraft(a.id, { price: e.target.value })} />
                <input type="number" min="0" step="0.01" placeholder="Cost £" className="wb-input" style={{ width: 100 }} title="What the parts / work cost us — goes onto the booking when the customer approves"
                  value={draft.cost ?? ""} onChange={(e) => setDraft(a.id, { cost: e.target.value })} />
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!draft.inStock} onChange={(e) => setDraft(a.id, { inStock: e.target.checked })} />
                  In stock — can be done while it's in
                </label>
                <button className="wb-btn" style={{ padding: "8px 12px", minHeight: 32, marginLeft: "auto" }} disabled={sendingId === a.id} onClick={() => send(a)}>
                  {sendingId === a.id ? "Sending…" : "Generate & send"}
                </button>
              </div>
              {errorId === a.id && <div style={{ color: "var(--red)", fontSize: 11, marginTop: 6 }}>Enter a price before sending.</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// The job name on a booking card. Under it sits the booking's total cost (parts,
// labour, transport and extra costs, ex VAT) in black so it's invisible on the
// dark card; click the job name to reveal it, click again to hide it.
function BookingJobLine({ booking, jobTypes, parts, children }) {
  const [shown, setShown] = useState(false);
  // Includes the labour / house-charge lines (internal) — this figure is for quoting only and never reaches Profitability.
  const partsCost = (booking.partsCostOverride != null ? booking.partsCostOverride : partsCostForBooking(booking, jobTypes, parts)) + internalCostForBooking(booking, jobTypes, parts);
  const extra = (booking.extraCosts || []).reduce((sum, c) => sum + (c.amount || 0), 0);
  const total = partsCost + (booking.labourCost || 0) + (booking.transportCost || 0) + extra;
  return (
    <div onClick={() => setShown((v) => !v)} style={{ cursor: "pointer", marginTop: 2 }} title="Click to show or hide what this job costs">
      <div style={{ fontSize: 11, color: "var(--amber2)" }}>{children}</div>
      <div style={{ fontSize: 11, color: shown ? "var(--muted)" : "#000", userSelect: shown ? "text" : "none" }}>Cost £{total.toFixed(2)}</div>
    </div>
  );
}

// Shows any booking due its 2-days-before reminder: within the next 2 days,
// originally booked with more than 2 days' notice, and not already sent.
function TwoDayReminderBanner({ bookings, updateBooking }) {
  const candidates = useMemo(() => reminderCandidates(bookings), [bookings]);
  if (candidates.length === 0) return null;

  const send = (b) => {
    window.open(whatsappLink(b.phone, reminderMessage(b)), "_blank");
    updateBooking(b.id, { reminderSent: true });
  };

  return (
    <div className="wb-panel" style={{ borderColor: "var(--amber)" }}>
      <div style={{ fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", gap: 8, marginBottom: 10, color: "var(--amber2)" }}>
        <AlertTriangle size={15} /> {candidates.length} booking{candidates.length !== 1 ? "s" : ""} due a reminder
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {candidates.map((b) => (
          <div key={b.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ fontSize: 13 }}>
              <strong>{b.customerName || "Unnamed"}</strong> <span style={{ color: "var(--muted)" }}>— in on {fmtDate(b.date)}</span>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button className="wb-btn-ghost" style={{ padding: "8px 12px", minHeight: 32 }} onClick={() => send(b)}>
                <MessageCircle size={13} /> Send WhatsApp reminder
              </button>
              <button className="wb-btn-ghost" style={{ padding: "8px 12px", minHeight: 32 }} title="They've already confirmed with us — no reminder needed" onClick={() => updateBooking(b.id, { reminderSent: true })}>
                <Check size={13} /> Already confirmed
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Engine oil warning: as soon as the 0W-30 is down to OIL_ORDER_AT_LITRES, order
// more — it takes OIL_LEAD_DAYS to arrive. Quiet while stock is above that, or
// once an order for it is already on the way.
function OilOrderBanner({ rows }) {
  const oil = rows.find(isMainOil);
  if (!oil || oil.stock > OIL_ORDER_AT_LITRES) return null;
  const onOrder = oil.onOrder || 0;
  const arrive = addDaysISO(todayISO(), OIL_LEAD_DAYS);
  if (onOrder > 0) {
    return (
      <div className="wb-panel" style={{ marginBottom: 12, fontSize: 13 }}>
        <strong>Oil:</strong> {Math.round(oil.stock)} L on the shelf, {Math.round(onOrder)} L on order — nothing more to do.
      </div>
    );
  }
  return (
    <div className="wb-panel" style={{ marginBottom: 12, borderColor: "var(--red)" }}>
      <div style={{ fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", gap: 8, color: "var(--red)" }}>
        <AlertTriangle size={15} /> Order oil now — {oil.name.trim()} is down to {Math.round(oil.stock)} L
      </div>
      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
        We reorder at {OIL_ORDER_AT_LITRES} L and it takes {OIL_LEAD_DAYS} days to arrive (an order today lands about {fmtDate(arrive)}). Nothing is on order yet. Record the order on the Stock tab when it's placed.
      </div>
    </div>
  );
}

// Turbo jobs go to GP Turbochargers, not Lymm Engine Components. Nothing is
// emailed until the office presses Send here (an old turbo has to go back).
const isTurboJobName = (n) => /turbo/i.test(n || "") && !/rebuild/i.test(n || "");
function GpTurboBanner({ bookings, jobTypes, updateBooking }) {
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const rows = useMemo(() => {
    const today = todayISO();
    const nameOf = (id) => jobTypes.find((j) => j.id === id)?.name || "";
    return bookings
      .filter((b) => b.date && b.date >= today && !b.provisional && !b.completed && !b.workshopCompleted && !b.noShow && !b.customerCancelled && b.turboRequestedDate !== b.date)
      .map((b) => ({ b, turbos: [nameOf(b.jobTypeId), ...(b.extraJobTypeIds || []).map(nameOf)].filter(isTurboJobName) }))
      .filter((r) => r.turbos.length)
      .sort((x, y) => x.b.date.localeCompare(y.b.date));
  }, [bookings, jobTypes]);
  if (rows.length === 0) return null;
  const send = async (b) => {
    if (!confirm(`Email GP Turbochargers (Sandy) asking for a turbo for ${b.reg || "this car"} ${b.vehicleModel || ""}, coming in ${fmtDate(b.date)}?\n\nRemember the old turbo has to go back to them.`)) return;
    setBusyId(b.id); setError("");
    try {
      const res = await fetch("/api/office/gp-turbo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: b.id }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Couldn't send");
      updateBooking(b.id, { turboRequestedDate: b.date });
    } catch (e) { setError(e?.message || "Couldn't send"); }
    setBusyId(null);
  };
  return (
    <div className="wb-panel" style={{ borderColor: "var(--amber)" }}>
      <div style={{ fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", gap: 8, marginBottom: 4, color: "var(--amber2)" }}>
        <Mail size={15} /> Turbo to ask GP Turbochargers for ({rows.length})
      </div>
      <div style={{ color: "var(--muted)", fontSize: 12, marginBottom: 10 }}>Nothing is sent until you press Send. Remember the old turbo has to go back to them.</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {rows.map(({ b, turbos }) => (
          <div key={b.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ fontSize: 13 }}>
              <strong className="wh-mono">{b.reg || "No reg"}</strong> {b.vehicleModel || ""}
              <div style={{ color: "var(--muted)", fontSize: 12 }}>{turbos.join(" + ")} — in {fmtDate(b.date)}{b.turboRequestedDate ? " (date changed since GP were asked)" : ""}</div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button className="wb-btn" style={{ padding: "8px 12px", minHeight: 32 }} disabled={busyId === b.id} onClick={() => send(b)}>
                <Mail size={13} /> {busyId === b.id ? "Sending…" : "Send to GP Turbochargers"}
              </button>
              <button className="wb-btn-ghost" style={{ padding: "8px 12px", minHeight: 32 }} title="Already sorted it (phone call etc.) — stop showing this" onClick={() => updateBooking(b.id, { turboRequestedDate: b.date })}>
                <Check size={13} /> Already asked
              </button>
            </div>
          </div>
        ))}
      </div>
      {error && <div style={{ color: "#e2574c", fontSize: 12, marginTop: 8 }}>{error}</div>}
    </div>
  );
}

// Payment Assist customers coming in on the next working day (Friday for a
// Monday job) — shows name + number so someone rings them to set the finance
// up before the car arrives. "Called / set up" clears it.
function paymentAssistCallMessage(b, when) {
  return `Hi ${firstName(b.customerName)}, you're booked in with us ${when}. We'd like to give you a quick call to get your Payment Assist set up before the car comes in — is there a good time today?`;
}
function PaymentAssistCallBanner({ bookings, updateBooking }) {
  const { rows, nextDay } = useMemo(() => {
    const today = todayISO();
    let next = addDaysISO(today, 1);
    while ([0, 6].includes(new Date(`${next}T00:00:00`).getDay())) next = addDaysISO(next, 1);
    const rows = bookings
      .filter((b) => /payment assist/i.test(b.paymentMethod || "") && !b.paymentAssistCalled && !b.provisional && !b.completed && !b.noShow && !b.customerCancelled && b.date >= today && b.date <= next)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.customerName || "").localeCompare(b.customerName || ""));
    return { rows, nextDay: next };
  }, [bookings]);
  if (rows.length === 0) return null;
  const whenOf = (b) => (b.date === todayISO() ? "today" : b.date === nextDay ? (daysBetweenISO(todayISO(), b.date) === 1 ? "tomorrow" : `on ${fmtDate(b.date)}`) : `on ${fmtDate(b.date)}`);

  return (
    <div className="wb-panel" style={{ borderColor: "var(--amber)" }}>
      <div style={{ fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", gap: 8, marginBottom: 10, color: "var(--amber2)" }}>
        <Phone size={15} /> Payment Assist — call to set up ({rows.length})
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {rows.map((b) => (
          <div key={b.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ fontSize: 13 }}>
              <strong>{b.customerName || "Unnamed"}</strong>{" "}
              <a href={`tel:${b.phone}`} className="wh-mono" style={{ color: "inherit", fontWeight: 700 }}>{b.phone || "no number"}</a>
              <div style={{ color: "var(--muted)", fontSize: 12 }}>{[b.reg, b.vehicleModel].filter(Boolean).join(" · ")} — in {whenOf(b)} ({fmtDate(b.date)})</div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {b.phone && (
                <a className="wb-btn-ghost" style={{ padding: "8px 12px", minHeight: 32, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }} href={`tel:${b.phone}`}>
                  <Phone size={13} /> Call
                </a>
              )}
              {b.phone && (
                <button className="wb-btn-ghost" style={{ padding: "8px 12px", minHeight: 32 }}
                  onClick={() => window.open(whatsappLink(b.phone, paymentAssistCallMessage(b, whenOf(b))), "_blank")}>
                  <MessageCircle size={13} /> WhatsApp
                </button>
              )}
              <button className="wb-btn" style={{ padding: "8px 12px", minHeight: 32 }} onClick={() => updateBooking(b.id, { paymentAssistCalled: true })}>
                <Check size={13} /> Called / set up
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Bookings marked complete 2+ days ago, due a check-in + review-request message.
function FollowUpBanner({ bookings, updateBooking }) {
  const candidates = useMemo(() => followUpCandidates(bookings), [bookings]);
  if (candidates.length === 0) return null;

  const send = (b) => {
    window.open(whatsappLink(b.phone, followUpMessage(b)), "_blank");
    updateBooking(b.id, { followupSent: true });
  };
  const dismiss = (b) => updateBooking(b.id, { followupSent: true });

  return (
    <div className="wb-panel" style={{ borderColor: "var(--green)" }}>
      <div style={{ fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", gap: 8, marginBottom: 10, color: "var(--green)" }}>
        <Check size={15} /> {candidates.length} booking{candidates.length !== 1 ? "s" : ""} due a follow-up
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {candidates.map((b) => (
          <div key={b.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ fontSize: 13 }}>
              <strong>{b.customerName || "Unnamed"}</strong> <span style={{ color: "var(--muted)" }}>— collected {fmtDate(new Date(b.completedAt).toISOString().slice(0, 10))}</span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="wb-btn-ghost" style={{ padding: "8px 12px", minHeight: 32 }} onClick={() => dismiss(b)} title="Mark as followed up without sending a WhatsApp message">Dismiss</button>
              <button className="wb-btn-ghost" style={{ padding: "8px 12px", minHeight: 32 }} onClick={() => send(b)}>
                <MessageCircle size={13} /> Send WhatsApp follow-up
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Bookings marked complete 4+ days ago, due the dedicated review check —
// separate from the softer 2-day check-in above. Lets Office record either
// that the reminder was sent, or that the customer had already left a
// review, without sending anything in the latter case.
function ReviewFollowUpBanner({ bookings, updateBooking }) {
  const candidates = useMemo(() => reviewFollowUpCandidates(bookings), [bookings]);
  if (candidates.length === 0) return null;

  const send = (b) => {
    window.open(whatsappLink(b.phone, reviewFollowUpMessage(b)), "_blank");
    updateBooking(b.id, { reviewFollowupDone: true });
  };
  const markAlreadyReviewed = (b) => updateBooking(b.id, { reviewFollowupDone: true });

  return (
    <div className="wb-panel" style={{ borderColor: "var(--amber)" }}>
      <div style={{ fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", gap: 8, marginBottom: 10, color: "var(--amber2)" }}>
        <AlertTriangle size={15} /> {candidates.length} booking{candidates.length !== 1 ? "s" : ""} due a review check
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {candidates.map((b) => (
          <div key={b.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ fontSize: 13 }}>
              <strong>{b.customerName || "Unnamed"}</strong> <span style={{ color: "var(--muted)" }}>— completed {fmtDate(new Date(b.completedAt).toISOString().slice(0, 10))} · {b.business}</span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="wb-btn-ghost" style={{ padding: "8px 12px", minHeight: 32 }} onClick={() => markAlreadyReviewed(b)}>Already reviewed</button>
              <button className="wb-btn-ghost" style={{ padding: "8px 12px", minHeight: 32 }} onClick={() => send(b)}>
                <MessageCircle size={13} /> Send review reminder
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Parts cost for a job type's recipe, priced from the Stock tab's cost prices.
function partsCostForJobType(jt, parts) {
  return jt ? jt.bom.reduce((sum, l) => { const p = parts.find((x) => x.id === l.partId); return sum + (p?.costPrice || 0) * l.qty; }, 0) : 0;
}
// A booking's main job type plus any extras added on top (e.g. Timing Chain
// Replacement + Single Turbo (Recon) on the same vehicle).
function bookingJobTypeIds(booking) {
  return [booking.jobTypeId, ...(booking.extraJobTypeIds || [])].filter(Boolean);
}
// Combined recipe across every job type on a booking, parts aggregated by id
// so 1x oil filter from two different recipes shows as one 2x line.
function combinedBom(jobTypeIds, jobTypes) {
  const qtyByPart = {};
  jobTypeIds.forEach((id) => {
    const jt = jobTypes.find((j) => j.id === id);
    jt?.bom.forEach((l) => { qtyByPart[l.partId] = (qtyByPart[l.partId] || 0) + l.qty; });
  });
  return Object.entries(qtyByPart).map(([partId, qty]) => ({ partId, qty }));
}
// Full recipe for a booking: main + extra job types, plus any one-off extra
// parts added straight from Stock (folded into the same part if it overlaps),
// then any per-booking quantity overrides win outright — a part whose real
// quantity varies by vehicle (e.g. Followers: some cars take 3, some 6)
// shouldn't be stuck at the job type's fixed template default.
function fullBookingBom(booking, jobTypes) {
  const qtyByPart = Object.fromEntries(combinedBom(bookingJobTypeIds(booking), jobTypes).map((l) => [l.partId, l.qty]));
  (booking.extraParts || []).forEach((l) => { qtyByPart[l.partId] = (qtyByPart[l.partId] || 0) + l.qty; });
  (booking.bomQtyOverrides || []).forEach((l) => { qtyByPart[l.partId] = l.qty; });
  return Object.entries(qtyByPart).filter((l) => l[1] > 0).map(([partId, qty]) => ({ partId, qty }));
}
// A part's cost price is derived from stock batches and shared across every
// booking that uses it — fine most of the time, but sometimes a specific job
// paid a genuinely different price for a part (a one-off, or a part that's
// never been costed at all). This override — same shape/pattern as
// bomQtyOverrides — lets office correct just that one line on the
// Profitability breakdown without touching the part's real cost record.
function unitCostForBomLine(booking, partId, part) {
  const override = (booking.bomCostOverrides || []).find((o) => o.partId === partId);
  return override != null ? override.cost : (part?.costPrice || 0);
}
// One-off "Other" parts typed straight onto a booking — outside the Stock
// catalogue entirely, so they carry their own cost and retail price and
// never touch stock levels.
const customPartsCost = (booking) => (booking.customParts || []).reduce((sum, c) => sum + (c.cost || 0), 0);
const customPartsRetail = (booking) => (booking.customParts || []).reduce((sum, c) => sum + (c.retail || 0), 0);
// Labour Hours / Labour Hours (Rebuild) / House Charge sit on a job's recipe so
// the booking card can show a quick "what does this job cost" figure for quoting,
// but they must NOT flow into the Profitability page — so they are left out of
// partsCostForBooking and added back only where the card asks for them.
const isInternalCostPartName = (name) => /^(labour hours\b|house charge$)/i.test(String(name || "").trim());
function partsCostForBooking(booking, jobTypes, parts, includeInternal = false) {
  return fullBookingBom(booking, jobTypes).reduce((sum, l) => {
    const p = parts.find((x) => x.id === l.partId);
    if (!includeInternal && isInternalCostPartName(p?.name)) return sum;
    return sum + unitCostForBomLine(booking, l.partId, p) * l.qty;
  }, 0) + customPartsCost(booking);
}
// Cost of just the labour / house-charge lines on a booking's recipe.
function internalCostForBooking(booking, jobTypes, parts) {
  return partsCostForBooking(booking, jobTypes, parts, true) - partsCostForBooking(booking, jobTypes, parts, false);
}
// Shared by the per-booking cost block and the Profitability tab's rollup.
// The money a job actually brings in. Once a booking has a Zoho invoice and its
// total has been read back, that wins over the quoted price — so an invoice
// edited, nilled or voided in Zoho flows through to every income figure.
const revenueOf = (b) => (b.zohoInvoiceId && b.invoiceTotal != null ? b.invoiceTotal : b.jobValue || 0);
const invoiceDiffers = (b) => !!b.zohoInvoiceId && b.invoiceTotal != null && Math.abs(b.invoiceTotal - (b.jobValue || 0)) > 0.05;

function computeProfit({ jobValue, labourCost, transportCost, partsCost, extraCostsTotal, vatRegistered }) {
  const vat = vatRegistered ? jobValue - jobValue / 1.2 : 0;
  return { vat, profit: jobValue - vat - partsCost - labourCost - transportCost - (extraCostsTotal || 0) };
}

// Builds the Zoho invoice for a booking and posts it — shared by the booking's
// "Create Zoho invoice" button and the Jobs tab's "Complete & invoice" tick so
// both always produce the same invoice. Returns { data } or { error }.
async function sendBookingToZoho(booking, jobTypes, parts) {
  const jt = jobTypes.find((j) => j.id === booking.jobTypeId);
  // "Timing Chain Kit, Camshaft Adjuster, ..." for one job type's own
  // recipe — same source data as the "Parts used" list shown on the card,
  // just names only (no quantities) for Zoho's line item description box.
  // A part overridden to 0 for this specific vehicle is left out entirely,
  // same as it would be everywhere else the BOM is shown.
  const describeJobTypeBom = (jobTypeId) => {
    const jtObj = jobTypes.find((j) => j.id === jobTypeId);
    if (!jtObj) return "";
    return jtObj.bom
      .filter((l) => {
        const override = (booking.bomQtyOverrides || []).find((o) => o.partId === l.partId);
        return override ? override.qty > 0 : true;
      })
      .map((l) => parts.find((p) => p.id === l.partId)?.name || l.partId)
      .join(", ");
  };
  try {
      // One invoice line per job type on the booking (Timing Chain Replacement,
      // Piston Cooling Jet Solenoid, etc. each priced separately) — never split
      // further into the individual parts within a job type, but each line's
      // own parts list goes into Zoho's description field. A booking saved
      // before the pricing breakdown existed falls back to one line for the
      // whole total, described with the full combined parts list.
      // One-off "Other" parts each get their own line at their retail price
      // (job value already includes them, so they're taken back out of the
      // single-line fallback below to avoid charging them twice).
      const customLines = (booking.customParts || []).filter((c) => c.retail > 0).map((c) => ({ name: c.description, amount: c.retail, description: "" }));
      const jobLines = booking.jobTypePrices?.length
        ? booking.jobTypePrices.map((p, i) => {
            // One-off extra parts (added straight from Stock, not tied to
            // any specific job type) have nowhere more specific to go, so
            // they're folded into the last line's description.
            const extra = i === booking.jobTypePrices.length - 1 && (booking.extraParts || []).length > 0
              ? booking.extraParts.map((l) => parts.find((p2) => p2.id === l.partId)?.name || l.partId).join(", ")
              : "";
            const workText = jobTypes.find((j) => j.id === p.jobTypeId)?.invoiceDescription;
            return {
              name: jobTypes.find((j) => j.id === p.jobTypeId)?.name || p.jobTypeId,
              amount: p.price,
              description: workText
                ? [workText, extra && `Additional parts: ${extra}`].filter(Boolean).join("\n\n")
                : [describeJobTypeBom(p.jobTypeId), extra].filter(Boolean).join(", "),
            };
          })
        : [{ name: jt?.name || "Workshop job", amount: Math.max(0, booking.jobValue - customPartsRetail(booking)), description: jt?.invoiceDescription || fullBookingBom(booking, jobTypes).map((l) => parts.find((p) => p.id === l.partId)?.name || l.partId).filter((n) => !/^house charge$/i.test(String(n).trim())).join(", ") }];
      const lineItems = [...jobLines, ...customLines];
      const res = await fetch("/api/office/zoho-invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business: booking.business, customerName: booking.customerName, phone: booking.phone, email: booking.email,
          jobValue: booking.jobValue, reg: booking.reg, lineItems,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { error: data.error || "Zoho invoice creation failed." };
      return { data };
    } catch (e) {
      return { error: "Zoho invoice creation failed — network error." };
    }
}

// Job value/labour/parts cost and profit used to be visible here — this is
// now pricing entry and transport/invoicing only. Profit stays visible in
// one place, the password-gated Profitability tab, rather than to anyone
// scanning a booking on the calendar.
function JobCostBlock({ booking, jt, jobTypes, parts, settings, updateBooking, addBookingExtraCost, removeBookingExtraCost }) {
  const [open, setOpen] = useState(false);
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [resendingInvoice, setResendingInvoice] = useState(false);
  const needsQuote = booking.business === "Timing Chain Specialists" && typeof booking.distanceMiles === "number" && booking.distanceMiles > 150;
  const draftQuoteEmail = () => {
    const recipients = (settings.transportCompanies || []).map((c) => c.email).filter(Boolean).join(",");
    const subject = encodeURIComponent(`Collection quote — ${booking.customerName || "customer"} — ${booking.reg || ""}`);
    const body = encodeURIComponent(`Hi,\n\nCould you quote to collect and return a customer vehicle for us?\n\nCustomer: ${booking.customerName || ""}\nVehicle registration: ${booking.reg || ""}\nPickup postcode: ${booking.postcode || ""}\nApprox distance: ${booking.distanceMiles || "?"} miles\nJob date: ${booking.date}\nJob type: ${jt?.name || ""}\n\nPlease treat this vehicle with care — it's the customer's own car.\n\nThanks,\nThe Timing Chain Specialists`);
    window.open(`mailto:${recipients}?subject=${subject}&body=${body}`, "_blank");
  };
  const messageTransport = () => {
    if (!settings.transportContactPhone) { alert(`Add a phone number for ${settings.transportContactName || "the transport contact"} in Settings first.`); return; }
    window.open(whatsappLink(settings.transportContactPhone, transportPriceRequestMessage(booking, settings.transportContactName)), "_blank");
  };
  // Re-emails the existing Zoho invoice (no edit, no new invoice). The address
  // is asked for first, pre-filled from the booking, so a wrong one on file can
  // be corrected before anything is sent.
  const resendZohoInvoice = async () => {
    const label = booking.zohoInvoiceNumber ? ` #${booking.zohoInvoiceNumber}` : "";
    const to = window.prompt(`Resend invoice${label} by email to this address (edit it if it's wrong):`, String(booking.email || "").replace(/^mailto:/i, "").trim());
    if (to === null) return;
    if (!to.trim()) { alert("Enter an email address to send the invoice to."); return; }
    setResendingInvoice(true);
    try {
      const res = await fetch("/api/office/zoho-invoice/resend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: booking.id, to: to.trim() }) });
      const data = await res.json().catch(() => ({}));
      alert(res.ok ? `Invoice${label} has been emailed to ${data.to}.` : (data.error || "The invoice couldn't be resent."));
    } catch {
      alert("The invoice couldn't be resent — check your connection and try again.");
    }
    setResendingInvoice(false);
  };
  const createZohoInvoice = async () => {
    setCreatingInvoice(true);
    const { data, error } = await sendBookingToZoho(booking, jobTypes, parts);
    if (error) alert(error);
    else updateBooking(booking.id, { zohoInvoiceId: data.invoiceId, zohoInvoiceNumber: data.invoiceNumber, zohoInvoiceUrl: data.invoiceUrl });
    setCreatingInvoice(false);
  };
  return (
    <div style={{ marginTop: 8, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }} onClick={() => setOpen((o) => !o)}>
        <div style={{ fontSize: 10, color: "var(--muted)", display: "flex", alignItems: "center", gap: 4 }}><PoundSterling size={10} /> Job pricing</div>
        <ChevronDown size={12} style={{ color: "var(--muted)", transform: open ? "rotate(0deg)" : "rotate(-90deg)", transition: "transform 0.1s" }} />
      </div>
      {open && (
        <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            <div><label className="wb-label">Job value £</label><input type="number" className="wb-input" value={booking.jobValue || ""} onChange={(e) => updateBooking(booking.id, { jobValue: parseFloat(e.target.value) || 0 })} />{invoiceDiffers(booking) && <div style={{ fontSize: 11, color: "var(--red)", marginTop: 4 }}>Zoho invoice now £{booking.invoiceTotal.toFixed(2)} — the figures use this</div>}</div>
            <div><label className="wb-label">Transport £</label><input type="number" className="wb-input" value={booking.transportCost || ""} onChange={(e) => updateBooking(booking.id, { transportCost: parseFloat(e.target.value) || 0 })} /></div>
          </div>
          {/* Labour cost is deliberately not editable here — Profitability is
              the one place it's entered/adjusted, so it isn't double-managed
              from two different screens. */}
          {isTimingChainReplacement(jt) && !booking.jobValue && (
            <button className="wb-btn-ghost" onClick={() => updateBooking(booking.id, STANDARD_TIMING_CHAIN_PRICE)}>Use standard timing chain pricing</button>
          )}
          {needsQuote && <button className="wb-btn-ghost" onClick={draftQuoteEmail}><Mail size={12} /> Draft transport quote request</button>}
          <div>
            <label className="wb-label">Additional costs</label>
            {(booking.extraCosts || []).length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 6 }}>
                {booking.extraCosts.map((c) => (
                  <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, background: "var(--panel2)", borderRadius: 6, padding: "5px 8px" }}>
                    <span>{c.description}</span>
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className="wh-mono">£{c.amount.toFixed(2)}</span>
                      <X size={12} style={{ cursor: "pointer", color: "var(--muted)" }} onClick={() => removeBookingExtraCost(booking.id, c.id)} />
                    </span>
                  </div>
                ))}
              </div>
            )}
            <button
              className="wb-btn-ghost"
              onClick={() => {
                const description = prompt("What's the additional cost for?");
                if (!description || !description.trim()) return;
                const amountStr = prompt(`£ amount for "${description.trim()}":`);
                const amount = parseFloat(amountStr);
                if (!amount || amount <= 0) return;
                addBookingExtraCost(booking.id, description.trim(), amount);
              }}
            >
              <Plus size={12} /> Add cost
            </button>
          </div>
          <div>
            <label className="wb-label">Payment method (agreed)</label>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
              {PAYMENT_METHODS.map((m) => (
                <label key={m} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                  <input
                    type="checkbox" checked={booking.paymentMethod === m}
                    onChange={() => updateBooking(booking.id, { paymentMethod: booking.paymentMethod === m ? "" : m })}
                  /> {m}
                </label>
              ))}
            </div>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
            <input type="checkbox" checked={!!booking.transportRequired} onChange={(e) => updateBooking(booking.id, { transportRequired: e.target.checked })} /> Transport required
          </label>
          {booking.transportRequired && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, background: "var(--panel2)", borderRadius: 6, padding: 8 }}>
              <button className="wb-btn-ghost" onClick={messageTransport}>
                <MessageCircle size={12} /> Message {settings.transportContactName || "transport"} for price & availability
              </button>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 11, color: booking.transportConfirmed === true ? "var(--green)" : booking.transportConfirmed === false ? "var(--red)" : "var(--muted)" }}>
                  {booking.transportConfirmed === true ? "Confirmed" : booking.transportConfirmed === false ? "Declined" : "Awaiting reply"}
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="wb-btn-ghost"
                    style={{ padding: "6px 10px", minHeight: "auto", ...(booking.transportConfirmed === true ? { borderColor: "var(--green)", color: "var(--green)" } : {}) }}
                    onClick={() => updateBooking(booking.id, { transportConfirmed: true })}
                  >
                    Confirmed
                  </button>
                  <button
                    className="wb-btn-ghost"
                    style={{ padding: "6px 10px", minHeight: "auto", ...(booking.transportConfirmed === false ? { borderColor: "var(--red)", color: "var(--red)" } : {}) }}
                    onClick={() => updateBooking(booking.id, { transportConfirmed: false })}
                  >
                    Declined
                  </button>
                </div>
              </div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!booking.transportCollected} onChange={(e) => updateBooking(booking.id, { transportCollected: e.target.checked })} /> Collected
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!booking.transportDelivered} onChange={(e) => updateBooking(booking.id, { transportDelivered: e.target.checked })} /> Delivered
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!booking.transportCustomerPaid} onChange={(e) => updateBooking(booking.id, { transportCustomerPaid: e.target.checked })} /> Customer paid
                </label>
              </div>
            </div>
          )}
          {(booking.workshopCompleted || booking.paymentMethod === "Payment Assist") && (
            booking.zohoInvoiceId ? (
              <>
                <a href={booking.zohoInvoiceUrl} target="_blank" rel="noopener noreferrer" className="wb-btn-ghost" style={{ textDecoration: "none", textAlign: "center", color: "var(--green)" }}>
                  <Check size={12} style={{ display: "inline", marginRight: 4 }} />Zoho invoice {booking.zohoInvoiceNumber ? `#${booking.zohoInvoiceNumber}` : ""} created
                </a>
                <button className="wb-btn-ghost" onClick={resendZohoInvoice} disabled={resendingInvoice}>
                  {resendingInvoice ? "Sending…" : "Resend invoice email"}
                </button>
              </>
            ) : (
              <button className="wb-btn-ghost" onClick={createZohoInvoice} disabled={creatingInvoice || !booking.jobValue}>
                {creatingInvoice ? "Creating…" : "Create Zoho invoice"}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}

// Same cost/profit maths as JobCostBlock, applied across every priced
// booking and rolled up by month. Unpriced bookings (no quote entered yet)
// are left out of the totals — they're not revenue yet — but counted
// separately so the numbers aren't silently missing jobs.
// The team bonus earned on this one car: every bonus type whose job types are on
// the booking pays its rate (same matching as the monthly bonus pot), and a
// piston jet + thermostat on the same car pays the £75 pair rate instead of
// £50 + £50. The pot itself is still paid out through the wages — this is just
// charging each car with what it earns, so per-job profit is honest.
function bookingBonus(booking, jobTypes, bonusRates) {
  if (!bonusRates || bonusRates.length === 0) return 0;
  const ids = new Set([booking.jobTypeId, ...(booking.extraJobTypeIds || [])].filter(Boolean));
  const has = (br) => !!br && (br.jobTypeIds || []).some((id) => ids.has(id));
  let total = bonusRates.reduce((sum, br) => sum + (has(br) ? (br.rate || 0) : 0), 0);
  const { pcj, thermo } = bonusComboRates(bonusRates);
  if (has(pcj) && has(thermo)) total += BONUS_COMBO_PAIR_RATE - ((pcj.rate || 0) + (thermo.rate || 0));
  return total;
}
function bookingProfit(booking, jobTypes, parts, settings, bonusRates, labourShare = null) {
  const jt = jobTypes.find((j) => j.id === booking.jobTypeId);
  // A manually-entered parts cost (set from the Profitability tab) always
  // wins over the auto-computed BOM total — for jobs where the recipe on
  // file doesn't match what was actually bought for that particular vehicle.
  const partsCost = booking.partsCostOverride != null ? booking.partsCostOverride : partsCostForBooking(booking, jobTypes, parts);
  const jobValue = revenueOf(booking), labourCost = labourShare ?? (booking.labourCost || 0), transportCost = booking.transportCost || 0;
  const extraCostsTotal = (booking.extraCosts || []).reduce((sum, c) => sum + (c.amount || 0), 0);
  const bonus = bookingBonus(booking, jobTypes, bonusRates);
  const { vat, profit: profitBeforeBonus } = computeProfit({ jobValue, labourCost, transportCost, partsCost, extraCostsTotal, vatRegistered: settings.vatRegistered });
  // bonus is returned for display only — it is deliberately not taken off profit.
  return { jt, partsCost, jobValue, labourCost, transportCost, extraCostsTotal, bonus, vat, profit: profitBeforeBonus };
}

// How many of each job type have actually been completed — main job AND
// every extra job type on the booking both counted (a Timing Chain +
// Turbo booking counts once for each). Shared between Profitability and
// Forecast so "how many have we done" can't drift between the two tabs
// from being computed two different ways.
// How many bonus-qualifying jobs actually happened in a given month, per
// bonus type — driven entirely by real booking data (completed, priced,
// and invoiced) rather than a number someone has to remember to type in.
// Grouped by the month the job was actually completed in, not the month it
// was originally booked for, since that's when the work — and the bonus —
// is actually earned. A bonus rate with no job types linked never counts
// anything, rather than guessing from its name.
// A piston cooling jet job and a thermostat housing job done on the SAME
// booking pay £75 together, not £50 + £50. Either one on its own stays £50
// (its normal rate). counts[BONUS_COMBO_KEY] holds how many bookings had both,
// and bonusComboAdjustment turns that into the (negative) £ to take off the pot.
const BONUS_COMBO_KEY = "__pistonThermoCombo";
const BONUS_COMBO_PAIR_RATE = 75;
function bonusComboRates(bonusRates) {
  return {
    pcj: bonusRates.find((br) => /piston cooling jet/i.test(br.name)),
    thermo: bonusRates.find((br) => /thermostat housing/i.test(br.name)),
  };
}
function bonusComboAdjustment(bonusRates, counts) {
  const { pcj, thermo } = bonusComboRates(bonusRates);
  if (!pcj || !thermo) return { count: 0, each: 0, total: 0 };
  const count = counts[BONUS_COMBO_KEY] || 0;
  const each = BONUS_COMBO_PAIR_RATE - ((pcj.rate || 0) + (thermo.rate || 0));
  return { count, each, total: count * each };
}
const bonusPotFor = (bonusRates, counts) =>
  bonusRates.reduce((sum, br) => sum + (counts[br.id] || 0) * br.rate, 0) + bonusComboAdjustment(bonusRates, counts).total;

function computeBonusCounts(bookings, bonusRates, month) {
  const counts = {};
  bonusRates.forEach((br) => { counts[br.id] = 0; });
  counts[BONUS_COMBO_KEY] = 0;
  const { pcj, thermo } = bonusComboRates(bonusRates);
  bookings.forEach((b) => {
    if (!b.completed || !(b.jobValue > 0) || !b.zohoInvoiceId) return;
    const completedMonth = b.completedAt ? new Date(b.completedAt).toISOString().slice(0, 7) : (b.date || "").slice(0, 7);
    if (completedMonth !== month) return;
    const ids = new Set([b.jobTypeId, ...(b.extraJobTypeIds || [])].filter(Boolean));
    bonusRates.forEach((br) => {
      if ((br.jobTypeIds || []).some((jtId) => ids.has(jtId))) counts[br.id] += 1;
    });
    const has = (br) => !!br && (br.jobTypeIds || []).some((jtId) => ids.has(jtId));
    if (has(pcj) && has(thermo)) counts[BONUS_COMBO_KEY] += 1;
  });
  // Jobs added by hand from the Profitability tab (e.g. an engine rebuild).
  bonusRates.forEach((br) => (br.adjustments || []).forEach((a) => { if (a.month === month) counts[br.id] += a.count || 1; }));
  return counts;
}

// Same qualifying criteria as computeBonusCounts, but the actual jobs
// behind each count — for the printable wages statement, which needs to
// show which customer/reg/job type each bonus was earned on rather than
// just a number.
function computeBonusJobs(bookings, bonusRates, jobTypes, month) {
  const jobs = {};
  bonusRates.forEach((br) => { jobs[br.id] = []; });
  bookings.forEach((b) => {
    if (!b.completed || !(b.jobValue > 0) || !b.zohoInvoiceId) return;
    const completedMonth = b.completedAt ? new Date(b.completedAt).toISOString().slice(0, 7) : (b.date || "").slice(0, 7);
    if (completedMonth !== month) return;
    const ids = [b.jobTypeId, ...(b.extraJobTypeIds || [])].filter(Boolean);
    bonusRates.forEach((br) => {
      const matchedId = ids.find((id) => (br.jobTypeIds || []).includes(id));
      if (!matchedId) return;
      const jt = jobTypes.find((j) => j.id === matchedId);
      jobs[br.id].push({ customerName: b.customerName || "Unnamed", reg: b.reg || "", jobTypeName: jt?.name || "" });
    });
  });
  bonusRates.forEach((br) => (br.adjustments || []).forEach((a) => {
    if (a.month !== month) return;
    for (let i = 0; i < (a.count || 1); i++) jobs[br.id].push({ customerName: a.description || "Added manually", reg: "", jobTypeName: "Added manually" });
  }));
  return jobs;
}

// Same basic + weekend + bonus-share math as StaffWagesSection's own inline
// version — pulled out here so the Profit & Loss section can compute a
// month's total wage outlay without duplicating that logic by hand.
function computeStaffWagesForMonth(month, staffWages, bonusRates, bookings) {
  const monthRows = staffWages.filter((w) => w.month === month);
  const bonusCounts = computeBonusCounts(bookings, bonusRates, month);
  const totalBonusPot = bonusPotFor(bonusRates, bonusCounts);
  const bonusSharers = monthRows.filter(getsBonus);
  const bonusPerPerson = bonusSharers.length > 0 ? totalBonusPot / bonusSharers.length : 0;
  const rowTotal = (w) => (w.basic || 0) + (w.weekendFullDays || 0) * WEEKEND_FULL_DAY_RATE + (w.weekendHalfDays || 0) * WEEKEND_HALF_DAY_RATE + bonusShareFor(w, bonusPerPerson);
  const totalOutlay = monthRows.reduce((sum, w) => sum + rowTotal(w), 0);
  // P&L, Monthly Totals and every profit figure count basic pay only. Weekend
  // days and the team bonus are shown alongside but never deducted.
  const basicTotal = monthRows.reduce((sum, w) => sum + wageCost(w), 0);
  const weekendPay = (w) => (w.weekendFullDays || 0) * WEEKEND_FULL_DAY_RATE + (w.weekendHalfDays || 0) * WEEKEND_HALF_DAY_RATE;
  const weekendTotal = monthRows.reduce((sum, w) => sum + weekendPay(w), 0);
  const extrasRows = monthRows
    .map((w) => ({ name: w.name, weekendFullDays: w.weekendFullDays || 0, weekendHalfDays: w.weekendHalfDays || 0, weekend: weekendPay(w), bonus: bonusShareFor(w, bonusPerPerson) }))
    .filter((r) => r.weekend > 0 || r.bonus > 0);
  return { monthRows, bonusCounts, totalBonusPot, bonusPerPerson, totalOutlay, rowTotal, basicTotal, weekendTotal, extrasTotal: weekendTotal + totalBonusPot, extrasRows };
}

// From this month the Profit & Loss takes its costs from Zoho Books.
const ZOHO_FROM = "2026-12";
const ZOHO_PARTS_ACCOUNTS = ["Purchases", "Stock", "Cost of Goods Sold"];
// Wages are worked out from the Hub's own pay rules instead of Zoho's payments.
const ZOHO_WAGE_ACCOUNTS = ["Salaries and Employee Wages"];
// A fixed-cost estimate is dropped once Zoho has a real figure for that month.
const FIXED_COVERED_BY_ZOHO = {
  rent: "Rent Expense", advertising: "Advertising And Marketing", mobiles: "Telephone Expense",
  broadband: "IT and Internet Expenses", ai: "IT and Internet Expenses", subscriptions: "IT and Internet Expenses",
};

// One month's P&L figures. `zoho` is that month's answer from /api/office/zoho-costs.
function plFigures({ month, totals, wages, fixedCosts, zoho }) {
  const accounts = month >= ZOHO_FROM && zoho?.connected ? zoho.accounts : null;
  const sum = (rows, field) => rows.reduce((t, r) => t + (r[field] || 0), 0);
  const partsCost = accounts ? sum(accounts.filter((a) => ZOHO_PARTS_ACCOUNTS.includes(a.name)), "total") : totals.partsCost;
  const zohoLines = accounts
    ? accounts.filter((a) => a.total !== 0 && !ZOHO_PARTS_ACCOUNTS.includes(a.name) && !ZOHO_WAGE_ACCOUNTS.includes(a.name)).sort((a, b) => b.total - a.total)
    : [];
  const inZoho = new Set((accounts || []).filter((a) => a.total > 0).map((a) => a.name));
  const fixed = accounts ? fixedCosts.filter((f) => !inZoho.has(FIXED_COVERED_BY_ZOHO[String(f.name).trim().toLowerCase()])) : fixedCosts;
  const fixedCostsTotal = sum(fixed, "amount");
  const transportCost = accounts ? 0 : totals.transportCost;
  const extraCostsTotal = accounts ? 0 : totals.extraCostsTotal;
  const grossProfit = totals.jobValue - totals.vat - partsCost;
  const netProfit = grossProfit - transportCost - extraCostsTotal - sum(zohoLines, "total") - wages.basicTotal - fixedCostsTotal;
  return {
    fromZoho: !!accounts, zohoLines, zohoSales: accounts ? zoho.sales : null, zohoReadAt: accounts ? zoho.fetchedAt : null,
    revenue: totals.jobValue, vat: totals.vat, partsCost, grossProfit, transportCost, extraCostsTotal,
    fixedCostsTotal, fixedCostsRows: fixed.map((f) => ({ name: f.name, amount: f.amount })), netProfit,
  };
}

// Zoho costs for each month asked for, re-read every 10 minutes while on screen.
function useZohoCosts(monthKeys) {
  const [byMonth, setByMonth] = useState({});
  const wanted = monthKeys.filter((k) => k >= ZOHO_FROM).join(",");
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    const load = () => wanted.split(",").forEach(async (key) => {
      let body;
      try {
        const res = await fetch(`/api/office/zoho-costs?month=${key}`);
        body = await res.json();
        if (!res.ok) body = { error: body.error || "Couldn't read costs from Zoho" };
      } catch {
        body = { error: "Couldn't reach Zoho" };
      }
      if (live) setByMonth((prev) => ({ ...prev, [key]: body }));
    });
    load();
    const timer = setInterval(load, 10 * 60 * 1000);
    return () => { live = false; clearInterval(timer); };
  }, [wanted]);
  return byMonth;
}

function jobTypeCompletionCounts(bookings, jobTypes) {
  const counts = {};
  bookings.filter((b) => b.completed && (b.jobValue || 0) > 0).forEach((b) => {
    const ids = [b.jobTypeId, ...(b.extraJobTypeIds || [])].filter(Boolean);
    ids.forEach((id) => {
      const name = jobTypes.find((j) => j.id === id)?.name || "Unknown job type";
      counts[name] = (counts[name] || 0) + 1;
    });
  });
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

// Second password gate, independent of the main site login — so profit
// figures stay hidden from anyone who only has the shared Office password.
// The session lives in its own httpOnly cookie, checked server-side.
function ProfitabilityGate({ children }) {
  const [status, setStatus] = useState("checking"); // checking | locked | unlocked
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/profit-check").then((r) => r.json()).then((d) => setStatus(d.authenticated ? "unlocked" : "locked"));
  }, []);

  const submit = async () => {
    setError("");
    const res = await fetch("/api/profit-login", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }),
    });
    if (res.ok) { setStatus("unlocked"); setPassword(""); }
    else setError("Wrong password");
  };

  const lock = async () => {
    await fetch("/api/profit-logout", { method: "POST" });
    setPassword("");
    setStatus("locked");
  };

  if (status === "checking") return null;

  if (status === "locked") {
    return (
      <div className="wb-panel" style={{ maxWidth: 340, margin: "60px auto", textAlign: "center" }}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          <Lock size={16} /> Profitability is locked
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>Enter the password to view job pricing and profit.</div>
        <input
          type="password" className="wb-input" value={password} placeholder="Password"
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        {error && <div style={{ color: "var(--red)", fontSize: 12, marginTop: 8 }}>{error}</div>}
        <button className="wb-btn" style={{ marginTop: 12, width: "100%", justifyContent: "center" }} onClick={submit}>Unlock</button>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
        <button className="wb-btn-ghost" onClick={lock}><Lock size={13} /> Lock</button>
      </div>
      {children}
    </div>
  );
}

function ForecastTab({ bookings, jobTypes, parts, bonusRates, staffWages, settings, onOpenBooking }) {
  const [adSpend, setAdSpend] = useState(null);
  useEffect(() => { fetchAdSpend().then(setAdSpend).catch(() => setAdSpend([])); }, []);
  const monthlyTarget = settings.monthlyTarget || 40000;
  const workingDaysPerMonth = settings.workingDaysPerMonth || 25;
  const dailyTarget = workingDaysPerMonth > 0 ? monthlyTarget / workingDaysPerMonth : 0;

  // Same completed-job-type counting as Profitability's all-time
  // breakdown, plus the same thing scoped to just the current month —
  // both live here too since Forecast is where "are we on track" gets
  // checked day to day, not just on the Profitability tab.
  const jobTypeBreakdown = useMemo(() => jobTypeCompletionCounts(bookings, jobTypes), [bookings, jobTypes]);
  const currentMonthLabel = useMemo(() => new Date(`${todayISO().slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" }), []);
  const jobTypeBreakdownThisMonth = useMemo(() => {
    const currentKey = todayISO().slice(0, 7);
    return jobTypeCompletionCounts(bookings.filter((b) => b.date && b.date.slice(0, 7) === currentKey), jobTypes);
  }, [bookings, jobTypes]);

  // What's already on the books for the current month and any future month
  // that already has bookings — every booking dated that month regardless
  // of price/collected status, tracked against the monthly target, so it's
  // visible whether a month is on track before it even arrives rather than
  // only finding out once jobs are done and collected (which the
  // completed-profit tables on the Profitability tab necessarily lag behind).
  const forecast = useMemo(() => {
    const currentKey = todayISO().slice(0, 7);
    const byMonth = {};
    // Grouped by the month each job finishes in (real completion date once
    // collected, otherwise drop-off + days - 1) — same rule as the P&L
    // forecast — so a car dropped off at the end of one month and finished
    // in the next counts towards the month it's actually billed in.
    bookings.forEach((b) => {
      if (!b.date) return;
      const finishDate = b.completed && b.completedAt
        ? new Date(b.completedAt).toISOString().slice(0, 10)
        : lastWorkingDay(b.date, b.days);
      const key = finishDate.slice(0, 7);
      if (key < currentKey) return;
      (byMonth[key] = byMonth[key] || []).push(b);
    });
    return Object.keys(byMonth).sort().map((key) => {
      const rows = byMonth[key];
      const jobValue = rows.reduce((sum, b) => sum + revenueOf(b), 0);
      // Actually invoiced (a real Zoho invoice raised) vs still just booked
      // in — the gauge below splits on this rather than a flat "hit target
      // or not" colour, since a month can look fully booked while most of
      // that value hasn't actually been billed yet.
      const invoicedValue = rows.reduce((sum, b) => sum + (b.zohoInvoiceId ? revenueOf(b) : 0), 0);
      const notInvoicedValue = jobValue - invoicedValue;
      const unpriced = rows.filter((b) => !(b.jobValue > 0)).length;
      const label = new Date(`${key}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
      const pct = monthlyTarget > 0 ? Math.min(100, (jobValue / monthlyTarget) * 100) : 0;
      const invoicedPct = monthlyTarget > 0 ? Math.min(100, (invoicedValue / monthlyTarget) * 100) : 0;
      const notInvoicedPct = Math.max(0, pct - invoicedPct);
      return { key, label, isCurrent: key === currentKey, count: rows.length, jobValue, invoicedValue, notInvoicedValue, unpriced, pct, invoicedPct, notInvoicedPct };
    });
  }, [bookings, monthlyTarget]);

  // "Where are we up to today" — a fixed daily pace (monthly target spread
  // over a settings-configurable working-days assumption, not the real
  // weekday count for whichever month this happens to be, so the daily
  // number itself stays stable to work to) compared against how many
  // working days have actually elapsed so far this month (real Mon-Fri
  // count, same weekdayCount used for holidays), then both booked-in value
  // and actually-invoiced value are checked against that expected-by-today
  // figure — invoiced is the one that actually matters, booked is just an
  // early signal since it can include jobs not yet done or billed.
  const salesAnalysis = useMemo(() => {
    const today = todayISO();
    const monthStart = `${today.slice(0, 7)}-01`;
    const workingDaysElapsed = weekdayCount(monthStart, today);
    const expectedByToday = dailyTarget * workingDaysElapsed;
    const currentMonth = forecast.find((f) => f.isCurrent);
    return {
      workingDaysElapsed,
      expectedByToday,
      bookedValue: currentMonth?.jobValue || 0,
      invoicedValue: currentMonth?.invoicedValue || 0,
      bookedVsExpected: (currentMonth?.jobValue || 0) - expectedByToday,
      invoicedVsExpected: (currentMonth?.invoicedValue || 0) - expectedByToday,
    };
  }, [forecast, dailyTarget]);

  // Vehicle counts for the current month — separate from the £-value pace
  // above, and on a different date basis on purpose. "Booked in" mirrors
  // the £ forecast (grouped by drop-off date). "Due to finish" groups by
  // the expected collection date instead — drop-off + days, or the real
  // completedAt once a job is actually marked done — so a car dropped off
  // on the 30th with a 3-day job counts as finishing next month, not this
  // one, and the same addDaysISO(date, days-1) math already used for the
  // calendar's "required by" date and the Calendar tab's day-span display.
  const carsThisMonth = useMemo(() => {
    const currentKey = todayISO().slice(0, 7);
    const bookedIn = bookings.filter((b) => b.date && b.date.slice(0, 7) === currentKey);
    const dueToFinish = bookings.filter((b) => {
      const finishDate = b.completed && b.completedAt
        ? new Date(b.completedAt).toISOString().slice(0, 10)
        : (b.date ? lastWorkingDay(b.date, b.days) : null);
      return finishDate && finishDate.slice(0, 7) === currentKey;
    });
    const finishedAlready = dueToFinish.filter((b) => b.completed).length;
    return { bookedInCount: bookedIn.length, dueToFinishCount: dueToFinish.length, finishedAlready, stillDue: dueToFinish.length - finishedAlready };
  }, [bookings]);

  // Every booking anywhere, any date, with no price entered yet — can't
  // count toward the target above until it's costed, so these need
  // chasing rather than just silently sitting blank.
  const outstanding = useMemo(() => {
    return bookings
      .filter((b) => !(b.jobValue > 0))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }, [bookings]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {outstanding.length > 0 && (
        <div className="wb-panel" style={{ borderColor: "var(--red)" }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4, color: "var(--red)", display: "flex", alignItems: "center", gap: 8 }}>
            <AlertTriangle size={16} /> {outstanding.length} booking{outstanding.length !== 1 ? "s" : ""} still need a price
          </div>
          <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 10 }}>
            None of these count toward the target below until they're priced.{onOpenBooking ? " Click one to open it on the Calendar tab." : ""}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {outstanding.map((b) => (
              <div
                key={b.id}
                onClick={() => onOpenBooking?.(b)}
                style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: 13, padding: "6px 10px", borderRadius: 6, background: "var(--panel2)", cursor: onOpenBooking ? "pointer" : "default" }}
              >
                <span>{fmtDate(b.date)} — {b.customerName || "Unnamed"} <span style={{ color: "var(--muted)" }}>{b.reg}</span></span>
                <span style={{ color: "var(--muted)" }}>{b.business}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
          <TrendingUp size={16} color="var(--amber)" /> Sales analysis — {currentMonthLabel} so far
        </div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 16 }}>
          £{monthlyTarget.toLocaleString("en-GB")} target over {workingDaysPerMonth} working days = £{dailyTarget.toFixed(0)}/day. {salesAnalysis.workingDaysElapsed} working day{salesAnalysis.workingDaysElapsed !== 1 ? "s" : ""} in so far → expected by today: £{salesAnalysis.expectedByToday.toFixed(0)}.
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          <div style={{ background: "var(--panel2)", borderRadius: 8, padding: "14px 16px", border: "1px solid var(--line)" }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--muted)", marginBottom: 6 }}>Booked in</div>
            <div className="wh-mono" style={{ fontSize: 24, fontWeight: 800 }}>£{salesAnalysis.bookedValue.toFixed(0)}</div>
            <div style={{ fontSize: 12, marginTop: 4, color: salesAnalysis.bookedVsExpected >= 0 ? "var(--green)" : "var(--red)" }}>
              {salesAnalysis.bookedVsExpected >= 0 ? "▲" : "▼"} £{Math.abs(salesAnalysis.bookedVsExpected).toFixed(0)} {salesAnalysis.bookedVsExpected >= 0 ? "ahead of" : "behind"} pace
            </div>
          </div>
          <div style={{ background: "var(--panel2)", borderRadius: 8, padding: "14px 16px", border: "1px solid var(--green)" }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--green)", marginBottom: 6, fontWeight: 700 }}>Invoiced (what counts)</div>
            <div className="wh-mono" style={{ fontSize: 24, fontWeight: 800, color: "var(--green)" }}>£{salesAnalysis.invoicedValue.toFixed(0)}</div>
            <div style={{ fontSize: 12, marginTop: 4, color: salesAnalysis.invoicedVsExpected >= 0 ? "var(--green)" : "var(--red)" }}>
              {salesAnalysis.invoicedVsExpected >= 0 ? "▲" : "▼"} £{Math.abs(salesAnalysis.invoicedVsExpected).toFixed(0)} {salesAnalysis.invoicedVsExpected >= 0 ? "ahead of" : "behind"} pace
            </div>
          </div>
          <div style={{ background: "var(--panel2)", borderRadius: 8, padding: "14px 16px", border: "1px solid var(--line)" }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--muted)", marginBottom: 6 }}>Cars booked in — {currentMonthLabel}</div>
            <div className="wh-mono" style={{ fontSize: 24, fontWeight: 800 }}>{carsThisMonth.bookedInCount}</div>
            <div style={{ fontSize: 12, marginTop: 4, color: "var(--muted)" }}>By drop-off date</div>
          </div>
          <div style={{ background: "var(--panel2)", borderRadius: 8, padding: "14px 16px", border: "1px solid var(--amber)" }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--amber2)", marginBottom: 6, fontWeight: 700 }}>Cars due to finish — {currentMonthLabel}</div>
            <div className="wh-mono" style={{ fontSize: 24, fontWeight: 800, color: "var(--amber2)" }}>{carsThisMonth.dueToFinishCount}</div>
            <div style={{ fontSize: 12, marginTop: 4, color: "var(--muted)" }}>
              {carsThisMonth.finishedAlready} done · {carsThisMonth.stillDue} still to go — by drop-off + days, or actual completion date once marked done
            </div>
          </div>
        </div>
      </div>

      <MonthPaceComparison bookings={bookings} />

      <AdSpendAnalysis bookings={bookings} jobTypes={jobTypes} parts={parts} bonusRates={bonusRates} staffWages={staffWages} settings={settings} adSpend={adSpend} />

      <BookingActivityCalendar bookings={bookings} />

      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
          <TrendingUp size={16} color="var(--amber)" /> Forecast vs £{monthlyTarget.toLocaleString("en-GB")} monthly target
        </div>
        {forecast.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--muted)" }}>Nothing booked in from today onward yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {forecast.map((f) => (
              <div key={f.key}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6, marginBottom: 4 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{f.label}{f.isCurrent ? " (so far)" : ""}</div>
                  <div className="wh-mono" style={{ fontSize: 12 }}>
                    {f.count} job{f.count !== 1 ? "s" : ""} · £{f.jobValue.toFixed(2)} of £{monthlyTarget.toFixed(2)} ({f.pct.toFixed(0)}%)
                  </div>
                </div>
                <div style={{ height: 8, borderRadius: 4, background: "var(--panel2)", overflow: "hidden", display: "flex" }}>
                  <div style={{ height: "100%", width: `${f.invoicedPct}%`, background: "var(--green)", transition: "width 0.2s" }} title={`Invoiced: £${f.invoicedValue.toFixed(2)}`} />
                  <div style={{ height: "100%", width: `${f.notInvoicedPct}%`, background: "var(--amber)", transition: "width 0.2s" }} title={`Booked, not yet invoiced: £${f.notInvoicedValue.toFixed(2)}`} />
                </div>
                <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4, display: "flex", gap: 12 }}>
                  <span style={{ color: "var(--green)" }}>● Invoiced £{f.invoicedValue.toFixed(2)}</span>
                  <span style={{ color: "var(--amber2)" }}>● Booked, not yet invoiced £{f.notInvoicedValue.toFixed(2)}</span>
                </div>
                {f.unpriced > 0 && (
                  <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
                    {f.unpriced} of those {f.unpriced === 1 ? "hasn't" : "haven't"} had a price entered yet — total will climb once priced.
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {jobTypeBreakdownThisMonth.length > 0 && (
        <div className="wb-panel">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>Job types completed — {currentMonthLabel} so far</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 8 }}>
            {jobTypeBreakdownThisMonth.map(([name, count]) => (
              <div key={name} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, background: "var(--panel2)", borderRadius: 6, padding: "6px 10px" }}>
                <span>{name}</span>
                <span className="wh-mono" style={{ fontWeight: 700 }}>{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {jobTypeBreakdown.length > 0 && (
        <div className="wb-panel">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>Job types completed (all-time)</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 8 }}>
            {jobTypeBreakdown.map(([name, count]) => (
              <div key={name} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, background: "var(--panel2)", borderRadius: 6, padding: "6px 10px" }}>
                <span>{name}</span>
                <span className="wh-mono" style={{ fontWeight: 700 }}>{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}


// ---- Forecast: same point last month + ad spend ---------------------------
const ukDay = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Europe/London" }); // YYYY-MM-DD
const pad2 = (n) => String(n).padStart(2, "0");
const daysInMonthKey = (key) => { const [y, m] = key.split("-").map(Number); return new Date(y, m, 0).getDate(); };
const prevMonthKey = (key) => { const [y, m] = key.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${pad2(m - 1)}`; };
const nextMonthKey = (key) => { const [y, m] = key.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad2(m + 1)}`; };
const monthLabelOf = (key) => new Date(`${key}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const gbp0 = (n) => `£${Math.round(n).toLocaleString("en-GB")}`;

// Plain SVG line chart (no chart library in the app). series: [{ label, color, values: [number|null per x] }]
function LineChart({ series, xLabels, height = 220, yFormat = (v) => String(Math.round(v)), markIndex = null }) {
  const W = 680, H = height, padL = 52, padR = 12, padT = 12, padB = 24;
  const n = xLabels.length;
  const all = series.flatMap((s) => s.values).filter((v) => v != null && isFinite(v));
  const rawMax = Math.max(1, ...all);
  const mag = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const maxY = Math.ceil(rawMax / mag * 2) / 2 * mag || 1;
  const x = (i) => padL + (n > 1 ? (i * (W - padL - padR)) / (n - 1) : 0);
  const y = (v) => padT + (H - padT - padB) * (1 - v / maxY);
  const step = Math.max(1, Math.ceil(n / 12));
  const pathFor = (values) => {
    let d = "", pen = false;
    values.forEach((v, i) => {
      if (v == null || !isFinite(v)) { pen = false; return; }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)} `; pen = true;
    });
    return d;
  };
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={padL} x2={W - padR} y1={y(maxY * f)} y2={y(maxY * f)} stroke="var(--line)" strokeWidth="1" />
            <text x={padL - 6} y={y(maxY * f) + 4} textAnchor="end" fontSize="10" fill="var(--muted)">{yFormat(maxY * f)}</text>
          </g>
        ))}
        {xLabels.map((l, i) => (i % step === 0 || i === n - 1) && (
          <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--muted)">{l}</text>
        ))}
        {markIndex != null && <line x1={x(markIndex)} x2={x(markIndex)} y1={padT} y2={H - padB} stroke="var(--muted)" strokeDasharray="4 3" strokeWidth="1" />}
        {series.map((s) => (
          <g key={s.label}>
            <path d={pathFor(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeDasharray={s.dashed ? "5 4" : undefined} />
            {s.values.map((v, i) => v != null && isFinite(v) && n <= 40 ? <circle key={i} cx={x(i)} cy={y(v)} r="2.2" fill={s.color} /> : null)}
          </g>
        ))}
      </svg>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
        {series.map((s) => <span key={s.label}><span style={{ color: s.color, fontWeight: 800 }}>━</span> {s.label}</span>)}
      </div>
    </div>
  );
}

// Where the books stood at the same day of the month last month. A job counts
// towards the month it finishes in (same rule as the forecast below) and is
// counted from the day it was TAKEN (created), so "day 7 last month" is what
// was already on the books by then — not what was added later.
function MonthPaceComparison({ bookings }) {
  const today = todayISO();
  const curKey = today.slice(0, 7);
  const prevKey = prevMonthKey(curKey);
  const N = Number(today.slice(8, 10));
  const data = useMemo(() => {
    const finishKeyOf = (b) => (b.completed && b.completedAt ? new Date(b.completedAt).toISOString().slice(0, 10) : lastWorkingDay(b.date, b.days)).slice(0, 7);
    const build = (key) => {
      const rows = bookings.filter((b) => b.date && !b.customerCancelled && finishKeyOf(b) === key && b.createdAt)
        .map((b) => ({ value: revenueOf(b), taken: ukDay(b.createdAt), done: b.completed && b.completedAt ? ukDay(b.completedAt) : null }));
      const dim = daysInMonthKey(key);
      const upTo = (d) => `${key}-${pad2(Math.min(d, dim))}`;
      const cum = Array.from({ length: dim }, (_, i) => rows.filter((r) => r.taken <= upTo(i + 1)).reduce((s, r) => s + r.value, 0));
      const at = rows.filter((r) => r.taken <= upTo(N));
      const collected = rows.filter((r) => r.done && r.done <= upTo(N));
      return {
        dim, cum, bookedValue: at.reduce((s, r) => s + r.value, 0), bookedCount: at.length,
        collectedValue: collected.reduce((s, r) => s + r.value, 0),
        finalValue: rows.reduce((s, r) => s + r.value, 0), finalCount: rows.length,
      };
    };
    return { cur: build(curKey), prev: build(prevKey) };
  }, [bookings, curKey, prevKey, N]);
  const { cur, prev } = data;
  const dim = Math.max(cur.dim, prev.dim);
  const xLabels = Array.from({ length: dim }, (_, i) => String(i + 1));
  const diffCard = (label, a, b, fmt) => {
    const d = a - b;
    return (
      <div style={{ background: "var(--panel2)", borderRadius: 8, padding: "14px 16px", border: "1px solid var(--line)" }}>
        <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--muted)", marginBottom: 6 }}>{label}</div>
        <div className="wh-mono" style={{ fontSize: 24, fontWeight: 800 }}>{fmt(a)}</div>
        <div style={{ fontSize: 12, marginTop: 4, color: "var(--muted)" }}>Day {N} last month: <strong style={{ color: "var(--text)" }}>{fmt(b)}</strong></div>
        <div style={{ fontSize: 12, marginTop: 2, color: d >= 0 ? "var(--green)" : "var(--red)", fontWeight: 700 }}>
          {d >= 0 ? "▲" : "▼"} {fmt(Math.abs(d))} {d >= 0 ? "ahead" : "behind"}{b > 0 ? ` (${d >= 0 ? "+" : "-"}${Math.abs(Math.round((d / b) * 100))}%)` : ""}
        </div>
      </div>
    );
  };
  return (
    <div className="wb-panel">
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
        <TrendingUp size={16} color="var(--amber)" /> Booked in — day {N} of {monthLabelOf(curKey)} vs the same point in {monthLabelOf(prevKey)}
      </div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 14 }}>
        What was already on the books for each month by day {N} (counted from the day each job was taken). {monthLabelOf(prevKey)} finished on {gbp0(prev.finalValue)} across {prev.finalCount} job{prev.finalCount === 1 ? "" : "s"}.
        Cancelled jobs are left out of both months.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginBottom: 16 }}>
        {diffCard("Booked-in value", cur.bookedValue, prev.bookedValue, gbp0)}
        {diffCard("Jobs booked in", cur.bookedCount, prev.bookedCount, (v) => String(v))}
        {diffCard("Collected value", cur.collectedValue, prev.collectedValue, gbp0)}
      </div>
      <LineChart
        xLabels={xLabels} yFormat={(v) => gbp0(v)} markIndex={N - 1}
        series={[
          { label: `${monthLabelOf(curKey)} (booked-in £, cumulative)`, color: "#f5a524", values: Array.from({ length: dim }, (_, i) => (i < N && i < cur.dim ? cur.cum[i] : null)) },
          { label: `${monthLabelOf(prevKey)}`, color: "#6ea8fe", dashed: true, values: Array.from({ length: dim }, (_, i) => (i < prev.dim ? prev.cum[i] : null)) },
        ]}
      />
    </div>
  );
}

// Daily ad spend against what was actually taken each day. "Order take" is the
// value of the bookings taken (created) that day — all of them, not only ones
// that came from ads — and profit is the same per-booking profit used on the
// Profitability tab (after parts, labour, transport and extra costs).
function AdSpendAnalysis({ bookings, jobTypes, parts, bonusRates, staffWages, settings, adSpend }) {
  const today = todayISO();
  const [monthKey, setMonthKey] = useState(today.slice(0, 7));
  const days = useMemo(() => {
    const dim = daysInMonthKey(monthKey);
    const spendBy = {};
    (adSpend || []).forEach((r) => { spendBy[r.date] = (spendBy[r.date] || 0) + (r.spend || 0); });
    const takenBy = {};
    bookings.forEach((b) => {
      if (!b.createdAt || b.customerCancelled || b.provisional || !(b.jobValue > 0)) return; // provisional holds aren't orders yet
      const d = ukDay(b.createdAt);
      if (d.slice(0, 7) !== monthKey) return;
      const t = (takenBy[d] ||= { take: 0, profit: 0, count: 0 });
      t.take += revenueOf(b);
      const p = bookingProfit(b, jobTypes, parts, settings, bonusRates);
      t.profit += p.profit + p.labourCost; // before labour — labour is charged per day below, not guessed per job
      t.count += 1;
    });
    // Basic wages for the month spread evenly over its Mon–Fri days. Weekend pay and
    // the team bonus are not counted; the bonus is shown on the day the car is invoiced.
    // Sam is paid £75 a day and only works Thursday, Friday and Saturday, so he's
    // charged on those days instead of being spread over the month.
    const samRow = (staffWages || []).find((w) => w.month === monthKey && /^sam$/i.test(String(w.name || "").trim()));
    const samDays = daysInMonthOn(monthKey, STAFF_PAY_RULES.sam.weekdays).length || 1;
    const SAM_DAY_RATE = samRow?.pay ? samRow.pay.cost / samDays : STAFF_PAY_RULES.sam.perDay;
    const wageRows = (staffWages || []).filter((w) => w.month === monthKey && !/^sam$/i.test(String(w.name || "").trim()));
    const hasSam = (staffWages || []).some((w) => w.month === monthKey && /^sam$/i.test(String(w.name || "").trim()));
    const samDay = (iso) => hasSam && STAFF_PAY_RULES.sam.weekdays.includes(new Date(`${iso}T00:00:00`).getDay());
    const monthWages = wageRows.reduce((s, w) => s + wageCost(w), 0);
    const isWeekday = (iso) => { const dow = new Date(`${iso}T00:00:00`).getDay(); return dow !== 0 && dow !== 6; };
    const weekdays = Array.from({ length: dim }, (_, i) => `${monthKey}-${pad2(i + 1)}`).filter(isWeekday).length || 1;
    const bonusBy = {};
    bookings.forEach((b) => {
      if (!b.completed || !b.completedAt || !b.zohoInvoiceId || !(b.jobValue > 0) || b.customerCancelled) return;
      const d = ukDay(b.completedAt);
      if (d.slice(0, 7) !== monthKey) return;
      bonusBy[d] = (bonusBy[d] || 0) + bookingBonus(b, jobTypes, bonusRates);
    });
    return Array.from({ length: dim }, (_, i) => {
      const date = `${monthKey}-${pad2(i + 1)}`;
      const t = takenBy[date] || { take: 0, profit: 0, count: 0 };
      const spend = spendBy[date] || 0;
      const future = date > today;
      const basic = (isWeekday(date) ? monthWages / weekdays : 0) + (samDay(date) ? SAM_DAY_RATE : 0);
      const bonus = bonusBy[date] || 0;
      return { date, day: i + 1, future, spend, take: t.take, profit: t.profit, count: t.count,
        basic, bonus, labour: basic, afterLabour: t.profit - basic,
        pct: spend > 0 && t.profit > 0 ? (spend / t.profit) * 100 : null,
        roas: spend > 0 ? t.take / spend : null };
    });
  }, [bookings, jobTypes, parts, settings, bonusRates, staffWages, adSpend, monthKey, today]);
  const upToToday = days.filter((d) => !d.future);
  const tot = upToToday.reduce((a, d) => ({ spend: a.spend + d.spend, take: a.take + d.take, profit: a.profit + d.profit, count: a.count + d.count, labour: a.labour + d.labour, bonus: a.bonus + d.bonus }), { spend: 0, take: 0, profit: 0, count: 0, labour: 0, bonus: 0 });
  const latest = (adSpend || []).reduce((m, r) => (r.date > m ? r.date : m), "");
  const xLabels = days.map((d) => String(d.day));
  const val = (d, k) => (d.future ? null : d[k]);
  return (
    <div className="wb-panel">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 4 }}>
        <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}>
          <PoundSterling size={16} color="var(--amber)" /> Advertising spend vs order take — {monthLabelOf(monthKey)}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button className="wb-btn-ghost" onClick={() => setMonthKey(prevMonthKey(monthKey))}><ChevronLeft size={14} /></button>
          <button className="wb-btn-ghost" onClick={() => setMonthKey(nextMonthKey(monthKey))} disabled={monthKey >= today.slice(0, 7)}><ChevronRight size={14} /></button>
        </div>
      </div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 14 }}>
        Meta (Facebook / Instagram) spend per day. Order take = bookings taken that day (all sources); profit = their profit after parts, transport and extra costs, before labour. Labour = that month's basic wages spread over the weekdays. The team bonus is shown but not counted, and weekend pay is left out.
        {latest ? ` Spend data runs up to ${fmtDate(latest)}.` : adSpend === null ? " Loading spend…" : " No ad spend recorded yet."}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 16 }}>
        {[
          ["Ad spend", gbp0(tot.spend), "var(--text)"],
          ["Order take", gbp0(tot.take), "var(--text)"],
          ["Profit on orders", gbp0(tot.profit), "var(--green)"],
          ["Basic wages", gbp0(tot.labour), "var(--text)"],
          ["Profit after labour", gbp0(tot.profit - tot.labour), tot.profit - tot.labour >= 0 ? "var(--green)" : "var(--red)"],
          ["Spend as % of profit", tot.profit > 0 && tot.spend > 0 ? `${((tot.spend / tot.profit) * 100).toFixed(0)}%` : "—", "var(--amber2)"],
          ["Order take per £1 spent", tot.spend > 0 ? `£${(tot.take / tot.spend).toFixed(2)}` : "—", "var(--text)"],
        ].map(([label, v, color]) => (
          <div key={label} style={{ background: "var(--panel2)", borderRadius: 8, padding: "10px 12px", border: "1px solid var(--line)" }}>
            <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--muted)", marginBottom: 4 }}>{label}</div>
            <div className="wh-mono" style={{ fontSize: 20, fontWeight: 800, color }}>{v}</div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Daily spend, order take and profit</div>
      <LineChart
        xLabels={xLabels} yFormat={(v) => gbp0(v)}
        series={[
          { label: "Ad spend", color: "#e2574c", values: days.map((d) => val(d, "spend")) },
          { label: "Order take", color: "#f5a524", values: days.map((d) => val(d, "take")) },
          { label: "Profit on orders", color: "#3db86a", values: days.map((d) => val(d, "profit")) },
          { label: "Labour cost", color: "#6ea8fe", values: days.map((d) => val(d, "labour")) },
        ]}
      />
      <div style={{ fontSize: 12, fontWeight: 700, margin: "16px 0 4px" }}>Spend as a % of that day's profit <span style={{ fontWeight: 400, color: "var(--muted)" }}>(lower is better — gaps are days with no profit or no spend)</span></div>
      <LineChart
        xLabels={xLabels} yFormat={(v) => `${Math.round(v)}%`}
        series={[{ label: "Spend as % of profit", color: "#a78bfa", values: days.map((d) => (d.future ? null : d.pct)) }]}
      />
      <div style={{ overflowX: "auto", marginTop: 16, maxHeight: 360, overflowY: "auto" }}>
        <table className="wb-table" style={{ width: "100%", fontSize: 12 }}>
          <thead><tr><th>Day</th><th style={{ textAlign: "right" }}>Ad spend</th><th style={{ textAlign: "right" }}>Jobs taken</th><th style={{ textAlign: "right" }}>Order take</th><th style={{ textAlign: "right" }}>Profit</th><th style={{ textAlign: "right" }}>Wages (day)</th><th style={{ textAlign: "right" }}>Bonus (not counted)</th><th style={{ textAlign: "right" }}>Profit after labour</th><th style={{ textAlign: "right" }}>Spend % of profit</th><th style={{ textAlign: "right" }}>Take per £1</th></tr></thead>
          <tbody>
            {upToToday.map((d) => (
              <tr key={d.date}>
                <td>{new Date(`${d.date}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</td>
                <td className="wh-mono" style={{ textAlign: "right" }}>{d.spend ? `£${d.spend.toFixed(2)}` : "—"}</td>
                <td className="wh-mono" style={{ textAlign: "right" }}>{d.count || "—"}</td>
                <td className="wh-mono" style={{ textAlign: "right" }}>{d.take ? gbp0(d.take) : "—"}</td>
                <td className="wh-mono" style={{ textAlign: "right", color: d.profit < 0 ? "var(--red)" : undefined }}>{d.take ? gbp0(d.profit) : "—"}</td>
                <td className="wh-mono" style={{ textAlign: "right" }}>{d.basic ? gbp0(d.basic) : "—"}</td>
                <td className="wh-mono" style={{ textAlign: "right" }}>{d.bonus ? gbp0(d.bonus) : "—"}</td>
                <td className="wh-mono" style={{ textAlign: "right", color: d.afterLabour < 0 ? "var(--red)" : undefined }}>{d.take || d.labour ? gbp0(d.afterLabour) : "—"}</td>
                <td className="wh-mono" style={{ textAlign: "right" }}>{d.pct != null ? `${d.pct.toFixed(0)}%` : "—"}</td>
                <td className="wh-mono" style={{ textAlign: "right" }}>{d.roas != null ? `£${d.roas.toFixed(2)}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Two very different "when" for the same booking: the day it was TAKEN
// (createdAt — when the enquiry landed and someone typed it in, the
// marketing signal worth lining up against ad spend/campaign days) vs the
// day the car is physically IN (date — the drop-off day, a workshop-
// capacity signal that's usually weeks after it was taken). Sat side by
// side on a plain month grid so a spike in "taken" on a particular day (or
// day of week) is easy to spot and cross-check against what was running
// that day, rather than only ever seeing the drop-off-date view the main
// Calendar tab already gives.
function BookingActivityCalendar({ bookings }) {
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const year = cursor.getFullYear(), month = cursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = []; for (let i = 0; i < startOffset; i++) cells.push(null); for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const takenByDay = useMemo(() => {
    const map = {};
    bookings.forEach((b) => {
      if (!b.createdAt) return;
      const iso = new Date(b.createdAt).toISOString().slice(0, 10);
      map[iso] = (map[iso] || 0) + 1;
    });
    return map;
  }, [bookings]);
  const inByDay = useMemo(() => {
    const map = {};
    bookings.forEach((b) => { if (b.date) map[b.date] = (map[b.date] || 0) + 1; });
    return map;
  }, [bookings]);

  const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
  const monthTotals = useMemo(() => {
    const sum = (byDay) => Object.entries(byDay).reduce((acc, [iso, n]) => (iso.slice(0, 7) === monthKey ? acc + n : acc), 0);
    return { taken: sum(takenByDay), in: sum(inByDay) };
  }, [takenByDay, inByDay, monthKey]);

  return (
    <div className="wb-panel">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4, flexWrap: "wrap", gap: 10 }}>
        <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}>
          <Calendar size={16} color="var(--amber)" /> Booking activity calendar
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button className="wb-btn-ghost" onClick={() => setCursor(new Date(year, month - 1, 1))}><ChevronLeft size={14} /></button>
          <div style={{ fontWeight: 700, fontSize: 13, minWidth: 130, textAlign: "center" }}>{cursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</div>
          <button className="wb-btn-ghost" onClick={() => setCursor(new Date(year, month + 1, 1))}><ChevronRight size={14} /></button>
        </div>
      </div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 14 }}>
        <span style={{ color: "var(--amber2)", fontWeight: 700 }}>● Taken</span> — fresh enquiries entered as a booking that day, the number worth checking against advertising/campaign days.{" "}
        <span style={{ color: "var(--green)", fontWeight: 700 }}>● In</span> — cars physically dropped off that day, usually booked weeks ahead of when they were taken.{" "}
        This month so far: <strong className="wh-mono">{monthTotals.taken}</strong> taken, <strong className="wh-mono">{monthTotals.in}</strong> in.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 4, marginBottom: 4 }}>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} style={{ fontSize: 10, color: "var(--muted)", textAlign: "center", padding: "4px 0" }}>{d}</div>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 4 }}>
        {cells.map((d, i) => {
          if (!d) return <div key={i} style={{ minHeight: 58 }} />;
          const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const taken = takenByDay[iso] || 0;
          const inCount = inByDay[iso] || 0;
          const isToday = iso === todayISO();
          return (
            <div
              key={i} title={`${fmtDate(iso)}: ${taken} taken, ${inCount} in`}
              style={{
                minHeight: 58, borderRadius: 6, padding: "4px 6px", background: "var(--panel2)",
                border: isToday ? "1px solid var(--amber)" : "1px solid var(--line)",
              }}
            >
              <div style={{ fontSize: 10, color: "var(--muted)", marginBottom: 3 }}>{d}</div>
              {taken > 0 && <div className="wh-mono" style={{ fontSize: 11, color: "var(--amber2)", fontWeight: 700 }}>{taken} taken</div>}
              {inCount > 0 && <div className="wh-mono" style={{ fontSize: 11, color: "var(--green)" }}>{inCount} in</div>}
              {taken === 0 && inCount === 0 && <div style={{ fontSize: 11, color: "var(--muted)" }}>—</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Pay rules: people whose pay is worked out automatically from a salary or a
// day rate rather than typed in. `from` = first month the rule applies (earlier
// months keep whatever was entered then). Weekend days and bonus are on top.
// Ernesto & Ervin £36,000 a year, Mili £28,000, Charlie £18,500.
// Sam: £75 a day, Thu/Fri/Sat only, so his month is however many Thursdays,
// Fridays and Saturdays it contains (holidays are still paid).
const STAFF_PAY_RULES = {
  ernesto: { annual: 36000, from: "2026-12" },
  ervin: { annual: 36000, from: "2026-12" },
  charlie: { annual: 18500, from: "2026-12" },
  mili: { annual: 28000, earlierNet: 1800 },
  sam: { perDay: 75, weekdays: [4, 5, 6] },
};
// From this month a person's pay is split into gross, take-home and employer
// contributions, and every profit figure counts gross + employer NI + pension.
const PAY_COST_FROM = "2026-12";
const pence = (n) => Math.round(n * 100) / 100;
const payRuleFor = (name) => STAFF_PAY_RULES[String(name || "").trim().toLowerCase()];
function daysInMonthOn(month, weekdays) {
  const [y, m] = month.split("-").map(Number);
  const dates = [];
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    if (weekdays.includes(new Date(y, m - 1, d).getDay())) dates.push(`${month}-${String(d).padStart(2, "0")}`);
  }
  return dates;
}
const grossFromRule = (rule, month) => (rule.annual ? rule.annual / 12 : daysInMonthOn(month, rule.weekdays).length * rule.perDay);
// Estimate for England, tax code 1257L, no student loan, minimum workplace
// pension (employee 4% after tax relief, employer 3% of qualifying earnings),
// employer NI 15% over £5,000. No Employment Allowance or under-21 relief.
function payBreakdown(gross) {
  const annual = gross * 12;
  const taxable = Math.max(0, annual - 12570);
  const tax = Math.min(taxable, 37700) * 0.2 + Math.max(0, taxable - 37700) * 0.4;
  const ni = Math.max(0, Math.min(annual, 50270) - 12570) * 0.08 + Math.max(0, annual - 50270) * 0.02;
  const qualifying = Math.max(0, Math.min(annual, 50270) - 6240);
  const employerNi = pence(Math.max(0, annual - 5000) * 0.15 / 12);
  const employerPension = pence(qualifying * 0.03 / 12);
  return {
    gross: pence(gross), net: pence((annual - tax - ni - qualifying * 0.04) / 12),
    employerNi, employerPension, cost: pence(gross + employerNi + employerPension),
  };
}
// `basic` on a wages row is what the person takes home.
function basicFromRule(name, month) {
  const rule = payRuleFor(name);
  if (!rule) return null;
  if (rule.from && month < rule.from) return null;
  if (month >= PAY_COST_FROM) return payBreakdown(grossFromRule(rule, month)).net;
  return rule.earlierNet ?? pence(grossFromRule(rule, month));
}
function withPayRule(w) {
  const basic = basicFromRule(w.name, w.month);
  if (basic == null) return w;
  const pay = w.month >= PAY_COST_FROM ? payBreakdown(grossFromRule(payRuleFor(w.name), w.month)) : null;
  return { ...w, basic, pay };
}
// What a person's basic pay costs the business in a month.
const wageCost = (w) => w.pay?.cost ?? w.basic ?? 0;
// What the wages tab shows next to a rule-based wage (null = typed in by hand).
const payRuleNote = (name, month) => {
  const rule = payRuleFor(name);
  if (!rule || basicFromRule(name, month) == null) return null;
  if (rule.perDay) return `${daysInMonthOn(month, rule.weekdays).length} days × £${rule.perDay}`;
  return `£${rule.annual.toLocaleString("en-GB")} a year`;
};

// Staff wages & efficiency — basic + weekend days, per person per month,
// plus one shared bonus pot for the whole team (Ernesto and Ervin are both
// full-time on the same basic wage and split the bonus pot equally for
// pay, rather than each having their own separately-tracked bonus count),
// against that month's gross profit (job value minus parts) to see wages
// as a share of margin. One month at a time rather than a table per
// historical month, since this is edited like a spreadsheet as the month
// goes rather than browsed after the fact.
function StaffWagesSection({ months, bonusRates, addBonusRate, updateBonusRate, updateBonusRateJobTypes, removeBonusRate, addBonusAdjustment, removeBonusAdjustment, staffWages, upsertStaffWage, removeStaffWage, onPrintWagesStatement, bookings, jobTypes }) {
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  // "Add a job manually" form — see bonusRates[].adjustments.
  const [adjRateId, setAdjRateId] = useState("");
  const [adjDesc, setAdjDesc] = useState("");
  const [adjCount, setAdjCount] = useState("1");
  const monthRows = useMemo(() => staffWages.filter((w) => w.month === month), [staffWages, month]);

  // Rather than Chris re-adding everyone at the start of each month, a month
  // that has nobody on it yet is carried forward from the most recent earlier
  // month: same people, same basic (Charlie and Sam are worked out from their
  // pay rules instead — see STAFF_PAY_RULES), with weekend days and bonus
  // counts reset to zero. With no earlier month at all it falls back to
  // Ernesto and Ervin on the default basic. Only fires once per month per
  // session (tracked below) so deliberately removing everyone from a month
  // doesn't just bring them straight back.
  const seededMonths = useRef(new Set());
  useEffect(() => {
    if (monthRows.length > 0 || seededMonths.current.has(month)) return;
    seededMonths.current.add(month);
    const earlier = staffWages.map((w) => w.month).filter((m) => m < month).sort().pop();
    const carried = earlier ? staffWages.filter((w) => w.month === earlier) : [];
    const people = carried.length > 0 ? carried : [{ name: "Ernesto", basic: DEFAULT_BASIC_WAGE }, { name: "Ervin", basic: DEFAULT_BASIC_WAGE }];
    people.forEach((p) => {
      const basic = basicFromRule(p.name, month) ?? (p.basic ?? DEFAULT_BASIC_WAGE);
      upsertStaffWage({ id: uid("sw"), name: p.name, month, basic, weekendFullDays: 0, weekendHalfDays: 0, bonusCounts: {} });
    });
  }, [month, monthRows.length, staffWages, upsertStaffWage]);

  // Auto-derived from actually completed + invoiced bookings — see
  // computeBonusCounts — nobody has to remember to type a count in by hand,
  // and it updates itself the moment a job gets marked complete and
  // invoiced. One shared pot for the month, split equally between Ernesto
  // and Ervin only — nobody else on the wages list gets a share.
  const bonusCounts = useMemo(() => computeBonusCounts(bookings, bonusRates, month), [bookings, bonusRates, month]);
  const totalBonusPot = useMemo(() => bonusPotFor(bonusRates, bonusCounts), [bonusRates, bonusCounts]);
  const bonusSharers = monthRows.filter(getsBonus);
  const bonusPerPerson = bonusSharers.length > 0 ? totalBonusPot / bonusSharers.length : 0;

  const rowTotal = (w) => (w.basic || 0) + (w.weekendFullDays || 0) * WEEKEND_FULL_DAY_RATE + (w.weekendHalfDays || 0) * WEEKEND_HALF_DAY_RATE + bonusShareFor(w, bonusPerPerson);

  const totalOutlay = monthRows.reduce((sum, w) => sum + rowTotal(w), 0);
  const sumPay = (field) => monthRows.reduce((sum, w) => sum + (w.pay?.[field] || 0), 0);
  const totalCost = monthRows.reduce((sum, w) => sum + wageCost(w), 0);
  const costWithExtras = totalCost + totalOutlay - monthRows.reduce((sum, w) => sum + (w.basic || 0), 0);
  const money = (n) => (n == null ? "—" : `£${n.toFixed(2)}`);
  const monthTotals = months.monthList.find((m) => m.key === month)?.totals;
  const grossMinusParts = monthTotals ? monthTotals.jobValue - monthTotals.vat - monthTotals.partsCost : 0;
  const pct = grossMinusParts > 0 ? (costWithExtras / grossMinusParts) * 100 : null;

  const addPerson = () => {
    const name = prompt("Name:");
    if (!name || !name.trim()) return;
    if (monthRows.some((w) => w.name.toLowerCase() === name.trim().toLowerCase())) { alert(`${name.trim()} is already on this month's list.`); return; }
    upsertStaffWage({ id: uid("sw"), name: name.trim(), month, basic: DEFAULT_BASIC_WAGE, weekendFullDays: 0, weekendHalfDays: 0, bonusCounts: {} });
  };

  const patch = (w, fields) => upsertStaffWage({ ...w, ...fields });

  const addBonusType = () => {
    const name = prompt("Bonus job name (e.g. Turbo):");
    if (!name || !name.trim()) return;
    const rateStr = prompt(`£ bonus per ${name.trim()}:`, "50");
    const rate = parseFloat(rateStr);
    if (!rate || rate < 0) return;
    addBonusRate(name.trim(), rate);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="wb-panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}><User size={16} color="var(--amber)" /> Staff wages & efficiency</div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input type="month" className="wb-input" style={{ maxWidth: 160 }} value={month} onChange={(e) => setMonth(e.target.value)} />
            <button className="wb-btn" onClick={() => onPrintWagesStatement(month)} title="Print the wages & commission statement for this month"><Printer size={13} /> Print statement</button>
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="wb-table">
            <thead>
              <tr>
                <th>Name</th><th>Gross £</th><th>Take-home £</th><th>Employer NI</th><th>Employer pension</th><th>Cost to business</th>
                <th>Weekend full days</th><th>Weekend half days</th><th>Bonus share</th><th>Paid to them £</th><th></th>
              </tr>
            </thead>
            <tbody>
              {monthRows.map((w) => (
                <tr key={w.id}>
                  <td style={{ fontWeight: 600 }}>{w.name}</td>
                  <td className="wh-mono">
                    {money(w.pay?.gross)}
                    {payRuleNote(w.name, w.month) && <div style={{ fontSize: 10, color: "var(--muted)" }}>{payRuleNote(w.name, w.month)}</div>}
                  </td>
                  <td>
                    {payRuleNote(w.name, w.month) ? (
                      <span className="wh-mono" title="Worked out automatically from their pay rule — not typed in">{money(w.basic || 0)}</span>
                    ) : (
                      <input type="number" className="wb-input" style={{ width: 80 }} value={w.basic} onChange={(e) => patch(w, { basic: parseFloat(e.target.value) || 0 })} />
                    )}
                  </td>
                  <td className="wh-mono">{money(w.pay?.employerNi)}</td>
                  <td className="wh-mono">{money(w.pay?.employerPension)}</td>
                  <td className="wh-mono" style={{ fontWeight: 700 }}>{money(wageCost(w))}</td>
                  <td><input type="number" className="wb-input" style={{ width: 60 }} value={w.weekendFullDays} onChange={(e) => patch(w, { weekendFullDays: parseFloat(e.target.value) || 0 })} /></td>
                  <td><input type="number" className="wb-input" style={{ width: 60 }} value={w.weekendHalfDays} onChange={(e) => patch(w, { weekendHalfDays: parseFloat(e.target.value) || 0 })} /></td>
                  <td className="wh-mono" style={{ color: "var(--green)" }}>£{bonusShareFor(w, bonusPerPerson).toFixed(2)}</td>
                  <td className="wh-mono" style={{ fontWeight: 700 }}>£{rowTotal(w).toFixed(2)}</td>
                  <td><button onClick={() => removeStaffWage(w.id)} title="Remove" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={14} /></button></td>
                </tr>
              ))}
              {monthRows.length === 0 && (
                <tr><td colSpan={11} style={{ textAlign: "center", color: "var(--muted)", padding: 20 }}>Nobody added for this month yet.</td></tr>
              )}
            </tbody>
            {monthRows.length > 0 && (
              <tfoot>
                <tr style={{ fontWeight: 700 }}>
                  <td>Total</td>
                  <td className="wh-mono">{month >= PAY_COST_FROM ? money(sumPay("gross")) : "—"}</td>
                  <td className="wh-mono">{money(monthRows.reduce((sum, w) => sum + (w.basic || 0), 0))}</td>
                  <td className="wh-mono">{month >= PAY_COST_FROM ? money(sumPay("employerNi")) : "—"}</td>
                  <td className="wh-mono">{month >= PAY_COST_FROM ? money(sumPay("employerPension")) : "—"}</td>
                  <td className="wh-mono">{money(totalCost)}</td>
                  <td colSpan={3}></td>
                  <td className="wh-mono">{money(totalOutlay)}</td>
                  <td></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        {month >= PAY_COST_FROM && (
          <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 8 }}>
            Take-home and employer figures are estimates (tax code 1257L, no student loan, minimum pension, no Employment Allowance or under-21 relief) — check them against payslips.
          </div>
        )}
        <button className="wb-btn-ghost" style={{ marginTop: 10 }} onClick={addPerson}><Plus size={13} /> Add person</button>

        <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
          {monthTotals ? (
            <div className="wh-mono" style={{ fontSize: 13, color: pct !== null && pct > 100 ? "var(--red)" : "var(--green)" }}>
              £{costWithExtras.toFixed(2)} wage cost (including weekends and bonus) is {pct !== null ? `${pct.toFixed(1)}%` : "—"} of £{grossMinusParts.toFixed(2)} gross profit (job value minus VAT minus parts) for this month.
            </div>
          ) : (
            <div style={{ fontSize: 12, color: "var(--muted)" }}>No completed, priced jobs for this month yet, so there's no gross profit to compare wages against.</div>
          )}
        </div>
      </div>

      <div className="wb-panel" style={{ borderColor: "var(--green)" }}>
        <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
          <PoundSterling size={18} color="var(--green)" /> Team bonus pot — {new Date(`${month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 16 }}>
          Fed automatically from jobs completed and invoiced this month — add anything it missed below.
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}>
          {bonusRates.map((br) => {
            const count = bonusCounts[br.id] || 0;
            const subtotal = count * br.rate;
            return (
              <div key={br.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 16, padding: "10px 14px", background: "var(--panel2)", borderRadius: 8 }}>
                <div>{br.name} <span style={{ color: "var(--muted)", fontSize: 13 }}>({count} × £{br.rate})</span></div>
                <div className="wh-mono" style={{ fontWeight: 700 }}>£{subtotal.toFixed(2)}</div>
              </div>
            );
          })}
          {(() => {
            const c = bonusComboAdjustment(bonusRates, bonusCounts);
            if (!c.count) return null;
            return (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 16, padding: "10px 14px", background: "var(--panel2)", borderRadius: 8 }}>
                <div>Piston jet + thermostat on the same job <span style={{ color: "var(--muted)", fontSize: 13 }}>({c.count} × −£{Math.abs(c.each)} — the pair pays £{BONUS_COMBO_PAIR_RATE}, not £{BONUS_COMBO_PAIR_RATE - c.each})</span></div>
                <div className="wh-mono" style={{ fontWeight: 700 }}>−£{Math.abs(c.total).toFixed(2)}</div>
              </div>
            );
          })()}
          {bonusRates.length === 0 && <div style={{ fontSize: 13, color: "var(--muted)" }}>No bonus types set up yet.</div>}
        </div>
        {(() => {
          const monthAdjustments = bonusRates.flatMap((br) => (br.adjustments || []).filter((a) => a.month === month).map((a) => ({ ...a, rateId: br.id, rateName: br.name, rate: br.rate })));
          const chosenRateId = adjRateId || bonusRates[0]?.id || "";
          const countNum = Math.max(1, parseInt(adjCount, 10) || 1);
          return (
            <div style={{ border: "1px dashed var(--line)", borderRadius: 8, padding: 12, marginBottom: 18 }}>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 2 }}>Add a job manually</div>
              <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 10 }}>For a job that isn't picked up automatically, e.g. an engine rebuild. It counts in {new Date(`${month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}'s pot, the wages and the printed statement like any other.</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <select className="wb-select" style={{ width: 170 }} value={chosenRateId} onChange={(e) => setAdjRateId(e.target.value)}>
                  {bonusRates.map((br) => <option key={br.id} value={br.id}>{br.name} (£{br.rate})</option>)}
                </select>
                <input className="wb-input" style={{ flex: 1, minWidth: 200 }} placeholder="What was it? e.g. Engine rebuild — Disco Sport AB12 CDE" value={adjDesc} onChange={(e) => setAdjDesc(e.target.value)} />
                <input type="number" min="1" className="wb-input" style={{ width: 64 }} title="How many" value={adjCount} onChange={(e) => setAdjCount(e.target.value)} />
                <button
                  className="wb-btn" style={{ padding: "8px 14px", minHeight: "auto" }} disabled={!chosenRateId || !adjDesc.trim()}
                  onClick={() => { addBonusAdjustment(chosenRateId, month, countNum, adjDesc.trim()); setAdjDesc(""); setAdjCount("1"); }}
                >
                  <Plus size={13} /> Add
                </button>
              </div>
              {monthAdjustments.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 12 }}>
                  {monthAdjustments.map((a) => (
                    <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, fontSize: 13, padding: "7px 10px", background: "var(--panel2)", borderRadius: 6 }}>
                      <div><strong>{a.rateName}</strong> — {a.description}{a.count > 1 ? ` × ${a.count}` : ""} <span style={{ color: "var(--muted)" }}>(added manually, £{(a.count * a.rate).toFixed(2)})</span></div>
                      <button title="Remove" onClick={() => { if (confirm(`Remove "${a.description}" from this month's bonus pot?`)) removeBonusAdjustment(a.rateId, a.id); }} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={14} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
          <div style={{ background: "#10281a", border: "1px solid var(--green)", borderRadius: 10, padding: "18px 20px" }}>
            <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--green)", marginBottom: 6, fontWeight: 700 }}>Total bonus pot</div>
            <div className="wh-mono" style={{ fontSize: 32, fontWeight: 800, color: "var(--green)" }}>£{totalBonusPot.toFixed(2)}</div>
          </div>
          <div style={{ background: "var(--panel2)", border: "1px solid var(--line)", borderRadius: 10, padding: "18px 20px" }}>
            <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--muted)", marginBottom: 6, fontWeight: 700 }}>
              Split {bonusSharers.length || 0} way{bonusSharers.length === 1 ? "" : "s"} — Ernesto &amp; Ervin only
            </div>
            <div className="wh-mono" style={{ fontSize: 32, fontWeight: 800 }}>£{bonusPerPerson.toFixed(2)}</div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>each, added to Ernesto's and Ervin's wages above</div>
          </div>
        </div>
      </div>

      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Bonus rates</div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 12 }}>£ per job, and which job types earn it — shared across every month, drives the auto-fed pot above.</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 10 }}>
          {bonusRates.map((br) => (
            <div key={br.id} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: 12, background: "var(--panel2)" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 100px 32px", gap: 8, alignItems: "center", marginBottom: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{br.name}</div>
                <input type="number" step="0.01" className="wb-input" value={br.rate} onChange={(e) => updateBonusRate(br.id, parseFloat(e.target.value) || 0)} />
                <button onClick={() => removeBonusRate(br.id)} title="Delete bonus type" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={14} /></button>
              </div>
              <label className="wb-label">Counts for these job types</label>
              {(br.jobTypeIds || []).length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                  {br.jobTypeIds.map((id) => {
                    const jt = jobTypes.find((j) => j.id === id);
                    return (
                      <span key={id} className="wb-chip" style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 0 }}>
                        {jt?.name || id}
                        <X size={11} style={{ cursor: "pointer" }} onClick={() => updateBonusRateJobTypes(br.id, br.jobTypeIds.filter((x) => x !== id))} />
                      </span>
                    );
                  })}
                </div>
              )}
              <select
                className="wb-select" value=""
                onChange={(e) => { if (e.target.value) updateBonusRateJobTypes(br.id, [...(br.jobTypeIds || []), e.target.value]); }}
              >
                <option value="">+ Add job type…</option>
                {pickableJobTypes(jobTypes).filter((jt) => !(br.jobTypeIds || []).includes(jt.id)).map((jt) => <option key={jt.id} value={jt.id}>{jt.name}</option>)}
              </select>
            </div>
          ))}
          {bonusRates.length === 0 && <div style={{ fontSize: 12, color: "var(--muted)" }}>No bonus types set up yet.</div>}
        </div>
        <button className="wb-btn-ghost" onClick={addBonusType}><Plus size={13} /> Add bonus type</button>
      </div>
    </div>
  );
}

// Completed, priced bookings grouped by the month they finished, with each
// month's totals — shared by the Profitability tab and the Monthly Totals tab.
// The productive hours wanted from each person a week. Ernesto and Ervin are
// measured on 56h. For the trainees a full week is 40h and they are held to 50% at most: Charlie and Mili 20h; Sam works 3 days out
// of 5, so 12h. Change targets here.
const WEEKLY_TARGET_HOURS = { Ernesto: 56, Ervin: 56, Charlie: 20, Mili: 20, Sam: 12 };
const WORK_DAYS = { Ernesto: [0, 1, 2, 3, 4, 5, 6], Ervin: [0, 1, 2, 3, 4, 5, 6], Sam: [4, 5, 6] }; // leads 7 days, Sam Thu–Sat, others Mon–Fri
// Holiday and sickness names are typed by hand: match on first name, either spelling of Mili.
const staffKey = (name) => String(name || "").trim().toLowerCase().split(/\s+/)[0].replace(/^milli$/, "mili");
const ENGLAND_BANK_HOLIDAYS = ["2026-12-25", "2026-12-28", "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28"];

// Target hours for one person in one month, up to today if it's still running,
// less bank holidays and their recorded holiday and sickness.
function targetHoursFor(name, monthKey, holidays, sickness) {
  const [y, m] = monthKey.split("-").map(Number);
  const workDays = WORK_DAYS[name] || [1, 2, 3, 4, 5];
  const away = [...(holidays || []), ...(sickness || [])].filter((r) => staffKey(r.name) === staffKey(name));
  const today = todayISO();
  let days = 0;
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    const iso = `${monthKey}-${String(d).padStart(2, "0")}`;
    if (iso > today) break;
    if (!workDays.includes(new Date(`${iso}T00:00:00Z`).getUTCDay()) || ENGLAND_BANK_HOLIDAYS.includes(iso)) continue;
    if (away.some((r) => iso >= r.dateFrom && iso <= (r.dateTo || r.dateFrom))) continue;
    days += 1;
  }
  return days * (WEEKLY_TARGET_HOURS[name] / workDays.length);
}

// Book hours against each team's target hours (and against the real time taken).
function ProductivityPanel({ productivity, monthKey, holidays, sickness }) {
  const teams = productivity.teams.map((t) => {
    const members = [t.lead, ...TEAMS[t.lead]].map((name) => ({ name, target: targetHoursFor(name, monthKey, holidays, sickness) }));
    return { ...t, members, target: members.reduce((sum, x) => sum + x.target, 0) };
  });
  const total = teams.reduce((acc, t) => ({ book: acc.book + t.book, real: acc.real + t.real, target: acc.target + t.target }), { book: 0, real: 0, target: 0 });
  const hrs = (n) => `${Number(n.toFixed(1))}h`;
  const pctCell = (top, bottom) => {
    const pct = bottom > 0 && top > 0 ? Math.round((top / bottom) * 100) : null;
    return <td className="wh-mono" style={{ fontWeight: 700, color: pct === null ? "var(--muted)" : pct >= 100 ? "var(--green)" : "var(--red)" }}>{pct === null ? "—" : `${pct}%`}</td>;
  };
  const line = (key, label, t, bold) => (
    <tr key={key} style={bold ? { fontWeight: 700 } : undefined}>
      <td>{label}</td>
      <td className="wh-mono">{hrs(t.target)}</td>
      <td className="wh-mono">{hrs(t.book)}</td>
      {pctCell(t.book, t.target)}
      <td className="wh-mono">{hrs(t.real)}</td>
      {pctCell(t.book, t.real)}
    </tr>
  );
  return (
    <div style={{ marginBottom: 12, padding: "10px 12px", background: "var(--panel2)", borderRadius: 6 }}>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Productivity</div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 8 }}>
        Target = 56h a week for Ernesto and Ervin, 20h (50%) for Charlie and Mili, 12h (50% of 3 days) for Sam, less bank holidays, holiday and sickness{monthKey === todayISO().slice(0, 7) ? ", up to today" : ""}. Based on {productivity.jobs} job{productivity.jobs !== 1 ? "s" : ""} with book and real time{productivity.unmeasured > 0 ? `; ${productivity.unmeasured} still to be entered, so book hours are low until then` : ""}.
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="wb-table">
          <thead><tr><th>Team</th><th>Target</th><th>Book time</th><th>Productivity</th><th>Real time</th><th>Book vs real</th></tr></thead>
          <tbody>
            {teams.map((t) => line(t.lead, <>{t.lead} + {TEAMS[t.lead].join(" + ")}<div style={{ fontSize: 10, color: "var(--muted)" }}>target: {t.members.map((x) => `${x.name} ${hrs(x.target)}`).join(", ")}</div></>, t))}
            {line("total", "Workshop total", total, true)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function computeProfitMonths(bookings, jobTypes, parts, settings, bonusRates, staffWages = []) {
    const priced = bookings.filter((b) => (b.jobValue || 0) > 0);
    const completed = priced.filter((b) => b.completed);
    const unpricedCount = bookings.length - priced.length;
    const notYetCompleteCount = priced.length - completed.length;
    const byMonth = {};
    completed.forEach((b) => {
      // Revenue lands in the month the job was actually finished/collected —
      // the same month the bonus and the P&L "invoiced" headline use — not
      // the month it was dropped off, so a car in on 29 Sep and collected on
      // 2 Oct is October revenue.
      const key = b.completedAt ? new Date(b.completedAt).toISOString().slice(0, 7) : b.date.slice(0, 7);
      byMonth[key] = byMonth[key] || [];
      byMonth[key].push(b);
    });
    const monthList = Object.keys(byMonth).sort().reverse().map((key) => {
      const monthJobs = byMonth[key];
      const shared = key >= LABOUR_SHARE_FROM;
      const hoursFor = (b, lead) => (b.techHours || []).reduce((sum, t) => sum + (t.name === lead ? t.hours || 0 : 0), 0);
      const teams = !shared ? [] : TECHNICIANS.map((lead) => {
        const pool = staffWages.filter((w) => w.month === key && inTeam(lead, w.name)).reduce((sum, w) => sum + wageCost(w), 0);
        const hours = monthJobs.reduce((sum, b) => sum + hoursFor(b, lead), 0);
        return { lead, pool, hours, rate: hours > 0 ? pool / hours : 0 };
      });
      const labourFor = (b) => teams.reduce((sum, t) => sum + t.rate * hoursFor(b, t.lead), 0);
      const labourShare = shared ? { teams, missing: monthJobs.filter((b) => !(techHoursTotal(b) > 0)).length } : null;
      // Productivity only uses jobs with both a book and a real time. A job both
      // leads worked on splits its book time in proportion to their real hours.
      const measured = monthJobs.filter(hasBookAndReal);
      const productivity = !shared ? null : {
        jobs: measured.length, unmeasured: monthJobs.length - measured.length,
        teams: TECHNICIANS.map((lead) => ({
          lead,
          book: measured.reduce((sum, b) => sum + b.bookHours * (hoursFor(b, lead) / techHoursTotal(b)), 0),
          real: measured.reduce((sum, b) => sum + hoursFor(b, lead), 0),
        })),
      };
      const rows = monthJobs
        .map((b) => ({ booking: b, ...bookingProfit(b, jobTypes, parts, settings, bonusRates, shared ? labourFor(b) : null) }))
        .sort((a, b) => (a.booking.date < b.booking.date ? 1 : -1));
      const totals = rows.reduce((acc, r) => ({
        jobValue: acc.jobValue + r.jobValue, partsCost: acc.partsCost + r.partsCost,
        labourCost: acc.labourCost + r.labourCost, transportCost: acc.transportCost + r.transportCost,
        extraCostsTotal: acc.extraCostsTotal + r.extraCostsTotal, bonus: acc.bonus + r.bonus,
        vat: acc.vat + r.vat, profit: acc.profit + r.profit,
      }), { jobValue: 0, partsCost: 0, labourCost: 0, transportCost: 0, extraCostsTotal: 0, bonus: 0, vat: 0, profit: 0 });
      const label = new Date(`${key}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
      // Same main+extra job type counting as the all-time breakdown below,
      // just scoped to this one month — this is the number that actually
      // matches a staff bonus period, not the all-time total.
      const jobTypeCounts = {};
      rows.forEach((r) => {
        const ids = [r.booking.jobTypeId, ...(r.booking.extraJobTypeIds || [])].filter(Boolean);
        ids.forEach((id) => {
          const name = jobTypes.find((j) => j.id === id)?.name || "Unknown job type";
          jobTypeCounts[name] = (jobTypeCounts[name] || 0) + 1;
        });
      });
      const jobTypeBreakdown = Object.entries(jobTypeCounts).sort((a, b) => b[1] - a[1]);
      return { key, label, rows, totals, jobTypeBreakdown, labourShare, productivity };
    });
    return { monthList, unpricedCount, notYetCompleteCount };
}

// Month-by-month comparison: what was booked in, what actually got invoiced,
// and what was made (net profit, the same figure as each month's P&L). Booked
// in = every job dropped off that month; invoiced = jobs finished that month
// with a Zoho invoice raised (same finish-date rule as the P&L headline);
// net profit = the P&L's own net figure, or its frozen snapshot if that month
// has been frozen.
function MonthlyTotalsTab({ bookings, jobTypes, parts, settings, staffWages, bonusRates, fixedCosts, plSnapshots }) {
  const months = useMemo(() => computeProfitMonths(bookings, jobTypes, parts, settings, bonusRates, staffWages), [bookings, jobTypes, parts, settings, bonusRates, staffWages]);
  const zohoMonths = useMemo(() => {
    const current = todayISO().slice(0, 7);
    return [...new Set([current, ...months.monthList.map((m) => m.key)])].filter((k) => k <= current).sort().reverse().slice(0, 12);
  }, [months]);
  const zoho = useZohoCosts(zohoMonths);
  const rows = useMemo(() => {
    const currentKey = todayISO().slice(0, 7);
    const finishMonth = (b) => (b.completed && b.completedAt ? new Date(b.completedAt).toISOString().slice(0, 7) : lastWorkingDay(b.date, b.days).slice(0, 7));
    const booked = {}, invoiced = {};
    bookings.forEach((b) => {
      if (!b.date || !(b.jobValue > 0)) return;
      const bk = b.date.slice(0, 7);
      booked[bk] = (booked[bk] || 0) + revenueOf(b);
      if (b.zohoInvoiceId) { const fk = finishMonth(b); invoiced[fk] = (invoiced[fk] || 0) + revenueOf(b); }
    });
    const keys = new Set([...Object.keys(booked), ...Object.keys(invoiced), ...months.monthList.map((m) => m.key)]);
    return [...keys].filter((k) => k <= currentKey).sort().reverse().slice(0, 12).map((key) => {
      const totals = months.monthList.find((m) => m.key === key)?.totals || { jobValue: 0, vat: 0, partsCost: 0, transportCost: 0, extraCostsTotal: 0 };
      const frozen = plSnapshots.find((x) => x.month === key);
      const wages = computeStaffWagesForMonth(key, staffWages, bonusRates, bookings);
      const figures = plFigures({ month: key, totals, wages, fixedCosts, zoho: zoho[key] });
      const net = frozen ? frozen.snapshot.netProfit : figures.netProfit;
      const label = new Date(`${key}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
      return { key, label, isCurrent: key === currentKey, booked: booked[key] || 0, invoiced: invoiced[key] || 0, net, extras: wages.extrasTotal, frozen: !!frozen, noWages: wages.monthRows.length === 0 && !frozen, noZoho: key >= ZOHO_FROM && !frozen && !figures.fromZoho };
    });
  }, [months, bookings, staffWages, bonusRates, fixedCosts, plSnapshots, zoho]);

  if (rows.length === 0) return null;
  const money = (n) => `£${Math.round(n).toLocaleString("en-GB")}`;
  return (
    <div className="wb-panel">
      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
        <TrendingUp size={16} color="var(--amber)" /> Month by month — booked, invoiced, made
      </div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 12 }}>
        Booked in = jobs dropped off that month. Invoiced = jobs finished that month with a Zoho invoice raised. Net profit = the month's P&amp;L figure after VAT, parts, wages and running costs (from Zoho from December 2026). Staff bonus and weekend days are not taken off.
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="wb-table">
          <thead><tr><th>Month</th><th>Booked in</th><th>Invoiced</th><th>Invoiced vs booked</th><th>Net profit</th><th title="Shown for information — not taken off net profit">Bonus + weekend (not counted)</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const pct = r.booked > 0 ? Math.round((r.invoiced / r.booked) * 100) : null;
              return (
                <tr key={r.key}>
                  <td style={{ fontWeight: 600 }}>{r.label}{r.isCurrent ? " (so far)" : ""}{r.frozen ? " ❄" : ""}</td>
                  <td className="wh-mono">{money(r.booked)}</td>
                  <td className="wh-mono">{money(r.invoiced)}</td>
                  <td className="wh-mono" style={{ color: "var(--muted)" }}>{pct === null ? "—" : `${pct}% (${r.invoiced - r.booked >= 0 ? "+" : "−"}${money(Math.abs(r.invoiced - r.booked))})`}</td>
                  <td className="wh-mono" style={{ fontWeight: 700, color: r.net >= 0 ? "var(--green)" : "var(--red)" }}>
                    {r.net < 0 ? "−" : ""}{money(Math.abs(r.net))}
                    {r.noZoho && <span title="Zoho costs not read yet — this uses Workshop Hub estimates" style={{ marginLeft: 6, color: "var(--amber2)" }}>(estimate)</span>}
                    {r.noWages && <span title="No staff wages entered for this month, so net profit is overstated" style={{ marginLeft: 6, color: "var(--amber2)" }}>⚠</span>}
                  </td>
                  <td className="wh-mono" style={{ color: "var(--muted)" }}>{money(r.extras)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 8 }}>
        ❄ = month frozen on the P&amp;L (saved figures). ⚠ = no staff wages entered for that month, so net profit looks better than it really is. The current month is still moving.
      </div>
    </div>
  );
}

function ProfitabilityTab({ holidays, sickness, bookings, jobTypes, parts, settings, updateBooking, addBookingExtraCost, removeBookingExtraCost, bonusRates, addBonusRate, updateBonusRate, updateBonusRateJobTypes, removeBonusRate, addBonusAdjustment, removeBonusAdjustment, staffWages, upsertStaffWage, removeStaffWage, onPrintWagesStatement, fixedCosts, addFixedCost, updateFixedCost, removeFixedCost, plSnapshots, freezePLSnapshot, unfreezePLSnapshot }) {
  const months = useMemo(() => computeProfitMonths(bookings, jobTypes, parts, settings, bonusRates, staffWages), [bookings, jobTypes, parts, settings, bonusRates, staffWages]);

  // Which month's full breakdown is showing — one at a time behind a row of
  // month buttons, rather than every month's table stacked and expanded at
  // once, which just got longer and harder to actually use the more history
  // built up. Defaults to the most recent month with anything in it.
  const [selectedMonthKey, setSelectedMonthKey] = useState(null);
  const activeMonth = months.monthList.find((m) => m.key === selectedMonthKey) || months.monthList[0] || null;

  // Which row (if any) currently has its Parts/Labour/Transport cells
  // swapped for inputs — one at a time, reset whenever the selected month
  // changes so a stale row id from a different month's table can't linger.
  const [editingRowId, setEditingRowId] = useState(null);
  // Which row (if any) has its parts breakdown open underneath it — click
  // the Parts cost figure to see the actual recipe (part × qty × unit cost)
  // behind that number, and adjust individual quantities from there.
  const [breakdownRowId, setBreakdownRowId] = useState(null);
  // Quick-add for a non-parts cost (e.g. recovery, a sublet job) straight
  // from the row action buttons, without first opening the full breakdown —
  // just which booking the popover is open for; the popover itself owns its
  // description/amount fields.
  const [addCostRowId, setAddCostRowId] = useState(null);
  // Which column the job table is sorted by — defaults to the same
  // most-recent-first date order the month's rows already come pre-sorted
  // in, so switching months doesn't visibly reorder anything until office
  // actually clicks a header.
  const [sortBy, setSortBy] = useState({ key: "date", dir: "desc" });
  // Money/number columns open biggest-first, text columns A–Z.
  const NUMERIC_SORT_KEYS = ["days", "invoiced", "quoted", "vat", "parts", "labour", "transport", "extra", "bonus", "profit", "checked"];
  const toggleSort = (key) => setSortBy((prev) => (prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: NUMERIC_SORT_KEYS.includes(key) ? "desc" : "asc" }));
  const partsIndexForProfitability = useMemo(() => Object.fromEntries(parts.map((p) => [p.id, p])), [parts]);
  const updateBomQtyForBooking = (booking, partId, qty) => {
    const next = fullBookingBom(booking, jobTypes).map((l) => (l.partId === partId ? { partId, qty } : l));
    updateBooking(booking.id, { bomQtyOverrides: next });
  };
  const updateBomCostForBooking = (booking, partId, cost) => {
    const next = (booking.bomCostOverrides || []).filter((o) => o.partId !== partId);
    next.push({ partId, cost });
    updateBooking(booking.id, { bomCostOverrides: next });
  };
  const revertToRecipeTotal = (booking) => updateBooking(booking.id, { bomCostOverrides: [], partsCostOverride: null });
  const sortedRows = useMemo(() => {
    if (!activeMonth) return [];
    const rows = [...activeMonth.rows];
    const dir = sortBy.dir === "asc" ? 1 : -1;
    const val = (r) => {
      switch (sortBy.key) {
        case "date": return r.booking.date || "";
        case "customer": return (r.booking.customerName || "").toLowerCase();
        case "reg": return (r.booking.reg || "").toLowerCase();
        case "days": return r.booking.days || 1;
        case "jobtype": return (r.jt?.name || "").toLowerCase();
        case "invoiced": return r.booking.zohoInvoiceId ? 1 : 0;
        case "quoted": return r.jobValue;
        case "vat": return r.vat;
        case "parts": return r.partsCost;
        case "labour": return r.labourCost;
        case "transport": return r.transportCost;
        case "extra": return r.extraCostsTotal;
        case "bonus": return r.bonus;
        case "profit": return r.profit;
        case "checked": return r.booking.costsReviewed ? 1 : 0;
        default: return "";
      }
    };
    rows.sort((a, b) => {
      const av = val(a), bv = val(b);
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
    return rows;
  }, [activeMonth, sortBy]);

  const grandTotal = months.monthList.reduce((acc, m) => ({
    jobValue: acc.jobValue + m.totals.jobValue, partsCost: acc.partsCost + m.totals.partsCost,
    labourCost: acc.labourCost + m.totals.labourCost, transportCost: acc.transportCost + m.totals.transportCost,
    extraCostsTotal: acc.extraCostsTotal + m.totals.extraCostsTotal, bonus: acc.bonus + m.totals.bonus, vat: acc.vat + m.totals.vat, profit: acc.profit + m.totals.profit,
  }), { jobValue: 0, partsCost: 0, labourCost: 0, transportCost: 0, extraCostsTotal: 0, bonus: 0, vat: 0, profit: 0 });

  // All-time, across every month — see jobTypeCompletionCounts above.
  const jobTypeBreakdown = useMemo(() => jobTypeCompletionCounts(bookings, jobTypes), [bookings, jobTypes]);

  const exportExcel = () => {
    const rows = [["Month", "Date", "Customer", "Registration", "Job type", "Quoted", "VAT", "Parts cost", "Labour", "Transport", "Extra costs", "Bonus", "Profit"]];
    months.monthList.forEach((m) => {
      m.rows.forEach((r) => rows.push([m.label, r.booking.date, r.booking.customerName || "Unnamed", r.booking.reg || "", r.jt?.name || "", r.jobValue, r.vat, r.partsCost, r.labourCost, r.transportCost, r.extraCostsTotal, r.bonus, r.profit]));
      rows.push([m.label + " total", "", "", "", "", m.totals.jobValue, m.totals.vat, m.totals.partsCost, m.totals.labourCost, m.totals.transportCost, m.totals.extraCostsTotal, m.totals.bonus, m.totals.profit]);
      rows.push([]);
    });
    rows.push(["Grand total", "", "", "", "", grandTotal.jobValue, grandTotal.vat, grandTotal.partsCost, grandTotal.labourCost, grandTotal.transportCost, grandTotal.extraCostsTotal, grandTotal.bonus, grandTotal.profit]);
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Profitability");
    XLSX.writeFile(workbook, `profitability-${todayISO()}.xlsx`);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="wb-panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}><PoundSterling size={16} color="var(--amber)" /> Profitability</div>
          <button className="wb-btn-ghost" onClick={exportExcel} disabled={months.monthList.length === 0}><FileText size={13} /> Export to Excel</button>
        </div>
        {(months.unpricedCount > 0 || months.notYetCompleteCount > 0) && (
          <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 6 }}>
            {months.unpricedCount > 0 && <span>{months.unpricedCount} booking{months.unpricedCount !== 1 ? "s" : ""} without a price entered yet. </span>}
            {months.notYetCompleteCount > 0 && <span>{months.notYetCompleteCount} priced booking{months.notYetCompleteCount !== 1 ? "s" : ""} not yet marked collected. </span>}
            None of these are counted here — add a job value and mark it collected on the Calendar tab to include it.
          </div>
        )}
        {months.monthList.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
            {months.monthList.map((m) => (
              <button
                key={m.key}
                onClick={() => setSelectedMonthKey(m.key)}
                className={m.key === activeMonth?.key ? "wb-btn" : "wb-btn-ghost"}
                style={{ width: "auto", padding: "8px 16px" }}
              >
                {new Date(`${m.key}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}
              </button>
            ))}
          </div>
        )}
      </div>

      <StaffWagesSection
        months={months} bonusRates={bonusRates} addBonusRate={addBonusRate} updateBonusRate={updateBonusRate} updateBonusRateJobTypes={updateBonusRateJobTypes} removeBonusRate={removeBonusRate}
        addBonusAdjustment={addBonusAdjustment} removeBonusAdjustment={removeBonusAdjustment}
        staffWages={staffWages} upsertStaffWage={upsertStaffWage} removeStaffWage={removeStaffWage}
        onPrintWagesStatement={onPrintWagesStatement}
        bookings={bookings} jobTypes={jobTypes}
      />

      <FixedCostsSection
        fixedCosts={fixedCosts} addFixedCost={addFixedCost} updateFixedCost={updateFixedCost} removeFixedCost={removeFixedCost}
        latestMonth={months.monthList[0] || null}
      />

      <ProfitAndLossSection
        months={months} bonusRates={bonusRates} staffWages={staffWages} fixedCosts={fixedCosts}
        bookings={bookings} plSnapshots={plSnapshots} freezePLSnapshot={freezePLSnapshot} unfreezePLSnapshot={unfreezePLSnapshot}
      />

      {jobTypeBreakdown.length > 0 && (
        <div className="wb-panel">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>Job types completed (all-time)</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 8 }}>
            {jobTypeBreakdown.map(([name, count]) => (
              <div key={name} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, background: "var(--panel2)", borderRadius: 6, padding: "6px 10px" }}>
                <span>{name}</span>
                <span className="wh-mono" style={{ fontWeight: 700 }}>{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {months.monthList.length === 0 && (
        <div className="wb-panel" style={{ textAlign: "center", color: "var(--muted)", fontSize: 13, padding: "30px 0" }}>
          No priced jobs yet. Add a job value to a booking on the Calendar tab to see it here.
        </div>
      )}

      {activeMonth && (
        <div className="wb-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{activeMonth.label}</div>
            <div style={{ fontSize: 11, color: "var(--muted)" }}>{activeMonth.rows.length} job{activeMonth.rows.length !== 1 ? "s" : ""}</div>
          </div>
          {activeMonth.labourShare && (
            <div style={{ fontSize: 12.5, marginBottom: 10, padding: "8px 10px", background: "var(--panel2)", borderRadius: 6 }}>
              {activeMonth.labourShare.teams.map((t) => (
                <div key={t.lead}>
                  {t.lead} + {TEAMS[t.lead].join(" + ")}: basic pay £{t.pool.toFixed(2)} over {t.hours} hours{t.hours > 0 ? <> = <strong>£{t.rate.toFixed(2)} an hour</strong></> : <span style={{ color: "var(--red)" }}> — not shared yet, no hours entered</span>}
                </div>
              ))}
              <div style={{ color: "var(--muted)", marginTop: 4 }}>The rates change as jobs are added until the month ends.</div>
              {activeMonth.labourShare.missing > 0 && <div style={{ color: "var(--red)", marginTop: 4 }}>{activeMonth.labourShare.missing} job{activeMonth.labourShare.missing !== 1 ? "s" : ""} still need hours — until then the pay is shared over the others only.</div>}
              {activeMonth.labourShare.teams.every((t) => t.pool === 0) && <div style={{ color: "var(--red)", marginTop: 4 }}>No technician wages are entered for this month yet (see Staff wages above).</div>}
            </div>
          )}
          {activeMonth.productivity && <ProductivityPanel productivity={activeMonth.productivity} monthKey={activeMonth.key} holidays={holidays} sickness={sickness} />}
          {activeMonth.jobTypeBreakdown.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 6, marginBottom: 12 }}>
              {activeMonth.jobTypeBreakdown.map(([name, count]) => (
                <div key={name} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, background: "var(--panel2)", borderRadius: 6, padding: "5px 8px" }}>
                  <span>{name}</span>
                  <span className="wh-mono" style={{ fontWeight: 700 }}>{count}</span>
                </div>
              ))}
            </div>
          )}
          <div style={{ overflowX: "auto" }}>
            <table className="wb-table">
              <thead><tr>
                <SortableTh label="Date" sortKey="date" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Days" sortKey="days" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Customer" sortKey="customer" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Reg" sortKey="reg" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Checked" sortKey="checked" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Job type" sortKey="jobtype" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Invoiced" sortKey="invoiced" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Quoted" sortKey="quoted" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="VAT" sortKey="vat" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Parts cost" sortKey="parts" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Labour" sortKey="labour" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Transport" sortKey="transport" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Extra costs" sortKey="extra" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Bonus (not counted)" sortKey="bonus" sortBy={sortBy} onClick={toggleSort} />
                <SortableTh label="Profit" sortKey="profit" sortBy={sortBy} onClick={toggleSort} />
                <th style={{ textAlign: "right" }}></th>
              </tr></thead>
              <tbody>
                {sortedRows.map((r) => {
                  const editing = editingRowId === r.booking.id;
                  const breakdownOpen = breakdownRowId === r.booking.id;
                  const costInputStyle = { width: 78, background: "var(--panel2)", border: "1px solid var(--line)", borderRadius: 6, color: "var(--text)", padding: "4px 6px", fontSize: 12, fontFamily: "inherit" };
                  // A part with no cost price recorded quietly understates
                  // this job's real parts cost (and overstates its profit)
                  // — flag it rather than let it pass as a silent zero.
                  // Moot once a manual parts total overrides the recipe.
                  const hasUncostedPart = r.booking.partsCostOverride == null && fullBookingBom(r.booking, jobTypes).some((l) => {
                    const p = partsIndexForProfitability[l.partId];
                    const hasOverride = (r.booking.bomCostOverrides || []).some((o) => o.partId === l.partId);
                    return !hasOverride && (!p || !p.costPrice);
                  });
                  return (
                    <React.Fragment key={r.booking.id}>
                    <tr style={r.booking.costsReviewed ? { background: "rgba(95,184,122,0.07)" } : undefined}>
                      <td className="wh-mono">{r.booking.date}</td>
                      <td className="wh-mono">{r.booking.days || 1}</td>
                      <td
                        onClick={() => setBreakdownRowId(breakdownRowId === r.booking.id ? null : r.booking.id)}
                        title="Click to see the parts cost breakdown"
                        style={{ cursor: "pointer", textDecoration: "underline", textDecorationStyle: "dotted", textDecorationColor: "var(--muted)" }}
                      >
                        {r.booking.customerName || "Unnamed"}
                      </td>
                      <td className="wh-mono">{r.booking.reg}</td>
                      <td style={{ textAlign: "center" }}>
                        <input
                          type="checkbox" checked={!!r.booking.costsReviewed}
                          onChange={() => updateBooking(r.booking.id, { costsReviewed: !r.booking.costsReviewed })}
                          title={r.booking.costsReviewed ? "Checked — click to unmark" : "Mark costs as checked"}
                          style={{ width: 20, height: 20, cursor: "pointer", accentColor: "var(--green)" }}
                        />
                      </td>
                      <td>{r.jt?.name || "—"}</td>
                      <td style={{ color: r.booking.zohoInvoiceId ? "var(--green)" : "var(--muted)", fontWeight: r.booking.zohoInvoiceId ? 700 : 400 }}>
                        {r.booking.zohoInvoiceId ? "Yes" : "No"}
                      </td>
                      <td className="wh-mono">
                        £{r.jobValue.toFixed(2)}
                        {invoiceDiffers(r.booking) && <div style={{ fontSize: 10, color: "var(--red)" }} title="The Zoho invoice no longer matches the quoted price">quoted £{(r.booking.jobValue || 0).toFixed(2)}</div>}
                      </td>
                      <td className="wh-mono" style={{ color: "var(--muted)" }}>£{r.vat.toFixed(2)}</td>
                      <td className="wh-mono">
                        {editing ? (
                          <input
                            type="number" step="0.01" autoFocus
                            defaultValue={r.booking.partsCostOverride != null ? r.booking.partsCostOverride : r.partsCost.toFixed(2)}
                            onBlur={(e) => updateBooking(r.booking.id, { partsCostOverride: e.target.value === "" ? null : (parseFloat(e.target.value) || 0) })}
                            onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                            style={costInputStyle}
                          />
                        ) : (
                          <span
                            onClick={() => setBreakdownRowId(breakdownRowId === r.booking.id ? null : r.booking.id)}
                            title={hasUncostedPart ? "One or more parts on this job have no cost price recorded — click to see the recipe" : "Click to see what this is made up of"}
                            style={{ cursor: "pointer", textDecoration: "underline", textDecorationStyle: "dotted", textDecorationColor: "var(--muted)", color: hasUncostedPart ? "var(--red)" : undefined }}
                          >
                            £{r.partsCost.toFixed(2)}{r.booking.partsCostOverride != null && <span title="Manually entered — not from the parts recipe" style={{ color: "var(--amber)", marginLeft: 3 }}>*</span>}
                            {hasUncostedPart && <AlertTriangle size={11} style={{ display: "inline", marginLeft: 4, verticalAlign: "-1px" }} />}
                          </span>
                        )}
                      </td>
                      <td className="wh-mono">
                        {activeMonth.labourShare ? (
                          <>
                            £{r.labourCost.toFixed(2)}
                            <button
                              onClick={() => editTechHours(r.booking, updateBooking)}
                              title="Technicians and hours — click to change"
                              style={{ display: "block", background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 10, fontFamily: "inherit", textDecoration: "underline", color: techHoursTotal(r.booking) > 0 ? "var(--muted)" : "var(--red)" }}
                            >
                              {techHoursTotal(r.booking) > 0 ? techHoursText(r.booking) : "Add hours"}
                            </button>
                            {hasBookAndReal(r.booking) && (
                              <div style={{ fontSize: 10, color: r.booking.bookHours >= techHoursTotal(r.booking) ? "var(--green)" : "var(--red)" }}>
                                book {r.booking.bookHours}h · {Math.round((r.booking.bookHours / techHoursTotal(r.booking)) * 100)}%
                              </div>
                            )}
                          </>
                        ) : editing ? (
                          <input
                            type="number" step="0.01"
                            defaultValue={r.labourCost.toFixed(2)}
                            onBlur={(e) => updateBooking(r.booking.id, { labourCost: parseFloat(e.target.value) || 0 })}
                            onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                            style={costInputStyle}
                          />
                        ) : (
                          <>£{r.labourCost.toFixed(2)}</>
                        )}
                      </td>
                      <td className="wh-mono">
                        {editing ? (
                          <input
                            type="number" step="0.01"
                            defaultValue={r.transportCost.toFixed(2)}
                            onBlur={(e) => updateBooking(r.booking.id, { transportCost: parseFloat(e.target.value) || 0 })}
                            onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                            style={costInputStyle}
                          />
                        ) : (
                          <>£{r.transportCost.toFixed(2)}</>
                        )}
                      </td>
                      <td className="wh-mono">
                        <span
                          onClick={() => setBreakdownRowId(breakdownRowId === r.booking.id ? null : r.booking.id)}
                          title="Click to view/add itemised extra costs"
                          style={{ cursor: "pointer", textDecoration: "underline", textDecorationStyle: "dotted", textDecorationColor: "var(--muted)" }}
                        >
                          £{r.extraCostsTotal.toFixed(2)}
                        </span>
                      </td>
                      <td className="wh-mono" style={{ color: r.bonus > 0 ? "var(--amber2)" : "var(--muted)" }} title="Team bonus earned on this car (bonus types on its job types) — shown only, not taken off the profit">£{r.bonus.toFixed(2)}</td>
                      <td className="wh-mono" style={{ color: r.profit >= 0 ? "var(--green)" : "var(--red)" }}>£{r.profit.toFixed(2)}</td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <button
                          onClick={() => updateBooking(r.booking.id, { costsReviewed: !r.booking.costsReviewed })}
                          title={r.booking.costsReviewed ? "Checked — click to unmark" : "Mark costs as checked"}
                          style={{
                            background: r.booking.costsReviewed ? "var(--green)" : "none",
                            border: r.booking.costsReviewed ? "none" : "1px solid var(--line)",
                            color: r.booking.costsReviewed ? "#0a1f14" : "var(--muted)",
                            borderRadius: 6, cursor: "pointer", padding: 5, marginRight: 6,
                            display: "inline-flex", alignItems: "center", justifyContent: "center",
                          }}
                        ><Check size={13} /></button>
                        <button
                          onClick={() => {
                            const next = editing ? null : r.booking.id;
                            setEditingRowId(next);
                            // Always opens the parts breakdown alongside the
                            // editable totals — previously this only opened
                            // if you separately clicked the Parts cost
                            // figure, so it looked like the pencil "didn't
                            // always" open it when really it just never did.
                            if (next) setBreakdownRowId(next);
                          }}
                          title={editing ? "Done editing" : "Edit parts, labour & transport"}
                          style={{
                            background: editing ? "var(--amber)" : "none",
                            border: editing ? "none" : "1px solid var(--line)",
                            color: editing ? "#1a1508" : "var(--muted)",
                            borderRadius: 6, cursor: "pointer", padding: 5,
                            display: "inline-flex", alignItems: "center", justifyContent: "center",
                          }}
                        ><PenLine size={13} /></button>
                        <button
                          onClick={() => setAddCostRowId(r.booking.id)}
                          title="Add a non-parts cost (e.g. recovery, sublet work)"
                          style={{
                            background: "none", border: "1px solid var(--line)", color: "var(--muted)",
                            borderRadius: 6, cursor: "pointer", padding: 5, marginLeft: 6,
                            display: "inline-flex", alignItems: "center", justifyContent: "center",
                          }}
                        ><PoundSterling size={13} /></button>
                      </td>
                    </tr>
                    {breakdownOpen && (
                      <tr>
                        <td colSpan={16} style={{ background: "var(--panel2)", padding: "12px 16px", position: "relative" }}>
                          <button
                            onClick={() => setBreakdownRowId(null)}
                            title="Collapse"
                            style={{
                              position: "absolute", top: 10, right: 12, background: "none", border: "1px solid var(--line)",
                              color: "var(--muted)", borderRadius: 6, cursor: "pointer", padding: 4,
                              display: "inline-flex", alignItems: "center", justifyContent: "center",
                            }}
                          ><ChevronDown size={13} style={{ transform: "rotate(180deg)" }} /></button>
                          {r.booking.partsCostOverride != null && (
                            <div style={{ fontSize: 11.5, color: "var(--amber)", marginBottom: 8 }}>
                              A manual total of £{r.booking.partsCostOverride.toFixed(2)} is currently overriding the recipe below — clear it (pencil icon, empty the Parts cost box) to go back to using this breakdown.
                            </div>
                          )}
                          {fullBookingBom(r.booking, jobTypes).length === 0 && (r.booking.customParts || []).length === 0 ? (
                            <div style={{ fontSize: 12, color: "var(--muted)" }}>No parts recipe on this job — the parts cost is £0.00 unless manually entered.</div>
                          ) : (
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                              <thead>
                                <tr style={{ color: "var(--muted)", textAlign: "left" }}>
                                  <th style={{ fontWeight: 600, padding: "3px 8px 3px 0" }}>Part</th>
                                  <th style={{ fontWeight: 600, padding: "3px 8px", width: 90 }}>Qty</th>
                                  <th style={{ fontWeight: 600, padding: "3px 8px", width: 100 }}>Unit cost</th>
                                  <th style={{ fontWeight: 600, padding: "3px 0 3px 8px", width: 100, textAlign: "right" }}>Line total</th>
                                </tr>
                              </thead>
                              <tbody>
                                {fullBookingBom(r.booking, jobTypes).filter((l) => !isInternalCostPartName(partsIndexForProfitability[l.partId]?.name)).map((l) => {
                                  const p = partsIndexForProfitability[l.partId];
                                  const override = (r.booking.bomCostOverrides || []).find((o) => o.partId === l.partId);
                                  const unitCost = unitCostForBomLine(r.booking, l.partId, p);
                                  const uncosted = !override && (!p || !p.costPrice);
                                  return (
                                    <tr key={l.partId}>
                                      <td style={{ padding: "3px 8px 3px 0", color: uncosted ? "var(--red)" : undefined }}>
                                        {p?.name || l.partId}
                                        {uncosted && <span title="No cost price recorded for this part — set one on the Stock tab, or enter a cost for this job only" style={{ marginLeft: 4 }}><AlertTriangle size={11} style={{ display: "inline", verticalAlign: "-1px" }} /></span>}
                                      </td>
                                      <td style={{ padding: "3px 8px" }}>
                                        <input
                                          type="number" step="0.01" defaultValue={l.qty}
                                          onBlur={(e) => updateBomQtyForBooking(r.booking, l.partId, parseFloat(e.target.value) || 0)}
                                          onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                                          style={{ width: 60, background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 5, color: "var(--text)", padding: "3px 5px", fontSize: 12, fontFamily: "inherit" }}
                                        />
                                      </td>
                                      <td style={{ padding: "3px 8px" }}>
                                        <input
                                          key={override != null ? `${l.partId}-o${override.cost}` : `${l.partId}-r`}
                                          type="number" step="0.01" defaultValue={unitCost.toFixed(2)}
                                          title={override != null ? "Manually entered — not this part's recorded cost price" : "This part's recorded cost price — edit to override for this job only"}
                                          onBlur={(e) => updateBomCostForBooking(r.booking, l.partId, e.target.value === "" ? 0 : (parseFloat(e.target.value) || 0))}
                                          onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                                          style={{
                                            width: 70, background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 5, padding: "3px 5px", fontSize: 12, fontFamily: "inherit",
                                            color: override != null ? "var(--amber)" : uncosted ? "var(--red)" : "var(--text)",
                                          }}
                                        />
                                      </td>
                                      <td className="wh-mono" style={{ padding: "3px 0 3px 8px", textAlign: "right" }}>£{(unitCost * l.qty).toFixed(2)}</td>
                                    </tr>
                                  );
                                })}
                                {(r.booking.customParts || []).map((c) => (
                                  <tr key={c.id}>
                                    <td style={{ padding: "3px 8px 3px 0" }}>{c.description} <span style={{ color: "var(--muted)" }}>(one-off)</span></td>
                                    <td style={{ padding: "3px 8px" }}>1</td>
                                    <td className="wh-mono" style={{ padding: "3px 8px" }}>£{c.cost.toFixed(2)}</td>
                                    <td className="wh-mono" style={{ padding: "3px 0 3px 8px", textAlign: "right" }}>£{c.cost.toFixed(2)}</td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr style={{ fontWeight: 700, borderTop: "1px solid var(--line)" }}>
                                  <td colSpan={3} style={{ padding: "6px 8px 0 0" }}>
                                    Recipe total
                                    <button
                                      onClick={() => revertToRecipeTotal(r.booking)}
                                      title="Clear any manually entered parts total and unit costs on this job and go back to recorded cost prices"
                                      style={{
                                        marginLeft: 10, background: "none", border: "1px solid var(--line)", color: "var(--amber)",
                                        borderRadius: 6, cursor: "pointer", padding: "2px 8px", fontSize: 11, fontWeight: 600,
                                        display: "inline-flex", alignItems: "center", gap: 4, verticalAlign: "middle",
                                      }}
                                    ><RotateCcw size={11} /> Revert to recipe total</button>
                                  </td>
                                  <td className="wh-mono" style={{ padding: "6px 0 0 8px", textAlign: "right" }}>£{partsCostForBooking(r.booking, jobTypes, parts).toFixed(2)}</td>
                                </tr>
                              </tfoot>
                            </table>
                          )}
                          <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
                            <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.04em" }}>Additional costs</div>
                            {(r.booking.extraCosts || []).length > 0 && (
                              <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
                                {r.booking.extraCosts.map((c) => (
                                  <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
                                    <span>{c.description}</span>
                                    <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                      <span className="wh-mono">£{c.amount.toFixed(2)}</span>
                                      <X size={12} style={{ cursor: "pointer", color: "var(--muted)" }} onClick={() => removeBookingExtraCost(r.booking.id, c.id)} />
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                            <button
                              className="wb-btn-ghost" style={{ padding: "6px 12px", minHeight: 30 }}
                              onClick={() => {
                                const description = prompt("What's the additional cost for?");
                                if (!description || !description.trim()) return;
                                const amountStr = prompt(`£ amount for "${description.trim()}":`);
                                const amount = parseFloat(amountStr);
                                if (!amount || amount <= 0) return;
                                addBookingExtraCost(r.booking.id, description.trim(), amount);
                              }}
                            >
                              <Plus size={12} /> Add cost
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ fontWeight: 700 }}>
                  <td colSpan={7}>Total</td>
                  <td className="wh-mono">£{activeMonth.totals.jobValue.toFixed(2)}</td>
                  <td className="wh-mono">£{activeMonth.totals.vat.toFixed(2)}</td>
                  <td className="wh-mono">£{activeMonth.totals.partsCost.toFixed(2)}</td>
                  <td className="wh-mono">£{activeMonth.totals.labourCost.toFixed(2)}</td>
                  <td className="wh-mono">£{activeMonth.totals.transportCost.toFixed(2)}</td>
                  <td className="wh-mono">£{activeMonth.totals.extraCostsTotal.toFixed(2)}</td>
                  <td className="wh-mono">£{activeMonth.totals.bonus.toFixed(2)}</td>
                  <td className="wh-mono" style={{ color: activeMonth.totals.profit >= 0 ? "var(--green)" : "var(--red)" }}>£{activeMonth.totals.profit.toFixed(2)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
          {(() => {
            // GP here is the same "job value minus VAT minus parts" figure
            // the wages % already compares against above — one consistent
            // definition of gross profit used everywhere on this tab, not
            // a second one. Net of VAT since VAT was never really revenue
            // to begin with — it's owed to HMRC, not part of the margin.
            const gp = activeMonth.totals.jobValue - activeMonth.totals.vat - activeMonth.totals.partsCost;
            const pct = (v) => (gp > 0 ? `${((v / gp) * 100).toFixed(1)}% of GP` : "—");
            return (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Gross profit (quoted − VAT − parts)</span>
                  <span className="wh-mono" style={{ fontWeight: 700 }}>£{gp.toFixed(2)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--muted)" }}>
                  <span>VAT</span>
                  <span className="wh-mono">£{activeMonth.totals.vat.toFixed(2)} ({pct(activeMonth.totals.vat)})</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--muted)" }}>
                  <span>Parts cost</span>
                  <span className="wh-mono">£{activeMonth.totals.partsCost.toFixed(2)} ({pct(activeMonth.totals.partsCost)})</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--muted)" }}>
                  <span>Transport cost</span>
                  <span className="wh-mono">£{activeMonth.totals.transportCost.toFixed(2)} ({pct(activeMonth.totals.transportCost)})</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--muted)" }}>
                  <span>Extra costs</span>
                  <span className="wh-mono">£{activeMonth.totals.extraCostsTotal.toFixed(2)} ({pct(activeMonth.totals.extraCostsTotal)})</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--muted)" }}>
                  <span>Non-productives</span>
                  <span className="wh-mono">£{settings.nonProductivesCost.toFixed(2)} ({pct(settings.nonProductivesCost)})</span>
                </div>
              </div>
            );
          })()}
        </div>
      )}
      {addCostRowId && (
        <AddExtraCostModal
          onClose={() => setAddCostRowId(null)}
          onAdd={(description, amount) => { addBookingExtraCost(addCostRowId, description, amount); setAddCostRowId(null); }}
        />
      )}
    </div>
  );
}

// A clickable table header that sorts the Profitability job table by that
// column — date order for Date, alphabetical for Customer/Reg. Clicking the
// already-active column flips direction instead of resetting it.
function SortableTh({ label, sortKey, sortBy, onClick, align }) {
  const active = sortBy.key === sortKey;
  return (
    <th style={{ cursor: "pointer", userSelect: "none", whiteSpace: "nowrap", ...(align ? { textAlign: align } : {}) }} onClick={() => onClick(sortKey)}>
      {label}
      <ChevronDown
        size={11}
        style={{
          display: "inline-block", marginLeft: 3, verticalAlign: "-1px",
          opacity: active ? 1 : 0.3,
          transform: active && sortBy.dir === "asc" ? "rotate(180deg)" : "none",
        }}
      />
    </th>
  );
}

function AddExtraCostModal({ onClose, onAdd }) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const canAdd = description.trim() && parseFloat(amount) > 0;
  const submit = () => { if (!canAdd) return; onAdd(description.trim(), parseFloat(amount)); };
  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Add a cost</div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label className="wb-label">Description</label>
            <input className="wb-input" autoFocus value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Recovery, sublet work" />
          </div>
          <div>
            <label className="wb-label">Cost (£)</label>
            <input className="wb-input" type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} placeholder="0.00" />
          </div>
          <button className="wb-btn" disabled={!canAdd} style={!canAdd ? { opacity: 0.5, cursor: "not-allowed" } : {}} onClick={submit}>Add cost</button>
        </div>
      </div>
    </div>
  );
}

// Standing monthly overheads — rent, insurance, subscriptions etc — kept as
// a maintainable list (add/rename/delete, like Bonus rates above) rather
// than a fixed set of fields, so the list can grow or change without a
// schema change every time. Not tied to a particular month since these
// rarely change; the % shown is against the most recent month's gross
// profit purely for a sense of scale.
function FixedCostsSection({ fixedCosts, addFixedCost, updateFixedCost, removeFixedCost, latestMonth }) {
  const total = fixedCosts.reduce((sum, f) => sum + (f.amount || 0), 0);
  const gp = latestMonth ? latestMonth.totals.jobValue - latestMonth.totals.vat - latestMonth.totals.partsCost : 0;
  const pct = latestMonth && gp > 0 ? (total / gp) * 100 : null;

  const addCost = () => {
    const name = prompt("Fixed cost name (e.g. Rent):");
    if (!name || !name.trim()) return;
    addFixedCost(name.trim(), 0);
  };
  const renameCost = (f) => {
    const name = prompt("Rename:", f.name);
    if (!name || !name.trim()) return;
    updateFixedCost(f.id, { name: name.trim() });
  };

  return (
    <div className="wb-panel">
      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>True fixed costs</div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 12 }}>
        Standing monthly overheads — add, rename or delete to build a true picture of what it costs to run the business each month.
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
        {fixedCosts.map((f) => (
          <div key={f.id} style={{ display: "grid", gridTemplateColumns: "1fr 100px 32px 32px", gap: 8, alignItems: "center" }}>
            <div style={{ fontSize: 13 }}>{f.name}</div>
            <input type="number" step="0.01" className="wb-input" value={f.amount} onChange={(e) => updateFixedCost(f.id, { amount: parseFloat(e.target.value) || 0 })} />
            <button onClick={() => renameCost(f)} title="Rename" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><PenLine size={13} /></button>
            <button onClick={() => removeFixedCost(f.id)} title="Delete" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={14} /></button>
          </div>
        ))}
        {fixedCosts.length === 0 && <div style={{ fontSize: 12, color: "var(--muted)" }}>No fixed costs set up yet.</div>}
      </div>
      <button className="wb-btn-ghost" onClick={addCost}><Plus size={13} /> Add fixed cost</button>
      <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
        <div className="wh-mono" style={{ fontSize: 13, fontWeight: 700 }}>Total fixed costs: £{total.toFixed(2)} / month</div>
        {latestMonth ? (
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
            {pct !== null ? `${pct.toFixed(1)}%` : "—"} of £{gp.toFixed(2)} gross profit for {latestMonth.label}.
          </div>
        ) : (
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>No completed, priced jobs yet to compare against.</div>
        )}
      </div>
    </div>
  );
}

// The bottom line — pulls together everything else on this tab (revenue,
// VAT, direct job costs, staff wages, fixed costs) into one monthly P&L,
// and lets office "freeze" a month once it's done: saves the whole computed
// picture as a snapshot, so it stays exactly as it was for future reference
// even if a booking or a fixed cost gets edited afterwards. Any month with
// no snapshot yet just shows live, still-moving figures.
function ProfitAndLossSection({ months, bonusRates, staffWages, fixedCosts, bookings, plSnapshots, freezePLSnapshot, unfreezePLSnapshot }) {
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [showDetail, setShowDetail] = useState(false);
  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const snapshot = plSnapshots.find((s) => s.month === month);

  const zoho = useZohoCosts([month])[month];
  const live = useMemo(() => {
    const totals = months.monthList.find((m) => m.key === month)?.totals
      || { jobValue: 0, vat: 0, partsCost: 0, transportCost: 0, extraCostsTotal: 0 };
    const wages = computeStaffWagesForMonth(month, staffWages, bonusRates, bookings);
    // The per-booking "Labour £" box isn't deducted again here: that is the
    // technicians' time, already covered by the Staff wages line.
    return {
      ...plFigures({ month, totals, wages, fixedCosts, zoho }),
      staffWagesTotal: wages.basicTotal,
      staffWagesRows: wages.monthRows.map((w) => ({ name: w.name, total: wageCost(w) })),
      extrasRows: wages.extrasRows, extrasTotal: wages.extrasTotal, weekendTotal: wages.weekendTotal,
      bonusPotTotal: wages.totalBonusPot,
    };
  }, [month, months, staffWages, bonusRates, bookings, fixedCosts, zoho]);

  const shown = snapshot ? snapshot.snapshot : live;
  const isFrozen = !!snapshot;

  // The formal figures above only recognise revenue once a job's actually
  // been collected — same "completed" jobs the rest of Profitability uses —
  // so an in-progress month necessarily looks thin until it closes. This is
  // the same "potential vs actually landed" split the Forecast tab already
  // shows for the current month, just reused here so it reads alongside the
  // formal P&L instead of only living on a separate tab.
  //
  // "Booked in" is everything with a drop-off date in the month (for
  // context, same as the Forecast tab's own gauge). The forecast itself is
  // built the other way round — by expected FINISH date (drop-off + days-1,
  // or the real completedAt once a job's actually done), same math as the
  // Forecast tab's "due to finish" car count — so a car dropped off right at
  // month end with a multi-day job forecasts into the month it finishes in,
  // not the one it arrived in. Every job finishing this month is in exactly
  // one of three states, so the forecast is just those three added up:
  // already invoiced, sat in the workshop being worked on, or not arrived
  // yet but scheduled to finish by then.
  const monthEstimate = useMemo(() => {
    const bookedRows = bookings.filter((b) => b.date && b.date.slice(0, 7) === month);
    const bookedValue = bookedRows.reduce((sum, b) => sum + revenueOf(b), 0);

    const finishingRows = bookings.filter((b) => {
      const finishDate = b.completed && b.completedAt
        ? new Date(b.completedAt).toISOString().slice(0, 10)
        : (b.date ? lastWorkingDay(b.date, b.days) : null);
      return finishDate && finishDate.slice(0, 7) === month;
    });
    const invoicedValue = finishingRows.reduce((sum, b) => sum + (b.zohoInvoiceId ? revenueOf(b) : 0), 0);
    const inWorkshopValue = finishingRows.reduce((sum, b) => sum + (!b.zohoInvoiceId && b.arrived ? (b.jobValue || 0) : 0), 0);
    const dueToCompleteValue = finishingRows.reduce((sum, b) => sum + (!b.zohoInvoiceId && !b.arrived ? (b.jobValue || 0) : 0), 0);
    return { bookedValue, invoicedValue, inWorkshopValue, dueToCompleteValue, forecastValue: invoicedValue + inWorkshopValue + dueToCompleteValue };
  }, [bookings, month]);

  const doFreeze = () => {
    if (snapshot && !confirm(`${monthLabel} was already frozen on ${new Date(snapshot.frozenAt).toLocaleString("en-GB")}. Re-freeze with today's live figures?`)) return;
    freezePLSnapshot(month, live);
  };
  const doUnfreeze = () => {
    if (!snapshot) return;
    if (!confirm(`Unfreeze ${monthLabel}? This deletes the saved snapshot — the section goes back to showing live, still-moving figures.`)) return;
    unfreezePLSnapshot(snapshot.id);
  };

  const frozenMonths = [...plSnapshots].sort((a, b) => b.month.localeCompare(a.month));
  const line = (label, value, opts = {}) => (
    <div title={opts.hint} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontWeight: opts.bold ? 700 : 400, borderTop: opts.rule ? "1px solid var(--line)" : undefined, marginTop: opts.rule ? 6 : 0, paddingTop: opts.rule ? 10 : 5 }}>
      <span style={{ color: opts.bold ? undefined : "var(--muted)", textDecoration: opts.hint ? "underline dotted" : undefined, textDecorationColor: "var(--muted)" }}>{label}</span>
      <span className="wh-mono" style={{ color: opts.color }}>{opts.negative && value > 0 ? "−" : ""}£{value.toFixed(2)}</span>
    </div>
  );

  return (
    <div className="wb-panel" style={{ borderColor: isFrozen ? "var(--green)" : undefined }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 4 }}>
        <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}>
          <FileText size={16} color="var(--amber)" /> Profit & Loss — {monthLabel}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input type="month" className="wb-input" style={{ maxWidth: 160 }} value={month} onChange={(e) => setMonth(e.target.value)} />
          {isFrozen ? (
            <button className="wb-btn-ghost" onClick={doUnfreeze} style={{ color: "var(--red)" }} title="Delete the saved snapshot and go back to live figures"><Lock size={13} /> Unfreeze</button>
          ) : (
            <button className="wb-btn" onClick={doFreeze} disabled={month >= ZOHO_FROM && !zoho} title="Save this month's figures permanently"><Lock size={13} /> Freeze month</button>
          )}
        </div>
      </div>
      <div style={{ fontSize: 11, color: isFrozen ? "var(--green)" : "var(--muted)", marginBottom: 14 }}>
        {isFrozen
          ? `Frozen on ${new Date(snapshot.frozenAt).toLocaleString("en-GB")} — showing the saved figures from then, not live data.`
          : "Live figures for this month — not frozen yet, so these will keep moving as bookings/wages/costs change."}
      </div>

      {!isFrozen && (
        <div style={{ background: "var(--panel2)", border: "1px solid var(--line)", borderRadius: 8, padding: "12px 14px", marginBottom: 16, fontSize: 13, lineHeight: 1.7 }}>
          In <strong>{monthLabel}</strong> you have potentially <strong className="wh-mono">£{monthEstimate.bookedValue.toFixed(0)}</strong> booked in the month,{" "}
          <strong className="wh-mono">£{monthEstimate.invoicedValue.toFixed(0)}</strong> invoiced,{" "}
          <strong className="wh-mono">£{monthEstimate.inWorkshopValue.toFixed(0)}</strong> currently in the workshop
          {monthEstimate.dueToCompleteValue > 0 && <> and <strong className="wh-mono">£{monthEstimate.dueToCompleteValue.toFixed(0)}</strong> due to finish based on schedule</>} —
          therefore current forecast is <strong className="wh-mono" style={{ color: "var(--amber2)" }}>£{monthEstimate.forecastValue.toFixed(0)}</strong>.
          <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 6 }}>
            Forecast = invoiced + in the workshop + due to finish by their scheduled finish date — every job expected to finish this month, whichever stage it's at. Booked-in above is everything on the books by drop-off date instead, just for context.
          </div>
        </div>
      )}

      {!isFrozen && month >= ZOHO_FROM && (
        <div style={{ fontSize: 12, marginBottom: 10, color: shown.fromZoho ? "var(--green)" : "var(--amber2)" }}>
          {shown.fromZoho
            ? `Costs read from Zoho Books at ${new Date(shown.zohoReadAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. Zoho's sales for the month are £${(shown.zohoSales || 0).toFixed(2)} ex VAT, against £${(shown.revenue - shown.vat).toFixed(2)} for the jobs here.`
            : !zoho ? "Reading costs from Zoho…"
            : zoho.error ? `${zoho.error}. Showing Workshop Hub estimates.`
            : "Zoho costs are not connected yet. Showing Workshop Hub estimates."}
        </div>
      )}

      {line("Revenue (quoted)", shown.revenue, { hint: "Only jobs already collected this month, at their quoted price — an in-progress month looks thin here until it closes. See the summary above for everything currently booked in." })}
      {line("VAT", shown.vat, { negative: true })}
      {line(shown.fromZoho ? "Parts & stock (Zoho)" : "Parts cost", shown.partsCost, { negative: true })}
      {line("Gross profit", shown.grossProfit, { bold: true, rule: true })}
      {shown.fromZoho
        ? (shown.zohoLines || []).map((a) => <React.Fragment key={a.name}>{line(`${a.name} (Zoho)`, Math.abs(a.total), { negative: a.total > 0 })}</React.Fragment>)
        : <>
            {line("Transport cost", shown.transportCost, { negative: true })}
            {line("Extra costs", shown.extraCostsTotal, { negative: true })}
          </>}
      {line(month >= PAY_COST_FROM ? "Staff wages (gross + employer NI & pension)" : "Staff wages (basic)", shown.staffWagesTotal, { negative: true })}
      {line(shown.fromZoho ? "Fixed costs not yet in Zoho (estimates)" : "Fixed costs", shown.fixedCostsTotal, { negative: true })}
      {line("Net profit", shown.netProfit, { bold: true, rule: true, color: shown.netProfit >= 0 ? "var(--green)" : "var(--red)" })}

      <div style={{ marginTop: 14, padding: "10px 12px", background: "var(--panel2)", borderRadius: 6 }}>
        <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>Staff bonus &amp; weekend days — shown only, not counted above</div>
        {(shown.extrasRows || []).map((r, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5, padding: "3px 0" }}>
            <span>{r.name} <span style={{ color: "var(--muted)" }}>— weekend £{r.weekend.toFixed(2)} ({r.weekendFullDays} full, {r.weekendHalfDays} half) · bonus £{r.bonus.toFixed(2)}</span></span>
            <span className="wh-mono">£{(r.weekend + r.bonus).toFixed(2)}</span>
          </div>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 700, paddingTop: 6, marginTop: 4, borderTop: "1px solid var(--line)" }}>
          <span>Total (bonus pot £{(shown.bonusPotTotal || 0).toFixed(2)} + weekend £{(shown.weekendTotal || 0).toFixed(2)})</span>
          <span className="wh-mono">£{(shown.extrasTotal || 0).toFixed(2)}</span>
        </div>
      </div>

      <button className="wb-btn-ghost" style={{ marginTop: 14 }} onClick={() => setShowDetail((v) => !v)}>
        <ChevronDown size={13} style={{ transform: showDetail ? "rotate(180deg)" : "none" }} /> {showDetail ? "Hide" : "Show"} detail
      </button>
      {showDetail && (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--line)", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 20 }}>
          <div>
            <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>{month >= PAY_COST_FROM ? "Cost of each person" : "Basic wages"}</div>
            {shown.staffWagesRows.length === 0 && <div style={{ fontSize: 12, color: "var(--muted)" }}>Nobody on this month's list.</div>}
            {shown.staffWagesRows.map((w, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "3px 0" }}>
                <span>{w.name}</span><span className="wh-mono">£{w.total.toFixed(2)}</span>
              </div>
            ))}
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>Fixed costs</div>
            {shown.fixedCostsRows.length === 0 && <div style={{ fontSize: 12, color: "var(--muted)" }}>None set up.</div>}
            {shown.fixedCostsRows.map((f, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "3px 0" }}>
                <span>{f.name}</span><span className="wh-mono">£{f.amount.toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {frozenMonths.length > 0 && (
        <div style={{ marginTop: 16, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
          <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 8 }}>Frozen months</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {frozenMonths.map((s) => (
              <button
                key={s.id}
                className={s.month === month ? "wb-btn" : "wb-btn-ghost"}
                style={{ padding: "6px 12px", minHeight: 32, fontSize: 12 }}
                onClick={() => setMonth(s.month)}
              >
                {new Date(`${s.month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// One collapsible row for a part — pulled out of StockTab because a part
// with job types in more than one brand now renders once per brand section
// it belongs to (per the "show it under every brand that uses it" choice),
// so this markup needs to be instantiable more than once per part.
function StockPartRow({ r, open, onToggle, pendingByPart, deliveredByPart, amendDeliveredOrder, daysAgo, renamePart, setHistoryPart, updatePartField, orderAmounts, setOrderAmounts, orderStock, receiveAmounts, setReceiveAmounts, receiveStock, deliverStock, cancelOrder, amendOrder, deletePartClick, addAuditLog }) {
  const [editingBatchId, setEditingBatchId] = useState(null);
  const [editDraft, setEditDraft] = useState({});
  const [editingDeliveredId, setEditingDeliveredId] = useState(null);
  const [showAllDelivered, setShowAllDelivered] = useState(false);
  const [setStockTo, setSetStockTo] = useState("");
  const startEdit = (b) => { setEditingBatchId(b.id); setEditDraft({ qty: b.qtyOrdered, price: b.price, supplier: b.supplier || "" }); };
  const saveEdit = (b) => {
    const qty = parseFloat(editDraft.qty), price = parseFloat(editDraft.price);
    if (!qty || qty <= 0 || !price || price < 0) return;
    const reason = promptReason(`Why is the order for ${r.name} (${b.qtyOrdered} @ £${b.price.toFixed(2)}) being changed?`);
    if (reason === null) return;
    const changes = [];
    if (qty !== b.qtyOrdered) changes.push(`qty ${b.qtyOrdered}→${qty}`);
    if (price !== b.price) changes.push(`price £${b.price.toFixed(2)}→£${price.toFixed(2)}`);
    const supplier = editDraft.supplier.trim();
    if (supplier !== (b.supplier || "")) changes.push(`supplier ${b.supplier || "—"}→${supplier || "—"}`);
    amendOrder(b.id, { qty, price, supplier });
    if (changes.length > 0) addAuditLog(`Order amended: ${r.name} (${changes.join(", ")})`, reason);
    setEditingBatchId(null);
  };
  const saveDeliveredEdit = (b) => {
    const qty = parseFloat(editDraft.qty), price = parseFloat(editDraft.price);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) return;
    const supplier = editDraft.supplier.trim();
    const changes = [];
    if (qty !== b.qtyOrdered) changes.push(`qty received ${b.qtyOrdered}→${qty}`);
    if (price !== b.price) changes.push(`price £${b.price.toFixed(2)}→£${price.toFixed(2)}`);
    if (supplier !== (b.supplier || "")) changes.push(`supplier ${b.supplier || "—"}→${supplier || "—"}`);
    if (changes.length === 0) { setEditingDeliveredId(null); return; }
    const reason = promptReason(`Why is the delivered order for ${r.name} (${b.qtyOrdered} @ £${b.price.toFixed(2)}) being corrected?`);
    if (reason === null) return;
    amendDeliveredOrder(b.id, { qty, price, supplier });
    addAuditLog(`Delivered order corrected: ${r.name} (${changes.join(", ")})`, reason);
    setEditingDeliveredId(null);
  };
  return (
    <React.Fragment>
      <tr style={{ cursor: "pointer" }} onClick={() => onToggle(r.id)}>
        <td style={{ width: 20 }}><ChevronDown size={14} style={{ transform: open ? "rotate(0deg)" : "rotate(-90deg)", transition: "transform 0.1s" }} /></td>
        <td style={{ fontWeight: 600 }}>
          {r.name} <span style={{ color: "var(--muted)", fontWeight: 400 }}>({r.unit})</span>
          <button onClick={(e) => { e.stopPropagation(); renamePart(r); }} title="Rename part" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", marginLeft: 6, verticalAlign: "middle" }}><PenLine size={12} /></button>
          <a
            href={`https://octanedistribution.com/search.cfm?q=${encodeURIComponent(r.partNumber || r.name)}`}
            target="_blank" rel="noreferrer" title="Search on Octane Distribution"
            onClick={(e) => e.stopPropagation()}
            style={{ color: "var(--muted)", marginLeft: 6, verticalAlign: "middle", display: "inline-flex" }}
          >
            <Truck size={12} />
          </a>
        </td>
        <td className="wh-mono">
          {r.committed > 0 ? (
            <div style={{ fontSize: 12, lineHeight: 1.6, whiteSpace: "nowrap" }}>
              <div>Stock: {r.stock}</div>
              {r.onOrder > 0 && <div>On order: {r.onOrder}</div>}
              <div>Booked: {r.committed}</div>
              <div style={{ fontWeight: 700, color: r.availableAfterUpcoming < 0 ? "var(--red)" : "inherit" }}>
                {r.availableAfterUpcoming < 0 && <AlertTriangle size={10} style={{ display: "inline", marginRight: 2 }} />}
                Remaining: {r.availableAfterUpcoming}
              </div>
              {r.availableAfterUpcoming < 0 && (r.shortBookings || []).length > 0 && (
                <div style={{ fontWeight: 400, color: "var(--red)", whiteSpace: "normal", maxWidth: 200 }}>
                  Short for: {r.shortBookings.map((sb) => `${sb.reg || "no reg"} (${fmtDate(sb.date).replace(/^\w+ /, "")})`).join(", ")}
                </div>
              )}
            </div>
          ) : r.stock}
        </td>
        <td className="wh-mono">{r.weekly ? r.weekly.toFixed(1) : "0.0"}</td>
        <td className="wh-mono">{r.weeksLeft === Infinity ? "—" : r.weeksLeft.toFixed(1)}</td>
        <td>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span className="wh-mono">£{(r.costPrice ?? 0).toFixed(2)}</span>
            <button onClick={(e) => { e.stopPropagation(); setHistoryPart(r); }} title="Price history" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><History size={14} /></button>
          </div>
        </td>
        <td>
          {!r.needsOrder ? (
            <span className="wb-badge-ok"><Check size={10} style={{ display: "inline", marginRight: 3 }} />OK</span>
          ) : r.onOrder > 0 ? (
            <span className="wb-badge-pending"><Truck size={10} style={{ display: "inline", marginRight: 3 }} />Ordered — not arrived</span>
          ) : (
            <span className="wb-badge-low"><AlertTriangle size={10} style={{ display: "inline", marginRight: 3 }} />Reorder</span>
          )}
        </td>
      </tr>
      {open && (
        <tr>
          <td></td>
          <td colSpan={6}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 20, padding: "10px 0" }}>
              <div>
                <div className="jc-label" style={{ marginBottom: 4 }}>Part no.</div>
                <input
                  type="text" className="wb-input" style={{ width: 110 }} placeholder="e.g. LR073816" value={r.partNumber || ""}
                  onChange={(e) => updatePartField(r.id, { partNumber: e.target.value })}
                />
              </div>
              <div>
                <div className="jc-label" style={{ marginBottom: 4 }}>On order / due in</div>
                {(pendingByPart[r.id] || []).length === 0 ? (
                  <span style={{ color: "var(--muted)" }}>—</span>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {pendingByPart[r.id].map((b) => {
                      if (editingBatchId === b.id) {
                        return (
                          <div key={b.id} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, flexWrap: "wrap" }}>
                            <input type="number" className="wb-input" style={{ width: 55 }} value={editDraft.qty} onChange={(e) => setEditDraft((prev) => ({ ...prev, qty: e.target.value }))} />
                            <input type="number" step="0.01" className="wb-input" style={{ width: 70 }} value={editDraft.price} onChange={(e) => setEditDraft((prev) => ({ ...prev, price: e.target.value }))} />
                            <input type="text" className="wb-input" style={{ width: 100 }} placeholder="Supplier" value={editDraft.supplier} onChange={(e) => setEditDraft((prev) => ({ ...prev, supplier: e.target.value }))} />
                            <button className="wb-btn-ghost" style={{ padding: "4px 8px", minHeight: 26, fontSize: 11, whiteSpace: "nowrap" }} onClick={() => saveEdit(b)}>Save</button>
                            <button className="wb-btn-ghost" style={{ padding: "4px 8px", minHeight: 26, fontSize: 11, whiteSpace: "nowrap" }} onClick={() => setEditingBatchId(null)}>Cancel</button>
                          </div>
                        );
                      }
                      return (
                        <div key={b.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, flexWrap: "wrap" }}>
                          <span className="wh-mono">{b.qtyOrdered} @ £{b.price.toFixed(2)}</span>
                          {b.supplier && <span style={{ color: "var(--muted)" }}>from {b.supplier}</span>}
                          <span style={{ color: "var(--muted)" }}>({daysAgo(b.orderedAt)}d ago)</span>
                          {b.dueDate && (
                            <span style={{ color: "var(--muted)" }}>
                              due {fmtDate(b.dueDate)}
                            </span>
                          )}
                          <button className="wb-btn-ghost" style={{ padding: "4px 8px", minHeight: 26, fontSize: 11, whiteSpace: "nowrap" }} onClick={() => deliverStock(b.id)}>
                            <Truck size={11} style={{ display: "inline", marginRight: 3 }} />Delivered
                          </button>
                          <button className="wb-btn-ghost" style={{ padding: "4px 8px", minHeight: 26, fontSize: 11, whiteSpace: "nowrap" }} onClick={() => startEdit(b)}>
                            <PenLine size={11} style={{ display: "inline", marginRight: 3 }} />Amend
                          </button>
                          <button
                            className="wb-btn-ghost" style={{ padding: "4px 8px", minHeight: 26, fontSize: 11, whiteSpace: "nowrap", color: "var(--red)" }}
                            onClick={() => {
                              if (!confirm(`Cancel this order for ${b.qtyOrdered} @ £${b.price.toFixed(2)}${b.supplier ? ` from ${b.supplier}` : ""}? Use this when a supplier can't fulfil it after all.`)) return;
                              const reason = promptReason(`Why is this order for ${r.name} being cancelled?`);
                              if (reason === null) return;
                              cancelOrder(b.id);
                              addAuditLog(`Order cancelled: ${r.name} (${b.qtyOrdered} @ £${b.price.toFixed(2)}${b.supplier ? ` from ${b.supplier}` : ""})`, reason);
                            }}
                          >
                            <X size={11} style={{ display: "inline", marginRight: 3 }} />Cancel
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <div>
                <div className="jc-label" style={{ marginBottom: 4 }}>Received orders (correct)</div>
                {(deliveredByPart?.[r.id] || []).length === 0 ? (
                  <span style={{ color: "var(--muted)" }}>—</span>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {(deliveredByPart[r.id] || []).slice(0, showAllDelivered ? 100 : 5).map((b) => {
                      if (editingDeliveredId === b.id) {
                        return (
                          <div key={b.id} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, flexWrap: "wrap" }}>
                            <input type="number" step="any" className="wb-input" style={{ width: 60 }} title="Quantity received" value={editDraft.qty} onChange={(e) => setEditDraft((prev) => ({ ...prev, qty: e.target.value }))} />
                            <input type="number" step="0.01" className="wb-input" style={{ width: 70 }} title="Price each" value={editDraft.price} onChange={(e) => setEditDraft((prev) => ({ ...prev, price: e.target.value }))} />
                            <input type="text" className="wb-input" style={{ width: 100 }} placeholder="Supplier" value={editDraft.supplier} onChange={(e) => setEditDraft((prev) => ({ ...prev, supplier: e.target.value }))} />
                            <button className="wb-btn-ghost" style={{ padding: "4px 8px", minHeight: 26, fontSize: 11 }} onClick={() => saveDeliveredEdit(b)}>Save</button>
                            <button className="wb-btn-ghost" style={{ padding: "4px 8px", minHeight: 26, fontSize: 11 }} onClick={() => setEditingDeliveredId(null)}>Cancel</button>
                          </div>
                        );
                      }
                      return (
                        <div key={b.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, flexWrap: "wrap" }}>
                          <span className="wh-mono">{b.qtyOrdered} @ £{b.price.toFixed(2)}</span>
                          {b.supplier && <span style={{ color: "var(--muted)" }}>from {b.supplier}</span>}
                          <span style={{ color: "var(--muted)" }}>in {b.deliveredAt ? fmtDate(b.deliveredAt.slice(0, 10)) : "—"}</span>
                          <span style={{ color: b.qtyRemaining > 0 ? "var(--green)" : "var(--muted)" }}>{b.qtyRemaining} left</span>
                          <button className="wb-btn-ghost" style={{ padding: "4px 8px", minHeight: 26, fontSize: 11, whiteSpace: "nowrap" }} onClick={() => { setEditingDeliveredId(b.id); setEditDraft({ qty: b.qtyOrdered, price: b.price, supplier: b.supplier || "" }); }}>
                            <PenLine size={11} style={{ display: "inline", marginRight: 3 }} />Amend
                          </button>
                          <button
                            className="wb-btn-ghost" style={{ padding: "4px 8px", minHeight: 26, fontSize: 11, whiteSpace: "nowrap", color: "var(--red)" }}
                            onClick={() => {
                              if (!confirm(`Remove this delivery of ${b.qtyOrdered} @ £${b.price.toFixed(2)}${b.supplier ? ` from ${b.supplier}` : ""}?\n\nUse this if it was marked delivered by mistake or never actually arrived. The ${b.qtyRemaining} still left comes off stock. It can't be undone.`)) return;
                              const reason = promptReason(`Why is this delivery of ${r.name} being removed?`);
                              if (reason === null) return;
                              cancelOrder(b.id);
                              addAuditLog(`Delivery removed: ${r.name} (${b.qtyOrdered} @ £${b.price.toFixed(2)}${b.supplier ? ` from ${b.supplier}` : ""}, ${b.qtyRemaining} left)`, reason);
                            }}
                          ><X size={11} style={{ display: "inline", marginRight: 3 }} />Remove</button>
                        </div>
                      );
                    })}
                    {(deliveredByPart[r.id] || []).length > 5 && (
                      <button className="wb-btn-ghost" style={{ padding: "2px 8px", minHeight: 24, fontSize: 11, alignSelf: "flex-start" }} onClick={() => setShowAllDelivered((v) => !v)}>
                        {showAllDelivered ? "Show fewer" : `Show all ${(deliveredByPart[r.id] || []).length}`}
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div>
                <div className="jc-label" style={{ marginBottom: 4 }}>Order stock</div>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  <input type="number" className="wb-input" style={{ width: 55 }} placeholder="qty" value={orderAmounts[r.id]?.qty || ""} onChange={(e) => setOrderAmounts((prev) => ({ ...prev, [r.id]: { ...prev[r.id], qty: e.target.value } }))} />
                  <input type="number" step="0.01" className="wb-input" style={{ width: 70 }} placeholder="£ price" value={orderAmounts[r.id]?.price || ""} onChange={(e) => setOrderAmounts((prev) => ({ ...prev, [r.id]: { ...prev[r.id], price: e.target.value } }))} />
                  <input type="text" className="wb-input" style={{ width: 100 }} placeholder="Ordered from" value={orderAmounts[r.id]?.supplier || ""} onChange={(e) => setOrderAmounts((prev) => ({ ...prev, [r.id]: { ...prev[r.id], supplier: e.target.value } }))} />
                  <input type="date" className="wb-input" style={{ width: 130 }} title="Due date" value={orderAmounts[r.id]?.dueDate || ""} onChange={(e) => setOrderAmounts((prev) => ({ ...prev, [r.id]: { ...prev[r.id], dueDate: e.target.value } }))} />
                  <button
                    className="wb-btn-ghost" style={{ padding: "8px 10px", minHeight: 36, whiteSpace: "nowrap" }}
                    onClick={() => {
                      const qty = parseFloat(orderAmounts[r.id]?.qty), price = parseFloat(orderAmounts[r.id]?.price);
                      if (!qty || qty <= 0 || !price || price < 0) return;
                      orderStock(r.id, qty, price, orderAmounts[r.id]?.dueDate || null, orderAmounts[r.id]?.supplier?.trim() || null);
                      setOrderAmounts((prev) => ({ ...prev, [r.id]: { qty: "", price: "", dueDate: "", supplier: "" } }));
                    }}
                  >Order</button>
                </div>
              </div>
              <div>
                <div className="jc-label" style={{ marginBottom: 4 }}>Correct</div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input type="number" className="wb-input" style={{ width: 60 }} placeholder="qty" value={receiveAmounts[r.id] || ""} onChange={(e) => setReceiveAmounts((prev) => ({ ...prev, [r.id]: e.target.value }))} />
                  <button
                    className="wb-btn-ghost" style={{ padding: "8px 10px", minHeight: 36, whiteSpace: "nowrap" }}
                    onClick={() => {
                      const qty = parseFloat(receiveAmounts[r.id]); if (!qty || qty <= 0) return;
                      const reason = promptReason(`Why are you adding ${qty} ${r.unit} of ${r.name} to stock?`);
                      if (reason === null) return;
                      receiveStock(r.id, qty);
                      addAuditLog(`Stock correction: ${r.name} +${qty}`, reason);
                      setReceiveAmounts((prev) => ({ ...prev, [r.id]: "" }));
                    }}
                  >Add</button>
                  <button
                    className="wb-btn-ghost" style={{ padding: "8px 10px", minHeight: 36, whiteSpace: "nowrap" }}
                    onClick={() => {
                      const qty = parseFloat(receiveAmounts[r.id]); if (!qty || qty <= 0) return;
                      const reason = promptReason(`Why are you removing ${qty} ${r.unit} of ${r.name} from stock?`);
                      if (reason === null) return;
                      receiveStock(r.id, -qty);
                      addAuditLog(`Stock correction: ${r.name} -${qty}`, reason);
                      setReceiveAmounts((prev) => ({ ...prev, [r.id]: "" }));
                    }}
                  >Remove</button>
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
                  <input type="number" min="0" step="any" className="wb-input" style={{ width: 60 }} placeholder="true" value={setStockTo} onChange={(e) => setSetStockTo(e.target.value)} />
                  <button
                    className="wb-btn-ghost" style={{ padding: "8px 10px", minHeight: 36, whiteSpace: "nowrap" }}
                    onClick={() => {
                      const target = parseFloat(setStockTo); if (!Number.isFinite(target) || target < 0) return;
                      const diff = +(target - r.stock).toFixed(2);
                      if (diff === 0) { setSetStockTo(""); return; }
                      const reason = promptReason(`Why are you setting ${r.name} to ${target} ${r.unit} (system shows ${r.stock})?`);
                      if (reason === null) return;
                      receiveStock(r.id, diff);
                      addAuditLog(`Stock set: ${r.name} ${r.stock} → ${target} (${diff > 0 ? "+" : ""}${diff})`, reason);
                      setSetStockTo("");
                    }}
                  >Set stock to this</button>
                </div>
              </div>
              <div>
                <div className="jc-label" style={{ marginBottom: 4 }}>&nbsp;</div>
                <button onClick={() => setHistoryPart(r)} className="wb-btn-ghost" style={{ padding: "8px 10px", minHeight: 36, whiteSpace: "nowrap" }}><History size={14} style={{ display: "inline", marginRight: 4 }} />Price history</button>
              </div>
              <div>
                <div className="jc-label" style={{ marginBottom: 4 }}>&nbsp;</div>
                <button onClick={() => deletePartClick(r)} title="Delete part" className="wb-btn-ghost" style={{ padding: "8px 10px", minHeight: 36, color: "var(--red)" }}><X size={14} style={{ display: "inline", marginRight: 4 }} />Delete part</button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </React.Fragment>
  );
}

const STOCK_UNASSIGNED = "__unassigned__";

// Groups a set of part ids by brand — a part appears under every brand
// whose job type(s) use it (a generic oil filter used on both a Ford and a
// Nissan job appears in both sections), and anything not tied to a branded
// job type (or not on any recipe at all) falls into "Unassigned / other" so
// it's never invisible while brands are still being set up. Shared by Stock
// & Reorder and Suppliers so both tabs group parts identically.
function computeBrandSections(brands, jobTypes, allPartIds) {
  const partIdsByBrand = {};
  const usedPartIds = new Set();
  jobTypes.forEach((jt) => {
    const key = jt.brandId || STOCK_UNASSIGNED;
    jt.bom.forEach((l) => {
      usedPartIds.add(l.partId);
      (partIdsByBrand[key] || (partIdsByBrand[key] = new Set())).add(l.partId);
    });
  });
  const unassigned = new Set(partIdsByBrand[STOCK_UNASSIGNED] || []);
  allPartIds.forEach((id) => { if (!usedPartIds.has(id)) unassigned.add(id); });
  const list = brands.map((b) => ({ id: b.id, name: b.name, partIds: partIdsByBrand[b.id] || new Set() }));
  list.push({ id: STOCK_UNASSIGNED, name: "Unassigned / other", partIds: unassigned });
  return list;
}

// A small inline-editable text cell — click in, type a correction, tab or
// click away to save. Used for supplier names so a purchase can be relabelled
// once the real supplier is known, without a separate edit modal.
function EditableSupplierCell({ value, onSave }) {
  const [draft, setDraft] = useState(value || "");
  useEffect(() => { setDraft(value || ""); }, [value]);
  const commit = () => { if (draft.trim() !== (value || "")) onSave(draft.trim()); };
  return (
    <input
      className="wb-input" style={{ minWidth: 110, fontSize: 12, padding: "6px 8px" }}
      value={draft} placeholder="—"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
    />
  );
}

// Every recorded purchase, part first — pulled straight from price
// history rather than a new table, since every delivered stock order
// already logs itself there (deliverStock, above) alongside anything
// manually logged via the Price history modal, so this is already the
// complete, de-duplicated purchase record with no separate log to keep.
// Parts still on order (not yet delivered) are folded in too, shown in
// amber, so "who did we order this from" is answered even before it arrives.
function SuppliersTab({ priceHistory, parts, brands, jobTypes, stockBatches, updatePriceHistorySupplier, updateStockBatchSupplier }) {
  const [search, setSearch] = useState("");
  const [expandedBrands, setExpandedBrands] = useState(() => new Set());
  const toggleBrand = (id) => setExpandedBrands((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  const partsIndex = useMemo(() => Object.fromEntries(parts.map((p) => [p.id, p])), [parts]);

  // Delivered purchases plus anything still on order — on-order rows carry
  // `onOrder: true` so they render in amber, since that stock isn't actually
  // here yet even though it's already committed to a supplier and a price.
  const rows = useMemo(() => {
    const delivered = priceHistory.map((h) => ({
      id: h.id, kind: "history", partId: h.partId, supplier: h.supplier, qty: h.qty, price: h.price, date: h.recordedAt, onOrder: false,
    }));
    const onOrder = stockBatches.filter((b) => b.status === "ordered").map((b) => ({
      id: b.id, kind: "batch", partId: b.partId, supplier: b.supplier, qty: b.qtyOrdered, price: b.price, date: b.orderedAt, onOrder: true,
    }));
    return [...delivered, ...onOrder]
      .map((r) => ({ ...r, part: partsIndex[r.partId] }))
      .filter((r) => r.part)
      .sort((a, b) => {
        if (a.part.name !== b.part.name) return a.part.name < b.part.name ? -1 : 1;
        return a.date < b.date ? 1 : -1;
      });
  }, [priceHistory, stockBatches, partsIndex]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.part.name.toLowerCase().includes(q) || (r.supplier || "").toLowerCase().includes(q));
  }, [rows, search]);

  // Grouped by brand (same grouping as Stock & Reorder) so a specific make's
  // suppliers are easy to find, rather than one long list across every part —
  // within a brand, parts stay in the existing alphabetical-then-newest-first order.
  const sections = useMemo(() => {
    const sectionDefs = computeBrandSections(brands, jobTypes, parts.map((p) => p.id));
    return sectionDefs
      .map((section) => ({ ...section, rows: filtered.filter((r) => section.partIds.has(r.partId)) }))
      .filter((section) => section.rows.length > 0);
  }, [brands, jobTypes, parts, filtered]);

  const saveSupplier = (r, value) => {
    if (r.kind === "history") updatePriceHistorySupplier(r.id, value || null);
    else updateStockBatchSupplier(r.id, value || null);
  };

  return (
    <div className="wb-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}><Truck size={16} color="var(--amber)" /> Suppliers</div>
        <input className="wb-input" style={{ maxWidth: 240 }} placeholder="Search part or supplier…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {sections.map((section) => {
          const open = expandedBrands.has(section.id);
          return (
            <div key={section.id} className="wb-panel" style={{ padding: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }} onClick={() => toggleBrand(section.id)}>
                <ChevronDown size={14} style={{ transform: open ? "rotate(0deg)" : "rotate(-90deg)", transition: "transform 0.1s", color: "var(--muted)" }} />
                <div style={{ fontWeight: 700, fontSize: 14 }}>{section.name}</div>
                <span style={{ fontSize: 11, color: "var(--muted)" }}>({section.rows.length})</span>
              </div>
              {open && (
                <div style={{ overflowX: "auto", marginTop: 10 }}>
                  <table className="wb-table">
                    <thead><tr><th>Part</th><th>Supplier</th><th>Qty</th><th>Price</th><th>Date</th><th></th></tr></thead>
                    <tbody>
                      {section.rows.map((r) => (
                        <tr key={`${r.kind}-${r.id}`}>
                          <td style={{ fontWeight: 600 }}>{r.part.name}</td>
                          <td><EditableSupplierCell value={r.supplier} onSave={(v) => saveSupplier(r, v)} /></td>
                          <td className="wh-mono" style={r.onOrder ? { color: "var(--amber2)" } : undefined}>{r.qty ?? "—"}</td>
                          <td className="wh-mono" style={r.onOrder ? { color: "var(--amber2)" } : undefined}>£{r.price.toFixed(2)}</td>
                          <td className="wh-mono" style={r.onOrder ? { color: "var(--amber2)" } : undefined}>{new Date(r.date).toLocaleDateString("en-GB")}</td>
                          <td>{r.onOrder && <span className="wb-chip" style={{ display: "inline-block" }}>On order</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
        {sections.length === 0 && (
          <div style={{ textAlign: "center", color: "var(--muted)", fontSize: 13, padding: "30px 0" }}>No purchases recorded yet.</div>
        )}
      </div>
    </div>
  );
}

function StockTab({ bookings, stockRows, jobTypes, receiveStock, updatePartField, removePart, stockBatches, orderStock, deliverStock, cancelOrder, amendOrder, amendDeliveredOrder, priceHistory, recordPrice, brands, addBrand, removeBrand, renameBrand, addAuditLog, onPrintOutstandingParts }) {
  const [receiveAmounts, setReceiveAmounts] = useState({});
  const [orderAmounts, setOrderAmounts] = useState({}); // { [partId]: { qty, price } }
  const [bulkJobTypeId, setBulkJobTypeId] = useState("");
  const [bulkQty, setBulkQty] = useState(1);
  const [downloadingPartsPdf, setDownloadingPartsPdf] = useState(false);
  const [historyPart, setHistoryPart] = useState(null);
  const [priceCheckOpen, setPriceCheckOpen] = useState(false);
  const [stocktakeOpen, setStocktakeOpen] = useState(false);
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set()); // per-part rows, shared across brand sections
  // Sections start collapsed too, same reasoning as Job Types and the
  // per-part rows above — several brands' worth of parts at once was right
  // back to being a wall of tables.
  const [expandedBrands, setExpandedBrands] = useState(() => new Set());
  const toggle = (id) => setExpanded((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  const toggleBrand = (id) => setExpandedBrands((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  const pendingByPart = useMemo(() => {
    const map = {};
    stockBatches.filter((b) => b.status === "ordered").forEach((b) => { map[b.partId] = map[b.partId] || []; map[b.partId].push(b); });
    return map;
  }, [stockBatches]);
  const daysAgo = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000));
  const renamePart = (r) => { const name = prompt("Rename part:", r.name); if (!name || !name.trim()) return; updatePartField(r.id, { name: name.trim() }); };
  const deletePartClick = (r) => {
    const usedIn = jobTypes.filter((jt) => jt.bom.some((l) => l.partId === r.id)).map((jt) => jt.name);
    const warning = usedIn.length
      ? `"${r.name}" is used in ${usedIn.length} job type${usedIn.length !== 1 ? "s" : ""} (${usedIn.join(", ")}) — deleting it will remove it from those recipes too. `
      : "";
    if (!confirm(`${warning}Delete "${r.name}"?`)) return;
    removePart(r.id);
  };

  const exportPriceHistory = () => {
    const rows = [["Part", "Part number", "Date", "Price", "Qty ordered", "Supplier", "Change vs previous"]];
    stockRows.forEach((r) => {
      const forPart = priceHistory.filter((h) => h.partId === r.id).sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : 1));
      forPart.forEach((h, i) => {
        const delta = i > 0 ? h.price - forPart[i - 1].price : "";
        rows.push([r.name, r.partNumber || "", new Date(h.recordedAt).toLocaleDateString("en-GB"), h.price, h.qty ?? "", h.supplier || "", delta]);
      });
    });
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Price history");
    XLSX.writeFile(workbook, `price-history-${todayISO()}.xlsx`);
  };

  // Downloads a PDF of every part on order but not yet delivered, soonest
  // due first — same list the print button sends to the reception printer,
  // just as a file that can be forwarded to a supplier or a technician.
  const downloadOutstandingPartsPdf = async () => {
    setDownloadingPartsPdf(true);
    try {
      const opRows = outstandingPartsRows(stockBatches, stockRows);
      const res = await fetch("/api/office/outstanding-parts-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: opRows, generatedAt: new Date().toISOString() }),
      });
      if (!res.ok) { alert("Failed to generate the PDF."); return; }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `outstanding-parts-${todayISO()}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert("Failed to generate the PDF — check your connection and try again.");
    }
    setDownloadingPartsPdf(false);
  };

  const sections = useMemo(() => computeBrandSections(brands, jobTypes, stockRows.map((r) => r.id)), [brands, jobTypes, stockRows]);

  const addBrandClick = () => { const name = prompt("New brand name:"); if (!name || !name.trim()) return; addBrand(name.trim()); };
  const renameBrandClick = (section) => { const name = prompt("Rename brand:", section.name); if (!name || !name.trim()) return; renameBrand(section.id, name.trim()); };
  const removeBrandClick = (section) => {
    const taggedJobTypes = jobTypes.filter((jt) => jt.brandId === section.id);
    const warning = taggedJobTypes.length
      ? `${taggedJobTypes.length} job type${taggedJobTypes.length === 1 ? "" : "s"} (${taggedJobTypes.map((jt) => jt.name).join(", ")}) ${taggedJobTypes.length === 1 ? "is" : "are"} tagged "${section.name}" — deleting it will set ${taggedJobTypes.length === 1 ? "that job type" : "those job types"} back to no brand, not delete them. `
      : "";
    if (!confirm(`${warning}Delete brand "${section.name}"?`)) return;
    removeBrand(section.id);
  };

  const deliveredByPart = useMemo(() => {
    const m = {};
    stockBatches.filter((b) => b.status === "delivered").sort((a, b) => ((a.deliveredAt || "") < (b.deliveredAt || "") ? 1 : -1)).forEach((b) => { (m[b.partId] = m[b.partId] || []).push(b); });
    return m;
  }, [stockBatches]);
  const rowProps = { pendingByPart, daysAgo, renamePart, setHistoryPart, updatePartField, orderAmounts, setOrderAmounts, orderStock, receiveAmounts, setReceiveAmounts, receiveStock, deliverStock, cancelOrder, amendOrder, amendDeliveredOrder, deliveredByPart, deletePartClick, addAuditLog };

  // Every part in a job type's recipe arrives together as one order, so
  // receiving them should be one action too — not clicking "Correct" once
  // per part. Reuses receiveStock/addAuditLog exactly like the single-part
  // correction flow below, just looped over the whole BOM with one shared
  // reason.
  const bomJobTypes = useMemo(() => jobTypes.filter((jt) => jt.bom.length > 0).sort((a, b) => a.name.localeCompare(b.name)), [jobTypes]);
  const bulkJobType = jobTypes.find((jt) => jt.id === bulkJobTypeId);
  const addStockByJobType = () => {
    if (!bulkJobType) return;
    const multiplier = Number(bulkQty) || 1;
    const reason = promptReason(`Why are you adding stock for ${multiplier} x ${bulkJobType.name}?`);
    if (reason === null) return;
    bulkJobType.bom.forEach((line) => receiveStock(line.partId, line.qty * multiplier));
    const partSummary = bulkJobType.bom.map((line) => {
      const part = stockRows.find((r) => r.id === line.partId);
      return `${part?.name || line.partId} +${line.qty * multiplier}`;
    }).join(", ");
    addAuditLog(`Stock added by job type: ${bulkJobType.name} x${multiplier} (${partSummary})`, reason);
    setBulkJobTypeId("");
    setBulkQty(1);
  };

  return (
    <div className="wb-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}><Package size={16} color="var(--amber)" /> Stock levels</div>
        <div style={{ fontSize: 11, color: "var(--muted)" }}>Usage from last 28 days · flags when cover &lt; {REORDER_WEEKS} week</div>
        <button className="wb-btn-ghost" onClick={onPrintOutstandingParts} title="Print every part on order, soonest due first"><Printer size={13} /> Print outstanding parts</button>
        <button className="wb-btn-ghost" disabled={downloadingPartsPdf} style={downloadingPartsPdf ? { opacity: 0.5, cursor: "not-allowed" } : {}} onClick={downloadOutstandingPartsPdf} title="Download the same list as a PDF"><Download size={13} /> {downloadingPartsPdf ? "Generating…" : "Download PDF"}</button>
        <button className="wb-btn-ghost" onClick={exportPriceHistory} disabled={priceHistory.length === 0}><FileText size={13} /> Export price history</button>
        <button className="wb-btn-ghost" onClick={() => setPriceCheckOpen(true)}><Search size={13} /> Find cheapest price</button>
        <button className="wb-btn-ghost" onClick={() => setWeeklyOpen(true)} title="Parts needed each week (Mon–Sun) for the jobs starting that week, with a tick sheet to check against the shelves"><Printer size={13} /> Weekly parts list</button>
        <button className="wb-btn" onClick={() => setStocktakeOpen(true)} title="Type in what's physically on the shelf and correct the system in one go"><ListChecks size={13} /> Stocktake</button>
      </div>
      <div className="wb-panel" style={{ padding: 12, marginBottom: 10 }}>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
          <Plus size={14} color="var(--amber)" /> Add stock by job type
        </div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 10 }}>
          Received all the parts for a kit? Add every part in that job type's recipe to stock in one go, instead of one by one.
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <select className="wb-select" style={{ flex: 1, minWidth: 220 }} value={bulkJobTypeId} onChange={(e) => setBulkJobTypeId(e.target.value)}>
            <option value="">Select a job type…</option>
            {bomJobTypes.map((jt) => (
              <option key={jt.id} value={jt.id}>{jt.name} ({jt.bom.length} part{jt.bom.length !== 1 ? "s" : ""})</option>
            ))}
          </select>
          <input className="wb-input" type="number" min="1" step="1" value={bulkQty} onChange={(e) => setBulkQty(e.target.value)} style={{ width: 70 }} title="How many kits/jobs worth" />
          <button className="wb-btn" onClick={addStockByJobType} disabled={!bulkJobType}>Add to stock</button>
        </div>
        {bulkJobType && (
          <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 8 }}>
            Will add: {bulkJobType.bom.map((line) => {
              const part = stockRows.find((r) => r.id === line.partId);
              return `${line.qty * (Number(bulkQty) || 1)} x ${part?.name || line.partId}`;
            }).join(", ")}
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {sections.map((section) => {
          const rows = stockRows.filter((r) => section.partIds.has(r.id));
          const brandOpen = expandedBrands.has(section.id);
          // A red brand name is a quick "something in here needs ordering"
          // signal without having to open every section to check.
          const hasShortage = rows.some((r) => r.needsOrder);
          return (
            <div key={section.id} className="wb-panel" style={{ padding: 12 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }} onClick={() => toggleBrand(section.id)}>
                  <ChevronDown size={14} style={{ transform: brandOpen ? "rotate(0deg)" : "rotate(-90deg)", transition: "transform 0.1s", color: "var(--muted)" }} />
                  <div style={{ fontWeight: 700, fontSize: 14, color: hasShortage ? "var(--red)" : undefined }}>{section.name}</div>
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>({rows.length} part{rows.length === 1 ? "" : "s"})</span>
                </div>
                {section.id !== STOCK_UNASSIGNED && (
                  <div style={{ display: "flex", gap: 4 }}>
                    <button onClick={() => renameBrandClick(section)} title="Rename brand" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><PenLine size={13} /></button>
                    <button onClick={() => removeBrandClick(section)} title="Delete brand" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={14} /></button>
                  </div>
                )}
              </div>
              {brandOpen && (
                rows.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--muted)", padding: "10px 0 2px" }}>
                    No job types tagged with this brand yet — set a job type's brand on the Job Types tab.
                  </div>
                ) : (
                  <div style={{ overflowX: "auto", marginTop: 10 }}>
                    <table className="wb-table">
                      <thead><tr><th></th><th>Part</th><th>Physical stock</th><th>Weekly usage</th><th>Weeks cover</th><th>Cost price</th><th>Status</th></tr></thead>
                      <tbody>
                        {rows.map((r) => (
                          <StockPartRow key={`${section.id}-${r.id}`} r={r} open={expanded.has(r.id)} onToggle={toggle} {...rowProps} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 14 }}>
        <button className="wb-btn" onClick={addBrandClick}><Plus size={13} /> Add brand</button>
      </div>
      {historyPart && (
        <PriceHistoryModal
          part={historyPart}
          history={priceHistory.filter((h) => h.partId === historyPart.id)}
          recordPrice={recordPrice}
          onClose={() => setHistoryPart(null)}
        />
      )}
      {priceCheckOpen && (
        <PartsPriceModal parts={stockRows} onClose={() => setPriceCheckOpen(false)} />
      )}
      {weeklyOpen && (
        <WeeklyPartsModal bookings={bookings} jobTypes={jobTypes} stockRows={stockRows} onClose={() => setWeeklyOpen(false)} />
      )}
      {stocktakeOpen && (
        <StocktakeModal stockRows={stockRows} receiveStock={receiveStock} addAuditLog={addAuditLog} onClose={() => setStocktakeOpen(false)} />
      )}
    </div>
  );
}

// Parts needed for the jobs starting in one Monday-Sunday week, with what's in
// stock against each, a per-job breakdown, and two printouts: the list itself
// and a tick sheet to check against the shelves.
function WeeklyPartsModal({ bookings, jobTypes, stockRows, onClose }) {
  const mondayOf = (iso) => addDaysISO(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));
  const [weekStart, setWeekStart] = useState(() => mondayOf(todayISO()));
  const [printMode, setPrintMode] = useState(null); // null | "list" | "tick" | "filters"
  const weekEnd = addDaysISO(weekStart, 6);
  // Parts ticked as ordered for this week — shared across devices via Supabase.
  const [orderedIds, setOrderedIds] = useState([]);
  useEffect(() => {
    let live = true;
    const load = () => fetchWeeklyPartsOrdered(weekStart).then((ids) => { if (live) setOrderedIds(ids); }).catch(() => { if (live) setOrderedIds([]); });
    load();
    const unsub = subscribeTable("weekly_parts_ordered", load);
    return () => { live = false; unsub(); };
  }, [weekStart]);
  const toggleOrdered = async (partId) => {
    const nowOrdered = !orderedIds.includes(partId);
    setOrderedIds((prev) => (nowOrdered ? [...prev, partId] : prev.filter((x) => x !== partId)));
    try {
      await setWeeklyPartOrdered(weekStart, partId, nowOrdered);
    } catch (e) {
      setOrderedIds((prev) => (nowOrdered ? prev.filter((x) => x !== partId) : [...prev, partId]));
      alert(`Couldn't save that tick — has migration 062 been run in Supabase?\n\n${e.message || e}`);
    }
  };
  const rangeLabel = `${fmtDate(weekStart)} – ${fmtDate(weekEnd)}`;

  useEffect(() => {
    if (!printMode) return;
    const t = setTimeout(() => window.print(), 50);
    const clear = () => setPrintMode(null);
    window.addEventListener("afterprint", clear);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", clear); };
  }, [printMode]);

  const partById = useMemo(() => Object.fromEntries(stockRows.map((r) => [r.id, r])), [stockRows]);
  // Jobs dropped off this week that haven't been done yet — Labour Hours is a
  // time charge, not a part to pick, so it's left off.
  const jobs = useMemo(() => bookings
    .filter((b) => b.date && b.date >= weekStart && b.date <= weekEnd && !b.provisional && !b.workshopCompleted && !b.completed)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((b) => ({
      booking: b,
      jobName: [b.jobTypeId, ...(b.extraJobTypeIds || [])].map((id) => jobTypes.find((j) => j.id === id)?.name).filter(Boolean).join(" + "),
      lines: fullBookingBom(b, jobTypes).filter((l) => !/^(labour hours\b|house charge$)/i.test((partById[l.partId]?.name || "").trim())),
    })), [bookings, weekStart, weekEnd, jobTypes, partById]);

  // One row per registration with the oil filter(s) its job uses.
  const filterRows = useMemo(() => jobs.map(({ booking, lines }) => ({
    booking,
    filters: lines.filter((l) => /oil filter/i.test(partById[l.partId]?.name || "")).map((l) => ({
      qty: l.qty, name: partById[l.partId]?.name || l.partId, partNumber: partById[l.partId]?.partNumber || "",
    })),
  })), [jobs, partById]);

  const totals = useMemo(() => {
    const map = {};
    jobs.forEach(({ booking, lines }) => lines.forEach((l) => {
      const t = (map[l.partId] = map[l.partId] || { partId: l.partId, need: 0, regs: [] });
      t.need += l.qty;
      if (booking.reg && !t.regs.includes(booking.reg)) t.regs.push(booking.reg);
    }));
    return Object.values(map)
      .map((t) => {
        const p = partById[t.partId];
        return { ...t, name: p?.name || t.partId, partNumber: p?.partNumber || "", unit: p?.unit || "", stock: p?.stock ?? 0, onOrder: p?.onOrder ?? 0 };
      })
      .map((t) => ({ ...t, short: Math.max(0, +(t.need - t.stock).toFixed(2)) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [jobs, partById]);

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      {printMode && createPortal(<WeeklyPartsPrintout mode={printMode} rangeLabel={rangeLabel} jobs={jobs} totals={totals} partById={partById} filterRows={filterRows} orderedIds={orderedIds} />, document.body)}
      <div className="wb-modal" style={{ maxWidth: 860 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}><Package size={16} color="var(--amber)" /> Weekly parts list</div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <button className="wb-btn-ghost" onClick={() => setWeekStart(addDaysISO(weekStart, -7))}><ChevronLeft size={14} /></button>
            <div style={{ fontWeight: 700, minWidth: 250, textAlign: "center" }}>{rangeLabel}</div>
            <button className="wb-btn-ghost" onClick={() => setWeekStart(addDaysISO(weekStart, 7))}><ChevronRight size={14} /></button>
            <button className="wb-btn-ghost" onClick={() => setWeekStart(mondayOf(todayISO()))}>This week</button>
            <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
              <button className="wb-btn-ghost" disabled={jobs.length === 0} onClick={() => setPrintMode("filters")}><Printer size={13} /> Print oil filter list</button>
              <button className="wb-btn-ghost" disabled={jobs.length === 0} onClick={() => setPrintMode("list")}><Printer size={13} /> Print parts list</button>
              <button className="wb-btn" disabled={totals.length === 0} onClick={() => setPrintMode("tick")}><Printer size={13} /> Print tick sheet</button>
            </div>
          </div>
          <div style={{ fontSize: 11, color: "var(--muted)" }}>
            Jobs dropped off Monday–Sunday that aren't done yet — {jobs.length} job{jobs.length !== 1 ? "s" : ""}. "In stock" is what the system holds today. Tick Ordered once a part has been ordered — it's saved for this week and shows on the prints.
          </div>
          {jobs.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--muted)", fontSize: 13, padding: "24px 0" }}>No jobs starting this week.</div>
          ) : (
            <div style={{ overflow: "auto", maxHeight: "55vh", display: "flex", flexDirection: "column", gap: 16 }}>
              <table className="wb-table">
                <thead><tr><th>Ordered</th><th>Part</th><th>Need</th><th>In stock</th><th>Short</th><th>For</th></tr></thead>
                <tbody>
                  {totals.map((t) => (
                    <tr key={t.partId} style={orderedIds.includes(t.partId) ? { opacity: 0.55 } : undefined}>
                      <td style={{ textAlign: "center" }}><input type="checkbox" style={{ width: 18, height: 18, cursor: "pointer" }} checked={orderedIds.includes(t.partId)} onChange={() => toggleOrdered(t.partId)} title="Tick when this has been ordered" /></td>
                      <td>{t.name}{t.partNumber ? <span style={{ color: "var(--muted)", fontSize: 11 }}> · {t.partNumber}</span> : null}</td>
                      <td className="wh-mono">{t.need}</td>
                      <td className="wh-mono">{t.stock}{t.onOrder > 0 ? <span style={{ color: "var(--muted)", fontSize: 11 }}> (+{t.onOrder} on order)</span> : null}</td>
                      <td className="wh-mono" style={{ fontWeight: 700, color: t.short > 0 ? "var(--red)" : "var(--green)" }}>{t.short > 0 ? t.short : "✓"}</td>
                      <td style={{ fontSize: 11, color: "var(--muted)" }}>{t.regs.join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>By job</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {jobs.map(({ booking: b, jobName, lines }) => (
                    <div key={b.id} style={{ background: "var(--panel2)", borderRadius: 6, padding: "8px 10px", fontSize: 12 }}>
                      <div style={{ fontWeight: 700 }}>{fmtDate(b.date)} · <span className="wh-mono">{b.reg || "no reg"}</span> · {b.customerName || "Unnamed"} <span style={{ fontWeight: 400, color: "var(--muted)" }}>— {[b.vehicleModel, jobName].filter(Boolean).join(" · ")}</span></div>
                      <div style={{ color: "var(--muted)", marginTop: 2 }}>{lines.length > 0 ? lines.map((l) => `${l.qty}× ${partById[l.partId]?.name || l.partId}`).join(", ") : "No parts on this job's recipe"}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function WeeklyPartsPrintout({ mode, rangeLabel, jobs, totals, partById, filterRows, orderedIds = [] }) {
  const th = { textAlign: "left", borderBottom: "2px solid #000", padding: "5px 8px", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.04em" };
  const td = { padding: "7px 8px", borderBottom: "1px solid #ccc", verticalAlign: "top" };
  const box = <div style={{ border: "1px solid #000", width: 18, height: 18 }} />;
  return (
    <div className="print-stocktake">
      <div style={{ padding: 24, color: "#000", background: "#fff", fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
        <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 2 }}>{mode === "tick" ? "Stock tick sheet" : mode === "filters" ? "Oil filters by registration" : "Parts needed"} — {rangeLabel}</div>
        <div style={{ fontSize: 11, color: "#555", marginBottom: 16 }}>
          Printed {new Date().toLocaleString("en-GB")} — {jobs.length} job{jobs.length !== 1 ? "s" : ""} starting this week (Mon–Sun)
        </div>
        {mode === "filters" ? (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr>{["Date", "Reg", "Car", "Oil filter", "Part no."].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {filterRows.map(({ booking: b, filters }) => (
                <tr key={b.id}>
                  <td style={td}>{fmtDate(b.date)}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{b.reg || "—"}</td>
                  <td style={td}>{b.vehicleModel}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{filters.length > 0 ? filters.map((f) => `${f.qty > 1 ? `${f.qty}× ` : ""}${f.name}`).join(", ") : "— none on this job —"}</td>
                  <td style={{ ...td, color: "#444" }}>{filters.map((f) => f.partNumber).filter(Boolean).join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : mode === "tick" ? (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr>
              {["Have it", "Part", "Part no.", "Need", "System", "Counted", "Order", "For"].map((h) => <th key={h} style={th}>{h}</th>)}
            </tr></thead>
            <tbody>
              {totals.map((t) => (
                <tr key={t.partId}>
                  <td style={td}>{box}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{t.name}</td>
                  <td style={{ ...td, color: "#444" }}>{t.partNumber}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{t.need}</td>
                  <td style={td}>{t.stock}</td>
                  <td style={{ ...td, width: 70 }}><div style={{ border: "1px solid #000", height: 20 }} /></td>
                  <td style={td}>{orderedIds.includes(t.partId) ? <div style={{ border: "1px solid #000", width: 18, height: 18, textAlign: "center", fontWeight: 800, lineHeight: "18px" }}>✓</div> : box}</td>
                  <td style={{ ...td, fontSize: 10, color: "#444" }}>{t.regs.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <>
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>By job</div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, marginBottom: 20 }}>
              <thead><tr>{["Date", "Reg", "Customer / car", "Job", "Parts"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>
                {jobs.map(({ booking: b, jobName, lines }) => (
                  <tr key={b.id}>
                    <td style={td}>{fmtDate(b.date)}</td>
                    <td style={{ ...td, fontWeight: 700 }}>{b.reg || "—"}</td>
                    <td style={td}>{b.customerName || "Unnamed"}<div style={{ color: "#555" }}>{b.vehicleModel}</div></td>
                    <td style={td}>{jobName}</td>
                    <td style={td}>{lines.map((l) => `${l.qty}× ${partById[l.partId]?.name || l.partId}`).join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Totals for the week</div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
              <thead><tr>{["Ordered", "Part", "Need", "In stock", "Short"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>
                {totals.map((t) => (
                  <tr key={t.partId}>
                    <td style={{ ...td, fontWeight: 800 }}>{orderedIds.includes(t.partId) ? "✓" : <div style={{ border: "1px solid #000", width: 14, height: 14 }} />}</td>
                    <td style={td}>{t.name}</td>
                    <td style={td}>{t.need}</td>
                    <td style={td}>{t.stock}</td>
                    <td style={{ ...td, fontWeight: 700 }}>{t.short > 0 ? t.short : "✓"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
}

// Paper stocktake sheet: every part with what the system thinks is on the
// shelf and a blank Counted box to fill in by hand, then key into Stocktake.
function StocktakePrintout({ rows, title = "Stocktake sheet", showType = false }) {
  return (
    <div className="print-stocktake">
      <div style={{ padding: 24, color: "#000", background: "#fff", fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
        <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 2 }}>{title}</div>
        <div style={{ fontSize: 11, color: "#555", marginBottom: 16 }}>Printed {new Date().toLocaleString("en-GB")} — write the number you actually count in the Counted box</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr>
              {["Part", ...(showType ? ["Type"] : []), "Part no.", "Unit", "System", "Booked", "Counted"].map((h) => (
                <th key={h} style={{ textAlign: "left", borderBottom: "2px solid #000", padding: "5px 8px", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={{ padding: "7px 8px", borderBottom: "1px solid #ccc" }}>{r.name}</td>
                {showType && <td style={{ padding: "7px 8px", borderBottom: "1px solid #ccc", color: "#444", fontSize: 10 }}>{INGENIUM_KIND_LABELS[ingeniumStockKind(r)] || ""}</td>}
                <td style={{ padding: "7px 8px", borderBottom: "1px solid #ccc", color: "#444" }}>{r.partNumber || ""}</td>
                <td style={{ padding: "7px 8px", borderBottom: "1px solid #ccc", color: "#444" }}>{r.unit}</td>
                <td style={{ padding: "7px 8px", borderBottom: "1px solid #ccc", fontWeight: 700 }}>{r.stock}</td>
                <td style={{ padding: "7px 8px", borderBottom: "1px solid #ccc" }}>{r.committed || ""}</td>
                <td style={{ padding: "7px 8px", borderBottom: "1px solid #ccc", width: 90 }}><div style={{ border: "1px solid #000", height: 20 }} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Physical stocktake: type what's actually on the shelf against each part and
// every difference is put through in one go — adds/removes via the same
// receiveStock the single-part Correct buttons use, one Corrections log entry
// per part, all sharing the one reason. Parts left blank are untouched.
function StocktakeModal({ stockRows, receiveStock, addAuditLog, onClose }) {
  const [counts, setCounts] = useState({});
  const [filter, setFilter] = useState("");
  const [hideZero, setHideZero] = useState(false);
  const [topOnly, setTopOnly] = useState(true);
  const [printing, setPrinting] = useState(false);

  // Same print pattern as the other sheets: render the printout, open the
  // print dialog, and drop it again once printing finishes or is cancelled.
  useEffect(() => {
    if (!printing) return;
    const t = setTimeout(() => window.print(), 50);
    const clear = () => setPrinting(false);
    window.addEventListener("afterprint", clear);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", clear); };
  }, [printing]);

  // Labour Hours is a constant-rate item rather than physical stock, so it
  // never belongs on a shelf count.
  const countable = useMemo(() => stockRows.filter((r) => !/^(labour hours\b|house charge$)/i.test(r.name.trim())).sort((a, b) => a.name.localeCompare(b.name)), [stockRows]);
  // The 25 parts used on the most finished jobs over the last 90 days (units
  // used breaks ties) — the ones worth checking on the shelves every time.
  const topIds = useMemo(
    () => new Set(countable.filter((r) => r.jobsUsed > 0).sort((a, b) => b.jobsUsed - a.jobsUsed || b.unitsUsed - a.unitsUsed).slice(0, 25).map((r) => r.id)),
    [countable]
  );
  const q = filter.trim().toLowerCase();
  const visible = countable.filter((r) => (!topOnly || topIds.has(r.id)) && (!q || r.name.toLowerCase().includes(q) || (r.partNumber || "").toLowerCase().includes(q)) && (!hideZero || r.stock !== 0 || r.committed > 0));

  const changes = countable
    .filter((r) => counts[r.id] !== undefined && counts[r.id] !== "" && Number.isFinite(parseFloat(counts[r.id])) && parseFloat(counts[r.id]) >= 0)
    .map((r) => ({ r, counted: parseFloat(counts[r.id]), diff: +(parseFloat(counts[r.id]) - r.stock).toFixed(2) }))
    .filter((c) => c.diff !== 0);

  const apply = () => {
    if (changes.length === 0) return;
    const reason = promptReason(`Why are you correcting ${changes.length} part${changes.length !== 1 ? "s" : ""}? (e.g. "Physical stocktake ${fmtDate(todayISO())}")`);
    if (reason === null) return;
    changes.forEach(({ r, counted, diff }) => {
      receiveStock(r.id, diff);
      addAuditLog(`Stocktake: ${r.name} ${r.stock} → ${counted} (${diff > 0 ? "+" : ""}${diff})`, reason);
    });
    onClose();
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      {printing && createPortal(<StocktakePrintout rows={visible} />, document.body)}
      <div className="wb-modal" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}>
            <ListChecks size={16} color="var(--amber)" /> Stocktake
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            Type the number physically on the shelf against each part you've counted. Leave a part blank to leave it alone. Nothing changes until you press Apply.
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <input className="wb-input" style={{ flex: 1, minWidth: 180 }} placeholder="Search part name or number…" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }} title="Parts used on the most finished jobs in the last 90 days">
              <input type="checkbox" checked={topOnly} onChange={(e) => setTopOnly(e.target.checked)} /> Top 25 most used only
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
              <input type="checkbox" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} /> Hide parts showing 0
            </label>
          </div>
          <div style={{ overflow: "auto", maxHeight: "50vh" }}>
            <table className="wb-table">
              <thead><tr><th>Part</th><th>System</th><th>Booked</th><th>Counted</th><th>Change</th></tr></thead>
              <tbody>
                {visible.map((r) => {
                  const raw = counts[r.id];
                  const n = raw === undefined || raw === "" ? null : parseFloat(raw);
                  const diff = n === null || !Number.isFinite(n) ? null : +(n - r.stock).toFixed(2);
                  return (
                    <tr key={r.id}>
                      <td>{r.name}{r.partNumber ? <span style={{ color: "var(--muted)", fontSize: 11 }}> · {r.partNumber}</span> : null}</td>
                      <td className="wh-mono">{r.stock}</td>
                      <td className="wh-mono">{r.committed || ""}</td>
                      <td><input type="number" min="0" step="any" className="wb-input" style={{ width: 80 }} value={raw ?? ""} onChange={(e) => setCounts((prev) => ({ ...prev, [r.id]: e.target.value }))} /></td>
                      <td className="wh-mono" style={{ color: diff === null || diff === 0 ? "var(--muted)" : diff < 0 ? "var(--red)" : "var(--green)" }}>
                        {diff === null ? "" : diff === 0 ? "✓" : diff > 0 ? `+${diff}` : diff}
                      </td>
                    </tr>
                  );
                })}
                {visible.length === 0 && <tr><td colSpan={5} style={{ textAlign: "center", color: "var(--muted)", padding: 16 }}>No parts match.</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              {changes.length === 0 ? "No differences entered yet." : `${changes.length} part${changes.length !== 1 ? "s" : ""} will be corrected.`}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="wb-btn-ghost" onClick={() => setPrinting(true)} disabled={visible.length === 0} title="Print this list with a blank Counted column to tick off against the shelves"><Printer size={13} /> Print list</button>
              <button className="wb-btn-ghost" onClick={onClose}>Cancel</button>
              <button className="wb-btn" disabled={changes.length === 0} onClick={apply}>Apply {changes.length > 0 ? `${changes.length} correction${changes.length !== 1 ? "s" : ""}` : "corrections"}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Looks up the cheapest European price for a part number via /api/parts-price,
// which queries Google Shopping (SearchApi.io) across several EU markets —
// see parts-finder/README.md for why that route was chosen over scraping
// retailer sites directly (most block bots).
function PartsPriceModal({ parts, onClose }) {
  const [selectedPartId, setSelectedPartId] = useState("");
  const [partNumber, setPartNumber] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("idle"); // idle | loading | done | error
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");

  const selectExisting = (id) => {
    setSelectedPartId(id);
    const p = parts.find((r) => r.id === id);
    if (p) {
      setPartNumber(p.partNumber || "");
      setDescription(p.name || "");
    }
  };

  const search = async () => {
    if (!partNumber.trim()) return;
    setStatus("loading");
    setErrorMsg("");
    setResult(null);
    try {
      const res = await fetch("/api/parts-price", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partNumber, description }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lookup failed");
      setResult(data);
      setStatus("done");
    } catch (e) {
      setErrorMsg(e.message);
      setStatus("error");
    }
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}>
            <Search size={16} color="var(--amber)" /> Find cheapest price
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <select className="wb-input" value={selectedPartId} onChange={(e) => selectExisting(e.target.value)}>
            <option value="">— Or pick an existing part —</option>
            {parts.filter((p) => p.partNumber).map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.partNumber})</option>
            ))}
          </select>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input type="text" className="wb-input" style={{ width: 150 }} placeholder="OEM part number" value={partNumber} onChange={(e) => setPartNumber(e.target.value)} />
            <input type="text" className="wb-input" style={{ flex: 1, minWidth: 150 }} placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
            <button className="wb-btn" onClick={search} disabled={!partNumber.trim() || status === "loading"}>
              {status === "loading" ? "Searching…" : "Search"}
            </button>
          </div>

          {status === "loading" && (
            <div style={{ color: "var(--muted)", fontSize: 12, textAlign: "center", padding: "12px 0" }}>
              Checking UK, DE, FR, IT, ES, NL and PL listings — this can take a few seconds…
            </div>
          )}

          {status === "error" && (
            <div style={{ color: "var(--red)", fontSize: 12 }}>{errorMsg}</div>
          )}

          {status === "done" && result && result.results.length === 0 && (
            <div style={{ color: "var(--muted)", fontSize: 12, textAlign: "center", padding: "12px 0" }}>
              No listings found that actually match "{result.partNumber}" — {result.listingsFound} loosely-related result(s) were discarded as unreliable.
            </div>
          )}

          {status === "done" && result && result.results.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 11, color: "var(--muted)" }}>
                Top {result.results.length} of {result.listingsFound} listing(s) that matched every word of "{result.partNumber}", cheapest first
              </div>
              {result.results.map((r, i) => (
                <div key={i} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>
                    £{r.priceBase.toFixed(2)}
                    <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)" }}>
                      {" "}({r.currencyOriginal} {r.priceOriginal.toFixed(2)})
                    </span>
                  </div>
                  <div style={{ fontSize: 13 }}>{r.source} — {r.country}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>{r.title}</div>
                  {r.link && (
                    <a href={r.link} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>View listing</a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Append-only price ledger for one part: recording a new price both logs a
// row here and becomes the part's current cost price, so nothing overwrites
// — the old price just becomes history for trend analysis.
function PriceHistoryModal({ part, history, recordPrice, onClose }) {
  const [price, setPrice] = useState("");
  const [qty, setQty] = useState("");
  const [supplier, setSupplier] = useState("");

  const chronological = useMemo(() => [...history].sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : 1)), [history]);
  const newestFirst = useMemo(() => [...chronological].reverse(), [chronological]);

  const save = () => {
    const p = parseFloat(price);
    if (!p || p <= 0) return;
    recordPrice(part.id, p, qty ? parseFloat(qty) : null, supplier.trim());
    setPrice(""); setQty(""); setSupplier("");
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}>
            <History size={16} color="var(--amber)" /> {part.name}{part.partNumber ? ` — ${part.partNumber}` : ""}
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input type="number" step="0.01" className="wb-input" style={{ width: 100 }} placeholder="New price £" value={price} onChange={(e) => setPrice(e.target.value)} />
            <input type="number" className="wb-input" style={{ width: 100 }} placeholder="Qty ordered" value={qty} onChange={(e) => setQty(e.target.value)} />
            <input type="text" className="wb-input" style={{ flex: 1, minWidth: 130 }} placeholder="Supplier (optional)" value={supplier} onChange={(e) => setSupplier(e.target.value)} />
            <button className="wb-btn" onClick={save}>Save price</button>
          </div>

          {newestFirst.length === 0 ? (
            <div style={{ color: "var(--muted)", fontSize: 12, textAlign: "center", padding: "16px 0" }}>No price history recorded yet — add one above.</div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="wb-table">
                <thead><tr><th>Date</th><th>Price</th><th>Qty</th><th>Supplier</th><th>Change</th></tr></thead>
                <tbody>
                  {newestFirst.map((h) => {
                    const idx = chronological.findIndex((c) => c.id === h.id);
                    const prev = idx > 0 ? chronological[idx - 1] : null;
                    const delta = prev ? h.price - prev.price : 0;
                    return (
                      <tr key={h.id}>
                        <td className="wh-mono">{new Date(h.recordedAt).toLocaleDateString("en-GB")}</td>
                        <td className="wh-mono">£{h.price.toFixed(2)}</td>
                        <td className="wh-mono">{h.qty ?? "—"}</td>
                        <td>{h.supplier || "—"}</td>
                        <td>
                          {!prev ? <span style={{ color: "var(--muted)" }}><Minus size={12} style={{ display: "inline" }} /> first entry</span>
                            : delta > 0 ? <span style={{ color: "var(--red)" }}><TrendingUp size={12} style={{ display: "inline", verticalAlign: "middle" }} /> +£{delta.toFixed(2)}</span>
                            : delta < 0 ? <span style={{ color: "var(--green)" }}><TrendingDown size={12} style={{ display: "inline", verticalAlign: "middle" }} /> -£{Math.abs(delta).toFixed(2)}</span>
                            : <span style={{ color: "var(--muted)" }}><Minus size={12} style={{ display: "inline" }} /> no change</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function JobTypesTab({ jobTypes, parts, bookings, addPart, addJobType, renameJobType, updateJobTypeColor, addBomLine, updateBomQty, removeBomLine, brands, updateJobTypeBrand, removeJobType, updateJobTypeStandardPrice, updateJobTypeLabourHours, updateJobTypeInvoiceDescription }) {
  const [showNewJobType, setShowNewJobType] = useState(false);
  const addJobTypeClick = () => setShowNewJobType(true);
  const renameJobTypeClick = (jtId) => { const jt = jobTypes.find((j) => j.id === jtId); const name = prompt("Rename job type:", jt.name); if (!name) return; renameJobType(jtId, name); };
  // Unlike a part or a brand, a job type is directly wired into bookings —
  // bookings.job_type_id is "on delete set null", so deleting one still in
  // use would silently wipe which job was actually done off real customer
  // records. That's not a "warn and let them proceed" situation like
  // deleting a part; it's a hard block until nothing references it anymore.
  const removeJobTypeClick = (jt) => {
    const mainCount = bookings.filter((b) => b.jobTypeId === jt.id).length;
    const extraCount = bookings.filter((b) => (b.extraJobTypeIds || []).includes(jt.id)).length;
    if (mainCount + extraCount > 0) {
      alert(`Can't delete "${jt.name}" — it's used on ${mainCount + extraCount} booking${mainCount + extraCount === 1 ? "" : "s"} (${mainCount} as the main job${extraCount ? `, ${extraCount} as an extra job` : ""}). Rename it instead if you want to retire it, or remove it from those bookings first.`);
      return;
    }
    if (!confirm(`Delete "${jt.name}"${jt.bom.length ? ` and its ${jt.bom.length}-part recipe` : ""}? This can't be undone.`)) return;
    removeJobType(jt.id);
  };
  const addPartClick = () => { const name = prompt("New part name:"); if (!name) return; const unit = prompt("Unit (each / litre / kit):", "each") || "each"; addPart(name, unit); };
  // Collapsed by default — with a dozen-plus job types each showing their
  // full parts list, the tab was one long scroll of stuff that's already
  // set up and rarely needs touching. Expand just the one you're editing.
  const [expanded, setExpanded] = useState(() => new Set());
  const toggle = (id) => setExpanded((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <button className="wb-btn-ghost" onClick={addPartClick}><Plus size={13} /> New part</button>
        <button className="wb-btn" onClick={addJobTypeClick}><Plus size={13} /> New job type</button>
      </div>
      {pickableJobTypes(jobTypes).map((jt) => {
        const open = expanded.has(jt.id);
        return (
        <div key={jt.id} className="wb-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: open ? 10 : 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }} onClick={() => toggle(jt.id)}>
              <ChevronDown size={14} style={{ transform: open ? "rotate(0deg)" : "rotate(-90deg)", transition: "transform 0.1s", color: "var(--muted)" }} />
              <div style={{ fontWeight: 700, fontSize: 14 }}>{jt.name}</div>
              <span style={{ fontSize: 11, color: "var(--muted)" }}>({jt.bom.length} part{jt.bom.length === 1 ? "" : "s"})</span>
              {!open && jt.brandId && (
                <span style={{ fontSize: 11, color: "var(--muted)" }}>· {brands.find((b) => b.id === jt.brandId)?.name || ""}</span>
              )}
              {!open && jt.standardPrice != null && (
                <span style={{ fontSize: 11, color: "var(--muted)" }}>· £{jt.standardPrice.toFixed(2)}</span>
              )}
              {!open && jt.publicBookable && (
                <span style={{ fontSize: 10, fontWeight: 700, color: "var(--green)", border: "1px solid var(--green)", borderRadius: 20, padding: "1px 7px" }}>Public</span>
              )}
            </div>
            {open && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 11, color: "var(--muted)" }}>Brand</span>
                <select
                  className="wb-select" style={{ maxWidth: 150 }} value={jt.brandId || ""}
                  onChange={(e) => updateJobTypeBrand(jt.id, e.target.value || null)}
                >
                  <option value="">No brand</option>
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <span style={{ fontSize: 11, color: "var(--muted)" }}>Standard price £</span>
                <input
                  type="number" step="0.01" className="wb-input" style={{ width: 90 }} placeholder="varies"
                  value={jt.standardPrice ?? ""}
                  onChange={(e) => updateJobTypeStandardPrice(jt.id, e.target.value === "" ? null : parseFloat(e.target.value) || 0)}
                />
                <span style={{ fontSize: 11, color: "var(--muted)" }}>Labour hrs</span>
                <input
                  type="number" step="0.5" min="0" className="wb-input" style={{ width: 70 }} placeholder={builtinJobHours(jt) != null ? String(builtinJobHours(jt)) : "—"}
                  title="Labour time shown on the New customers in view (a full day = 9 hrs)"
                  value={jt.labourHours ?? ""}
                  onChange={(e) => updateJobTypeLabourHours(jt.id, e.target.value === "" ? null : Math.max(0, parseFloat(e.target.value) || 0))}
                />
                <span style={{ fontSize: 11, color: "var(--muted)" }}>Google Calendar colour</span>
                <div style={{ display: "flex", gap: 5 }}>
                  {CALENDAR_COLORS.map((c) => (
                    <button
                      key={c.id}
                      title={c.name}
                      onClick={() => updateJobTypeColor(jt.id, c.id)}
                      style={{
                        width: 18, height: 18, borderRadius: "50%", background: c.hex, cursor: "pointer",
                        border: jt.color === c.id ? "2px solid var(--text)" : "1px solid var(--line)", padding: 0,
                      }}
                    />
                  ))}
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--muted)", cursor: "pointer" }}>
                  <input type="checkbox" checked={!!jt.publicBookable} onChange={(e) => updateJobTypePublicBookable(jt.id, e.target.checked)} />
                  Show on public booking form
                </label>
                <button className="wb-btn-ghost" onClick={() => renameJobTypeClick(jt.id)}>Rename</button>
                <button onClick={() => removeJobTypeClick(jt)} title="Delete job type" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={14} /></button>
              </div>
            )}
          </div>
          {open && (
            <>
              <div style={{ margin: "10px 0" }}>
                <label className="wb-label">Invoice description (work carried out)</label>
                <textarea
                  key={`${jt.id}-${jt.invoiceDescription || ""}`}
                  className="wb-input" rows={4} style={{ width: "100%", resize: "vertical" }}
                  placeholder="Optional — appears under this job's line on the Zoho invoice instead of the parts list"
                  defaultValue={jt.invoiceDescription || ""}
                  onBlur={(e) => { const v = e.target.value.trim(); if (v !== (jt.invoiceDescription || "")) updateJobTypeInvoiceDescription(jt.id, v); }}
                />
              </div>
              <table className="wb-table">
                <thead><tr><th>Part</th><th style={{ width: 120 }}>Qty per job</th><th style={{ width: 40 }}></th></tr></thead>
                <tbody>
                  {jt.bom.map((l) => {
                    const part = parts.find((p) => p.id === l.partId);
                    return (
                      <tr key={l.partId}>
                        <td>{part?.name || l.partId} <span style={{ color: "var(--muted)" }}>({part?.unit})</span></td>
                        <td><input type="number" step="0.1" className="wb-input" value={l.qty} onChange={(e) => updateBomQty(jt.id, l.partId, parseFloat(e.target.value) || 0)} /></td>
                        <td><button onClick={() => removeBomLine(jt.id, l.partId)} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={13} /></button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div style={{ marginTop: 10 }}>
                <select className="wb-select" style={{ maxWidth: 280 }} onChange={(e) => { addBomLine(jt.id, e.target.value); e.target.value = ""; }} defaultValue="">
                  <option value="" disabled>+ add part to this job…</option>
                  {parts.filter((p) => !jt.bom.some((l) => l.partId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            </>
          )}
        </div>
        );
      })}
      {showNewJobType && (
        <NewJobTypeModal
          brands={brands}
          onClose={() => setShowNewJobType(false)}
          onCreate={(name, brandId) => { addJobType(name, brandId); setShowNewJobType(false); }}
        />
      )}
    </div>
  );
}

function NewJobTypeModal({ brands, onClose, onCreate }) {
  const [name, setName] = useState("");
  const [brandId, setBrandId] = useState("");
  const create = () => { if (!name.trim()) return; onCreate(name.trim(), brandId || null); };
  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>New job type</div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label className="wb-label">Name</label>
            <input className="wb-input" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") create(); }} placeholder="e.g. Nissan Qashqai Cambelt Kit" />
          </div>
          <div>
            <label className="wb-label">Brand</label>
            <select className="wb-select" value={brandId} onChange={(e) => setBrandId(e.target.value)}>
              <option value="">No brand</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <button className="wb-btn" disabled={!name.trim()} style={!name.trim() ? { opacity: 0.5, cursor: "not-allowed" } : {}} onClick={create}>Create job type</button>
        </div>
      </div>
    </div>
  );
}

// Staff sickness record for everyone, workshop and office. Sits behind the
// same second password as Profitability — absence records are private.
// Counts Monday-Friday days (same as holidays) over the last 12 months, plus
// how many separate absences, and flags anyone off sick today.
// Report for doing the wages: for a date range (a calendar month, or the pay
// period 21st–20th), each person's paid holiday, unpaid leave and sickness
// days (Mon–Fri only, entries clipped to the range), with the dates behind the
// numbers. Printable.
function wagesReportData(monthStart, monthEnd, holidays, sickness) {
  const people = {};
  const person = (n) => (people[n] = people[n] || { name: n, paid: 0, unpaid: 0, sick: 0, lines: [] });
  STAFF_HOLIDAY_NAMES.forEach(person);
  const add = (n, kind, dateFrom, dateTo, notes) => {
    const from = dateFrom < monthStart ? monthStart : dateFrom;
    const to = dateTo > monthEnd ? monthEnd : dateTo;
    if (from > to) return;
    const days = weekdayCount(from, to);
    if (days === 0) return;
    const p = person(n);
    p[kind] += days;
    p.lines.push({ kind, from, to, days, notes: notes || "" });
  };
  holidays.forEach((h) => add(h.name, h.paid === false ? "unpaid" : "paid", h.dateFrom, h.dateTo));
  sickness.forEach((x) => add(x.name, "sick", x.dateFrom, x.dateTo, x.notes));
  Object.values(people).forEach((p) => p.lines.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0)));
  const rows = Object.values(people);
  return { rows, totals: rows.reduce((t, r) => ({ paid: t.paid + r.paid, unpaid: t.unpaid + r.unpaid, sick: t.sick + r.sick }), { paid: 0, unpaid: 0, sick: 0 }), monthStart, monthEnd };
}
const WAGES_KIND_LABEL = { paid: "Paid holiday", unpaid: "UNPAID leave", sick: "Sick" };

function WagesReportTab({ holidays, sickness }) {
  const shiftMonth = (m, n) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const monthEndOf = (m) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
  // Pay period ending on the 20th of `m` runs from the 21st of the month before.
  const payPeriod = (m) => ({ from: `${shiftMonth(m, -1)}-21`, to: `${m}-20` });
  const calMonth = (m) => ({ from: `${m}-01`, to: monthEndOf(m) });
  // Wages go out on the 20th, so open on the latest pay period that has ended.
  const [range, setRange] = useState(() => { const t = todayISO(); return payPeriod(t.slice(8, 10) > "20" ? t.slice(0, 7) : shiftMonth(t.slice(0, 7), -1)); });
  const [printing, setPrinting] = useState(false);
  const isPay = range.to.slice(8, 10) === "20" && range.from === `${shiftMonth(range.to.slice(0, 7), -1)}-21`;
  const isCal = range.from.slice(8, 10) === "01" && range.to === monthEndOf(range.from.slice(0, 7));
  const step = (n) => setRange(isPay ? payPeriod(shiftMonth(range.to.slice(0, 7), n)) : isCal ? calMonth(shiftMonth(range.from.slice(0, 7), n)) : range);
  const label = `${fmtDate(range.from)} – ${fmtDate(range.to)}`;
  const { rows, totals } = useMemo(() => wagesReportData(range.from, range.to, holidays, sickness), [range, holidays, sickness]);
  const absent = rows.filter((r) => r.lines.length > 0);

  useEffect(() => {
    if (!printing) return;
    const t = setTimeout(() => window.print(), 50);
    const clear = () => setPrinting(false);
    window.addEventListener("afterprint", clear);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", clear); };
  }, [printing]);

  const kindColor = { paid: "var(--muted)", unpaid: "var(--red)", sick: "var(--amber2)" };
  return (
    <div className="wb-panel">
      {printing && createPortal(<WagesReportPrintout label={label} rows={rows} totals={totals} />, document.body)}
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
        <Receipt size={16} color="var(--amber)" /> Wages report — absences and holidays
      </div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 14 }}>
        For doing the wages: each person's paid holiday, <strong>unpaid leave</strong> and sickness for the period. Mon–Fri days only (weekends aren't counted); bank holidays aren't tracked here.
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <button className="wb-btn-ghost" disabled={!isPay && !isCal} onClick={() => step(-1)}><ChevronLeft size={14} /></button>
        <div style={{ fontWeight: 700, minWidth: 250, textAlign: "center" }}>{label}</div>
        <button className="wb-btn-ghost" disabled={!isPay && !isCal} onClick={() => step(1)}><ChevronRight size={14} /></button>
        <button className="wb-btn-ghost" style={isPay ? { borderColor: "var(--amber)" } : {}} onClick={() => { const t = todayISO(); setRange(payPeriod(t.slice(8, 10) > "20" ? t.slice(0, 7) : shiftMonth(t.slice(0, 7), -1))); }}>Pay period (21st–20th)</button>
        <button className="wb-btn-ghost" style={isCal ? { borderColor: "var(--amber)" } : {}} onClick={() => setRange(calMonth(shiftMonth(todayISO().slice(0, 7), -1)))}>Last calendar month</button>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--muted)" }}>
          or from <input type="date" className="wb-input" style={{ width: 150 }} value={range.from} onChange={(e) => e.target.value && setRange((r) => ({ from: e.target.value, to: e.target.value > r.to ? e.target.value : r.to }))} />
          to <input type="date" className="wb-input" style={{ width: 150 }} min={range.from} value={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value < r.from ? r.from : e.target.value }))} />
        </span>
        <button className="wb-btn" style={{ marginLeft: "auto" }} onClick={() => setPrinting(true)}><Printer size={13} /> Print report</button>
      </div>
      <div style={{ overflowX: "auto", marginBottom: 16 }}>
        <table className="wb-table">
          <thead><tr><th>Name</th><th>Paid holiday</th><th>Unpaid leave</th><th>Sick</th><th>Total days off</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td style={{ fontWeight: 600 }}><span style={{ width: 9, height: 9, borderRadius: "50%", background: holidayColor(r.name), display: "inline-block", marginRight: 7 }} />{r.name}</td>
                <td className="wh-mono">{r.paid || "–"}</td>
                <td className="wh-mono" style={{ fontWeight: r.unpaid ? 700 : 400, color: r.unpaid ? "var(--red)" : undefined }}>{r.unpaid || "–"}</td>
                <td className="wh-mono">{r.sick || "–"}</td>
                <td className="wh-mono" style={{ fontWeight: 700 }}>{r.paid + r.unpaid + r.sick || "–"}</td>
              </tr>
            ))}
            <tr>
              <td style={{ fontWeight: 700 }}>Total</td>
              <td className="wh-mono" style={{ fontWeight: 700 }}>{totals.paid}</td>
              <td className="wh-mono" style={{ fontWeight: 700 }}>{totals.unpaid}</td>
              <td className="wh-mono" style={{ fontWeight: 700 }}>{totals.sick}</td>
              <td className="wh-mono" style={{ fontWeight: 700 }}>{totals.paid + totals.unpaid + totals.sick}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Detail</div>
      {absent.length === 0 ? (
        <div style={{ fontSize: 13, color: "var(--muted)" }}>No holidays, unpaid leave or sickness in {label}.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {absent.map((r) => r.lines.map((l, i) => (
            <div key={`${r.name}-${i}`} style={{ background: "var(--panel2)", borderRadius: 6, padding: "6px 10px", fontSize: 13, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "baseline" }}>
              <span style={{ fontWeight: 700, minWidth: 70 }}>{r.name}</span>
              <span style={{ fontWeight: 700, color: kindColor[l.kind], minWidth: 100 }}>{WAGES_KIND_LABEL[l.kind]}</span>
              <span className="wh-mono">{fmtDate(l.from)}{l.to !== l.from ? ` – ${fmtDate(l.to)}` : ""}</span>
              <span className="wh-mono" style={{ fontWeight: 700 }}>{l.days} day{l.days !== 1 ? "s" : ""}</span>
              {l.notes && <span style={{ color: "var(--muted)", fontSize: 12 }}>{l.notes}</span>}
            </div>
          )))}
        </div>
      )}
    </div>
  );
}

function WagesReportPrintout({ label, rows, totals }) {
  const th = { textAlign: "left", borderBottom: "2px solid #000", padding: "5px 8px", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.04em" };
  const td = { padding: "7px 8px", borderBottom: "1px solid #ccc", verticalAlign: "top" };
  const absent = rows.filter((r) => r.lines.length > 0);
  return (
    <div className="print-stocktake">
      <div style={{ padding: 24, color: "#000", background: "#fff", fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
        <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 2 }}>Wages report — {label}</div>
        <div style={{ fontSize: 11, color: "#555", marginBottom: 16 }}>
          Absences and holidays for the period (Mon–Fri days). Printed {new Date().toLocaleString("en-GB")}
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginBottom: 22 }}>
          <thead><tr>{["Name", "Paid holiday", "Unpaid leave", "Sick", "Total days off"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td style={{ ...td, fontWeight: 600 }}>{r.name}</td>
                <td style={td}>{r.paid || "–"}</td>
                <td style={{ ...td, fontWeight: r.unpaid ? 800 : 400 }}>{r.unpaid || "–"}</td>
                <td style={td}>{r.sick || "–"}</td>
                <td style={{ ...td, fontWeight: 700 }}>{r.paid + r.unpaid + r.sick || "–"}</td>
              </tr>
            ))}
            <tr>
              <td style={{ ...td, fontWeight: 800 }}>Total</td>
              <td style={{ ...td, fontWeight: 800 }}>{totals.paid}</td>
              <td style={{ ...td, fontWeight: 800 }}>{totals.unpaid}</td>
              <td style={{ ...td, fontWeight: 800 }}>{totals.sick}</td>
              <td style={{ ...td, fontWeight: 800 }}>{totals.paid + totals.unpaid + totals.sick}</td>
            </tr>
          </tbody>
        </table>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Detail</div>
        {absent.length === 0 ? (
          <div style={{ fontSize: 12 }}>No holidays, unpaid leave or sickness this month.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr>{["Name", "Type", "Dates", "Days", "Notes"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {absent.map((r) => r.lines.map((l, i) => (
                <tr key={`${r.name}-${i}`}>
                  <td style={{ ...td, fontWeight: 600 }}>{r.name}</td>
                  <td style={{ ...td, fontWeight: l.kind === "unpaid" ? 800 : 400 }}>{WAGES_KIND_LABEL[l.kind]}</td>
                  <td style={td}>{fmtDate(l.from)}{l.to !== l.from ? ` – ${fmtDate(l.to)}` : ""}</td>
                  <td style={td}>{l.days}</td>
                  <td style={{ ...td, color: "#444" }}>{l.notes}</td>
                </tr>
              )))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function SicknessTab({ sickness, addSickness, removeSickness, lateness = [], addLateness, removeLateness }) {
  const [lWho, setLWho] = useState("");
  const [lDate, setLDate] = useState(todayISO());
  const [lMins, setLMins] = useState("");
  const [lNotes, setLNotes] = useState("");
  const [name, setName] = useState("");
  const [from, setFrom] = useState(todayISO());
  const [to, setTo] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const today = todayISO();
  const yearAgo = addDaysISO(today, -365);

  const add = () => {
    if (!name || !from || !to) return;
    addSickness(name, from, to < from ? from : to, notes.trim());
    setName(""); setNotes(""); setFrom(todayISO()); setTo(todayISO());
  };

  const people = useMemo(() => {
    const map = {};
    STAFF_HOLIDAY_NAMES.forEach((n) => { map[n] = { name: n, days: 0, episodes: 0, offToday: false }; });
    sickness.forEach((s) => {
      const p = (map[s.name] = map[s.name] || { name: s.name, days: 0, episodes: 0, offToday: false });
      if (today >= s.dateFrom && today <= s.dateTo) p.offToday = true;
      const a = s.dateFrom < yearAgo ? yearAgo : s.dateFrom;
      const b = s.dateTo > today ? today : s.dateTo;
      if (a <= b) { p.days += weekdayCount(a, b); p.episodes += 1; }
    });
    return Object.values(map).sort((x, y) => y.days - x.days || x.name.localeCompare(y.name));
  }, [sickness, today, yearAgo]);

  const sorted = [...sickness].sort((a, b) => (a.dateFrom < b.dateFrom ? 1 : a.dateFrom > b.dateFrom ? -1 : 0));
  const canAdd = name && from && to;

  // Lateness: every time someone is late is its own record.
  const monthStart = `${today.slice(0, 7)}-01`;
  const latePeople = useMemo(() => {
    const map = {};
    STAFF_HOLIDAY_NAMES.forEach((n) => { map[n] = { name: n, year: 0, month: 0, today: 0 }; });
    lateness.forEach((l) => {
      const p = (map[l.name] = map[l.name] || { name: l.name, year: 0, month: 0, today: 0 });
      if (l.date >= yearAgo && l.date <= today) p.year += 1;
      if (l.date >= monthStart && l.date <= today) p.month += 1;
      if (l.date === today) p.today += 1;
    });
    return Object.values(map).sort((x, y) => y.year - x.year || x.name.localeCompare(y.name));
  }, [lateness, today, yearAgo, monthStart]);
  const lateSorted = [...lateness].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const markLate = (who, date, minutes, notes) => {
    if (!who || !date) return;
    addLateness(who, date, minutes, notes);
  };
  const addLateFromForm = () => {
    const mins = parseInt(lMins, 10);
    markLate(lWho, lDate, Number.isFinite(mins) && mins > 0 ? mins : null, lNotes.trim());
    setLWho(""); setLMins(""); setLNotes(""); setLDate(todayISO());
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
          <Thermometer size={16} color="var(--amber)" /> Sickness
        </div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 14 }}>
          Every employee, workshop and office. Record the first and last day off — weekends aren't counted.
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "end", marginBottom: 16 }}>
          <div>
            <label className="wb-label">Who</label>
            <select className="wb-select" style={{ width: 160 }} value={name} onChange={(e) => setName(e.target.value)}>
              <option value="">Select…</option>
              {STAFF_HOLIDAY_NAMES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div><label className="wb-label">First day off</label><input type="date" className="wb-input" value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></div>
          <div><label className="wb-label">Last day off</label><input type="date" className="wb-input" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <div style={{ flex: 1, minWidth: 180 }}><label className="wb-label">Notes (optional)</label><input className="wb-input" placeholder="e.g. flu, back at work Thursday" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          <button className="wb-btn" disabled={!canAdd} style={!canAdd ? { opacity: 0.5, cursor: "not-allowed" } : {}} onClick={add}><Plus size={13} /> Add sickness</button>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="wb-table">
            <thead><tr><th>Name</th><th>From</th><th>To</th><th>Days (Mon-Fri)</th><th>Notes</th><th></th></tr></thead>
            <tbody>
              {sorted.map((s) => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 600 }}>
                    <span style={{ width: 9, height: 9, borderRadius: "50%", background: holidayColor(s.name), display: "inline-block", marginRight: 7 }} />
                    {s.name}{today >= s.dateFrom && today <= s.dateTo && <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 700, color: "var(--red)" }}>OFF NOW</span>}
                  </td>
                  <td className="wh-mono">{fmtDate(s.dateFrom)}</td>
                  <td className="wh-mono">{fmtDate(s.dateTo)}</td>
                  <td className="wh-mono">{weekdayCount(s.dateFrom, s.dateTo)}</td>
                  <td style={{ fontSize: 12, color: "var(--muted)" }}>{s.notes}</td>
                  <td><button onClick={() => { if (confirm(`Delete ${s.name}'s sickness record (${fmtDate(s.dateFrom)})?`)) removeSickness(s.id); }} title="Delete" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={14} /></button></td>
                </tr>
              ))}
              {sorted.length === 0 && <tr><td colSpan={6} style={{ textAlign: "center", color: "var(--muted)", padding: 20 }}>No sickness recorded yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
          <Clock size={16} color="var(--amber)" /> Late
        </div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 12 }}>
          Tap a name to mark them late today — every time counts. Use the form below for another day, to add how many minutes, or a note.
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 8, marginBottom: 16 }}>
          {latePeople.map((p) => (
            <button key={p.name} className="wb-btn" onClick={() => markLate(p.name, todayISO(), null, "")} title={`Mark ${p.name} late today`}
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, textAlign: "left", padding: "8px 10px" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 600 }}>
                <span style={{ width: 9, height: 9, borderRadius: "50%", background: holidayColor(p.name), display: "inline-block", flexShrink: 0 }} />
                {p.name}{p.today > 0 && <span style={{ fontSize: 10, fontWeight: 700, color: "var(--red)" }}>LATE TODAY{p.today > 1 ? ` ×${p.today}` : ""}</span>}
              </span>
              <span className="wh-mono" style={{ fontSize: 11, opacity: 0.85 }}>{p.month} this month · {p.year} in 12 mo</span>
            </button>
          ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "end", marginBottom: 16 }}>
          <div>
            <label className="wb-label">Who</label>
            <select className="wb-select" style={{ width: 160 }} value={lWho} onChange={(e) => setLWho(e.target.value)}>
              <option value="">Select…</option>
              {STAFF_HOLIDAY_NAMES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div><label className="wb-label">Date</label><input type="date" className="wb-input" value={lDate} onChange={(e) => setLDate(e.target.value)} /></div>
          <div><label className="wb-label">Minutes late (optional)</label><input type="number" min="1" className="wb-input" style={{ width: 130 }} placeholder="e.g. 20" value={lMins} onChange={(e) => setLMins(e.target.value)} /></div>
          <div style={{ flex: 1, minWidth: 180 }}><label className="wb-label">Notes (optional)</label><input className="wb-input" placeholder="e.g. rang ahead, car trouble" value={lNotes} onChange={(e) => setLNotes(e.target.value)} /></div>
          <button className="wb-btn" disabled={!lWho || !lDate} style={!lWho || !lDate ? { opacity: 0.5, cursor: "not-allowed" } : {}} onClick={addLateFromForm}><Plus size={13} /> Mark late</button>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="wb-table">
            <thead><tr><th>Name</th><th>Date</th><th>Minutes late</th><th>Notes</th><th></th></tr></thead>
            <tbody>
              {lateSorted.map((l) => (
                <tr key={l.id}>
                  <td style={{ fontWeight: 600 }}>
                    <span style={{ width: 9, height: 9, borderRadius: "50%", background: holidayColor(l.name), display: "inline-block", marginRight: 7 }} />
                    {l.name}
                  </td>
                  <td className="wh-mono">{fmtDate(l.date)}</td>
                  <td className="wh-mono">{l.minutes ? `${l.minutes} min` : "—"}</td>
                  <td style={{ fontSize: 12, color: "var(--muted)" }}>{l.notes}</td>
                  <td><button onClick={() => { if (confirm(`Delete ${l.name}'s late mark (${fmtDate(l.date)})?`)) removeLateness(l.id); }} title="Delete" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={14} /></button></td>
                </tr>
              ))}
              {lateSorted.length === 0 && <tr><td colSpan={5} style={{ textAlign: "center", color: "var(--muted)", padding: 20 }}>Nobody marked late yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Last 12 months by person</div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 10 }}>Working days off sick and number of separate absences.</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 8 }}>
          {people.map((p) => (
            <div key={p.name} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, background: "var(--panel2)", borderRadius: 6, padding: "6px 10px" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <span style={{ width: 9, height: 9, borderRadius: "50%", background: holidayColor(p.name), display: "inline-block", flexShrink: 0 }} />
                {p.name}{p.offToday && <span style={{ fontSize: 10, fontWeight: 700, color: "var(--red)" }}>OFF</span>}
              </span>
              <span className="wh-mono" style={{ fontWeight: 700 }}>{p.days} day{p.days !== 1 ? "s" : ""} · {p.episodes} absence{p.episodes !== 1 ? "s" : ""}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function HolidaysTab({ holidays, addHoliday, removeHoliday, setHolidayPaid, staffStartDates = {}, setStaffStartDate }) {
  const [name, setName] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [paid, setPaid] = useState(true);

  const add = () => {
    if (!name.trim() || !from || !to) return;
    addHoliday(name.trim(), from, to < from ? from : to, paid);
    setName(""); setFrom(""); setTo(""); setPaid(true);
  };

  const sorted = [...holidays].sort((a, b) => (a.dateFrom < b.dateFrom ? -1 : 1));

  // Weekdays only per entry — a Sat-Sun either side of a booked week
  // doesn't cost a day, since nobody's rostered to work them anyway.
  // Each person gets HOLIDAY_ENTITLEMENT days in the holiday year (1 Aug -
  // 31 Jul), accrued per full month worked; the Christmas shutdown and every
  // other booked holiday come out of it. A holiday spanning the year end is
  // split at the boundary.
  const yearStart = holidayYearStart();
  const yearEnd = `${Number(yearStart.slice(0, 4)) + 1}-07-31`;
  const yearLabel = `${yearStart.slice(0, 4)}/${yearEnd.slice(2, 4)}`;
  const tally = useMemo(() => {
    const totals = {};
    const unpaidTotals = {};
    STAFF_HOLIDAY_NAMES.forEach((n) => { totals[n] = 0; unpaidTotals[n] = 0; });
    holidays.forEach((h) => {
      const from = h.dateFrom < yearStart ? yearStart : h.dateFrom;
      const to = h.dateTo > yearEnd ? yearEnd : h.dateTo;
      if (from > to) return;
      // Unpaid leave doesn't come off the paid allowance — tallied separately.
      if (h.paid === false) unpaidTotals[h.name] = (unpaidTotals[h.name] || 0) + weekdayCount(from, to);
      else totals[h.name] = (totals[h.name] || 0) + weekdayCount(from, to);
    });
    return Object.entries(totals).map(([person, used]) => {
      const startDate = staffStartDates[person.toLowerCase()] || "";
      const start = startDate || yearStart;
      const accrued = +(fullMonthsWorked(start < yearStart ? yearStart : start, yearStart) * (entitlementFor(person) / 12)).toFixed(2);
      return { person, used, unpaid: unpaidTotals[person] || 0, accrued, balance: +(accrued - used).toFixed(2), startDate, entitlement: entitlementFor(person) };
    }).sort((a, b) => b.used - a.used);
  }, [holidays, yearStart, yearEnd, staffStartDates]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Start dates</div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 10 }}>
          The day each person started — holiday only accrues from this date (2.33 days per full month worked). Saves as soon as you pick a date.
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {STAFF_HOLIDAY_NAMES.map((n) => {
            const v = staffStartDates[n.toLowerCase()] || "";
            return (
              <div key={n}>
                <label className="wb-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: holidayColor(n), display: "inline-block" }} />{n}
                </label>
                <input type="date" className="wb-input" style={{ width: 160 }} value={v} onChange={(e) => setStaffStartDate && setStaffStartDate(n, e.target.value)} />
                {!v && <div style={{ fontSize: 10, color: "var(--amber2)", marginTop: 2 }}>not set — assuming 1 Aug</div>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 14, display: "flex", alignItems: "center", gap: 8 }}>
          <Sun size={16} color="var(--amber)" /> Holidays
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "end", marginBottom: 16 }}>
          <div><label className="wb-label">Name</label><input className="wb-input" style={{ width: 160 }} list="staff-holiday-names" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chris" /><datalist id="staff-holiday-names">{STAFF_HOLIDAY_NAMES.map((n) => <option key={n} value={n} />)}</datalist></div>
          <div><label className="wb-label">From</label><input type="date" className="wb-input" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className="wb-label">To</label><input type="date" className="wb-input" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, cursor: "pointer", paddingBottom: 9 }}>
            <input type="checkbox" style={{ width: 18, height: 18, cursor: "pointer" }} checked={!paid} onChange={(e) => setPaid(!e.target.checked)} />
            Unpaid leave
          </label>
          <button className="wb-btn" disabled={!name.trim() || !from || !to} style={!name.trim() || !from || !to ? { opacity: 0.5, cursor: "not-allowed" } : {}} onClick={add}>
            <Plus size={13} /> Add holiday
          </button>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="wb-table">
            <thead><tr><th>Name</th><th>From</th><th>To</th><th>Days (Mon-Fri)</th><th>Unpaid leave</th><th></th></tr></thead>
            <tbody>
              {sorted.map((h) => (
                <tr key={h.id}>
                  <td style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 7 }}>
                    <span style={{ width: 9, height: 9, borderRadius: "50%", background: holidayColor(h.name), display: "inline-block", flexShrink: 0 }} />
                    {h.name}
                  </td>
                  <td className="wh-mono">{fmtDate(h.dateFrom)}</td>
                  <td className="wh-mono">{fmtDate(h.dateTo)}</td>
                  <td className="wh-mono">{weekdayCount(h.dateFrom, h.dateTo)}</td>
                  <td style={{ textAlign: "center" }}>
                    <input
                      type="checkbox" style={{ width: 18, height: 18, cursor: "pointer", accentColor: "var(--red)" }}
                      checked={h.paid === false}
                      onChange={(e) => setHolidayPaid && setHolidayPaid(h.id, !e.target.checked)}
                      title={h.paid === false ? "Unpaid leave — untick to make it paid holiday" : "Paid holiday — tick if this is unpaid leave"}
                    />
                  </td>
                  <td><button onClick={() => removeHoliday(h.id)} title="Delete holiday" style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={14} /></button></td>
                </tr>
              ))}
              {sorted.length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: "center", color: "var(--muted)", padding: 20 }}>No holidays booked in yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {tally.length > 0 && (
        <div className="wb-panel">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Holiday allowance {yearLabel} — {HOLIDAY_ENTITLEMENT} days a year (Sam, part time: {entitlementFor("sam")})</div>
          <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 10 }}>
            Holiday year runs 1 Aug – 31 Jul. Days accrue at one twelfth of the yearly allowance per full month worked ({(HOLIDAY_ENTITLEMENT / 12).toFixed(2)} a month on {HOLIDAY_ENTITLEMENT}, {(entitlementFor("sam") / 12).toFixed(2)} for Sam). Mon-Fri days of paid holiday booked, including the Christmas shutdown (28–31 Dec), come off the allowance; unpaid leave doesn't.
            Balance = accrued to date minus days booked — it dips negative while holiday is booked ahead of being earned.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 8 }}>
            {tally.map(({ person, used: days, unpaid, accrued, balance, startDate, entitlement }) => (
              <div key={person} style={{ fontSize: 13, background: "var(--panel2)", borderRadius: 6, padding: "6px 10px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    <span style={{ width: 9, height: 9, borderRadius: "50%", background: holidayColor(person), display: "inline-block", flexShrink: 0 }} />
                    {person}
                  </span>
                  <span className="wh-mono" style={{ textAlign: "right", lineHeight: 1.4 }}>
                    <span style={{ fontWeight: 700, color: days > entitlement ? "var(--red)" : undefined }}>{days} of {entitlement} booked</span>
                    <span style={{ display: "block", fontSize: 11, color: balance < 0 ? "var(--red)" : "var(--muted)" }}>accrued {accrued} · balance {balance}</span>
                    {unpaid > 0 && <span style={{ display: "block", fontSize: 11, fontWeight: 700, color: "var(--red)" }}>+ {unpaid} unpaid day{unpaid !== 1 ? "s" : ""}</span>}
                  </span>
                </div>
                <div style={{ marginTop: 6, fontSize: 11, color: startDate ? "var(--muted)" : "var(--amber2)" }}>
                  {startDate ? `Started ${fmtDate(startDate)}` : "No start date — set at the top of this page (assuming 1 Aug)"}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Requests submitted through the public /book form — the daily cap and
// week's-notice rule are already enforced before a request ever lands here,
// so everything visible has passed those checks; this is purely "does
// office want to accept it". A request whose requirements mention a chain
// job and lands within 2 days of another chain job's span gets a warning
// badge, since that's the one case worth a closer look even within capacity.
function BookingRequestsTab({ requests, jobTypes, bookings, holidays, onAccept, onDecline, onDelete, onOfferDate, onConfirmHold, onClearRequest, onRefresh }) {
  // Which request has its "offer another date" panel open, and the date picked.
  const [offerId, setOfferId] = useState(null);
  const [offerDate, setOfferDate] = useState("");
  const overlapsChainJob = (req) => {
    const isChainRequest = (req.requirements || []).some((r) => r.toLowerCase().includes("chain"));
    if (!isChainRequest) return false;
    return bookings.some((b) => {
      const jt = jobTypes.find((j) => j.id === b.jobTypeId);
      const extraJts = (b.extraJobTypeIds || []).map((id) => jobTypes.find((j) => j.id === id));
      if (!isTimingChainReplacement(jt) && !extraJts.some(isTimingChainReplacement)) return false;
      return bookingDates(b).some((d) => req.date >= addDaysISO(d, -2) && req.date <= addDaysISO(d, 2));
    });
  };

  // Both technicians off already stops the request ever reaching this list
  // (the public form refuses it outright — see /api/public/book) — so in
  // practice this only ever fires for the one-off case, cutting that day's
  // capacity to 2 rather than blocking it, worth a closer look.
  const TECHS = ["Ernesto", "Ervin"];
  const techsOffFor = (req, date = req.date) => {
    const off = new Set();
    holidays.forEach((h) => {
      if (date >= h.dateFrom && date <= h.dateTo) {
        TECHS.forEach((t) => { if (h.name.toLowerCase().includes(t.toLowerCase())) off.add(t); });
      }
    });
    return [...off];
  };

  return (
    <div className="wb-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}>
          <Inbox size={16} color="var(--amber)" /> Booking requests
        </div>
        <button className="wb-btn-ghost" style={{ padding: "6px 10px", minHeight: "auto" }} onClick={onRefresh}>Refresh</button>
      </div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 14 }}>
        Submitted through the public booking page — accept to add it to the diary as a real booking, or offer another date and we'll WhatsApp them. A request stays here until you confirm it.
      </div>
      {requests.length === 0 && (
        <div style={{ textAlign: "center", color: "var(--muted)", fontSize: 13, padding: "30px 0" }}>No pending requests.</div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {requests.map((req) => {
          const chainWarn = overlapsChainJob(req);
          const techsOff = techsOffFor(req);
          const warn = chainWarn || techsOff.length > 0;
          const held = diaryBookingFor(req, bookings);
          return (
            <div key={req.id} className="wb-panel" style={{ padding: 12, ...(warn ? { borderColor: "var(--red)" } : {}) }}>
              {req.is_ingenium && (
                <div style={{ fontSize: 11, fontWeight: 800, color: "#000", background: "#39ff14", borderRadius: 4, padding: "2px 8px", display: "inline-block", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Ingenium
                </div>
              )}
              {req.office_flags && (
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--amber, #f5a623)", display: "flex", alignItems: "center", gap: 4, marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  <AlertTriangle size={12} /> Needs your approval — {req.office_flags}
                </div>
              )}
              {req.is_emergency && (
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--red)", display: "flex", alignItems: "center", gap: 4, marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  <AlertTriangle size={12} /> Emergency — call to confirm
                </div>
              )}
              {req.is_non_runner && (
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--red)", display: "flex", alignItems: "center", gap: 4, marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  <AlertTriangle size={12} /> Non-runner
                </div>
              )}
              {req.needs_collection_quote && (
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--amber, #f5a623)", display: "flex", alignItems: "center", gap: 4, marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  <AlertTriangle size={12} /> Needs a quote to collect
                </div>
              )}
              {req.transport_type && req.transport_type !== "none" && (
                <div
                  style={{
                    fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", gap: 4, marginBottom: 8,
                    textTransform: "uppercase", letterSpacing: "0.04em",
                    color: req.transport_status === "approved" ? "var(--green, #5fb87a)" : req.transport_status === "declined" ? "var(--red)" : "var(--amber, #f5a623)",
                  }}
                >
                  <Truck size={12} />
                  {req.transport_type === "collect_deliver" ? "Collect & deliver" : "Collect only"}
                  {" — "}
                  {req.estimated_days ? `${req.estimated_days} days` : ""}
                  {" — transport "}
                  {req.transport_status === "approved" ? "confirmed" : req.transport_status === "declined" ? "declined" : "awaiting reply"}
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{req.name} <span style={{ color: "var(--muted)", fontWeight: 400 }}>— {req.business}</span></div>
                  <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                    {req.is_emergency ? (
                      <>1st choice {fmtDate(req.date)} · 2nd choice {req.second_date ? fmtDate(req.second_date) : "—"}</>
                    ) : (
                      <>{fmtDate(req.date)}{req.second_date ? ` · reserve ${fmtDate(req.second_date)}` : ""}</>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-end" }}>
                  {chainWarn && (
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--red)", display: "flex", alignItems: "center", gap: 4 }}>
                      <AlertTriangle size={12} /> Close to another chain job
                    </div>
                  )}
                  {techsOff.length > 0 && (
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--red)", display: "flex", alignItems: "center", gap: 4 }}>
                      <AlertTriangle size={12} /> {techsOff.join(" & ")} on holiday that day
                    </div>
                  )}
                </div>
              </div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8, display: "flex", flexDirection: "column", gap: 2 }}>
                {req.phone && <span><Phone size={10} style={{ display: "inline", marginRight: 4 }} />{req.phone}</span>}
                {req.email && <span><Mail size={10} style={{ display: "inline", marginRight: 4 }} />{req.email}</span>}
                {req.reg && <span><Car size={10} style={{ display: "inline", marginRight: 4 }} />{req.reg}</span>}
                {req.address && <span><MapPin size={10} style={{ display: "inline", marginRight: 4 }} />{req.address}</span>}
              </div>
              {req.symptoms && (
                <div style={{ marginTop: 8, fontSize: 12, background: "var(--panel2)", borderRadius: 6, padding: 8, whiteSpace: "pre-wrap" }}>
                  <strong>Symptoms:</strong> {req.symptoms}
                </div>
              )}
              {req.heard_from && (
                <div style={{ marginTop: 6, fontSize: 12, color: "var(--muted)" }}><strong>Heard about us:</strong> {req.heard_from}</div>
              )}
              {req.other_details && (
                <div style={{ marginTop: 8, fontSize: 12, background: "var(--panel2)", borderRadius: 6, padding: 8, whiteSpace: "pre-wrap" }}>
                  {req.other_details}
                </div>
              )}
              {(req.requirements || []).length > 0 && (
                <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {req.requirements.map((r) => <span key={r} className="wb-chip" style={{ marginTop: 0 }}>{r}</span>)}
                </div>
              )}
              {held && (
                <div style={{ marginTop: 10, padding: 8, borderRadius: 6, border: "1px solid var(--amber)", fontSize: 12, fontWeight: 700 }}>
                  {held.provisional
                    ? `Held in the diary on ${fmtDate(held.date)}: waiting for you to confirm`
                    : `Already booked in the diary on ${fmtDate(held.date)}`}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                {!held && <button className="wb-btn" style={{ padding: "8px 14px", minHeight: "auto" }} onClick={() => onAccept(req)}>Accept</button>}
                {held?.provisional && <button className="wb-btn" style={{ padding: "8px 14px", minHeight: "auto" }} onClick={() => onConfirmHold(req, held)}>Confirm {fmtDate(held.date)}</button>}
                {held && !held.provisional && <button className="wb-btn" style={{ padding: "8px 14px", minHeight: "auto" }} onClick={() => onClearRequest(req)}>Clear request</button>}
                <button className="wb-btn-ghost" style={{ padding: "8px 14px", minHeight: "auto" }} onClick={() => { setOfferId(offerId === req.id ? null : req.id); setOfferDate(""); }}>
                  <CalendarX size={13} /> Offer another date
                </button>
                <button className="wb-btn-ghost" style={{ padding: "8px 14px", minHeight: "auto", color: "var(--red)", marginLeft: "auto" }} onClick={() => onDelete(req)} title="Permanently delete this request — for duplicates">
                  <Trash2 size={13} /> Delete
                </button>
              </div>
              {offerId === req.id && (() => {
                const offerBusy = offerDate ? bookings.filter((b) => !b.customerCancelled && b.id !== held?.id && bookingDates(b).includes(offerDate)).length : 0;
                const offerOff = offerDate ? techsOffFor(req, offerDate) : [];
                return (
                  <div style={{ marginTop: 10, padding: 10, borderRadius: 6, background: "var(--panel2)", border: "1px solid var(--line)" }}>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Date we can do</div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <input type="date" className="wb-input" style={{ width: 170 }} min={todayISO()} value={offerDate} onChange={(e) => setOfferDate(e.target.value)} />
                      <button className="wb-btn" style={{ padding: "8px 14px", minHeight: "auto" }} disabled={!offerDate || !req.phone}
                        onClick={() => { onOfferDate(req, offerDate); setOfferId(null); setOfferDate(""); }}>
                        <MessageCircle size={13} /> Send WhatsApp
                      </button>
                    </div>
                    {offerDate && (
                      <div style={{ fontSize: 11, marginTop: 6, color: offerOff.length > 0 ? "var(--red)" : "var(--muted)" }}>
                        {fmtDate(offerDate)} — {offerBusy} booking{offerBusy !== 1 ? "s" : ""} already{offerOff.length > 0 ? ` · ${offerOff.join(" & ")} on holiday` : ""}
                      </div>
                    )}
                    {!req.phone && <div style={{ fontSize: 11, marginTop: 6, color: "var(--red)" }}>No phone number on this request, so it can't be sent by WhatsApp.</div>}
                    <div style={{ fontSize: 11, marginTop: 8 }}>
                      <button onClick={() => onDecline(req)} style={{ background: "none", border: "none", padding: 0, color: "var(--muted)", cursor: "pointer", textDecoration: "underline", fontSize: 11 }}>
                        or decline without offering a date
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Every stock correction, order amendment, or cancelled order — and the
// reason given for it — so if a figure looks wrong later there's a record
// of what changed and why, rather than a silent edit. Read-only here; the
// entries themselves are written by the actions that trigger them (Stock
// tab's Correct/Cancel/order-edit controls), each gated on promptReason.
function AuditLogTab({ auditLog }) {
  return (
    <div className="wb-panel">
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
        <History size={16} color="var(--amber)" /> Corrections & deletions
      </div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 14 }}>
        Every stock correction, order amendment, or cancelled order requires a reason — this is the record of what changed and why.
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="wb-table">
          <thead><tr><th>Date</th><th>What changed</th><th>Reason given</th></tr></thead>
          <tbody>
            {auditLog.map((a) => (
              <tr key={a.id}>
                <td className="wh-mono" style={{ whiteSpace: "nowrap" }}>{new Date(a.createdAt).toLocaleString("en-GB")}</td>
                <td>{a.summary}</td>
                <td>{a.reason}</td>
              </tr>
            ))}
            {auditLog.length === 0 && (
              <tr><td colSpan={3} style={{ textAlign: "center", color: "var(--muted)", padding: 20 }}>No corrections or deletions logged yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SettingsTab({ settings, updateSettingsField }) {
  const updateCompany = (idx, field, val) => { const list = [...settings.transportCompanies]; list[idx] = { ...list[idx], [field]: val }; updateSettingsField({ transportCompanies: list }); };
  const addCompany = () => updateSettingsField({ transportCompanies: [...settings.transportCompanies, { name: "New transport company", email: "" }] });
  const removeCompany = (idx) => updateSettingsField({ transportCompanies: settings.transportCompanies.filter((_, i) => i !== idx) });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 560 }}>
      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12 }}>Workshop & collection</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div><label className="wb-label">Workshop postcode</label><input className="wb-input" value={settings.workshopPostcode} onChange={(e) => updateSettingsField({ workshopPostcode: e.target.value.toUpperCase() })} /></div>
          <div><label className="wb-label">"How collection works" page URL</label><input className="wb-input" placeholder="https://..." value={settings.collectionInfoUrl} onChange={(e) => updateSettingsField({ collectionInfoUrl: e.target.value })} /></div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
            <input type="checkbox" checked={settings.vatRegistered} onChange={(e) => updateSettingsField({ vatRegistered: e.target.checked })} /> VAT registered
          </label>
        </div>
      </div>
      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Monthly target</div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 12 }}>Gross invoice sales target per month — shown as progress on the Profitability tab, and drives the daily pace target on the Forecast tab.</div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <div><label className="wb-label">Target £ per month</label><input type="number" step="100" className="wb-input" style={{ maxWidth: 160 }} value={settings.monthlyTarget} onChange={(e) => updateSettingsField({ monthlyTarget: parseFloat(e.target.value) || 0 })} /></div>
          <div><label className="wb-label">Working days per month</label><input type="number" step="1" className="wb-input" style={{ maxWidth: 160 }} value={settings.workingDaysPerMonth} onChange={(e) => updateSettingsField({ workingDaysPerMonth: parseFloat(e.target.value) || 0 })} /></div>
        </div>
      </div>
      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Non-productives cost</div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 12 }}>Monthly cost of non-productive time — shown as a deduction against gross profit on the Profitability tab.</div>
        <div><label className="wb-label">£ per month</label><input type="number" step="100" className="wb-input" style={{ maxWidth: 160 }} value={settings.nonProductivesCost} onChange={(e) => updateSettingsField({ nonProductivesCost: parseFloat(e.target.value) || 0 })} /></div>
      </div>
      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Transport companies</div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 12 }}>Used for the transport quote request email.</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {settings.transportCompanies.map((c, idx) => (
            <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 32px", gap: 8 }}>
              <input className="wb-input" value={c.name} onChange={(e) => updateCompany(idx, "name", e.target.value)} placeholder="Company name" />
              <input className="wb-input" value={c.email} onChange={(e) => updateCompany(idx, "email", e.target.value)} placeholder="quotes@company.co.uk" />
              <button onClick={() => removeCompany(idx)} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={14} /></button>
            </div>
          ))}
        </div>
        <button className="wb-btn-ghost" style={{ marginTop: 10 }} onClick={addCompany}><Plus size={13} /> Add transport company</button>
      </div>
      <div className="wb-panel">
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Transport pricing contact</div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 12 }}>
          Who "Transport required" on a booking sends a WhatsApp price-check to, and who a Timing Chain Specialists
          public collection/delivery request emails for a yes/no.
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
          <input className="wb-input" value={settings.transportContactName} onChange={(e) => updateSettingsField({ transportContactName: e.target.value })} placeholder="Name" />
          <input className="wb-input" value={settings.transportContactPhone} onChange={(e) => updateSettingsField({ transportContactPhone: e.target.value })} placeholder="Phone, e.g. 07911 123456" />
          <input className="wb-input" type="email" value={settings.transportContactEmail} onChange={(e) => updateSettingsField({ transportContactEmail: e.target.value })} placeholder="Email, for collection requests" />
        </div>
      </div>
    </div>
  );
}

// A date/slot offered to a customer who hasn't confirmed yet — deliberately
// much lighter than the full New Booking form (no contact details, price,
// or symptoms, none of which exist at this stage) and saved with
// provisional:true so it renders white on the calendar (see the .wb-chip
// override below) instead of the usual status colours, making it obvious
// at a glance which slots are only tentatively held. A provisional booking
// is a real row in `bookings` like any other — it still counts toward
// that day so office doesn't double-book it — and can be filled in and
// unmarked later via the ordinary Edit booking flow.
// Past customers, one row per car (reg) — the most recent real booking wins so
// the contact details and vehicle are the latest we have. Provisional holds
// and cancelled jobs with no customer name are ignored.
const pastCustomerRows = (bookings) => {
  const byKey = new Map();
  [...bookings]
    .filter((b) => !b.provisional && (b.customerName || "").trim() && !/^awaiting form reply/i.test(b.customerName))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .forEach((b) => {
      const key = (b.reg || "").replace(/\s+/g, "").toUpperCase() || `ph:${(b.phone || "").replace(/\D/g, "")}` || b.id;
      byKey.set(key, { ...b, jobsCount: (byKey.get(key)?.jobsCount || 0) + 1 });
    });
  return [...byKey.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
};

// "Rebook" — pick a past customer (or arrive from a booking card with one
// already chosen), see their details + reg, and just say which day and what
// for. Saves a normal booking the same way New booking does.
function RebookModal({ bookings, jobTypes, brands, parts, stockRows, defaultDate, seed, onClose, onSave }) {
  const customers = useMemo(() => pastCustomerRows(bookings), [bookings]);
  const [chosen, setChosen] = useState(seed || null);
  const [q, setQ] = useState("");
  const [date, setDate] = useState(defaultDate || todayISO());
  const [jobTypeId, setJobTypeId] = useState("");
  const [price, setPrice] = useState("");
  const [days, setDays] = useState(MIN_BOOKING_DAYS);
  const [notes, setNotes] = useState("");
  const term = q.trim().toLowerCase().replace(/\s+/g, "");
  const matches = useMemo(() => {
    if (!term) return customers.slice(0, 12);
    return customers.filter((c) =>
      [c.customerName, c.reg, c.phone, c.vehicleModel].some((v) => (v || "").toLowerCase().replace(/\s+/g, "").includes(term))
    ).slice(0, 12);
  }, [customers, term]);
  const jobName = (id) => jobTypes.find((j) => j.id === id)?.name || "";
  const pickJobType = (id) => {
    setJobTypeId(id);
    const jt = jobTypes.find((j) => j.id === id);
    const std = offerPrice(id, date) ?? jt?.standardPrice;
    setPrice(std != null ? String(std) : "");
    const def = defaultDaysForJobType(jt, brands);
    if (def) setDays(def);
  };
  const canSave = chosen && date && jobTypeId;
  const save = () => {
    const jt = jobTypes.find((j) => j.id === jobTypeId);
    const jobValue = parseFloat(price) || 0;
    const payload = {
      customerName: chosen.customerName, phone: chosen.phone || "", email: chosen.email || "", reg: chosen.reg || "",
      symptoms: notes.trim(), heardFrom: chosen.heardFrom || "Repeat customer", business: chosen.business || BUSINESSES[0],
      jobTypeId, extraJobTypeIds: [], extraParts: [], bomQtyOverrides: [], customParts: [], date, days, vehicleModel: chosen.vehicleModel || "",
      provisional: false, notifyIfEarlierSlot: false,
      pickupRequired: (chosen.business || "") === "Timing Chain Specialists" ? true : false, pickupAddress: chosen.pickupAddress || "", postcode: chosen.postcode || "",
      distanceMiles: typeof chosen.distanceMiles === "number" ? chosen.distanceMiles : null,
      paymentMethod: "", jobValue, jobTypePrices: [{ jobTypeId, price: jobValue }],
      labourCost: defaultLabourCostForJobType(jt, brands) ?? 0, transportCost: 0,
    };
    if (stockRows) {
      const short = fullBookingBom(payload, jobTypes)
        .map((l) => {
          const row = stockRows.find((r) => r.id === l.partId);
          if (!row || row.availableAfterUpcoming >= l.qty) return null;
          return `${row.name}: need ${l.qty}, only ${Math.max(0, row.availableAfterUpcoming)} available (stock + on order, after other bookings)`;
        })
        .filter(Boolean);
      if (short.length > 0 && !window.confirm(`This booking needs parts that aren't fully covered right now:\n\n${short.join("\n")}\n\nHave these been ordered? Continue anyway?`)) return;
    }
    onSave(payload);
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}><RotateCcw size={16} /> Rebook a customer</div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          {!chosen ? (
            <>
              <div>
                <label className="wb-label">Find a past customer</label>
                <input className="wb-input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, reg or phone number" />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 320, overflowY: "auto" }}>
                {matches.length === 0 && <div style={{ fontSize: 12, color: "var(--muted)" }}>No past customers match that.</div>}
                {matches.map((c) => (
                  <button key={c.id} onClick={() => setChosen(c)} className="wb-btn-ghost" style={{ textAlign: "left", justifyContent: "flex-start", flexDirection: "column", alignItems: "flex-start", gap: 2, padding: "8px 10px" }}>
                    <span style={{ fontWeight: 600 }}>{c.customerName} <span style={{ fontWeight: 400, color: "var(--muted)" }}>· {c.reg || "no reg"}</span></span>
                    <span style={{ fontSize: 11, color: "var(--muted)" }}>{[c.vehicleModel, jobName(c.jobTypeId), `last in ${fmtDate(c.date)}`].filter(Boolean).join(" · ")}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div style={{ border: "1px solid var(--line)", borderRadius: 8, padding: 12, fontSize: 13, lineHeight: 1.6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{chosen.customerName}</div>
                  <button className="wb-btn-ghost" style={{ padding: "2px 8px", fontSize: 11 }} onClick={() => setChosen(null)}>Change</button>
                </div>
                <div><span style={{ color: "var(--muted)" }}>Reg:</span> <strong>{chosen.reg || "—"}</strong>{chosen.vehicleModel ? ` · ${chosen.vehicleModel}` : ""}</div>
                <div><span style={{ color: "var(--muted)" }}>Phone:</span> {chosen.phone || "—"}</div>
                {chosen.email && <div><span style={{ color: "var(--muted)" }}>Email:</span> {chosen.email}</div>}
                <div style={{ fontSize: 11, color: "var(--muted)" }}>Last in {fmtDate(chosen.date)}{jobName(chosen.jobTypeId) ? ` for ${jobName(chosen.jobTypeId)}` : ""}</div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div><label className="wb-label">Day coming in</label><input type="date" className="wb-input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
                <div><label className="wb-label">Working days</label><input type="number" min={MIN_BOOKING_DAYS} className="wb-input" value={days} onChange={(e) => setDays(Math.max(MIN_BOOKING_DAYS, parseInt(e.target.value) || MIN_BOOKING_DAYS))} /></div>
              </div>
              <div>
                <label className="wb-label">What for</label>
                <select className="wb-select" value={jobTypeId} onChange={(e) => pickJobType(e.target.value)}>
                  <option value="">Select…</option>
                  {pickableJobTypes(jobTypes).map((jt) => <option key={jt.id} value={jt.id}>{jt.name}</option>)}
                </select>
              </div>
              <div>
                <label className="wb-label">Price £ (inc VAT)</label>
                <input type="number" min="0" step="0.01" className="wb-input" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="fills in when you pick the job" />
              </div>
              <div>
                <label className="wb-label">Notes (optional)</label>
                <input className="wb-input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything to note for this visit" />
              </div>
            </>
          )}
        </div>
        <div style={{ padding: 16, borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="wb-btn-ghost" onClick={onClose}>Cancel</button>
          <button className="wb-btn" disabled={!canSave} style={!canSave ? { opacity: 0.5, cursor: "not-allowed" } : {}} onClick={save}>Book in</button>
        </div>
      </div>
    </div>
  );
}

function ProvisionalBookingModal({ jobTypes, brands, defaultDate, onClose, onSave }) {
  const [business, setBusiness] = useState(BUSINESSES[0]);
  const [reg, setReg] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [jobTypeId, setJobTypeId] = useState("");
  const [date, setDate] = useState(defaultDate || todayISO());
  const [days, setDays] = useState(MIN_BOOKING_DAYS);
  // Retail price (inc VAT) — fills in with the job type's standard price (the
  // same price shown on the website) the moment a job type is picked, and can
  // be overtyped.
  const [price, setPrice] = useState("");
  const pickJobType = (id) => {
    setJobTypeId(id);
    // Christmas offer price (see lib/offers.js) while it runs, otherwise the standard price
    const std = offerPrice(id, date) ?? jobTypes.find((j) => j.id === id)?.standardPrice;
    setPrice(std != null ? String(std) : "");
  };

  const canSave = reg.trim() && jobTypeId && date;

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}><Bookmark size={16} /> Provisional booking</div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            For a date you've offered but the customer hasn't confirmed — holds the slot on the calendar in white so you don't forget it or overbook the day.
          </div>
          <div><label className="wb-label">Business</label><select className="wb-select" value={business} onChange={(e) => setBusiness(e.target.value)}>{BUSINESSES.map((b) => <option key={b} value={b}>{b}</option>)}</select></div>
          <div><label className="wb-label">Registration</label><input className="wb-input" value={reg} onChange={(e) => setReg(e.target.value.toUpperCase())} placeholder="e.g. YH19 KLM" /></div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label className="wb-label">Make</label>
              <select className="wb-select" value={make} onChange={(e) => setMake(e.target.value)}>
                <option value="">Not set</option>
                {brands.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
              </select>
            </div>
            <div><label className="wb-label">Model</label><input className="wb-input" value={model} onChange={(e) => setModel(e.target.value)} placeholder="e.g. Discovery Sport" /></div>
          </div>
          <div>
            <label className="wb-label">Job type</label>
            <select className="wb-select" value={jobTypeId} onChange={(e) => pickJobType(e.target.value)}>
              <option value="">Select…</option>
              {pickableJobTypes(jobTypes).map((jt) => <option key={jt.id} value={jt.id}>{jt.name}</option>)}
            </select>
          </div>
          <div>
            <label className="wb-label">Retail price £ (inc VAT)</label>
            <input type="number" min="0" step="0.01" className="wb-input" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="fills in when you pick the job type" />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div><label className="wb-label">Date offered</label><input type="date" className="wb-input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div><label className="wb-label">Working days</label><input type="number" min={MIN_BOOKING_DAYS} className="wb-input" value={days} onChange={(e) => setDays(Math.max(MIN_BOOKING_DAYS, parseInt(e.target.value) || MIN_BOOKING_DAYS))} /></div>
          </div>
        </div>
        <div style={{ padding: 16, borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="wb-btn-ghost" onClick={onClose}>Cancel</button>
          <button
            className="wb-btn" disabled={!canSave} style={!canSave ? { opacity: 0.5, cursor: "not-allowed" } : {}}
            onClick={() => onSave({
              business, reg: reg.trim(), vehicleModel: [make, model.trim()].filter(Boolean).join(" ").trim(),
              customerName: reg.trim(), phone: "", email: "", symptoms: "", jobTypeId, date, days,
              jobValue: parseFloat(price) || 0, labourCost: 0, transportCost: 0,
              jobTypePrices: parseFloat(price) > 0 ? [{ jobTypeId, price: parseFloat(price) }] : [],
              pickupRequired: false, pickupAddress: "", postcode: "", distanceMiles: null,
              provisional: true,
            })}
          >Save provisional</button>
        </div>
      </div>
    </div>
  );
}

// One-off jobs typed straight onto a booking ("Other — type the job…") are stored as
// ordinary job types with a jt_custom_ id and no recipe, so they show up everywhere a
// job name does (cards, job card, invoice) — but are kept out of every job-type picker
// and the Job Types tab so they don't clutter the list.
const isCustomJobTypeId = (id) => String(id || "").startsWith("jt_custom_");
const pickableJobTypes = (jts, keepId) => (jts || []).filter((j) => !isCustomJobTypeId(j.id) || j.id === keepId);

// initialValues prefills a brand-new booking (e.g. from an accepted public
// booking request) without treating it as an edit of an existing one — kept
// separate from `booking` so onSave/the "Save changes" vs "Save booking"
// label still key off whether this is a genuine edit.
function NewBookingModal({ jobTypes, parts, settings, brands, defaultDate, booking, initialValues, onClose: onCloseProp, onSave, stockRows, onSetLabourHours, customJobTypes }) {
  const [labourPromptFor, setLabourPromptFor] = useState(null);
  const partsIndex = useMemo(() => Object.fromEntries(parts.map((p) => [p.id, p.name])), [parts]);
  const [pasteText, setPasteText] = useState("");
  const [customerName, setCustomerName] = useState(booking?.customerName || initialValues?.customerName || "");
  const [phone, setPhone] = useState(booking?.phone || initialValues?.phone || "");
  const [email, setEmail] = useState(booking?.email || initialValues?.email || "");
  const [reg, setReg] = useState(booking?.reg || initialValues?.reg || "");
  const [provisional, setProvisional] = useState(booking?.provisional || false);
  const [notifyIfEarlierSlot, setNotifyIfEarlierSlot] = useState(booking?.notifyIfEarlierSlot || false);
  const [beltChainStatus, setBeltChainStatus] = useState("idle"); // idle | loading | done | error
  const [beltChainResult, setBeltChainResult] = useState(null);
  const [beltChainError, setBeltChainError] = useState("");
  const [symptoms, setSymptoms] = useState(booking?.symptoms || initialValues?.symptoms || "");
  const [heardFrom, setHeardFrom] = useState(booking?.heardFrom || initialValues?.heardFrom || "");
  const [business, setBusiness] = useState(booking?.business || initialValues?.business || BUSINESSES[0]);
  const [jobTypeId, setJobTypeId] = useState(booking?.jobTypeId || initialValues?.jobTypeId || pickableJobTypes(jobTypes)[0]?.id || "");
  // "Other — type the job…": customMode is the box waiting for the name; sessionCustomId is a one-off job
  // created in this open form (removed again if the form is cancelled or another job is picked).
  const [customMode, setCustomMode] = useState(false);
  const [customJobName, setCustomJobName] = useState(() => (isCustomJobTypeId(booking?.jobTypeId) ? jobTypes.find((j) => j.id === booking.jobTypeId)?.name || "" : ""));
  const [sessionCustomId, setSessionCustomId] = useState(null);
  const [customBusy, setCustomBusy] = useState(false);
  const commitCustomJob = async () => {
    const name = customJobName.trim();
    if (!name || !customJobTypes || customBusy) return;
    setCustomBusy(true);
    try {
      if (isCustomJobTypeId(jobTypeId)) await customJobTypes.rename(jobTypeId, name);
      else { const id = await customJobTypes.create(name); setJobTypeId(id); setSessionCustomId(id); setCustomMode(false); setExtraJobTypeIds((prev) => prev.filter((x) => x !== id)); }
    } finally { setCustomBusy(false); }
  };
  const onClose = () => { if (sessionCustomId && customJobTypes) customJobTypes.remove(sessionCustomId); onCloseProp(); };
  const [extraJobTypeIds, setExtraJobTypeIds] = useState(booking?.extraJobTypeIds || []);
  const [extraParts, setExtraParts] = useState(booking?.extraParts || []);
  // One-off "Other" parts typed straight in (not in the Stock catalogue) — see the Other option in the extra jobs dropdown.
  const [customParts, setCustomParts] = useState(booking?.customParts || []);
  const [otherBox, setOtherBox] = useState(null); // { description, cost, retail } while the Other box is open
  const [bomQtyOverrides, setBomQtyOverrides] = useState(booking?.bomQtyOverrides || []);
  // Make/model used to be one free-text field; split into a Make dropdown
  // (driven by the brands list, so it grows as new makes are taken on) and
  // a free-text Model, then recombined into the same "Make Model" string
  // the rest of the app already expects (thermostat lookup, job card
  // auto-fill via guessMakeModel) — no schema change needed. A make from an
  // existing booking that doesn't match a current brand name exactly (e.g.
  // spacing) falls back to "Other" with the original text preserved.
  const guessedVehicle = useMemo(() => guessMakeModel(booking?.vehicleModel), [booking?.vehicleModel]);
  const matchedBrand = brands.find((b) => b.name.replace(/\s+/g, "").toLowerCase() === guessedVehicle.make.replace(/\s+/g, "").toLowerCase());
  const [vehicleMake, setVehicleMake] = useState(matchedBrand ? matchedBrand.name : guessedVehicle.make ? "Other" : "");
  const [vehicleMakeOther, setVehicleMakeOther] = useState(matchedBrand ? "" : guessedVehicle.make);
  const [vehicleModelText, setVehicleModelText] = useState(guessedVehicle.model);
  const vehicleModel = [vehicleMake === "Other" ? vehicleMakeOther.trim() : vehicleMake, vehicleModelText.trim()].filter(Boolean).join(" ").trim();
  const [date, setDate] = useState(booking?.date || initialValues?.date || defaultDate);
  const [days, setDays] = useState(booking?.days || MIN_BOOKING_DAYS);
  // Once staff manually type a days figure, the auto-default below stops
  // touching it — otherwise picking a second job type after correcting the
  // first would silently overwrite their correction.
  const [daysTouched, setDaysTouched] = useState(false);
  const [pickupRequired, setPickupRequired] = useState(booking?.pickupRequired || false);
  const [pickupAddress, setPickupAddress] = useState(booking?.pickupAddress || initialValues?.pickupAddress || "");
  const [postcode, setPostcode] = useState(booking?.postcode || "");
  const [distanceMiles, setDistanceMiles] = useState(booking?.distanceMiles ?? null);
  const [paymentMethod, setPaymentMethod] = useState(booking?.paymentMethod || "");
  // Price per job type on this booking (main + each extra), keyed by job
  // type id — summed into the invoice total below. An existing booking with
  // no breakdown saved yet (from before this existed) falls back to putting
  // its whole current total on the main job type, rather than losing it.
  const [jobTypePrices, setJobTypePrices] = useState(() => {
    if (booking?.jobTypePrices?.length) return Object.fromEntries(booking.jobTypePrices.map((p) => [p.jobTypeId, p.price]));
    if (booking) return { [booking.jobTypeId]: booking.jobValue || 0 };
    return {};
  });
  // Pre-fills a job type's standard price (set on the Job Types tab) the
  // moment that job type is picked (main or extra) on a new booking —
  // preserves whatever was already typed for a job type if it's picked
  // again, and never touches an existing booking's already-agreed prices
  // when editing. Falls back to the legacy Timing Chain Replacement price
  // for that one job type if it hasn't been given a standard price yet.
  const priceForNewJobType = (id) => {
    const jt = jobTypes.find((j) => j.id === id);
    const offer = offerPrice(id, date); // Christmas offer price while it runs (lib/offers.js)
    if (offer != null) return offer;
    if (jt?.standardPrice != null) return jt.standardPrice;
    return isTimingChainReplacement(jt) ? STANDARD_TIMING_CHAIN_PRICE.jobValue : 0;
  };
  // Fills (and keeps filling) any picked job type's standard price while it's
  // still blank or £0 — so a job type whose price only arrived after the form
  // opened, or that was picked a moment too early, still gets its price. A
  // price typed in by hand (above £0) is never touched.
  useEffect(() => {
    // When editing, the job types already on the booking keep whatever was
    // agreed — only a job type newly picked here (e.g. switching from a
    // placeholder to the real job) gets its standard price filled in.
    const original = booking ? new Set([booking.jobTypeId, ...(booking.extraJobTypeIds || [])]) : null;
    setJobTypePrices((prev) => {
      let next = prev;
      [jobTypeId, ...extraJobTypeIds].filter(Boolean).forEach((id) => {
        if (original && original.has(id)) return;
        if (prev[id] > 0) return;
        const std = priceForNewJobType(id);
        if (std > 0) next = { ...next, [id]: std };
        else if (!(id in next)) next = { ...next, [id]: 0 };
      });
      return next;
    });
  }, [jobTypeId, extraJobTypeIds, jobTypes]);
  // Same idea, for how many days the job normally takes — see
  // defaultDaysForJobType above for which brand/job combos this covers.
  useEffect(() => {
    if (booking || daysTouched) return;
    const def = defaultDaysForJobType(jobTypes.find((j) => j.id === jobTypeId), brands);
    if (def) setDays(def);
  }, [jobTypeId]);
  const allJobTypeIds = [jobTypeId, ...extraJobTypeIds].filter(Boolean);
  const jobValue = allJobTypeIds.reduce((sum, id) => sum + (jobTypePrices[id] || 0), 0) + customParts.reduce((sum, c) => sum + (c.retail || 0), 0);
  // The job types' own default BOM lines — the quantity a technician can
  // override per booking below, for parts that genuinely vary by vehicle
  // (e.g. Followers: some cars take 3, some take 6) rather than being fixed
  // like a gasket or filter.
  const jobTypeBomLines = useMemo(() => combinedBom(allJobTypeIds, jobTypes), [jobTypeId, extraJobTypeIds.join(","), jobTypes]);
  const overrideQty = (partId) => bomQtyOverrides.find((l) => l.partId === partId)?.qty;
  const setOverrideQty = (partId, qty, defaultQty) => {
    setBomQtyOverrides((prev) => {
      const withoutThis = prev.filter((l) => l.partId !== partId);
      return qty === defaultQty ? withoutThis : [...withoutThis, { partId, qty }];
    });
  };
  const isTCS = business === "Timing Chain Specialists";
  const handlePostcodeChange = (val) => { setPostcode(val); setDistanceMiles(estimateDistanceMiles(settings.workshopPostcode, val)); };
  const withinFreeRadius = typeof distanceMiles === "number" ? distanceMiles <= 150 : null;
  const runParse = () => {
    const phoneFound = extractPhone(pasteText), regFound = extractReg(pasteText), emailFound = extractEmail(pasteText), nameGuess = guessName(pasteText, phoneFound);
    const labelledName = parseLabelled(pasteText, "name"), heard = heardFromFromText(pasteText);
    if (phoneFound) setPhone(phoneFound); if (regFound) setReg(regFound); if (emailFound) setEmail(emailFound);
    if (labelledName) setCustomerName(labelledName); else if (nameGuess) setCustomerName(nameGuess);
    if (heard) setHeardFrom(heard);
    // A filled-in "Send booking form" reply: keep just the answers in the
    // notes rather than the whole form; anything else is pasted as before.
    const labelledSymptoms = parseLabelled(pasteText, "symptoms"), nonRunner = /^y/i.test(parseLabelled(pasteText, "is it a non-runner"));
    const labelledAddress = parseLabelled(pasteText, "address"), labelledVehicle = parseLabelled(pasteText, "make");
    if (labelledAddress) setPickupAddress(labelledAddress);
    setSymptoms(labelledSymptoms || nonRunner || labelledVehicle
      ? [nonRunner ? "NON-RUNNER" : null, labelledVehicle ? `Vehicle: ${labelledVehicle}` : null, labelledSymptoms || null].filter(Boolean).join("\n")
      : pasteText.trim());
  };
  const canSave = customerName.trim() && date && jobTypeId && !customMode;

  // Looks the reg up via /api/office/belt-or-chain (DVSA MOT History API +
  // our curated engine list) — see belt-or-chain/README.md for the standalone
  // CLI version this was ported from. Never invents a part number: an engine
  // not yet in the list comes back as "no match", not a guess.
  const checkBeltOrChain = async () => {
    if (!reg.trim()) return;
    setBeltChainStatus("loading");
    setBeltChainError("");
    setBeltChainResult(null);
    try {
      const res = await fetch("/api/office/belt-or-chain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reg }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lookup failed");
      setBeltChainResult(data);
      setBeltChainStatus("done");
    } catch (e) {
      setBeltChainError(e.message);
      setBeltChainStatus("error");
    }
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      {labourPromptFor && onSetLabourHours && (
        <LabourTimePrompt jt={labourPromptFor} onSave={(id, hrs) => { onSetLabourHours(id, hrs); setLabourPromptFor(null); }} onClose={() => setLabourPromptFor(null)} />
      )}
      <div className="wb-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>{booking ? "Edit booking" : "New booking"}</div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label className="wb-label"><ClipboardPaste size={11} style={{ display: "inline", marginRight: 4 }} />Paste WhatsApp message</label>
            <textarea className="wb-textarea" rows={4} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Paste the customer's WhatsApp message here…" />
            <button className="wb-btn-ghost" style={{ marginTop: 6 }} onClick={runParse}>Extract details</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div><label className="wb-label">Customer name</label><input className="wb-input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></div>
            <div><label className="wb-label">Phone</label><input className="wb-input" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            <div><label className="wb-label">Email</label><input className="wb-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div>
              <label className="wb-label">Vehicle registration</label>
              <div style={{ display: "flex", gap: 6 }}>
                <input className="wb-input" style={{ flex: 1 }} value={reg} onChange={(e) => setReg(e.target.value.toUpperCase())} />
                <button type="button" className="wb-btn-ghost" style={{ whiteSpace: "nowrap" }} onClick={checkBeltOrChain} disabled={!reg.trim() || beltChainStatus === "loading"}>
                  <Wrench size={12} /> {beltChainStatus === "loading" ? "Checking…" : "Belt/chain?"}
                </button>
              </div>
              {beltChainStatus === "error" && (
                <div style={{ color: "var(--red)", fontSize: 11, marginTop: 4 }}>{beltChainError}</div>
              )}
              {beltChainStatus === "done" && beltChainResult && (
                <div style={{ marginTop: 6, fontSize: 11, color: "var(--muted)" }}>
                  {beltChainResult.make || "?"} {beltChainResult.model || ""}, {beltChainResult.fuelType || "?"}, {beltChainResult.cc ? `${beltChainResult.cc}cc` : "cc unknown"}
                  {beltChainResult.matches.length === 0 && (
                    <div style={{ marginTop: 4 }}>No match in the belt/chain list for this engine — add it to the list in the API route if known.</div>
                  )}
                  {beltChainResult.matches.map((m, i) => (
                    <div key={i} style={{ marginTop: 4, padding: 8, border: "1px solid var(--line)", borderRadius: 6 }}>
                      <div style={{ fontWeight: 700, color: "var(--text)" }}>{m.name} — {m.type === "belt" ? "TIMING BELT" : "TIMING CHAIN"}</div>
                      <div>Part: {m.partNumber || "not recorded yet"}</div>
                      {m.notes && <div style={{ marginTop: 2 }}>{m.notes}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div><label className="wb-label">Business</label><select className="wb-select" value={business} onChange={(e) => setBusiness(e.target.value)}>{BUSINESSES.map((b) => <option key={b} value={b}>{b}</option>)}</select></div>
            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
                <input type="checkbox" checked={provisional} onChange={(e) => setProvisional(e.target.checked)} />
                <Bookmark size={13} /> Provisional (not yet confirmed)
              </label>
            </div>
            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }} title="Stays booked in on this date — but if an earlier slot frees up from a cancellation, they'll show on the Cancellations tab as someone to offer it to.">
                <input type="checkbox" checked={notifyIfEarlierSlot} onChange={(e) => setNotifyIfEarlierSlot(e.target.checked)} />
                <CalendarX size={13} /> Notify if an earlier slot comes up
              </label>
            </div>
            <div>
              <label className="wb-label">Make</label>
              <select className="wb-select" value={vehicleMake} onChange={(e) => setVehicleMake(e.target.value)}>
                <option value="">Not set</option>
                {brands.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
                <option value="Other">Other / not listed</option>
              </select>
              {vehicleMake === "Other" && (
                <input className="wb-input" style={{ marginTop: 6 }} placeholder="Make" value={vehicleMakeOther} onChange={(e) => setVehicleMakeOther(e.target.value)} />
              )}
            </div>
            <div>
              <label className="wb-label">Model</label>
              <input className="wb-input" list="vehicle-model-suggestions" placeholder="e.g. Discovery Sport" value={vehicleModelText} onChange={(e) => setVehicleModelText(e.target.value)} />
              <datalist id="vehicle-model-suggestions">
                {VEHICLE_MODELS.map((m) => <option key={m} value={m} />)}
              </datalist>
              <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 4 }}>Range Rover Evoque/Velar, Discovery Sport/5, E-Pace/F-Pace/XE/XF auto-pick the right thermostat housing below.</div>
            </div>
          </div>
          <div><label className="wb-label">Symptoms / notes</label><textarea className="wb-textarea" rows={3} value={symptoms} onChange={(e) => setSymptoms(e.target.value)} /></div>
          <div>
            <label className="wb-label">How did they hear about us?</label>
            <select className="wb-select" value={heardFrom} onChange={(e) => setHeardFrom(e.target.value)}>
              <option value="">Not asked yet</option>
              {HEARD_FROM_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
              {heardFrom && !HEARD_FROM_OPTIONS.includes(heardFrom) && <option value={heardFrom}>{heardFrom}</option>}
            </select>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <div><label className="wb-label">Job type</label><select className="wb-select" value={customMode && !isCustomJobTypeId(jobTypeId) ? "__custom__" : jobTypeId} onChange={(e) => {
              if (e.target.value === "__custom__") { if (!isCustomJobTypeId(jobTypeId)) { setCustomMode(true); setCustomJobName(""); } return; }
              setCustomMode(false);
              if (sessionCustomId && sessionCustomId === jobTypeId && customJobTypes) { customJobTypes.remove(sessionCustomId); setSessionCustomId(null); setCustomJobName(""); }
              setJobTypeId(e.target.value); setExtraJobTypeIds((prev) => prev.filter((x) => x !== e.target.value)); const picked = jobTypes.find((j) => j.id === e.target.value); if (needsLabourTime(picked)) setLabourPromptFor(picked);
            }}>{pickableJobTypes(jobTypes, jobTypeId).map((jt) => <option key={jt.id} value={jt.id}>{jt.name}</option>)}{customJobTypes && <option value="__custom__">✎ Other — type the job…</option>}</select></div>
            <div><label className="wb-label">Booking date</label><input type="date" className="wb-input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div><label className="wb-label">Working days in for (Mon–Fri)</label><input type="number" min={MIN_BOOKING_DAYS} className="wb-input" value={days} onChange={(e) => { setDaysTouched(true); setDays(Math.max(MIN_BOOKING_DAYS, parseInt(e.target.value) || MIN_BOOKING_DAYS)); }} /></div>
          </div>
          {(customMode || isCustomJobTypeId(jobTypeId)) && (
            <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
              <div style={{ flex: 1 }}>
                <label className="wb-label">What's the job?</label>
                <input className="wb-input" autoFocus={customMode} value={customJobName} placeholder="e.g. Clutch replacement, brake pads and discs, service…"
                  onChange={(e) => setCustomJobName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commitCustomJob(); } }} />
              </div>
              <button className="wb-btn" disabled={!customJobName.trim() || customBusy} onClick={commitCustomJob}>{isCustomJobTypeId(jobTypeId) ? "Update" : "Set job"}</button>
            </div>
          )}
          <div>
            <label className="wb-label">Extra jobs (e.g. Turbo — a whole additional job type on top of the main one)</label>
            {extraJobTypeIds.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                {extraJobTypeIds.map((id) => {
                  const jt = jobTypes.find((j) => j.id === id);
                  return (
                    <span key={id} className="wb-chip" style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 0 }}>
                      {jt?.name || id}
                      <X size={11} style={{ cursor: "pointer" }} onClick={() => {
                        setExtraJobTypeIds((prev) => prev.filter((x) => x !== id));
                        setJobTypePrices((prev) => { const next = { ...prev }; delete next[id]; return next; });
                      }} />
                    </span>
                  );
                })}
              </div>
            )}
            <select
              className="wb-select" value=""
              onChange={(e) => {
                if (!e.target.value) return;
                const id = e.target.value;
                if (id === "__other__") { setOtherBox({ description: "", cost: "", retail: "" }); return; }
                setExtraJobTypeIds((prev) => [...prev, id]);
                setJobTypePrices((prev) => (id in prev ? prev : { ...prev, [id]: priceForNewJobType(id) }));
              }}
            >
              <option value="">+ add an extra job…</option>
              <option value="__other__">Other — type in a one-off part…</option>
              {jobTypes.filter((jt) => !isCustomJobTypeId(jt.id) && jt.id !== jobTypeId && !extraJobTypeIds.includes(jt.id)).map((jt) => <option key={jt.id} value={jt.id}>{jt.name}</option>)}
            </select>
            {customParts.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 }}>
                {customParts.map((c) => (
                  <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, background: "var(--panel2)", borderRadius: 6, padding: "5px 8px" }}>
                    <span>{c.description}</span>
                    <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span className="wh-mono" style={{ color: "var(--muted)" }}>cost £{c.cost.toFixed(2)}</span>
                      <span className="wh-mono">retail £{c.retail.toFixed(2)}</span>
                      <X size={12} style={{ cursor: "pointer", color: "var(--muted)" }} onClick={() => setCustomParts((prev) => prev.filter((x) => x.id !== c.id))} />
                    </span>
                  </div>
                ))}
              </div>
            )}
            {otherBox && (
              <div style={{ marginTop: 8, padding: 10, border: "1px solid var(--line)", borderRadius: 8, background: "var(--panel2)", display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700 }}>One-off part (not in Stock)</div>
                <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 8 }}>
                  <div><label className="wb-label">Part</label><input className="wb-input" autoFocus value={otherBox.description} onChange={(e) => setOtherBox((p) => ({ ...p, description: e.target.value }))} placeholder="e.g. Rear wiper arm" /></div>
                  <div><label className="wb-label">Cost £</label><input type="number" step="0.01" className="wb-input" value={otherBox.cost} onChange={(e) => setOtherBox((p) => ({ ...p, cost: e.target.value }))} /></div>
                  <div><label className="wb-label">Retail £</label><input type="number" step="0.01" className="wb-input" value={otherBox.retail} onChange={(e) => setOtherBox((p) => ({ ...p, retail: e.target.value }))} /></div>
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button type="button" className="wb-btn-ghost" onClick={() => setOtherBox(null)}>Cancel</button>
                  <button
                    type="button" className="wb-btn" disabled={!otherBox.description.trim()} style={!otherBox.description.trim() ? { opacity: 0.5, cursor: "not-allowed" } : {}}
                    onClick={() => {
                      setCustomParts((prev) => [...prev, { id: uid("cp"), description: otherBox.description.trim(), cost: parseFloat(otherBox.cost) || 0, retail: parseFloat(otherBox.retail) || 0 }]);
                      setOtherBox(null);
                    }}
                  >Add to booking</button>
                </div>
              </div>
            )}
          </div>
          {jobTypeBomLines.length > 0 && (
            <div>
              <label className="wb-label">Confirm quantities (adjust for parts that vary per vehicle, e.g. Followers)</label>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {jobTypeBomLines.map((l) => {
                  const qty = overrideQty(l.partId) ?? l.qty;
                  return (
                    <div key={l.partId} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ flex: 1, fontSize: 13 }}>{partsIndex[l.partId] || l.partId}</span>
                      <input
                        type="number" step="0.1" min="0" className="wb-input" style={{ width: 70 }} value={qty}
                        onChange={(e) => setOverrideQty(l.partId, parseFloat(e.target.value) || 0, l.qty)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div>
            <label className="wb-label">Pricing</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {allJobTypeIds.map((id) => {
                const jtObj = jobTypes.find((j) => j.id === id);
                return (
                  <div key={id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ flex: 1, fontSize: 13 }}>{jtObj?.name || id}</span>
                    <span style={{ fontSize: 13, color: "var(--muted)" }}>£</span>
                    <input
                      type="number" className="wb-input" style={{ width: 100 }} value={jobTypePrices[id] || ""}
                      onChange={(e) => { const price = parseFloat(e.target.value) || 0; setJobTypePrices((prev) => ({ ...prev, [id]: price })); }}
                    />
                  </div>
                );
              })}
              {customParts.map((c) => (
                <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ flex: 1, fontSize: 13 }}>{c.description}</span>
                  <span style={{ fontSize: 13, color: "var(--muted)" }}>£</span>
                  <span className="wh-mono" style={{ width: 100, fontSize: 13 }}>{c.retail.toFixed(2)}</span>
                </div>
              ))}
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <span>Total invoice</span>
                <span className="wh-mono">£{jobValue.toFixed(2)}</span>
              </div>
            </div>
          </div>
          <div>
            <label className="wb-label">Payment method (agreed with customer)</label>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
              {PAYMENT_METHODS.map((m) => (
                <label key={m} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer" }}>
                  <input type="checkbox" checked={paymentMethod === m} onChange={() => setPaymentMethod(paymentMethod === m ? "" : m)} />
                  {m}
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="wb-label">Extra parts (single items straight from Stock, e.g. one extra gasket)</label>
            {extraParts.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 8 }}>
                {extraParts.map((l) => (
                  <div key={l.partId} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ flex: 1, fontSize: 13 }}>{partsIndex[l.partId] || l.partId}</span>
                    <input
                      type="number" step="0.1" className="wb-input" style={{ width: 70 }} value={l.qty}
                      onChange={(e) => { const qty = parseFloat(e.target.value) || 0; setExtraParts((prev) => prev.map((x) => (x.partId === l.partId ? { ...x, qty } : x))); }}
                    />
                    <X size={13} style={{ cursor: "pointer", color: "var(--muted)" }} onClick={() => setExtraParts((prev) => prev.filter((x) => x.partId !== l.partId))} />
                  </div>
                ))}
              </div>
            )}
            <select
              className="wb-select" value=""
              onChange={(e) => {
                if (e.target.value === "__thermostat__") {
                  const partId = THERMOSTAT_MODEL_MAP[vehicleModelText.trim()];
                  if (!partId) { alert("Set the vehicle model above first, so the correct thermostat housing can be picked."); return; }
                  if (!extraParts.some((l) => l.partId === partId)) setExtraParts((prev) => [...prev, { partId, qty: 1 }]);
                  return;
                }
                if (e.target.value) setExtraParts((prev) => [...prev, { partId: e.target.value, qty: 1 }]);
              }}
            >
              <option value="">+ add an extra part…</option>
              <option value="__thermostat__">Thermostat Housing (auto-picked by vehicle model)</option>
              {parts.filter((p) => !extraParts.some((l) => l.partId === p.id) && p.id !== "p_thermostat_housing_a" && p.id !== "p_thermostat_housing_b").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
            {isTCS ? (
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, marginBottom: 4 }}><Truck size={13} /> Collection & return included, free of charge</div>
                <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 10 }}>
                  Included within 150 miles.{" "}
                  {settings.collectionInfoUrl ? <a href={settings.collectionInfoUrl} target="_blank" rel="noreferrer" style={{ color: "var(--amber2)" }}>See how it works →</a> : <span>(add explainer URL in Settings)</span>}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div><label className="wb-label">Customer postcode</label><input className="wb-input" value={postcode} onChange={(e) => handlePostcodeChange(e.target.value.toUpperCase())} placeholder="e.g. WA4 6NL" /></div>
                  <div><label className="wb-label">Est. distance (miles)</label><input type="number" className="wb-input" value={distanceMiles ?? ""} onChange={(e) => setDistanceMiles(e.target.value ? parseFloat(e.target.value) : null)} /></div>
                </div>
                <div style={{ marginTop: 10 }}><label className="wb-label">Full pickup address</label><input className="wb-input" value={pickupAddress} onChange={(e) => setPickupAddress(e.target.value)} /></div>
                {withinFreeRadius === false && <div style={{ marginTop: 10, padding: 10, background: "#241512", border: "1px solid #4a2420", borderRadius: 6, fontSize: 11, color: "var(--red)" }}>~{distanceMiles} miles is outside the free radius — a paid collection quote will be needed.</div>}
              </div>
            ) : (
              <div>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={pickupRequired} onChange={(e) => setPickupRequired(e.target.checked)} /><MapPin size={13} /> Local drop-off / collection needed</label>
                {pickupRequired && <div style={{ marginTop: 10 }}><label className="wb-label">Address</label><input className="wb-input" value={pickupAddress} onChange={(e) => setPickupAddress(e.target.value)} /></div>}
              </div>
            )}
          </div>
          {jobTypeId && (
            <div style={{ background: "var(--panel2)", border: "1px solid var(--line)", borderRadius: 6, padding: 10 }}>
              <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 4 }}>This will use:</div>
              <div className="wh-mono" style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 2 }}>
                {fullBookingBom({ jobTypeId, extraJobTypeIds, extraParts, bomQtyOverrides }, jobTypes).map((l) => <span key={l.partId}>{l.qty}× {partsIndex[l.partId] || l.partId}</span>)}
              </div>
            </div>
          )}
        </div>
        <div style={{ padding: 16, borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="wb-btn-ghost" onClick={onClose}>Cancel</button>
          <button className="wb-btn" disabled={!canSave} style={!canSave ? { opacity: 0.5, cursor: "not-allowed" } : {}} onClick={() => {
            const payload = {
              customerName: customerName.trim(), phone: phone.trim(), email: email.trim(), reg: reg.trim(), symptoms: symptoms.trim(), heardFrom, business, jobTypeId, extraJobTypeIds, extraParts, bomQtyOverrides, customParts, date, days, vehicleModel,
              provisional,
              notifyIfEarlierSlot,
              pickupRequired: isTCS ? true : pickupRequired, pickupAddress: pickupAddress.trim(), postcode: postcode.trim(),
              distanceMiles: typeof distanceMiles === "number" ? distanceMiles : null,
              paymentMethod,
              jobValue,
              jobTypePrices: allJobTypeIds.map((id) => ({ jobTypeId: id, price: jobTypePrices[id] || 0 })),
              // Labour/transport stay calendar-tab-only for an existing booking — editing here must never clobber those.
              // Timing Chain Replacement gets its standard labour cost alongside the pricing breakdown above; everything else starts at zero.
              ...(booking ? {} : { labourCost: defaultLabourCostForJobType(jobTypes.find((j) => j.id === jobTypeId), brands) ?? 0, transportCost: 0 }),
            };
            // Only for genuinely new bookings, not edits — checks against
            // what's actually still free (stock + on order, minus what
            // every other upcoming booking has already claimed), so it
            // only nags when this booking would truly go uncovered.
            if (!booking && stockRows) {
              const short = fullBookingBom(payload, jobTypes)
                .map((l) => {
                  const row = stockRows.find((r) => r.id === l.partId);
                  if (!row || row.availableAfterUpcoming >= l.qty) return null;
                  return `${row.name}: need ${l.qty}, only ${Math.max(0, row.availableAfterUpcoming)} available (stock + on order, after other bookings)`;
                })
                .filter(Boolean);
              if (short.length > 0 && !window.confirm(`This booking needs parts that aren't fully covered right now:\n\n${short.join("\n")}\n\nHave these been ordered? Continue anyway?`)) return;
            }
            onSave(payload);
          }}>{booking ? "Save changes" : "Save booking"}</button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// WORKSHOP MODE (iPad / technician)
// ============================================================
function WorkshopMode({ bookings, jobTypes, parts, settings, jobCards, upsertJobCard, updateJobCard, removeJobCard, updateBooking, jobApprovals, addJobApproval, removeJobApproval }) {
  const [openCardId, setOpenCardId] = useState(null);
  const openCard = jobCards.find((c) => c.id === openCardId);

  if (openCard) {
    const booking = bookings.find((b) => b.id === openCard.bookingId);
    return (
      <JobCardDetail
        card={openCard} booking={booking} jobTypes={jobTypes} parts={parts}
        onUpdate={(patch) => updateJobCard(openCard.id, patch)} onBack={() => setOpenCardId(null)} updateBooking={updateBooking}
        onDelete={() => { removeJobCard(openCard.id); setOpenCardId(null); }}
        jobApprovals={jobApprovals.filter((a) => a.jobCardId === openCard.id)}
        addJobApproval={(description) => addJobApproval(openCard.id, openCard.bookingId, description)}
        removeJobApproval={removeJobApproval}
      />
    );
  }

  return <WorkshopHome bookings={bookings} jobTypes={jobTypes} parts={parts} jobCards={jobCards} onOpenCard={setOpenCardId} onCreateCard={(card) => { upsertJobCard(card); setOpenCardId(card.id); }} />;
}

function WorkshopHome({ bookings, jobTypes, parts, jobCards, onOpenCard, onCreateCard }) {
  const [query, setQuery] = useState("");
  const partsIndex = useMemo(() => Object.fromEntries(parts.map((p) => [p.id, p.name])), [parts]);

  const matches = useMemo(() => {
    // Registration (spaces ignored) or the customer's surname (last word of their name).
    const q = query.trim().toLowerCase().replace(/\s+/g, "");
    if (!q) return [];
    const surname = (b) => (b.customerName || "").trim().toLowerCase().split(/\s+/).pop() || "";
    return bookings.filter((b) => (b.reg || "").toLowerCase().replace(/\s+/g, "").includes(q) || surname(b).includes(q)).sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [bookings, query]);

  // Cards with a "required by" date float to the top, soonest first, so the
  // workshop can see what needs picking up next rather than just whatever
  // was last touched — everything else keeps falling back to recency.
  const recentCards = useMemo(() => {
    const withDue = jobCards.filter((c) => c.requiredBy).sort((a, b) => (a.requiredBy < b.requiredBy ? -1 : a.requiredBy > b.requiredBy ? 1 : 0));
    const withoutDue = jobCards.filter((c) => !c.requiredBy);
    return [...withDue, ...withoutDue].slice(0, 6);
  }, [jobCards]);

  const pickUpJob = (booking) => {
    const existing = jobCards.find((c) => c.bookingId === booking.id);
    if (existing) { onOpenCard(existing.id); return; }
    onCreateCard(BLANK_CARD(booking));
  };

  return (
    <div style={{ padding: 20, maxWidth: 640, margin: "0 auto" }}>
      <div style={{ marginBottom: 18 }}>
        <label className="jc-label">Find a vehicle by registration or customer surname</label>
        <div style={{ position: "relative" }}>
          <Search size={18} style={{ position: "absolute", left: 14, top: 17, color: "var(--muted)" }} />
          <input className="jc-input" style={{ paddingLeft: 42, fontSize: 18 }} placeholder="Reg (YH19 KLM) or surname" value={query} onChange={(e) => setQuery(e.target.value.toUpperCase())} autoFocus />
        </div>
      </div>

      {query && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 24 }}>
          {matches.length === 0 && <div style={{ color: "var(--muted)", fontSize: 14, textAlign: "center", padding: "20px 0" }}>No booking found for that registration or surname.</div>}
          {matches.map((b) => {
            const jt = jobTypes.find((j) => j.id === b.jobTypeId);
            const existingCard = jobCards.find((c) => c.bookingId === b.id);
            return (
              <div key={b.id} className="jc-list-item" onClick={() => pickUpJob(b)}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 18 }} className="wh-mono">{b.reg}</div>
                    <div style={{ fontSize: 14, marginTop: 2 }}>{b.customerName}</div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {existingCard?.locked && <span className="jc-chip locked"><Lock size={10} style={{ display: "inline", marginRight: 3 }} />signed</span>}
                    <span className={`jc-chip ${b.business === "Timing Chain Specialists" ? "tcs" : "w4"}`}>{b.business === "Timing Chain Specialists" ? "TCS" : "W4x4"}</span>
                  </div>
                </div>
                <div style={{ fontSize: 13, color: "var(--amber2)", marginTop: 6, fontWeight: 700 }}>{jt?.name || "No job type set"}</div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>Booked for {fmtDate(b.date)}</div>
                {jt && (
                  <div className="wh-mono" style={{ fontSize: 12, marginTop: 8, borderTop: "1px solid var(--line)", paddingTop: 8, display: "flex", flexDirection: "column", gap: 2 }}>
                    {jt.bom.map((l) => <span key={l.partId}>{l.qty}× {partsIndex[l.partId] || l.partId}</span>)}
                  </div>
                )}
                {b.symptoms && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8, fontStyle: "italic" }}>"{b.symptoms}"</div>}
                <button className="jc-btn" style={{ width: "100%", justifyContent: "center", marginTop: 12 }}>{existingCard ? "Open job card" : "Start job card"}</button>
              </div>
            );
          })}
        </div>
      )}

      {!query && recentCards.length > 0 && (
        <div>
          <div className="jc-label" style={{ marginBottom: 10 }}>Recent job cards</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {recentCards.map((c) => (
              <div key={c.id} className="jc-list-item" onClick={() => onOpenCard(c.id)}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontWeight: 700 }} className="wh-mono">{c.reg || "No reg"}</div>
                    <div style={{ fontSize: 13, color: "var(--muted)" }}>{c.customerName}</div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }}>
                    {c.locked && <span className="jc-chip locked"><Lock size={10} style={{ display: "inline", marginRight: 3 }} />signed</span>}
                    {c.requiredBy && (
                      <span
                        className="jc-chip"
                        style={c.requiredBy < todayISO() ? { background: "#241512", color: "var(--red)" } : c.requiredBy === todayISO() ? { background: "#241d10", color: "var(--amber2)" } : {}}
                      >
                        Due {fmtDate(c.requiredBy)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Job cards auto-save on every keystroke, with no debounce, straight to
// Supabase — fine for one field on one card, but with several technicians
// each on a different job card at once, a fast typist fires overlapping
// writes for the same field that can land out of order, and the table-wide
// realtime subscription (any job card's change refetches the whole table)
// can then pull back a stale value and visibly wipe out what was just typed.
// This buffers keystrokes locally and only pushes upstream (and to Supabase)
// once typing pauses, so there's one write per pause instead of one per
// character — and ignores incoming prop updates while a write is still
// pending, so a stale realtime refetch can't stomp on unsaved local edits.
function useDebouncedField(value, onChange, delay = 600) {
  const [local, setLocal] = useState(value || "");
  const timerRef = useRef(null);
  const pendingRef = useRef(false);
  useEffect(() => { if (!pendingRef.current) setLocal(value || ""); }, [value]);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  const setValue = (v) => {
    setLocal(v);
    pendingRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { pendingRef.current = false; onChange(v); }, delay);
  };
  return [local, setValue];
}

function Field({ label, value, onChange, disabled, placeholder }) {
  const [local, setLocal] = useDebouncedField(value, onChange);
  return <div><label className="jc-label">{label}</label><input className="jc-input" value={local} disabled={disabled} placeholder={placeholder} onChange={(e) => setLocal(e.target.value)} /></div>;
}

function Toggle({ label, on, onClick, disabled }) {
  return (
    <div className={`jc-toggle ${on ? "on" : ""}`} onClick={disabled ? undefined : onClick} style={disabled ? { opacity: 0.6 } : {}}>
      <div style={{ width: 22, height: 22, borderRadius: 6, border: "2px solid currentColor", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{on && <Check size={14} />}</div>
      {label}
    </div>
  );
}

function DictateField({ label, value, onChange, rows = 4, disabled }) {
  // Tracks which language is currently listening (or null) rather than a
  // plain boolean, since both an English and an Albanian mic button share
  // this field and only one recognition session can run at a time.
  const [listeningLang, setListeningLang] = useState(null);
  const recogRef = useRef(null);
  const supported = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
  // Continuous speech recognition fires onresult many times a second while
  // someone's actually speaking — without debouncing that's many Supabase
  // writes a second for one field, the exact overlapping-write problem this
  // hook exists to avoid, so dictation runs through it the same as typing.
  const [local, setLocal] = useDebouncedField(value, onChange);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState(null);

  const convertToEnglish = async () => {
    if (disabled || translating || !local?.trim()) return;
    setTranslating(true);
    setTranslateError(null);
    try {
      const res = await fetch("/api/office/translate", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: local }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Translation failed");
      setLocal(data.translated);
    } catch (e) {
      setTranslateError(e.message || "Translation failed");
    } finally {
      setTranslating(false);
    }
  };

  const toggleDictate = (lang) => {
    if (disabled) return;
    if (listeningLang) {
      recogRef.current?.stop();
      setListeningLang(null);
      if (listeningLang === lang) return; // was already dictating this language — just stop
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const recog = new SR();
    recog.lang = lang; recog.continuous = true; recog.interimResults = true;
    // Captured once per session in this closure, not a shared ref — a
    // recognition session that delivers its final result slightly late
    // (e.g. mic auto-stopped on a pause, then dictation was restarted)
    // must keep prepending onto the base it actually started from, not
    // whatever base a newer session has since moved on to. A shared ref
    // here was re-appending already-saved text on every restart. Builds on
    // `local` (what's actually on screen right now), not the upstream
    // `value` prop, which may still be a debounce-cycle behind.
    const sessionBase = local ? local + " " : "";
    recog.onresult = (e) => { let t = ""; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; setLocal(sessionBase + t); };
    recog.onerror = () => setListeningLang(null);
    recog.onend = () => setListeningLang(null);
    try { recog.start(); recogRef.current = recog; setListeningLang(lang); } catch (e) { setListeningLang(null); }
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        {label && <label className="jc-label" style={{ marginBottom: 0 }}>{label}</label>}
        {supported && !disabled && (
          <div style={{ display: "flex", gap: 6 }}>
            <button className="jc-btn-sm" style={listeningLang === "en-GB" ? { background: "#3a1210", borderColor: "var(--red)", color: "var(--red)" } : {}} onClick={() => toggleDictate("en-GB")} type="button">
              {listeningLang === "en-GB" ? <MicOff size={14} /> : <Mic size={14} />} {listeningLang === "en-GB" ? "Stop" : "Dictate"}
            </button>
            <button className="jc-btn-sm" style={listeningLang === "sq-AL" ? { background: "#3a1210", borderColor: "var(--red)", color: "var(--red)" } : {}} onClick={() => toggleDictate("sq-AL")} type="button">
              {listeningLang === "sq-AL" ? <MicOff size={14} /> : <Mic size={14} />} {listeningLang === "sq-AL" ? "Stop" : "Dictate (Albanian)"}
            </button>
            <button className="jc-btn-sm" disabled={translating || !local?.trim()} onClick={convertToEnglish} type="button" style={translating ? { opacity: 0.6 } : {}}>
              <Languages size={14} /> {translating ? "Converting…" : "Convert to English"}
            </button>
          </div>
        )}
      </div>
      <textarea className="jc-textarea" rows={rows} value={local} disabled={disabled} onChange={(e) => setLocal(e.target.value)} placeholder="Tap here, then use your keyboard's dictation button to speak this in…" style={disabled ? { opacity: 0.6 } : {}} />
      {translateError && <div style={{ fontSize: 12, color: "var(--red)", marginTop: 4 }}>{translateError}</div>}
    </div>
  );
}

// "Diagnose from video": the technician picks (or films) a video — straight from
// the iPhone camera roll works — and the phone/browser pulls out still frames and
// the audio, the audio is transcribed, and Claude drafts a diagnostic. The draft
// is shown for checking and only goes into Diagnosis & findings when they add it.
function VideoDiagnostic({ vehicleReg, vehicleModel, jobTypeName, symptoms, existingFindings, onAdd }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState([]);
  const [draft, setDraft] = useState(null);
  const inputRef = useRef(null);

  const run = async (file) => {
    setBusy(true); setError(""); setNotes([]); setDraft(null);
    const extra = [];
    try {
      setStatus("Reading the video…");
      const { frames } = await extractFrames(file, { onProgress: (i, n) => setStatus(`Taking pictures from the video (${i}/${n})…`) });

      let transcript = "";
      try {
        setStatus("Reading the sound…");
        const chunks = await extractAudioChunks(file);
        const parts = [];
        for (let i = 0; i < chunks.length; i++) {
          setStatus(`Listening to what was said (${i + 1}/${chunks.length})…`);
          const fd = new FormData();
          fd.append("audio", chunks[i].blob, "chunk.wav");
          const res = await fetch("/api/office/transcribe-audio", { method: "POST", body: fd });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || "Transcription failed");
          if (data.text?.trim()) parts.push(`[${clock(chunks[i].startSec)}] ${data.text.trim()}`);
        }
        transcript = parts.join("\n");
        if (!transcript) extra.push("No speech was picked up in the video, so this is from the pictures only. Talking while you film makes the result much better.");
      } catch (e) {
        extra.push(`Couldn't use the sound (${e?.message || "unreadable audio"}), so this is from the pictures only.`);
      }

      setStatus("Working out the diagnosis…");
      const res = await fetch("/api/office/video-diagnostic", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vehicleReg, vehicleModel, jobTypeName, symptoms, existingFindings, transcript, frames }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "The diagnosis failed");
      setDraft(data.diagnostic);
    } catch (e) {
      setError(e?.message || "Something went wrong reading the video");
    }
    setNotes(extra);
    setBusy(false);
    setStatus("");
  };

  const onPick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets the same video be picked again
    if (file) run(file);
  };

  return (
    <div style={{ marginBottom: 10 }}>
      <input ref={inputRef} type="file" accept="video/*" onChange={onPick} style={{ display: "none" }} />
      <button className="jc-btn-sm" type="button" disabled={busy} onClick={() => inputRef.current?.click()} style={busy ? { opacity: 0.6 } : {}}>
        <Video size={14} /> {busy ? "Reading video…" : "Diagnose from video"}
      </button>
      {!busy && !draft && !error && (
        <span style={{ fontSize: 11, color: "var(--muted)", marginLeft: 8 }}>Pick or film a video (up to about 5 minutes) — talk through what you can see.</span>
      )}
      {busy && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>{status} Keep this page open.</div>}
      {error && <div style={{ fontSize: 12, color: "var(--red)", marginTop: 6 }}>{error}</div>}
      {draft !== null && (
        <div style={{ marginTop: 10, padding: 10, border: "1px solid var(--amber)", borderRadius: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--amber2)", marginBottom: 4 }}>Draft from the video — check it, edit it, then add it</div>
          {notes.map((n, i) => <div key={i} style={{ fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>{n}</div>)}
          <textarea className="jc-textarea" rows={12} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button className="jc-btn-sm" type="button" onClick={() => { onAdd(`Video diagnostic (draft from the technician's video):\n${draft.trim()}`); setDraft(null); setNotes([]); }}>
              <Check size={14} /> Add to Diagnosis & findings
            </button>
            <button className="jc-btn-sm" type="button" onClick={() => { setDraft(null); setNotes([]); }}>Discard</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Everything the workshop pack (job card > "Print workshop pack") needs, read
// from the job card (registration, make, model) and its linked booking (booked
// jobs and parts). Ingenium timing chain jobs get the Ingenium tick sheet; any
// other job gets a generic one built from what's booked. Labour Hours is a time
// charge, not a part to pull, so it's left off the parts list.
function workPackProps(card, booking, jobTypes, parts) {
  const reg = card.reg || booking?.reg || "";
  const vehicle = [card.make, card.model].filter(Boolean).join(" ") || booking?.vehicleModel || "";
  const jts = booking ? bookingJobTypeIds(booking).map((id) => jobTypes.find((j) => j.id === id)).filter(Boolean) : [];
  const partsIndex = Object.fromEntries(parts.map((p) => [p.id, p]));
  const partsLines = booking
    ? fullBookingBom(booking, jobTypes)
        .map((l) => { const p = partsIndex[l.partId]; return { partId: l.partId, qty: l.qty, unit: p?.unit || "", name: p?.name || l.partId, partNumber: p?.partNumber || "", stock: p?.stock ?? "" }; })
        .filter((l) => !/^(labour hours\b|house charge$)/i.test(l.name.trim()))
    : [];
  const ingeniumJt = jts.find((j) => /ingenium/i.test(j.name) && /chain/i.test(j.name));
  const sheetBooking = booking
    ? { ...booking, reg, vehicleModel: vehicle || booking.vehicleModel }
    : { business: card.business, customerName: card.customerName, phone: card.contact, reg, vehicleModel: vehicle, symptoms: card.symptoms, date: "", days: 1, extraJobTypeIds: [] };
  return {
    sheetBooking,
    printProps: {
      reg, vehicle,
      customerName: card.customerName || booking?.customerName || "",
      technician: card.technician || "",
      bookedIn: jts.map((j) => j.name),
      symptoms: card.symptoms || booking?.symptoms || "",
      partsLines,
      customParts: (booking?.customParts || []).map((c) => c.description).filter(Boolean),
      isIngenium: !!ingeniumJt,
      ingeniumTitle: ingeniumJt?.name,
    },
  };
}

// ---- Job breakdown (read-only, pulled live from the linked booking) ----
function JobBreakdown({ booking, jobTypes, parts }) {
  if (!booking) return null;
  const jt = jobTypes.find((j) => j.id === booking.jobTypeId);
  const extraJts = (booking.extraJobTypeIds || []).map((id) => jobTypes.find((j) => j.id === id)).filter(Boolean);
  const partsIndex = Object.fromEntries(parts.map((p) => [p.id, p]));
  const bom = fullBookingBom(booking, jobTypes);
  return (
    <div className="jc-card" style={{ background: "#1c1710", border: "1px solid #3a2d10" }}>
      <div className="jc-section-title" style={{ color: "var(--amber2)" }}><ListChecks size={16} /> What's needed — from the booking</div>
      <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>
        {jt?.name || "No job type set"}{extraJts.length > 0 && ` + ${extraJts.map((e) => e.name).join(" + ")}`}
      </div>
      {booking.symptoms && <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 10, fontStyle: "italic" }}>"{booking.symptoms}"</div>}
      {bom.length > 0 && (
        <div className="wh-mono" style={{ fontSize: 13, display: "flex", flexDirection: "column", gap: 3 }}>
          {bom.map((l) => {
            const p = partsIndex[l.partId];
            return <span key={l.partId}>{l.qty} {p?.unit} × {p?.name || l.partId}</span>;
          })}
        </div>
      )}
      {(booking.customParts || []).length > 0 && (
        <div className="wh-mono" style={{ fontSize: 13, display: "flex", flexDirection: "column", gap: 3, marginTop: bom.length > 0 ? 3 : 0 }}>
          {booking.customParts.map((c) => <span key={c.id}>1 × {c.description}</span>)}
        </div>
      )}
      {booking.business === "Timing Chain Specialists" && booking.postcode && (
        <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 10, borderTop: "1px solid #3a2d10", paddingTop: 8 }}>
          <Truck size={12} style={{ display: "inline", marginRight: 4 }} />Collection: {booking.postcode} (~{booking.distanceMiles ?? "?"} mi)
        </div>
      )}
    </div>
  );
}


// "Send invoice + write-up to customer email": opens a Gmail compose window
// (to/subject/body prefilled — Gmail can't take attachments from a link) and
// downloads the combined invoice + write-up PDF so it can be dropped straight in.
// Nothing is sent from here; the office reviews and presses Send in Gmail.
async function emailInvoiceAndWriteup(booking) {
  const to = String(booking.email || "").replace(/^mailto:/i, "").trim();
  const entered = to || (window.prompt("There's no email address on this booking — type the customer's email (or leave blank to fill it in in Gmail):", "") || "").trim();
  const reg = booking.reg ? ` (${booking.reg})` : "";
  const subject = `Your invoice and technical write-up${reg}`;
  const body = `Hi ${firstName(booking.customerName)},

Please find attached your invoice and the technical write-up for your vehicle${reg}.

We always try to send these together, so you have the full picture of the work carried out in one go. If you have any questions at all, please don't hesitate to give us a call to discuss.

Kind regards,
Chris
${booking.business || "Warrington 4x4"}`;
  // Open Gmail first, synchronously, so the browser doesn't treat it as a blocked popup.
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(entered)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.open(gmail, "_blank");
  try {
    const res = await fetch(`/api/office/invoice-with-writeup?bookingId=${encodeURIComponent(booking.id)}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Couldn't build the PDF");
    }
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${booking.reg || booking.customerName || "customer"} - invoice and write-up.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    window.alert("The invoice + write-up PDF has downloaded — drag it into the Gmail window to attach it, check the email, then press Send.");
  } catch (e) {
    window.alert(`Gmail is open, but the PDF couldn't be prepared: ${e.message || e}`);
  }
}

// ---- Full job card detail ----
function JobCardDetail({ card, booking, jobTypes, parts, onUpdate, onBack, onDelete, updateBooking, jobApprovals, addJobApproval, removeJobApproval }) {
  const setField = (field, val) => onUpdate({ [field]: val });
  const setNested = (group, field, val) => onUpdate({ [group]: { ...card[group], [field]: val } });
  const [newExtraWork, setNewExtraWork] = useState("");
  const [writeupGenerating, setWriteupGenerating] = useState(false);
  const [writeupError, setWriteupError] = useState(null);
  const writeupTimerRef = useRef(null);
  // Workshop pack (work job card + job breakdown + tick sheet): same print
  // pattern as the other printouts — render it, open the print dialog, clear it
  // once printing is done.
  const [printPack, setPrintPack] = useState(false);
  useEffect(() => {
    if (!printPack) return;
    const t = setTimeout(() => window.print(), 50);
    const clear = () => setPrintPack(false);
    window.addEventListener("afterprint", clear);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", clear); };
  }, [printPack]);
  // Seeded with whatever's already in the field when the card is opened, so
  // reopening an unchanged card never re-triggers a generation — only edits
  // made from this point on will move the content away from this snapshot
  // and start the debounce.
  const writeupLastSentRef = useRef(card.diagnosisFindings || "");

  // Auto-regenerates the technical write-up ~8s after the technician stops
  // editing Diagnosis & findings — long enough to not fire mid-dictation
  // (which saves on every interim speech result) or between quick edits,
  // short enough that the write-up is ready well before anyone goes
  // looking for it.
  useEffect(() => {
    const content = card.diagnosisFindings || "";
    if (!content.trim()) return;
    if (content === writeupLastSentRef.current) return;

    if (writeupTimerRef.current) clearTimeout(writeupTimerRef.current);
    writeupTimerRef.current = setTimeout(async () => {
      writeupLastSentRef.current = content;
      setWriteupGenerating(true);
      setWriteupError(null);
      try {
        const res = await fetch("/api/office/technical-writeup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobCardId: card.id }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to generate the write-up");
      } catch (e) {
        setWriteupError(e.message || "Failed to auto-generate the technical write-up");
      }
      setWriteupGenerating(false);
    }, 8000);

    return () => clearTimeout(writeupTimerRef.current);
  }, [card.id, card.diagnosisFindings]);

  return (
    <div>
      <div className="wh-topbar" style={{ position: "static", justifyContent: "space-between" }}>
        <button className="jc-btn-ghost" onClick={onBack}><ArrowLeft size={16} /> Back to search</button>
        <button
          className="jc-btn-ghost"
          style={{ color: "var(--red)" }}
          onClick={() => { if (confirm(`Delete this job card for ${card.customerName || card.reg || "this customer"}? This can't be undone — use this for cancelled customers only.`)) onDelete(); }}
        >
          <Trash2 size={16} /> Delete job card
        </button>
      </div>
      <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16, maxWidth: 760, margin: "0 auto" }}>
        <div className="jc-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div className="jc-section-title" style={{ marginBottom: 2 }}><Printer size={16} /> Workshop pack</div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>Work job card, job breakdown with parts, and a tick sheet — for {card.reg || "this vehicle"}{[card.make, card.model].filter(Boolean).length ? ` (${[card.make, card.model].filter(Boolean).join(" ")})` : ""}.</div>
          </div>
          <button className="jc-btn-sm" onClick={() => setPrintPack(true)}><Printer size={14} /> Print workshop pack</button>
        </div>
        {printPack && (() => {
          const wp = workPackProps(card, booking, jobTypes, parts);
          return <WorkPackPrintout {...wp.printProps} jobCardNode={<JobCardBody booking={wp.sheetBooking} jobTypes={jobTypes} />} />;
        })()}

        <JobBreakdown booking={booking} jobTypes={jobTypes} parts={parts} />

        {booking && (
          <div className="jc-card">
            <div className="jc-section-title">Job progress</div>
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: 12, color: "var(--muted)" }}>
                {booking.completed ? "Collected" : booking.workshopCompleted ? "Workshop completed — awaiting collection" : booking.arrived ? "Arrived — in progress" : "Not yet arrived"}
              </span>
            </div>
            <TrafficLightButtons booking={booking} updateBooking={updateBooking} showCollected={false} />
          </div>
        )}

        <div className="jc-card">
          <div className="jc-section-title">Extra work found</div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>
            Describe anything found beyond the original job — no price needed here, office will set that and send it on to the customer for approval.
          </div>
          {jobApprovals && jobApprovals.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
              {jobApprovals.map((a) => {
                const statusLabel = { draft: "Waiting on office", sent: "Sent — awaiting customer", approved: "Approved", declined: "Declined" }[a.status];
                const statusColor = { draft: "var(--muted)", sent: "#ffb84d", approved: "var(--green)", declined: "var(--red)" }[a.status];
                return (
                  <div key={a.id} style={{ border: "1px solid var(--line)", borderRadius: 6, padding: 10, background: "var(--panel2)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: statusColor, textTransform: "uppercase", letterSpacing: "0.04em" }}>{statusLabel}</span>
                      {a.status === "draft" && (
                        <button onClick={() => removeJobApproval(a.id)} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><X size={13} /></button>
                      )}
                      {a.status === "sent" && (
                        <button className="jc-btn-sm" onClick={() => pushApprovalAgain(a, booking, card)}>
                          <MessageCircle size={13} /> Push again
                        </button>
                      )}
                    </div>
                    <div style={{ fontSize: 12, whiteSpace: "pre-wrap" }}>{a.description}</div>
                  </div>
                );
              })}
            </div>
          )}
          <DictateField label="What did you find?" value={newExtraWork} onChange={setNewExtraWork} rows={4} />
          <button
            className="jc-btn-sm"
            style={{ marginTop: 10 }}
            disabled={!newExtraWork.trim()}
            onClick={() => { addJobApproval(newExtraWork.trim()); setNewExtraWork(""); }}
          >
            <AlertTriangle size={14} /> Flag for office approval
          </button>
        </div>

        <div className="jc-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <div style={{ fontWeight: 800, fontSize: 20 }} className="wh-mono">{card.reg || "No reg"}</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div><label className="jc-label">Date in</label><input type="date" className="jc-input" value={card.dateIn} onChange={(e) => setField("dateIn", e.target.value)} /></div>
            <div><label className="jc-label">Date out</label><input type="date" className="jc-input" value={card.dateOut} onChange={(e) => setField("dateOut", e.target.value)} /></div>
            <div><label className="jc-label">Required by</label><input type="date" className="jc-input" value={card.requiredBy || ""} onChange={(e) => setField("requiredBy", e.target.value)} /></div>
            <Field label="Technician" value={card.technician} onChange={(v) => setField("technician", v)} />
          </div>
        </div>

        <div className="jc-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div className="jc-section-title" style={{ marginBottom: 0 }}><Car size={16} /> Vehicle details</div>
            {booking && (
              <button
                className="jc-btn-sm"
                onClick={() => {
                  const { make, model } = guessMakeModel(booking.vehicleModel);
                  onUpdate({ make, model, reg: booking.reg || card.reg });
                }}
              >
                Pull from booking
              </button>
            )}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Make" value={card.make} onChange={(v) => setField("make", v)} />
            <Field label="Model" value={card.model} onChange={(v) => setField("model", v)} />
            <Field label="Registration" value={card.reg} onChange={(v) => setField("reg", v.toUpperCase())} />
            <Field label="Mileage in" value={card.mileageIn} onChange={(v) => setField("mileageIn", v)} />
            <Field label="Mileage out" value={card.mileageOut} onChange={(v) => setField("mileageOut", v)} />
          </div>
        </div>

        <div className="jc-card">
          <div className="jc-section-title"><User size={16} /> Customer details</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Field label="Name" value={card.customerName} onChange={(v) => setField("customerName", v)} />
            <Field label="Contact" value={card.contact} onChange={(v) => setField("contact", v)} />
          </div>
        </div>

        <div className="jc-card">
          <div className="jc-section-title">Job status</div>
          <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 10 }}>The original job was already authorised at booking — this is only for extra work found and approved after drop-off.</div>
          <Toggle label="Customer authorised additional work" on={card.jobStatus.customerAuthReceived} onClick={() => setNested("jobStatus", "customerAuthReceived", !card.jobStatus.customerAuthReceived)} />
          <div style={{ marginTop: 12 }}><DictateField label="Auth ref / notes" value={card.authRefNotes} onChange={(v) => setField("authRefNotes", v)} rows={2} /></div>
        </div>

        <div className="jc-card"><div className="jc-section-title">Customer symptoms</div><DictateField value={card.symptoms} onChange={(v) => setField("symptoms", v)} rows={5} /></div>

        <div className="jc-card">
          <div className="jc-section-title">Pre-diagnostic checks</div>
          <Toggle label="Pre scan completed & emailed" on={card.preDiagnostic.preScanCompleted} onClick={() => setNested("preDiagnostic", "preScanCompleted", !card.preDiagnostic.preScanCompleted)} />
        </div>

        <div className="jc-card">
          <div className="jc-section-title">Diagnosis & findings</div>
          <VideoDiagnostic
            vehicleReg={card.reg || booking?.reg} vehicleModel={[card.make, card.model].filter(Boolean).join(" ") || booking?.vehicleModel}
            jobTypeName={jobTypes.find((j) => j.id === booking?.jobTypeId)?.name} symptoms={card.symptoms} existingFindings={card.diagnosisFindings}
            onAdd={(text) => setField("diagnosisFindings", card.diagnosisFindings?.trim() ? `${card.diagnosisFindings.trim()}\n\n${text}` : text)}
          />
          <DictateField value={card.diagnosisFindings} onChange={(v) => setField("diagnosisFindings", v)} rows={6} />
        </div>

        <div className="jc-card">
          <div className="jc-section-title">Technical write-up (warranty / legal)</div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>
            AI-tightened version of the technician interpretation and diagnosis findings above — keeps the technical detail, doesn't simplify anything. Auto-generates as a PDF to the shared Drive folder shortly after you stop editing either field.
          </div>
          {writeupGenerating && <div style={{ fontSize: 12, color: "var(--amber2)" }}>Generating…</div>}
          {!writeupGenerating && card.technicalWriteupUrl && (
            <div style={{ fontSize: 13 }}>
              <a href={card.technicalWriteupUrl} target="_blank" rel="noreferrer" style={{ color: "var(--amber)" }}>Open the current PDF</a>
              {card.technicalWriteupUpdatedAt && <span style={{ color: "var(--muted)", marginLeft: 8, fontSize: 11 }}>Updated {new Date(card.technicalWriteupUpdatedAt).toLocaleString("en-GB")}</span>}
              {booking?.zohoInvoiceId && (
                <div style={{ marginTop: 10 }}>
                  <button
                    className="jc-btn-sm"
                    onClick={() => window.open(`/api/office/invoice-with-writeup?bookingId=${booking.id}`, "_blank")}
                  ><Printer size={13} /> Print invoice + write-up together</button>
                  <button
                    className="jc-btn-sm"
                    style={{ marginLeft: 8 }}
                    title="Opens Gmail with the customer's address and a short note filled in, and downloads the invoice + write-up PDF to attach"
                    onClick={() => emailInvoiceAndWriteup(booking)}
                  ><Mail size={13} /> Send invoice + write-up to customer email</button>
                </div>
              )}
            </div>
          )}
          {!writeupGenerating && !card.technicalWriteupUrl && <div style={{ fontSize: 12, color: "var(--muted)" }}>Nothing generated yet — add some notes above.</div>}
          {writeupError && <div style={{ marginTop: 10, fontSize: 12, color: "var(--red)" }}>{writeupError}</div>}
        </div>

        <div className="jc-card">
          <div className="jc-section-title">Post-repair checks</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <Toggle label="Post scan completed" on={card.postDiagnostic.postScanCompleted} onClick={() => setNested("postDiagnostic", "postScanCompleted", !card.postDiagnostic.postScanCompleted)} />
            <Toggle label="Road test completed" on={card.postChecks.roadTestCompleted} onClick={() => setNested("postChecks", "roadTestCompleted", !card.postChecks.roadTestCompleted)} />
          </div>
        </div>

        <HandoverSection card={card} onUpdate={onUpdate} />
      </div>
    </div>
  );
}

// The legal handover/collection sign-off — a signed acknowledgement, taken
// when the customer collects the vehicle, that they've inspected it and are
// happy with the work completed and its condition. Distinct from the
// drop-off signature captured by IntakeConfirmationModal (that's taken on
// arrival, before any work starts) — this is the other end of the job.
function HandoverSection({ card, onUpdate }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [name, setName] = useState(card.customerName || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const ratio = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * ratio; canvas.height = 160 * ratio; ctx.scale(ratio, ratio);
    ctx.strokeStyle = "#e7e3da"; ctx.lineWidth = 2.5; ctx.lineCap = "round";
  }, []);

  const getPos = (e) => { const canvas = canvasRef.current; const rect = canvas.getBoundingClientRect(); const p = e.touches ? e.touches[0] : e; return { x: p.clientX - rect.left, y: p.clientY - rect.top }; };
  const start = (e) => { e.preventDefault(); drawingRef.current = true; const ctx = canvasRef.current.getContext("2d"); const p = getPos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
  const move = (e) => { if (!drawingRef.current) return; e.preventDefault(); const ctx = canvasRef.current.getContext("2d"); const p = getPos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); setHasDrawn(true); };
  const end = () => { drawingRef.current = false; };
  const clearSig = () => { const canvas = canvasRef.current; canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height); setHasDrawn(false); };

  const confirm = async () => {
    if (!hasDrawn) { alert("Please have the customer sign before confirming."); return; }
    if (!name.trim()) { alert("Please add the customer's printed name."); return; }
    setSaving(true);
    setError(null);
    try {
      const signatureDataUrl = canvasRef.current.toDataURL("image/png");
      const res = await fetch("/api/office/handover-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobCardId: card.id, signatureName: name.trim(), signatureDataUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save the handover confirmation");
      onUpdate({ signature: signatureDataUrl, signatureName: name.trim(), signatureDate: new Date().toISOString(), handoverPdfUrl: data.pdfUrl });
    } catch (e) {
      setError(e.message || "Failed to save the handover confirmation — check your connection and try again.");
    }
    setSaving(false);
  };

  if (card.signature) {
    return (
      <div className="jc-card">
        <div className="jc-section-title"><Check size={14} style={{ color: "var(--green)" }} /> Handover confirmed</div>
        <div style={{ fontSize: 13, color: "var(--green)", marginBottom: 4 }}>
          Signed by {card.signatureName || "customer"}{card.signatureDate && ` on ${new Date(card.signatureDate).toLocaleString("en-GB")}`}
        </div>
        {card.handoverPdfUrl && <a href={card.handoverPdfUrl} target="_blank" rel="noreferrer" style={{ color: "var(--amber)", fontSize: 13 }}>Open the signed confirmation (PDF)</a>}
      </div>
    );
  }

  return (
    <div className="jc-card">
      <div className="jc-section-title"><PenLine size={14} /> Handover</div>
      <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>
        Complete this with the customer present at collection — a legal acknowledgement that they've inspected the vehicle and are happy with the work and its condition.
      </div>
      <div style={{ fontSize: 12.5, marginBottom: 12 }}>
        I confirm that I have inspected the vehicle and am satisfied with the work completed and the condition of the vehicle. I acknowledge that I have received the vehicle back into my possession.
      </div>
      <div style={{ marginBottom: 10 }}>
        <label className="jc-label">Customer printed name</label>
        <input className="jc-input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <canvas ref={canvasRef} style={{ width: "100%", height: 160, background: "var(--panel2)", border: "1px dashed var(--line)", borderRadius: 10, touchAction: "none" }}
        onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerLeave={end} />
      <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center" }}>
        <button className="wb-btn-ghost" onClick={clearSig} disabled={saving}><RotateCcw size={14} /> Clear</button>
        <button className="jc-btn-sm" onClick={confirm} disabled={saving}>{saving ? "Saving…" : "Confirm handover"}</button>
      </div>
      {error && <div style={{ marginTop: 10, fontSize: 12, color: "var(--red)" }}>{error}</div>}
    </div>
  );
}
