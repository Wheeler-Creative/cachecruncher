// An event's own page on the website, drawn by the website's own server from the published events copy (events.json):
// a date, a repeating event (series) and a date of a series each have one. Pure and shared: the platform works out the
// addresses when it publishes the copy (eventPageAddresses), and every website's Worker draws the page from it
// (serveEventPage), inside the website's own header, footer and styles (composeCollectionPage), as the events list and
// the FAQ page are drawn. A page the website itself has at that address (a copied event page) keeps winning.
//
// The page reads without a script: picture, title, when (start and end in the event's own zone), the repeating
// sentence and the next dates, where (with the Map link), a cancelled or moved note, the description, the map, then the event's
// parts in order (a menu's courses, a schedule's times, people, a place, a seating chart, policy lines, files, photos),
// the way to reply or buy tickets, and the event's own calendar file. Search engines and link previews read this event,
// not the home page the design is borrowed from: title, description, canonical, og:, twitter: and JSON-LD Event.
//
// Nothing here names a club, a level, a price or a day: every word on the page comes from the copy or from WORDS.
// docs/collections/event-pages.md.

import { composeCollectionPage, pageAdditions } from "./collection-pages-site.js";
import { richText, stillOn } from "./collection-render.js";
import { cleanTarget } from "./newsletter-blocks.js";
import { LOOK_ID, drawLook, lookPlaces } from "./look-site.js";

// Event pages that can draw a look (public/look-site.js): sent with every event page as x-ww-event-looks, so the platform
// can tell a website whose runtime draws looks from one still on an older runtime (which ignores the look keys).
export const EVENT_LOOKS_VERSION = 1;
// How many times a look's scope is written at the start of each of its selectors: one more than the classes the
// strongest rule of STYLE weighs.
export const LOOK_WEIGHT = 5;

export const EVENT_PAGE_LIMITS = Object.freeze({ seriesDates: 5, nextDates: 3, calendarDates: 60, seatingSeats: 1500, slug: 60 });

const escape = (text) => String(text ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const line = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
// A path the website answers: one or more lowercase-safe segments, each ending in a slash.
const PAGE_PATH = /^\/(?:[A-Za-z0-9._~%-]+\/){1,6}$/;
// Where a page turned off sends its address: the events page (or the home page, when the website's own page shows the
// events), at the event's line.
// Where a page turned off sends its addresses: a page of the website (its events list, else the home page), at the
// event's line when the list can give one. Always on the website: a path, never another host.
const OFF_TARGET = /^\/(?:[A-Za-z0-9._~%-]+\/){0,6}(?:#[A-Za-z0-9._~%-]{1,200})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAP = /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=[A-Za-z0-9%._~!*'()-]{1,600}(?:&query_place_id=[A-Za-z0-9%._~-]{1,320})?$/;
const linkable = (value) => (/^(?:\/(?!\/)|https:\/\/)/.test(String(value || "")) && !/[\s<>"`\\]/.test(String(value)) ? String(value).slice(0, 2000) : "");
const when = (value) => (Date.parse(value) ? String(value) : "");

/* ------------------------------------------------------------------ *
 * Addresses (the platform, when it publishes the copy)
 * ------------------------------------------------------------------ */

// The words of a title as an address segment: "Wine & Cheese Night" -> "wine-cheese-night". The rule the events form
// has always used for a one-off event's own page (createDetailPage in src/collections/site-data-collections.js).
export function eventSlug(text, max = EVENT_PAGE_LIMITS.slug) {
  return String(text || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/g, "");
}

// An address the owner gave an event that can be its own page: a path on this website with nothing after it, not the
// home page, the events page, an API or a platform route, and not a file (a flyer at /s/flyer.pdf, a page at
// /gala.html): the website keeps serving the file there, and the event takes /events/<title>-<id>/ instead.
function ownPagePath(url, pagePath) {
  const raw = String(url || "");
  if (!raw.startsWith("/") || raw.startsWith("//") || /[?#\s]/.test(raw)) return "";
  if (!raw.endsWith("/") && /\.[A-Za-z0-9]{1,6}$/.test(raw)) return "";
  const path = raw.endsWith("/") ? raw : `${raw}/`;
  if (path === "/" || path === pagePath || /^\/(?:api|_[a-z]|images|media)\//i.test(path)) return "";
  return path;
}

// The local day and clock of an instant in a zone: { date: "2026-12-14", clock: "1800" }.
function localOf(instant, timeZone) {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: timeZone || "UTC", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, clock: `${String(Number(parts.hour) % 24).padStart(2, "0")}${parts.minute}` };
  } catch { return { date: String(instant).slice(0, 10), clock: String(instant).slice(11, 16).replace(":", "") }; }
}

// Where each event and each series has its page (docs/collections/event-pages.md, "Addresses"). An address is given once,
// the first time the event or series is published with a page, and kept (site_events.page_path and
// site_event_series.page_path, migration 0426): a rename, another event of the same name or a move of the events page
// never changes it. The first address is the one these rules give (the rule event pages had before addresses were kept,
// so an event that already existed keeps the address it had):
// - an event with an address of its own on the website (a copied page; the address the events form gave a new one)
//   keeps it, when no other event shares it;
// - a one-off event without one: /events/<title>-<id>/, the address the events form gives a new event's own page;
// - a series: <events page>/<series-slug>/, the slug unique among the website's series and pages;
// - a date of a series: <series page>/<YYYY-MM-DD>/, its ORIGINAL local date (series_start, in the date's zone), and
//   <YYYY-MM-DD-HHMM>/ for a second date that day.
// An address kept is never given to another. An address the owner changed on purpose (pagePath) leaves the old ones in
// movedFrom: each answers with a permanent redirect (moved), and so does every date's address under a series' old one.
// events: [{ id, title, url, seriesId, seriesStart, startAt, timeZone, pagePath?, movedFrom? }];
// series: [{ id, title, pagePath?, movedFrom? }]; taken: addresses that may not be given (another publish holds them).
// Returns { events: { id: path }, series: { id: path }, moved: { old: new }, assigned: { events, series } } where assigned
// lists the addresses given here that were not kept yet. Deterministic: the same rows give the same addresses.
export function eventPageAddresses({ pagePath = "/events/", events = [], series = [], taken: held = [] } = {}) {
  const base = PAGE_PATH.test(String(pagePath || "")) ? pagePath : "/events/";
  const rows = (Array.isArray(events) ? events : []).filter((event) => event && event.id);
  const groups = [...(Array.isArray(series) ? series : [])].filter((item) => item && item.id).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const kept = (value) => (PAGE_PATH.test(String(value || "")) && String(value).length <= 400 ? String(value) : "");
  const taken = new Set([base, ...(Array.isArray(held) ? held : [])]);
  const out = { events: {}, series: {}, moved: {}, assigned: { events: {}, series: {} } };
  // The addresses already kept come first: nothing new is given one of them.
  for (const entry of groups) if (kept(entry.pagePath)) { out.series[entry.id] = kept(entry.pagePath); taken.add(out.series[entry.id]); }
  for (const event of rows) if (kept(event.pagePath)) taken.add(kept(event.pagePath));
  const shared = new Map();
  for (const event of rows) {
    const own = ownPagePath(event.url, base);
    if (own) shared.set(own, (shared.get(own) || 0) + 1);
  }
  const give = (kind, id, path) => { out[kind][id] = path; out.assigned[kind][id] = path; taken.add(path); };
  for (const event of rows) {
    if (kept(event.pagePath)) continue;
    const own = kept(ownPagePath(event.url, base));
    if (own && shared.get(own) === 1 && !taken.has(own)) give("events", event.id, own);
  }
  for (const entry of groups) {
    if (out.series[entry.id]) continue;
    const stem = eventSlug(entry.title) || "event";
    let slug = stem;
    for (let n = 2; taken.has(`${base}${slug}/`); n += 1) slug = `${stem.slice(0, EVENT_PAGE_LIMITS.slug - String(n).length - 1)}-${n}`;
    give("series", entry.id, `${base}${slug}/`);
  }
  // A series' page that moved takes its dates' pages with it: a date kept under an old address of its series is now
  // under the series' address, and the old one redirects.
  const oldOf = new Map(groups.map((entry) => [entry.id, (Array.isArray(entry.movedFrom) ? entry.movedFrom : []).map(kept).filter((path) => path && path !== out.series[entry.id])]));
  const underSeries = (event, path) => {
    const old = (oldOf.get(event.seriesId) || []).find((prefix) => path.startsWith(prefix));
    return old ? `${out.series[event.seriesId]}${path.slice(old.length)}` : path;
  };
  const byDay = new Map();
  for (const event of [...rows].sort((a, b) => Date.parse(a.seriesStart || a.startAt) - Date.parse(b.seriesStart || b.startAt) || String(a.id).localeCompare(String(b.id)))) {
    if (kept(event.pagePath)) { out.events[event.id] = event.seriesId && out.series[event.seriesId] ? underSeries(event, kept(event.pagePath)) : kept(event.pagePath); continue; }
    if (out.events[event.id]) continue;
    if (event.seriesId && out.series[event.seriesId]) {
      const local = localOf(event.seriesStart || event.startAt, event.timeZone);
      const day = `${out.series[event.seriesId]}${local.date}`;
      const seen = byDay.get(day) || 0;
      byDay.set(day, seen + 1);
      // A second date that day adds its time; so does one whose day another date already keeps.
      let path = seen || taken.has(`${day}/`) ? `${day}-${local.clock}/` : `${day}/`;
      for (let n = 2; taken.has(path); n += 1) path = `${day}-${local.clock}-${n}/`;
      give("events", event.id, path);
    } else {
      let path = `/events/${eventSlug(event.title) || "event"}-${String(event.id).toLowerCase()}/`;
      for (let n = 2; taken.has(path); n += 1) path = `/events/${eventSlug(event.title) || "event"}-${String(event.id).toLowerCase()}-${n}/`;
      give("events", event.id, path);
    }
  }
  // The old addresses, each to where its page is now; never over a page that is somewhere now.
  const current = new Set([...Object.values(out.events), ...Object.values(out.series)]);
  for (const entry of groups) for (const old of oldOf.get(entry.id) || []) if (!current.has(old)) out.moved[old] = out.series[entry.id];
  for (const event of rows) {
    for (const old of (Array.isArray(event.movedFrom) ? event.movedFrom : []).map(kept)) {
      if (old && !current.has(old) && out.events[event.id] && old !== out.events[event.id]) out.moved[old] = out.events[event.id];
    }
  }
  return out;
}

// An address the owner (or a tool) gives an event's or a series' page on purpose: a path of plain words on this
// website, as "/gala-2027/" or "/events/gala/". Returns the path with its slashes, or "" when it cannot be one.
export function cleanPageAddress(value) {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw || /[?#\s]/.test(raw) || raw.startsWith("//")) return "";
  const segments = raw.replace(/^\/+|\/+$/g, "").split("/");
  if (!segments.length || segments.length > 6 || segments.some((segment) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(segment) || segment.length > 80)) return "";
  const path = `/${segments.join("/")}/`;
  if (path.length > 400 || /^\/(?:api|_[a-z0-9-]*|images|media|assets|files|admin|search|sitemap|robots|cart|checkout|orders|account|shop|products|product|collections|categories|newsletter|popups|faq|rsvp)\//.test(path)) return "";
  return path;
}

/* ------------------------------------------------------------------ *
 * Reading the copy (the website's Worker)
 * ------------------------------------------------------------------ */

const cleanPicture = (value) => {
  if (!isObject(value)) return null;
  const src = cleanTarget(value.src);
  return src && !/^(?:mailto|tel):/i.test(src) ? { src, alt: line(value.alt, 300), caption: line(value.caption, 500) } : null;
};

// One part's blocks as the page may draw them: every address checked again, every word kept as words.
function cleanBlocks(blocks) {
  return (Array.isArray(blocks) ? blocks : []).slice(0, 40).filter(isObject).map((block) => {
    const kind = String(block.kind || "");
    if (kind === "heading" || kind === "text") return block.text ? { kind, text: String(block.text).slice(0, 20000) } : null;
    if (kind === "image") { const picture = cleanPicture(block); return picture ? { kind, ...picture } : null; }
    if (kind === "button" || kind === "link") {
      const url = cleanTarget(block.url);
      return url ? { kind, url, label: line(block.label, 200) } : null;
    }
    if (kind === "divider") return { kind };
    if (kind === "items") {
      const rows = (Array.isArray(block.rows) ? block.rows : []).slice(0, 60).filter(isObject).map((row) => ({
        name: line(row.name, 200), detail: line(row.detail, 1000),
        ...(Number.isInteger(row.price_cents) && row.price_cents >= 0 ? { price: row.price_cents } : {}),
        tags: (Array.isArray(row.tags) ? row.tags : []).map((tag) => line(tag, 30)).filter(Boolean).slice(0, 12),
        ...(row.choice_key ? { choice: true } : {})
      })).filter((row) => row.name);
      return rows.length ? { kind, title: line(block.title, 200), chooseOne: block.choose_one === true && rows.length > 1, rows } : null;
    }
    if (kind === "times") {
      const rows = (Array.isArray(block.rows) ? block.rows : []).slice(0, 60).filter(isObject)
        .filter((row) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(row.time || "")) && line(row.text, 500))
        .map((row) => ({ time: row.time, end: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(row.end || "")) ? row.end : "", text: line(row.text, 500) }));
      return rows.length ? { kind, title: line(block.title, 200), rows } : null;
    }
    if (kind === "people") {
      const rows = (Array.isArray(block.rows) ? block.rows : []).slice(0, 60).filter(isObject).map((row) => ({
        name: line(row.name, 200), role: line(row.role, 200), detail: String(row.detail || "").slice(0, 4000), picture: cleanPicture(row.picture)
      })).filter((row) => row.name);
      return rows.length ? { kind, title: line(block.title, 200), rows } : null;
    }
    if (kind === "gallery") {
      const pictures = (Array.isArray(block.pictures) ? block.pictures : []).slice(0, 40).map(cleanPicture).filter(Boolean);
      return pictures.length ? { kind, title: line(block.title, 200), pictures } : null;
    }
    if (kind === "file") {
      const url = cleanTarget(block.url);
      return url && !/^(?:mailto|tel):/i.test(url) && line(block.label, 200) ? { kind, url, label: line(block.label, 200) } : null;
    }
    if (kind === "place") {
      const place = isObject(block.place) ? block.place : null;
      const query = line(place?.query, 200) || line(block.address, 200) || line(block.name, 200);
      const id = /^[A-Za-z0-9_-]{10,300}$/.test(String(place?.id || "")) ? String(place.id) : "";
      const map = place && query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}${id ? `&query_place_id=${encodeURIComponent(id)}` : ""}` : "";
      const out = { kind, name: line(block.name, 200), address: line(block.address, 500), mapUrl: MAP.test(map) ? map : "" };
      return out.name || out.address || out.mapUrl ? out : null;
    }
    if (kind === "seating") return UUID.test(String(block.map_id || "")) ? { kind, mapId: String(block.map_id).toLowerCase(), note: line(block.note, 500) } : null;
    if (kind === "rule") return block.text ? { kind, text: String(block.text).slice(0, 2000), mustAccept: block.must_accept === true } : null;
    return null;
  }).filter(Boolean);
}

const cleanPartList = (list, parts) => (Array.isArray(list) ? list : []).filter((entry) => isObject(entry) && !entry.audience && parts[entry.part])
  .map((entry) => ({ slot: line(entry.slot, 40), part: String(entry.part) }));

// A seating chart as the copy carries it: { name, width, height, stage?, sections: [{ name, tables?: [{ label, x, y, r, seats: [[x, y]] }],
// rows?: [{ label, seats: [[x, y]] }] }] }, or for a room on several floors { name, floors: [one such chart each] }.
// Read only: a picture of the room, never a way to choose a seat.
function cleanSeating(value) {
  if (!isObject(value)) return null;
  if (Array.isArray(value.floors)) {
    const floors = value.floors.slice(0, 40).map((floor) => cleanSeating({ ...floor, floors: null })).filter(Boolean);
    const seats = floors.reduce((sum, floor) => sum + floor.seats, 0);
    return floors.length && seats <= EVENT_PAGE_LIMITS.seatingSeats ? { name: line(value.name, 120), floors, seats } : null;
  }
  const number = (entry) => (Number.isFinite(Number(entry)) ? Math.round(Number(entry) * 10) / 10 : null);
  const width = number(value.width), height = number(value.height);
  if (!(width > 0 && height > 0)) return null;
  const point = (seat) => (Array.isArray(seat) && number(seat[0]) !== null && number(seat[1]) !== null ? [number(seat[0]), number(seat[1])] : null);
  let count = 0;
  const sections = (Array.isArray(value.sections) ? value.sections : []).slice(0, 40).filter(isObject).map((section) => {
    const name = line(section.name, 60);
    const tables = (Array.isArray(section.tables) ? section.tables : []).slice(0, 200).filter(isObject).map((table) => {
      const seats = (Array.isArray(table.seats) ? table.seats : []).slice(0, 20).map(point).filter(Boolean);
      count += seats.length;
      return number(table.x) === null || number(table.y) === null ? null : { label: line(table.label, 12), x: number(table.x), y: number(table.y), r: Math.max(4, number(table.r) || 4), seats };
    }).filter(Boolean);
    const rows = (Array.isArray(section.rows) ? section.rows : []).slice(0, 100).filter(isObject).map((row) => {
      const seats = (Array.isArray(row.seats) ? row.seats : []).slice(0, 100).map(point).filter(Boolean);
      count += seats.length;
      return { label: line(row.label, 12), seats };
    });
    return { name, tables, rows };
  });
  if (count > EVENT_PAGE_LIMITS.seatingSeats) return null;
  const stage = isObject(value.stage) && [value.stage.x, value.stage.y, value.stage.w, value.stage.h].every((entry) => number(entry) !== null)
    ? { x: number(value.stage.x), y: number(value.stage.y), w: number(value.stage.w), h: number(value.stage.h), label: line(value.stage.label, 40) } : null;
  return { name: line(value.name, 120), width, height, stage, sections, seats: count };
}

function cleanTickets(value) {
  if (!isObject(value)) return null;
  const url = linkable(value.url);
  const offers = (Array.isArray(value.offers) ? value.offers : []).slice(0, 20).filter(isObject)
    .filter((offer) => Number.isInteger(offer.price_cents) && offer.price_cents >= 0)
    .map((offer) => ({ name: line(offer.name, 120), price: offer.price_cents }));
  return { url, label: line(value.label, 40), closesAt: when(value.closesAt), membersOnly: value.membersOnly === true, offers };
}

// The copy as far as event pages need it, every value checked; pages.byPath finds a page by its address.
export function parseEventPages(text) {
  const none = { enabled: false, page: null, events: [], series: {}, parts: {}, seating: {}, byPath: new Map(), moved: new Map() };
  let value;
  try { value = typeof text === "string" ? (text ? JSON.parse(text) : null) : text; } catch { return none; }
  if (!isObject(value) || value.enabled !== true) return none;
  const parts = {};
  for (const [id, part] of Object.entries(isObject(value.parts) ? value.parts : {})) {
    if (!isObject(part)) continue;
    const blocks = cleanBlocks(part.blocks);
    if (blocks.length) parts[id] = { kind: line(part.kind, 40), title: line(part.title, 200), summary: line(part.summary, 500), blocks };
  }
  const seating = {};
  for (const [id, map] of Object.entries(isObject(value.seating) ? value.seating : {})) {
    const clean = UUID.test(id) ? cleanSeating(map) : null;
    if (clean) seating[id.toLowerCase()] = clean;
  }
  const byPath = new Map();
  const series = {};
  for (const [id, entry] of Object.entries(isObject(value.series) ? value.series : {})) {
    if (!isObject(entry) || !PAGE_PATH.test(String(entry.path || ""))) continue;
    series[id] = { id, title: line(entry.title, 200), sentence: line(entry.sentence, 300), path: entry.path, featured: entry.featured === true,
      nextStartAt: when(entry.nextStartAt), parts: cleanPartList(entry.parts, parts), memberParts: entry.memberParts === true,
      look: LOOK_ID.test(String(entry.look || "")) ? entry.look : "" };
    byPath.set(entry.path, { kind: "series", id });
  }
  const page = isObject(value.page) && PAGE_PATH.test(String(value.page.path || "")) && line(value.page.label, 40)
    ? { path: value.page.path, label: line(value.page.label, 40) } : null;
  const events = (Array.isArray(value.events) ? value.events : []).filter(isObject).map((event) => ({
    id: String(event.id || ""), title: line(event.title, 200), description: String(event.description || "").slice(0, 10000), location: line(event.location, 500),
    url: linkable(event.url), path: PAGE_PATH.test(String(event.path || "")) ? event.path : "", mapUrl: MAP.test(String(event.mapUrl || "")) ? event.mapUrl : "",
    imageUrl: linkable(event.imageUrl), shareImageUrl: linkable(event.shareImageUrl), imageCrop: isObject(event.imageCrop) && Number.isFinite(event.imageCrop.x) && Number.isFinite(event.imageCrop.y) ? { x: event.imageCrop.x, y: event.imageCrop.y } : null,
    startAt: when(event.startAt), endAt: when(event.endAt), allDay: event.allDay === true, timeZone: line(event.timeZone, 100) || "UTC",
    status: ["confirmed", "tentative", "cancelled"].includes(event.status) ? event.status : "confirmed", seriesId: series[event.seriesId] ? event.seriesId : "",
    seriesStart: when(event.seriesStart), featured: event.featured === true, uid: line(event.uid, 300), sequence: Number.isInteger(event.sequence) ? event.sequence : 0,
    updatedAt: when(event.updatedAt), tickets: cleanTickets(event.tickets), parts: cleanPartList(event.parts, parts), memberParts: event.memberParts === true,
    told: isObject(event.toldByParts) && typeof event.toldByParts.rest === "string" ? event.toldByParts.rest.slice(0, 10000) : null,
    look: LOOK_ID.test(String(event.look || "")) ? event.look : "", page: cleanEventPage(event.page)
  })).filter((event) => event.id && event.title && event.startAt).sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  for (const event of events) if (event.path && !byPath.has(event.path)) byPath.set(event.path, { kind: "event", id: event.id });
  // The website's own pages that events open (a copied event page, one the owner made): by address, the events whose link
  // is that page, or whose own address it has (eventShareCard).
  const byLink = new Map();
  const opens = (path, event, host) => {
    if (!path || path === "/" || path === page?.path) return;
    const list = byLink.get(path) || [];
    if (!list.some((entry) => entry.event === event && entry.host === host)) byLink.set(path, [...list, { event, host }]);
  };
  for (const event of events) {
    if (event.path) opens(event.path, event, "");
    if (!event.url || event.url === event.tickets?.url) continue;
    let to;
    try { to = new URL(event.url, "https://site.invalid"); } catch { continue; }
    opens(to.pathname.endsWith("/") ? to.pathname : `${to.pathname}/`, event, to.host === "site.invalid" ? "" : to.host);
  }
  // The addresses pages had before the owner changed them on purpose, each to where its page is now (a page that is
  // somewhere now is never redirected away).
  const moved = new Map();
  for (const [from, to] of Object.entries(isObject(value.moved) ? value.moved : {}).slice(0, 5000)) {
    if (PAGE_PATH.test(from) && PAGE_PATH.test(String(to || "")) && from !== to && !byPath.has(from)) moved.set(from, to);
  }
  // The kept addresses of pages their owner turned off, each to the event's line on the events page (`/events/#line`):
  // a texted link, a bookmark or an old menu link still lands on the event.
  const off = new Map();
  for (const [from, to] of Object.entries(isObject(value.withoutPage) ? value.withoutPage : {}).slice(0, 5000)) {
    if (PAGE_PATH.test(from) && OFF_TARGET.test(String(to || "")) && !byPath.has(from)) off.set(from, String(to));
  }
  return { enabled: true, page, siteName: line(value.organizer?.name, 200), currency: /^[A-Z]{3}$/.test(String(value.currency || "")) ? value.currency : "USD",
    events, series, parts, seating, byPath, byLink, moved, off };
}

// What an address asks for: an event's page, a series' page, one of their calendar files, a redirect to the address
// with its slash, a page's old address (moved: where it is now), or null (not an event page: the website answers it,
// so the address of an event that was removed is the website's own "not found").
export function eventPageRoute(pathname, pages) {
  // A website whose every event is a line still answers their kept addresses (pages.off).
  if (!pages?.enabled || (!pages.byPath?.size && !pages.moved?.size && !pages.off?.size)) return null;
  let path;
  try { path = decodeURI(String(pathname || "")); } catch { path = String(pathname || ""); }
  const exact = pages.byPath?.get(path);
  if (exact) return { ...exact, path };
  if (!path.endsWith("/") && pages.byPath?.has(`${path}/`)) return { redirect: `${path}/` };
  const calendar = path.endsWith("/event.ics") ? path.slice(0, -"event.ics".length) : "";
  if (calendar) {
    const found = pages.byPath?.get(calendar);
    if (found) return { ...found, path: calendar, calendar: true };
  }
  // A page turned off: for now (temporary), to where the website lists it. It has no calendar file.
  if (calendar && offTo(calendar, pages)) return null;
  const off = !calendar && (offTo(path, pages) || (!path.endsWith("/") && offTo(`${path}/`, pages)));
  if (off) return { moved: off, temporary: true, path };
  const moved = movedTo(path, pages) || (!path.endsWith("/") && movedTo(`${path}/`, pages));
  if (moved) return { moved, path };
  const movedCalendar = calendar && movedTo(calendar, pages);
  if (movedCalendar) return { moved: `${movedCalendar}event.ics`, path };
  return null;
}

// Where an old address's page is now: the address itself moved, or it was under a series' address that moved (a date's
// page, by its day). Only to a page the website serves.
function movedTo(path, pages) {
  if (!pages.moved?.size) return "";
  const exact = pages.moved.get(path);
  if (exact && pages.byPath?.has(exact)) return exact;
  let best = "";
  for (const from of pages.moved.keys()) if (path.startsWith(from) && from.length > best.length && path !== from) best = from;
  if (!best) return "";
  const target = `${pages.moved.get(best)}${path.slice(best.length)}`;
  return pages.byPath?.has(target) ? target : "";
}

// Where a page turned off sends an address: its own, or (a repeating event turned off) a date's address under it, by its
// day as eventPageAddresses gives it. Nothing else under it.
function offTo(path, pages) {
  if (!pages.off?.size) return "";
  const exact = pages.off.get(path);
  if (exact) return exact;
  let best = "";
  for (const from of pages.off.keys()) if (path.startsWith(from) && from.length > best.length && path !== from) best = from;
  return best && /^\d{4}-\d{2}-\d{2}(?:-\d{4})?\/?$/.test(path.slice(best.length)) ? pages.off.get(best) : "";
}

/* ------------------------------------------------------------------ *
 * Words
 * ------------------------------------------------------------------ */

const WORDS = {
  en: { tickets: "Get tickets", closes: "Replies close {date}", members: "Members: sign in to reply", memberParts: "Members see more when signed in",
    calendar: "Add to calendar", map: "Map", cancelled: "This event has been cancelled.", cancelledDate: "This date has been cancelled.",
    moved: "Moved from {date}.", moreN: "{n} more dates", next: "Next dates", more: "See all events", repeats: "Repeats", all: "All events",
    times: "Schedule", seating: "Seating chart", rules: "Please note", downloads: "Files", upcoming: "Coming up", none: "No more dates are scheduled.",
    agree: "You agree to this when you reply.", chooseOne: "Choose one" },
  tr: { tickets: "Bilet alın", closes: "Yanıtlar {date} tarihinde kapanır", members: "Üyeler: yanıt vermek için giriş yapın", memberParts: "Üyeler giriş yaptığında daha fazlasını görür",
    calendar: "Takvime ekle", map: "Harita", cancelled: "Bu etkinlik iptal edildi.", cancelledDate: "Bu tarih iptal edildi.",
    moved: "{date} tarihinden taşındı.", moreN: "{n} tarih daha", next: "Sonraki tarihler", more: "Tüm etkinlikleri görün", repeats: "Tekrarlanır", all: "Tüm etkinlikler",
    times: "Program", seating: "Oturma planı", rules: "Lütfen dikkat", downloads: "Dosyalar", upcoming: "Yaklaşanlar", none: "Planlanmış başka tarih yok.",
    agree: "Yanıt verdiğinizde bunu kabul edersiniz.", chooseOne: "Birini seçin" },
  de: { tickets: "Tickets holen", closes: "Anmeldeschluss {date}", members: "Mitglieder: zum Antworten anmelden", memberParts: "Angemeldete Mitglieder sehen mehr",
    calendar: "Zum Kalender hinzufügen", map: "Karte", cancelled: "Diese Veranstaltung wurde abgesagt.", cancelledDate: "Dieser Termin wurde abgesagt.",
    moved: "Verschoben vom {date}.", moreN: "{n} weitere Termine", next: "Nächste Termine", more: "Alle Veranstaltungen ansehen", repeats: "Wiederholt sich", all: "Alle Veranstaltungen",
    times: "Ablauf", seating: "Sitzplan", rules: "Bitte beachten", downloads: "Dateien", upcoming: "Demnächst", none: "Keine weiteren Termine geplant.",
    agree: "Mit Ihrer Antwort stimmen Sie dem zu.", chooseOne: "Eines zur Wahl" },
  es: { tickets: "Conseguir entradas", closes: "Las respuestas cierran el {date}", members: "Socios: inicia sesión para responder", memberParts: "Los socios ven más al iniciar sesión",
    calendar: "Añadir al calendario", map: "Mapa", cancelled: "Este evento se ha cancelado.", cancelledDate: "Esta fecha se ha cancelado.",
    moved: "Se movió del {date}.", moreN: "{n} fechas más", next: "Próximas fechas", more: "Ver todos los eventos", repeats: "Se repite", all: "Todos los eventos",
    times: "Programa", seating: "Plano de asientos", rules: "Ten en cuenta", downloads: "Archivos", upcoming: "Próximamente", none: "No hay más fechas programadas.",
    agree: "Al responder aceptas esto.", chooseOne: "Elige uno" },
  fr: { tickets: "Obtenir des billets", closes: "Réponses jusqu'au {date}", members: "Membres : connectez-vous pour répondre", memberParts: "Les membres connectés en voient plus",
    calendar: "Ajouter à l'agenda", map: "Plan", cancelled: "Cet événement est annulé.", cancelledDate: "Cette date est annulée.",
    moved: "Déplacé du {date}.", moreN: "{n} autres dates", next: "Prochaines dates", more: "Voir tous les événements", repeats: "Se répète", all: "Tous les événements",
    times: "Programme", seating: "Plan de salle", rules: "À noter", downloads: "Fichiers", upcoming: "À venir", none: "Aucune autre date n'est prévue.",
    agree: "En répondant, vous l'acceptez.", chooseOne: "Au choix" }
};
export const eventPageWords = (language) => WORDS[String(language || "en").split("-")[0].toLowerCase()] || WORDS.en;

// Plain spaces: some ICU builds put a narrow no-break space before AM and PM, which reads the same and tests differently.
const plain = (text) => String(text).replace(/[\u202f\u00a0]/g, " ");
const format = (language, options, instant) => {
  try { return plain(new Intl.DateTimeFormat(language, options).format(new Date(instant))); } catch { return plain(new Intl.DateTimeFormat("en", options).format(new Date(instant))); }
};

// "Monday, December 14, 2026" and "6:00 PM – 9:00 PM CST", in the event's own zone; an all-day event is its day.
export function eventWhen(event, language = "en") {
  const zone = event.allDay ? "UTC" : event.timeZone || "UTC";
  const day = { timeZone: zone, weekday: "long", year: "numeric", month: "long", day: "numeric" };
  const clock = { timeZone: zone, hour: "numeric", minute: "2-digit" };
  const start = Date.parse(event.startAt), end = event.endAt ? Date.parse(event.endAt) : null;
  let date = format(language, day, start), time = "";
  if (!event.allDay) {
    const zoneName = (instant) => format(language, { ...clock, timeZoneName: "short" }, instant);
    time = end && end - start < 24 * 3600 * 1000 ? `${format(language, clock, start)} – ${zoneName(end)}` : zoneName(start);
  }
  // An all-day event's end is its last day (the platform stores the day itself; the calendar file adds one for DTEND).
  if (end && (event.allDay || end - start >= 24 * 3600 * 1000) && end >= start) {
    if (format(language, day, end) !== date) date = `${date} – ${format(language, day, end)}`;
  }
  return { date, time };
}
const shortDay = (event, language) => format(language, { timeZone: event.allDay ? "UTC" : event.timeZone || "UTC", weekday: "short", month: "short", day: "numeric", ...(event.allDay ? {} : { hour: "numeric", minute: "2-digit" }) }, event.startAt);
// An event's name with its day and time, as its link shows it when it is texted: a message shows the name and the
// picture and nothing else, so the day goes with the name and nobody has to draw it into a picture.
export function eventLinkTitle(event, language = "en") {
  const day = (instant) => format(language, { timeZone: event.allDay ? "UTC" : event.timeZone || "UTC", weekday: "short", month: "short", day: "numeric" }, instant);
  const start = Date.parse(event.startAt), end = event.endAt ? Date.parse(event.endAt) : start;
  const days = (event.allDay ? end > start : end - start >= 24 * 3600 * 1000) && day(end) !== day(start);
  return `${event.title} · ${days ? `${day(start)} – ${day(end)}` : shortDay(event, language)}`;
}
const clockWords = (time, language) => format(language, { timeZone: "UTC", hour: "numeric", minute: "2-digit" }, Date.UTC(2000, 0, 1, Number(time.slice(0, 2)), Number(time.slice(3, 5))));
const money = (cents, currency, language) => {
  try { return plain(new Intl.NumberFormat(language, { style: "currency", currency }).format(cents / 100)); } catch { return (cents / 100).toFixed(2); }
};

/* ------------------------------------------------------------------ *
 * The map
 * ------------------------------------------------------------------ */

// Google's own embedded map of an event's place, which needs no key and no script, from the Map link the copy carries
// (src/collections/event-places.js): "" for an event whose owner turned no map on. The embed takes no place ID, but a
// place ID of the usual kind holds the number the same place has on Google Maps (cid), so the exact place the owner
// picked is the one shown ("Roosevelt Library" alone shows every library of that name). Any other ID: the words.
export function mapEmbed(mapUrl) {
  if (!MAP.test(String(mapUrl || ""))) return "";
  const link = new URL(mapUrl).searchParams;
  const number = placeNumber(link.get("query_place_id"));
  return `https://maps.google.com/maps?q=${encodeURIComponent(link.get("query") || "")}${number ? `&cid=${number}` : ""}&z=15&output=embed`;
}
function placeNumber(id) {
  if (!/^ChIJ[A-Za-z0-9_-]{23}$/.test(String(id || ""))) return "";
  try {
    const bytes = Uint8Array.from(atob(`${id.replace(/-/g, "+").replace(/_/g, "/")}=`), (char) => char.charCodeAt(0));
    if (bytes.length !== 20 || bytes[2] !== 9 || bytes[11] !== 17) return "";
    return String(new DataView(bytes.buffer).getBigUint64(12, true));
  } catch { return ""; }
}
const mapMarkup = (event, words) => {
  const src = mapEmbed(event.mapUrl);
  return src ? `<div class="ww-event-map-box"><iframe data-ww-map src="${escape(src)}" title="${escape(`${words.map}: ${event.location || event.title}`)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>` : "";
};

/* ------------------------------------------------------------------ *
 * The page
 * ------------------------------------------------------------------ */

// The filled button and the coloured band use the website's primary colour only when it also names the colour that
// reads on it (--color-on-primary): each of --ww-fill-bg and --ww-fill-fg names both, so a website that lacks either
// leaves both unset (an older or copied website's own CSS) and gets the outlined button and the dark band instead.
const STYLE = `<style>.ww-event{--ww-fill-bg:color-mix(in srgb,var(--color-primary) 100%,var(--color-on-primary) 0%);--ww-fill-fg:color-mix(in srgb,var(--color-on-primary) 100%,var(--color-primary) 0%);--ww-pill:999px;--ww-r:var(--radius,.4rem);--ww-br:var(--radius,.4rem);--ww-line:var(--color-line,color-mix(in srgb,currentColor 24%,transparent));--ww-tint:color-mix(in srgb,currentColor 6%,transparent);--ww-quiet:var(--color-muted,inherit);--ww-mark:var(--color-accent,var(--color-primary,currentColor));display:block;line-height:1.6;padding:0 0 clamp(2.5rem,6vw,5rem);text-align:left}
body[class*="button-shape-square"] .ww-event,body[class*="button-shape-square"] .ww-dated{--ww-r:0;--ww-br:0;--ww-pill:0}
body[class*="button-shape-pill"] .ww-event,body[class*="button-shape-pill"] .ww-dated{--ww-br:999px}
.ww-event-hero{position:relative;isolation:isolate;display:flex;flex-direction:column;justify-content:flex-end;box-sizing:border-box;min-height:clamp(13rem,26vw,20rem);padding:clamp(2.25rem,5vw,4rem) max(1rem,calc((100% - 66rem)/2)) clamp(1.75rem,4vw,3rem);background:var(--color-surface,var(--ww-tint));border-bottom:1px solid var(--ww-line)}
.ww-event-hero.has-picture{display:grid;grid-template-columns:minmax(0,1fr);align-content:end;justify-items:start}
body.ww-header-overlay .ww-event-hero{padding-top:clamp(9rem,16vw,11.5rem)}
body.ww-header-overlay .ww-event-hero{min-height:clamp(18rem,34vw,26rem);color:var(--ww-fill-fg,#fff);background:var(--ww-fill-bg,#1d1c1a);border-bottom:0}
body.ww-header-overlay .ww-event-hero a{color:inherit}
.ww-event-picture{position:absolute;inset:0;z-index:-1;margin:0;overflow:hidden}
.ww-event-picture img{display:block;width:100%;height:100%;object-fit:cover;border-radius:0}
.ww-event-picture::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.5) 0,rgba(0,0,0,.3) 28%,rgba(0,0,0,.55) 58%,rgba(0,0,0,.84) 100%)}
.ww-event-hero .ww-event-picture{position:static;inset:auto;z-index:auto;order:-1;overflow:visible;margin:0 0 1.25rem;max-width:100%}
.ww-event-hero .ww-event-picture img{width:auto;max-width:100%;height:auto;max-height:min(28rem,60vh);object-fit:contain;border-radius:var(--ww-r)}
.ww-event-hero .ww-event-picture::after{content:none;background:none}
@media (min-width:48rem){.ww-event-hero.has-picture{grid-template-columns:minmax(0,1fr) minmax(0,auto);column-gap:clamp(1.5rem,4vw,3.5rem);align-content:center}.ww-event-hero.has-picture>*{grid-column:1}.ww-event-hero.has-picture>.ww-event-picture{grid-column:2;grid-row:1/span 3;align-self:center;justify-self:end;margin:0;max-width:min(30rem,42vw)}}
.ww-event .ww-event-hero h1{margin:0 0 1rem;max-width:20ch;font-size:clamp(2.1rem,1.2rem + 4.6vw,4.25rem);line-height:1.04;color:inherit;text-wrap:balance;overflow-wrap:anywhere}
.ww-event-facts{margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;align-items:center;gap:.6rem 1.75rem;font-size:1.05rem}
.ww-event-facts li{margin:0}.ww-event-when{font-size:clamp(1.1rem,1rem + .5vw,1.35rem);font-weight:700;line-height:1.35}.ww-event-when span{font-weight:400}
.ww-event-repeats{padding:.2rem .85rem;border:1px solid currentColor;border-radius:var(--ww-pill);font-size:.92rem}
.ww-event-map,.ww-event-actions a,.ww-event-next a,.ww-event-back a,.ww-event-files a{display:inline-flex;align-items:center;min-height:44px}
.ww-event a{color:inherit}.ww-event-map,.ww-event-next li>time a,.ww-event-next li>a,.ww-event-next>p a,.ww-event-back a,.ww-event-members a,.ww-event-text a,.ww-event-description a,.ww-event-part p a,.ww-event-closes a{text-decoration:underline;text-decoration-thickness:2px;text-decoration-color:var(--ww-mark);text-underline-offset:.22em}
.ww-event-map{margin-left:.5rem}
.ww-event-map-box{box-sizing:border-box;height:clamp(280px,42vw,420px);margin:clamp(1.75rem,4vw,2.75rem) 0;border-radius:var(--ww-r);overflow:hidden}.ww-event-map-box iframe{display:block;width:100%;height:100%;border:0}
.ww-event-note{display:inline-block;align-self:flex-start;margin:1.1rem 0 0;padding:.4rem 1rem;border-radius:var(--ww-pill);background:#fff;color:#1d1c1a;font-weight:700;font-size:.95rem}
.ww-event-wrap{box-sizing:border-box;max-width:68rem;margin:0 auto;padding:0 1rem}
.ww-event-actions{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem;margin:0;padding:1.25rem 0;list-style:none;border-bottom:1px solid var(--ww-line)}
.ww-event-actions li{margin:0}
.ww-event-tickets a,.ww-event-button,.ww-dated-tickets a{justify-content:center;padding:.55rem 1.5rem;border:2px solid var(--ww-fill-bg,currentColor);border-radius:var(--ww-br);background:var(--ww-fill-bg,transparent);color:var(--ww-fill-fg,inherit);font-weight:700;text-decoration:none;transition:transform .15s ease}
.ww-event-tickets a:hover,.ww-event-button:hover,.ww-dated-tickets a:hover{transform:translateY(-1px)}
.ww-event-tickets a:focus-visible,.ww-event-button:focus-visible,.ww-dated-tickets a:focus-visible,.ww-event-actions a:focus-visible,.ww-event-next a:focus-visible,.ww-event-files a:focus-visible,.ww-event-map:focus-visible{outline:3px solid currentColor;outline-offset:3px}
.ww-event-actions li:not(.ww-event-tickets):not(.ww-event-closes) a{padding:.5rem 1.2rem;color:inherit;border:1px solid var(--ww-line);border-radius:var(--ww-br);text-decoration:none;font-weight:600}
.ww-event-actions li:not(.ww-event-tickets):not(.ww-event-closes) a:hover{border-color:currentColor}
.ww-event-closes{font-size:.95rem;color:var(--ww-quiet)}
.ww-event-description{max-width:44rem;margin:clamp(2rem,4vw,3rem) 0;font-size:clamp(1.1rem,1.02rem + .35vw,1.3rem);line-height:1.65}.ww-event-description p{margin:0 0 1em}.ww-event-description p:last-child{margin-bottom:0}
.ww-event-part,.ww-event-next{display:grid;grid-template-columns:minmax(0,1fr);column-gap:clamp(2rem,5vw,4rem);margin:0;padding:clamp(1.75rem,4vw,2.75rem) 0;border-top:1px solid var(--ww-line)}
.ww-event-description+.ww-event-part,.ww-event-description+.ww-event-next{border-top:1px solid var(--ww-line)}
.ww-event h2{margin:0 0 1rem;font-size:clamp(1.3rem,1.1rem + .8vw,1.65rem);line-height:1.15;color:inherit}
.ww-event-part>h2,.ww-event-next>h2{align-self:start}
.ww-event h3{margin:0 0 .35rem;font-size:1.1rem;line-height:1.3;color:inherit}
.ww-event-part>h3,.ww-event-part>.ww-event-block-image{margin-top:0}
.ww-event-part>p.ww-event-summary{margin:-.25rem 0 1.25rem;color:var(--ww-quiet);font-size:1.02rem}
.ww-event-part>:not(h2),.ww-event-next>:not(h2){min-width:0}
.ww-event-part>h3,.ww-event-part>p,.ww-event-part>ul,.ww-event-part>div,.ww-event-part>figure,.ww-event-part>hr,.ww-event-part>h4{max-width:44rem}
.ww-event-part>h3:not(:first-of-type){margin-top:1.75rem}
.ww-event-part>h3,.ww-event-times+h3{font-size:.82rem;letter-spacing:.14em;text-transform:uppercase;font-weight:700}
.ww-event-part>p{margin:0 0 1rem}
@media(min-width:56rem){.ww-event-part,.ww-event-next{grid-template-columns:13rem minmax(0,1fr)}.ww-event-part>:not(h2),.ww-event-next>:not(h2){grid-column:2}.ww-event-part>h2,.ww-event-next>h2{grid-column:1;grid-row:1}}
.ww-event-items,.ww-event-times,.ww-event-people,.ww-event-gallery,.ww-event-rules,.ww-event-files,.ww-event-next ul{margin:0 0 1rem;padding:0;list-style:none}
.ww-event-choose-one{margin:.25rem 0 .5rem;font-size:.85rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--ww-quiet)}
.ww-event-items li{position:relative;display:grid;grid-template-columns:auto 1fr auto;column-gap:.6rem;align-items:baseline;padding:.8rem 0;border-bottom:1px solid var(--ww-line)}
.ww-event-items li:last-child{border-bottom:0}
.ww-event-item-name{grid-column:1;font-size:1.12rem;font-weight:700;line-height:1.3}
.ww-event-item-lead{grid-column:2;align-self:end;height:.55em;border-bottom:2px dotted color-mix(in srgb,currentColor 40%,transparent)}
.ww-event-item-price{grid-column:3;font-size:1.12rem;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.ww-event-item-detail{grid-column:1/-1;margin-top:.15rem;color:var(--ww-quiet)}
.ww-event-item-tags{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:.35rem;margin-top:.45rem}
.ww-event-item-tags span{padding:.05rem .6rem;border:1px solid var(--ww-line);border-radius:var(--ww-pill);font-size:.8rem;letter-spacing:.03em}
.ww-event-times{position:relative;margin-left:.45rem;border-left:2px solid var(--ww-line)}
.ww-event-times li{position:relative;display:grid;grid-template-columns:7.5rem minmax(0,1fr);gap:0 1rem;padding:.55rem 0 .55rem 1.5rem}
.ww-event-times li::before{content:"";position:absolute;left:-.42rem;top:1.05rem;width:.7rem;height:.7rem;border-radius:50%;background:var(--color-canvas,Canvas);border:2px solid var(--ww-mark)}
.ww-event-times time{font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}.ww-event-to{display:block;font-size:.88rem;color:var(--ww-quiet)}.ww-event-to time{font-weight:400}
.ww-event-time-text{font-size:1.08rem}
.ww-event-people{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr));gap:1rem}
.ww-event-people li{display:grid;grid-template-columns:minmax(0,1fr);gap:0 1rem;align-content:start;padding:1rem;border:1px solid var(--ww-line);border-radius:var(--ww-r);background:var(--color-surface,transparent)}
.ww-event-people li.has-picture{grid-template-columns:5.5rem minmax(0,1fr)}.ww-event-people li.has-picture>img{grid-row:1/span 3}
.ww-event-people img{display:block;width:100%;aspect-ratio:1;object-fit:cover;border-radius:var(--ww-r)}
.ww-event-people h3{margin:.1rem 0 0;font-size:1.15rem}.ww-event-person-role{margin:0;color:var(--ww-quiet);font-size:.95rem}.ww-event-person-detail{margin:.5rem 0 0;font-size:.97rem;grid-column:1/-1}.ww-event-people li.has-picture .ww-event-person-detail{grid-column:2}
.ww-event-person-detail p{margin:0 0 .5em}.ww-event-person-detail p:last-child{margin:0}
.ww-event-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,11rem),1fr));gap:.75rem}.ww-event-gallery img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--ww-r)}
.ww-event figure{margin:0}.ww-event figcaption{margin-top:.4rem;font-size:.9rem;color:var(--ww-quiet)}.ww-event-block-image img{display:block;max-width:100%;height:auto;border-radius:var(--ww-r)}
.ww-event-rules li{margin:0 0 .6rem;padding:.2rem 0 .2rem 1.1rem;border-left:3px solid var(--ww-mark)}
.ww-event-rule-agree{display:block;margin-top:.1rem;font-size:.85rem;font-weight:600;letter-spacing:.02em;color:var(--ww-quiet)}
.ww-event-place{max-width:26rem;margin-bottom:1rem;padding:1.1rem 1.25rem;border:1px solid var(--ww-line);border-radius:var(--ww-r);background:var(--color-surface,transparent)}.ww-event-place p{margin:0}
.ww-event-place p>.ww-event-map{margin:.6rem 0 0;padding:.4rem 1.1rem;border:1px solid var(--ww-line);border-radius:var(--ww-br);color:inherit;text-decoration:none;font-weight:600}
.ww-event-seating{max-width:44rem;padding:1rem;border:1px solid var(--ww-line);border-radius:var(--ww-r);background:var(--color-surface,transparent)}
.ww-event-seating-floor{margin:.75rem 0 .25rem;font-weight:600}.ww-event-seating-floor:first-child{margin-top:0}
.ww-event-seating svg{display:block;width:100%;height:auto;max-height:22rem;color:inherit}.ww-event-seating .ww-seat{fill:none;stroke:currentColor;stroke-width:1.5}
.ww-event-seating .ww-seat-table{fill:color-mix(in srgb,var(--ww-mark) 16%,transparent);stroke:currentColor;stroke-width:1.5}.ww-event-seating text{fill:currentColor;font:600 11px system-ui,sans-serif;text-anchor:middle;dominant-baseline:central}
.ww-event-seating .ww-seat-stage{fill:color-mix(in srgb,var(--ww-mark) 24%,transparent);stroke:currentColor}.ww-event-seating figcaption{margin-top:.75rem;text-align:center}
.ww-event-files a{gap:.75rem;padding:.4rem 1.1rem;color:inherit;border:1px solid var(--ww-line);border-radius:var(--ww-br);font-weight:600;text-decoration:none}.ww-event-files a::after{content:"\\2193" / "";font-weight:400}.ww-event-files a:hover{border-color:currentColor}
.ww-event-next ul{border-top:0}.ww-event-next li{display:flex;flex-wrap:wrap;align-items:center;gap:.1rem 1.25rem;padding:.35rem 0;border-bottom:1px solid var(--ww-line)}
.ww-event-next li>img{width:4rem;height:3rem;object-fit:cover;border-radius:var(--ww-r);flex:none}
.ww-event-next li>time{flex:0 1 14rem;font-weight:700;font-size:1.08rem}.ww-event-next li>span{color:var(--ww-quiet);flex:1 1 auto}
.ww-event-all-dates{margin:.75rem 0 0}.ww-event-all-dates>summary{display:inline-flex;align-items:center;gap:.5rem;min-height:44px;cursor:pointer;list-style:none;font-weight:700;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:.2em}.ww-event-all-dates>summary::-webkit-details-marker{display:none}.ww-event-all-dates>summary::after{content:"+";text-decoration:none;font-size:1.25em;line-height:1}.ww-event-all-dates[open]>summary::after{content:"\\2212"}.ww-event-all-dates>summary:focus-visible{outline:3px solid currentColor;outline-offset:3px}.ww-event-all-dates>ul{margin:.25rem 0 0}.ww-event-next li>a{font-weight:600}.ww-event-next .ww-event-next-cancelled{text-decoration:line-through}.ww-event-next>p{margin:.5rem 0 0}
.ww-event-members{margin:0;padding:1.25rem 0;border-top:1px solid var(--ww-line)}.ww-event-members a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
.ww-event-back{margin:0;padding-top:1.5rem;border-top:1px solid var(--ww-line)}.ww-event-back a::before{content:"\\2190" / "";margin-right:.5rem}
.ww-event-part hr{border:0;border-top:1px solid var(--ww-line);margin:1.5rem 0}
@media(prefers-reduced-motion:reduce){.ww-event-tickets a,.ww-event-button,.ww-dated-tickets a{transition:none}.ww-event-tickets a:hover,.ww-event-button:hover,.ww-dated-tickets a:hover{transform:none}}
@media(max-width:560px){.ww-event-times li{grid-template-columns:6.25rem minmax(0,1fr);gap:0 .75rem}.ww-event-actions{flex-direction:column;align-items:stretch}.ww-event-actions li a{display:flex;justify-content:center}.ww-event-closes{text-align:center}.ww-event-facts{gap:.4rem 1rem}}</style>`;

// The owner's description: plain words as they wrote them, paragraphs kept.
const paragraphs = (text) => String(text || "").replace(/\r\n?/g, "\n").split(/\n{2,}/).map((part) => part.trim()).filter(Boolean)
  .map((part) => `<p>${escape(part).replace(/\n/g, "<br>")}</p>`).join("");

const pictureMarkup = (picture, className = "") => `<figure${className ? ` class="${className}"` : ""}><img src="${escape(picture.src)}" alt="${escape(picture.alt)}" loading="lazy" decoding="async">${picture.caption ? `<figcaption>${escape(picture.caption)}</figcaption>` : ""}</figure>`;

function seatingSvg(map, label) {
  const R = 9;
  const shapes = [];
  if (map.stage) shapes.push(`<rect class="ww-seat-stage" x="${map.stage.x}" y="${map.stage.y}" width="${map.stage.w}" height="${map.stage.h}" rx="6"/><text x="${map.stage.x + map.stage.w / 2}" y="${map.stage.y + map.stage.h / 2}">${escape(map.stage.label)}</text>`);
  for (const section of map.sections) {
    for (const table of section.tables) {
      shapes.push(`<circle class="ww-seat-table" cx="${table.x}" cy="${table.y}" r="${table.r}"/>${table.label ? `<text x="${table.x}" y="${table.y}">${escape(table.label)}</text>` : ""}`);
      for (const [x, y] of table.seats) shapes.push(`<circle class="ww-seat" cx="${x}" cy="${y}" r="${R}"/>`);
    }
    for (const row of section.rows) {
      if (row.seats[0] && row.label) shapes.push(`<text x="${row.seats[0][0] - R - 9}" y="${row.seats[0][1]}">${escape(row.label)}</text>`);
      for (const [x, y] of row.seats) shapes.push(`<circle class="ww-seat" cx="${x}" cy="${y}" r="${R}"/>`);
    }
  }
  // The drawing is cropped to what it holds (a map's canvas is often far larger than its seats), with a margin.
  const spots = [];
  if (map.stage) spots.push([map.stage.x, map.stage.y], [map.stage.x + map.stage.w, map.stage.y + map.stage.h]);
  for (const section of map.sections) {
    for (const table of section.tables) { spots.push([table.x - table.r, table.y - table.r], [table.x + table.r, table.y + table.r]); for (const [x, y] of table.seats) spots.push([x - R, y - R], [x + R, y + R]); }
    for (const row of section.rows) for (const [x, y] of row.seats) spots.push([x - R - (row.label ? 26 : 0), y - R], [x + R, y + R]);
  }
  const pad = 14;
  const left = spots.length ? Math.max(0, Math.min(...spots.map(([x]) => x)) - pad) : 0, top = spots.length ? Math.max(0, Math.min(...spots.map(([, y]) => y)) - pad) : 0;
  const right = spots.length ? Math.min(map.width, Math.max(...spots.map(([x]) => x)) + pad) : map.width, bottom = spots.length ? Math.min(map.height, Math.max(...spots.map(([, y]) => y)) + pad) : map.height;
  return `<svg viewBox="${left} ${top} ${right - left} ${bottom - top}" role="img" aria-label="${escape(label)}" focusable="false">${shapes.join("")}</svg>`;
}

// One part, drawn: its title as the section's heading, each block in its own markup. Policy lines that follow one
// another are one list. A course the owner marked choose_one is a group of which a guest has one ("Choose one").
function partMarkup(part, pages, { language, words, id }) {
  const out = [];
  let rules = [];
  const flushRules = () => {
    if (!rules.length) return;
    out.push(`<ul class="ww-event-rules">${rules.map((rule) => `<li>${escape(rule.text).replace(/\n/g, "<br>")}${rule.mustAccept ? `<span class="ww-event-rule-agree">${escape(words.agree)}</span>` : ""}</li>`).join("")}</ul>`);
    rules = [];
  };
  for (const block of part.blocks) {
    if (block.kind === "rule") { rules.push(block); continue; }
    flushRules();
    if (block.kind === "heading") out.push(`<h3>${escape(block.text)}</h3>`);
    else if (block.kind === "text") out.push(richText(block.text, { headings: ["h3", "h4"] }));
    else if (block.kind === "image") out.push(pictureMarkup(block, "ww-event-block-image"));
    else if (block.kind === "button") out.push(`<p><a class="ww-event-button" href="${escape(block.url)}">${escape(block.label || block.url)}</a></p>`);
    else if (block.kind === "link") out.push(`<p><a href="${escape(block.url)}">${escape(block.label || block.url)}</a></p>`);
    else if (block.kind === "divider") out.push("<hr>");
    else if (block.kind === "items") {
      const one = block.chooseOne ? `<p class="ww-event-choose-one">${escape(words.chooseOne)}</p>` : "";
      out.push(`${block.title ? `<h3>${escape(block.title)}</h3>` : ""}${one}<ul class="ww-event-items${block.chooseOne ? " ww-event-items-one" : ""}"${block.chooseOne ? ` role="list" aria-label="${escape(`${block.title ? `${block.title}: ` : ""}${words.chooseOne}`)}"` : ""}>`
        + block.rows.map((row) => `<li><span class="ww-event-item-name">${escape(row.name)}</span>${row.price !== undefined ? `<span class="ww-event-item-lead" aria-hidden="true"></span><span class="ww-event-item-price">${escape(money(row.price, pages.currency, language))}</span>` : ""}`
          + `${row.detail ? `<span class="ww-event-item-detail">${escape(row.detail)}</span>` : ""}${row.tags.length ? `<span class="ww-event-item-tags">${row.tags.map((tag) => `<span>${escape(tag.replace(/[_-]+/g, " "))}</span>`).join("")}</span>` : ""}</li>`).join("")
        + "</ul>");
    } else if (block.kind === "times") {
      out.push(`${block.title ? `<h3>${escape(block.title)}</h3>` : ""}<ul class="ww-event-times">`
        + block.rows.map((row) => `<li><span><time>${escape(clockWords(row.time, language))}</time>${row.end ? `<span class="ww-event-to"> – <time>${escape(clockWords(row.end, language))}</time></span>` : ""}</span><span class="ww-event-time-text">${escape(row.text)}</span></li>`).join("") + "</ul>");
    } else if (block.kind === "people") {
      out.push(`${block.title ? `<h3>${escape(block.title)}</h3>` : ""}<ul class="ww-event-people">`
        + block.rows.map((row) => `<li${row.picture ? ' class="has-picture"' : ""}>${row.picture ? `<img src="${escape(row.picture.src)}" alt="${escape(row.picture.alt || row.name)}" loading="lazy" decoding="async">` : ""}`
          + `<h3>${escape(row.name)}</h3>${row.role ? `<p class="ww-event-person-role">${escape(row.role)}</p>` : ""}${row.detail ? `<div class="ww-event-person-detail">${paragraphs(row.detail)}</div>` : ""}</li>`).join("") + "</ul>");
    } else if (block.kind === "gallery") {
      out.push(`${block.title ? `<h3>${escape(block.title)}</h3>` : ""}<ul class="ww-event-gallery">${block.pictures.map((picture) => `<li>${pictureMarkup(picture)}</li>`).join("")}</ul>`);
    } else if (block.kind === "file") {
      out.push(`<ul class="ww-event-files"><li><a href="${escape(block.url)}">${escape(block.label)}</a></li></ul>`);
    } else if (block.kind === "place") {
      out.push(`<div class="ww-event-place">${block.name ? `<p><strong>${escape(block.name)}</strong></p>` : ""}${block.address ? `<p>${escape(block.address)}</p>` : ""}`
        + `${block.mapUrl ? `<p><a class="ww-event-map" href="${escape(block.mapUrl)}" target="_blank" rel="noopener" aria-label="${escape(`${words.map}: ${block.name || block.address || part.title}`)}">${escape(words.map)}</a></p>` : ""}</div>`);
    } else if (block.kind === "seating") {
      const map = pages.seating[block.mapId];
      // A room on more than one floor is drawn floor by floor, each named above its own drawing.
      const drawing = map?.floors ? map.floors.map((floor) => `<p class="ww-event-seating-floor">${escape(floor.name)}</p>${seatingSvg(floor, `${words.seating}: ${map.name || part.title}, ${floor.name}`)}`).join("")
        : map ? seatingSvg(map, `${words.seating}: ${map.name || part.title}`) : "";
      if (map) out.push(`<figure class="ww-event-seating">${drawing}${block.note ? `<figcaption>${escape(block.note)}</figcaption>` : ""}</figure>`);
      else if (block.note) out.push(`<p>${escape(block.note)}</p>`);
    }
  }
  flushRules();
  if (!out.length) return "";
  return `<section class="ww-event-part ww-event-part-${escape(String(part.kind || "part").replace(/[^a-z0-9_-]/gi, ""))}" aria-labelledby="${id}"><h2 id="${id}">${escape(part.title)}</h2>`
    + `${part.summary ? `<p class="ww-event-summary">${escape(part.summary)}</p>` : ""}${out.join("")}</section>`;
}
// An event's pieces (its menu, schedule, house rules …) drawn by themselves, for a page that says the rest of the event in
// its own way (a guest's invitation, src/invitations/event-details.js). parts: as stored, { kind, title, summary, blocks }.
export function partsMarkup(parts, { language = "en", currency = "USD", id = "ww-event-part" } = {}) {
  const words = eventPageWords(language), pages = { currency, seating: {} };
  return (Array.isArray(parts) ? parts : []).filter(isObject).map((part) => ({ kind: line(part.kind, 40), title: line(part.title, 200), summary: line(part.summary, 500), blocks: cleanBlocks(part.blocks) }))
    .map((part, index) => partMarkup(part, pages, { language, words, id: `${id}-${index + 1}` })).join("");
}

const datesOf = (pages, seriesId) => pages.events.filter((event) => event.seriesId === seriesId);

// The way to reply: the event's tickets link under the owner's word for it, its deadline, and for an event whose kinds
// are for members only, the sign-in link. Only while the event is still to come and not cancelled.
function actions(event, { words, language, calendar, now }) {
  const out = [];
  const tickets = event.tickets;
  if (tickets && event.status !== "cancelled" && stillOn(event, now)) {
    if (tickets.membersOnly) out.push(`<li class="ww-event-tickets"><a href="/_account/" data-ww-event-members>${escape(words.members)}</a></li>`);
    else if (tickets.url) out.push(`<li class="ww-event-tickets"><a href="${escape(tickets.url)}" data-ww-event-tickets>${escape(tickets.label || words.tickets)}</a></li>`);
    if ((tickets.url || tickets.membersOnly) && tickets.closesAt && Date.parse(tickets.closesAt) > now) {
      const date = format(language, { timeZone: event.timeZone || "UTC", weekday: "short", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }, tickets.closesAt);
      out.push(`<li class="ww-event-closes">${escape(words.closes.replace("{date}", date))}</li>`);
    }
  }
  if (calendar) out.push(`<li><a href="${escape(calendar)}" data-ww-event-calendar-file>${escape(words.calendar)}</a></li>`);
  return out.length ? `<ul class="ww-event-actions">${out.join("")}</ul>` : "";
}

// The JSON-LD for one date: what search engines show for the event itself. Offers only when the copy says the prices
// are public (tickets.offers holds only kinds anyone may buy). No availability: the copy does not know what is sold out.
function eventSchema(event, pages, { origin, path, description }) {
  const absolute = (value) => (value ? new URL(value, `${origin}/`).href : undefined);
  const moved = event.seriesStart && event.startAt && Date.parse(event.seriesStart) !== Date.parse(event.startAt);
  const schema = {
    "@context": "https://schema.org", "@type": "Event", name: event.title,
    startDate: event.allDay ? event.startAt.slice(0, 10) : event.startAt,
    ...(event.endAt ? { endDate: event.allDay ? event.endAt.slice(0, 10) : event.endAt } : {}),
    eventStatus: `https://schema.org/${event.status === "cancelled" ? "EventCancelled" : moved ? "EventRescheduled" : "EventScheduled"}`,
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    url: absolute(path),
    ...(event.location ? { location: { "@type": "Place", name: event.location, address: event.location } } : {}),
    ...(event.imageUrl ? { image: [absolute(event.imageUrl)] } : {}),
    ...(description ? { description } : {}),
    ...(pages.siteName ? { organizer: { "@type": "Organization", name: pages.siteName, url: `${origin}/` } } : {})
  };
  const offers = event.tickets && !event.tickets.membersOnly && event.tickets.url ? event.tickets.offers : [];
  if (offers.length) {
    schema.offers = offers.map((offer) => ({ "@type": "Offer", ...(offer.name ? { name: offer.name } : {}), price: (offer.price / 100).toFixed(2), priceCurrency: pages.currency,
      url: absolute(event.tickets.url), ...(event.tickets.closesAt ? { validThrough: event.tickets.closesAt } : {}) }));
  }
  return schema;
}

const summaryOf = (text) => {
  const words = String(text || "").replace(/\s+/g, " ").trim();
  if (words.length <= 300) return words;
  const cut = words.slice(0, 297);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 200))}…`;
};

// What an event is, in a line: its own words, or its name, day and place.
const eventSummary = (event, on, language) => summaryOf(event.description) || [event.title, on ? eventWhen(on, language).date : "", event.location].filter(Boolean).join(" · ");

// The page for a date or a series: { head, body, title, summary, image, schema }. route: from eventPageRoute.
// look: one of the website's published looks (public/look-site.js parseLooks) to draw the page with; without one, or if
// drawing it fails (onLookFault is told), the standard page. marks(place): a field name for each place, previews only.
export function renderEventFragment(pages, route, { language = "en", now = Date.now(), origin = "", look = null, marks = null, onLookFault = null } = {}) {
  const words = eventPageWords(language);
  // In a preview only: each piece of the standard page names the field it comes from, so a click on it can open that
  // field. Without marks the page is the website's, byte for byte.
  const at = (place) => (marks ? ` data-ww-field="${escape(marks(place))}"` : "");
  const series = route.kind === "series" ? pages.series[route.id] : null;
  const event = route.kind === "event" ? pages.events.find((entry) => entry.id === route.id) : null;
  if (!series && !event) return null;
  const owner = series || pages.series[event.seriesId] || null;
  const dates = owner ? datesOf(pages, owner.id) : [];
  const coming = dates.filter((entry) => stillOn(entry, now) && entry.status !== "cancelled");
  // A series' page shows its next date's picture, place and words; with none to come, its last date's.
  const lead = event || coming[0] || dates[dates.length - 1] || null;
  if (!lead) return null;
  const title = series ? series.title || lead.title : event.title;
  const path = series ? series.path : event.path;
  // The facts under the title: when, how it repeats, where. Each is a place of its own in a look.
  const fact = {};
  const nextUp = series ? coming[0] : event;
  if (nextUp) {
    const { date, time } = eventWhen(nextUp, language);
    fact.when = `<time datetime="${escape(nextUp.startAt)}">${escape(date)}</time>${time ? `<br><span>${escape(time)}</span>` : ""}`;
  }
  if (owner?.sentence) fact.repeats = `<span>${escape(words.repeats)}:</span> ${escape(owner.sentence)}`;
  if (lead.location || lead.mapUrl) fact.where = `${escape(lead.location)}${lead.mapUrl ? `<a class="ww-event-map" href="${escape(lead.mapUrl)}" target="_blank" rel="noopener" aria-label="${escape(`${words.map}: ${lead.location || title}`)}" data-ww-event-map>${escape(words.map)}</a>` : ""}`;
  const facts = ["when", "repeats", "where"].filter((name) => fact[name]).map((name) => `<li class="ww-event-${name}"${at(name)}>${fact[name]}</li>`);
  let note = "";
  if (event?.status === "cancelled") note = owner ? words.cancelledDate : words.cancelled;
  else if (event?.seriesStart && Date.parse(event.seriesStart) !== Date.parse(event.startAt)) note = words.moved.replace("{date}", shortDay({ ...event, startAt: event.seriesStart }, language));
  const picture = lead.imageUrl ? `<figure class="ww-event-picture"><img src="${escape(lead.imageUrl)}" alt="" decoding="async" fetchpriority="high"></figure>` : "";
  const calendar = `${path}event.ics`;
  const reply = series ? (coming[0] ? actions(coming[0], { words, language, calendar, now }) : actions({ ...lead, tickets: null }, { words, language, calendar, now })) : actions(event, { words, language, calendar, now });
  // The next dates: on a series' page up to five, each with its own page and tickets; on a date's page, the dates after it.
  const after = series ? coming.slice(0, EVENT_PAGE_LIMITS.seriesDates)
    : owner ? coming.filter((entry) => entry.id !== event.id && Date.parse(entry.startAt) > Date.parse(event.startAt)).slice(0, EVENT_PAGE_LIMITS.nextDates) : [];
  // The picture most of the dates show is the usual one; a date showing another has its own.
  const pictures = new Map();
  for (const entry of dates) if (entry.imageUrl) pictures.set(entry.imageUrl, (pictures.get(entry.imageUrl) || 0) + 1);
  const usualPicture = [...pictures].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  const dateItem = (entry) => {
    const label = shortDay(entry, language);
    const link = entry.path ? `<a href="${escape(entry.path)}">${escape(label)}</a>` : escape(label);
    const named = entry.title !== (owner.title || title) ? ` <span>${escape(entry.title)}</span>` : "";
    // A date with a picture of its own (another performer, another dish) shows it beside its day.
    const own = entry.imageUrl && entry.imageUrl !== usualPicture ? `<img src="${escape(entry.imageUrl)}" alt="" loading="lazy" decoding="async">` : "";
    const tickets = entry.tickets?.url && !entry.tickets.membersOnly ? ` <a href="${escape(entry.tickets.url)}" aria-label="${escape(`${entry.tickets.label || words.tickets}: ${label}`)}">${escape(entry.tickets.label || words.tickets)}</a>` : "";
    return `<li>${own}<time datetime="${escape(entry.startAt)}">${link}</time>${named}${tickets}</li>`;
  };
  // A series with more dates than the five shown folds every one still to come under them, so a visitor can see them all
  // without a long list above the parts (events deep dive, Dec 16, walk E3): up to the calendar file's 60 in all.
  const folded = series ? coming.slice(after.length, EVENT_PAGE_LIMITS.calendarDates) : [];
  const allDates = folded.length ? `<details class="ww-event-all-dates"><summary>${escape(words.moreN.replace("{n}", String(folded.length)))}</summary><ul>${folded.map(dateItem).join("")}</ul></details>` : "";
  const nextDates = owner ? `<section class="ww-event-next" aria-labelledby="ww-event-next"><h2 id="ww-event-next">${escape(words.next)}</h2>`
    + (after.length ? `<ul>${after.map(dateItem).join("")}</ul>` : `<p>${escape(words.none)}</p>`)
    + allDates
    + `${!series && owner.path ? `<p><a href="${escape(owner.path)}">${escape(owner.title || title)}</a></p>` : ""}</section>` : "";
  // Each date carries what it shows, already resolved (a date's own menu in place of the usual one, a hidden slot gone).
  const partList = series ? series.parts : event.parts;
  const partPieces = partList.map((entry, index) => ({ slot: entry.slot, html: partMarkup(pages.parts[entry.part], pages, { language, words, id: `ww-event-part-${index + 1}` }) }));
  const partsMarkup = partPieces.map((piece) => (marks && piece.html ? piece.html.replace("<section ", `<section${at(`part:${piece.slot}`)} `) : piece.html)).join("");
  const memberNote = (series ? series.memberParts : event.memberParts) ? `<p class="ww-event-members"><a href="/_account/" data-ww-event-members>${escape(words.memberParts)}</a></p>` : "";
  const back = pages.page ? `<p class="ww-event-back"><a href="${escape(pages.page.path)}">${escape(pages.page.label || words.all)}</a></p>` : "";
  // A description told by the parts shown below it (the menu or schedule that was in its words) is drawn as the words
  // left over; with no parts on the page it is drawn whole.
  const shownWords = partList.length && typeof lead.told === "string" ? lead.told : lead.description;
  const description = shownWords ? `<div class="ww-event-description">${paragraphs(shownWords)}</div>` : "";
  const map = mapMarkup(lead, words);
  // The top of the page is one band: the picture behind the title, the day, the place and any note. The rest sits in a
  // column under it (the band is the page's own, so a website whose header lies over its pages still has a header to read).
  const marked = (html, place) => (marks && html ? html.replace(/^<([a-z0-9]+)/, `<$1${at(place)}`) : html);
  let body = `<article class="ww-event" data-ww-event-page="${escape(route.kind)}"><div class="ww-event-hero${picture ? " has-picture" : ""}">${marked(picture, "picture")}<h1${at("title")}>${escape(title)}</h1>`
    + (facts.length ? `<ul class="ww-event-facts">${facts.join("")}</ul>` : "")
    + (note ? `<p class="ww-event-note" role="note"${at("note")}>${escape(note)}</p>` : "")
    + `</div><div class="ww-event-wrap">` + marked(reply, "reply") + marked(description, "description") + marked(map, "where") + (series ? marked(nextDates, "next") : "") + partsMarkup + marked(memberNote, "members") + (series ? "" : marked(nextDates, "next")) + marked(back, "back") + "</div></article>";
  const summary = eventSummary({ ...lead, title }, nextUp, language);
  const listed = series ? coming.slice(0, EVENT_PAGE_LIMITS.seriesDates) : [event];
  const schemas = listed.map((entry) => eventSchema(entry, pages, { origin, path: entry.path || path, description: summaryOf(entry.description || lead.description) }));
  // The owner's crop of the picture, as a rule of the page's own: a website's pages take no style attributes.
  const crop = picture && lead.imageCrop ? `<style>.ww-event-picture img{object-position:${Math.max(0, Math.min(100, lead.imageCrop.x))}% ${Math.max(0, Math.min(100, lead.imageCrop.y))}%}</style>` : "";
  let head = STYLE + crop;
  if (look) {
    try {
      // The same pieces, each in the place the look gives it; what the look does not place goes in rest, in the
      // standard page's order, so nothing the event shows is ever lost.
      const pieces = { picture, title: `<h1>${escape(title)}</h1>`,
        when: fact.when ? `<p class="ww-event-when">${fact.when}</p>` : "", repeats: fact.repeats ? `<p class="ww-event-repeats">${fact.repeats}</p>` : "",
        where: fact.where ? `<p class="ww-event-where">${fact.where}</p>` : "", note: note ? `<p class="ww-event-note" role="note">${escape(note)}</p>` : "",
        reply, description, map, next: nextDates, members: memberNote, back };
      const order = ["picture", "title", "when", "repeats", "where", "note", "reply", "description", "map", ...(series ? ["next"] : []), "parts", "members", ...(series ? [] : ["next"]), "back"];
      const placed = new Set(lookPlaces(look.tree));
      const rest = order.flatMap((name) => (name === "parts" ? partPieces.filter((piece) => !placed.has(`part:${piece.slot}`)).map((piece) => piece.html)
        : placed.has(name) ? [] : [pieces[name] || ""])).join("");
      const drawn = new Set();
      const fill = (place) => {
        if (drawn.has(place)) return "";
        drawn.add(place);
        if (place === "rest") return rest;
        if (place.startsWith("part:")) return partPieces.find((piece) => `part:${piece.slot}` === place)?.html || "";
        return pieces[place] || "";
      };
      const arranged = drawLook(look, fill, { marks });
      body = `<article class="ww-event ww-event-look" data-ww-event-page="${escape(route.kind)}" data-ww-look="${escape(look.id)}">${arranged}</article>`;
      // The look's styles win over the standard pieces' own: each of its selectors starts with its scope written
      // LOOK_WEIGHT times, more than any rule in STYLE weighs (the looks test measures it). The website's own styles
      // meet the pieces as they do on a standard page. The look's box keeps everything it draws inside it.
      const scope = `[data-ww-look="${look.id}"]`;
      head = `${STYLE}${crop}<style>.ww-event-look[data-ww-look]{position:relative;isolation:isolate;overflow:clip}\n${look.css.split(scope).join(scope.repeat(LOOK_WEIGHT))}</style>`;
    } catch (error) {
      onLookFault?.(error);
    }
  }
  return { head, body, title, linkTitle: event ? eventLinkTitle(event, language) : title, summary, image: lead.shareImageUrl || lead.imageUrl, schema: schemas.length === 1 ? schemas[0] : schemas.length ? schemas : null };
}

/* ------------------------------------------------------------------ *
 * The event's own calendar file
 * ------------------------------------------------------------------ */

const icsText = (value) => String(value ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n?|\n/g, "\\n");
const icsStamp = (value) => new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsDay = (value) => String(value).slice(0, 10).replace(/-/g, "");
function fold(text) {
  const bytes = new TextEncoder();
  const out = [];
  let lineText = "";
  for (const char of text) {
    if (bytes.encode(lineText + char).length > (out.length ? 74 : 75)) { out.push(lineText); lineText = char; } else lineText += char;
  }
  out.push(lineText);
  return out.join("\r\n ");
}

// One VEVENT for each date (a series' file: its dates still to come). Each date keeps the UID the calendar feed gives
// it, so adding one date and subscribing to the whole feed never shows a date twice under two names.
export function eventCalendarFile(pages, route, { origin = "", now = Date.now() } = {}) {
  const series = route.kind === "series" ? pages.series[route.id] : null;
  const list = series ? datesOf(pages, series.id).filter((event) => stillOn(event, now)).slice(0, EVENT_PAGE_LIMITS.calendarDates)
    : pages.events.filter((event) => event.id === route.id);
  if (!list.length) return null;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Jaybird Digital//Event page//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const event of list) {
    // RFC 5545: an all-day DTEND is the day after the last day (the stored endAt is the last day itself).
    const end = event.allDay ? new Date(Math.max(Date.parse(event.endAt || event.startAt), Date.parse(event.startAt)) + 24 * 3600 * 1000).toISOString() : event.endAt || "";
    lines.push("BEGIN:VEVENT", `UID:${icsText(event.uid || `${event.id}@event`)}`, `DTSTAMP:${icsStamp(event.updatedAt || event.startAt)}`,
      event.allDay ? `DTSTART;VALUE=DATE:${icsDay(event.startAt)}` : `DTSTART:${icsStamp(event.startAt)}`,
      ...(end ? [event.allDay ? `DTEND;VALUE=DATE:${icsDay(end)}` : `DTEND:${icsStamp(end)}`] : []),
      `SUMMARY:${icsText(event.title)}`, ...(event.description ? [`DESCRIPTION:${icsText(event.description.slice(0, 2000))}`] : []),
      ...(event.location ? [`LOCATION:${icsText(event.location)}`] : []), ...(event.path && origin ? [`URL:${new URL(event.path, `${origin}/`).href}`] : []),
      `STATUS:${event.status === "cancelled" ? "CANCELLED" : event.status === "tentative" ? "TENTATIVE" : "CONFIRMED"}`, `SEQUENCE:${event.sequence}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/* ------------------------------------------------------------------ *
 * Serving
 * ------------------------------------------------------------------ */

// The share card, search tags and canonical address of the page drawn are this event's: the borrowed page's own are
// taken out first, so none of the home page's are left beside them. An event with no picture keeps the home page's
// share picture, so its link never shows up bare when it is texted.
const SHARE_PICTURE = /^(?:og:image|twitter:image|twitter:card)/;
function withoutShareTags(response, keepPicture) {
  return new HTMLRewriter().on('meta[property^="og:"],meta[name^="twitter:"],link[rel="canonical"]', { element(element) {
    if (keepPicture && SHARE_PICTURE.test(element.getAttribute("property") || element.getAttribute("name") || "")) return;
    element.remove();
  } }).transform(response);
}
const shareTags = ({ title, summary, image, canonical, siteName }) => [
  ["og:title", title], ["og:description", summary], ["og:type", "website"], ["og:url", canonical], ...(image ? [["og:image", image]] : []), ...(siteName ? [["og:site_name", siteName]] : [])
].map(([name, value]) => `<meta property="${name}" content="${escape(value)}">`).join("") + `<link rel="canonical" href="${escape(canonical)}">`
  + `${image ? '<meta name="twitter:card" content="summary_large_image">' : ""}<meta name="twitter:title" content="${escape(title)}"><meta name="twitter:description" content="${escape(summary)}">`
  + (image ? `<meta name="twitter:image" content="${escape(image)}">` : "");

// A picture for a shared link, at the size a message shows it: some apps (WhatsApp) show none when the file is large, and
// an owner's photo can be several megabytes. The website's own /images/ are resized by its server.
const sharedPicture = (picture, origin) => {
  const address = new URL(picture, `${origin}/`);
  if (address.origin === origin && address.pathname.startsWith("/images/") && !address.search) address.search = "?w=1200";
  return address.href;
};

// A page of the website's own that an event opens (its link, or a copied page at its address) is what people text when
// they text the event, so its card is the event's: the picture the owner chose for shared links, else the event's
// photo, its name and day, and its words (owner, 2026-12-12: "we also need to make sure that happens for every event"). Roosevelt
// Library's private events opened copied pages whose card was the first photo on them, a stock picture of wine, with no
// words. Left alone: a page several different events open (it is about none of them), and, unless the owner chose one,
// a share picture the copy brought from the old website (data-ww-share, scripts/build/source-share-tags.mjs).
const ownHost = (host, request) => !host || host.replace(/^www\./, "") === request.replace(/^www\./, "") || host.endsWith(".jaybirdsites.com");
const eventsOfPage = (pages, url) => {
  const path = url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`;
  return [...new Set((pages?.byLink?.get(path) || []).filter((entry) => ownHost(entry.host, url.host)).map((entry) => entry.event))];
};
export function eventOfPage(pages, url, now = Date.now()) {
  const linked = eventsOfPage(pages, url);
  if (!linked.length) return null;
  const same = (read) => linked.every((event) => read(event) === read(linked[0]));
  if (!same((event) => event.title.toLowerCase()) || !same((event) => event.shareImageUrl || event.imageUrl)) return null;
  return linked.find((event) => stillOn(event, now) && event.status !== "cancelled") || linked[linked.length - 1];
}
export function eventShareCard(response, pages, url, { language = "en", now = Date.now() } = {}) {
  if (response.status !== 200 || response.headers.get("x-ww-event-page") || !(response.headers.get("content-type") || "").includes("text/html")) return response;
  const event = eventOfPage(pages, url, now);
  if (!event) return response;
  const picture = event.shareImageUrl || event.imageUrl;
  const image = picture ? escape(sharedPicture(picture, url.origin)) : "";
  const title = escape(eventLinkTitle(event, language));
  const words = eventSummary(event, event, language);
  let kept = false, described = false;
  return new HTMLRewriter()
    .on('meta[property^="og:image"],meta[name^="twitter:image"],meta[name="twitter:card"]', { element(element) {
      if (kept || !image) return;
      if (!event.shareImageUrl && element.getAttribute("property") === "og:image" && element.getAttribute("data-ww-share") !== null) { kept = true; return; }
      element.remove();
    } })
    .on('meta[property="og:title"],meta[name="twitter:title"]', { element(element) { element.remove(); } })
    .on('meta[property="og:description"],meta[name="twitter:description"]', { element(element) {
      if (event.description || !String(element.getAttribute("content") || "").trim()) element.remove();
      else described = true;
    } })
    .on('meta[name="description"]', { element(element) { if (!String(element.getAttribute("content") || "").trim()) element.setAttribute("content", words); } })
    .on("head", { element(element) {
      element.onEndTag((end) => {
        end.before(`<meta property="og:title" content="${title}"><meta name="twitter:title" content="${title}">` + (image && !kept ? `<meta property="og:image" content="${image}"><meta name="twitter:image" content="${image}">` : "")
          + (image ? '<meta name="twitter:card" content="summary_large_image">' : "")
          + (described ? "" : `<meta property="og:description" content="${escape(words)}"><meta name="twitter:description" content="${escape(words)}">`), { html: true });
      });
    } })
    .transform(response);
}

// The map of an event whose page is one of the website's own (a copied event page, one the owner made): after the
// page's words, since the page has no place for it. Roosevelt Library, Dec 2026: the switch was on and the page showed
// none. Left alone: a page that shows a map already (a copied map says the address its own words say), and a page that
// events at different places open.
const PAGE_MAPS = '.ww-source-map,[data-definition-name="website.components.map"],iframe[src*="google.com/maps"],iframe[src*="maps.google."],iframe[src*="openstreetmap.org"]';
export function eventPageMap(response, pages, url, { language = "en" } = {}) {
  if (response.status !== 200 || response.headers.get("x-ww-event-page") || !(response.headers.get("content-type") || "").includes("text/html")) return response;
  const linked = eventsOfPage(pages, url);
  if (!linked.length || linked.some((event) => event.mapUrl !== linked[0].mapUrl)) return response;
  return withEventMap(response, linked[0], { language });
}
// That page with the map of one event: in place of the one it was served with, so the events form's preview shows the
// place as it is typed (visitorsPage, src/design/site-looks.js).
export function withEventMap(response, event, { language = "en" } = {}) {
  const map = mapMarkup(event, eventPageWords(language));
  let shown = false, main = false;
  return new HTMLRewriter()
    .on(".ww-event-map-box", { element(element) { element.remove(); } })
    .on(PAGE_MAPS, { element(element) { if (element.getAttribute("data-ww-map") === null) shown = true; } })
    .on('main,[role="main"]', { element(element) {
      if (main) return;
      main = true;
      element.onEndTag((end) => { if (map && !shown) end.before(`<style>.ww-event-map-box{width:100%;height:clamp(280px,42vw,420px)}.ww-event-map-box iframe{display:block;width:100%;height:100%;border:0}</style>${map}`, { html: true }); });
    } })
    .transform(response);
}

// ---- A page of the website's own as an event's page: its words, pictures and links as fields ----
//
// Owner, 2026-12-13: a copied event page could only be changed by asking the assistant, and a copy of its event opened
// the first event's page ("I made a copy and it was not intuitive at all"). The page's content is read from the page
// itself each time, never kept apart from it: every heading, paragraph and list line is a text, every picture a picture,
// every address a link, in the order the page has them. What the owner changes is kept with the event
// (`page.changes`, by the piece's own words, so a change follows its piece when the page around it changes), and put in
// while the page is served. Nothing is written into the website's files, and a second event can show the same page with
// changes of its own (`page.from`). The name and the day follow the event's details: wherever the page said the ones
// it was written for (`page.madeFor`), it says the event's.
//
// Which pieces: what the build marked for editing (data-ww-edit, src/site-content-rules.js) is known by the mark's own
// name, which stays the same whatever the piece says; every other heading, paragraph, list line and picture is known by
// its own words or address (Roosevelt Library's wedding pages keep their day in a list the build did not mark). An
// address is one piece wherever the page uses it. All of this happens after the website's own field values are in, so a piece reads here as its visitors
// read it, and the platform reads the page without any event's content (the request header x-ww-event-content: off).
export const PAGE_CONTENT_LIMITS = Object.freeze({ pieces: 160, text: 5000, changes: 160, address: 2000, total: 120000 });
const PAGE_TEXT = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "blockquote", "figcaption", "dt", "dd"]);
const PAGE_INLINE = new Set(["a", "strong", "b", "em", "i", "u", "br", "span", "small", "sup", "sub", "mark", "s", "abbr", "cite", "q", "wbr", "code", "time"]);
const PAGE_SKIP = new Set(["header", "footer", "nav", "form", "script", "style", "noscript", "template", "svg", "iframe", "button", "select", "textarea", "video", "audio", "table", "head"]);
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", trade: "™", eacute: "é", ntilde: "ñ" };
const decoded = (text) => String(text).replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (all, name) => {
  if (name[0] !== "#") return NAMED[name] ?? NAMED[name.toLowerCase()] ?? all;
  const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
  try { return String.fromCodePoint(code); } catch { return all; }
});
// A piece's words as the owner reads them: one space between words, a line for each line break.
const wordsOf = (raw) => decoded(raw).split("\n").map((part) => part.replace(/[\s  ]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
const wordsMarkup = (text) => escape(text).replace(/\n/g, "<br>");
// 53 bits of a text, in letters and digits: a piece is known by its own words, picture or address.
function fingerprint(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const pictureOf = (src) => String(src || "").split(/[?#]/)[0];
// What a visitor never sees, so it is nothing a block "still holds": its words and pictures are not counted.
const PAGE_UNSEEN = new Set(["script", "style", "noscript", "template", "head", "title"]);
// What a block holds besides the pieces the form lists: something a visitor sees that the owner did not take off.
const PAGE_SOLID = new Set(["iframe", "video", "audio", "form", "table", "svg", "canvas", "object", "embed", "input", "button", "select", "textarea"]);
const blank = (text) => !String(text).replace(/&nbsp;|&#160;|&#xa0;|&zwnj;|&#8203;|[\s\u00a0\u200b\ufeff]/gi, "");

// One walk over the page, the same for reading and for changing, so both count its elements alike. Reading (no `put`)
// returns what was found; changing calls put.text(element, key), put.picture(element, key), put.link(element, key) and
// put.source(element, key) at each piece as it goes by, and takes out each element of found.gone (removalRoots) whole.
// An element taken out still has its inner elements walked (workerd calls their handlers), so the count stays the same.
// Reading also keeps the page's shape, for removalRoots: each element's parent, where it stands (inside the page's main
// part or not), and what it holds that is not a piece: words of its own, a picture the form does not list, a video.
async function walkPage(html, found = null, put = null) {
  const reading = !put;
  let index = -1, seenMain = false;
  const stack = [], openText = [], openLinks = [], texts = [], pictures = [], links = [], sources = [];
  const shape = { parents: [], inner: new Set(), outer: new Set(), words: new Set(), solid: new Set(), imgs: [] };
  let waiting = [];
  const rewriter = new HTMLRewriter().on("*", {
    element(element) {
      index += 1;
      const at = index, tag = element.tagName.toLowerCase(), parent = stack[stack.length - 1];
      const skip = Boolean(parent?.skip) || PAGE_SKIP.has(tag) || element.getAttribute("hidden") !== null
        || /(?:^|\s)ww-event-map-box(?:\s|$)/.test(element.getAttribute("class") || "");
      const main = Boolean(parent?.main) || tag === "main" || element.getAttribute("role") === "main";
      if (main) seenMain = true;
      const unseen = Boolean(parent?.unseen) || PAGE_UNSEEN.has(tag);
      if (reading) {
        shape.parents[at] = parent ? parent.at : -1;
        if (parent?.main) shape.inner.add(at);
        if (tag === "html" || tag === "body" || tag === "head") shape.outer.add(at);
        if (!unseen && PAGE_SOLID.has(tag)) shape.solid.add(at);
        if (!unseen && tag === "img") shape.imgs.push(at);
      } else if (found.gone?.has(at)) element.remove();
      const holder = openText[openText.length - 1];
      // The build's mark on a piece it made editable: its name, and whether it is words or a picture.
      const named = reading ? element.getAttribute("data-ww-edit") || "" : "";
      const kind = named ? element.getAttribute("data-ww-kind") || "" : "";
      const mark = /^[A-Za-z0-9_.-]{1,160}$/.test(named) ? named : "";
      if (tag === "img") {
        if (holder) holder.nested = true;
        if (reading) {
          const src = element.getAttribute("src") || element.getAttribute("data-src") || "";
          if (!skip && src && !src.startsWith("data:")) pictures.push({ at, main, src, alt: decoded(element.getAttribute("alt") || ""), sources: waiting,
            mark: kind === "image" ? mark : "", shape: element.getAttribute("data-ww-shape") || "" });
          waiting = [];
        } else if (found.pictureAt.has(at)) put.picture(element, found.pictureAt.get(at));
        return;
      }
      if (tag === "source" && parent?.tag === "picture") {
        if (reading) waiting.push(at); else if (found.sourceAt.has(at)) put.source(element, found.sourceAt.get(at));
        return;
      }
      if (tag === "picture") waiting = [];
      if (tag === "br" && holder) holder.raw += "\n";
      let link = null, text = null;
      if (tag === "a") {
        const href = element.getAttribute("href") || "";
        if (reading) {
          if (!skip && href && !href.startsWith("#") && !/^javascript:/i.test(href)) { link = { at, main, href, raw: "" }; }
        } else if (found.linkAt.has(at)) put.link(element, found.linkAt.get(at));
      }
      if (holder && tag === "a") holder.rich = true;
      if (holder && !PAGE_INLINE.has(tag)) holder.nested = true;
      const words = mark && (kind === "text" || kind === "multiline") ? mark : "";
      if (!reading) { if (found.textAt.has(at)) put.text(element, found.textAt.get(at)); }
      else if (!skip && (words || PAGE_TEXT.has(tag) || (tag === "a" && !holder))) {
        if (holder) holder.nested = true;
        text = { at, main, tag, raw: "", nested: false, rich: false, mark: words };
      }
      // An element with no end (a line break, a picture) is not something others sit inside.
      try {
        element.onEndTag(() => {
          stack.pop();
          if (text) { openText.pop(); texts.push(text); }
          if (link) { openLinks.pop(); links.push(link); }
        });
      } catch { return; }
      stack.push({ tag, skip, main, at, unseen });
      if (text) openText.push(text);
      if (link) openLinks.push(link);
    },
    text(chunk) {
      if (!reading || !chunk.text) return;
      const inside = stack[stack.length - 1];
      if (inside && !inside.unseen && !blank(chunk.text)) shape.words.add(inside.at);
      if (openText.length) openText[openText.length - 1].raw += chunk.text;
      for (const link of openLinks) link.raw += chunk.text;
    }
  });
  const out = await rewriter.transform(new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } })).text();
  return reading ? { seenMain, texts, pictures, links, shape: { ...shape, count: index + 1 } } : out;
}

// The elements to take out for the pieces an owner took off the page (`off`: their keys): each piece, or the outermost
// block around it that holds nothing else. So a picture goes with the link and the frame around it, a button with its
// row, and a block of text goes whole once every line of it is gone, leaving no empty box where it stood. A block that
// still holds anything a visitor sees (other words, a piece still shown, a picture the form does not list, a video, a
// form) stays, and only the piece leaves it. Never the page's main part itself, nor anything outside it.
function removalRoots(found, off) {
  const gone = new Set();
  if (!off.size || !found.shape) return gone;
  const { parents, inner, outer, words, solid, imgs, count } = found.shape;
  const GONE = 1, KEPT = 2;
  const holds = new Uint8Array(count);
  for (const [at, key] of found.textAt) holds[at] |= off.has(key) ? GONE : KEPT;
  for (const [at, key] of found.pictureAt) holds[at] |= off.has(key) ? GONE : KEPT;
  for (const at of imgs) if (!found.pictureAt.has(at)) holds[at] |= KEPT;
  for (const at of solid) holds[at] |= KEPT;
  // Words of an element's own count unless they are a listed piece's words (the piece answers for those).
  for (const at of words) {
    let up = at;
    while (up >= 0 && !found.textAt.has(up)) up = parents[up];
    if (up < 0) holds[at] |= KEPT;
  }
  for (let at = count - 1; at > 0; at -= 1) if (parents[at] >= 0) holds[parents[at]] |= holds[at];
  const may = (at) => (found.seenMain ? inner.has(at) : !outer.has(at));
  const empties = (at) => at >= 0 && holds[at] === GONE && may(at);
  for (let at = 0; at < count; at += 1) if (empties(at) && !empties(parents[at])) gone.add(at);
  return gone;
}

// What a page holds, in its own order: [{ key, kind: "text" | "picture" | "link", ... }].
//   text: { tag, text, link? (its words hold a link, which a change to them takes away) }
//   picture: { src, alt, count }   link: { href, label, count }
// A picture or an address that is on the page more than once is one piece: changing it changes each.
export async function readPageContent(html) {
  const read = await walkPage(String(html || ""));
  const inPage = (entry) => (read.seenMain ? entry.main : true);
  // What `map` has at an element or the nearest one around it.
  const holding = (at, map) => { while (at >= 0 && !map.has(at)) at = read.shape.parents[at] ?? -1; return map.get(at) || null; };
  const textAt = new Map(), pictureAt = new Map(), linkAt = new Map(), sourceAt = new Map();
  const pieces = [], seen = new Map(), byKey = new Map(), textOf = new Map();
  for (const text of read.texts.filter(inPage)) {
    const words = wordsOf(text.raw);
    if (text.nested || !words || words.length > PAGE_CONTENT_LIMITS.text || (text.mark && seen.has(text.mark))) continue;
    let key = `e:${text.mark}`;
    if (!text.mark) {
      const base = `t${fingerprint(words)}`;
      const count = (seen.get(base) || 0) + 1;
      seen.set(base, count);
      key = count > 1 ? `${base}-${count}` : base;
    } else seen.set(text.mark, 1);
    textAt.set(text.at, key);
    pieces.push({ at: text.at, key, kind: "text", tag: text.tag === "a" ? "button" : text.tag, text: words, ...(text.rich ? { link: true } : {}) });
    textOf.set(text.at, pieces.at(-1));
  }
  for (const picture of read.pictures.filter(inPage)) {
    const key = picture.mark ? `i:${picture.mark}` : `p${fingerprint(pictureOf(picture.src))}`;
    pictureAt.set(picture.at, key);
    for (const source of picture.sources) sourceAt.set(source, key);
    const known = byKey.get(key);
    if (known) { known.count += 1; continue; }
    const piece = { at: picture.at, key, kind: "picture", src: picture.src, alt: picture.alt.slice(0, 300), count: 1, ...(["portrait", "landscape", "square"].includes(picture.shape) ? { shape: picture.shape } : {}) };
    byKey.set(key, piece); pieces.push(piece);
  }
  for (const link of read.links.filter(inPage)) {
    const key = `l${fingerprint(link.href)}`;
    linkAt.set(link.at, key);
    const label = wordsOf(link.raw).replace(/\n/g, " ").slice(0, 120);
    const around = holding(link.at, textOf);
    if (around) (around.links ||= []).push({ key, label });
    const known = byKey.get(key);
    if (known) { known.count += 1; if (!known.label && label) known.label = label; continue; }
    const piece = { at: link.at, key, kind: "link", href: link.href.slice(0, PAGE_CONTENT_LIMITS.address), label, count: 1 };
    byKey.set(key, piece); pieces.push(piece);
  }
  // One address is one piece however many links go to it, so the words say which: links, the links in them ({ key, label }),
  // and opens, the link they are in (a button's words, or the name on a card that is a link).
  for (const piece of textOf.values()) { const key = holding(piece.at, linkAt); if (key) piece.opens = key; }
  pieces.sort((a, b) => a.at - b.at);
  const kept = pieces.slice(0, PAGE_CONTENT_LIMITS.pieces).map(({ at: _at, ...piece }) => piece);
  return { pieces: kept, more: pieces.length > kept.length, found: { textAt, pictureAt, linkAt, sourceAt, shape: read.shape, seenMain: read.seenMain } };
}

// The day as pages write it, most words first, so "Thursday, April 1, 2027" is found whole before "April 1" inside it.
const DAY_FORMS = [
  { weekday: "long", month: "long", day: "numeric", year: "numeric" }, { weekday: "long", month: "long", day: "numeric" },
  { weekday: "short", month: "short", day: "numeric", year: "numeric" }, { weekday: "short", month: "short", day: "numeric" },
  { month: "long", day: "numeric", year: "numeric" }, { month: "short", day: "numeric", year: "numeric" },
  { month: "numeric", day: "numeric", year: "numeric" }, { month: "2-digit", day: "2-digit", year: "numeric" },
  { month: "long", day: "numeric" }, { month: "short", day: "numeric" }
];
const TITLE_BREAK = /\s*[:|–—]\s+|\s+-\s+/;
const sameWords = (a, b) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();
const casedLike = (model, text) => (model && model === model.toUpperCase() && model !== model.toLowerCase() ? text.toUpperCase() : text);
const detailsOf = (value) => (isObject(value) && line(value.title, 200) && when(value.startAt)
  ? { title: line(value.title, 200), startAt: when(value.startAt), ...(when(value.endAt) ? { endAt: when(value.endAt) } : {}), allDay: value.allDay === true, timeZone: line(value.timeZone, 100) || "UTC" } : null);
// An hour as pages write it ("6:00 PM", "6 pm", "6:30p.m."), to be found, and the new one written the way the old one was.
const clockOf = (event, instant) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: event.timeZone, hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(new Date(instant));
  const read = (type) => parts.find((part) => part.type === type)?.value || "";
  return { hour: read("hour"), minute: read("minute"), half: read("dayPeriod").toLowerCase() };
};
const clockPattern = (clock) => `(?<![\\d:])${clock.hour}${clock.minute === "00" ? "(?::00)?" : `:${clock.minute}`}(\\s?)(${clock.half[0]}\\.?m\\.?)(?![\\p{L}])`;
const clockLike = (found, space, half, clock) => {
  const marks = half.includes(".") ? `${clock.half[0]}.m.` : clock.half;
  return `${clock.hour}${found.includes(":") || clock.minute !== "00" ? `:${clock.minute}` : ""}${space}${half === half.toUpperCase() ? marks.toUpperCase() : marks}`;
};
// The texts that follow the event's details: { key: { text, follows: "title" | "date" } }. `before` is what the page was
// written for, `now` the event as it is; a piece says the new name where it said the old one, whole or as the two lines
// a title with a colon or a dash is often set in, and the new day wherever it wrote the old one out.
// all: every piece that says the name, the day or the hour is named, with its own words while nothing has changed (the
// events form says which of its fields follow the Details before anything is renamed).
export function detailTexts(pieces, before, now, language = "en", { all = false } = {}) {
  const was = detailsOf(before), is = detailsOf(now), out = {};
  if (!was || !is) return out;
  const texts = pieces.filter((piece) => piece.kind === "text");
  const renamed = !sameWords(was.title, is.title);
  if (renamed || all) {
    const top = texts.slice(0, 12);
    const whole = top.filter((piece) => sameWords(piece.text, was.title));
    for (const piece of whole) out[piece.key] = { text: renamed ? casedLike(piece.text, is.title) : piece.text, follows: "title" };
    const cut = was.title.match(TITLE_BREAK);
    if (!whole.length && cut) {
      const first = was.title.slice(0, cut.index), second = was.title.slice(cut.index + cut[0].length);
      const lead = top.findIndex((piece) => sameWords(piece.text, first));
      const next = lead < 0 ? null : top.slice(lead + 1, lead + 4).find((piece) => sameWords(piece.text, second));
      if (next) {
        const again = is.title.match(TITLE_BREAK);
        out[top[lead].key] = { text: !renamed ? top[lead].text : casedLike(top[lead].text, again ? is.title.slice(0, again.index) : is.title), follows: "title" };
        out[next.key] = { text: !renamed ? next.text : again ? casedLike(next.text, is.title.slice(again.index + again[0].length)) : "", follows: "title" };
      }
    }
  }
  const zoneOf = (event) => (event.allDay ? "UTC" : event.timeZone);
  const dayOf = (event, tongue, form) => format(tongue, { timeZone: zoneOf(event), ...form }, event.startAt);
  // The day, wherever the page wrote the old one out, and the hour beside it: a piece that says the day says when, so
  // its hours are the event's (the start, and the end when both have one). Hours anywhere else are left alone: a
  // schedule's "Doors at 6:00 PM" is not the event's start to move.
  const forms = [];
  for (const tongue of [...new Set([language, "en"])]) {
    for (const form of DAY_FORMS) {
      const old = dayOf(was, tongue, form);
      const pattern = old.split(/,?\s+/).map((part) => (/^\d{1,2}$/.test(part) ? `${part}(?:st|nd|rd|th)?` : `${part.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&")}\\.?`)).join(",?\\s+");
      forms.push({ pattern, to: dayOf(is, tongue, form) });
    }
  }
  const finder = new RegExp(forms.map((form, n) => `(?<f${n}>(?<![\\p{L}\\d])${form.pattern}(?![\\p{L}\\d]))`).join("|"), "giu");
  const dayChanged = dayOf(was, "en", DAY_FORMS[0]) !== dayOf(is, "en", DAY_FORMS[0]);
  const clocks = [];
  if (!was.allDay && !is.allDay) {
    const pair = (before, after) => { const old = clockOf(was, before), next = clockOf(is, after); if (JSON.stringify(old) !== JSON.stringify(next)) clocks.push({ pattern: clockPattern(old), next }); };
    pair(was.startAt, is.startAt);
    if (was.endAt && is.endAt) pair(was.endAt, is.endAt);
  }
  const hours = clocks.length ? new RegExp(clocks.map((clock, n) => `(?<c${n}>${clock.pattern})`).join("|"), "giu") : null;
  // A line that is nothing but an hour or two ("4:00 PM", "4:00 PM – 10:00 PM"), right under the line that says the day.
  const onlyHours = (text) => /\d/.test(text) && !text.replace(/\d{1,2}(?::\d{2})?\s?[ap]\.?m\.?/gi, "").replace(/\bto\b|[\s–—\-|,/]/gi, "");
  const sayHours = (text) => text.replace(hours, (...args) => {
    const groups = args[args.length - 1];
    const hit = clocks.findIndex((_clock, n) => groups[`c${n}`] !== undefined);
    if (hit < 0) return args[0];
    // Each hour's own groups follow its named one: the space before AM or PM, and AM or PM as written.
    const at = 1 + hit * 3;
    return clockLike(args[0], args[at + 1] || "", args[at + 2] || "", clocks[hit].next);
  });
  if (dayChanged || hours || all) {
    let dayAt = -9;
    for (const [index, piece] of texts.entries()) {
      if (out[piece.key]) continue;
      finder.lastIndex = 0;
      if (!finder.test(piece.text)) {
        if (index - dayAt <= 2 && onlyHours(piece.text) && !was.allDay && !is.allDay) { const said = hours ? sayHours(piece.text) : piece.text; if (said !== piece.text || all) out[piece.key] = { text: said, follows: "date" }; }
        continue;
      }
      dayAt = index;
      finder.lastIndex = 0;
      let text = !dayChanged ? piece.text : piece.text.replace(finder, (...args) => {
        const groups = args[args.length - 1];
        const hit = forms.findIndex((_form, n) => groups[`f${n}`] !== undefined);
        return hit < 0 ? args[0] : casedLike(args[0], forms[hit].to);
      });
      if (hours) text = sayHours(text);
      if (text !== piece.text || all) out[piece.key] = { text, follows: "date" };
    }
  }
  return out;
}

// Whether a page is this event's own: its main heading (the first h1, else its first heading, else its first words) says
// the event's name, whole or the first of the two lines a title is set in. An event can also link to a page that is not
// about it (the home page, a Dining page): such a page is never changed from an event, nor renamed with one.
export function pageSaysName(pieces, title) {
  const texts = (pieces || []).filter((piece) => piece.kind === "text");
  const lead = texts.find((piece) => piece.tag === "h1") || texts.find((piece) => /^h[2-6]$/.test(piece.tag)) || texts[0];
  const name = line(title, 200);
  if (!lead || !name) return false;
  const cut = name.match(TITLE_BREAK);
  return sameWords(lead.text, name) || Boolean(cut && sameWords(lead.text, name.slice(0, cut.index)));
}

// An owner's changes, cleaned: { key: text | { src, alt? } | { off: true } | { href } }. A text of "" takes its piece off
// the page, and so does { off: true } for a picture (owner, 2026-12-13: "allow section to be deleted (not added) just
// deleted in case a copy is mostly good but has more than is needed"). Nothing is added to a page this way.
export function cleanPageChanges(value) {
  const out = {};
  let size = 0;
  for (const [key, change] of Object.entries(isObject(value) ? value : {}).slice(0, PAGE_CONTENT_LIMITS.changes)) {
    if (!/^(?:[tpl][0-9a-z]{1,14}(?:-\d{1,3})?|[ei]:[A-Za-z0-9_.-]{1,160})$/.test(key)) continue;
    let clean = null;
    if ((key[0] === "t" || key[0] === "e") && typeof change === "string") clean = change.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, PAGE_CONTENT_LIMITS.text);
    else if ((key[0] === "p" || key[0] === "i") && isObject(change) && change.off === true) clean = { off: true };
    else if ((key[0] === "p" || key[0] === "i") && isObject(change) && linkable(change.src)) clean = { src: linkable(change.src), ...(typeof change.alt === "string" ? { alt: line(change.alt, 300) } : {}) };
    else if (key[0] === "l" && isObject(change) && /^(?:\/(?!\/)|https:\/\/|mailto:|tel:)/.test(String(change.href || "")) && !/[\s<>"`\\]/.test(String(change.href))) clean = { href: String(change.href).slice(0, PAGE_CONTENT_LIMITS.address) };
    if (clean === null) continue;
    size += JSON.stringify(clean).length;
    if (size > PAGE_CONTENT_LIMITS.total) break;
    out[key] = clean;
  }
  return out;
}
// An event's page content as the published copy and the form carry it, or null when it has none.
export function cleanEventPage(value) {
  if (!isObject(value)) return null;
  const from = PAGE_PATH.test(String(value.from || "")) && !String(value.from).startsWith("/_") ? value.from : "";
  const changes = cleanPageChanges(value.changes);
  const madeFor = detailsOf(value.madeFor);
  if (!from && !Object.keys(changes).length && !madeFor) return null;
  return { ...(from ? { from } : {}), ...(Object.keys(changes).length ? { changes } : {}), ...(madeFor ? { madeFor } : {}) };
}

// The page with an event's content in it. page: { changes, madeFor }; event: the event as it is (its name and day);
// mark: each piece names its field (data-ww-field="page:<key>"), for the events form's preview. Returns the page and
// its pieces as they now read: each with `value` (what it shows) and, when it follows the details, `follows`.
// own(pieces): asked once the page is read; false leaves the page as it is (it is not this event's own).
export async function withPageContent(html, { page = null, event = null, language = "en", mark = false, own = null } = {}) {
  const read = await readPageContent(html);
  if (own && !own(read.pieces)) return { html: String(html || ""), pieces: [], more: false, own: false };
  const changes = cleanPageChanges(page?.changes);
  const follow = detailTexts(read.pieces, page?.madeFor, event, language, { all: mark });
  const shown = new Map();
  for (const piece of read.pieces) {
    const change = changes[piece.key];
    if (piece.kind === "text") {
      const own = typeof change === "string" && change !== piece.text;
      shown.set(piece.key, { ...piece, value: own ? change : follow[piece.key]?.text ?? piece.text, ...(own ? { changed: true, ...(change ? {} : { removed: true }) } : follow[piece.key] ? { follows: follow[piece.key].follows } : {}) });
    } else if (piece.kind === "picture") {
      const own = change?.src && change.src !== piece.src;
      shown.set(piece.key, change?.off ? { ...piece, value: "", changed: true, removed: true }
        : { ...piece, value: own ? change.src : piece.src, ...(own ? { changed: true, alt: change.alt ?? piece.alt } : {}) });
    } else {
      const own = change?.href && change.href !== piece.href;
      shown.set(piece.key, { ...piece, value: own ? change.href : piece.href, ...(own ? { changed: true } : {}) });
    }
  }
  const pieces = [...shown.values()];
  // What the page has to be rewritten for: a piece its owner changed, or one that follows the Details and says them anew.
  const differs = (piece) => Boolean(piece.changed || (piece.follows && piece.value !== piece.text));
  if (!mark && !pieces.some(differs)) return { html: String(html || ""), pieces, more: read.more };
  const field = (element, key) => { if (mark) element.setAttribute("data-ww-field", `page:${key}`); };
  // What is off the page goes with the block that held only it (removalRoots): a piece the owner took off, and words
  // with nothing left to say (the second line of a name that now has one line).
  const off = new Set(pieces.filter((piece) => piece.removed || (piece.kind === "text" && differs(piece) && !piece.value)).map((piece) => piece.key));
  const gone = removalRoots(read.found, off);
  const out = await walkPage(String(html || ""), { ...read.found, gone }, {
    text(element, key) {
      const piece = shown.get(key);
      if (!piece) return;
      // A piece off the page is gone already, with its block (the form still lists it, to put it back).
      if (off.has(key)) return;
      if (differs(piece)) element.setInnerContent(wordsMarkup(piece.value), { html: true });
      field(element, key);
    },
    picture(element, key) {
      const piece = shown.get(key);
      if (!piece || off.has(key)) return;
      if (piece.changed) {
        element.setAttribute("src", piece.value);
        for (const name of ["srcset", "sizes", "data-src", "data-srcset", "data-image", "width", "height"]) element.removeAttribute(name);
        if (piece.alt !== undefined) element.setAttribute("alt", piece.alt);
      }
      field(element, key);
    },
    source(element, key) { if (shown.get(key)?.changed) element.remove(); },
    link(element, key) { const piece = shown.get(key); if (piece?.changed) element.setAttribute("href", piece.value); }
  });
  return { html: out, pieces, more: read.more };
}
const hasPageContent = (event) => Boolean(event?.page && (event.page.changes || event.page.madeFor));

// A page of the website's own with its event's content: the page one event opens (its link, or a copied page at its
// address), or the page an event borrows, which the response names (x-ww-event-content, set by borrowedPage below). Run
// last, after the website's own field values are in (src/site-content-worker.js). Left alone: a page several events open
// (each would say something else), and one no event changed.
export const PAGE_CONTENT_HEADER = "x-ww-event-content";
export async function eventPageContent(response, pages, url, { language = "en" } = {}) {
  const borrowed = response.headers.get(PAGE_CONTENT_HEADER);
  if (response.status !== 200 || !(response.headers.get("content-type") || "").includes("text/html") || (!borrowed && response.headers.get("x-ww-event-page"))) return response;
  const linked = borrowed ? pages.events.filter((event) => event.id === borrowed) : eventsOfPage(pages, url);
  const headers = new Headers(response.headers);
  for (const name of ["content-length", "etag", PAGE_CONTENT_HEADER]) headers.delete(name);
  if (linked.length !== 1 || !hasPageContent(linked[0])) return borrowed ? new Response(response.body, { status: 200, headers }) : response;
  // The page it borrows, or a page whose main heading says its name: never a page that is about something else and
  // only linked from the event (an event's own address is its link's page whenever that is a page of the website, so
  // the address alone does not say whose page it is).
  const event = linked[0];
  const own = borrowed ? null : (pieces) => pageSaysName(pieces, event.page.madeFor?.title || event.title);
  const { html } = await withPageContent(await response.text(), { page: event.page, event, language, own });
  return new Response(html, { status: 200, headers });
}

// Serves an event's page, a series' page or one of their calendar files at its address, or null for any other request
// so the website answers it. shell(path) is the website's own page at path: one the website has there itself (a copied
// event page) keeps winning; otherwise the home page lends its header, footer and styles.
// looks(): the website's published looks (a Map, public/look-site.js parseLooks), read only when the page names one.
// onLookFault(info): told when a page's look is missing or could not be drawn; the page is then the standard one.
// additions answers the website's page additions (parsePageAdditions), read only for a page that is drawn here.
export async function serveEventPage(request, pages, { shell, language = "en", now = Date.now(), looks = null, onLookFault = null, additions = null } = {}) {
  if (!["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  const route = eventPageRoute(url.pathname, pages);
  if (!route) return null;
  if (route.redirect) {
    // The address without its slash: whatever the website itself serves there (a file, a page) keeps winning; only
    // when it has nothing there does the address go to the event's page.
    const own = shell ? await Promise.resolve().then(() => shell(url.pathname)).catch(() => null) : null;
    if (own?.ok && !own.headers.get("x-ww-managed-event")) return own;
    await own?.body?.cancel?.();
    return new Response(null, { status: 301, headers: { location: `${route.redirect}${url.search}`, "cache-control": "public, max-age=300" } });
  }
  if (route.moved) {
    // An old address of a page the owner moved: permanently to where it is now, unless the website has a page of its
    // own there (a copied page keeps winning, as at an event's address).
    const own = shell ? await Promise.resolve().then(() => shell(route.path)).catch(() => null) : null;
    if (own?.ok && (own.headers.get("content-type") || "").includes("text/html") && !own.headers.get("x-ww-managed-event")) return own;
    await own?.body?.cancel?.();
    // A page turned off goes to its line for now, not for good: turned back on, it is at the same address again.
    const [to, line] = route.moved.split("#");
    if (route.temporary) return new Response(null, { status: 302, headers: { location: `${to}${url.search}${line ? `#${line}` : ""}`, "cache-control": "public, max-age=60" } });
    return new Response(null, { status: 301, headers: { location: `${to}${url.search}`, "cache-control": "public, max-age=3600" } });
  }
  if (route.calendar) {
    const file = eventCalendarFile(pages, route, { origin: url.origin, now });
    if (!file) return null;
    return new Response(request.method === "HEAD" ? null : file, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="event.ics"', "cache-control": "public, max-age=300" } });
  }
  const own = shell ? await Promise.resolve().then(() => shell(route.path)).catch(() => null) : null;
  // A generated website's server answers an event address with a plain page of its own only as a stand-in for this one
  // (x-ww-managed-event, scripts/scaffold-site-build.mjs): that is not a page the website has.
  if (own?.ok && (own.headers.get("content-type") || "").includes("text/html") && !own.headers.get("x-ww-managed-event")) return own;
  await own?.body?.cancel?.();
  // An event that shows a page of the website's own as its page (a copy of the event that page was made for): that
  // page, with this event's name, day and changes, at this event's address. Without that page, the event page below.
  const shown = route.kind === "event" ? pages.events.find((entry) => entry.id === route.id) : null;
  if (shown?.page?.from && shell) {
    const lent = await borrowedPage(request, pages, route, shown, { shell, language, now, url });
    if (lent) return lent;
  }
  const lookId = route.kind === "series" ? pages.series[route.id]?.look : pages.events.find((entry) => entry.id === route.id)?.look;
  let look = null;
  if (lookId) {
    look = (await Promise.resolve().then(() => looks?.()).catch(() => null))?.get?.(lookId) || null;
    if (!look) onLookFault?.({ lookId, path: route.path, reason: "missing" });
  }
  const fragment = renderEventFragment(pages, route, { language, now, origin: url.origin, look,
    onLookFault: (error) => onLookFault?.({ lookId, path: route.path, reason: String(error?.message || error).slice(0, 200) }) });
  if (!fragment) return null;
  const canonical = `${url.origin}${route.path}`;
  const image = fragment.image ? sharedPicture(fragment.image, url.origin) : "";
  const head = fragment.head + shareTags({ title: fragment.linkTitle, summary: fragment.summary, image, canonical, siteName: pages.siteName });
  const home = shell ? await Promise.resolve().then(() => shell("/")).catch(() => null) : null;
  if (home?.ok && (home.headers.get("content-type") || "").includes("text/html")) {
    const added = pageAdditions(await Promise.resolve().then(() => additions?.()).catch(() => null), { kind: "event", values: { title: fragment.title,
      summary: fragment.summary, date: String(fragment.schema?.startDate || ""), url: canonical, image, language, origin: url.origin } });
    const composed = composeCollectionPage(withoutShareTags(home, !image), { head, body: fragment.body }, { title: fragment.title, summary: fragment.summary, origin: url.origin, canonical, schema: fragment.schema, additions: added });
    composed.headers.set("x-ww-event-page", route.kind);
    composed.headers.set("x-ww-event-looks", String(EVENT_LOOKS_VERSION));
    return request.method === "HEAD" ? new Response(null, composed) : composed;
  }
  await home?.body?.cancel?.();
  const schema = fragment.schema ? `<script type="application/ld+json">${JSON.stringify(fragment.schema).replace(/</g, "\\u003c")}</script>` : "";
  const page = `<!doctype html><html lang="${escape(language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<title>${escape(fragment.title)}</title><meta name="description" content="${escape(fragment.summary)}">${head}${schema}`
    + `<style>body.ww-event-plain{margin:0;font-family:system-ui,sans-serif;color:#1f2328;background:#fff}</style></head><body class="ww-event-plain"><main>${fragment.body}</main></body></html>`;
  return new Response(request.method === "HEAD" ? null : page, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "x-ww-event-page": route.kind, "x-ww-event-looks": String(EVENT_LOOKS_VERSION) } });
}

// The website's page an event borrows (page.from), as this event's own: its words and pictures with the event's changes,
// its name and day the event's, and everything a search engine or a texted link reads about this event and its address.
async function borrowedPage(request, pages, route, event, { shell, language, now, url }) {
  const base = await Promise.resolve().then(() => shell(event.page.from)).catch(() => null);
  if (!base?.ok || !(base.headers.get("content-type") || "").includes("text/html") || base.headers.get("x-ww-managed-event") || base.headers.get("x-ww-event-page")) {
    await base?.body?.cancel?.();
    return null;
  }
  const fragment = renderEventFragment(pages, route, { language, now, origin: url.origin });
  if (!fragment) { await base.body?.cancel?.(); return null; }
  const canonical = `${url.origin}${route.path}`;
  const image = fragment.image ? sharedPicture(fragment.image, url.origin) : "";
  const schema = fragment.schema ? `<script type="application/ld+json">${JSON.stringify(fragment.schema).replace(/</g, "\\u003c")}</script>` : "";
  // Its content goes in last, with the website's own field values already in (eventPageContent, by this header).
  const page = new Response(base.body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "x-ww-event-page": "event", [PAGE_CONTENT_HEADER]: event.id } });
  // The title as the website writes its titles ("Name | Hall"): this event's name where the page's own title has the
  // name it was written for, else this event's name alone.
  const was = event.page.madeFor?.title || "";
  let described = false, titled = "";
  // Only the page's own title: a <title> in the body is an icon's name.
  const headed = new HTMLRewriter()
    .on("head > title", { text(chunk) {
      titled += chunk.text;
      if (!chunk.lastInTextNode) { chunk.remove(); return; }
      const said = decoded(titled);
      const at = was ? said.toLowerCase().indexOf(was.toLowerCase()) : -1;
      chunk.replace(at < 0 ? fragment.title : `${said.slice(0, at)}${event.title}${said.slice(at + was.length)}`);
    } })
    .on('meta[name="description"]', { element(element) { described = true; element.setAttribute("content", fragment.summary); } })
    .on("head", { element(element) {
      element.onEndTag((end) => {
        end.before((described ? "" : `<meta name="description" content="${escape(fragment.summary)}">`)
          + shareTags({ title: fragment.linkTitle, summary: fragment.summary, image, canonical, siteName: pages.siteName }) + schema, { html: true });
      });
    } })
    .transform(withoutShareTags(page, !image));
  const mapped = event.mapUrl ? withEventMap(headed, event, { language }) : headed;
  return request.method === "HEAD" ? new Response(null, mapped) : mapped;
}

// The addresses of the event pages a website serves, for its sitemap.
export const eventPagePaths = (pages) => [...(pages?.byPath?.keys() || [])];
