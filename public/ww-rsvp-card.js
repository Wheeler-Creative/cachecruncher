// The invitation card a guest opens (docs/invitations/invitations.md): drawn the same way on the website's /rsvp/ page
// (public/ww-rsvp.js) and in the owner's card designer (public/invitations/invitations.js), so the owner sees exactly what
// guests will see. Also read by the platform (src/invitations/invitation-rules.js) for the lists of designs, openings,
// effects and fonts a card may name, so the three never disagree.
//
// A card is plain data ({design, opening, effect, font, colours, monogram, picture, words}); drawCard builds it out of
// elements with text nodes only (the owner's words are never markup), and its colours go on as CSS custom properties
// through the CSSOM, which a strict style-src allows. Nothing here runs on import: the server reads the lists only.
//
// Movement: the opening (an envelope that opens, a wax seal that breaks, curtains that part, a card that unfolds, or a
// rise) plays once; the effect (petals, gold leaves, confetti, sparkles, snow, hearts) falls over the card on a canvas in
// front of it, as one burst that is gone within five seconds. A visitor who asked their device for less motion gets the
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
  return { paper, ink, accent, envelope, accentText: readableOn(accent, paper), envelopeInk: readableOn(ink, envelope), headingFont: font.stack,
    bodyFont: (CARD_FONTS[design.font === "deco" ? "deco" : "serif"] || CARD_FONTS.serif).stack };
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

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// Whether the card waits closed for the guest to open it (an envelope, a seal, curtains) or plays as soon as it shows.
export const opensOnPress = (card = {}) => ["envelope", "seal", "curtain"].includes(CARD_OPENINGS[card.opening] ? card.opening : CARD_DEFAULTS.opening);

// Draws the card into host and returns { stage, open, play, stop, opensOnPress }. options:
//   guestName  - who it is addressed to, on the envelope and the card ("The Yılmaz family")
//   language   - which of the card's words to show
//   events     - [{name, when, place}] already in words, listed under the card's text
//   still      - draw it open and still (a thumbnail, or a visitor who asked for less motion)
//   page       - the effect falls over the whole window (the guest's page), not just the card's box
//   onOpened   - called once the opening has finished (the reply form shows then)
// An envelope, a seal or curtains wait closed until open() (the guest's press); the others play when open() is called.
export function drawCard(host, card = {}, options = {}) {
  const look = cardLook(card), words = cardWords(card, options.language);
  const opening = CARD_OPENINGS[card.opening] ? card.opening : CARD_DEFAULTS.opening;
  const effect = CARD_EFFECTS[card.effect] ? card.effect : "none";
  const still = options.still === true || reducedMotion();
  host.replaceChildren();
  const stage = el("div", `wwc-stage wwc-design-${CARD_DESIGNS[card.design] ? card.design : "classic"} wwc-open-${opening}${options.page ? " is-page" : ""}`);
  for (const [name, value] of Object.entries({ "--wwc-paper": look.paper, "--wwc-ink": look.ink, "--wwc-accent": look.accent, "--wwc-accent-text": look.accentText,
    "--wwc-envelope": look.envelope, "--wwc-envelope-ink": look.envelopeInk, "--wwc-heading": look.headingFont, "--wwc-body": look.bodyFont })) stage.style.setProperty(name, value);

  const canvas = el("canvas", "wwc-effect");
  canvas.setAttribute("aria-hidden", "true");
  const monogram = String(card.monogram || "").trim();
  const picture = card.picture && /^https:\/\//.test(String(card.picture.src || "")) ? card.picture : null;
  const face = el("article", "wwc-card");
  face.setAttribute("aria-label", words.heading || "Invitation");
  if (picture && picture.place === "behind") {
    const back = el("img", "wwc-backdrop"); back.src = picture.src; back.alt = ""; back.decoding = "async";
    face.append(back);
  }
  const inner = el("div", "wwc-inner",
    monogram ? el("p", "wwc-monogram", monogram) : null,
    picture && picture.place !== "behind" ? (() => { const img = el("img", "wwc-picture"); img.src = picture.src; img.alt = String(picture.alt || ""); img.decoding = "async"; return img; })() : null,
    options.guestName ? el("p", "wwc-to", options.guestName) : null,
    words.kicker ? el("p", "wwc-kicker", words.kicker) : null,
    words.heading ? el("h1", "wwc-heading", words.heading) : null,
    el("div", "wwc-ornament"),
    ...paragraphs(words.body),
    Array.isArray(options.events) && options.events.length ? el("ul", "wwc-events", options.events.map((event) => el("li", "wwc-event",
      el("span", "wwc-event-name", event.name || ""), event.when ? el("span", "wwc-event-when", event.when) : null,
      event.place ? el("span", "wwc-event-place", event.place) : null))) : null,
    words.closing ? el("p", "wwc-closing", words.closing) : null
  );
  face.append(inner);

  // The closed card: what covers it until it opens. Each sits in the same grid cell as the card (public/ww-rsvp-card.css).
  const wrap = el("div", "wwc-wrap");
  let cover = null;
  if (opening === "envelope") {
    cover = el("div", "wwc-envelope", el("div", "wwc-envelope-back"), el("div", "wwc-peek", monogram || ""),
      el("div", "wwc-envelope-front", options.guestName ? el("p", "wwc-envelope-name", options.guestName) : null), el("div", "wwc-flap"),
      el("div", "wwc-envelope-seal", el("span", "wwc-seal-mark", monogram || "\u2665")));
  } else if (opening === "seal") {
    cover = el("div", "wwc-cover wwc-sealed", el("div", "wwc-half wwc-half-top"), el("div", "wwc-half wwc-half-bottom"),
      el("div", "wwc-seal", el("span", "wwc-seal-mark", monogram || "\u2665")));
  } else if (opening === "curtain") {
    cover = el("div", "wwc-cover wwc-curtains", el("div", "wwc-curtain wwc-curtain-left"), el("div", "wwc-curtain wwc-curtain-right"));
  }
  wrap.append(face);
  if (cover) { cover.setAttribute("aria-hidden", "true"); wrap.append(cover); }
  stage.append(canvas, wrap);
  host.append(stage);

  let drift = null, timer = 0, opened = false;
  const finish = () => {
    if (opened) return;
    opened = true;
    stage.classList.add("is-open");
    options.onOpened?.();
  };
  const open = () => {
    if (stage.classList.contains("is-playing") || opened) return;
    stage.classList.add("is-playing");
    if (!still && effect !== "none") drift = startEffect(canvas, effect, look);
    // The opening's own length (public/ww-rsvp-card.css); a tab in the background never sends animationend.
    timer = setTimeout(finish, still || opening === "none" ? 0 : { rise: 1300, unfold: 1500, curtain: 2200, seal: 1900 }[opening] || 2700);
  };
  if (still) { stage.classList.add("is-still", "is-playing"); finish(); }
  cover?.addEventListener("click", open);
  const stop = () => { clearTimeout(timer); drift?.stop(); };
  // Playing again from the start, for the designer's Play button.
  const play = () => { stop(); opened = false; stage.classList.remove("is-playing", "is-open", "is-still"); void stage.offsetWidth; open(); };
  return { stage, open, play, stop, opensOnPress: !still && Boolean(cover) };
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
