// A PDF's own page on the website (docs/media/pdf-pages.md). The platform reads every PDF put on a website into a page
// (src/media/pdf-page.js) and keeps it beside the website's other files:
//   site-integrations/<site>/pdf-pages.json         the list: which PDF, which page, its title, language and state
//   site-integrations/<site>/pdf-pages/<slug>.html  what the PDF says, as headings, lists and tables
// The website's Worker (src/site-content-worker.js) draws the page inside the website's own home page, and sends every
// link to a PDF that has a page to that page instead. "Download the PDF" on the page still gives the file.
import { composeNewsletterPage, siteNameOf } from "./newsletter-site.js";

export const PDF_PAGES_RENDER_VERSION = 1;
export const PDF_PAGES_PREFIX = "/documents/";
export const pdfPagePath = (slug) => `${PDF_PAGES_PREFIX}${encodeURIComponent(slug)}/`;

const escape = (text) => String(text ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/;

// The list, read safely: only entries with a slug, a page path and a PDF on this website.
export function parsePdfPages(text) {
  let snapshot;
  try { snapshot = typeof text === "string" ? JSON.parse(text || "{}") : text || {}; } catch { snapshot = {}; }
  const pages = (Array.isArray(snapshot?.pages) ? snapshot.pages : []).filter((page) => page && SLUG.test(String(page.slug || ""))
    && typeof page.pdf === "string" && page.pdf.startsWith("/") && !page.pdf.startsWith("//")).slice(0, 2000);
  const byPdf = new Map();
  for (const page of pages) for (const path of [page.pdf, ...(Array.isArray(page.aliases) ? page.aliases : [])]) {
    if (typeof path === "string" && path.startsWith("/") && !byPdf.has(path)) byPdf.set(path, page);
  }
  return { pages, byPdf, bySlug: new Map(pages.map((page) => [page.slug, page])) };
}

const WORDS = {
  en: {
    download: "Download the PDF", pages: (count) => (count === 1 ? "1 page" : `${count} pages`),
    partly: "Part of this document could not be shown here. Download the PDF to read all of it.",
    unreadable: "This document could not be shown as a page. Download the PDF to read it.",
    link: (title) => `Read ${title}`
  },
  es: {
    download: "Descarga el PDF", pages: (count) => (count === 1 ? "1 página" : `${count} páginas`),
    partly: "Una parte de este documento no se puede mostrar aquí. Descarga el PDF para leerlo completo.",
    unreadable: "Este documento no se puede mostrar como página. Descarga el PDF para leerlo.",
    link: (title) => `Leer ${title}`
  },
  tr: {
    download: "PDF'yi indirin", pages: (count) => `${count} sayfa`,
    partly: "Bu belgenin bir kısmı burada gösterilemedi. Tamamını okumak için PDF'yi indirin.",
    unreadable: "Bu belge sayfa olarak gösterilemedi. Okumak için PDF'yi indirin.",
    link: (title) => `${title} okuyun`
  }
};
const wordsFor = (language) => WORDS[String(language || "").slice(0, 2)] || WORDS.en;

const sizeOf = (bytes) => {
  const value = Number(bytes) || 0;
  if (!value) return "";
  return value >= 1024 * 1024 ? `${(value / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(value / 1024))} KB`;
};

// The page's own look: the website's fonts, on a sheet of its own, with tables that read on a phone and painted cells that
// say what they mean. Everything is scoped to .ww-pdf-page. The sheet and its words have their own colours: drawn in the
// website's, a document lay over Brooke Arnold's background photograph and its links read 1.1:1 (Dec 23 2026).
export const PDF_PAGE_STYLE = `<style>
.ww-pdf-page{max-width:1100px;margin:0 auto;padding:32px 20px 56px;box-sizing:border-box;position:relative;background:#fff;color:#1a1a1a}
.ww-pdf-page :is(h1,h2,h3,h4,h5,h6,p,li,dt,dd,th,td,span,strong,em,figcaption,a){color:inherit}
.ww-pdf-page a{text-decoration:underline}
.ww-pdf-page h1{margin:0 0 12px}
.ww-pdf-download{margin:0 0 24px}
.ww-pdf-download a{display:inline-block;padding:10px 16px;border:2px solid currentColor;border-radius:6px;font-weight:600;text-decoration:none}
.ww-pdf-download a:focus-visible,.ww-pdf-table:focus-visible{outline:3px solid currentColor;outline-offset:3px}
.ww-pdf-notice{padding:12px 16px;border-left:4px solid currentColor;margin:0 0 24px}
.ww-pdf-said{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.ww-pdf-key{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px 24px}
.ww-pdf-swatch{display:inline-block;width:1em;height:1em;margin-right:8px;vertical-align:-0.15em;border-radius:2px}
.ww-pdf-tables{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:24px 32px;margin:24px 0}
.ww-pdf-tables h2,.ww-pdf-tables h3,.ww-pdf-tables h4{margin:0 0 8px}
.ww-pdf-table{overflow-x:auto;max-width:100%;margin:0 0 16px}
.ww-pdf-table table{border-collapse:collapse;min-width:100%}
.ww-pdf-table th,.ww-pdf-table td{padding:4px 2px;text-align:center;border-bottom:1px solid rgba(127,127,127,.3)}
.ww-pdf-table th{font-weight:700}
.ww-pdf-marked span:first-child{display:inline-block;box-sizing:border-box;min-width:1.6em;padding:1px 2px;border-radius:4px;background:var(--ww-mark);color:var(--ww-mark-ink);font-weight:600}
.ww-pdf-picture{margin:16px 0}.ww-pdf-picture img{max-width:100%;height:auto}
</style>`;

// The page's main part: its heading, the file, what could not be shown, and what the PDF says.
export function pdfPageFragment(page, html, { language = "en" } = {}) {
  const words = wordsFor(language);
  const lang = page.language && page.language !== String(language || "en").slice(0, 2) ? ` lang="${escape(page.language)}"` : "";
  const facts = [page.pageCount ? words.pages(Number(page.pageCount)) : "", sizeOf(page.bytes)].filter(Boolean).join(", ");
  const notice = page.status === "unreadable" ? words.unreadable : page.status === "partly-read" ? words.partly : "";
  return {
    head: PDF_PAGE_STYLE,
    body: `<article class="ww-pdf-page"${lang}><h1>${escape(page.title || "Document")}</h1>`
      + `<p class="ww-pdf-download"><a href="${escape(page.pdf)}" download>${escape(words.download)}</a>${facts ? ` <span>(${escape(facts)})</span>` : ""}</p>`
      + (notice ? `<p class="ww-pdf-notice">${escape(notice)}</p>` : "")
      + (page.status === "unreadable" ? "" : String(html || ""))
      + "</article>"
  };
}

// What search results show: the document's title, then the website's name; its first words as the description.
function describe(page, html, siteName) {
  const title = [page.title, siteName].filter(Boolean).join(" | ").slice(0, 70);
  const text = String(html || "").replace(/<table[\s\S]*?<\/table>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
  const summary = (text.length > 155 ? `${text.slice(0, 154).replace(/\s+\S*$/, "")}…` : text) || page.title || "";
  return { title, summary };
}

// GET /documents/<slug>/ -> the page, drawn inside the website's home page; without the closing slash, sent to it. Null
// for any other address or a slug the list does not have (the website's own page, or its not-found page, answers then).
// options: { readBody(slug) -> html, shell() -> the home page's Response, language, siteName }
export async function servePdfPage(request, index, { readBody, shell, language = "en", siteName = "" } = {}) {
  if (!["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  const match = /^\/documents\/([^/]+)(\/?)$/.exec(url.pathname);
  if (!match) return null;
  let slug = "";
  try { slug = decodeURIComponent(match[1]); } catch { return null; }
  const page = index.bySlug.get(slug);
  if (!page) return null;
  // A page the website has at this address itself (a copied site's own /documents/bylaws/) stays its own.
  const own = shell ? await Promise.resolve().then(() => shell(url.pathname)).catch(() => null) : null;
  if (own?.ok && (own.headers.get("content-type") || "").includes("text/html")) return own;
  await own?.body?.cancel?.();
  // Typed or shared without its closing slash: sent to the page, as the website sends its own pages. An address the
  // website itself sends somewhere stays the website's.
  if (!match[2]) return own?.status >= 300 && own.status < 400 ? null
    : new Response(null, { status: 307, headers: { location: `${url.pathname}/${url.search}`, "cache-control": "no-store" } });
  const html = page.status === "unreadable" ? "" : await readBody(slug).catch(() => "");
  const fragment = pdfPageFragment(page, html, { language });
  const home = shell ? await Promise.resolve().then(() => shell("/")).catch(() => null) : null;
  if (home?.ok && (home.headers.get("content-type") || "").includes("text/html")) {
    const text = await home.text();
    const { title, summary } = describe(page, html, siteNameOf(text, siteName));
    const composed = composeNewsletterPage(new Response(text, { status: 200, headers: home.headers }), fragment,
      { title, summary, origin: url.origin, canonical: url.href, mainClass: "ww-pdf-main" });
    composed.headers.set("x-ww-pdf-page", String(PDF_PAGES_RENDER_VERSION));
    return request.method === "HEAD" ? new Response(null, composed) : composed;
  }
  const { title, summary } = describe(page, html, siteName);
  const body = `<!doctype html><html lang="${escape(String(language || "en").slice(0, 2))}"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title>`
    + `${summary ? `<meta name="description" content="${escape(summary)}">` : ""}${fragment.head}</head><body><main>${fragment.body}</main></body></html>`;
  return new Response(request.method === "HEAD" ? null : body, { headers: {
    "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "x-ww-pdf-page": String(PDF_PAGES_RENDER_VERSION)
  } });
}

// The page for a link's address, when it is one of this website's PDFs that has a page.
export function pdfPageFor(value, origin, index) {
  if (!value || !index?.byPdf?.size) return null;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin) return null;
    let path = url.pathname;
    try { path = decodeURIComponent(path); } catch { /* as written */ }
    return index.byPdf.get(path) || index.byPdf.get(url.pathname) || null;
  } catch { return null; }
}

// Every link to a PDF that has a page goes to the page; a PDF shown in a frame becomes a link to it. The page's own
// "Download the PDF" (marked download) is left as it is.
export function replacePdfLinks(response, origin, index, { language = "en" } = {}) {
  if (!index?.byPdf?.size || !(response.headers.get("content-type") || "").includes("text/html")) return response;
  const words = wordsFor(language);
  return new HTMLRewriter().on("a[href]", { element(element) {
    if (element.getAttribute("download") !== null) return;
    const page = pdfPageFor(element.getAttribute("href"), origin, index);
    if (page) { element.setAttribute("href", pdfPagePath(page.slug)); element.removeAttribute("target"); }
  } }).on("iframe[src],embed[src],object[data]", { element(element) {
    const page = pdfPageFor(element.getAttribute("src") || element.getAttribute("data"), origin, index);
    if (page) element.replace(`<a href="${pdfPagePath(page.slug)}">${escape(words.link(page.title || "the document"))}</a>`, { html: true });
  } }).transform(response);
}
