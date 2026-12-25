// The dated items page, drawn by the website's own server, and the menu buttons a module asks for.
//
// Turning on dated items used to mean a whole website edit: a model rewrote a page to hold the event list, added a
// link it called "Events" to the menu, and the result went through a preview, its checks and a repair. All of that
// to put a list the platform already publishes (events.json) onto a page the platform could draw itself. So now it
// does: the owner names the items (Events, Concerts, Classes) and where they live (/concerts/), and the page is drawn
// at that address inside the website's own header, footer and styles, the way the blog and page sets already are.
// A button in the menu is added only when the owner asked for one, under the name they gave, while the page is served.
//
// Shared by the platform (which publishes the snapshot) and every website's Worker (which draws from it).

import { composeCollectionPage, pageAdditions } from "./collection-pages-site.js";
import { stillOn } from "./collection-render.js";

// 1: the page and its menu button. 2: the page's own search title and description (page.title, page.description),
// so the menu's one word is not the title search results show. 3: a Get tickets link on an item that sells tickets
// (the snapshot's tickets.url, docs/scheduler/tickets.md). 4: a Map link beside an item's location (the snapshot's
// mapUrl, src/collections/event-places.js). 5: each event's own page (public/event-page-site.js), pictures on the list,
// a repeating event as one entry, and the highlighted events under the events menu button (docs/collections/event-pages.md).
// 6: an item whose every kind of ticket is for members links to the account page ("Members: sign in to reply"), not to
// the public booking page, which has nothing for it. 7: a map on the event's page, when the owner turned it on
// (event-page-site.js mapEmbed). 8: a page of the website's own as an event's page: what its owner changed on it, the
// event's name and day where it wrote them, and a copy of the event showing it at its own address (eventPageContent).
// 9: a piece its owner took off such a page goes with the block that held only it, and a picture can be taken off
// (event-page-site.js removalRoots). 10: the month calendar shows a private event's time as taken (the snapshot's `taken`,
// scripts/collections/event-calendar-runtime.mjs), which the website's own script draws: it comes with the same update.
// 11: an event page's top picture is shown whole beside the title (above it on a phone), never cut, darkened or covered
// by the title (event-page-site.js STYLE; events deep dive, Dec 16).
// 12: a repeating event's page folds every date still to come under "All N dates" below its next five (walk E3).
// 13: an event or a repeating event with no page of its own (own_page false, the snapshot's `line` and `withoutPage`):
// its line on the list carries an id, and its kept address answers with a permanent redirect to that line.
// 14: arriving at that line leaves room for a header pinned to the top of the window, as high as the website measured it.
// 15: an all-day event is on through its own evening, by its own time zone (collection-render.js stillOn).
// A website's Worker that answers with a lower x-ww-dated is brought up to date through the site runtime upgrade,
// never through an edit.
export const DATED_RENDER_VERSION = 15;

const escape = (text) => String(text ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const PATH = /^\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/;
const line = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
// An address a page may link to: a path on this website or an https address, as the snapshot's url is read.
const linkable = (value) => (/^(?:\/(?!\/)|https:\/\/)/.test(String(value || "")) ? String(value).slice(0, 2000) : "");
// The Map link: only Google's documented Maps URL, as the platform builds it from a place ID or plain words.
const MAP = /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=[A-Za-z0-9%._~!*'()-]{1,600}(?:&query_place_id=[A-Za-z0-9%._~-]{1,320})?$/;
const mapLink = (value) => (MAP.test(String(value || "")) ? String(value) : "");

// What the owner chose for the page: its name, its address, whether it is in the menu, and the title and description
// search results show for it (the name when there is no title). Nothing else from a snapshot is trusted to draw a page.
export function datedPageSettings(input) {
  const page = input && typeof input === "object" ? input : null;
  const path = String(page?.path || "").trim().toLowerCase();
  const label = line(page?.label, 40);
  if (!page || !PATH.test(path) || !label) return null;
  const title = line(page.title, 70);
  const description = line(page.description, 300);
  return { path, label, nav: page.nav === "button" ? "button" : "none", ...(title ? { title } : {}), ...(description ? { description } : {}) };
}

// An address of this website's own pages: the event's page (path), as the platform worked it out.
const PAGE_PATH = /^\/(?:[A-Za-z0-9._~%-]+\/){1,6}$/;
const pagePath = (value) => (PAGE_PATH.test(String(value || "")) ? String(value) : "");
// An event with no page of its own is a line on the list with this id, where its kept address sends visitors.
const lineId = (value) => (/^[A-Za-z0-9._~%-]{1,200}$/.test(String(value || "")) ? String(value) : "");

// The published snapshot, as far as a page needs it. A cancelled event is left out, as it always was, except a
// cancelled date of a repeating event: the list says that date is off (cancelled).
export function parseEventsSnapshot(text) {
  try {
    const value = typeof text === "string" ? (text ? JSON.parse(text) : null) : text;
    const series = {};
    for (const [id, entry] of Object.entries(value?.series && typeof value.series === "object" ? value.series : {})) {
      if (!entry || typeof entry !== "object") continue;
      series[id] = { title: line(entry.title, 200), sentence: line(entry.sentence, 300), path: pagePath(entry.path), featured: entry.featured === true,
        ...(lineId(entry.line) ? { line: lineId(entry.line) } : {}) };
    }
    const read = (Array.isArray(value?.events) ? value.events : []).map((event) => ({
      title: line(event?.title, 200), description: String(event?.description || "").slice(0, 2000), location: line(event?.location, 500),
      url: linkable(event?.url), ticketsUrl: linkable(event?.tickets?.url), membersOnly: event?.tickets?.membersOnly === true, mapUrl: mapLink(event?.mapUrl),
      startAt: Date.parse(event?.startAt) ? String(event.startAt) : "", endAt: Date.parse(event?.endAt) ? String(event.endAt) : "",
      allDay: event?.allDay === true, timeZone: String(event?.timeZone || "UTC").slice(0, 100), status: String(event?.status || "confirmed"),
      path: pagePath(event?.path), ...(lineId(event?.line) ? { line: lineId(event.line) } : {}), imageUrl: linkable(event?.imageUrl),
      imageCrop: Number.isFinite(event?.imageCrop?.x) && Number.isFinite(event?.imageCrop?.y) ? { x: event.imageCrop.x, y: event.imageCrop.y } : null,
      seriesId: event?.seriesId && series[event.seriesId] ? String(event.seriesId) : "", featured: event?.featured === true, changed: event?.changed === true
    })).filter((event) => event.title && event.startAt);
    const events = read.filter((event) => event.status !== "cancelled");
    const cancelledDates = read.filter((event) => event.status === "cancelled" && event.seriesId);
    return { enabled: value?.enabled === true, page: datedPageSettings(value?.page), events, cancelledDates, series, calendarUrl: "/events.ics" };
  } catch { return { enabled: false, page: null, events: [], cancelledDates: [], series: {}, calendarUrl: "/events.ics" }; }
}

// Where an event's name links: the page the owner gave it, else its own page on the website, else (an event whose
// only address is where its tickets are sold) that.
export const eventHref = (event) => (event.url && event.url !== event.ticketsUrl ? event.url : event.path || event.url);

// The highlighted events (an event or series the owner marked featured), soonest first, at most six; a series counts
// once, as its next date, and is linked to its own page. Only events still to come.
export const MAX_HIGHLIGHTS = 6;
export function highlightedEvents(snapshot, { now = Date.now(), limit = MAX_HIGHLIGHTS } = {}) {
  const out = [];
  const seen = new Set();
  for (const event of [...(snapshot?.events || [])].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))) {
    if (!stillOn(event, now)) continue;
    const series = event.seriesId ? snapshot.series?.[event.seriesId] : null;
    if (!event.featured && !series?.featured) continue;
    const key = series ? `series:${event.seriesId}` : `event:${event.path || event.url || event.title + event.startAt}`;
    if (seen.has(key)) continue;
    const href = series?.featured && series.path ? series.path : eventHref(event);
    if (!href || !/^\/(?!\/)/.test(href) || seen.has(href)) continue;
    seen.add(key);
    seen.add(href);
    out.push({ title: series?.featured ? series.title || event.title : event.title, href, startAt: event.startAt, allDay: event.allDay, timeZone: event.timeZone });
    if (out.length >= limit) break;
  }
  return out;
}

// What the events menu button carries: the page and its highlighted events, or null when there are none to show.
export function eventHighlights(snapshot, { now = Date.now() } = {}) {
  if (!snapshot?.enabled || !snapshot.page) return null;
  const items = highlightedEvents(snapshot, { now });
  return items.length ? { path: snapshot.page.path, label: snapshot.page.label, items } : null;
}

// The newsletter's snapshot as far as its menu button goes.
export function newsletterSnapshot(text) {
  try {
    const value = typeof text === "string" ? (text ? JSON.parse(text) : null) : text;
    return value && typeof value === "object" ? { enabled: value.enabled === true, nav: value.nav && typeof value.nav === "object" ? { label: line(value.nav.label, 40) } : null } : null;
  } catch { return null; }
}

// The menu buttons modules asked for: the dated items page, the newsletter, the FAQ page - each under the owner's
// own words for it.
export function moduleNavLinks({ events = null, newsletter = null, faq = null } = {}) {
  const links = [];
  if (events?.enabled && events.page?.nav === "button") links.push({ id: "dated-items", title: events.page.label, href: events.page.path });
  const newsletterLabel = line(newsletter?.nav?.label, 40);
  if (newsletter?.enabled && newsletterLabel) links.push({ id: "newsletter", title: newsletterLabel, href: "/newsletter/" });
  if (faq?.enabled && faq.page?.nav === "button") links.push({ id: "faq", title: faq.page.label, href: "/faq/" });
  return links;
}

const when = (event, language) => {
  const start = new Date(event.startAt);
  const end = event.endAt ? new Date(event.endAt) : null;
  // An all-day item is a day, not a moment: its day is read as written, not moved into a time zone.
  const options = { timeZone: event.allDay ? "UTC" : event.timeZone };
  const dateWords = { ...options, weekday: "short", month: "short", day: "numeric" };
  const timeWords = { ...options, hour: "numeric", minute: "2-digit" };
  let date, time = "";
  try {
    date = new Intl.DateTimeFormat(language, dateWords).format(start);
    if (!event.allDay) time = new Intl.DateTimeFormat(language, timeWords).format(start);
    if (end && !event.allDay && end.getTime() - start.getTime() < 24 * 3600 * 1000) time += ` – ${new Intl.DateTimeFormat(language, timeWords).format(end)}`;
    else if (end && (event.allDay || end.getTime() - start.getTime() >= 24 * 3600 * 1000)) {
      const last = new Intl.DateTimeFormat(language, dateWords).format(end);
      if (end.getTime() > start.getTime() && last !== date) date += ` – ${last}`;
    }
  } catch { date = event.startAt.slice(0, 10); }
  // Plain spaces: some ICU builds put a narrow no-break space before AM and PM, which reads the same and tests differently.
  return { date: date.replace(/[\u202f\u00a0]/g, " "), time: time.replace(/[\u202f\u00a0]/g, " ") };
};

const shortWhen = (event, language) => {
  try {
    return new Intl.DateTimeFormat(language, { timeZone: event.allDay ? "UTC" : event.timeZone, weekday: "short", month: "short", day: "numeric" }).format(new Date(event.startAt)).replace(/[\u202f\u00a0]/g, " ");
  } catch { return String(event.startAt).slice(0, 10); }
};

// The filled button and the coloured band use the website's primary colour only when it also names the colour that
// reads on it (--color-on-primary): each of --ww-fill-bg and --ww-fill-fg names both, so a website that lacks either
// leaves both unset (an older or copied website's own CSS) and gets the outlined button and the dark band instead.
const STYLE = `<style>.ww-dated{--ww-fill-bg:color-mix(in srgb,var(--color-primary) 100%,var(--color-on-primary) 0%);--ww-fill-fg:color-mix(in srgb,var(--color-on-primary) 100%,var(--color-primary) 0%);--ww-pill:999px;--ww-r:var(--radius,.4rem);--ww-br:var(--radius,.4rem);--ww-line:var(--color-line,color-mix(in srgb,currentColor 24%,transparent));--ww-quiet:var(--color-muted,inherit);--ww-mark:var(--color-accent,var(--color-primary,currentColor));box-sizing:border-box;max-width:68rem;margin:0 auto;padding:clamp(1.5rem,4vw,3rem) 1rem clamp(2.5rem,6vw,4rem)}
body[class*="button-shape-square"] .ww-dated{--ww-r:0;--ww-br:0;--ww-pill:0}
body[class*="button-shape-pill"] .ww-dated{--ww-br:999px}
.ww-dated-list{list-style:none;margin:0;padding:0}
.ww-dated-item{display:grid;grid-template-columns:9rem minmax(0,1fr);grid-template-areas:"when body";gap:.5rem clamp(1.25rem,3vw,2.25rem);align-items:start;margin:0;padding:1.6rem 0;border-top:1px solid var(--ww-line)}
.ww-dated-item:last-child{border-bottom:1px solid var(--ww-line)}
.ww-dated-item[id]{scroll-margin-top:calc(var(--ww-header-height,6rem) + 1rem)}
.ww-dated-item.has-picture{grid-template-columns:9rem minmax(0,1fr) minmax(8rem,15rem)}
.ww-dated-item.has-picture{grid-template-areas:"when body pic"}
.ww-dated-when{grid-area:when;font-weight:700;font-size:1.1rem;line-height:1.3}.ww-dated-when small{display:block;margin-top:.15rem;font-size:.92rem;font-weight:400;color:var(--ww-quiet)}
.ww-dated-item>div:not(.ww-dated-when){grid-area:body;min-width:0}
.ww-dated-item h2{margin:0;color:inherit;font-size:clamp(1.25rem,1.1rem + .7vw,1.65rem);line-height:1.2}
.ww-dated a{color:inherit}.ww-dated-item h2 a{display:inline-flex;align-items:center;min-height:44px;text-decoration:underline;text-decoration-thickness:2px;text-decoration-color:var(--ww-mark);text-underline-offset:.22em}
.ww-dated-map,.ww-dated-feed a,.ww-dated-item p a:not([data-ww-event-tickets]){text-decoration:underline;text-decoration-thickness:2px;text-decoration-color:var(--ww-mark);text-underline-offset:.22em}
.ww-dated-item h2 a:hover,.ww-dated-item h2 a:focus-visible{text-decoration-thickness:3px}
.ww-dated a:focus-visible{outline:3px solid currentColor;outline-offset:3px}
.ww-dated-item p{margin:.5rem 0 0;max-width:40rem}.ww-dated-where{display:flex;flex-wrap:wrap;align-items:center;gap:0 .6rem;color:var(--ww-quiet);font-size:.97rem}
.ww-dated-map{display:inline-flex;align-items:center;min-height:44px;white-space:nowrap}.ww-dated-empty{font-style:italic}
.ww-dated-item p.ww-dated-repeats{display:inline-block;margin-top:.45rem;padding:.1rem .8rem;border:1px solid var(--ww-line);border-radius:var(--ww-pill);font-size:.88rem;font-style:normal}
.ww-dated-item p.ww-dated-off{display:inline-block;margin-top:.45rem;padding:.1rem .85rem;border:2px solid var(--ww-mark);border-radius:var(--ww-pill);font-size:.85rem;font-weight:700}
.ww-dated-item>div:not(.ww-dated-when)>p:not([class]){display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.ww-dated-item p.ww-dated-tickets{margin-top:.7rem}
.ww-dated-tickets a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:.5rem 1.4rem;border:2px solid var(--ww-fill-bg,currentColor);border-radius:var(--ww-br);background:var(--ww-fill-bg,transparent);color:var(--ww-fill-fg,inherit);font-weight:700;text-decoration:none;transition:transform .15s ease}
.ww-dated-tickets a:hover{transform:translateY(-1px)}
.ww-dated-picture{grid-area:pic;margin:0}.ww-dated-picture img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--ww-r)}
.ww-dated-item.is-cancelled h2{text-decoration:line-through}.ww-dated-item.is-cancelled .ww-dated-picture img{filter:grayscale(1)}
.ww-dated-past{margin-top:2.5rem}.ww-dated-past summary{display:flex;align-items:center;min-height:44px;cursor:pointer;font-weight:700;font-size:1.1rem}
.ww-dated-feed{margin:1.5rem 0 0;font-size:.97rem}.ww-dated-feed a{display:inline-flex;align-items:center;min-height:44px}
.ww-dated-coming{margin:0 0 2.25rem}.ww-dated-coming h2{margin:0 0 .75rem;font-size:1.1rem;line-height:1.3}
.ww-dated-coming ul{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr));gap:.75rem;margin:0;padding:0;list-style:none}
.ww-dated-coming li{margin:0}
.ww-dated-coming a{display:flex;flex-direction:column;justify-content:center;box-sizing:border-box;height:100%;min-height:44px;padding:.8rem 1.1rem;border:1px solid var(--ww-line);border-radius:var(--ww-r);background:var(--color-surface,transparent);color:inherit;font-weight:700;line-height:1.3;text-decoration:none}
.ww-dated-coming a:hover,.ww-dated-coming a:focus-visible{border-color:currentColor}.ww-dated-coming small{margin-top:.15rem;font-size:.88rem;font-weight:400;color:var(--ww-quiet)}
@media(prefers-reduced-motion:reduce){.ww-dated-tickets a{transition:none}.ww-dated-tickets a:hover{transform:none}}
@media(max-width:720px){.ww-dated-item,.ww-dated-item.has-picture{grid-template-columns:minmax(0,1fr);grid-template-areas:"when" "body";padding:1.4rem 0}.ww-dated-item.has-picture{grid-template-areas:"pic" "when" "body"}.ww-dated-picture img{aspect-ratio:16/9}}
.ww-dated{max-width:none;padding:0 0 clamp(2.5rem,6vw,4rem)}
.ww-dated>*{box-sizing:border-box;width:100%;max-width:68rem;margin-left:auto;margin-right:auto;padding-left:1rem;padding-right:1rem}
.ww-dated>.ww-collection-head{max-width:none;margin:0 0 clamp(1.5rem,3vw,2.5rem);padding:clamp(1.75rem,4vw,3rem) max(1rem,calc((100% - 66rem)/2)) 0}
.ww-dated>.ww-collection-head h1{margin:0;color:inherit}
body.ww-header-overlay .ww-dated>.ww-collection-head{padding-top:clamp(9rem,16vw,11.5rem);padding-bottom:clamp(1.75rem,4vw,3rem);margin-bottom:clamp(1.5rem,3vw,2.5rem);background:var(--ww-fill-bg,#1d1c1a);color:var(--ww-fill-fg,#fff)}
.ww-dated>.ww-dated-list,.ww-dated>.ww-dated-past,.ww-dated>.ww-dated-coming,.ww-dated>.ww-dated-feed,.ww-dated>.ww-dated-empty{padding-left:1rem;padding-right:1rem}</style>`;

const WORDS = {
  en: { none: "Nothing is scheduled right now. Check back soon.", past: "Past", feed: "Add these dates to your calendar", members: "Members: sign in to reply", tickets: "Get tickets", map: "Map",
    cancelled: "Cancelled", coming: "Coming up", dates: "All dates", more: "more" },
  tr: { none: "Şu anda planlanmış bir şey yok. Yakında tekrar bakın.", past: "Geçmiş", feed: "Bu tarihleri takviminize ekleyin", members: "Üyeler: yanıt vermek için giriş yapın", tickets: "Bilet alın", map: "Harita",
    cancelled: "İptal edildi", coming: "Yaklaşanlar", dates: "Tüm tarihler", more: "daha fazla" },
  de: { none: "Derzeit ist nichts geplant. Schauen Sie bald wieder vorbei.", past: "Vergangene", feed: "Diese Termine in Ihren Kalender übernehmen", members: "Mitglieder: zum Antworten anmelden", tickets: "Tickets holen", map: "Karte",
    cancelled: "Abgesagt", coming: "Demnächst", dates: "Alle Termine", more: "mehr" },
  es: { none: "No hay nada programado por ahora. Vuelva pronto.", past: "Pasados", feed: "Añadir estas fechas a su calendario", members: "Socios: inicia sesión para responder", tickets: "Conseguir entradas", map: "Mapa",
    cancelled: "Cancelado", coming: "Próximamente", dates: "Todas las fechas", more: "más" },
  fr: { none: "Rien n'est prévu pour le moment. Revenez bientôt.", past: "Passés", feed: "Ajouter ces dates à votre agenda", members: "Membres : connectez-vous pour répondre", tickets: "Obtenir des billets", map: "Plan",
    cancelled: "Annulé", coming: "À venir", dates: "Toutes les dates", more: "plus" }
};

// A repeating event with more than this many dates to come is one entry on the list (its next date, its pattern, a
// link to its own page); a date changed on its own, highlighted or cancelled still shows on its own.
export const SERIES_LIST_DATES = 3;

// The page's content: upcoming items first, the recent past under a heading the reader can open, and the calendar
// feed while anything is coming. Plain, semantic markup in the website's own fonts and colours; the list carries the platform's dated-items
// marks so the editor and the detector know it for what it is. comingUp: the highlighted events in a strip above the
// list, for a website whose menu has nowhere to show them.
export function renderDatedFragment(snapshot, { language = "en", now = Date.now(), comingUp = false } = {}) {
  const words = WORDS[String(language).split("-")[0]] || WORDS.en;
  const page = snapshot.page;
  const series = snapshot.series || {};
  const sorted = [...snapshot.events].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  const upcoming = sorted.filter((event) => stillOn(event, now));
  const past = sorted.filter((event) => !stillOn(event, now)).slice(-12).reverse();
  // A series with more than SERIES_LIST_DATES dates to come is one entry: its next date stands for it.
  const coming = new Map();
  for (const event of upcoming) if (event.seriesId) coming.set(event.seriesId, [...(coming.get(event.seriesId) || []), event]);
  // One with no page of its own folds the same way, under its line.
  const collapsed = new Set([...coming].filter(([id, dates]) => dates.length > SERIES_LIST_DATES && (series[id]?.path || series[id]?.line)).map(([id]) => id));
  const standing = new Map([...collapsed].map((id) => [id, coming.get(id)[0]]));
  const shown = [];
  for (const event of upcoming) {
    if (!event.seriesId || !collapsed.has(event.seriesId)) shown.push(event);
    else if (standing.get(event.seriesId) === event) shown.push({ ...event, standsFor: event.seriesId });
    else if (event.changed || event.featured) shown.push(event);
  }
  for (const event of snapshot.cancelledDates || []) if (stillOn(event, now)) shown.push({ ...event, off: true });
  shown.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  // An item still to come that sells tickets says so with its own link, whatever its title links to. The link's
  // name carries the item's title, so a list of them reads apart to someone hearing the links alone.
  // An item whose every kind of ticket is for members (the snapshot's tickets.membersOnly) has nothing to buy here: its
  // link is the members' way in, the account page, as on the event's own page (event-page-site.js).
  const tickets = (event) => {
    if (!event.ticketsUrl || !stillOn(event, now) || event.off) return "";
    const [href, said] = event.membersOnly ? ["/_account/", words.members] : [event.ticketsUrl, words.tickets];
    return `<p class="ww-dated-tickets"><a href="${escape(href)}" aria-label="${escape(`${said}: ${event.title}`)}" data-ww-event-tickets${event.membersOnly ? " data-ww-event-members" : ""}>${escape(said)}</a></p>`;
  };
  // A Map link opens the place in the visitor's own maps. The link's name carries the place, so a list of them reads apart.
  const map = (event) => (event.mapUrl
    ? `<a class="ww-dated-map" href="${escape(event.mapUrl)}" target="_blank" rel="noopener" aria-label="${escape(`${words.map}: ${event.location || event.title}`)}" data-ww-event-map>${escape(words.map)}</a>` : "");
  const crops = [];
  // Each line's id once (a kept address of a page turned off goes to it): an event's own, else, on the first of its
  // dates drawn, its repeating event's.
  const anchored = new Set();
  const anchorOf = (event, group) => {
    const id = group ? group.line : event.line || (event.seriesId ? series[event.seriesId]?.line : "");
    if (!id || anchored.has(id)) return "";
    anchored.add(id);
    return id;
  };
  const item = (event) => {
    const { date, time } = when(event, language);
    const group = event.standsFor ? series[event.standsFor] : null;
    const name = group ? group.title || event.title : event.title;
    const href = group ? group.path || eventHref(event) : eventHref(event);
    const title = href ? `<a href="${escape(href)}">${escape(name)}</a>` : escape(name);
    // The picture is the event's; its name is beside it, so it is not read out twice.
    let picture = "";
    if (event.imageUrl) {
      const crop = event.imageCrop ? ` ww-dated-crop-${crops.push(event.imageCrop)}` : "";
      picture = `<figure class="ww-dated-picture${crop}"><img src="${escape(event.imageUrl)}" alt="" loading="lazy" decoding="async"></figure>`;
    }
    const classes = ["ww-dated-item", picture ? "has-picture" : "", event.off ? "is-cancelled" : ""].filter(Boolean).join(" ");
    const anchor = anchorOf(event, group);
    return `<li class="${classes}"${anchor ? ` id="${escape(anchor)}"` : ""}><div class="ww-dated-when"><time datetime="${escape(event.startAt)}">${escape(date)}</time>${time ? `<small>${escape(time)}</small>` : ""}</div>`
      + `<div><h2>${title}</h2>${event.off ? `<p class="ww-dated-off">${escape(words.cancelled)}</p>` : ""}${group?.sentence ? `<p class="ww-dated-repeats">${escape(group.sentence)}</p>` : ""}`
      + `${event.location || event.mapUrl ? `<p class="ww-dated-where">${escape(event.location)}${map(event)}</p>` : ""}${event.description && !event.off ? `<p>${escape(event.description.slice(0, 400))}</p>` : ""}${tickets(event)}</div>${picture}</li>`;
  };
  const highlights = comingUp ? highlightedEvents(snapshot, { now }) : [];
  const strip = highlights.length ? `<section class="ww-dated-coming" aria-labelledby="ww-dated-coming"><h2 id="ww-dated-coming">${escape(words.coming)}</h2><ul>`
    + highlights.map((entry) => `<li><a href="${escape(entry.href)}">${escape(entry.title)}<small>${escape(shortWhen(entry, language))}</small></a></li>`).join("") + "</ul></section>" : "";
  const listed = shown.length ? `<ul class="ww-dated-list">${shown.map(item).join("")}</ul>` : `<p class="ww-dated-empty">${escape(words.none)}</p>`;
  const before = past.length ? `<details class="ww-dated-past"><summary>${escape(words.past)}</summary><ul class="ww-dated-list">${past.map(item).join("")}</ul></details>` : "";
  const body = `<section class="ww-dated" data-ww-event-list data-ww-events-src="/api/events" data-ww-dated-page>`
    + `<header class="ww-collection-head"><h1>${escape(page.label)}</h1></header>` + strip + listed + before
    + `${shown.length ? `<p class="ww-dated-feed"><a href="${escape(snapshot.calendarUrl)}">${escape(words.feed)}</a></p>` : ""}</section>`;
  // An owner's crop of a picture, as rules of the page's own: a website's pages take no style attributes.
  const cropRules = crops.map((crop, index) => `.ww-dated-crop-${index + 1} img{object-position:${Math.max(0, Math.min(100, crop.x))}% ${Math.max(0, Math.min(100, crop.y))}%}`).join("");
  return { head: cropRules ? STYLE.replace("</style>", `${cropRules}</style>`) : STYLE, body };
}

// Whether the website's own header links to the events page: a menu with no link and no button for it has nowhere to
// show the highlighted events, so the page shows them itself.
const headerTargets = (html) => {
  const header = /<header\b[\s\S]*?<\/header>/i.exec(String(html || ""))?.[0] || "";
  return new Set([...header.matchAll(/\shref\s*=\s*["']([^"']*)["']/gi)].map((match) => hrefPath(match[1].replace(/&amp;/g, "&")))
    .filter(Boolean).map((target) => (target.endsWith("/") ? target : `${target}/`)));
};
// Whether addModuleNav finds a place in this header for the highlighted events, read the way it reads the header: a
// menu list (header nav ul, ul.nav-list, ul#primary-nav) for the button it adds, or the website's own link to the
// events page inside such a menu or inside a folder of it (ul.nav-submenu). A link anywhere else in the header (a
// call-to-action button, a logo) is no place: nothing hangs after it.
const LIST_OPEN = /<ul\b[^>]*(?:\bclass\s*=\s*["'][^"']*\b(?:nav-list|nav-submenu)\b[^"']*["']|\bid\s*=\s*["']primary-nav["'])[^>]*>/gi;
const linksIn = (html) => new Set([...String(html).matchAll(/\shref\s*=\s*["']([^"']*)["']/gi)].map((match) => hrefPath(match[1].replace(/&amp;/g, "&")))
  .filter(Boolean).map((target) => (target.endsWith("/") ? target : `${target}/`)));
export function headerHasMenuPlace(html, path, { button = false } = {}) {
  const header = /<header\b[\s\S]*?<\/header>/i.exec(String(html || ""))?.[0] || "";
  const navs = [...header.matchAll(/<nav\b[\s\S]*?<\/nav>/gi)].map((match) => match[0]);
  // A list's links up to its first </ul>: a list with a list inside it is read only to the inner one's end, which errs
  // towards showing the strip as well (never towards showing the events nowhere).
  const lists = [...header.matchAll(LIST_OPEN)].map((match) => {
    const end = header.indexOf("</ul>", match.index);
    return header.slice(match.index, end < 0 ? header.length : end);
  });
  const hasList = navs.some((nav) => /<ul\b/i.test(nav)) || lists.length > 0;
  if (button && hasList && !headerTargets(html).has(path)) return true;
  return [...navs, ...lists].some((part) => linksIn(part).has(path));
}

// Serves the dated items page at the address the owner chose, or null for any other request so the website
// answers it. shell(path) is the website's own page at path, which lends its header, footer and styles; a website
// that has a page of its own at that address keeps it (it was built with the list on it).
// additions answers the website's page additions (parsePageAdditions), read only for a page that is drawn here.
export async function serveDatedPage(request, snapshot, { shell, language = "en", now = Date.now(), additions = null } = {}) {
  const page = snapshot?.enabled ? snapshot.page : null;
  if (!page || !["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  const path = (() => { try { return decodeURI(url.pathname); } catch { return url.pathname; } })();
  if (path === page.path.slice(0, -1)) return new Response(null, { status: 301, headers: { location: `${page.path}${url.search}`, "cache-control": "public, max-age=300" } });
  if (path !== page.path) return null;
  const own = shell ? await Promise.resolve().then(() => shell(path)).catch(() => null) : null;
  if (own?.ok && (own.headers.get("content-type") || "").includes("text/html")) return own;
  await own?.body?.cancel?.();
  let home = shell ? await Promise.resolve().then(() => shell("/")).catch(() => null) : null;
  // Highlighted events with no place in the menu (no menu list for the button, and no link to the events page in the
  // menu) are shown on the page.
  let comingUp = false;
  if (highlightedEvents(snapshot, { now }).length) {
    if (home?.ok && (home.headers.get("content-type") || "").includes("text/html")) {
      const text = await home.text();
      comingUp = !headerHasMenuPlace(text, page.path, { button: page.nav === "button" });
      home = new Response(text, home);
    } else comingUp = true;
  }
  const fragment = renderDatedFragment(snapshot, { language, now, comingUp });
  if (home?.ok && (home.headers.get("content-type") || "").includes("text/html")) {
    const added = pageAdditions(await Promise.resolve().then(() => additions?.()).catch(() => null), { kind: "events", values: { title: page.title || page.label,
      summary: page.description || "", url: `${url.origin}${page.path}`, language, origin: url.origin } });
    const composed = composeCollectionPage(home, fragment, { title: page.title || page.label, summary: page.description || "", origin: url.origin, canonical: `${url.origin}${page.path}`, additions: added });
    composed.headers.set("x-ww-dated-page", "1");
    return request.method === "HEAD" ? new Response(null, composed) : composed;
  }
  await home?.body?.cancel?.();
  return new Response(request.method === "HEAD" ? null : `<!doctype html><html lang="${escape(language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(page.title || page.label)}</title>${page.description ? `<meta name="description" content="${escape(page.description)}">` : ""}${fragment.head}<style>body.ww-dated-plain{margin:0;font-family:system-ui,sans-serif;color:#1f2328;background:#fff}</style></head><body class="ww-dated-plain"><main>${fragment.body}</main></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}

function navigationClass(value) {
  return String(value || "").split(/\s+/).filter((token) => /^[a-zA-Z0-9_-]+$/.test(token)
    && !["active", "current", "selected", "is-active", "is-current"].includes(token)).join(" ");
}
const hrefPath = (value) => { try { return new URL(String(value || ""), "https://site.invalid").pathname; } catch { return ""; } };

// The events drop-down wears the website's own colours where it has them (the locked tokens), and the date of each
// highlighted event sits under its name. A website with no tokens keeps the store drop-down's own look.
const MENU_STYLE = `<style>li:has(>.ww-store-submenu .ww-store-submenu-when){--ww-store-menu-bg:var(--color-surface,#fff);--ww-store-menu-text:var(--color-ink,#1f2328);--ww-store-menu-border:var(--color-line,rgba(0,0,0,.12));--ww-store-menu-radius:var(--radius,8px);--ww-store-menu-hover:color-mix(in srgb,var(--color-ink,#1f2328) 9%,transparent)}`
  + `.ww-store-submenu-when{display:block;margin-top:.1rem;font-size:.85em;font-variant-numeric:tabular-nums;color:var(--color-muted,inherit)}.ww-store-submenu a{line-height:1.3}.ww-store-submenu .ww-store-submenu-all{font-weight:700}</style>`;

// The highlighted events as the store's own drop-down (a button and a list, scripts/commerce/commerce-store-runtime.mjs
// storeMenus opens, closes and fits it; /shop.css styles it). all: the list starts with a link to the events page, for
// a button the platform added; under the website's own link to the page it needs none.
function highlightMarkup(highlights, { pathname, all, language = "en" }) {
  const items = highlights.items.map((item) => `<li><a href="${escape(item.href)}"${pathname === item.href ? ' aria-current="page"' : ""}>${escape(item.title)} <span class="ww-store-submenu-when">${escape(shortWhen(item, language))}</span></a></li>`).join("");
  return `<button type="button" class="ww-store-toggle" aria-expanded="false" aria-label="${escape(`${highlights.label}: ${(WORDS[String(language).split("-")[0]] || WORDS.en).more}`)}"><span aria-hidden="true"></span></button>`
    + `<ul class="ww-store-submenu">${all ? `<li><a class="ww-store-submenu-all" href="${escape(highlights.path)}">${escape(highlights.label)}</a></li>` : ""}${items}</ul>`;
}

// Adds buttons to the website's menu while the page is served, copying the item and link classes the menu already
// uses so a new button looks like the others. A menu that already links to an address gets no second button for it.
//
// highlights (eventHighlights): the events the owner highlighted, under the events page's place in the menu
// (docs/collections/event-pages.md, "Menu highlights"):
// - a button added here for the events page carries them as the store's drop-down;
// - where the header already links the events page, the drop-down hangs after that link (every copy of it, as a phone
//   menu repeats the header's), the way the store's hangs under the owner's chosen link;
// - where that link sits in a folder of the header (a copied menu's details.nav-folder > ul.nav-submenu), they are added
//   to that folder's own list after its links, in its own classes, never as a second drop-down;
// - with no link and no button, nothing is added to the menu (the events page shows them instead).
// An event the header already links is not offered twice.
export function addModuleNav(response, links, { pathname = "/", highlights = null, language = "en" } = {}) {
  const wanted = (Array.isArray(links) ? links : []).filter((link) => /^\/[a-z0-9-]+\/$/.test(String(link?.href || "")) && line(link?.title, 40)).slice(0, 6);
  const shown = highlights && PAGE_PATH.test(String(highlights.path || "")) && Array.isArray(highlights.items)
    ? { path: highlights.path, label: line(highlights.label, 40), items: highlights.items.filter((item) => /^\/(?!\/)/.test(String(item?.href || "")) && line(item?.title, 200)).slice(0, MAX_HIGHLIGHTS) } : null;
  if ((!wanted.length && !shown?.items.length) || typeof HTMLRewriter === "undefined") return response;
  if (!shown?.items.length) return navRewrite(response, wanted, null, new Set(), { pathname, language });
  // The highlights need the whole header read first: whether it has a place for them at all (its own link to the
  // events page, or the button added here), and which events it already links further along.
  const { readable, writable } = new TransformStream();
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  (async () => {
    try {
      const html = await response.text();
      const targets = headerTargets(html);
      const button = wanted.some((link) => link.id === "dated-items" && link.href === shown.path) && !targets.has(shown.path);
      const placed = button || targets.has(shown.path) ? { ...shown, items: shown.items.filter((item) => !targets.has(item.href.endsWith("/") ? item.href : `${item.href}/`)) } : null;
      const out = navRewrite(new Response(html, { status: response.status, headers }), wanted, placed?.items.length ? placed : null, targets, { pathname, language });
      await out.body.pipeTo(writable);
    } catch (error) { await writable.abort(error).catch(() => {}); }
  })();
  return new Response(readable, { status: response.status, statusText: response.statusText, headers });
}

function navRewrite(response, wanted, shown, preLinked, { pathname, language }) {
  const hasHighlights = Boolean(shown?.items.length);
  let siteHeader = "pending", contentStarted = false, menu = "pending", itemClass = null, linkClass = null;
  const linked = new Set(preLinked);
  const offered = () => ({ ...shown, items: shown.items.filter((item) => !linked.has(item.href)) });
  const markup = () => wanted.filter((link) => !linked.has(link.href)).map((link) => {
    const current = pathname === link.href || pathname === link.href.slice(0, -1) ? ' aria-current="page"' : "";
    const dropping = hasHighlights && link.id === "dated-items" && link.href === shown.path && offered().items.length;
    const classes = [itemClass, dropping ? "ww-store-menu" : ""].filter(Boolean).join(" ");
    return `<li${classes ? ` class="${classes}"` : ""} data-ww-module-nav="${escape(link.id || "")}"><a${linkClass ? ` class="${linkClass}"` : ""} href="${escape(link.href)}"${current}>${escape(line(link.title, 40))}</a>`
      + `${dropping ? highlightMarkup(offered(), { pathname, all: true, language }) : ""}</li>`;
  }).join("");
  const inMenu = () => siteHeader === "open" && menu === "open";
  const folders = [];
  const isEventsPage = (target) => hasHighlights && (target === shown.path || target === shown.path.slice(0, -1));
  let rewriter = new HTMLRewriter();
  if (hasHighlights) rewriter = rewriter.on("head", { element(element) { element.prepend(`<link rel="stylesheet" href="/shop.css">${MENU_STYLE}`, { html: true }); } });
  return rewriter.on("main, article", { element() { contentStarted = true; } })
    .on("header", { element(element) {
      if (siteHeader !== "pending" || contentStarted) return;
      siteHeader = "open";
      element.onEndTag(() => { siteHeader = "closed"; });
    } })
    .on("header nav ul, header ul.nav-list, header ul#primary-nav", { element(element) {
      if (siteHeader !== "open" || menu !== "pending") return;
      menu = "open";
      element.onEndTag((end) => {
        menu = "closed";
        const html = markup();
        if (html) end.before(html, { html: true });
      });
    } })
    .on("header nav ul > li, header ul.nav-list > li, header ul#primary-nav > li", { element(element) {
      if (inMenu() && itemClass === null && !folders.length) itemClass = navigationClass(element.getAttribute("class"));
    } })
    .on("header nav ul > li > a, header ul.nav-list > li > a, header ul#primary-nav > li > a", { element(element) {
      if (inMenu() && linkClass === null && !folders.length) linkClass = navigationClass(element.getAttribute("class"));
    } })
    // A folder of the header's menu: its own list, its items' classes, the links it has.
    .on("header ul.nav-submenu", { element(element) {
      if (siteHeader !== "open" || !hasHighlights) return;
      const folder = { events: false, itemClass: null, linkClass: null };
      folders.push(folder);
      element.onEndTag((end) => {
        folders.splice(folders.indexOf(folder), 1);
        if (!folder.events) return;
        // Every copy of the folder (a phone menu repeats the header's) gets them; none it already links.
        const items = offered().items;
        if (items.length) end.before(items.map((item) => `<li${folder.itemClass ? ` class="${folder.itemClass}"` : ""} data-ww-event-highlight><a${folder.linkClass ? ` class="${folder.linkClass}"` : ""} href="${escape(item.href)}"${pathname === item.href ? ' aria-current="page"' : ""}>${escape(item.title)}</a></li>`).join(""), { html: true });
      });
    } })
    .on("header ul.nav-submenu > li", { element(element) {
      const folder = folders[folders.length - 1];
      if (folder && folder.itemClass === null) folder.itemClass = navigationClass(element.getAttribute("class"));
    } })
    .on("header ul.nav-submenu > li > a", { element(element) {
      const folder = folders[folders.length - 1];
      if (folder && folder.linkClass === null) folder.linkClass = navigationClass(element.getAttribute("class"));
    } })
    .on("header a[href]", { element(element) {
      if (siteHeader !== "open") return;
      const target = hrefPath(element.getAttribute("href"));
      for (const link of wanted) if (target === link.href || target === link.href.slice(0, -1)) linked.add(link.href);
      if (hasHighlights) linked.add(target.endsWith("/") ? target : `${target}/`);
      if (!isEventsPage(target)) return;
      if (folders.length) { folders[folders.length - 1].events = true; return; }
    } })
    // The website's own link to the events page, in its menu: the drop-down hangs after it.
    .on("header nav a[href], header ul.nav-list a[href], header ul#primary-nav a[href]", { element(element) {
      if (siteHeader !== "open" || folders.length || !isEventsPage(hrefPath(element.getAttribute("href")))) return;
      const items = offered();
      if (items.items.length) element.after(highlightMarkup(items, { pathname, all: false, language }), { html: true });
    } })
    .transform(response);
}
