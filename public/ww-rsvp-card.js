// The invitation card a guest opens (docs/invitations/invitations.md): drawn the same way on the website's /rsvp/ page
// (public/ww-rsvp.js) and in the owner's card designer (public/invitations/invitations.js), so the owner sees exactly what
// guests will see. Also read by the platform (src/invitations/invitation-rules.js) for the lists of designs, openings,
// effects and fonts a card may name, so the three never disagree.
//
// A card is plain data ({design, opening, effect, font, type, colours, monogram, picture, art, words}); drawCard builds
// it out of elements with text nodes only (the owner's words are never markup), and its colours go on as CSS custom
// properties through the CSSOM, which a strict style-src allows. Nothing here runs on import: the server reads the lists.
//
// Type: a design's own type is what every device already has (CARD_FONTS). A card may instead name Google Fonts
// families for its heading, body and accent lines (type, chosen in the owner's studio from public/invitations/
// card-fonts.js); their files come from the website's own address (/ww-rsvp-fonts/, served by its server from the
// platform's copy), so a guest's browser never asks anyone else for them, and each falls back to the nearest
// system type while it loads or where it lacks a letter.
//
// Art: a picture the designer made for the card itself (a frame of flowers, a painted background, a drawing of the
// venue), apart from the owner's own photograph (picture).
//
// Movement: the opening (an envelope that opens, a wax seal that breaks, curtains that part, a card that unfolds, or a
// rise) plays once, within a second and a half (OPENING_MS); the effect (petals, gold leaves, confetti, sparkles, snow, hearts) falls over the card on a canvas in
// front of it, as one burst that is gone within five seconds. Those are ready-made: a designed card may instead have the
// designer's own opening and effect, layers it drew over the card (ownLayer), each played once and then gone. A visitor who asked their device for less motion gets the
// card already open and still.

export const CARD_DESIGNS = Object.freeze({
  classic: { label: "Classic ivory", paper: "#fbf7ee", ink: "#2b2622", accent: "#b08d57", envelope: "#efe6d4", font: "serif" },
  deco: { label: "Art deco", paper: "#141414", ink: "#f3ead7", accent: "#c9a45c", envelope: "#0b0b0b", font: "deco" },
  garden: { label: "Garden", paper: "#f6f8f1", ink: "#2f3b2c", accent: "#6f8f5e", envelope: "#dfe8d3", font: "script" },
  modern: { label: "Modern", paper: "#ffffff", ink: "#111827", accent: "#111827", envelope: "#e5e7eb", font: "sans" },
  midnight: { label: "Midnight", paper: "#14213d", ink: "#f1f2f6", accent: "#c0c7d6", envelope: "#0d1730", font: "didone" },
  blush: { label: "Blush", paper: "#fdf3f1", ink: "#4a2c2a", accent: "#c98b86", envelope: "#f3dcd7", font: "script" }
});
export const CARD_OPENINGS = Object.freeze({
  envelope: "An envelope opens and the card slides out",
  seal: "A wax seal breaks and the card unfolds",
  curtain: "Two curtains part",
  unfold: "The card unfolds",
  rise: "The card rises into place",
  none: "No opening"
});
export const CARD_EFFECTS = Object.freeze({
  none: "Nothing",
  petals: "Falling petals",
  leaves: "Gold leaves",
  confetti: "Confetti",
  sparkles: "Sparkles",
  snow: "Snow",
  hearts: "Hearts"
});
// Type that every device already has: a card never waits on a font download, and the website's strict policy needs none.
export const CARD_FONTS = Object.freeze({
  serif: { label: "Serif", stack: 'Georgia, "Times New Roman", serif' },
  didone: { label: "Elegant", stack: '"Didot", "Bodoni 72", "Bodoni MT", "Playfair Display", Georgia, serif' },
  script: { label: "Script", stack: '"Snell Roundhand", "Apple Chancery", "Segoe Script", "Brush Script MT", "URW Chancery L", cursive' },
  deco: { label: "Deco", stack: '"Futura", "Avenir Next Condensed", "Century Gothic", "Gill Sans", "Trebuchet MS", sans-serif' },
  sans: { label: "Clean", stack: '"Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif' }
});
export const CARD_WORD_LIMITS = Object.freeze({ kicker: 120, heading: 120, body: 1200, closing: 300, button: 40 });

// ── A designed card ──────────────────────────────────────────────────────────────────────────────────────────────
// The studio's designer draws a card of its own (owner, 2026-12-01: "the assistant can build any graphic it wants for the
// card. We need to get away from stenciled items"): its own elements, SVG drawings and styles, as card.design = "custom"
// with card.custom = { tree, css }. The platform cleans what the designer wrote (src/invitations/card-design.js) into
// a tree of the elements and attributes below, and styles whose every selector sits under the card; this file checks
// the tree again as it builds it, with createElement only. The guest's words are never part of the drawing: elements
// marked data-slot are filled from the card's words in the guest's language (CARD_SLOTS), so translation, each
// household's name and the events work as on any card, and a slot the drawing left out is added under it.
// Pictures are the card's own list (card.images: the owner's photographs and the art made for it), named by number:
// <img data-image="0">, or url("ww-image:0") in the styles.
export const CARD_SLOTS = Object.freeze(["guest", "monogram", "kicker", "heading", "body", "events", "closing"]);
export const CUSTOM_HTML = Object.freeze(["div", "span", "p", "h1", "h2", "h3", "h4", "small", "strong", "em", "b", "i", "br", "hr", "ul", "ol", "li",
  "figure", "figcaption", "img", "section", "header", "footer", "svg"]);
export const CUSTOM_SVG = Object.freeze(["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "linearGradient",
  "radialGradient", "stop", "clipPath", "mask", "pattern", "symbol", "use", "text", "tspan", "textPath", "filter", "feGaussianBlur", "feTurbulence",
  "feDisplacementMap", "feColorMatrix", "feOffset", "feBlend", "feComposite", "feFlood", "feMerge", "feMergeNode", "feMorphology", "feDropShadow",
  "feSpecularLighting", "fePointLight", "feDistantLight", "feComponentTransfer", "feFuncR", "feFuncG", "feFuncB", "feFuncA", "feConvolveMatrix",
  "feDiffuseLighting", "feSpotLight", "feTile", "title", "desc"]);
export const CUSTOM_HTML_ATTRIBUTES = Object.freeze(["class", "id", "data-slot", "data-image", "alt", "aria-hidden", "role"]);
export const CUSTOM_SVG_ATTRIBUTES = Object.freeze(["class", "id", "data-slot", "aria-hidden", "role", "viewBox", "preserveAspectRatio", "d", "cx", "cy",
  "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "points", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
  "stroke-dasharray", "stroke-dashoffset", "stroke-opacity", "stroke-miterlimit", "fill-opacity", "fill-rule", "clip-rule", "opacity", "transform",
  "offset", "stop-color", "stop-opacity", "gradientUnits", "gradientTransform", "spreadMethod", "fx", "fy", "fr", "clip-path", "clipPathUnits", "mask",
  "maskUnits", "maskContentUnits", "filter", "filterUnits", "primitiveUnits", "patternUnits", "patternContentUnits", "patternTransform", "href",
  "stdDeviation", "baseFrequency", "numOctaves", "seed", "stitchTiles", "type", "values", "in", "in2", "result", "scale", "xChannelSelector",
  "yChannelSelector", "operator", "k1", "k2", "k3", "k4", "dx", "dy", "flood-color", "flood-opacity", "mode", "radius", "specularExponent",
  "specularConstant", "surfaceScale", "lighting-color", "azimuth", "elevation", "z", "text-anchor", "dominant-baseline", "font-family", "font-size",
  "font-weight", "font-style", "letter-spacing", "startOffset", "textLength", "lengthAdjust", "vector-effect", "paint-order", "pathLength",
  "focusable", "color", "tableValues", "slope", "intercept", "amplitude", "exponent", "kernelMatrix", "order", "divisor", "bias", "targetX", "targetY",
  "edgeMode", "preserveAlpha", "diffuseConstant", "kernelUnitLength", "pointsAtX", "pointsAtY", "pointsAtZ", "limitingConeAngle",
  "color-interpolation-filters", "word-spacing", "font-variant", "visibility", "side", "method", "spacing", "rotate"]);
const SVG_NS = "http://www.w3.org/2000/svg";
// What an attribute may hold: plain values only. A reference may point only inside the card (#id, url(#id)).
// A drawing's class names, less those that begin with ww (the page's own: wwc-empty hides a place, wwx and wws are a
// drawing's scope). Only those are left out; the drawing's own stay (review, 2026-12-19).
export const ownClasses = (value) => String(value ?? "").split(/\s+/).filter((name) => name && !/^ww/i.test(name)).join(" ");
// A drawing's styles apply on every screen alike: a rule under any condition (@media for a width, dark mode, a pointer or
// how much motion the guest asked for; @container; @supports, which can tell one browser from another) is left out, so
// no guest sees a card that neither the check nor the owner's preview showed (review, 2026-12-19). A card sized in cqi
// needs no breakpoints, and a guest who asked for less motion is shown each animation's last frame (is-still), as the
// check measures it. src/invitations/card-styles.js holds a card's styles to the list of what draws alike.
export const forEveryScreen = (rule) => !/@(media|supports|container)\b/i.test(String(rule));
export function safeAttribute(name, value) {
  const text = String(value ?? "");
  if (text.length > 60000 || /[<>`]|javascript:|data:|expression\s*\(|@import/i.test(text)) return false;
  if (name === "href") return /^#[A-Za-z][\w-]{0,60}$/.test(text);
  if (/url\s*\(/i.test(text)) return /^(?:[^u]|u(?!rl\s*\())*url\(\s*#[A-Za-z][\w-]{0,60}\s*\)[^()]*$/i.test(text);
  if (name === "data-slot") return CARD_SLOTS.includes(text);
  if (name === "data-image") return /^\d{1,2}$/.test(text);
  // Class names that begin with ww are the page's own (wwc-empty hides a place, wwx and wws are a drawing's scope): a
  // drawing that used them could hide words from guests that the measure and the picture still show (review, 2026-12-19).
  if (name === "class") return /^[A-Za-z0-9_\- ]{0,400}$/.test(text) && !/(?:^|\s)ww/i.test(text);
  if (name === "id") return /^[A-Za-z][\w-]{0,60}$/.test(text);
  if (name === "aria-hidden") return text === "true";
  if (name === "role") return ["img", "presentation", "none", "group"].includes(text);
  return true;
}

// Type from Google Fonts: what each kind falls back to, and the two files a face comes in (Google's own split: the
// Latin letters, and the extra Latin letters Turkish and others need), so a page loads only what its words use.
const KIND_STACKS = Object.freeze({
  serif: CARD_FONTS.serif.stack, "sans-serif": CARD_FONTS.sans.stack, display: CARD_FONTS.sans.stack, handwriting: CARD_FONTS.script.stack,
  monospace: 'ui-monospace, Menlo, Consolas, monospace'
});
export const FONT_RANGES = Object.freeze({
  latin: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
  "latin-ext": "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF"
});
const typeSlug = (family) => String(family || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const quoted = (family) => `"${String(family).replace(/["\\]/g, "")}"`;
const fontFace = (value) => (value && typeof value === "object" && /^[A-Za-z0-9 ]{1,60}$/.test(String(value.family || "")) && /^[1-9]00$/.test(String(value.weight || "")) ? value : null);
const typeRole = (card, role) => fontFace(card?.type?.[role]);
// The font files a card's type needs: [{ family, weight, url, range }], each at base + "<family>/<weight>-<subset>.woff2".
// A designed card names its faces in card.fonts (its styles use them by name); a template card in card.type.
export function cardFontFaces(card = {}, base = "/ww-rsvp-fonts/") {
  const faces = [], seen = new Set();
  const wanted = isCustom(card) ? (Array.isArray(card.fonts) ? card.fonts.slice(0, 8).map(fontFace) : []) : ["heading", "body", "accent"].map((role) => typeRole(card, role));
  for (const type of wanted) {
    if (!type || seen.has(`${type.family}|${type.weight}`)) continue;
    seen.add(`${type.family}|${type.weight}`);
    for (const subset of type.ext ? ["latin", "latin-ext"] : ["latin"]) {
      faces.push({ family: type.family, weight: Number(type.weight), url: `${base}${typeSlug(type.family)}/${type.weight}-${subset}.woff2`, range: FONT_RANGES[subset] });
    }
  }
  return faces;
}
// Adds the card's faces to the page once each; the browser fetches a file only when a letter on the page needs it.
const added = new Set();
export function loadCardFonts(card, base) {
  if (typeof FontFace !== "function" || !globalThis.document?.fonts) return;
  for (const face of cardFontFaces(card, base)) {
    if (added.has(face.url)) continue;
    added.add(face.url);
    try { document.fonts.add(new FontFace(face.family, `url(${face.url}) format("woff2")`, { weight: String(face.weight), unicodeRange: face.range, display: "swap" })); }
    catch { /* A face the browser will not take falls back to the system type. */ }
  }
}
// A card with nothing chosen yet: the classic design, the envelope, no effect.
export const CARD_DEFAULTS = Object.freeze({ design: "classic", opening: "envelope", effect: "none" });

// The card's colours and type: the design's, with the owner's own colours over them.
// Readable whatever the owner picks (docs/invitations/invitations.md): writing keeps at least 4.5:1 against what it sits
// on. A colour that falls short keeps its hue and moves toward black on light paper, or white on dark, only as far as it
// must. The accent stays as chosen where it decorates (borders, the seal, ornaments); accentText is the accent for words.
const channels = (hex) => hex.slice(1).match(/../g).map((pair) => parseInt(pair, 16));
const luminance = (hex) => {
  const [r, g, b] = channels(hex).map((value) => value / 255).map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => { const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (light + 0.05) / (dark + 0.05); };
export function readableOn(colour, background, minimum = 4.5) {
  if (contrast(colour, background) >= minimum) return colour;
  const toward = luminance(background) > 0.18 ? [0, 0, 0] : [255, 255, 255], from = channels(colour);
  for (let step = 1; step < 20; step += 1) {
    const mixed = `#${from.map((value, index) => Math.round(value + ((toward[index] - value) * step) / 20).toString(16).padStart(2, "0")).join("")}`;
    if (contrast(mixed, background) >= minimum) return mixed;
  }
  return toward[0] ? "#ffffff" : "#000000";
}

export function cardLook(card = {}) {
  const design = CARD_DESIGNS[card.design] || CARD_DESIGNS.classic;
  const colours = card.colours && typeof card.colours === "object" ? card.colours : {};
  const pick = (key) => (/^#[0-9a-f]{6}$/i.test(String(colours[key] || "")) ? String(colours[key]).toLowerCase() : design[key]);
  const font = CARD_FONTS[card.font] || CARD_FONTS[design.font] || CARD_FONTS.serif;
  const paper = pick("paper"), ink = readableOn(pick("ink"), paper), accent = pick("accent"), envelope = pick("envelope");
  // A Google family first, then the system type of its kind; without one, the design's own.
  const stack = (role, fallback) => { const type = typeRole(card, role); return type ? `${quoted(type.family)}, ${KIND_STACKS[type.kind] || fallback}` : fallback; };
  const headingFont = stack("heading", font.stack), bodyFont = stack("body", (CARD_FONTS[design.font === "deco" ? "deco" : "serif"] || CARD_FONTS.serif).stack);
  const scale = (role) => { const value = Number(typeRole(card, role)?.scale); return Number.isFinite(value) && value >= 0.7 && value <= 1.5 ? value : 1; };
  return { paper, ink, accent, envelope, accentText: readableOn(accent, paper), envelopeInk: readableOn(ink, envelope), headingFont, bodyFont,
    accentFont: typeRole(card, "accent") ? stack("accent", headingFont) : headingFont,
    headingWeight: typeRole(card, "heading")?.weight || 400, bodyWeight: typeRole(card, "body")?.weight || 400, accentWeight: typeRole(card, "accent")?.weight || 400,
    headingScale: scale("heading"), accentScale: scale("accent") };
}

// An event's day and time in words, in the guest's language: "Saturday, June 12, 2027, 5:30 PM – 11:00 PM". The day and
// times are the owner's own, as written: no time zone moves them.
const LOCALES = Object.freeze({ en: "en-US", tr: "tr-TR", es: "es-ES" });
export function eventWhen(event = {}, language = "en") {
  const locale = LOCALES[language] || LOCALES.en, parts = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(event.date || ""))) {
    parts.push(new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${event.date}T12:00:00Z`)));
  }
  const clock = (value) => (/^\d{2}:\d{2}$/.test(String(value || "")) ? new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(`2000-01-01T${value}:00Z`)) : "");
  const start = clock(event.time), end = clock(event.endTime);
  if (start) parts.push(end ? `${start} – ${end}` : start);
  return parts.join(", ");
}
export function dayWords(date, language = "en") {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))
    ? new Intl.DateTimeFormat(LOCALES[language] || LOCALES.en, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)) : "";
}

// The words in the language asked for, else in the first language the card has.
export function cardWords(card = {}, language = "") {
  const words = card.words && typeof card.words === "object" ? card.words : {};
  return words[language] || words[Object.keys(words)[0]] || {};
}

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const child of children.flat()) if (child != null && child !== false && child !== "") node.append(child);
  return node;
}
// Blank lines make paragraphs; single line breaks stay as breaks.
function paragraphs(text) {
  return String(text || "").replace(/\r\n?/g, "\n").split(/\n{2,}/).map((part) => part.trim()).filter(Boolean).map((part) => {
    const p = el("p", "wwc-body");
    part.split("\n").forEach((line, index) => { if (index) p.append(document.createElement("br")); p.append(line); });
    return p;
  });
}

// heading: the card's own title over the list. An only event of the same name says its day and place and not its name
// again.
function eventList(events, heading = "") {
  const only = Array.isArray(events) && events.length === 1 && String(events[0].name || "").trim() === String(heading || "").trim();
  return Array.isArray(events) && events.length ? el("ul", "wwc-events", events.map((event) => el("li", "wwc-event",
    only ? null : el("span", "wwc-event-name", event.name || ""), event.when ? el("span", "wwc-event-when", event.when) : null,
    event.place ? el("span", "wwc-event-place", event.place) : null))) : null;
}

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export const CUSTOM_MOTION_MS = 6000;
// How long each opening plays, and when the card itself first shows in it: a designed card's own motion (a line that
// draws itself, words that fade in) and the effect start then, so they play while it opens, not after. Owner,
// 2026-12-02: "The card opening options are too slow they dont show things right": they took 1.3 to 2.7 seconds, and a
// designed card's own motion waited for them to end, so its gold arch was missing all through the opening and took three
// seconds more to draw. Seal, curtain, unfold and rise are drawn by public/ww-rsvp-card.css; the envelope by playEnvelope.
export const OPENING_MS = Object.freeze({ envelope: 1500, seal: 800, curtain: 1050, unfold: 750, rise: 650, none: 0 });
const SHOWN_MS = Object.freeze({ envelope: 330 });
// The designer's own opening and effect (card.opening / card.effect "own", drawn in card.custom.opening / .effect).
// Owner, 2026-12-02: "I would have liked both these opening and falling graphics to be customizable too. I really dont
// like having a set of options... users should be able get some wild weird and different but creative things", "like
// what if I wanted the ballerina to dance across when the card opens". Each is a layer drawn by a designed card's rules,
// exactly over the card, played once and gone when its time is up: [least, most, when none is given] milliseconds. The
// six openings and effects above are the designer's ready-made starting points, never a list the owner picks from.
export const OWN_MOTION_MS = Object.freeze({ opening: Object.freeze([600, 4000, 2500]), effect: Object.freeze([1000, 6000, 4000]) });
export const ownMotionMs = (part, value) => {
  const [least, most, usual] = OWN_MOTION_MS[part], ms = Math.round(Number(value));
  return Number.isFinite(ms) && ms > 0 ? Math.min(most, Math.max(least, ms)) : usual;
};
// The card's own opening or effect, when it has one: { tree, css, ms, waits }.
export const ownLayer = (card = {}, part) => (isCustom(card) && card[part] === "own" && Array.isArray(card.custom?.[part]?.tree) && card.custom[part].tree.length ? card.custom[part] : null);
export const isCustom = (card = {}) => card.design === "custom" && Array.isArray(card.custom?.tree) && card.custom.tree.length > 0;

// A designed card's elements, built from its tree: only the elements and attributes allowed above, ids made the card's
// own (several cards share the studio's page), pictures from the card's list, and its slots filled with the words.
// Its styles are scoped to this drawing (styleCustom) and go on through the CSSOM, which a strict style-src allows.
let drawings = 0;
// A layer (the designer's own opening or effect, options.layer) is drawn the same way from its own tree and styles; it
// holds only one-line words (who it is for, the initials, the names), and words it has no place for stay on the card.
const LAYER_SLOTS = Object.freeze(["guest", "monogram", "kicker", "heading", "closing"]);
// Every place for words (data-slot) shows the guest's words or nothing: a place the page does not fill (paragraphs or the
// events in an SVG drawing, or in a layer of its own) is emptied, never left with words the designer wrote there, which no
// check of a day, time or place could stand behind (review, 2026-12-19).
export const fillsSlot = (slot, { inSvg = false, layer = false } = {}) => (layer ? LAYER_SLOTS : CARD_SLOTS).includes(slot) && !(inSvg && (slot === "body" || slot === "events"));
function drawCustom(host, card, words, options, design = card.custom) {
  const scope = `wwx${++drawings}`;
  const images = Array.isArray(card.images) ? card.images : [];
  // The card's drawing sits inside a box its own styles cannot name (they reach only the drawing, .__card__ and inside),
  // which holds it and everything it draws to the card (public/ww-rsvp-card.css .wwc-custom), over nothing else on the
  // page: a drawing that undid its own box's containment would otherwise cover the guest's page (review, 2026-12-19).
  // Inside, the drawing is built as it always was: its root (.wwc-drawing) is styled as the card's root was, and the
  // words it has no place for follow in it, where its styles reach them, so a card drawn before looks as it did.
  // (A sample, the studio's small drawing of one way it could go, is the owner's alone and stays one box.)
  const outer = options.layer || options.sample ? null : el("div", "wwc-custom");
  const root = el("div", `${options.layer ? "wwc-layer" : options.sample ? "wwc-custom" : "wwc-drawing"} ${scope}`);
  const filled = new Set();
  const ref = (value) => String(value).replace(/#([A-Za-z][\w-]{0,60})/g, `#${scope}-$1`);
  const fill = (node, slot) => {
    filled.add(slot);
    const text = { guest: options.guestName, monogram: card.monogram, kicker: words.kicker, heading: words.heading, closing: words.closing }[slot];
    if (slot === "body") node.replaceChildren(...paragraphs(words.body));
    else if (slot === "events") { const list = eventList(options.events); node.replaceChildren(...(list ? [list] : [])); }
    else { const value = String(text || "").trim(); node.replaceChildren(...(value ? [value] : [])); }
    // No words, no slot: hidden on the card (an empty text node is not words), and never measured as hidden words.
    if (!node.textContent.trim()) node.classList.add("wwc-empty");
  };
  const build = (item, svg) => {
    if (typeof item === "string") return document.createTextNode(item);
    if (!Array.isArray(item) || typeof item[0] !== "string") return null;
    const [tag, attributes = {}, ...children] = item;
    const inSvg = svg || tag === "svg";
    if (!(inSvg ? CUSTOM_SVG : CUSTOM_HTML).includes(tag)) return null;
    const node = inSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
    const allowed = inSvg ? CUSTOM_SVG_ATTRIBUTES : CUSTOM_HTML_ATTRIBUTES;
    for (const [name, given] of Object.entries(attributes && typeof attributes === "object" ? attributes : {})) {
      const value = name === "class" ? ownClasses(given) : given;
      if (!allowed.includes(name) || (name === "class" && !value) || !safeAttribute(name, value)) continue;
      if (name === "data-image") {
        const picture = images[Number(value)];
        if (tag !== "img" || !/^https:\/\//.test(String(picture?.src || ""))) continue;
        node.src = picture.src;
        if (!("alt" in attributes)) node.alt = String(picture.alt || "");
      }
      node.setAttribute(name, name === "id" ? `${scope}-${value}` : name === "href" || /url\s*\(/i.test(String(value)) ? ref(value) : String(value));
    }
    if (tag === "img") { if (!node.getAttribute("src")) return null; node.decoding = "async"; if (!node.hasAttribute("alt")) node.alt = ""; }
    for (const child of children) { const built = build(child, inSvg); if (built) node.append(built); }
    // Paragraphs and the events list are page text: an SVG drawing can hold only the one-line slots. A place shown twice
    // shows the same words twice.
    const slot = attributes?.["data-slot"];
    if (!options.sample && CARD_SLOTS.includes(slot)) {
      if (fillsSlot(slot, { inSvg, layer: options.layer })) fill(node, slot);
      else { node.replaceChildren(); node.classList.add("wwc-empty"); }
    }
    return node;
  };
  for (const item of design.tree) { const built = build(item, false); if (built) root.append(built); }
  // Words the drawing has no place for are not lost: they follow it, plainly. (A sample has only its own words.)
  const missing = el("div", "wwc-custom-more");
  for (const slot of options.sample || options.layer ? [] : ["kicker", "heading", "body", "events", "closing"]) {
    if (filled.has(slot)) continue;
    const node = el(slot === "heading" ? "h1" : "div", `wwc-${slot}`);
    fill(node, slot);
    if (!node.classList.contains("wwc-empty")) missing.append(node);
  }
  styleCustom(host, design.css, scope, images);
  if (missing.childNodes.length) root.append(missing);
  if (!outer) return root;
  outer.append(root);
  return outer;
}

// The drawing's styles, made its own: the platform wrote every selector under .__card__ and every animation name as
// __card__-name, which become this drawing's scope; url("ww-image:N") becomes the picture's address, and url(#id) the
// drawing's own id. Kept on the host (one sheet for the card and one for each layer of its own) so drawing it again
// replaces them, and dropped once the host has left the page (the owner's studio draws many previews and thumbnails,
// and throws each away when it draws the next).
const sheets = new Map();
function unstyle(host) {
  const kept = sheets.get(host);
  if (!kept) return;
  sheets.delete(host);
  for (const old of kept) {
    if (old.sheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== old.sheet);
    for (const rule of old.rules || []) { const index = [...rule.parent.cssRules].indexOf(rule.rule); if (index >= 0) rule.parent.deleteRule(index); }
  }
}
function sweepStyles() {
  for (const [host, kept] of sheets) if (kept.some((old) => old.shown) && !host.isConnected) unstyle(host);
}
const keepStyle = (host, kept) => sheets.set(host, [...(sheets.get(host) || []), kept]);
function styleCustom(host, css, scope, images) {
  sweepStyles();
  const rules = (Array.isArray(css) ? css : []).filter(forEveryScreen).map((rule) => String(rule)
    .replaceAll(".__card__", `.${scope}`).replaceAll("__card__-", `${scope}-`)
    .replace(/url\(\s*["']?ww-image:(\d{1,2})["']?\s*\)/g, (all, index) => (/^https:\/\/[^"\\\s)]+$/.test(String(images[Number(index)]?.src || "")) ? `url("${images[Number(index)].src}")` : "none"))
    .replace(/url\(\s*#([A-Za-z][\w-]{0,60})\s*\)/g, `url(#${scope}-$1)`));
  if (!rules.length) return;
  try {
    const sheet = new CSSStyleSheet();
    for (const rule of rules) { try { sheet.insertRule(rule, sheet.cssRules.length); } catch { /* one rule a browser cannot read is left out */ } }
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    keepStyle(host, { sheet, shown: host.isConnected });
  } catch {
    // A browser without constructed stylesheets: the rules go into the card's own stylesheet, through the CSSOM.
    const parent = [...document.styleSheets].find((sheet) => /ww-rsvp-card\.css/.test(sheet.href || ""));
    if (!parent) return;
    const added = [];
    for (const rule of rules) { try { const index = parent.insertRule(rule, parent.cssRules.length); added.push({ parent, rule: parent.cssRules[index] }); } catch { /* left out */ } }
    keepStyle(host, { rules: added, shown: host.isConnected });
  }
}

// A small drawing the studio's designer made to show the owner one way it could go (their names lettered so, colours as
// they would sit, a motif), drawn by a designed card's rules: its own words as it wrote them, no slots, no pictures, still.
// -> the drawing's element, or null when there is nothing to draw.
export function drawSample(host, sample = {}, options = {}) {
  host.replaceChildren();
  unstyle(host);
  const card = { design: "custom", custom: { tree: sample?.tree, css: sample?.css }, fonts: Array.isArray(sample?.fonts) ? sample.fonts : [], images: [] };
  if (!isCustom(card)) return null;
  loadCardFonts(card, options.fontBase ?? "/ww-rsvp-fonts/");
  const root = drawCustom(host, card, {}, { sample: true });
  root.classList.add("wwc-sample");
  host.append(root);
  fitSample(host, root);
  return root;
}
// Words of a sample that run past its edges (or touch them) are drawn smaller together, keeping their proportions, until
// they fit, down to half size; measured once its faces have loaded and whenever its place changes size. On 2026-12-02 the designer lettered
// "BUSE & STEVE" in widely spaced capitals larger than the strip could hold, and the owner would have seen "USE & STEV".
export const SAMPLE_FIT_LEAST = 0.5;
function textSpan(root) {
  let left = Infinity, right = -Infinity;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) if (rect.width) { left = Math.min(left, rect.left); right = Math.max(right, rect.right); }
  }
  return right > left ? { left, right } : null;
}
function fitSample(host, root) {
  const view = host.ownerDocument?.defaultView, fonts = host.ownerDocument?.fonts;
  if (typeof view?.ResizeObserver !== "function") return;
  const lettered = [...root.querySelectorAll("*")].filter((node) => [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim()));
  let seen = false;
  const fit = () => {
    if (!root.isConnected) { if (seen) stop(); return; }
    seen = true;
    const box = root.getBoundingClientRect(), unit = host.clientWidth / 100;
    if (!box.width || !unit) return;
    for (const node of lettered) node.style.removeProperty("font-size");
    const sizes = lettered.map((node) => parseFloat(view.getComputedStyle(node).fontSize) || 0);
    let scale = 1;
    for (let tries = 0; tries < 3; tries += 1) {
      const text = textSpan(root);
      const margin = box.width * 0.03;
      if (!text || (text.left >= box.left + margin - 1 && text.right <= box.right - margin + 1)) break;
      const next = Math.max(SAMPLE_FIT_LEAST, scale * Math.min(0.97, (box.width * 0.92) / (text.right - text.left)));
      if (next >= scale) break;
      scale = next;
      lettered.forEach((node, index) => { if (sizes[index]) node.style.setProperty("font-size", `${((sizes[index] * scale) / unit).toFixed(2)}cqi`); });
    }
  };
  const observer = new view.ResizeObserver(() => fit());
  const loaded = () => fit();
  const stop = () => { observer.disconnect(); fonts?.removeEventListener?.("loadingdone", loaded); };
  observer.observe(host);
  fonts?.addEventListener?.("loadingdone", loaded);
  fonts?.ready?.then(loaded, () => {});
}

// Whether the card waits closed for the guest to open it (an envelope, a seal, curtains) or plays as soon as it shows.
export const opensOnPress = (card = {}) => {
  const own = ownLayer(card, "opening");
  return own ? own.waits !== false : ["envelope", "seal", "curtain"].includes(CARD_OPENINGS[card.opening] ? card.opening : CARD_DEFAULTS.opening);
};

// Draws the card into host and returns { stage, open, play, stop, opensOnPress }. options:
//   guestName  - who it is addressed to, on the envelope and the card ("The Yılmaz family")
//   language   - which of the card's words to show
//   events     - [{name, when, place}] already in words, listed under the card's text
//   still      - draw it open and still (a thumbnail, or a visitor who asked for less motion)
//   page       - the effect falls over the whole window (the guest's page), not just the card's box
//   onOpened   - called once the opening has finished (the reply form shows then)
// The website's own address written on the card ("buseandsteve.us") is a link to it, in a new tab so the invitation
// stays open. Only an element whose words are exactly that address: a drawing holds no links of its own.
function linkSite(face, address) {
  const bare = (value) => String(value || "").trim().toLowerCase().replace(/^www\./, "");
  if (!bare(address)) return;
  for (const node of face.querySelectorAll("p, span, div, small, strong, em, li, figcaption, h2, h3, h4")) {
    if (node.children.length || bare(node.textContent) !== bare(address)) continue;
    const link = el("a", "wwc-site", node.textContent.trim());
    Object.assign(link, { href: "/", target: "_blank", rel: "noopener" });
    node.replaceChildren(link);
  }
}

// An envelope, a seal, curtains or the designer's own opening that waits stay closed until open() (the guest's press); the
// others play when open() is called.
export function drawCard(host, card = {}, options = {}) {
  const look = cardLook(card), words = cardWords(card, options.language);
  const ownOpening = ownLayer(card, "opening"), ownEffect = ownLayer(card, "effect");
  const opening = ownOpening ? "own" : CARD_OPENINGS[card.opening] ? card.opening : CARD_DEFAULTS.opening;
  const effect = ownEffect ? "own" : CARD_EFFECTS[card.effect] ? card.effect : "none";
  const length = ownOpening ? ownMotionMs("opening", ownOpening.ms) : OPENING_MS[opening];
  // Drawn open and unmoving (a card already seen, or a guest who asked for less motion); playing it again moves it.
  let still = options.still === true || reducedMotion();
  host.replaceChildren();
  unstyle(host);
  const monogram = String(card.monogram || "").trim();
  const custom = isCustom(card);
  const roles = ["heading", "body", "accent"].filter((role) => typeRole(card, role));
  const stage = el("div", ["wwc-stage", custom ? "wwc-design-custom" : `wwc-design-${CARD_DESIGNS[card.design] ? card.design : "classic"}`, `wwc-open-${opening}`,
    options.page ? "is-page" : "", ...(custom ? [] : roles.map((role) => `has-type-${role}`))].filter(Boolean).join(" "));
  for (const [name, value] of Object.entries({ "--wwc-paper": look.paper, "--wwc-ink": look.ink, "--wwc-accent": look.accent, "--wwc-accent-text": look.accentText,
    "--wwc-envelope": look.envelope, "--wwc-envelope-ink": look.envelopeInk, "--wwc-heading": look.headingFont, "--wwc-body": look.bodyFont,
    "--wwc-accent-font": look.accentFont, "--wwc-heading-weight": String(look.headingWeight), "--wwc-body-weight": String(look.bodyWeight),
    "--wwc-accent-weight": String(look.accentWeight), "--wwc-heading-scale": String(look.headingScale), "--wwc-accent-scale": String(look.accentScale) })) stage.style.setProperty(name, value);
  loadCardFonts(card, options.fontBase ?? "/ww-rsvp-fonts/");

  const canvas = el("canvas", "wwc-effect");
  canvas.setAttribute("aria-hidden", "true");
  const face = el("article", custom ? "wwc-card is-custom" : "wwc-card");
  face.setAttribute("aria-label", words.heading || "Invitation");
  if (custom) face.append(drawCustom(host, card, words, options));
  else {
    const picture = card.picture && /^https:\/\//.test(String(card.picture.src || "")) ? card.picture : null;
    if (picture && picture.place === "behind") {
      const back = el("img", "wwc-backdrop"); back.src = picture.src; back.alt = ""; back.decoding = "async";
      face.append(back);
    }
    face.append(el("div", "wwc-inner",
      monogram ? el("p", "wwc-monogram", monogram) : null,
      picture && picture.place !== "behind" ? (() => { const img = el("img", "wwc-picture"); img.src = picture.src; img.alt = String(picture.alt || ""); img.decoding = "async"; return img; })() : null,
      options.guestName ? el("p", "wwc-to", options.guestName) : null,
      words.kicker ? el("p", "wwc-kicker", words.kicker) : null,
      words.heading ? el("h1", "wwc-heading", words.heading) : null,
      el("div", "wwc-ornament"),
      ...paragraphs(words.body),
      eventList(options.events, words.heading),
      words.closing ? el("p", "wwc-closing", words.closing) : null
    ));
  }

  linkSite(face, options.website);

  // The closed card: what covers it until it opens. Each sits in the same grid cell as the card (public/ww-rsvp-card.css).
  const wrap = el("div", "wwc-wrap");
  let cover = null;
  if (opening === "envelope") {
    // Its parts are layers of their own, so the card itself can sit between the envelope's back and its front.
    cover = el("div", "wwc-envelope", el("div", "wwc-envelope-back"),
      el("div", "wwc-envelope-front", options.guestName ? el("p", "wwc-envelope-name", options.guestName) : null), el("div", "wwc-flap"),
      el("div", "wwc-envelope-seal", el("span", "wwc-seal-mark", monogram || "\u2665")));
  } else if (opening === "seal") {
    cover = el("div", "wwc-cover wwc-sealed", el("div", "wwc-half wwc-half-top"), el("div", "wwc-half wwc-half-bottom"),
      el("div", "wwc-seal", el("span", "wwc-seal-mark", monogram || "\u2665")));
  } else if (opening === "curtain") {
    cover = el("div", "wwc-cover wwc-curtains", el("div", "wwc-curtain wwc-curtain-left"), el("div", "wwc-curtain wwc-curtain-right"));
  }
  // The designer's own: its layers over the card, its opening covering it until pressed (when it waits), its effect over
  // everything once the card shows.
  const layers = [["opening", ownOpening], ["effect", ownEffect]].filter(([, layer]) => layer).map(([part, layer]) => {
    const box = el("div", `wwc-scene wwc-scene-${part}`);
    box.append(drawCustom(host, card, words, { ...options, layer: true }, layer));
    // Never a press on the guest's page while it plays, whatever its own styles say (inert outranks them): the effect at
    // no time, the opening once it plays (closed, a waiting opening is the card's cover and takes the press).
    box.inert = part === "effect";
    return { box, layer };
  });
  if (ownOpening && ownOpening.waits !== false) cover = layers[0].box;
  wrap.append(face);
  if (cover && !ownOpening) wrap.append(cover);
  for (const { box } of layers) { box.setAttribute("aria-hidden", "true"); wrap.append(box); }
  cover?.setAttribute("aria-hidden", "true");
  stage.append(canvas, wrap);
  host.append(stage);
  if (!custom) fitHeading(face.querySelector(".wwc-heading"));

  let drift = null, timer = 0, showing = 0, settle = 0, effecting = 0, opened = false, moving = [];
  // The card shows: a designed card's own motion plays from now, and stops six seconds later (WCAG 2.2.2: nothing keeps
  // moving beside the guest's reply without a way to stop it); the effect falls from now.
  const show = () => {
    stage.classList.add("is-shown");
    if (!still && effect === "own") effecting = setTimeout(() => stage.classList.add("is-effect-done"), ownMotionMs("effect", ownEffect.ms));
    else if (!still && effect !== "none") drift = startEffect(canvas, effect, look);
    if (custom && !still) settle = setTimeout(settleMotion, CUSTOM_MOTION_MS);
  };
  // Six seconds in, every animation of the card's own is held exactly there, as the check measures it and the email's
  // picture shows it (src/invitations/card-snapshot.js HOLD). Pausing where the timer finds it was not enough (review,
  // 2026-12-19, fifth round): motion starts a frame or more after is-shown, so the timer found it at about 5.98 s, and a
  // card that shows its words on its last step (`animation: show 6s steps(1, end) both`) left them invisible.
  const settleMotion = () => {
    stage.classList.add("is-settled");
    for (const motion of stage.getAnimations?.({ subtree: true }) || []) {
      if (!motion.effect?.target?.closest?.(".wwc-custom")) continue;
      try { motion.pause(); motion.currentTime = CUSTOM_MOTION_MS; } catch { /* a motion that cannot be held stays paused by is-settled */ }
    }
  };
  const finish = () => {
    if (opened) return;
    opened = true;
    if (!stage.classList.contains("is-shown")) { clearTimeout(showing); show(); }
    for (const animation of moving) animation.cancel();
    moving = [];
    stage.classList.add("is-open");
    options.onOpened?.();
  };
  const open = () => {
    if (stage.classList.contains("is-playing") || opened) return;
    stage.classList.add("is-playing", ...(still ? ["is-still"] : []));
    for (const { box } of layers) box.inert = true;
    if (!still && opening === "envelope") moving = playEnvelope(face, cover);
    // The opening's own length; a tab in the background never sends animationend.
    const shown = still ? 0 : SHOWN_MS[opening] || 0;
    if (shown) showing = setTimeout(show, shown); else show();
    timer = setTimeout(finish, still ? 0 : length);
  };
  if (still) { stage.classList.add("is-still", "is-playing"); show(); finish(); }
  cover?.addEventListener("click", open);
  const stop = () => { clearTimeout(timer); clearTimeout(showing); clearTimeout(settle); clearTimeout(effecting); drift?.stop(); for (const animation of moving) animation.cancel(); moving = []; };
  // Playing again from the start, for the designer's Play button; a designed card is drawn again, so its own motion
  // starts over too.
  const play = () => {
    stop(); opened = false; still = reducedMotion(); stage.classList.remove("is-playing", "is-open", "is-still", "is-shown", "is-settled", "is-effect-done");
    if (custom) {
      unstyle(host);
      face.replaceChildren(drawCustom(host, card, words, options));
      linkSite(face, options.website);
      for (const { box, layer } of layers) box.replaceChildren(drawCustom(host, card, words, { ...options, layer: true }, layer));
    }
    void stage.offsetWidth; open();
  };
  return { stage, open, play, stop, opensOnPress: !still && Boolean(cover) };
}

// The envelope, played on the card's own layers: the seal breaks and the flap opens; the card itself (drawn small enough to
// fit inside) slides up out of the envelope; the envelope drops away and the card grows to its place. The card keeps its
// place under the closed envelope, so nothing around it moves. Measured in the card's own layout (the studio scales the
// whole preview), at the press. Each part has one animation over the whole opening, so no later part overrides an
// earlier one. Returns the animations, cancelled when the card is open.
const ENVELOPE = Object.freeze({ seal: [0, 240], flap: [60, 440], out: [330, 860], away: [840, 1240], forward: [880, OPENING_MS.envelope - 20] });
function playEnvelope(face, envelope) {
  const back = envelope.querySelector(".wwc-envelope-back"), front = envelope.querySelector(".wwc-envelope-front");
  const flap = envelope.querySelector(".wwc-flap"), seal = envelope.querySelector(".wwc-envelope-seal");
  const cw = face.offsetWidth, ch = face.offsetHeight, ew = envelope.offsetWidth, eh = envelope.offsetHeight;
  if (!cw || !ch || !ew || !eh || typeof face.animate !== "function") return [];
  const total = OPENING_MS.envelope, at = (ms) => Math.min(1, ms / total);
  const dx = envelope.offsetLeft - face.offsetLeft, dy = envelope.offsetTop - face.offsetTop;
  const scale = Math.min(1, (ew * 0.86) / cw), x = dx + (ew - scale * cw) / 2, top = dy + eh * 0.13;
  // Out far enough to be seen, never past the top of its own place.
  const lift = Math.max(0, Math.min(scale * ch * 0.55, Math.max(top, eh * 0.45)));
  const inside = (up) => ({ transform: `translate(${x}px, ${top - up}px) scale(${scale})`,
    clipPath: `inset(0px 0px ${Math.max(0, ch - (dy + eh - top + up) / scale)}px 0px)` });
  const [outFrom, outTo] = ENVELOPE.out, [awayFrom, awayTo] = ENVELOPE.away, [forwardFrom] = ENVELOPE.forward;
  const drop = `translateY(${Math.round(eh * 0.4)}px)`, half = `translateY(${Math.round(eh * 0.2)}px)`;
  const play = (element, keyframes) => element ? [element.animate(keyframes, { duration: total, fill: "both" })] : [];
  return [
    ...play(face, [{ offset: 0, ...inside(0) }, { offset: at(outFrom), ...inside(0), easing: "cubic-bezier(.25, .7, .3, 1)" },
      { offset: at(outTo), ...inside(lift) }, { offset: at(forwardFrom), ...inside(lift), easing: "cubic-bezier(.2, .75, .25, 1)" },
      { offset: 1, transform: "translate(0px, 0px) scale(1)", clipPath: "inset(0px 0px 0px 0px)" }]),
    ...play(seal, [{ offset: 0, transform: "translate(-50%, -50%) scale(1)", opacity: 1 }, { offset: at(70), transform: "translate(-50%, -50%) scale(1.14)", opacity: 1 },
      { offset: at(ENVELOPE.seal[1]), transform: "translate(-50%, -50%) scale(.5) rotate(-24deg)", opacity: 0 }, { offset: 1, transform: "translate(-50%, -50%) scale(.5) rotate(-24deg)", opacity: 0 }]),
    // Past half way the open flap is behind the card coming out.
    ...play(flap, [{ offset: 0, transform: "translateY(0px) perspective(900px) rotateX(0deg)", zIndex: 3, opacity: 1 },
      { offset: at(ENVELOPE.flap[0]), transform: "translateY(0px) perspective(900px) rotateX(0deg)", zIndex: 3, opacity: 1, easing: "ease-in" },
      { offset: at(240), transform: "translateY(0px) perspective(900px) rotateX(90deg)", zIndex: 3, opacity: 1, easing: "ease-out" },
      { offset: at(241), transform: "translateY(0px) perspective(900px) rotateX(90deg)", zIndex: 0, opacity: 1, easing: "ease-out" },
      { offset: at(ENVELOPE.flap[1]), transform: "translateY(0px) perspective(900px) rotateX(180deg)", zIndex: 0, opacity: 1 },
      { offset: at(awayFrom), transform: "translateY(0px) perspective(900px) rotateX(180deg)", zIndex: 0, opacity: 1, easing: "ease-in" },
      { offset: at(awayFrom + 200), transform: `${half} perspective(900px) rotateX(180deg)`, zIndex: 0, opacity: 0, easing: "ease-out" },
      { offset: at(awayTo), transform: `${drop} perspective(900px) rotateX(180deg)`, zIndex: 0, opacity: 0 },
      { offset: 1, transform: `${drop} perspective(900px) rotateX(180deg)`, zIndex: 0, opacity: 0 }]),
    // The envelope is gone from in front of the card before it has grown much, so the guest's name never shows through it.
    ...[back, front].flatMap((part) => play(part, [{ offset: 0, transform: "translateY(0px)", opacity: 1 },
      { offset: at(awayFrom), transform: "translateY(0px)", opacity: 1, easing: "ease-in" }, { offset: at(awayFrom + 200), transform: half, opacity: 0, easing: "ease-out" },
      { offset: at(awayTo), transform: drop, opacity: 0 }, { offset: 1, transform: drop, opacity: 0 }]))
  ];
}

// A heading word too long for the card's width (a long name, a capitals design, a wide face) is drawn smaller until it
// fits, down to half its size; past that it breaks (public/ww-rsvp-card.css). Measured again whenever the card's width
// changes and once its fonts have loaded, since either moves where the words end. Owner, 2026-12-02: "Engageme / nt Party".
export const HEADING_FIT_LEAST = 0.5;
function fitHeading(heading) {
  const view = heading?.ownerDocument?.defaultView, fonts = heading?.ownerDocument?.fonts;
  if (!heading || typeof view?.ResizeObserver !== "function") return;
  let width = 0, seen = false;
  const fit = (again = false) => {
    if (!heading.isConnected) { if (seen) stop(); return; }
    seen = true;
    const room = heading.clientWidth;
    if (!room || (room === width && !again)) return;
    width = room;
    heading.classList.add("is-fitting");
    heading.style.removeProperty("--wwc-heading-fit");
    let size = 1;
    for (let tries = 0; tries < 4 && size > HEADING_FIT_LEAST && heading.scrollWidth > heading.clientWidth + 1; tries += 1) {
      size = Math.max(HEADING_FIT_LEAST, size * (heading.clientWidth / heading.scrollWidth) * 0.98);
      heading.style.setProperty("--wwc-heading-fit", size.toFixed(3));
    }
    heading.classList.remove("is-fitting");
  };
  const observer = new view.ResizeObserver(() => fit());
  const loaded = () => fit(true);
  const stop = () => { observer.disconnect(); fonts?.removeEventListener?.("loadingdone", loaded); };
  observer.observe(heading);
  fonts?.addEventListener?.("loadingdone", loaded);
  fonts?.ready?.then(loaded, () => {});
}

// The moving effect: shapes falling and turning over the card, as one burst gone within five seconds of the press (motion
// over the card's words stops by itself, WCAG 2.2.2, so it needs no Stop button). Owner, 2026-12-01: "the petal fall has the
// petals falling behind the card": the canvas was behind the card, so only its edges showed; it is now in front
// (public/ww-rsvp-card.css). Pale shapes get a faint edge so white snow, sparkles and pale petals still show on a light card.
const EFFECT_SPEED = { petals: [0.16, 0.3], leaves: [0.16, 0.3], confetti: [0.24, 0.42], hearts: [0.14, 0.26], snow: [0.12, 0.24], sparkles: [0.01, 0.03] };
const EFFECT_EDGE = { petals: "rgba(160, 60, 80, 0.3)", leaves: "rgba(90, 70, 20, 0.28)", snow: "rgba(60, 80, 110, 0.4)", sparkles: "rgba(120, 90, 20, 0.4)" };
export const EFFECT_FALLING_MS = 3500, EFFECT_FADING_MS = 1500;
function startEffect(canvas, effect, look) {
  const context = canvas.getContext?.("2d");
  if (!context) return { stop() {} };
  const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
  const size = () => {
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  };
  size();
  const colours = {
    petals: ["#f4c2c2", "#f7d6d0", "#efb1b8", "#fde2e4"], leaves: [look.accent, "#d4af37", "#c9a45c", "#e6c77a"],
    confetti: ["#e63946", "#f4a261", "#2a9d8f", "#e9c46a", "#457b9d", look.accent], sparkles: ["#ffffff", look.accent, "#fff3c4"],
    snow: ["#ffffff", "#eef4ff"], hearts: ["#e05a6f", "#f28aa0", look.accent]
  }[effect] || [look.accent];
  const count = effect === "sparkles" ? 46 : effect === "snow" ? 70 : 38;
  const random = (min, max) => min + Math.random() * (max - min);
  const [slow, fast] = EFFECT_SPEED[effect] || EFFECT_SPEED.petals, sparkles = effect === "sparkles";
  // Falling shapes start above the card and stream in; sparkles start on it, each lighting up at its own moment.
  const bits = Array.from({ length: count }, () => ({
    x: random(0, 1), y: sparkles ? random(0.03, 0.97) : random(-0.9, -0.02), s: random(0.6, 1.4), vy: random(slow, fast), vx: random(-0.04, 0.04),
    r: random(0, Math.PI * 2), vr: random(-1.5, 1.5), c: colours[Math.floor(random(0, colours.length))], t: random(0, 10), from: sparkles ? random(0, 1800) : 0
  }));
  const started = performance.now(), length = EFFECT_FALLING_MS;
  let frame = 0, last = started, stopped = false;
  const shape = (bit) => {
    const u = 6 * bit.s * ratio;
    context.fillStyle = bit.c;
    context.beginPath();
    if (effect === "petals") context.ellipse(0, 0, u * 1.3, u * 0.7, 0, 0, Math.PI * 2);
    else if (effect === "leaves") { context.moveTo(0, -u * 1.6); context.quadraticCurveTo(u * 1.2, 0, 0, u * 1.6); context.quadraticCurveTo(-u * 1.2, 0, 0, -u * 1.6); }
    else if (effect === "confetti") context.rect(-u * 0.5, -u, u, u * 2);
    else if (effect === "snow") context.arc(0, 0, u * 0.7, 0, Math.PI * 2);
    else if (effect === "hearts") { context.moveTo(0, u * 0.9); context.bezierCurveTo(-u * 1.6, -u * 0.2, -u * 0.6, -u * 1.4, 0, -u * 0.5); context.bezierCurveTo(u * 0.6, -u * 1.4, u * 1.6, -u * 0.2, 0, u * 0.9); }
    else { const k = u * (0.6 + 0.6 * Math.abs(Math.sin(bit.t * 3))); context.moveTo(0, -k * 1.6); context.lineTo(k * 0.35, -k * 0.35); context.lineTo(k * 1.6, 0); context.lineTo(k * 0.35, k * 0.35); context.lineTo(0, k * 1.6); context.lineTo(-k * 0.35, k * 0.35); context.lineTo(-k * 1.6, 0); context.lineTo(-k * 0.35, -k * 0.35); }
    context.closePath();
    context.fill();
    if (EFFECT_EDGE[effect]) { context.lineWidth = 0.8 * ratio; context.strokeStyle = EFFECT_EDGE[effect]; context.stroke(); }
  };
  const tick = (now) => {
    if (stopped) return;
    if (canvas.width !== Math.round(canvas.clientWidth * ratio)) size();
    const dt = Math.min(64, now - last) / 1000; last = now;
    const age = now - started, fade = age > length ? Math.max(0, 1 - (age - length) / EFFECT_FADING_MS) : 1;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.globalAlpha = fade * 0.92;
    for (const bit of bits) {
      bit.t += dt;
      if (sparkles) { bit.y += bit.vy * dt; if (age < bit.from) continue; } else { bit.y += bit.vy * dt; bit.x += (bit.vx + Math.sin(bit.t * 1.3) * 0.03) * dt; }
      bit.r += bit.vr * dt;
      if (bit.y > 1.08 && age < length) { bit.y = random(-0.2, -0.05); bit.x = random(0, 1); }
      if (sparkles && bit.y > 1) bit.y = random(0, 1);
      context.save();
      context.translate(bit.x * canvas.width, bit.y * canvas.height);
      context.rotate(bit.r);
      if (effect === "confetti" || effect === "petals" || effect === "leaves") context.scale(1, Math.abs(Math.cos(bit.t * 2.4)) * 0.8 + 0.2);
      shape(bit);
      context.restore();
    }
    if (fade > 0) frame = requestAnimationFrame(tick);
    else context.clearRect(0, 0, canvas.width, canvas.height);
  };
  frame = requestAnimationFrame(tick);
  return { stop() { stopped = true; cancelAnimationFrame(frame); context.clearRect(0, 0, canvas.width, canvas.height); } };
}
