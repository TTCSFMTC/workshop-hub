// Christmas offer prices (inc VAT). Shared by the workshop booking forms (to pre-fill the price)
// and the public booking page (to show the offer next to the job).
//
// Rules: the offer price applies while today (UK date) is on or before BOOK_BY, and only for
// work dated on or before WORK_BY — the prices are held for work completed up to 15 January.
// After that everything falls back to each job type's normal standard price by itself.
// To change or end an offer, edit the dates/prices below.
export const CHRISTMAS_OFFER = {
  label: "Christmas offer",
  bookBy: "2027-01-06",
  workBy: "2027-01-15",
  prices: {
    jt_timing: 1595,                       // Ingenium Diesel Timing Chain Replacement (normally £1,795)
    jt_1784906399023_3ien0: 999,           // Ford 1.0 EcoBoost Wet Belt (normally £1,099)
    jt_1785448608874_qvdic: 649,           // Peugeot / Citroen / Vauxhall / DS PureTech Wet Belt (normally £779)
    jt_1788957291040_j4503: 649,           // Vauxhall 1.2 PureTech Wet Belt (normally £779)
    jt_1785437974424_fcoig: 1199,          // Ford EcoBlue Wet Belt (Ranger) (normally £1,399)
    jt_1787258823788_r314v: 899,           // Ford EcoBlue Wet Belt (Transit FWD) (normally £1,099)
    jt_1787048857046_o8vg8: 999,           // Ford 1.0 EcoBoost Timing Chain Replacement (normally £1,299)
    jt_1787256394677_eybm3: 999,           // Ford 1.0 Ecoboost Timing Chain Replacement (second entry of the same job)
    jt_1796513530471_n12dg: 649,           // Nissan 1.2 DIG-T Timing Chain Replacement (normally £799) — 1.2 only
  },
};

export const ukTodayISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });

// Offer price for a job type and the date the work is booked in for, or null if no offer applies.
export function offerPrice(jobTypeId, workDateISO, todayISO = ukTodayISO()) {
  const price = CHRISTMAS_OFFER.prices[jobTypeId];
  if (price == null) return null;
  if (todayISO > CHRISTMAS_OFFER.bookBy) return null;
  if (workDateISO && workDateISO > CHRISTMAS_OFFER.workBy) return null;
  return price;
}
