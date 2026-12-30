// How a blog post or a repeating page looks, and its list page. Pure and DOM-free: the owner's preview, the platform
// Worker and each website's own Worker draw the same markup from it.
//
// A list's design is a handful of named choices, never CSS: whatever is chosen, the page keeps the website's own
// fonts and colours, because it is drawn inside the website's own header and footer.

import { cleanTarget } from "./newsletter-blocks.js";

// 6: pages drawn block by block from the pattern their set shares, links between lists, pages that stay the
// website's own, lists with no list page. 7: the website's own additions to the pages drawn here (pageAdditions).
// 8: a page's own title for search results (searchTitle).
// 9: verified migration items at their original addresses, including flat and nested paths.
export const COLLECTIONS_RENDER_VERSION = 9;

// look: "site" draws the list in the website's own design when one was kept from its pages (see
// src/collections/collection-stencil.js); "simple" always uses the layout below. Without a kept design both are the simple layout.
export const DESIGN_CHOICES = Object.freeze({
  look: Object.freeze(["site", "simple"]),
  layout: Object.freeze(["stacked", "side"]),
  photo: Object.freeze(["wide", "square", "portrait", "round"]),
  width: Object.freeze(["narrow", "wide"]),
  index: Object.freeze(["cards", "list", "grid"])
});

export const DESIGN_DEFAULTS = Object.freeze({
  blog: Object.freeze({ look: "site", layout: "stacked", photo: "wide", width: "narrow", index: "cards" }),
  pages: Object.freeze({ look: "site", layout: "side", photo: "portrait", width: "wide", index: "grid" })
});

export function normalizeDesign(input, preset = "pages") {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const defaults = DESIGN_DEFAULTS[preset] || DESIGN_DEFAULTS.pages;
  return Object.fromEntries(Object.entries(DESIGN_CHOICES).map(([name, choices]) => [name,
    choices.includes(source[name]) ? source[name] : defaults[name]]));
}

const escape = (text) => String(text ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const unescape = (text) => String(text).replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[name]);

// **bold**, *italic* and [words](address) inside one line, after everything else was escaped.
const emphasis = (html) => html.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>")
  .replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?![*\w])/g, "$1<em>$2</em>");

function inline(text) {
  // Links are set aside first, so an asterisk in an address is never read as emphasis.
  const links = [];
  // A backslash keeps the mark after it as it is written: \* is an asterisk, never emphasis.
  const html = escape(text).replace(/\u0000/g, "").replace(/\\([\\*])/g, (whole, mark) => (mark === "*" ? "&#42;" : "&#92;"))
    .replace(/\[([^\]\n]{1,300})\]\(([^)\s]{1,2000})\)/g, (whole, label, address) => {
    const target = cleanTarget(unescape(address));
    if (!target) return label;
    links.push(`<a href="${escape(target)}"${/^https?:/i.test(target) ? ' rel="noopener"' : ""}>${emphasis(label)}</a>`);
    return `\u0000${links.length - 1}\u0000`;
  });
  return emphasis(html).replace(/\u0000(\d+)\u0000/g, (_, index) => links[Number(index)]);
}

// The little writing a text box allows: paragraphs (a blank line between them), ## and ### subheadings, - and 1. lists,
// > quotes, a photo on a line of its own as ![what it shows](address "caption"), --- for a line across, **bold**, *italic*
// and [words](address). Nothing typed can become markup of its own.
//
// A part of a page kept in the website's own design says how its writing was marked up there (options): headings are
// the heading tags it used, in order (["h4", "h5", "h6"]: ## is an h4); quoteP whether a quote holds paragraphs; figure
// the website's own markup around a photo; inline for a single paragraph or line, where the writing has no blocks.
const PHOTO_LINE = /^!\[([^\]\n]{0,300})\]\(([^)\s]{1,2000})(?:\s+"([^"\n]{0,500})")?\)$/;

function photoLine(match, figure) {
  const src = cleanTarget(match[2]);
  if (!src) return "";
  const values = { src: escape(src), alt: escape(match[1] || ""), caption: escape(match[3] || "") };
  if (figure) return fillStencil(figure, values);
  return `<figure class="ww-collection-photo"><img src="${values.src}" alt="${values.alt}" loading="lazy" decoding="async">`
    + `${values.caption ? `<figcaption>${values.caption}</figcaption>` : ""}</figure>`;
}

export function richText(value, options = {}) {
  const lines = String(value ?? "").replace(/\r\n?/g, "\n").split("\n");
  if (options?.inline) {
    const paragraphs = [[]];
    for (const raw of lines) { if (raw.trim()) paragraphs.at(-1).push(raw.trim().replace(/^\\(?=[^\\*])/, "")); else if (paragraphs.at(-1).length) paragraphs.push([]); }
    return paragraphs.filter((part) => part.length).map((part) => part.map(inline).join("<br>")).join("<br><br>");
  }
  const levels = (Array.isArray(options?.headings) ? options.headings : []).filter((tag) => /^h[1-6]$/.test(tag));
  const headings = levels.length ? levels : ["h2", "h3"];
  const figure = typeof options?.figure === "string" && options.figure.includes("{{ww:src}}") ? options.figure : "";
  const out = [];
  let paragraph = [];
  let list = null;
  // Steps with a blank line between them are one list, and after a photo or a paragraph the numbers go on: next is the
  // number that follows the last step (0 before any), apart whether a blank line came since.
  let next = 0;
  let apart = false;
  let quote = [];
  const flushParagraph = () => { if (paragraph.length) out.push(`<p>${paragraph.map(inline).join("<br>")}</p>`); paragraph = []; };
  const flushList = () => { if (list) out.push(`<${list.type}${list.start > 1 ? ` start="${list.start}"` : ""}>${list.items.map((item) => `<li>${inline(item)}</li>`).join("")}</${list.type}>`); list = null; };
  const flushQuote = () => {
    if (quote.length) out.push(`<blockquote>${options?.quoteP ? `<p>${quote.map(inline).join("<br>")}</p>` : quote.map(inline).join("<br>")}</blockquote>`);
    quote = [];
  };
  const flush = () => { flushParagraph(); flushList(); flushQuote(); };
  for (const raw of lines) {
    const line = raw.trim();
    // A line that starts with a backslash is a paragraph, however it goes on.
    if (/^\\[^\\*]/.test(line)) { flushList(); flushQuote(); paragraph.push(line.slice(1)); continue; }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    const bullet = /^[-*•]\s+(.+)$/.exec(line);
    const ordered = /^(\d{1,3})[.)]\s+(.+)$/.exec(line);
    const quoted = /^>\s?(.*)$/.exec(line);
    const photo = PHOTO_LINE.exec(line);
    if (!line) { apart = true; if (list?.type !== "ol") flush(); }
    else if (photo) { flush(); out.push(photoLine(photo, figure)); }
    else if (/^-{3,}$/.test(line)) { flush(); out.push("<hr>"); }
    else if (heading) {
      flush();
      const tag = headings[Math.min(headings.length - 1, Math.max(0, heading[1].length - 2))];
      out.push(`<${tag}>${inline(heading[2])}</${tag}>`);
    } else if (quoted) { flushParagraph(); flushList(); if (quoted[1].trim()) quote.push(quoted[1].trim()); }
    else if (bullet || ordered) {
      flushParagraph(); flushQuote();
      const type = bullet ? "ul" : "ol";
      const goesOn = Boolean(ordered && next && apart), typed = ordered ? Number(ordered[1]) : 0;
      if (list?.type !== type || (goesOn && typed !== next)) { flushList(); list = { type, items: [], start: goesOn ? Math.max(1, typed) : 1 }; }
      list.items.push(bullet ? bullet[1] : ordered[2]);
      if (ordered) { next = list.start + list.items.length; apart = false; }
    } else { flushList(); flushQuote(); paragraph.push(line); }
  }
  flush();
  return out.join("");
}

// How long a date is written: "September 2, 2026" (long) unless the website's own cards wrote theirs another way.
export const DATE_STYLES = Object.freeze(["long", "medium", "short", "full"]);

export function formatItemDate(date, language = "en", style = "long") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return "";
  try {
    return new Intl.DateTimeFormat(language || "en", { dateStyle: DATE_STYLES.includes(style) ? style : "long", timeZone: "UTC" })
      .format(new Date(`${date}T00:00:00Z`));
  } catch { return date; }
}

// path is the folder a list's pages are in; listPath is its list page when the website keeps that somewhere else
// (posts at /post/..., listed at /blog/).
const listPath = (list) => list.path || `/${list.id}/`;
const listPagePath = (list) => list.listPath || listPath(list);
const itemPath = (list, item) => item.path || `${listPath(list)}${item.slug}/`;

export function firstImage(template, content) {
  const block = (template?.blocks || []).find((candidate) => candidate.kind === "image" && content?.[candidate.key]?.src);
  return block ? content[block.key] : null;
}

const STYLE = `<style data-ww-collection>
.ww-collection{box-sizing:border-box;width:100%;max-width:72rem;margin:0 auto;padding:clamp(1.5rem,4vw,3.5rem) clamp(1rem,4vw,2rem);color:inherit;font:inherit;line-height:1.65;text-align:start}
.ww-collection *{box-sizing:border-box}.ww-collection--narrow{max-width:46rem}
.ww-collection h1{margin:0 0 .5rem;font-size:clamp(1.9rem,4.5vw,2.8rem);line-height:1.15}
.ww-collection h2{margin:2rem 0 .75rem;font-size:clamp(1.3rem,3vw,1.6rem);line-height:1.25}.ww-collection h3{margin:1.5rem 0 .5rem;font-size:1.2rem;line-height:1.3}
.ww-collection p,.ww-collection ul,.ww-collection ol{margin:0 0 1rem}.ww-collection li{margin:0 0 .35rem}
.ww-collection a{color:inherit;text-decoration:underline;text-underline-offset:.15em}
.ww-collection a:focus-visible{outline:3px solid currentColor!important;outline-offset:2px!important}
.ww-collection img{display:block;max-width:100%;height:auto;border-radius:6px}
.ww-collection figure{margin:1.5rem 0}.ww-collection figcaption{margin-top:.45rem;font-size:.9em}
.ww-collection hr{margin:2rem 0;border:0;border-top:1px solid currentColor;opacity:.2}
.ww-collection-back{margin:0 0 1.25rem;font-size:.95em}.ww-collection-date{margin:0 0 1.5rem}
.ww-collection-head{margin-bottom:1.5rem}.ww-collection-intro{max-width:46rem;font-size:1.08em}
.ww-collection-button{display:inline-block;padding:.65rem 1.25rem;border:2px solid currentColor;border-radius:999px;font-weight:600;text-decoration:none!important}
.ww-collection-photo img{width:100%;object-fit:cover}
.ww-photo-wide .ww-collection-photo img{aspect-ratio:16/9}.ww-photo-square .ww-collection-photo img{aspect-ratio:1}
.ww-photo-portrait .ww-collection-photo img{aspect-ratio:4/5}.ww-photo-round .ww-collection-photo img{aspect-ratio:1;border-radius:50%}
.ww-collection--side .ww-collection-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:clamp(1.5rem,4vw,3rem);align-items:start}
.ww-collection--side .ww-collection-aside figure{margin-top:0}.ww-collection--side.ww-photo-round .ww-collection-aside img{max-width:18rem}
.ww-collection-items{display:grid;gap:clamp(1rem,3vw,2rem);margin:2rem 0 0;padding:0;list-style:none}
.ww-collection-items>li{margin:0}.ww-collection-card h2{margin:.75rem 0 .35rem;font-size:1.25rem}.ww-collection-card p{margin:0 0 .5rem}
.ww-collection-card h2 a{text-decoration:none}.ww-collection-card h2 a:hover,.ww-collection-card h2 a:focus-visible{text-decoration:underline}
.ww-index-cards{grid-template-columns:repeat(auto-fill,minmax(min(100%,18rem),1fr))}
.ww-index-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,12rem),1fr));text-align:center}.ww-index-grid .ww-collection-photo img{margin:0 auto}
.ww-index-list>li{display:grid;grid-template-columns:minmax(0,9rem) minmax(0,1fr);gap:1.25rem;align-items:start;padding-bottom:1.5rem;border-bottom:1px solid rgba(127,127,127,.25)}
.ww-index-list>li:not(:has(.ww-collection-photo)){grid-template-columns:minmax(0,1fr)}.ww-index-list .ww-collection-card h2{margin-top:0}
.ww-collection-empty{font-style:italic}
@media(max-width:700px){.ww-collection--side .ww-collection-body{grid-template-columns:1fr}.ww-index-list>li{grid-template-columns:minmax(0,6rem) minmax(0,1fr)}}
</style>`;

function photoMarkup(image, { lazy = true } = {}) {
  if (!image?.src) return "";
  const src = cleanTarget(image.src);
  if (!src) return "";
  return `<figure class="ww-collection-photo"><img src="${escape(src)}" alt="${escape(image.alt || "")}"${lazy ? ' loading="lazy"' : ""} decoding="async">`
    + `${image.caption ? `<figcaption>${escape(image.caption)}</figcaption>` : ""}</figure>`;
}

function blockMarkup(block, value, options) {
  if (block.kind === "divider") return "<hr>";
  if (value === undefined || value === null || value === "") return "";
  if (block.kind === "heading") return `<h2>${escape(value)}</h2>`;
  if (block.kind === "text") return richText(value);
  if (block.kind === "image") return photoMarkup(value, options);
  if (block.kind === "button") {
    const url = cleanTarget(value?.url);
    return url && value.label ? `<p><a class="ww-collection-button" href="${escape(url)}">${escape(value.label)}</a></p>` : "";
  }
  return "";
}

function designClasses(design, extra = "") {
  return ["ww-collection", `ww-collection--${design.width}`, `ww-collection--${design.layout}`, `ww-photo-${design.photo}`, extra].filter(Boolean).join(" ");
}

// One page of a list: its title, its date when the list keeps dates, then its blocks in the list's layout.
export function renderItemFragment(list, item, { language = "en" } = {}) {
  const design = normalizeDesign(list.design, list.preset);
  const blocks = list.template?.blocks || [];
  const content = item.content || {};
  const leadIndex = design.layout === "side" ? blocks.findIndex((block) => block.kind === "image" && content[block.key]?.src) : -1;
  let firstPhoto = true;
  const draw = (block) => {
    const html = blockMarkup(block, content[block.key], { lazy: !(block.kind === "image" && firstPhoto) });
    if (block.kind === "image" && html) firstPhoto = false;
    return html;
  };
  const lead = leadIndex >= 0 ? draw(blocks[leadIndex]) : "";
  const rest = blocks.filter((_, index) => index !== leadIndex).map(draw).join("");
  const date = list.dates !== "none" && item.date ? `<p class="ww-collection-date"><time datetime="${escape(item.date)}">${escape(formatItemDate(item.date, language))}</time></p>` : "";
  const body = `<article class="${designClasses(design)}" data-ww-collection="${escape(list.id)}">`
    + `<p class="ww-collection-back"><a href="${escape(listPagePath(list))}">&larr; ${escape(list.title)}</a></p>`
    + `<header class="ww-collection-head"><h1>${escape(item.title)}</h1>${date}</header>`
    + (design.layout === "side" && lead
      ? `<div class="ww-collection-body"><div class="ww-collection-aside">${lead}</div><div class="ww-collection-main-column">${rest}</div></div>`
      : `<div class="ww-collection-content">${rest}</div>`)
    + "</article>";
  // plainHeader: nothing dark at its top for the home page's header to lie over (composeCollectionPage).
  return { head: STYLE, body, plainHeader: true };
}

// A list's own page: its title, the owner's introduction, and a card for each published page.
export function renderListFragment(list, { language = "en", empty = "" } = {}) {
  const design = normalizeDesign(list.design, list.preset);
  const cards = (list.items || []).map((item) => {
    const href = escape(itemPath(list, item));
    const image = item.image || (item.imageUrl ? { src: item.imageUrl, alt: "" } : null);
    const date = list.dates !== "none" && item.date ? `<p class="ww-collection-date"><time datetime="${escape(item.date)}">${escape(formatItemDate(item.date, language))}</time></p>` : "";
    return `<li class="ww-collection-card">${image?.src ? photoMarkup({ src: image.src, alt: "" }) : ""}`
      + `<div><h2><a href="${href}">${escape(item.title)}</a></h2>${date}${item.summary ? `<p>${escape(item.summary)}</p>` : ""}</div></li>`;
  }).join("");
  const body = `<section class="${designClasses(design, "ww-collection-index")}" data-ww-collection="${escape(list.id)}">`
    + `<header class="ww-collection-head"><h1>${escape(list.title)}</h1>${list.intro ? `<div class="ww-collection-intro">${richText(list.intro)}</div>` : ""}</header>`
    + (cards ? `<ul class="ww-collection-items ww-index-${design.index}">${cards}</ul>` : empty ? `<p class="ww-collection-empty">${escape(empty)}</p>` : "")
    + "</section>";
  // plainHeader: nothing dark at its top for the home page's header to lie over (composeCollectionPage).
  return { head: STYLE, body, plainHeader: true };
}

// Whether an event is on or still to come, for the events list and an event's own page. An all-day event is on through its
// last day (endAt is that day itself). Kept as midnight UTC, its first ten characters are its day, in its own time zone.
// The owner's form keeps midnight in the owner's browser instead, whatever zone the event has: its day ends 24 hours on.
export function stillOn(event, now) {
  const end = event.endAt || event.startAt;
  if (!event.allDay) return Date.parse(end) >= now;
  if (Date.parse(end) % 86400000) return Date.parse(end) + 86400000 >= now;
  const today = (timeZone) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
  let day;
  try { day = today(event.timeZone || "UTC"); } catch { day = today("UTC"); }
  return String(end).slice(0, 10) >= day;
}

// A whole page for a frame or a website that cannot lend its own header and footer.
// The most a page's <title> says and still shows whole in search results, and the least that says what the page is (the
// website's health check judges titles by the same, src/get-found/seo-health.js).
export const SEARCH_TITLE_MIN = 15;
export const SEARCH_TITLE_MAX = 60;
// A list page's title cut to its own first clause, the words before its first ": ", " - ", " – ", " — " or " | ", when
// the whole title is longer than search results show and that clause still says what the page is. No word is added.
// IOFMA's posts (Nov 29 2026): "Every Great Musician Was Once A Beginner: Here's How To Start" was too long a title,
// and the repair's shorter one in the website's files never showed, because the list draws the post's page.
export function leadingClause(title) {
  const text = String(title ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= SEARCH_TITLE_MAX) return "";
  const clause = (/^(.+?)(?::\s| [-–—|] )/.exec(text)?.[1] || "").trim();
  return clause.length >= SEARCH_TITLE_MIN && clause.length <= SEARCH_TITLE_MAX ? clause : "";
}

export function renderStandalonePage(fragment, { title = "", origin = "", language = "en" } = {}) {
  return `<!doctype html><html lang="${escape(language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `${origin ? `<base href="${escape(origin)}/">` : ""}<title>${escape(leadingClause(title) || title)}</title>${fragment.head}</head>`
    + `<body style="margin:0;font-family:system-ui,sans-serif;color:#1f2328;background:#fff"><main>${fragment.body}</main></body></html>`;
}

// A link that goes nowhere and holds nothing a visitor sees: a template's icon link whose icon is hidden on this page
// (Webflow's href="#" around an img.w-condition-invisible). Drawn, it was a stop with no name on three of IOFMA's
// instructor pages (Dec 2026). One with words, a label or anything shown stays.
const DEAD_LINK = /<a\b(?![^>]*\s(?:aria-label|aria-labelledby|title|id)=)(?=[^>]*\shref="#?")[^>]*>(?:\s|<img\b(?=[^>]*\bclass="[^"]*\b(?:w-condition-invisible|w-dyn-bind-empty|w-dyn-hide)\b)[^>]*>)+<\/a>/gi;
export const withoutDeadLinks = (html) => String(html || "").replace(DEAD_LINK, "");

// A stencil kept from the website's own pages, with its slots filled. Optional parts ({{ww-if:x}}...{{ww-end:x}}) stay
// only when x has a value, and {{ww-unless:x}} parts only when it has none; a part may carry a number (x~3) so that
// parts can sit inside one another. Every value is escaped here except the writing and the cards, which are drawn here too.
export function fillStencil(markup, values) {
  let text = String(markup || "");
  for (let pass = 0; pass < 8 && /\{\{ww-(?:if|unless):/.test(text); pass += 1) {
    text = text.replace(/\{\{ww-(if|unless):([a-z0-9_:-]+)(~\d+)?\}\}([\s\S]*?)\{\{ww-end:\2\3\}\}/g,
      (_, kind, key, number, inner) => ((kind === "if") === Boolean(values[key]) ? inner : ""));
  }
  return text.replace(/\{\{ww:([a-z0-9_:-]+)\}\}/g, (_, key) => values[key] ?? "");
}

function stencilValues(list, item, language, stencil = null) {
  // A card's photo is the page's first unless its cards show a photo of their own (slots.imageKey).
  const keyed = stencil?.slots?.imageKey ? item.images?.[stencil.slots.imageKey] || item.content?.[stencil.slots.imageKey]?.src : null;
  const image = keyed ? { src: keyed } : item.image?.src ? item.image : firstImage(list.template, item.content) || (item.imageUrl ? { src: item.imageUrl } : null);
  const src = image?.src ? cleanTarget(image.src) : null;
  const values = {
    url: escape(item.path || ""), title: escape(item.title), image: src ? escape(src) : "", "image-alt": escape(image?.alt || ""),
    summary: escape(item.summary || ""),
    date: list.dates !== "none" && item.date ? escape(formatItemDate(item.date, language, stencil?.slots?.dateStyle)) : "",
    "date-iso": escape(item.date || "")
  };
  for (const [key, value] of Object.entries(item.extras || {})) values[`x:${key}`] = escape(value);
  for (const block of list.template?.blocks || []) {
    if (block.kind === "heading" && item.content?.[block.key]) values[`x:${block.key}`] = escape(item.content[block.key]);
  }
  return values;
}

// Pages drawn as cards, each in the card kept from one of the website's own (a list page's, or a place's on another page).
export function renderStencilCards(list, stencil, items, { language = "en" } = {}) {
  return items.map((item) => fillStencil(stencil.card, stencilValues(list, item, language, stencil))).join("");
}

// The list page in the website's own design: its page, with a card drawn from its own card for each page.
export function renderStencilList(list, stencil, { language = "en", items = [], title = "" } = {}) {
  return { head: "", body: fillStencil(stencil.main, { items: renderStencilCards(list, stencil, items, { language }), "list-title": escape(title || list.title) }) };
}

// A page drawn from the pattern its set shares (src/content/page-pattern.js): every field goes back into the place it had on
// the website's own pages. A line is words; writing is drawn as the page marked its writing up; a photo, a link and
// a choice fill their own slots; links to pages of another set are that set's pages (item.refs, written when the
// website's files are) drawn in the card the website already used. `mark` wraps writing so a check can tell it
// from the layout around it; it is never used on the website.
export function renderPatternItem(list, pattern, item, { language = "en", mark = false } = {}) {
  const content = item.content || {};
  const values = { url: escape(item.path || ""), title: escape(item.title),
    date: list.dates !== "none" && item.date ? escape(formatItemDate(item.date, language, pattern.slots?.dateStyle)) : "",
    "date-iso": escape(item.date || "") };
  for (const field of pattern.fields || []) {
    const value = content[field.key];
    if (field.kind === "heading") { if (typeof value === "string" && value) values[`x:${field.key}`] = escape(value); }
    else if (field.kind === "text") {
      const html = typeof value === "string" && value ? (field.plain ? escape(value) : richText(value, field)) : "";
      if (html) values[`t:${field.key}`] = mark ? `<ww-f>${html}</ww-f>` : html;
    } else if (field.kind === "image") {
      const src = value?.src ? cleanTarget(value.src) : null;
      if (src) { values[`i:${field.key}`] = escape(src); values[`i:${field.key}:alt`] = escape(value.alt || ""); }
    } else if (field.kind === "link") {
      const target = typeof value === "string" ? cleanTarget(value) : null;
      if (target) values[`u:${field.key}`] = escape(target);
    } else if (field.kind === "links") {
      const cards = renderLinkCards(field, item.refs?.[field.key]);
      if (cards) values[`r:${field.key}`] = cards;
    } else if (field.kind === "choice") {
      const options = (field.options || []).map((option) => option.id);
      values[`c:${field.key}:${options.includes(value) ? value : options[0]}`] = "1";
    }
  }
  const body = fillStencil(pattern.main, values);
  return { head: "", body: mark ? body : withoutDeadLinks(body) };
}

// The pages a page links to, each in the card kept from the website. refs: [{ url, title, ...the card's own slots }].
export function renderLinkCards(field, refs) {
  return (Array.isArray(refs) ? refs : []).filter((ref) => ref && typeof ref === "object" && cleanTarget(ref.url)).slice(0, 60).map((ref) => {
    const values = {};
    for (const [key, value] of Object.entries(ref)) {
      if (typeof value !== "string" || !value) continue;
      values[key] = escape(key === "url" || key.startsWith("u:") || (key.startsWith("i:") && !key.endsWith(":alt")) ? cleanTarget(value) || "" : value);
    }
    return fillStencil(field.card, values);
  }).join("");
}

// One page in the website's own design. Its blocks are drawn into the place the old page had its writing, except the
// cover photo and the words the stencil has slots of its own for.
export function renderStencilItem(list, stencil, item, { language = "en" } = {}) {
  if (stencil?.v >= 2 && Array.isArray(stencil.fields)) return renderPatternItem(list, stencil, item, { language });
  const blocks = list.template?.blocks || [];
  const content = item.content || {};
  const values = stencilValues(list, item, language, stencil);
  const cover = stencil.coverInBody ? null : blocks.find((block) => block.kind === "image" && content[block.key]?.src);
  const slotted = new Set([cover?.key, ...(stencil.extras || []).map((extra) => extra.key)]);
  if (cover) { values.image = escape(cleanTarget(content[cover.key].src) || ""); values["image-alt"] = escape(content[cover.key].alt || ""); }
  const date = list.dates !== "none" && item.date && !stencil.slots?.date
    ? `<p class="ww-collection-date"><time datetime="${escape(item.date)}">${escape(formatItemDate(item.date, language))}</time></p>` : "";
  values.body = date + blocks.filter((block) => !slotted.has(block.key)).map((block) => blockMarkup(block, content[block.key], { lazy: true })).join("");
  return { head: "", body: withoutDeadLinks(fillStencil(stencil.main, values)) };
}

// PAGE ADDITIONS: what a website adds to the pages its server draws (a list's pages and its list page, each event's page,
// the events page, the questions page), which no file of the website holds. They are the website's own file,
// public/page-additions.json, written only by set_page_addition (src/edits/site-tool-writes.js) and so changed, previewed
// and published like any other file of the website, by the assistant's editor or an owner's own AI app. Each addition
// says which pages it is for and what it adds there: <meta> tags in the head, writing before or after the page's own
// content, and data for search engines (schema.org JSON-LD, such as a JobPosting on each job, which puts the jobs in
// Google's job search). {{...}} is where each page's own values go, so one addition serves every page of its kind.
//
// {{title}} {{summary}} {{date}} {{url}} {{image}} {{language}} {{origin}} are the page's own (what a kind of page has
// no value for is empty); on a list's pages {{block:key}} is a block's words (a photo, button or link as its full
// address, a choice as its label), {{html:key}} a text block as HTML (a job's whole description), {{date:key}} a date
// written in a block as 2026-12-31 or 31.12.2026. In data, a value a page leaves empty drops the property it is in
// (values side by side with no words between keep those the page has), and a page that leaves empty what search
// engines require of that kind gets no data at all, since broken data is worse than none. Nothing here is guessed.
export const SEARCH_DATA_MAX = 6000;
const SEARCH_TYPE = /^[A-Z][A-Za-z]{1,60}$/;
const SEARCH_KEY = /^(?:@type|@id|[a-zA-Z][A-Za-z0-9]{0,60})$/;
const SEARCH_VALUE = /\{\{\s*([^{}]*?)\s*\}\}/g;
const PAGE_VALUES = Object.freeze(["title", "summary", "date", "url", "image", "language", "origin"]);
const BLOCK_FORMS = Object.freeze(["block", "html", "date"]);
// A website rating itself is what search engines refuse as self-serving, so a list cannot say it.
const SELF_RATING = /^(?:aggregateRating|review|reviews|Review|AggregateRating|EmployerAggregateRating)$/;
const SELF_RATING_WORDS = "Search data cannot rate or review the business itself: search engines treat that as self-serving and may penalise the website.";

const isPlain = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const present = (value) => value !== undefined && value !== null && value !== "" && !(typeof value === "object" && !Object.keys(value).length);
const valueAt = (data, path) => path.reduce((value, key) => (value && typeof value === "object" ? (Array.isArray(value) ? value[0] : value)?.[key] : undefined), data);
const says = (data, ...path) => present(valueAt(data, path));

// What search engines require of the kinds of pages they show. A page whose values leave one empty gets no data; needs
// is what whoever sets the data up is told.
export const SEARCH_DATA_KINDS = Object.freeze({
  JobPosting: Object.freeze({
    ok: (data) => says(data, "title") && says(data, "description") && says(data, "datePosted") && says(data, "hiringOrganization", "name")
      && (says(data, "jobLocation", "address", "addressCountry") || says(data, "applicantLocationRequirements"))
      && String(data.description).trim() !== String(data.title).trim(),
    // One sentence on one line, so it is translated whole.
    needs: "A JobPosting needs title, description (the whole job as HTML), datePosted, hiringOrganization.name (\"confidential\" for an employer not named) and jobLocation.address.addressCountry, or applicantLocationRequirements for a fully remote job. Give validThrough as well when jobs close."
  }),
  BlogPosting: Object.freeze({ ok: (data) => says(data, "headline"), needs: "A BlogPosting needs a headline." }),
  Article: Object.freeze({ ok: (data) => says(data, "headline"), needs: "An Article needs a headline." }),
  NewsArticle: Object.freeze({ ok: (data) => says(data, "headline"), needs: "A NewsArticle needs a headline." }),
  Event: Object.freeze({ ok: (data) => says(data, "name") && says(data, "startDate") && says(data, "location"), needs: "An Event needs name, startDate and location." })
});

// A text block's writing as plain words: no marks, no photos, links as their words.
export function plainWriting(value) {
  return String(value ?? "").replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim())
    .filter((line) => line && !PHOTO_LINE.test(line) && !/^-{3,}$/.test(line))
    .map((line) => line.replace(/^(?:#{1,6}\s+|[-*•]\s+|\d{1,3}[.)]\s+|>\s?|\\)/, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1"))
    .join(" ").replace(/\s+/g, " ").trim();
}

// A calendar day written in words: 2026-12-31, or 31.12.2026 and 31/12/2026 (day first). "" when there is none, or a
// day and month that could be either way round.
export function writtenDate(words) {
  const text = String(words ?? "");
  const iso = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  const local = iso ? null : /(?:^|[^\d])(\d{1,2})([./])(\d{1,2})\2(\d{4})(?!\d)/.exec(text);
  if (!iso && !local) return "";
  let [year, month, day] = iso ? [iso[1], iso[2], iso[3]].map(Number) : [local[4], local[3], local[1]].map(Number);
  // Written with slashes, the day may come second (12/31/2026); only a day over 12 says which it is.
  if (local && local[2] === "/" && day <= 12 && month <= 12 && day !== month) return "";
  if (local && local[2] === "/" && month > 12 && day <= 12) [month, day] = [day, month];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : "";
}

const placeParts = (expression) => {
  const at = expression.indexOf(":");
  return at < 0 ? { form: "", key: expression.trim() } : { form: expression.slice(0, at).trim(), key: expression.slice(at + 1).trim() };
};

// The values a kind of page has, checked in every {{...}} of an addition: a value no page of that kind has is refused.
const placesProblem = (text, path, kind, { html = true } = {}) => {
  const blockValues = kind === "list-page";
  const names = `{{${PAGE_VALUES.join("}}, {{")}}}${blockValues ? ", or {{block:key}}, {{html:key}} or {{date:key}} with one of the list's blocks" : ""}`;
  for (const [whole, expression] of String(text).matchAll(SEARCH_VALUE)) {
    const { form, key } = placeParts(expression);
    if (!form && PAGE_VALUES.includes(key)) continue;
    if (form && blockValues && BLOCK_FORMS.includes(form) && /^[a-z][a-z0-9_]{0,31}$/.test(key) && (html || form !== "html")) continue;
    if (form === "html" && blockValues && !html) return `The value ${whole} at ${path} cannot be HTML here: use {{block:${key}}}.`;
    return `The value ${whole} at ${path} is not one a ${kind} page has. Use ${names}.`;
  }
  return "";
};

// Search data as an addition may hold it. Throws what is wrong. kind is the kind of page it is for.
export function normalizeSearchData(input, kind = "list-page") {
  if (!isPlain(input)) throw new Error('Data is one schema.org object, such as { "@type": "JobPosting", "title": "{{title}}", ... }.');
  const typeOf = (value, path) => {
    for (const type of [].concat(value)) {
      if (typeof type !== "string" || !SEARCH_TYPE.test(type)) throw new Error(`"@type" at ${path} must be a schema.org type, such as JobPosting.`);
      if (SELF_RATING.test(type)) throw new Error(SELF_RATING_WORDS);
    }
    return value;
  };
  const walk = (value, depth, path) => {
    if (typeof value === "string") {
      const problem = placesProblem(value, path, kind);
      if (problem) throw new Error(problem);
      return value;
    }
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "boolean") return value;
    if (depth > 5) throw new Error(`Data nests too deep at ${path}.`);
    if (Array.isArray(value)) {
      if (value.length > 20) throw new Error(`The list at ${path} is too long.`);
      return value.map((entry, index) => walk(entry, depth + 1, `${path}[${index}]`));
    }
    if (isPlain(value)) {
      const out = {};
      for (const [key, entry] of Object.entries(value)) {
        if (key === "@context" || entry === undefined || entry === null) continue;
        if (!SEARCH_KEY.test(key)) throw new Error(`"${key}" at ${path} is not a schema.org property.`);
        if (SELF_RATING.test(key)) throw new Error(SELF_RATING_WORDS);
        out[key] = key === "@type" ? typeOf(entry, `${path}.@type`) : walk(entry, depth + 1, `${path}.${key}`);
      }
      return out;
    }
    throw new Error(`The value at ${path} must be words, a number, true or false, a list or an object.`);
  };
  const data = walk(input, 0, "data");
  if (typeof data["@type"] !== "string") throw new Error('Data needs its kind as "@type", such as "JobPosting".');
  if (JSON.stringify(data).length > SEARCH_DATA_MAX) throw new Error(`Data must be under ${SEARCH_DATA_MAX} characters.`);
  const known = Object.hasOwn(SEARCH_DATA_KINDS, data["@type"]) ? SEARCH_DATA_KINDS[data["@type"]] : null;
  if (known && !known.ok(data)) throw new Error(`Data is not complete. ${known.needs}`);
  return data;
}

// The kinds of pages a website's server draws, and so may have additions. Only a list's pages have blocks.
export const PAGE_KINDS = Object.freeze({
  "list-page": "each page of a list (a job, a post): list names which list, or every list",
  list: "a list's own page, where its pages are listed: list names which list, or every list",
  event: "each event's own page",
  events: "the events page",
  faq: "the questions page"
});
export const PAGE_ADDITIONS_FILE = "public/page-additions.json";
export const PAGE_ADDITIONS_PATH = "/page-additions.json";
export const PAGE_ADDITIONS_MAX = 30;
const ADDITION_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const LIST_ID = /^[a-z0-9][a-z0-9_-]{0,79}$/;
const ADDITION_HTML_MAX = 4000;
// What writing on a page may not carry: active content and what the website's own rules give one other way (scripts
// are site behaviours, styles go in styles.css, another company's embed is an integration, a form posts somewhere real).
const ACTIVE_MARKUP = /<\s*\/?\s*(?:script|style|iframe|frame|frameset|object|embed|applet|link|base|form)\b|\son[a-z]+\s*=|javascript\s*:|<meta[^>]*http-equiv/i;
const META_ONLY = /^(?:\s*<meta\b[^<>]*>\s*)*$/i;

// What is wrong with one addition, or "" when nothing is.
export function pageAdditionProblem(addition) {
  if (!isPlain(addition)) return "An addition is an object: { name, pages, list, head, before, after, data }.";
  const name = String(addition.name ?? "");
  if (!ADDITION_NAME.test(name)) return "Name the addition in lowercase-with-dashes, such as job-posting.";
  for (const key of Object.keys(addition)) {
    if (!["name", "pages", "list", "head", "before", "after", "data"].includes(key)) return `${name}: "${key}" is not part of an addition.`;
  }
  const kind = String(addition.pages ?? "");
  if (!Object.hasOwn(PAGE_KINDS, kind)) return `${name}: pages is one of ${Object.keys(PAGE_KINDS).join(", ")}.`;
  if (addition.list !== undefined && !(["list-page", "list"].includes(kind) && typeof addition.list === "string" && LIST_ID.test(addition.list))) {
    return `${name}: list is the id of one list (list_page_lists or inspect_page_lists names them), and only for list-page or list.`;
  }
  if (!["head", "before", "after", "data"].some((key) => addition[key] !== undefined && addition[key] !== "")) return `${name}: add head, before, after or data.`;
  for (const place of ["head", "before", "after"]) {
    const html = addition[place];
    if (html === undefined) continue;
    if (typeof html !== "string" || html.length > ADDITION_HTML_MAX) return `${name}: ${place} is HTML of up to ${ADDITION_HTML_MAX} characters.`;
    if (ACTIVE_MARKUP.test(html)) return `${name}: ${place} cannot hold a script, style, frame, embed, form, link or event handler. Behaviour is a site behaviour, styles go in styles.css, and another company's service is an integration.`;
    if (place === "head" && !META_ONLY.test(html)) return `${name}: head holds only <meta> tags; data for search engines goes in data.`;
    const problem = placesProblem(html, `${name}.${place}`, kind, { html: place !== "head" });
    if (problem) return problem;
  }
  if (addition.data !== undefined) {
    try { normalizeSearchData(addition.data, kind); } catch (error) { return `${name}: ${error.message}`; }
  }
  return "";
}

// The additions in the website's file that can be drawn: one that cannot is left out, never guessed at.
export function parsePageAdditions(text) {
  let file;
  try { file = JSON.parse(String(text || "")); } catch { return []; }
  const additions = Array.isArray(file?.additions) ? file.additions.slice(0, PAGE_ADDITIONS_MAX) : [];
  return additions.filter((addition) => !pageAdditionProblem(addition));
}

// How a drawn page reads its values: page = { kind, list, values, listData, item }, values being its own (title, summary,
// date, url, image, language, origin). listData and item are a list's page's list and page, for its blocks.
function pageValues({ values = {}, listData = null, item = null } = {}) {
  const origin = String(values.origin || "");
  const absolute = (address) => {
    const target = cleanTarget(address);
    if (!target) return "";
    try { const href = new URL(target, `${origin}/`).href; return /^https?:\/\//i.test(href) ? href : ""; } catch { return ""; }
  };
  const own = Object.fromEntries(PAGE_VALUES.map((key) => [key, String(values[key] ?? "").trim()]));
  if (own.image) own.image = absolute(own.image);
  const blocks = listData?.template?.blocks || [];
  const content = item?.content || {};
  const wordsOf = (block, value) => {
    if (block.kind === "heading") return String(value);
    if (block.kind === "text") return plainWriting(value);
    if (block.kind === "image") return absolute(value?.src);
    if (block.kind === "button") return absolute(value?.url);
    if (block.kind === "link") return absolute(value);
    if (block.kind === "choice") return (block.options || []).find((option) => option.id === value)?.label || "";
    return "";
  };
  return (expression, { html = false } = {}) => {
    const { form, key } = placeParts(expression);
    if (!form) return html ? escape(own[key] || "") : own[key] || "";
    const block = BLOCK_FORMS.includes(form) ? blocks.find((candidate) => candidate.key === key) : null;
    const value = block ? content[key] : undefined;
    if (!block || value === undefined || value === null || value === "") return "";
    if (form === "html") return block.kind === "text" ? richText(value, { inline: block.inline === true }) : block.kind === "heading" ? escape(value) : "";
    const words = wordsOf(block, value).trim();
    const said = form === "date" ? writtenDate(words) : words;
    return html ? escape(said) : said;
  };
}

// One page's data: the addition's, with the page's own values in place, or null when the page leaves empty what its
// kind requires.
function filledData(data, valueOf) {
  const fill = (value) => {
    if (typeof value === "string") {
      // Words of the addition's own around an empty value go with it ("{{block:city}} office"); values side by side with
      // nothing between them keep the ones a page has ("{{html:description}}{{html:requirements}}").
      let empty = false;
      const out = value.replace(SEARCH_VALUE, (_, expression) => { const said = valueOf(expression); if (!said) empty = true; return said; }).trim();
      const ownWords = value.replace(SEARCH_VALUE, "").trim();
      return !out || (empty && ownWords) ? undefined : out;
    }
    if (Array.isArray(value)) { const out = value.map(fill).filter((entry) => entry !== undefined); return out.length ? out : undefined; }
    if (isPlain(value)) {
      const out = {};
      for (const [key, entry] of Object.entries(value)) { const next = key === "@type" ? entry : fill(entry); if (next !== undefined) out[key] = next; }
      return Object.keys(out).some((key) => key !== "@type") ? out : undefined;
    }
    return value;
  };
  const out = fill(data);
  if (!out || typeof out["@type"] !== "string") return null;
  const known = Object.hasOwn(SEARCH_DATA_KINDS, out["@type"]) ? SEARCH_DATA_KINDS[out["@type"]] : null;
  if (known && !known.ok(out)) return null;
  return { "@context": "https://schema.org", ...out };
}

// What the website's additions put on one drawn page: { head, before, after, data } (data a list of JSON-LD objects), or
// null when none is for this page. Writing before and after the page's own content is each in its own
// <div class="ww-page-addition" data-ww-addition="name">, for the website's styles.
export function pageAdditions(additions, page) {
  const mine = (Array.isArray(additions) ? additions : []).filter((addition) => addition.pages === page?.kind
    && (!addition.list || addition.list === page?.list));
  if (!mine.length) return null;
  const valueOf = pageValues(page);
  const written = (html) => String(html || "").replace(SEARCH_VALUE, (_, expression) => valueOf(expression, { html: true })).trim();
  const out = { head: "", before: "", after: "", data: [] };
  for (const addition of mine) {
    out.head += written(addition.head);
    for (const place of ["before", "after"]) {
      const html = written(addition[place]);
      if (html) out[place] += `<div class="ww-page-addition" data-ww-addition="${escape(addition.name)}">${html}</div>`;
    }
    const data = addition.data ? filledData(addition.data, valueOf) : null;
    if (data) out.data.push(data);
  }
  return out;
}
