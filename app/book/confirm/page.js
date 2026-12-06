import BookingFormLink from "@/components/BookingFormLink";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { BUSINESSES } from "@/lib/constants";
import { fetchTermsHtml } from "@/lib/termsHtml";

export const metadata = {
  title: "Confirm your booking — Workshop Hub",
};

// Opened from the "Send booking form" WhatsApp the office sends from the
// Calendar: ?d=<date>&b=<business index>&j=<job type id, optional>&p=<phone, optional>.
export default async function ConfirmBookingPage({ searchParams }) {
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.d || "") ? sp.d : "";
  const business = BUSINESSES[Number(sp.b)] || BUSINESSES[0];
  let jobTypeId = "", jobName = "";
  if (sp.j) {
    const { data } = await supabaseAdmin.from("job_types").select("id, name").eq("id", sp.j).maybeSingle();
    if (data) { jobTypeId = data.id; jobName = data.name; }
  }
  const termsHtml = await fetchTermsHtml();
  return <BookingFormLink date={date} business={business} jobTypeId={jobTypeId} jobName={jobName} phone={typeof sp.p === "string" ? sp.p : ""} termsHtml={termsHtml} />;
}
