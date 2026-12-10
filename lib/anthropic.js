import "server-only";

// Turns a technician's raw, often dictated, diagnosis notes into a short,
// clear explanation a customer can read and act on — used on the distance
// customer approval report. The technician's raw notes stay stored
// separately as the evidence record; this is only the polished version
// shown to the customer, and office reviews it before it's sent.

const API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = "claude-sonnet-5";

export async function generateApprovalWriteup({ vehicleReg, vehicleModel, jobTypeName, rawNotes, price, inStock }) {
  const prompt = `You are writing a short, clear explanation for a customer of an independent vehicle workshop, describing extra work a technician has found is needed beyond the job originally booked in.

Vehicle: ${vehicleModel || "vehicle"} (${vehicleReg || "no registration given"})
Original job booked: ${jobTypeName || "not specified"}
${inStock ? "The part needed is already in stock, so this work can be completed while the vehicle is still at the workshop." : "This part is not currently in stock and would need to be ordered before this work can be done."}

Technician's raw notes on what was found:
"""
${rawNotes}
"""

Write 2-4 short paragraphs in plain English explaining what was found and why the extra work is needed. Do not invent technical details that aren't in the notes above. Do not mention the price — that's shown separately on the report. Write only the explanation itself: no greeting, no sign-off, no headings.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1024,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Anthropic write-up generation failed: ${JSON.stringify(data)}`);
  // Sonnet 5 can return an extended-thinking block ahead of the actual text
  // block, so pick out the text block(s) by type rather than assuming index 0.
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  if (!text) throw new Error("Anthropic returned an empty write-up");
  return text;
}

// Turns the technician's raw interpretation and diagnosis notes into a
// concise technical write-up suitable for a warranty company or legal
// review — the opposite brief to the customer approval write-up above:
// keep the technical language and specifics, don't soften or simplify
// anything, just tighten the raw dictated notes into a clear report.
export async function generateTechnicalWriteup({ vehicleReg, vehicleModel, jobTypeName, symptoms, diagnosisFindings }) {
  const prompt = `You are writing a concise technical write-up of a vehicle diagnosis, for a warranty company or legal review. The reader is technically literate — do not simplify or soften technical language, and do not omit technical detail that's present in the notes below.

Vehicle: ${vehicleModel || "vehicle"} (${vehicleReg || "no registration given"})
Job booked: ${jobTypeName || "not specified"}

Customer-reported symptoms:
"""
${symptoms || "Not recorded"}
"""

Technician's diagnosis findings:
"""
${diagnosisFindings || "Not recorded"}
"""

Write a concise technical report in plain text (no markdown formatting, no headings) covering: the reported symptom, the diagnostic approach, and the findings. Do not invent any technical detail that isn't present in the notes above — if a section has nothing recorded, state that plainly rather than filling in a plausible-sounding explanation. Write only the report itself: no greeting, no sign-off.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1024,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Anthropic technical write-up generation failed: ${JSON.stringify(data)}`);
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  if (!text) throw new Error("Anthropic returned an empty technical write-up");
  return text;
}

// Converts a technician's Albanian dictation (captured as raw text by the
// browser's Albanian speech recognition — see DictateField) into English, so
// office and anyone downstream (warranty write-ups, job cards) can read it
// without needing the technician to redictate or retype it themselves.
export async function translateToEnglish({ text }) {
  const prompt = `Translate the following Albanian text into English. It was dictated by a vehicle workshop technician, so preserve mechanical/technical terminology as accurately as possible (engines, timing chains, parts, symptoms, vehicle makes and models). Respond with the English translation only — no commentary, no notes, no quotation marks.

"""
${text}
"""`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1024,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Anthropic translation failed: ${JSON.stringify(data)}`);
  const translated = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  if (!translated) throw new Error("Anthropic returned an empty translation");
  return translated;
}

// Turns a transcribed WhatsApp voice note ("add six timing chain kits") into
// a specific part + quantity to add to stock. Only ever matches against the
// real parts list passed in — never invents a part — so an unclear or
// off-topic voice note comes back as low confidence rather than a guess
// getting written to real stock (the WhatsApp route only acts on
// confidence:"high", and always asks the technician to confirm first either
// way — see app/api/whatsapp/stock/route.js).
export async function parseStockVoiceNote({ transcript, parts }) {
  const partsList = parts.map((p) => `${p.id} | ${p.name} (${p.unit})`).join("\n");
  const prompt = `A vehicle workshop technician left a voice note about adding stock. Here is the transcript:

"""
${transcript}
"""

Here is the full list of known parts (id | name (unit)) — only ever pick a part from this list, never invent one:
${partsList}

Work out which part they mean and what quantity to add. Respond with strict JSON only — no markdown formatting, no commentary before or after — matching exactly this shape:
{ "partId": string or null, "qty": number or null, "confidence": "high" or "low", "note": string }

Use "confidence":"low" if you're not reasonably sure which part was meant, or the quantity is unclear — still give your best guess for partId/qty if you have one, just flag it as low confidence. "note" is a short (under 15 words) plain description of what you understood, e.g. "6 x Timing Chain Kit (Ingenium)" — this gets shown back to the technician to confirm.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 512,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Anthropic stock voice note parse failed: ${JSON.stringify(data)}`);
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  if (!text) throw new Error("Anthropic returned an empty response while parsing the voice note");

  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error(`Could not parse stock voice note result as JSON: ${cleaned.slice(0, 300)}`);
  }
}

// Reads a scanned supplier invoice PDF and pulls out the fields office needs
// to file it and (once confirmed) post it to Zoho Books as a Bill. Returns
// parsed JSON, not prose — unlike the two write-up functions above, this is
// structured data the review UI pre-fills a form with, not text shown as-is.
export async function extractInvoiceData({ pdfBase64 }) {
  const instructions = `This is a supplier invoice for a vehicle repair workshop's parts purchases. Extract its details as strict JSON only — no markdown formatting, no code fences, no commentary before or after — matching exactly this shape:

{
  "vendor_name": string or null,
  "invoice_number": string or null,
  "invoice_date": string or null (YYYY-MM-DD),
  "due_date": string or null (YYYY-MM-DD),
  "subtotal": number or null,
  "tax": number or null,
  "total": number or null,
  "line_items": [{ "description": string, "quantity": number, "unit_price": number or null, "amount": number }]
}

If a field isn't present on the invoice, use null (or an empty array for line_items) rather than guessing. Respond with the JSON object only.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 2048,
      messages: [{
        role: "user",
        content: [
          { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdfBase64 } },
          { type: "text", text: instructions },
        ],
      }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Anthropic invoice extraction failed: ${JSON.stringify(data)}`);
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  if (!text) throw new Error("Anthropic returned an empty response while extracting the invoice");

  // Claude occasionally wraps JSON in a ```json fence despite being told not
  // to — strip it defensively rather than failing the whole upload over it.
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error(`Could not parse invoice data as JSON: ${cleaned.slice(0, 300)}`);
  }
  return parsed;
}

// Shared between extractQuoteFromScript (pasted text) and extractQuoteFromPdf
// (an uploaded PDF quote/reference sheet) — same target shape and rules
// either way, just a different content block carrying the source material.
const QUOTE_EXTRACTION_INSTRUCTIONS = `The material below relates to a vehicle repair job — it might be a diagnosis with parts/labour costs, a formatted quote, a reference price table, a numbered parts list, a rough breakdown (AI-drafted text, or a scanned/typed PDF), or a warranty/insurance company's schedule or booking confirmation (customer and vehicle details, possibly with no pricing at all). Pull out whatever's present into a structured quote.

Return strict JSON only — no markdown formatting, no code fences, no commentary before or after — a single JSON object in this exact shape:

{
  "customer_name": string or null,
  "customer_email": string or null,
  "customer_phone": string or null,
  "customer_address": string or null (the customer's/policyholder's postal address, if given — combine multiple address lines into one string),
  "vehicle": string or null (reg plate, make/model/year — whatever's mentioned),
  "line_items": [
    { "type": "part" or "labour", "description": string, "quantity": number, "unit_price": number }
  ],
  "vat_rate": number (the VAT percentage intended — use 20 if not specified or unclear),
  "notes": string or null (anything else worth carrying over, e.g. caveats about the diagnosis)
}

Rules:
- unit_price is always the price PER UNIT, EXCLUDING VAT (net) — if the source only gives VAT-inclusive or lump-sum prices, back-calculate the net unit price yourself.
- If a price is given as a RANGE (e.g. "£30 to £105") rather than one fixed figure, use the midpoint of the range, rounded to the nearest whole pound, as unit_price — never skip an item just because its price is a range rather than one exact number.
- If a component has a part/OE number (e.g. "LR091740"), fold it into the description text, e.g. "Primary/lower timing chain (LR091740)" — don't drop it, and don't mistake it for a price just because it contains digits. If several superseded/alternative numbers are listed for one component, just use the first one.
- Split labour into its own line item(s) (e.g. "Labour — 3 hours @ £75/hr") rather than folding it into a part's price. Use quantity = hours where a rate is given.
- One line item per distinct part or labour task — don't merge unrelated items into one line.
- If no customer name/vehicle/address is mentioned, use null rather than guessing.
- Extract every item that has any price information attached, even if the overall material reads more like a reference price list than a finished customer quote — this is a first draft a human reviews and edits afterward, not a final answer, so it's always better to include your best-guess price for an item than to omit it.
- A document with no pricing at all (e.g. just a warranty schedule with customer/vehicle details) is still useful — return an empty line_items array in that case rather than treating it as a failure, since the customer/vehicle/address fields are still worth extracting on their own.

Respond with the JSON object only.`;

function parseQuoteJson(data) {
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  if (!text) throw new Error("Anthropic returned an empty response while extracting the quote");
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error(`Could not parse quote data as JSON: ${cleaned.slice(0, 300)}`);
  }
}

// Reads a pasted "script" — the reply from a Claude or ChatGPT conversation
// where office drafted a repair quote (diagnosis, parts needed, labour
// estimate) for a customer who hasn't booked in yet — and pulls out a
// structured quote: customer/vehicle details if mentioned, and a line-item
// list split into parts vs labour. Unit prices are asked for net of VAT (UK
// trade convention: quote net, add VAT, show total) since the Quotes tab
// re-derives subtotal/VAT/total itself from the line items rather than
// trusting the model's own arithmetic.
export async function extractQuoteFromScript({ scriptText }) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4096,
      messages: [{
        role: "user",
        content: `${QUOTE_EXTRACTION_INSTRUCTIONS}\n\n"""\n${scriptText}\n"""`,
      }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Anthropic quote extraction failed: ${JSON.stringify(data)}`);
  return parseQuoteJson(data);
}

// Same idea as extractQuoteFromScript, but for an uploaded PDF — a
// supplier's quote, a printed parts/price sheet, or anything else with a
// priced breakdown someone would rather upload than retype. Same
// instructions and output shape either way.
export async function extractQuoteFromPdf({ pdfBase64 }) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4096,
      messages: [{
        role: "user",
        content: [
          { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdfBase64 } },
          { type: "text", text: QUOTE_EXTRACTION_INSTRUCTIONS },
        ],
      }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Anthropic quote PDF extraction failed: ${JSON.stringify(data)}`);
  return parseQuoteJson(data);
}

// Reads a technician's phone video of a vehicle and drafts a diagnostic. Claude
// can't take video, so the browser sends still frames (with their time in the
// video) plus a Whisper transcript of what the technician said while filming.
// The result is only ever a DRAFT for the technician to check and edit.
export async function generateVideoDiagnostic({ vehicleReg, vehicleModel, jobTypeName, symptoms, existingFindings, transcript, frames }) {
  const intro = `You are helping a technician at an independent vehicle workshop write up a diagnosis from a video they filmed on their phone. You are given still frames taken from the video (each labelled with its time in the video) and, if there was any speech, a transcript of what was said while filming. The transcript may be in English or Albanian — if it is Albanian, translate what you use into English.

Vehicle: ${vehicleModel || "vehicle"} (${vehicleReg || "no registration given"})
Job booked: ${jobTypeName || "not specified"}

Customer-reported symptoms:
"""
${symptoms || "Not recorded"}
"""

Technician's findings already written on the job card:
"""
${existingFindings || "None yet"}
"""

Transcript of the technician's commentary while filming:
"""
${transcript || "No speech could be picked up from the video."}
"""

The frames follow.`;

  const content = [{ type: "text", text: intro }];
  for (const f of frames) {
    content.push({ type: "text", text: `Frame at ${f.label}:` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: f.data } });
  }
  content.push({
    type: "text",
    text: `Write the diagnostic as plain text (no markdown symbols, no asterisks or hashes), using exactly these headings, each on its own line followed by a colon:

What the video shows:
What the technician said:
Likely cause:
Evidence:
Recommended work:
Could not tell from the video:

Rules:
- Only state what is actually visible in the frames or said in the transcript. Never invent measurements, part numbers, fault codes or findings.
- Say clearly when something is unclear, hidden, out of focus or only a possibility, and put it under "Could not tell from the video".
- Refer to the time in the video (for example "at 0:42") when pointing at something seen.
- If the transcript or the technician's existing findings already state a cause, build on them rather than contradicting them without a reason.
- Do not include any date or time of day, any prices, or any customer details.
- Be concise and technical. This is a draft the technician will check before it goes on the job card.`,
  });

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: 2048, messages: [{ role: "user", content }] }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Anthropic video diagnostic failed: ${JSON.stringify(data)}`);
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  if (!text) throw new Error("Anthropic returned an empty diagnostic");
  return text;
}

// Customer-facing version of the technician's diagnosis findings, drafted for
// the office to read, edit and approve before it's emailed with the invoice.
// Plain English, honest, nothing invented — the opposite brief to the
// technical write-up (which stays technical for warranty/legal use).
export async function generateCustomerFindings({ vehicleReg, vehicleModel, jobTypeName, symptoms, diagnosisFindings, customerName }) {
  const prompt = `You are writing the "what we found" section of an email to a vehicle workshop customer, sent together with their invoice. Turn the technician's notes into clear, friendly, honest plain English a non-mechanic can follow.

Customer: ${customerName || "the customer"}
Vehicle: ${vehicleModel || "vehicle"} (${vehicleReg || "no registration given"})
Job carried out: ${jobTypeName || "not specified"}

What the customer reported:
"""
${symptoms || "Not recorded"}
"""

Technician's notes:
"""
${diagnosisFindings || "Not recorded"}
"""

Rules:
- Plain text only: no markdown, no bullet symbols, no headings. Short paragraphs; a short "-" list is fine for separate findings.
- Only say what is in the notes. Do not invent causes, measurements, parts or advice. If the notes are thin, keep it short.
- Explain technical terms briefly in everyday words (e.g. "timing chain stretch" = the chain that keeps the engine's moving parts in step had worn and lengthened).
- Mention anything the customer should keep an eye on or have looked at later ONLY if the notes say so.
- Do not mention prices, dates, times, or the invoice.
- Do not blame anyone (previous garages, the customer). Stay neutral and factual.
- No greeting and no sign-off: write only the findings text itself.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: 900, messages: [{ role: "user", content: prompt }] }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Anthropic customer findings generation failed: ${JSON.stringify(data)}`);
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  if (!text) throw new Error("Anthropic returned empty customer findings");
  return text;
}
