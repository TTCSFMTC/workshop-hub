import "server-only";

// The full Terms & Conditions shown inside the /book/confirm form, taken live
// from the website's terms page so the form always matches what's published.
// Only plain text structure is kept (headings, paragraphs, lists, bold,
// links); every attribute except a link's href is dropped and anything
// script-like is removed, since this ends up in dangerouslySetInnerHTML.
const TERMS_PAGE = "https://www.warrington4x4.co.uk/terms.html";
const KEEP = new Set(["h1", "h2", "h3", "h4", "p", "ul", "ol", "li", "strong", "b", "em", "i", "br", "a"]);

export async function fetchTermsHtml() {
  try {
    const res = await fetch(TERMS_PAGE, { next: { revalidate: 3600 } });
    if (!res.ok) return null;
    const page = await res.text();
    const start = page.search(/<h1[\s>]/i);
    const end = page.search(/<footer[\s>]/i);
    if (start < 0 || end <= start) return null;
    let html = page.slice(start, end)
      .replace(/<(script|style|iframe|object|embed|form|svg)[\s\S]*?<\/\1>/gi, "")
      .replace(/<!--[\s\S]*?-->/g, "");
    html = html.replace(/<(\/?)([a-z0-9]+)([^>]*)>/gi, (m, close, tag, attrs) => {
      const t = tag.toLowerCase();
      if (!KEEP.has(t)) return "";
      if (close) return `</${t}>`;
      if (t === "a") {
        const href = (attrs.match(/href\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
        const safe = /^(https?:|mailto:|tel:)/i.test(href) ? href : "";
        return safe ? `<a href="${safe.replace(/"/g, "&quot;")}" target="_blank" rel="noreferrer">` : "<a>";
      }
      return `<${t}>`;
    });
    return html.trim() || null;
  } catch {
    return null;
  }
}
