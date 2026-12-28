// Resolving the owner's content while a page is served, for any site's Worker.
//
// This ships into a generated site alongside site-content-rules.js and is the
// ONE implementation of the serving path. It used to be written inline into
// the scaffold's Worker template, which meant a site retrofitted by hand and a
// site built by the pipeline resolved content through two copies of the same
// code - and the whole reason site-content-rules.js has no imports is that two
// copies of this logic drift.
//
// It wraps a Worker's default export rather than editing its routing:
//
//   const siteHandler = { async fetch(request, env, ctx) { ... } };
//   export default withSiteContent(siteHandler, { key: "site-content/<id>.json" });
//
// which is what makes it retrofittable. The four sites already in production
// have four differently shaped fetch handlers - one returns assets from three
// places, one is 588 lines with an email path - and none of them has to be
// understood for this to work. Whatever HTML the site produces, this resolves;
// everything else passes straight through untouched.
//
// The page already contains working values, because the tagging pass wrote the
// tag beside the value and never instead of it. So this only ever OVERRIDES: a
// missing document, an unreadable bucket, a binding that is not there, or a
// throw anywhere in here all serve exactly the page in the repository. That is
// what makes it safe to run on every request.

import { CONTENT_RULES_VERSION, SITE_FONTS_PATH, googleSheet, ownFontImports, ownFontsHref, I18N_ATTRIBUTES, contentTransforms, creditShown, imageContent, languageContent, parseContent, parseImageIndex, seoVerificationFile } from "./site-content-rules.js";
import { NEWSLETTER_RENDER_VERSION, newsletterPath, newsletterSiteName, publishedNewsletters, replaceNewsletterPdfs, serveNewsletter, withoutUnpublishedIssues } from "./newsletter-site.js";
import { COLLECTIONS_RENDER_VERSION, PAGE_ADDITIONS_PATH, addCollectionNav, addSitemapPages, collectionSitemap, fillCollectionPlaces, parseCollectionsIndex, parsePageAdditions, serveCollection } from "./collection-pages-site.js";
import { DATED_RENDER_VERSION, addModuleNav, eventHighlights, moduleNavLinks, newsletterSnapshot, parseEventsSnapshot, serveDatedPage } from "./dated-page-site.js";
import { PAGE_CONTENT_HEADER, eventPageContent, eventPageMap, eventPagePaths, eventShareCard, parseEventPages, serveEventPage } from "./event-page-site.js";
import { parseLooks } from "./look-site.js";
import { POPUPS_RENDER_VERSION, activePopup, addPopup, parsePopups, popupAsset } from "./popup-site.js";
import { FAQ_PAGE_PATH, FAQ_RENDER_VERSION, addFaqs, parseFaqs, serveFaqPage } from "./faq-site.js";
import { SIGNUPS_RENDER_VERSION, addSignupForm, parseSignups, signupAsset } from "./signups-site.js";
import { MESSAGES_RENDER_VERSION, addMessagesBox, messagesAsset, parseMessages, serveMessagesApi } from "./messages-site.js";
import { PDF_PAGES_PREFIX, parsePdfPages, pdfPagePath, replacePdfLinks, servePdfPage } from "./pdf-pages-site.js";
import { addLeadSource, leadSourceAsset, withCheckedSource } from "./lead-source-site.js";
import { JOIN_PREFIX, SIGNUP_FORMS_RENDER_VERSION, addSignupForms, parseSignupForms, serveJoinConfirm, serveJoinPage, signupFormsAsset, signupFormsFor } from "./signup-forms-site.js";
import { CUSTOMER_RUNTIME_VERSION, SCHEDULER_RENDER_VERSION, bookingLanguage, bookingPageKey, addCustomerAccountNav, customerAccountRoute, customerAccountSnapshot, partnerApiRoute, webAppRoute, webAppSnapshot, addWebAppEntry } from './site-customer-runtime.js';

// Long enough that a page view does not usually pay for a bucket read, short
// enough that an owner who saves a phone number sees it almost at once.
export const CONTENT_TTL_MS = 20_000;

// One reader per Worker instance, holding the document between requests.
export function siteContentReader({ key, binding = "MEDIA", ttlMs = CONTENT_TTL_MS } = {}) {
  let cache = { at: 0, document: null };
  return async function read(env) {
    const bucket = env?.[binding];
    if (!bucket || !key) return "";
    const now = Date.now();
    if (cache.document !== null && now - cache.at < ttlMs) return cache.document;
    try {
      const object = await bucket.get(key);
      // R2 answers with an object to read; KV answers with the string itself.
      // Both are bindings an operator can reasonably point this at, and the
      // difference is otherwise a silent no-op.
      const document = typeof object === "string" ? object : object ? await object.text() : "";
      cache = { at: now, document };
      return document;
    } catch {
      // A bucket that will not answer is not a reason to serve a broken page.
      // Cached as empty so one outage is not one bucket read per request.
      cache = { at: now, document: "" };
      return "";
    }
  };
}

// HTMLRewriter because it streams: no DOM is built, nothing is buffered, and a
// page with nothing to resolve costs one cached bucket read.
export function resolveContent(response, document, options = {}) {
  try {
    // A preview still has work to do on a site whose owner has saved nothing:
    // the point of it is to show them where a photograph would go.
    if (!document && !options.highlight && !options.origin) return response;
    const transforms = contentTransforms(document, options);
    if (!transforms.length) return response;
    let rewriter = new HTMLRewriter();
    for (const transform of transforms) {
      if (typeof transform.text === "function") {
        // The text arrives in pieces: each is held back until the last, which is replaced by the whole, rewritten.
        let held = "";
        rewriter = rewriter.on(transform.selector, {
          text(chunk) {
            held += chunk.text;
            if (!chunk.lastInTextNode) { chunk.remove(); return; }
            const whole = held;
            held = "";
            let next = whole;
            try { next = String(transform.text(whole)); } catch { next = whole; }
            chunk.replace(next, { html: true });
          }
        });
        continue;
      }
      rewriter = rewriter.on(transform.selector, {
        element(element) {
          // One element failing to resolve must not fail the page.
          try { transform.apply(element); } catch { /* leave it as written */ }
        }
      });
    }
    return rewriter.transform(response);
  } catch {
    return response;
  }
}

// The page a review request links to, served by the website's Worker as it is (see serve()).
export const ORDER_REVIEW_PAGE = /^\/order-review\/?$/;

// True only for a page. A stylesheet, a photograph or a JSON endpoint has
// nothing to resolve, and an error page is not the owner's content.
export function resolvable(response) {
  if (!response || !response.ok || !response.body) return false;
  return String(response.headers?.get?.("content-type") || "").includes("text/html");
}

// What the console asked to be shown, if anything. Read from the query string
// because an iframe is the only thing that has to produce it.
export function previewFrom(request) {
  try {
    const params = new URL(request.url).searchParams;
    const highlight = String(params.get("ww-slot") || "").slice(0, 80);
    if (!highlight) return {};
    const trying = params.get("ww-try");
    const cropPoint = (name) => {
      const value = Number(params.get(name));
      return Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value) : null;
    };
    const x = cropPoint("ww-crop-x");
    const y = cropPoint("ww-crop-y");
    const rawZoom = Number(params.get("ww-crop-zoom"));
    const zoom = Number.isFinite(rawZoom) && rawZoom >= 10 && rawZoom <= 250 ? Math.round(rawZoom) : 100;
    const crop = x === null || y === null ? null : { x, y, zoom };
    return {
      highlight,
      // One value, for one response, for the slot being looked at. It cannot
      // name a different field, and the kind still comes from the page.
      preview: trying === null ? null : {
        id: highlight,
        value: String(trying).slice(0, 200),
        ...(crop ? { crop } : {})
      }
    };
  } catch {
    return {};
  }
}

// The owner portal is a different, trusted origin from every managed site.
// Most sites deliberately send X-Frame-Options: SAMEORIGIN, which is exactly
// what a public page should do, but it also makes the portal's read-only
// `?ww-slot=` frame blank. Relax framing *only* for that no-store preview
// response; it has no authenticated controls or mutations and is explicitly
// excluded from search. `frame-ancestors` is the modern, origin-specific
// control; X-Frame-Options cannot name an allowlisted origin, so it must be
// removed for this one response.
export const PORTAL_FRAME_ANCESTORS = "https://jaybirddigital.com https://www.jaybirddigital.com https://wheelerswebsites.com https://www.wheelerswebsites.com";

export function previewContentSecurityPolicy(existing = "") {
  const directives = String(existing || "")
    .split(";")
    .map((directive) => directive.trim())
    .filter((directive) => directive && !/^frame-ancestors(?:\s|$)/i.test(directive));
  directives.push(`frame-ancestors ${PORTAL_FRAME_ANCESTORS}`);
  return directives.join("; ");
}

export function markPreviewResponse(response) {
  const marked = new Response(response.body, response);
  marked.headers.set("x-robots-tag", "noindex, nofollow");
  marked.headers.set("cache-control", "no-store");
  marked.headers.delete("x-frame-options");
  marked.headers.set("content-security-policy", previewContentSecurityPolicy(marked.headers.get("content-security-policy")));
  return marked;
}

// The dated items table's published snapshot, for a hand-written Worker that
// does not serve it itself. Generated Workers route these before this wrapper.
async function serveDatedItems(request, env, { eventsKey, binding = "MEDIA" }) {
  const url = new URL(request.url);
  const calendar = url.pathname === "/events.ics";
  if (request.method !== "GET" || (!calendar && url.pathname !== "/api/events")) return null;
  const key = calendar ? eventsKey.replace(/events\.json$/, "feed.ics") : eventsKey;
  const object = await env?.[binding]?.get(key).catch(() => null);
  if (!object) return calendar ? new Response("Not found", { status: 404 }) : Response.json({ enabled: false, events: [] });
  // The list and the calendar read only the events: the parts' blocks and the seating charts stay for the event pages.
  const body = calendar ? object.body : await object.text().then((text) => {
    try { const { parts, seating, ...rest } = JSON.parse(text); return parts || seating ? JSON.stringify(rest) : text; } catch { return text; }
  });
  return new Response(body, { headers: {
    "content-type": calendar ? "text/calendar; charset=utf-8" : "application/json; charset=utf-8",
    "cache-control": "public, max-age=60, stale-while-revalidate=3600"
  } });
}

// Public booking entry points carry only a portal URL; profiles and availability stay behind the platform API.
export function schedulerSnapshot(text, siteId, portalOrigin = "https://jaybirddigital.com") {
  try {
    const value = JSON.parse(text || "{}");
    const url = new URL(value.bookingUrl);
    if (value.enabled !== true || !["https://jaybirddigital.com", "https://dev.jaybirddigital.com", "https://wheelerswebsites-staging.jaybirddigital.workers.dev"].includes(portalOrigin)
      || url.origin !== portalOrigin || url.pathname !== "/booking"
      || url.searchParams.get("id") !== siteId || [...url.searchParams.keys()].some(key => key !== "id")) return null;
    // menu: false = the bookings include nothing booked from the menu (src/scheduler/context.js bookingInMenu); a snapshot
    // published before that field existed has none and keeps the Book now item.
    // pages: the website's own pages that are about something guests book (addBookingBox).
    const pages = (Array.isArray(value.pages) ? value.pages : []).filter((page) => typeof page === "string" && page.startsWith("/")).slice(0, 500);
    return { bookingUrl: url.href, ...(value.menu === false ? { menu: false } : {}), ...(pages.length ? { pages } : {}) };
  } catch { return null; }
}
// The platform's own booking page, for a website that cannot draw the booking page into its own pages (no <main> on
// its home page). A website that can draws it at /_booking/ itself (site-customer-runtime.js customerAccountRoute).
export function schedulerEntry(request, snapshot) {
  if (!snapshot || !["GET", "HEAD"].includes(request.method)
    || !["/_booking", "/_booking/", "/_guest-account", "/_guest-account/"].includes(new URL(request.url).pathname)) return null;
  return new Response(null, { status: 302, headers: { location: snapshot.bookingUrl, "cache-control": "no-store" } });
}
// THE PAGES' OWN BOOK BUTTONS. A page written for a website whose plan includes bookings carries its call to action as a
// link to /_booking/ marked data-ww-booking-link and, when nothing could be booked yet as it was written, a request form
// marked data-ww-booking-request beside it with the link hidden (scripts/generate-site-build.mjs bookingsContext). Which
// of the two a visitor sees is decided here, as the page is served, from the bookings snapshot: bookings on shows every
// Book link and hides every request form; bookings off hides the links (never a dead link) and shows the forms. So the
// owner's setting bookings up changes the pages at once, with nothing rebuilt. A link to any other address is left as
// written. The one rule in the head is what makes hidden mean hidden on a button whose own class sets its display.
export const BOOKING_PLACES_STYLE = "<style>[data-ww-booking-link][hidden],[data-ww-booking-request][hidden]{display:none!important}</style>";
export function applyBookingPlaces(response, snapshot) {
  if (typeof HTMLRewriter === "undefined") return response;
  const live = Boolean(snapshot);
  return new HTMLRewriter()
    .on("head", { element(element) { element.append(BOOKING_PLACES_STYLE, { html: true }); } })
    .on("a[data-ww-booking-link]", { element(element) {
      if (!/^\/_booking\/?(?:[?#]|$)/.test(String(element.getAttribute("href") || ""))) return;
      if (live) element.removeAttribute("hidden"); else element.setAttribute("hidden", "");
    } })
    .on("[data-ww-booking-request]", { element(element) {
      if (live) element.setAttribute("hidden", ""); else element.removeAttribute("hidden");
    } }).transform(response);
}
// A PAGE ABOUT ONE THING GUESTS BOOK (a room, a haircut, a class) shows its free dates and price right there. The bookings
// snapshot names those pages (pages, from site_schedule_resources.page_path), and this writes an empty box at the end of
// such a page with the small script that stands it where the page's Book button is and fills it (public/booking-box.js,
// public/booking-site.css). Bookings off, or a page nothing names: the page as the website wrote it. A page in another
// language is matched by its address after the language, and its booking page is that language's.
export function addBookingBox(response, snapshot, { siteId, pathname, language = "en", languagePrefixes = [] }) {
  if (typeof HTMLRewriter === "undefined" || !snapshot?.pages || response.status !== 200 || !resolvable(response)) return response;
  const key = bookingPageKey(pathname);
  const prefix = (languagePrefixes || []).find((code) => key === `/${code}` || key.startsWith(`/${code}/`)) || "";
  const page = [key, ...(prefix ? [key.slice(prefix.length + 1) || "/"] : [])].find((candidate) => snapshot.pages.includes(candidate));
  if (!page) return response;
  const quoted = (text) => String(text).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return new HTMLRewriter().on("body", { element(element) {
    element.append(`<div class="ww-customer-account ww-booking ww-booking-box" data-ww-booking-box="${quoted(page)}" data-ww-booking-site="${quoted(siteId)}" data-ww-booking-page="${prefix ? `/${quoted(prefix)}` : ""}/_booking/" data-ww-lang="${quoted(bookingLanguage(prefix, language))}"></div>`
      + '<script type="module" src="/_account/assets/booking-box.js"></script>', { html: true });
  } }).transform(response);
}
// FORMS FROM OTHER SERVICES. A form shown in a frame (JotForm, Typeform, Google Forms ...) arrives in a page by many paths: the
// copy, the builder, the editor, the assistant's embed library. Each draws the frame inside a wrapper, and a wrapper left as a
// video box (.embed-wide, 16:9) makes a form on a phone a 390 x 219 strip with the rest cut off (Halt the Hate's two forms,
// 2026-12-17). So the one place every page passes, this one, marks a frame whose address is a form builder's, lets its wrapper
// take the frame's height, and loads a small script that sets that height from the form's own message (JotForm's
// "setHeight:<px>"). Until the form speaks, or for a form that never does, the frame is as tall as a phone's form usually is.
// A video, a map or any other frame is not touched.
export const FORM_FRAMES_PATH = "/_ww/form-frames.js";
export const FORM_FRAMES_VERSION = 1;
const FORM_FRAME_SRC = /^(?:https?:)?\/\/(?:[a-z0-9-]+\.)?(?:jotform\.com|typeform\.com|forms\.gle|tally\.so|airtable\.com\/embed|wufoo\.com\/forms|formstack\.com|hsforms\.com|formsite\.com|cognitoforms\.com|paperform\.co)(?:[/?#]|$)|^(?:https?:)?\/\/docs\.google\.com\/forms\//i;
export const FORM_FRAMES_STYLE = "<style>.embed:has(>iframe[data-ww-form-frame]){aspect-ratio:auto!important;height:auto!important;padding:0!important}"
  + "iframe[data-ww-form-frame]{display:block;width:100%!important;max-width:100%;border:0;height:var(--ww-form-h,780px)!important}"
  + "@media(max-width:720px){iframe[data-ww-form-frame]{height:var(--ww-form-h,1500px)!important}}</style>";
export const FORM_FRAMES_SOURCE = `(() => {
  const frames = () => Array.from(document.querySelectorAll("iframe[data-ww-form-frame]"));
  const heightOf = (data) => {
    if (typeof data === "string") { const found = /^setHeight:(\\d{2,5})(?::|$)/.exec(data); return found ? Number(found[1]) : 0; }
    if (data && typeof data === "object") { const value = Number(data.setHeight ?? data.frameHeight ?? data.height); return Number.isFinite(value) ? value : 0; }
    return 0;
  };
  window.addEventListener("message", (event) => {
    const height = Math.round(heightOf(event.data));
    if (height < 100 || height > 20000) return;
    for (const frame of frames()) if (frame.contentWindow === event.source) frame.style.setProperty("--ww-form-h", height + "px");
  });
})();
`;
export function formFrameAsset(request) {
  if (!["GET", "HEAD"].includes(request.method) || new URL(request.url).pathname !== FORM_FRAMES_PATH) return null;
  return new Response(request.method === "HEAD" ? null : FORM_FRAMES_SOURCE, {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=300, stale-while-revalidate=86400", "x-content-type-options": "nosniff" }
  });
}
export function addFormFrames(response) {
  if (typeof HTMLRewriter === "undefined" || !resolvable(response)) return response;
  let found = false;
  return new HTMLRewriter()
    .on("iframe", { element(element) {
      if (!FORM_FRAME_SRC.test(String(element.getAttribute("src") || element.getAttribute("data-src") || "").trim())) return;
      found = true;
      element.setAttribute("data-ww-form-frame", "");
    } })
    .on("body", { element(element) {
      element.onEndTag((end) => { if (found) end.before(`${FORM_FRAMES_STYLE}<script src="${FORM_FRAMES_PATH}?v=${FORM_FRAMES_VERSION}" defer></script>`, { html: true }); });
    } }).transform(response);
}
// LAYOUTS A COPY LEFT WITHOUT THEIR SCRIPT. Two builders place a block's items from a script the copy does not carry, and
// the items then lie on top of what is around them (found by the accessibility check, 2026-12-23):
//   - Squarespace's "autocolumns" summary block: the items are absolute with no place, the list has no height, and its
//     picture lies over the newsletter form below it (Roosevelt Library, on phones). The copy handles "autogrid" only.
//   - Wix's gallery behind "Load more": the later rows are set to no height, their pictures spill over one another and
//     over the titles, and the button does nothing, so those videos cannot be reached (Berk Agar, /videos/).
// Only a block found in that state is touched: items the source's script placed have a place written on them.
export const COPIED_LAYOUTS_PATH = "/_ww/copied-layouts.js";
export const COPIED_LAYOUTS_VERSION = 1;
const UNPLACED = '.summary-block-wrapper[data-design="autocolumns"] .summary-item-list:has(>.summary-item.positioned:not([style*="top"]))';
export const COPIED_SUMMARY_STYLE = `<style>${UNPLACED}{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--ww-column,270px)),1fr));`
  + `gap:var(--ww-gutter,24px);align-items:start;height:auto!important}${UNPLACED}::before,${UNPLACED}::after{display:none!important}`
  + `${UNPLACED}>.summary-item{position:relative!important;top:auto!important;left:auto!important;width:auto!important;max-width:none!important;margin:0!important;float:none!important}</style>`;
// A Squarespace picture link drawn by its picture alone: the picture is laid over the link's place, so the link itself has
// no height, and keyboard focus landed on a line nobody sees (Roosevelt Library's Photo Gallery, Dec 2026).
export const COPIED_PICTURE_LINK_STYLE = "<style>.js-content-mode-element-wrapper>a.sqs-block-image-link.content-fit:has(>img){display:block;height:100%}</style>";
// A Webflow list of buttons in one line that cannot wrap: a page drawn from a list has as many as its entry names, and three
// pushed a teacher's words over their photograph (IOFMA's instructors, Dec 2026). The website's own row gap, if any, wins.
const BUTTON_ROW = ".w-dyn-items:has(>.w-dyn-item>.w-button:only-child)";
export const COPIED_BUTTON_ROW_STYLE = `<style>${BUTTON_ROW}{flex-wrap:wrap}:where(${BUTTON_ROW}){row-gap:12px}</style>`;
export const COPIED_LAYOUTS_SOURCE = `(() => {
  const setUp = (button) => {
    let grid = null;
    for (let holder = button.parentElement; holder && !grid; holder = holder.parentElement) {
      grid = Array.from(holder.querySelectorAll("*")).find((node) => getComputedStyle(node).gridAutoRows === "0px") || null;
    }
    if (!grid) return;
    const closed = Array.from(grid.children).filter((item) => item.getBoundingClientRect().height < 2);
    if (!closed.length) return;
    for (const item of closed) item.style.setProperty("display", "none", "important");
    // The copy kept the source's "still loading" mark around the whole gallery, which reads it all as switched off.
    for (let holder = button.parentElement; holder; holder = holder.parentElement) if (holder.getAttribute("aria-disabled") === "true") holder.removeAttribute("aria-disabled");
    button.addEventListener("click", () => {
      for (const [name, value] of [["grid-auto-rows", "auto"], ["grid-template-rows", "none"], ["height", "auto"]]) grid.style.setProperty(name, value, "important");
      for (const item of closed) item.style.removeProperty("display");
      button.style.setProperty("display", "none", "important");
    }, { once: true });
  };
  document.querySelectorAll('[data-hook="load-more-button"]').forEach(setUp);
})();
`;
export function copiedLayoutAsset(request) {
  if (!["GET", "HEAD"].includes(request.method) || new URL(request.url).pathname !== COPIED_LAYOUTS_PATH) return null;
  return new Response(request.method === "HEAD" ? null : COPIED_LAYOUTS_SOURCE, {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=300, stale-while-revalidate=86400", "x-content-type-options": "nosniff" }
  });
}
export function addCopiedLayouts(response) {
  if (typeof HTMLRewriter === "undefined" || !resolvable(response)) return response;
  let summary = false, more = false, pictureLink = false, buttonRow = false;
  const styled = allowsInlineStyle(response.headers.get("content-security-policy"));
  const size = (value, least, most) => (Number(value) >= least && Number(value) <= most ? Math.round(Number(value)) : 0);
  return new HTMLRewriter()
    .on('.summary-block-wrapper[data-design="autocolumns"]', { element(element) {
      summary = true;
      const column = size(element.getAttribute("data-column-width"), 80, 1200);
      const gutter = size(element.getAttribute("data-gutter"), 0, 200);
      const own = String(element.getAttribute("style") || "").replace(/;?\s*$/, "");
      if (styled && column) element.setAttribute("style", `${own ? `${own};` : ""}--ww-column:${column}px;--ww-gutter:${gutter}px`);
    } })
    .on('[data-hook="load-more-button"]', { element() { more = true; } })
    .on("a.sqs-block-image-link.content-fit", { element() { pictureLink = true; } })
    .on(".w-dyn-item > .w-button", { element() { buttonRow = true; } })
    .on("body", { element(element) {
      element.onEndTag((end) => {
        if (summary && styled) end.before(COPIED_SUMMARY_STYLE, { html: true });
        if (buttonRow && styled) end.before(COPIED_BUTTON_ROW_STYLE, { html: true });
        if (pictureLink && styled) end.before(COPIED_PICTURE_LINK_STYLE, { html: true });
        if (more) end.before(`<script src="${COPIED_LAYOUTS_PATH}?v=${COPIED_LAYOUTS_VERSION}" defer></script>`, { html: true });
      });
    } }).transform(response);
}
// The Book now link takes the class of the menu's own links (never the brand link's, which came first in the header
// and dressed Book now as a second brand on Heal, 2026-10-31), so it reads as one more menu item.
export function addSchedulerNav(response, snapshot) {
  if (!snapshot || snapshot.menu === false || typeof HTMLRewriter === "undefined") return response;
  let header = "pending", content = false, menu = false, linked = false, itemClass = "", linkClass = "", linkSeen = false;
  // A class that marks a folder or dropdown is never copied: the website's menu script reads a <details> in every item
  // with it, and a Book now item has none (Roosevelt, 2026-12-17).
  const cleanClass = value => String(value || "").split(/\s+/).filter(token => /^[a-zA-Z0-9_-]+$/.test(token)
    && !["active", "current", "selected", "is-active", "is-current"].includes(token)
    && !/folder|dropdown|submenu|has-children|has-submenu/i.test(token)).join(" ");
  const link = () => `<a${linkClass ? ` class="${linkClass}"` : ""} href="/_booking/" data-ww-booking-link>Book now</a>`;
  return new HTMLRewriter().on("main, article", { element() { content = true; } })
    .on("header", { element(element) {
      if (header !== "pending" || content) return;
      header = "open";
      element.onEndTag(end => { if (!linked && !menu) end.before(link(), { html: true }); header = "closed"; });
    } })
    .on("header nav ul, header ul.nav-list, header ul#primary-nav", { element(element) {
      if (header !== "open" || menu) return;
      menu = true;
      element.onEndTag(end => { if (!linked) end.before(`<li${itemClass ? ` class="${itemClass}"` : ""}>${link()}</li>`, { html: true }); });
    } })
    .on("header nav ul > li, header ul.nav-list > li, header ul#primary-nav > li", { element(element) {
      if (header === "open" && !itemClass) itemClass = cleanClass(element.getAttribute("class"));
    } })
    .on("header a[href]", { element(element) {
      if (header !== "open") return;
      const href = String(element.getAttribute("href") || "");
      if (/^\/_booking\/?$/.test(href) || href === snapshot.bookingUrl) linked = true;
    } })
    .on("header nav a[href], header ul.nav-list a[href], header ul#primary-nav a[href]", { element(element) {
      if (header === "open" && !linkSeen) { linkSeen = true; linkClass = cleanClass(element.getAttribute("class")); }
    } }).transform(response);
}

// THE PLATFORM'S CREDIT. "Website by Jaybird Digital", one quiet line at the end of the site's footer, drawn while the
// page is served so an owner who hides it (`credit: false` in their content document) sees it go at once, with no build.
// The words are the brand and nothing else; the address is the same on every site. It is a paragraph of the footer, so
// it takes the footer's own text colour (which the site's checks already hold to AA), and its link is underlined with a
// 44px target. It goes in the first footer outside the page's content (an article's or a quotation's footer is not the
// site's), at the end of the page in a footer of its own when there is none, and nowhere when the footer already links to
// us or already names us: a footer the build wrote with its own "Website by Jaybird Digital" (a brief that carried the
// plan's sentence about the credit, 2026-11-04) would otherwise show it twice. The builder strips such a line
// (stripPlatformCredit in scripts/generation/generate-site-build.mjs), so this is the second guard, not the first.
// It speaks the page's language (its <html lang>, which a Turkish-first site's Worker is not told), else the one given.
// 2: a footer that already names Jaybird Digital gets no second credit (2026-11-04).
// 3: every link to us is rel="nofollow", the platform's line and any written into a page, shown or hidden. Google's
//    spam policies list links spread across many sites' footers as link spam (2026-12-15).
export const CREDIT_RENDER_VERSION = 3;
export const SITE_CREDIT_URL = "https://jaybirddigital.com/?ref=site";
const CREDIT_WORDS = { en: "Website by Jaybird Digital", tr: "Jaybird Digital tarafından hazırlandı", de: "Website von Jaybird Digital",
  es: "Sitio web creado por Jaybird Digital", fr: "Site réalisé par Jaybird Digital" };
const creditLanguage = (language) => String(language || "").slice(0, 2).toLowerCase();
export const creditWords = (language) => CREDIT_WORDS[creditLanguage(language)] || CREDIT_WORDS.en;
const CREDIT_STYLE = "<style>.ww-credit{display:block;box-sizing:border-box;width:100%;max-width:none;grid-column:1/-1;clear:both;float:none;margin:0;"
  + "padding:.25rem 1rem;text-align:center;font-size:clamp(.8125rem,.875em,1rem);line-height:1.5}"
  + ".ww-credit a{display:inline-flex;align-items:center;min-height:44px;padding:0 .25rem;color:inherit;"
  + "text-decoration:underline;text-underline-offset:.2em}"
  // Its own ring, over a website's `a:focus{outline:none}`: no edit of the website reaches what the platform draws
  // (Career Hunter's blog posts, Dec 24 2026).
  + ".ww-credit a:focus-visible{outline:2px solid currentColor!important;outline-offset:2px}</style>";
export function renderSiteCredit(language = "en", { styled = true } = {}) {
  return `${styled ? CREDIT_STYLE : ""}<p class="ww-credit" data-ww-credit><a href="${SITE_CREDIT_URL}" rel="nofollow">${creditWords(language)}</a></p>`;
}
// Whether a page's policy lets it use a <style> of its own. One that doesn't (a guest's invitation page,
// scripts/invitations/rsvp-runtime.mjs) styles the credit in its own stylesheet, and is sent none it would refuse.
export function allowsInlineStyle(policy = "") {
  const directives = Object.fromEntries(String(policy || "").split(";").map((part) => part.trim().split(/\s+/)).filter((words) => words[0]).map(([name, ...values]) => [name.toLowerCase(), values]));
  const rule = directives["style-src-elem"] || directives["style-src"] || directives["default-src"];
  return !rule || (rule.includes("'unsafe-inline'") && !rule.some((value) => /^'(nonce|sha256|sha384|sha512)-/.test(value)));
}
const OURS = /^https?:\/\/(?:www\.)?jaybirddigital\.com(?:[/?#]|$)/i;
const NAMED = /\bJaybird\s+Digital\b/i;
const isOurs = (element) => OURS.test(String(element.getAttribute("href") || "").trim());
function unfollow(element) {
  const rel = String(element.getAttribute("rel") || "").split(/\s+/).filter(Boolean);
  if (!rel.some((value) => value.toLowerCase() === "nofollow")) element.setAttribute("rel", [...rel, "nofollow"].join(" "));
}
export function addSiteCredit(response, { shown = true, language = "en" } = {}) {
  if (typeof HTMLRewriter === "undefined") return response;
  if (!response?.ok || !String(response.headers?.get?.("content-type") || "").includes("text/html")) return response;
  // Without the platform's line there may still be a link to us that the website's own pages carry.
  if (!shown) return new HTMLRewriter().on("a[href]", { element(element) { if (isOurs(element)) unfollow(element); } }).transform(response);
  let inside = 0, footer = 0, placed = false, linked = false, named = false, tail = "", spoken = language;
  const styled = allowsInlineStyle(response.headers.get("content-security-policy"));
  const credit = () => renderSiteCredit(spoken, { styled });
  return new HTMLRewriter()
    .onDocument({ text(chunk) {
      // The footer's words arrive in pieces, so the end of the last piece is kept to catch a name split between two.
      if (!footer || named) return;
      const text = tail + chunk.text;
      if (NAMED.test(text)) named = true;
      tail = text.slice(-40);
    } })
    .on("html", { element(element) {
      const lang = creditLanguage(element.getAttribute("lang"));
      if (CREDIT_WORDS[lang]) spoken = lang;
    } })
    .on("main, article, section, aside, blockquote, figure, dialog, template", { element(element) {
      if (footer) return;
      inside += 1;
      element.onEndTag(() => { inside -= 1; });
    } })
    .on("footer, [role=contentinfo]", { element(element) {
      if (placed || inside > 0 || footer) return;
      footer += 1;
      element.onEndTag((end) => {
        footer -= 1;
        placed = true;
        if (!linked && !named) end.before(credit(), { html: true });
      });
    } })
    .on("a[href]", { element(element) {
      if (!isOurs(element)) return;
      unfollow(element);
      if (footer) linked = true;
    } })
    .on("body", { element(element) {
      element.onEndTag((end) => {
        if (placed) return;
        placed = true;
        end.before(`<footer class="ww-credit-footer">${credit()}</footer>`, { html: true });
      });
    } })
    .transform(response);
}

// Which content rules this Worker runs, for the console to read off any page (see CONTENT_RULES_VERSION).
export function advertiseRules(response, env, { signupForms = false } = {}) {
  try {
    const marked = new Response(response.body, response);
    // Only a Worker that takes sign-ups at /api/join (it passes joinFormCheck) says it draws sign-up forms.
    if (signupForms) marked.headers.set("x-ww-signup-forms", String(SIGNUP_FORMS_RENDER_VERSION));
    marked.headers.set("x-ww-content", String(CONTENT_RULES_VERSION));
    marked.headers.set("x-ww-newsletter", String(NEWSLETTER_RENDER_VERSION));
    marked.headers.set("x-ww-collections", String(COLLECTIONS_RENDER_VERSION));
    marked.headers.set("x-ww-scheduler", String(SCHEDULER_RENDER_VERSION));
    marked.headers.set("x-ww-popups", String(POPUPS_RENDER_VERSION));
    marked.headers.set("x-ww-faq", String(FAQ_RENDER_VERSION));
    marked.headers.set("x-ww-dated", String(DATED_RENDER_VERSION));
    marked.headers.set("x-ww-signups", String(SIGNUPS_RENDER_VERSION));
    marked.headers.set("x-ww-credit", String(CREDIT_RENDER_VERSION));
    marked.headers.set("x-ww-tags", String(TAGS_RENDER_VERSION));
    marked.headers.set("x-ww-messages", String(MESSAGES_RENDER_VERSION));
    if (env?.CUSTOMER_ACCOUNT_ACTOR_RATE && env?.CUSTOMER_ACCOUNT_SITE_RATE) {
      marked.headers.set("x-ww-customer-accounts", String(CUSTOMER_RUNTIME_VERSION));
      marked.headers.set("x-ww-account-menu", "1");
    }
    return marked;
  } catch {
    return response;
  }
}

// SECURITY HEADERS ON EVERY ANSWER THE RUNTIME SERVES. The portal sends them (src/security-headers.js); a site's Worker
// did not, and fleet health measured eight sites without them (2026-10-17); a live check on 2026-10-25 found the
// sites still without HSTS, a permissions policy or any policy beyond framing. Set only where the site has not set its
// own (a _headers file or its own routes win). Transport headers go on everything; the rest belongs to a page.
// Framing is limited to the site itself and the portal, which shows the site in its preview frame.
export const SITE_FRAME_ANCESTORS = "frame-ancestors 'self' https://jaybirddigital.com https://*.jaybirddigital.com";
// Six months of HTTPS for the host that answered, and no more: a customer's other subdomains (webmail, an old shop)
// may not speak HTTPS, so includeSubDomains and preload are not this runtime's to promise.
export const SITE_HSTS = "max-age=15552000";
// Features no customer website asks for are off for the page and everything it frames; payment stays for the site
// itself and Stripe's frames.
export const SITE_PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(self), payment=(self "https://js.stripe.com" "https://checkout.stripe.com")';

// THE POLICY A WEBSITE WOULD RUN UNDER once its pages are known to fit it: its own files and the services the platform
// wires in (Stripe, the form check, Cloudflare's analytics), any https picture, font, style or frame, no plugins and no
// eval. Inline styles stay allowed (every site has them); inline scripts do not, and that is what most migrated sites
// still carry, so enforcing blind would break them. It is therefore sent as Content-Security-Policy-Report-Only on a
// sample of page views, reporting to the platform (/api/csp-report?site=<id>), and enforced per website once its
// reports are clean: site-integrations/<id>/security.json with { "version": 1, "siteId": "<id>", "csp": "enforce" }
// (or "off" to send nothing). Without that file a website is in "report".
export const POLICY_REPORT_SAMPLE = 0.1;
// `extra`: the sources the website's managed tags need ({ "script-src": [...], "connect-src": [...] }, from tags.json).
// Each is checked against TAG_SOURCE here, whoever wrote the file; the other directives already allow any https.
export function sitePolicy({ siteId, platformOrigin = "https://jaybirddigital.com", extra = null } = {}) {
  const more = (directive) => tagSources(extra, directive).map((source) => ` ${source}`).join("");
  return [
    "default-src 'self'",
    `script-src 'self' https://challenges.cloudflare.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://www.recaptcha.net https://js.stripe.com https://*.js.stripe.com https://checkout.stripe.com https://static.cloudflareinsights.com${more("script-src")}`,
    "style-src 'self' 'unsafe-inline' https:",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "media-src 'self' data: blob: https:",
    `connect-src 'self' ${platformOrigin} https://*.supabase.co wss://*.supabase.co https://api.stripe.com https://cloudflareinsights.com${more("connect-src")}`,
    "frame-src 'self' https:",
    "object-src 'self'",
    "base-uri 'self'",
    `form-action 'self' ${platformOrigin} https://checkout.stripe.com`,
    SITE_FRAME_ANCESTORS,
    `report-uri ${platformOrigin}/api/csp-report?site=${encodeURIComponent(siteId || "")}`
  ].join("; ");
}
// MANAGED TAGS (src/integrations/tags.js writes site-integrations/<id>/tags.json): the analytics, ad and chat scripts the
// owner turned on, as one script served at /_ww/tags.js and added to every page. Never on a preview Worker
// (<name>-request-<id8>), in the editor's view of a page, or on a page the platform reads as written, so the owner's
// numbers count only real visits. TAG_SOURCE is the library's own (src/integrations/define.js), written out because this
// module must not import it; scripts/site-security-headers.test.mjs keeps the two the same.
// 1: first version (2026-11-10).
export const TAGS_RENDER_VERSION = 1;
export const TAGS_PATH = "/_ww/tags.js";
export const TAG_SOURCE = /^(?:https|wss):\/\/(?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[A-Za-z0-9._~\/-]*)?$/;
const TAG_POLICY_DIRECTIVES = ["script-src", "connect-src"];
function tagSources(extra, directive) {
  if (!TAG_POLICY_DIRECTIVES.includes(directive) || !Array.isArray(extra?.[directive])) return [];
  return extra[directive].filter((source) => typeof source === "string" && source.length <= 200 && TAG_SOURCE.test(source)
    && (directive === "connect-src" || !source.startsWith("wss:"))).slice(0, 40);
}
export function parseTags(text, siteId) {
  try {
    const value = JSON.parse(text || "null");
    if (value?.version !== 1 || value.siteId !== siteId || typeof value.script !== "string" || !value.script) return null;
    if (value.script.length > 64 * 1024 || !/^[a-f0-9]{8,64}$/.test(String(value.hash || ""))) return null;
    const sources = {};
    for (const directive of TAG_POLICY_DIRECTIVES) sources[directive] = tagSources(value.sources, directive);
    return { script: value.script, hash: value.hash, sources };
  } catch { return null; }
}
export function previewWorkerHost(request) {
  try { return /-request-[0-9a-f]{8}\./i.test(new URL(request.url).hostname); } catch { return false; }
}
// /_ww/tags.js. Answered (404 with no tags) so the platform can read which runtime a website runs from its headers.
export function tagsAsset(request, tags) {
  const url = new URL(request.url);
  if (url.pathname !== TAGS_PATH || !["GET", "HEAD"].includes(request.method)) return null;
  const headers = { "x-ww-tags": String(TAGS_RENDER_VERSION), "x-content-type-options": "nosniff" };
  if (!tags || previewWorkerHost(request)) return new Response("", { status: 404, headers: { ...headers, "cache-control": "no-store" } });
  // The page asks for ?v=<hash>, so a changed list is a new address and the old one can be kept for a long time.
  const versioned = url.searchParams.get("v") === tags.hash;
  return new Response(request.method === "HEAD" ? null : tags.script, { headers: { ...headers, "x-ww-tags-hash": tags.hash,
    "content-type": "text/javascript; charset=utf-8", "cache-control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=60" } });
}
export function addTags(response, tags) {
  if (!tags || typeof HTMLRewriter === "undefined") return response;
  if (!response?.ok || !String(response.headers?.get?.("content-type") || "").includes("text/html")) return response;
  let placed = false;
  return new HTMLRewriter().on("head", { element(element) {
    if (placed) return;
    placed = true;
    element.append(`<script src="${TAGS_PATH}?v=${tags.hash}" async></script>`, { html: true });
  } }).transform(response);
}

export function securitySettings(text, siteId) {
  try {
    const value = JSON.parse(text || "{}");
    if (value.version === 1 && value.siteId === siteId && ["enforce", "report", "off"].includes(value.csp)) return { csp: value.csp };
  } catch { /* no file, or not ours: the default */ }
  return { csp: "report" };
}

// `context`: siteId and platformOrigin for the policy, security (securitySettings) for its mode, and sample (a number
// in [0, 1), Math.random() by default) deciding whether this page view carries the report-only policy.
export function withSiteSecurityHeaders(response, context = {}) {
  if (!response) return response;
  const page = /html/i.test(response.headers?.get?.("content-type") || "");
  const csp = response.headers.get("content-security-policy") || "";
  const mode = context.security?.csp || "report";
  const policy = context.siteId ? sitePolicy(context) : null;
  const missing = {
    "strict-transport-security": response.headers.has("strict-transport-security") ? null : SITE_HSTS,
    "x-content-type-options": response.headers.has("x-content-type-options") ? null : "nosniff",
    ...(page ? {
      "referrer-policy": response.headers.has("referrer-policy") ? null : "strict-origin-when-cross-origin",
      "permissions-policy": response.headers.has("permissions-policy") ? null : SITE_PERMISSIONS_POLICY,
      // A site's own policy is kept (with framing control added when it has none); ours is enforced only where the
      // site set nothing and its file says so.
      "content-security-policy": policy && mode === "enforce" && !csp && !response.headers.has("x-frame-options") ? policy
        : response.headers.has("x-frame-options") || /frame-ancestors/i.test(csp) ? null
          : (csp ? `${csp.replace(/;\s*$/, "")}; ${SITE_FRAME_ANCESTORS}` : SITE_FRAME_ANCESTORS),
      "content-security-policy-report-only": policy && mode === "report" && !csp && !response.headers.has("content-security-policy-report-only")
        && (context.sample ?? Math.random()) < POLICY_REPORT_SAMPLE ? policy : null
    } : {})
  };
  if (!Object.values(missing).some(Boolean)) return response;
  const out = new Response(response.body, response);
  for (const [name, value] of Object.entries(missing)) if (value) out.headers.set(name, value);
  return out;
}

// /images/<key> is a site's picture folder; the platform's own records sit beside the pictures. The folders are
// INTERNAL_MEDIA_FOLDERS in src/media-layout.js, written out here because this module is mounted on its own (by the
// runtime tests and by hand-written Workers) and must not import; scripts/site-security-headers.test.mjs keeps the
// two the same.
export const INTERNAL_MEDIA_FOLDER = /^(?:meta|snapshots|blueprints|source|pages|sitemaps)\//i;
// /media/<key> reads the same storage. There a copied website's stylesheets, fonts and PDFs are under source/<host>/, so
// of source/ only a build's raw pages (source/<build id>/) are the platform's. The scaffold's serveMedia has the same rule.
export const INTERNAL_MEDIA_FILE = /^(?:meta|snapshots|blueprints|sitemaps|source\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/./i;
// GOOGLE'S FONTS FROM THE WEBSITE'S OWN ADDRESS (docs/get-found/get-found.md, "Fonts"). A page's link to Google's stylesheet
// is changed to /_ww/fonts/css2?family=... as the page goes out. That address answers from the platform's copy, made by
// src/get-found/site-fonts.js. Until there is one it sends the browser on to Google, as the page did before, and asks the
// platform to copy it, so no page ever waits for Google and a visitor always gets the font.
// The copies' version: raised when what site-fonts.js writes changes, so every stylesheet is copied again.
const SITE_FONTS_STORE = "platform/site-fonts/1/";
export async function siteFontSheetKey(sheet) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(googleSheet(sheet)));
  return `${SITE_FONTS_STORE}css/${[...new Uint8Array(digest).slice(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}.css`;
}
// The copy of one font file, by its address after fonts.gstatic.com: /s/lora/v37/x.woff2, or /l/font?kit=x&skey=y&v=v37,
// which Google hands out at times for the same font. "" for anything else.
export function siteFontFileKey(address) {
  if (/^\/s\/[a-z0-9]+\/v\d+\/[A-Za-z0-9_-]+\.woff2$/.test(address)) return `${SITE_FONTS_STORE}files${address}`;
  const kit = /^\/l\/font\?kit=([A-Za-z0-9_-]{1,700})&skey=([a-z0-9]{1,40})&v=(v\d+)$/.exec(address);
  return kit ? `${SITE_FONTS_STORE}files/l/${kit.slice(1).join("-")}.woff2` : "";
}
export async function useOwnFonts(response, request) {
  const type = response?.headers?.get?.("content-type") || "";
  if (/^text\/css\b/i.test(type) && request?.method === "GET" && response.status === 200 && response.body && !response.headers.get("content-encoding")) {
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    return new Response(ownFontImports(await response.text()), { status: 200, headers });
  }
  if (typeof HTMLRewriter === "undefined" || !/text\/html/i.test(type) || !response.body) return response;
  let style = "";
  return new HTMLRewriter().on("style", { text(chunk) {
    style += chunk.text;
    if (!chunk.lastInTextNode) { chunk.remove(); return; }
    chunk.replace(ownFontImports(style), { html: true });
    style = "";
  } }).on("link[href]", { element(element) {
    const href = element.getAttribute("href"), own = ownFontsHref(href);
    if (own) { element.setAttribute("href", own); element.removeAttribute("crossorigin"); return; }
    // Opening a connection to Google early helps nobody now.
    if (/^(?:preconnect|dns-prefetch)$/i.test(element.getAttribute("rel") || "") && /^(?:https?:)?\/\/fonts\.(?:googleapis|gstatic)\.com\/?$/i.test(String(href).trim())) element.remove();
  } }).transform(response);
}
const askedForFonts = new Set();
export async function serveSiteFonts(request, env, ctx, { binding = "MEDIA", platformOrigin = "https://jaybirddigital.com" } = {}) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(SITE_FONTS_PATH)) return null;
  if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  const name = url.pathname.slice(SITE_FONTS_PATH.length), file = siteFontFileKey(`/${name}${url.search}`), sheet = file ? "" : name + url.search;
  const google = file ? `https://fonts.gstatic.com/${name}${url.search}` : googleSheet(sheet);
  if (!google) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  const key = file || await siteFontSheetKey(sheet), address = `https://site-fonts.invalid/${key}`;
  let cache = null, kept = null;
  try {
    cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
    kept = cache ? await cache.match(address) : null;
  } catch { /* read from storage */ }
  if (!kept) {
    const object = await env?.[binding]?.get(key).catch(() => null);
    if (object) {
      kept = new Response(await object.arrayBuffer(), { headers: file
        ? { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable" }
        : { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=86400, stale-while-revalidate=604800" } });
      if (cache) { const keep = cache.put(address, kept.clone()).catch(() => {}); if (ctx?.waitUntil) ctx.waitUntil(keep); }
    }
  }
  if (kept) return request.method === "HEAD" ? new Response(null, kept) : new Response(kept.body, kept);
  if (!file && !askedForFonts.has(sheet) && ctx?.waitUntil) {
    if (askedForFonts.size > 50) askedForFonts.clear();
    askedForFonts.add(sheet);
    ctx.waitUntil(fetch(`${platformOrigin}/api/site-fonts?sheet=${encodeURIComponent(sheet)}`, { signal: AbortSignal.timeout(60_000) })
      .then((answer) => { if (!answer.ok) askedForFonts.delete(sheet); return answer.body?.cancel?.(); }).catch(() => { askedForFonts.delete(sheet); }));
  }
  return new Response(null, { status: 302, headers: { location: google, "cache-control": "no-store", ...(file ? { "access-control-allow-origin": "*" } : {}) } });
}
// A photo or a font, by its address. Not under /_ww/, /_app/ or /_account/ (in any language) or /newsletter/, which this
// layer answers itself.
export function plainFileRequest(request) {
  const path = new URL(request.url).pathname;
  return (request.method === "GET" || request.method === "HEAD") && !path.includes("/_") && !path.startsWith("/newsletter/")
    && /\.(?:png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf)$/i.test(path);
}
export function internalMediaRequest(request) {
  const path = new URL(request.url).pathname;
  const route = /^\/(?:images|media)\//.exec(path)?.[0];
  if (!route) return false;
  try {
    const key = decodeURIComponent(path.slice(route.length)).replace(/^\/+/, "");
    return (route === "/images/" ? INTERNAL_MEDIA_FOLDER : INTERNAL_MEDIA_FILE).test(key) || /(?:^|\/)\.\.(?:\/|$)/.test(key);
  } catch { return true; }
}

// When each page last changed, from the platform's daily look at the live pages (src/indexnow.js publishes
// site-integrations/<id>/page-dates.json), so Google reads the changed pages first. A page with no date is listed as
// it was rather than with a guess, and a <lastmod> the site's own sitemap already gives is kept.
export function addSitemapDates(xml, document) {
  let pages;
  try { pages = JSON.parse(document || "{}").pages; } catch { return xml; }
  if (!pages || typeof pages !== "object") return xml;
  return String(xml).replace(/<url>([\s\S]*?)<\/url>/g, (entry, inner) => {
    if (/<lastmod>/.test(inner)) return entry;
    const loc = /<loc>\s*([^<]+?)\s*<\/loc>/.exec(inner)?.[1];
    if (!loc) return entry;
    let path;
    try { path = new URL(loc.replaceAll("&amp;", "&"), "https://site.invalid").pathname; } catch { return entry; }
    const at = pages[path];
    if (typeof at !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(at)) return entry;
    return entry.replace(/<\/loc>/, `</loc><lastmod>${at}</lastmod>`);
  });
}

export function withSiteContent(handler, options = {}) {
  const read = siteContentReader(options);
  const siteId = /^site-content\/([^/]+)\.json$/.exec(options.key || "")?.[1];
  const readScheduler = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/scheduler.json` : "" });
  const readAccounts = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/customer-accounts.json` : "" });
  const readWebApp = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/web-app.json` : "" });
  const readNewsletter = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/newsletter.json` : "" });
  // Every PDF on the website as a page of its own (public/pdf-pages-site.js, src/media/pdf-pages-store.js).
  const readPdfPages = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/pdf-pages.json` : "" });
  let pdfPagesMemo = { text: null, index: parsePdfPages("") };
  const pdfPagesFor = async (env) => {
    const text = siteId ? await readPdfPages(env).catch(() => "") : "";
    if (text !== pdfPagesMemo.text) pdfPagesMemo = { text, index: parsePdfPages(text) };
    return pdfPagesMemo.index;
  };
  const readSecurity = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/security.json` : "" });
  const readPageDates = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/page-dates.json` : "" });
  const readTags = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/tags.json` : "" });
  let tagsMemo = { text: null, tags: null };
  const tagsFor = async (env) => {
    const text = siteId ? await readTags(env).catch(() => "") : "";
    if (text !== tagsMemo.text) tagsMemo = { text, tags: parseTags(text, siteId) };
    return tagsMemo.tags;
  };
  const pdfMatches = new Map();
  // The blog and repeating pages: a small index read on every page (for the menu), each list's own file on its pages.
  const readCollections = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/collections.json` : "" });
  let collectionsMemo = { text: null, index: parseCollectionsIndex("") };
  const collectionsFor = async (env) => {
    const text = siteId ? await readCollections(env) : "";
    if (text !== collectionsMemo.text) collectionsMemo = { text, index: parseCollectionsIndex(text) };
    return collectionsMemo.index;
  };
  const listReaders = new Map();
  // The dated items (events, concerts, classes): their page is drawn at the address the owner chose, and their
  // menu button added, from the snapshot the platform publishes. Generated Workers serve /api/events from it too.
  const readEvents = siteContentReader({ ...options, key: siteId ? (options.eventsKey || `site-integrations/${siteId}/events/events.json`) : "" });
  let eventsMemo = { text: null, snapshot: parseEventsSnapshot(""), pages: null };
  const eventsFor = async (env) => {
    const text = siteId ? await readEvents(env) : "";
    if (text !== eventsMemo.text) eventsMemo = { text, snapshot: parseEventsSnapshot(text), pages: null };
    return eventsMemo.snapshot;
  };
  // Each event's own page (public/event-page-site.js), read from the same copy, once per version of it.
  const eventPagesFor = async (env) => {
    await eventsFor(env);
    eventsMemo.pages ||= parseEventPages(eventsMemo.text || "");
    return eventsMemo.pages;
  };
  // The looks the website's event pages are drawn with (public/look-site.js), read only for a page that names one.
  const readLooks = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/events/looks.json` : "" });
  let looksMemo = { text: null, looks: new Map() };
  const looksFor = async (env) => {
    const text = siteId ? await readLooks(env) : "";
    if (text !== looksMemo.text) looksMemo = { text, looks: parseLooks(text) };
    return looksMemo.looks;
  };
  // A look that is missing or could not be drawn is said once per isolate in the Worker's log; its page is the standard one.
  const lookFaults = new Set();
  const onLookFault = (info) => {
    const key = `${info?.lookId}:${info?.reason}`;
    if (lookFaults.has(key) || lookFaults.size > 50) return;
    lookFaults.add(key);
    console.warn(JSON.stringify({ event: "look_fault", siteId, ...info }));
  };
  const readPopups = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/popups.json` : "" });
  let popupsMemo = { text: null, index: parsePopups("") };
  const popupsFor = async (env) => {
    const text = siteId ? await readPopups(env) : "";
    if (text !== popupsMemo.text) popupsMemo = { text, index: parsePopups(text) };
    return popupsMemo.index;
  };
  // The owner's frequently asked questions, drawn into the pages that hold them.
  const readFaqs = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/faq.json` : "" });
  let faqsMemo = { text: null, index: parseFaqs("") };
  const faqsFor = async (env) => {
    const text = siteId ? await readFaqs(env) : "";
    if (text !== faqsMemo.text) faqsMemo = { text, index: parseFaqs(text) };
    return faqsMemo.index;
  };
  // Email signups: the form drawn above the footer when the owner turned signups on and no page has its own.
  const readSignups = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/signups.json` : "" });
  let signupsMemo = { text: null, settings: parseSignups("") };
  const signupsFor = async (env) => {
    const text = siteId ? await readSignups(env) : "";
    if (text !== signupsMemo.text) signupsMemo = { text, settings: parseSignups(text) };
    return signupsMemo.settings;
  };
  // Messages' box (public/messages-site.js): the Message us button, while the owner has it on.
  const readMessages = siteContentReader({ ...options, key: siteId ? `site-integrations/${siteId}/messages.json` : "" });
  let messagesMemo = { text: null, settings: parseMessages("") };
  const messagesFor = async (env) => {
    const text = siteId ? await readMessages(env) : "";
    if (text !== messagesMemo.text) messagesMemo = { text, settings: parseMessages(text) };
    return messagesMemo.settings;
  };
  // Sign-up forms (public/signup-forms-site.js): their own pages, the confirmation page, and the forms drawn into pages.
  // Only a Worker that takes them at /api/join serves them; it says so by passing the forms' bot check.
  const joins = typeof options.joinFormCheck === "function";
  const joinCheck = (env, language) => (joins ? String(options.joinFormCheck(env || {}, language) || "") : "");
  const readSignupForms = siteContentReader({ ...options, key: siteId && joins ? `site-integrations/${siteId}/signup-forms.json` : "" });
  let signupFormsMemo = { text: null, snapshot: parseSignupForms("") };
  const signupFormsOf = async (env) => {
    const text = siteId && joins ? await readSignupForms(env) : "";
    if (text !== signupFormsMemo.text) signupFormsMemo = { text, snapshot: parseSignupForms(text, siteId) };
    return signupFormsMemo.snapshot;
  };
  // The website's own additions to the pages drawn here (public/page-additions.json, written by set_page_addition): read
  // from the website's own files, so a preview shows its own copy's, and only when a drawn page asks for them.
  let additionsMemo = { at: 0, additions: [] };
  const additionsFor = (request, env, ctx) => async () => {
    if (Date.now() - additionsMemo.at < (options.ttlMs ?? CONTENT_TTL_MS)) return additionsMemo.additions;
    const response = await handler.fetch(new Request(new URL(PAGE_ADDITIONS_PATH, request.url)), env, ctx).catch(() => null);
    const json = response?.ok && /json/i.test(response.headers.get("content-type") || "");
    const additions = json ? parsePageAdditions(await response.text().catch(() => "")) : [];
    if (!json) await response?.body?.cancel?.();
    additionsMemo = { at: Date.now(), additions };
    return additions;
  };
  const readList = (env, list) => {
    if (!listReaders.has(list)) listReaders.set(list, siteContentReader({ ...options, key: `site-integrations/${siteId}/collections/${list}.json` }));
    return listReaders.get(list)(env);
  };
  // The owner's choice about the credit, read from the content document every page already reads.
  let creditMemo = { text: null, shown: creditShown(null) };
  const creditFor = (text) => {
    if (text !== creditMemo.text) creditMemo = { text, shown: creditShown(parseContent(text)) };
    return creditMemo.shown;
  };
  // The photograph index sits beside the content document; a site without one serves as it always did.
  const readImages = siteContentReader({ ...options, key: options.imagesKey || String(options.key || "").replace(/\.json$/, ".images.json") });
  let imageMemo = { text: null, images: null };
  const imagesFor = async (env) => {
    const text = await readImages(env);
    if (text !== imageMemo.text) imageMemo = { text, images: parseImageIndex(text) };
    return imageMemo.images;
  };
  return {
    // Everything else the Worker exports - scheduled, queue, email - is kept
    // as it was. Only fetch is wrapped.
    ...handler,
    async fetch(asked, env, ctx) {
      // Where the visit started, checked once here, before the website's own server or the platform reads it.
      const request = withCheckedSource(asked);
      const platformOrigin = env?.PORTAL_ORIGIN || "https://jaybirddigital.com";
      const font = siteId ? await serveSiteFonts(request, env, ctx, { binding: options.binding || "MEDIA", platformOrigin }) : null;
      if (font) return withSiteSecurityHeaders(font, { siteId, security: { csp: "off" } });
      const answered = await serve(request, env, ctx);
      // The platform reads a page as the website wrote it, its link to Google included.
      const response = siteId && env?.[options.binding || "MEDIA"] && request.headers.get("x-ww-as-written") !== "1" ? await useOwnFonts(answered, request) : answered;
      // A photo or a font carries none of the page's rules, so it never waits for them.
      if (!/html/i.test(response?.headers?.get?.("content-type") || "")) return withSiteSecurityHeaders(response, { siteId, security: { csp: "off" } });
      const security = siteId ? securitySettings(await readSecurity(env).catch(() => null), siteId) : { csp: "off" };
      const tags = siteId ? await tagsFor(env).catch(() => null) : null;
      return withSiteSecurityHeaders(response, { siteId, platformOrigin, security, extra: tags?.sources });
    }
  };
  async function serve(request, env, ctx) {
      let response = null;
      // A photo or a font is the website's own server's to answer: nothing below is about it. It waited for every snapshot
      // before it was sent, and a page full of photos waited once for each (Banner's Cave, 2026-12-26).
      if (plainFileRequest(request) && !internalMediaRequest(request)) {
        response = await handler.fetch(request, env, ctx);
        // A page of the website's own at such an address is a page like any other.
        if (!resolvable(response)) return response;
      }
      // A request reads up to a dozen small snapshots below, each one when its turn comes. On a quiet website, where the
      // 20-second cache has run out, that was 1-2 seconds before the first byte of every page (Career Hunter,
      // 2026-10-23). They are read together first, so the turns below find them cached: one read's wait, not twelve.
      // options.warm is what the website's own server reads for a page (its icon, its brand picture, its shop): read in the
      // same wait, where its turn used to come after these, one file at a time. Pages only: a form or a cart reads its own.
      if (siteId) await Promise.all([...(typeof options.warm === "function" && ["GET", "HEAD"].includes(request.method) && !new URL(request.url).pathname.startsWith("/api/") ? [async () => options.warm(env, request, ctx)] : []), read, readAccounts, readScheduler, readNewsletter, readWebApp, readPopups, readFaqs, readSignups, readMessages, readCollections, readEvents, readImages, readSecurity, readTags, readPdfPages, readSignupForms]
        .map((reader) => Promise.resolve(reader(env)).catch(() => null)));
      // The platform's records beside a site's pictures (meta/media-usage.json and the build's folders) are not served.
      if (internalMediaRequest(request)) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
      if (siteId && new URL(request.url).pathname === TAGS_PATH) {
        const asset = tagsAsset(request, await tagsFor(env).catch(() => null));
        if (asset) return asset;
      }
      // Booking channels call the property at its own address; the platform answers (src/site-customer-runtime.js).
      if (siteId) {
        const partner = await partnerApiRoute(request, env, { siteId, platformOrigin: env.PORTAL_ORIGIN || 'https://jaybirddigital.com' });
        if (partner) return partner;
      }
      // The website's own web app, on the Web App tier (src/site-customer-runtime.js webAppRoute).
      if (siteId && /^\/(?:[a-z]{2}\/)?_app(?:\/|$)/.test(new URL(request.url).pathname)) {
        const app = await webAppRoute(request, env, { siteId, snapshot: webAppSnapshot(await readWebApp(env).catch(() => null), siteId), platformOrigin: env.PORTAL_ORIGIN || 'https://jaybirddigital.com',
          shell: (path) => handler.fetch(new Request(new URL(path, request.url)), env, ctx) });
        if (app) return app;
      }
      const accounts = siteId ? customerAccountSnapshot(await readAccounts(env).catch(() => null), siteId) : null;
      const scheduler = siteId ? schedulerSnapshot(await readScheduler(env).catch(() => null), siteId, env.PORTAL_ORIGIN || "https://jaybirddigital.com") : null;
      // The account pages, and the booking page in the website's own look (with or without customer accounts).
      response = await customerAccountRoute(request, env, { siteId, snapshot: accounts, scheduler, platformOrigin: env.PORTAL_ORIGIN || 'https://jaybirddigital.com',
        language: options.language || 'en', languagePrefixes: options.languagePrefixes || [],
        shell: (page = '/') => handler.fetch(new Request(new URL(page, request.url)), env, ctx) });
      if (response && !resolvable(response)) return response;
      const booking = !response && schedulerEntry(request, scheduler);
      if (booking) return booking;
      if (siteId && new URL(request.url).pathname.startsWith("/_ww/popups.")) {
        const asset = popupAsset(request, await popupsFor(env).catch(() => parsePopups("")));
        if (asset) return asset;
      }
      if (siteId) {
        const asset = signupAsset(request) || formFrameAsset(request) || leadSourceAsset(request) || copiedLayoutAsset(request);
        if (asset) return asset;
      }
      // Messages' box: its script, and its two calls carried to the platform.
      if (siteId && new URL(request.url).pathname.startsWith("/_ww/messages")) {
        const asset = messagesAsset(request);
        if (asset) return asset;
        const api = await serveMessagesApi(request, { siteId, platformOrigin: env.PORTAL_ORIGIN || "https://jaybirddigital.com", settings: await messagesFor(env).catch(() => parseMessages("")) });
        if (api) return api;
      }
      if (siteId && joins) {
        const asset = signupFormsAsset(request);
        if (asset) return asset;
        const joinPath = new URL(request.url).pathname;
        if (joinPath === JOIN_PREFIX.slice(0, -1) || joinPath.startsWith(JOIN_PREFIX)) {
          const shell = (path = "/") => handler.fetch(new Request(new URL(path, request.url)), env, ctx);
          const language = options.language || "en";
          const confirm = await serveJoinConfirm(request, { siteId, platformOrigin: env.PORTAL_ORIGIN || "https://jaybirddigital.com", shell, language });
          if (confirm) return confirm;
          const page = await serveJoinPage(request, await signupFormsOf(env).catch(() => parseSignupForms("")), { shell, language, formCheck: (spoken) => joinCheck(env, spoken) })
            .catch(() => null);
          if (page) return page;
        }
      }
      const newsletterRoute = new URL(request.url).pathname.startsWith("/newsletter/");
      if (newsletterRoute && siteId) {
        const newsletter = await readNewsletter(env);
        response = await serveNewsletter(request, env?.[options.binding || "MEDIA"], siteId, publishedNewsletters(newsletter), {
          shell: () => handler.fetch(new Request(new URL("/", request.url), { headers: request.headers }), env, ctx),
          siteName: newsletterSiteName(newsletter)
        });
        if (response && !resolvable(response)) return response;
      }
      if (siteId && !response && new URL(request.url).pathname.startsWith(PDF_PAGES_PREFIX)) {
        const bucket = env?.[options.binding || "MEDIA"];
        const page = await servePdfPage(request, await pdfPagesFor(env), {
          readBody: async (slug) => (await bucket?.get(`site-integrations/${siteId}/pdf-pages/${slug}.html`))?.text() || "",
          shell: (path = "/") => handler.fetch(new Request(new URL(path, request.url), { headers: request.headers }), env, ctx),
          language: options.language || "en"
        }).catch(() => null);
        if (page) return page;
      }
      // The platform reads a page as the website wrote it: no list drawn at its address, in its menu or in its cards.
      const asWritten = request.headers.get("x-ww-as-written") === "1";
      const collections = asWritten ? parseCollectionsIndex("") : await collectionsFor(env).catch(() => parseCollectionsIndex(""));
      if (!response && collections.collections.length) {
        try {
          response = await serveCollection(request, collections, {
            readList: (list) => readList(env, list), additions: additionsFor(request, env, ctx),
            shell: (path = "/") => handler.fetch(new Request(new URL(path, request.url), { headers: request.headers }), env, ctx)
          });
        } catch { response = null; }
        if (response && !resolvable(response)) return response;
      }
      if (options.eventsKey) {
        const dated = await serveDatedItems(request, env, options);
        if (dated) return dated;
      }
      // The dated items page, where the owner put it. A page the website wrote at that address stays its own.
      const events = asWritten ? parseEventsSnapshot("") : await eventsFor(env).catch(() => parseEventsSnapshot(""));
      if (!response && events.page) {
        const pageLanguage = (options.languagePrefixes || []).find((code) => new URL(request.url).pathname.startsWith(`/${code}/`)) || options.language || "en";
        try {
          response = await serveDatedPage(request, events, { language: pageLanguage, additions: additionsFor(request, env, ctx),
            shell: (path = "/") => handler.fetch(new Request(new URL(path, request.url), { headers: request.headers }), env, ctx) });
        } catch { response = null; }
        if (response && !resolvable(response)) return response;
      }
      // An event's own page, a repeating event's and each of its dates' (public/event-page-site.js). A page the website
      // has at that address itself (a copied event page) stays its own.
      if (!response && events.enabled && !asWritten) {
        try {
          response = await serveEventPage(request, await eventPagesFor(env), { language: options.language || "en", additions: additionsFor(request, env, ctx),
            shell: (path = "/") => handler.fetch(new Request(new URL(path, request.url), { headers: request.headers }), env, ctx),
            looks: () => looksFor(env), onLookFault });
        } catch { response = null; }
        if (response && !resolvable(response)) return response;
      }
      // The FAQ page, when the owner asked the website to draw one. A page the website wrote at /faq/ stays its own.
      const faqs = asWritten ? parseFaqs("") : await faqsFor(env).catch(() => parseFaqs(""));
      if (!response && faqs.page) {
        const pageLanguage = (options.languagePrefixes || []).find((code) => new URL(request.url).pathname.startsWith(`/${code}/`)) || options.language || "en";
        try {
          response = await serveFaqPage(request, faqs, { language: pageLanguage, additions: additionsFor(request, env, ctx),
            shell: (path = "/") => handler.fetch(new Request(new URL(path, request.url), { headers: request.headers }), env, ctx) });
        } catch { response = null; }
        if (response && !resolvable(response)) return response;
      }
      // Ahead of the site's own routing, which would answer this path with a 404.
      if (request.method === "GET" && /^\/google[0-9a-f]{16}\.html$/.test(new URL(request.url).pathname)) {
        try {
          const body = seoVerificationFile(parseContent(await read(env)).seo, new URL(request.url).pathname);
          if (body) return new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
        } catch { /* fall through to the site */ }
      }
      response ||= await handler.fetch(request, env, ctx);
      // The page a review request links to (scripts/commerce/review-runtime.mjs) goes out as the website's Worker served
      // it: it is about one order, carries its link's key, and has its own strict policy, so it gets no menu, account
      // link, pop-up, sign-up form, tag, credit or editor's content (docs/commerce/review-requests.md).
      if (ORDER_REVIEW_PAGE.test(new URL(request.url).pathname)) return response;
      // The site's own Worker makes <loc> absolute; the image entries added beside them need the same.
      if (request.method === "GET" && response.ok && new URL(request.url).pathname === "/sitemap.xml") {
        try {
          const origin = new URL(request.url).origin;
          const text = await response.clone().text();
          // The pages this runtime serves with no file behind them, so the sitemap lists what the website serves.
          const issues = siteId ? publishedNewsletters(await readNewsletter(env).catch(() => "")) : [];
          const served = [
            ...(events.page?.path ? [events.page.path] : []),
            ...(events.enabled ? eventPagePaths(await eventPagesFor(env).catch(() => null)) : []),
            ...(faqs.page ? [FAQ_PAGE_PATH] : []),
            ...(issues.length ? ["/newsletter/", ...issues.map((issue) => newsletterPath(issue.id))] : []),
            // A page whose PDF could not be read, or that the website no longer links, is not offered to search.
            ...(siteId ? (await pdfPagesFor(env).catch(() => parsePdfPages(""))).pages
              .filter((page) => page.status !== "unreadable" && !page.unlinked).map((page) => pdfPagePath(page.slug)) : [])
          ];
          const dates = siteId ? await readPageDates(env).catch(() => "") : "";
          const listed = addSitemapDates(addSitemapPages(collectionSitemap(siteId ? withoutUnpublishedIssues(text, issues) : text, collections, origin), served, origin), dates);
          if (/<image:loc>\s*\/(?!\/)/.test(listed) || listed !== text) {
            const headers = new Headers(response.headers);
            headers.delete("content-length");
            headers.delete("etag");
            return new Response(listed.replace(/<image:loc>\s*(\/(?!\/)[^<]*?)\s*<\/image:loc>/g, (_, image) => `<image:loc>${origin}${image}</image:loc>`),
              { status: response.status, headers });
          }
        } catch { /* serve the sitemap as it was */ }
        return response;
      }
      if (!resolvable(response)) return response;
      // A page of the website's own that an event opens is texted with that event's picture and words, and shows its
      // map when the owner turned one on (event-page-site.js).
      if (request.method === "GET" && events.enabled && !asWritten) {
        try {
          response = eventShareCard(response, await eventPagesFor(env), new URL(request.url), { language: options.language || "en" });
        } catch { /* the card as the website wrote it */ }
        try {
          response = eventPageMap(response, await eventPagesFor(env), new URL(request.url), { language: options.language || "en" });
        } catch { /* the page as the website wrote it */ }
      }
      try {
        // The pages' own Book buttons and request forms, as bookings are on or off right now.
        if (siteId && !asWritten) response = applyBookingPlaces(response, scheduler);
        // The free dates and price of a service, on the page about it.
        if (siteId && !asWritten && request.method === "GET") response = addBookingBox(response, scheduler, { siteId, pathname: new URL(request.url).pathname, language: options.language || "en", languagePrefixes: options.languagePrefixes || [] });
        if (!asWritten) response = addFormFrames(response);
        if (!asWritten) response = addCopiedLayouts(response);
        response = addSchedulerNav(response, scheduler);
        response = addCustomerAccountNav(response, accounts, siteId);
        // The web app on the website's pages: its components, its sign-in button and its lists (webAppPagePlan).
        if (siteId) response = addWebAppEntry(response, webAppSnapshot(await readWebApp(env).catch(() => null), siteId), siteId, new URL(request.url).pathname);
        response = addCollectionNav(response, collections, { pathname: new URL(request.url).pathname, languagePrefixes: options.languagePrefixes || [] });
        // Buttons a module asked for (the dated items page, the newsletter), under the owner's names for them. Not on
        // a page in another language: its menu is that language's, and these names are the main language's.
        const navPath = new URL(request.url).pathname;
        if (siteId && !asWritten && !(options.languagePrefixes || []).some((code) => navPath.startsWith(`/${code}/`) || navPath === `/${code}`)) {
          response = addModuleNav(response, moduleNavLinks({ events, newsletter: newsletterSnapshot(await readNewsletter(env)), faq: faqs }),
            { pathname: navPath, highlights: eventHighlights(events), language: options.language || "en" });
        }
      } catch { /* the menu as the website wrote it */ }
      // A page showing a few of a list's pages (its latest posts) shows the list's newest, in the cards it has.
      if (request.method === "GET") {
        try {
          response = await fillCollectionPlaces(response, collections, { pathname: new URL(request.url).pathname, origin: new URL(request.url).origin });
        } catch { /* the page as the website wrote it */ }
      }
      if (siteId) response = replaceNewsletterPdfs(response, new URL(request.url).origin, publishedNewsletters(await readNewsletter(env)), {
        bucket: env?.[options.binding || "MEDIA"], siteId, matches: pdfMatches
      });
      // The platform's own readers (the newsletter import's PDF scan) read the links as the website wrote them.
      if (siteId && request.headers.get("x-ww-as-written") !== "1") {
        try {
          response = replacePdfLinks(response, new URL(request.url).origin, await pdfPagesFor(env), { language: options.language || "en" });
        } catch { /* the links as the website wrote them */ }
      }
      const preview = previewFrom(request);
      // A pop-up never covers the page the owner is editing in the portal.
      if (siteId && !preview.highlight) {
        try {
          response = addPopup(response, activePopup(await popupsFor(env), { pathname: new URL(request.url).pathname }));
        } catch { /* the page without its pop-up */ }
      }
      // Ahead of the owner's wording: a drawn question carries no editing mark, so nothing below rewrites it. Not on a
      // page in another language: its questions are that language's translation, and the list is the main language's.
      const faqPath = new URL(request.url).pathname;
      if (siteId && !(options.languagePrefixes || []).some((code) => faqPath.startsWith(`/${code}/`) || faqPath === `/${code}`)) {
        try {
          response = addFaqs(response, await faqsFor(env));
        } catch { /* the questions as the page wrote them */ }
      }
      // The signup form above the footer, in the page's language; the owner's own heading only on main-language pages.
      // Not on a page the platform reads as written, nor in the editor's view of a page.
      const signupLanguage = (options.languagePrefixes || []).find((code) => faqPath.startsWith(`/${code}/`) || faqPath === `/${code}`);
      // The owner's sign-up forms, in the main language they were written in. One that also signs people up for the news
      // above a page's footer stands in for the news band there.
      const signupForms = siteId && joins && !asWritten && !preview.highlight && !signupLanguage
        ? await signupFormsOf(env).catch(() => parseSignupForms("")) : parseSignupForms("");
      if (signupForms.ready) {
        try {
          response = addSignupForms(response, signupForms, { pathname: faqPath, language: options.language || "en", formCheck: (spoken) => joinCheck(env, spoken) });
        } catch { /* the page without its sign-up forms */ }
      }
      if (siteId && !asWritten && !preview.highlight && !signupFormsFor(signupForms, faqPath).sections.some((form) => form.joinsNews)) {
        try {
          response = addSignupForm(response, await signupsFor(env), {
            language: signupLanguage || options.language || "en", mainLanguage: !signupLanguage, pathname: faqPath,
            // A translated page's language comes from its address. Anywhere else the page says it (<html lang>).
            pageDecides: !signupLanguage,
            // The band's own bot check, from the site's Worker (scripts/form-check-rewriter.js): the band is drawn after the
            // page's forms were given theirs. A Worker that passes none draws the band without one.
            formCheck: typeof options.formCheck === "function" ? (spoken) => String(options.formCheck(env || {}, spoken) || "") : ""
          });
        } catch { /* the page without the drawn form */ }
      }
      // The owner's managed tags, on real page views only.
      if (siteId && !asWritten && !preview.highlight && !previewWorkerHost(request)) {
        try {
          response = addTags(response, await tagsFor(env));
        } catch { /* the page without its tags */ }
      }
      // What remembers where a visit started (lead-source-site.js), on real page views of a website whose own server takes
      // it out of its forms (options.leadSource); a server from before it would refuse a form with a field it doesn't know.
      if (siteId && !asWritten && !preview.highlight && options.leadSource === true) {
        try {
          response = addLeadSource(response, { pathname: new URL(request.url).pathname, script: !previewWorkerHost(request) });
        } catch { /* the page without it: its messages say nothing about where they came from */ }
      }
      // The Message us button, on real page views only, as the tags.
      if (siteId && !asWritten && !preview.highlight && !previewWorkerHost(request)) {
        try {
          response = addMessagesBox(response, await messagesFor(env), { pathname: new URL(request.url).pathname });
        } catch { /* the page without the button */ }
      }
      let content = await read(env);
      // A page the platform reads as written is the website's own markup (its lists and page sets are read off it), so
      // it is not given the visitor's rule for empty picture places.
      const written = asWritten ? { hideEmptyPlaces: false } : {};
      const pathname = new URL(request.url).pathname;
      const language = (options.languagePrefixes || []).find(code => pathname.startsWith(`/${code}/`) || pathname === `/${code}`);
      // Not on a page the platform reads as written: what it reads there is the website's own markup.
      if (!asWritten) {
        try {
          response = addSiteCredit(response, { shown: creditFor(content), language: language || options.language || "en" });
        } catch { /* the footer as the website wrote it */ }
      }
      if (language) {
        // Photographs are the same in every language. The owner's wording is not: a translated
        // page shows what that text was translated to, never the source-language words.
        const own = languageContent(content, language);
        content = JSON.stringify(imageContent(content));
        const images = await imagesFor(env).catch(() => null);
        const base = resolveContent(response, content, { ...preview, origin: new URL(request.url).origin, images, ...written });
        // The second pass is the same page's own words: the first already gave a visitor's page its rules.
        const resolved = Object.keys(own.values).length
          ? resolveContent(base, JSON.stringify(own), { attributes: I18N_ATTRIBUTES, hideEmptyPlaces: false })
          : base;
        return preview.highlight ? markPreviewResponse(resolved) : advertiseRules(resolved, env, { signupForms: joins });
      }
      let resolved = resolveContent(response, content, {
        ...preview, origin: new URL(request.url).origin, images: await imagesFor(env).catch(() => null), ...written
      });
      // A page of the website's own that is an event's page: what the event's owner changed on it, and the event's name
      // and day where it wrote them (event-page-site.js eventPageContent). Last, so each piece is read as its visitors
      // read it; not for the platform, which reads the page without it to list its pieces in the events form.
      if (request.method === "GET" && events.enabled && !asWritten && !preview.highlight && request.headers.get(PAGE_CONTENT_HEADER) !== "off") {
        try {
          resolved = await eventPageContent(resolved, await eventPagesFor(env), new URL(request.url), { language: options.language || "en" });
        } catch { /* the page without it */ }
      }
      if (!preview.highlight) return advertiseRules(resolved, env, { signupForms: joins });
      // A page with an outline drawn on it is not the page: never index it,
      // and never let a cache serve it to somebody who did not ask for it.
      return markPreviewResponse(resolved);
  }
}
