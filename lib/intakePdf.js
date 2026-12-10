import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

// pdf-lib's standard fonts (Helvetica) use WinAnsi encoding, which can only
// represent Latin-1-ish characters — anything outside that (emoji, curly
// "smart" quotes from a phone keyboard, other Unicode symbols) makes
// drawText throw and the whole PDF generation fail. Customers often paste
// their original WhatsApp message straight into symptoms/notes, which
// commonly includes emoji, so every piece of free text drawn onto a page
// goes through this first rather than letting one 🤞 break the confirmation.
const sanitizeForPdf = (text) => String(text ?? "").replace(/[^\x00-\xFF]/g, "");

// Renders the vehicle drop-off confirmation as a one-page PDF — customer
// details, symptoms, the work confirmed, and the signature — for the
// customer's own copy and the workshop's Drive record.
export async function generateIntakePdf({
  customerName, phone, email, reg, vehicleModel, symptoms, workConfirmed, price,
  preScanCompleted, signatureName, signatureDataUrl, confirmedAt,
}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let y = 800;
  const left = 50;
  const lineGap = 18;

  const draw = (text, { size = 11, useFont = font, color = rgb(0, 0, 0), gap = lineGap } = {}) => {
    page.drawText(sanitizeForPdf(text), { x: left, y, size, font: useFont, color });
    y -= gap;
  };

  draw("Vehicle Drop-off Confirmation", { size: 18, useFont: bold, gap: 26 });
  draw(new Date(confirmedAt).toLocaleString("en-GB"), { size: 10, color: rgb(0.4, 0.4, 0.4), gap: 28 });

  draw("Customer details", { size: 13, useFont: bold, gap: 20 });
  draw(customerName || "—");
  if (phone) draw(phone);
  if (email) draw(email);
  if (reg) draw(reg);
  if (vehicleModel) draw(vehicleModel);
  y -= 10;

  draw("Symptoms", { size: 13, useFont: bold, gap: 20 });
  const symptomLines = wrapText(symptoms || "—", font, 11, 495);
  symptomLines.forEach((line) => draw(line));
  y -= 10;

  draw("Confirmation of work needed", { size: 13, useFont: bold, gap: 20 });
  draw(workConfirmed || "—");
  if (price) draw(`Price: £${Number(price).toFixed(2)}`);
  y -= 10;

  draw(`Pre scan completed: ${preScanCompleted ? "Yes" : "No"}`, { size: 11 });
  y -= 20;

  draw("Customer confirmation", { size: 13, useFont: bold, gap: 20 });
  draw("I confirm the details above are accurate and I authorise the work as discussed.", { size: 10 });
  y -= 10;

  if (signatureDataUrl) {
    const base64 = signatureDataUrl.split(",")[1] || "";
    const pngBytes = Buffer.from(base64, "base64");
    const pngImage = await doc.embedPng(pngBytes);
    const sigHeight = 90;
    const sigWidth = 300;
    page.drawRectangle({ x: left, y: y - sigHeight, width: sigWidth, height: sigHeight, color: rgb(1, 1, 1) });
    page.drawImage(pngImage, { x: left, y: y - sigHeight, width: sigWidth, height: sigHeight });
    y -= sigHeight + 8;
  }
  draw(`Signed: ${signatureName || "—"}`, { size: 11 });

  return doc.save();
}

// Renders the AI-generated technical write-up (diagnosis interpretation +
// findings, tightened for a warranty company or legal review) as a PDF —
// paginates since a full write-up can run past one page, unlike the
// single-page intake confirmation above. Printed and signed by hand (not a
// digital signature pad like the intake confirmation), so the whole
// document is rendered twice into one PDF — an office copy and a customer
// copy, each with its own signature line — one print job produces both.
export async function generateTechnicalWriteupPdf({ customerName, reg, vehicleModel, jobTypeName, writeup }) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const left = 50;
  const lineGap = 16;
  const top = 800;
  const bottom = 60;

  const renderCopy = (copyLabel) => {
    let page = doc.addPage([595, 842]); // A4
    let y = top;
    const newPage = () => { page = doc.addPage([595, 842]); y = top; };
    const draw = (text, { size = 11, useFont = font, color = rgb(0, 0, 0), gap = lineGap } = {}) => {
      if (y < bottom) newPage();
      page.drawText(sanitizeForPdf(text), { x: left, y, size, font: useFont, color });
      y -= gap;
    };
    const drawSignatureLine = (label, lineWidth) => {
      if (y < bottom + 40) newPage();
      page.drawLine({ start: { x: left, y }, end: { x: left + lineWidth, y }, thickness: 1, color: rgb(0, 0, 0) });
      y -= 14;
      draw(label, { size: 10, color: rgb(0.4, 0.4, 0.4), gap: lineGap + 12 });
    };

    draw("Technical Diagnosis Write-up", { size: 18, useFont: bold, gap: 22 });
    // No date or time printed here — Chris has asked for it to stay off the
    // technical write-up. (The hand-signed "Date" line at the bottom stays: that's
    // for the customer to fill in when they sign.)
    draw(copyLabel, { size: 10, useFont: bold, color: rgb(0.4, 0.4, 0.4), gap: 24 });

    draw("Vehicle", { size: 12, useFont: bold, gap: 18 });
    draw(`${vehicleModel || "—"}${reg ? `  ${reg}` : ""}`);
    if (customerName) draw(customerName);
    if (jobTypeName) draw(`Job booked: ${jobTypeName}`);
    y -= 14;

    draw("Findings", { size: 12, useFont: bold, gap: 18 });
    for (const paragraph of (writeup || "").split(/\n+/)) {
      if (!paragraph.trim()) { y -= 6; continue; }
      for (const line of wrapText(paragraph, font, 11, 495)) draw(line);
      y -= 6;
    }

    y -= 24;
    draw("I confirm the findings above have been explained to me.", { size: 10, gap: lineGap + 16 });
    drawSignatureLine("Customer signature", 260);
    drawSignatureLine("Print name", 260);
    drawSignatureLine("Date", 160);
  };

  renderCopy("Office copy");
  renderCopy("Customer copy");

  return doc.save();
}

// Renders the vehicle handover/collection sign-off as a one-page PDF — the
// customer's legal acknowledgement, taken at collection, that they've
// inspected the vehicle and are happy with the work and its condition.
// Distinct from the drop-off confirmation above (that's taken on arrival,
// before any work is done) and from the technical write-up's hand-signed
// copies (that's an explanation of findings, not a receipt of the vehicle).
export async function generateHandoverPdf({
  customerName, reg, vehicleModel, jobTypeName, signatureName, signatureDataUrl, confirmedAt,
}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let y = 800;
  const left = 50;
  const lineGap = 18;

  const draw = (text, { size = 11, useFont = font, color = rgb(0, 0, 0), gap = lineGap } = {}) => {
    page.drawText(sanitizeForPdf(text), { x: left, y, size, font: useFont, color });
    y -= gap;
  };

  draw("Vehicle Handover Confirmation", { size: 18, useFont: bold, gap: 26 });
  draw(new Date(confirmedAt).toLocaleString("en-GB"), { size: 10, color: rgb(0.4, 0.4, 0.4), gap: 28 });

  draw("Customer details", { size: 13, useFont: bold, gap: 20 });
  draw(customerName || "—");
  if (reg) draw(reg);
  if (vehicleModel) draw(vehicleModel);
  if (jobTypeName) draw(`Work carried out: ${jobTypeName}`);
  y -= 14;

  draw("Customer acknowledgement", { size: 13, useFont: bold, gap: 20 });
  for (const line of wrapText(
    "I confirm that I have inspected the vehicle and am satisfied with the work completed and the condition of the vehicle. I acknowledge that I have received the vehicle back into my possession.",
    font, 11, 495
  )) draw(line);
  y -= 14;

  if (signatureDataUrl) {
    const base64 = signatureDataUrl.split(",")[1] || "";
    const pngBytes = Buffer.from(base64, "base64");
    const pngImage = await doc.embedPng(pngBytes);
    const sigHeight = 90;
    const sigWidth = 300;
    page.drawRectangle({ x: left, y: y - sigHeight, width: sigWidth, height: sigHeight, color: rgb(1, 1, 1) });
    page.drawImage(pngImage, { x: left, y: y - sigHeight, width: sigWidth, height: sigHeight });
    y -= sigHeight + 8;
  }
  draw(`Signed: ${signatureName || "—"}`, { size: 11 });

  return doc.save();
}

function wrapText(text, font, size, maxWidth) {
  const words = sanitizeForPdf(text).split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    const trial = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(trial, size) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = trial;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// The customer's own copy of the (office-approved) plain-English findings,
// sent over WhatsApp as a link alongside the invoice PDF. No date/time on it
// (same rule as the technical write-up) and no signature block.
export async function generateCustomerFindingsPdf({ business, customerName, reg, vehicleModel, jobTypeName, text, mileageIn, mileageOut }) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const left = 50, lineGap = 16, top = 800, bottom = 60;
  let page = doc.addPage([595, 842]);
  let y = top;
  const draw = (t, { size = 11, useFont = font, color = rgb(0, 0, 0), gap = lineGap } = {}) => {
    if (y < bottom) { page = doc.addPage([595, 842]); y = top; }
    page.drawText(sanitizeForPdf(t), { x: left, y, size, font: useFont, color });
    y -= gap;
  };
  draw(business || "Vehicle findings", { size: 11, useFont: bold, color: rgb(0.4, 0.4, 0.4), gap: 20 });
  draw("What we found", { size: 20, useFont: bold, gap: 26 });
  draw(`${vehicleModel || "Your vehicle"}${reg ? `  ${reg}` : ""}`, { size: 12, useFont: bold, gap: 18 });
  if (customerName) draw(customerName);
  if (jobTypeName) draw(`Job: ${jobTypeName}`);
  const miles = (v) => (v === null || v === undefined || String(v).trim() === "" ? null : Number.isFinite(Number(v)) ? `${Number(v).toLocaleString("en-GB")} miles` : String(v));
  if (miles(mileageIn)) draw(`Mileage in: ${miles(mileageIn)}`);
  if (miles(mileageOut)) draw(`Mileage out: ${miles(mileageOut)}`);
  y -= 14;
  for (const paragraph of String(text || "").split(/\n+/)) {
    if (!paragraph.trim()) { y -= 6; continue; }
    for (const line of wrapText(paragraph, font, 11, 495)) draw(line);
    y -= 6;
  }
  return doc.save();
}
