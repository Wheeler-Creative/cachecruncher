// Looks: an arrangement of a page that the assistant writes, drawn by the platform with the page's own content
// (docs/design/looks.md). A look holds boxes and decorative shapes only: no words and no content pictures. Every word
// and picture a visitor sees comes into the page through a named place (data-slot), which the drawer fills from the
// page's data, so every piece of a page with a look stays a field the owner edits with its own editor.
//
// Pure and shared: the platform's cleaner (src/design/clean-design.js) keeps only what these lists allow, and every
// website's Worker (copied as scripts/look-site.js) checks a published look against them again before drawing it,
// with every text and attribute escaped. Nothing here runs a script or loads an address of its own.

export const LOOK_VERSION = 1;
export const LOOK_LIMITS = Object.freeze({ nodes: 300, depth: 24, css: 40000, rules: 600, pictures: 6, motionMs: 1200, dataUrl: 20000 });

// Boxes and decorative shapes. Links, buttons, headings, lists, pictures with words and anything that runs come from
// places, never from a look.
export const LOOK_HTML = Object.freeze(["div", "section", "header", "footer", "aside", "figure", "span", "hr", "img", "svg"]);
export const LOOK_SVG = Object.freeze(["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "linearGradient",
  "radialGradient", "stop", "clipPath", "mask", "pattern", "symbol", "use", "filter", "feGaussianBlur", "feTurbulence", "feDisplacementMap",
  "feColorMatrix", "feOffset", "feBlend", "feComposite", "feFlood", "feMerge", "feMergeNode", "feMorphology", "feDropShadow", "feComponentTransfer",
  "feFuncR", "feFuncG", "feFuncB", "feFuncA"]);
export const LOOK_HTML_ATTRIBUTES = Object.freeze(["class", "data-slot", "data-image"]);
export const LOOK_SVG_ATTRIBUTES = Object.freeze(["class", "id", "viewBox", "preserveAspectRatio", "d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1",
  "y1", "x2", "y2", "width", "height", "points", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray",
  "stroke-dashoffset", "stroke-opacity", "stroke-miterlimit", "fill-opacity", "fill-rule", "clip-rule", "opacity", "transform", "offset", "stop-color",
  "stop-opacity", "gradientUnits", "gradientTransform", "spreadMethod", "fx", "fy", "fr", "clip-path", "clipPathUnits", "mask", "maskUnits",
  "maskContentUnits", "filter", "filterUnits", "primitiveUnits", "patternUnits", "patternContentUnits", "patternTransform", "href", "stdDeviation",
  "baseFrequency", "numOctaves", "seed", "stitchTiles", "type", "values", "in", "in2", "result", "scale", "xChannelSelector", "yChannelSelector",
  "operator", "k1", "k2", "k3", "k4", "dx", "dy", "flood-color", "flood-opacity", "mode", "radius", "tableValues", "slope", "intercept", "amplitude",
  "exponent", "vector-effect", "paint-order", "pathLength", "color"]);
const VOID = new Set(["hr", "img"]);

// The places of an event page, each filled from a field the events form edits (docs/design/looks.md, "Places").
// part:<slot> is the part attached in that slot; rest is everything the page shows that the look did not place.
export const EVENT_PLACES = Object.freeze(["title", "picture", "when", "repeats", "where", "note", "reply", "description", "next", "members", "back", "rest"]);
export const EVENT_REQUIRED = Object.freeze(["title", "rest"]);
const PART_PLACE = /^part:[a-z][a-z0-9_-]{0,39}$/;
export const isEventPlace = (name) => EVENT_PLACES.includes(name) || PART_PLACE.test(String(name));
export const LOOK_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const PICTURE_KEY = /^[a-z][a-z0-9_-]{0,29}$/;
// A look's own picture is one of the website's files: a path on the website, nothing that leaves it.
export const lookPictureSrc = (value) => {
  const text = String(value || "");
  return /^\/(?!\/)[A-Za-z0-9._~%\/-]{1,400}$/.test(text) && !/(^|\/)\.\.?(\/|$)/.test(text) ? text : "";
};

// What an attribute of a look may hold: plain values only. A reference may point only inside the look (#id, url(#id)).
export function lookAttribute(name, value, { place = isEventPlace, pictures = null } = {}) {
  const text = String(value ?? "");
  if (text.length > 20000 || /[<>`"]|javascript:|data:|expression\s*\(|@import/i.test(text)) return false;
  if (name === "href") return /^#[A-Za-z][\w-]{0,60}$/.test(text);
  if (/url\s*\(/i.test(text)) return /^(?:[^u]|u(?!rl\s*\())*url\(\s*#[A-Za-z][\w-]{0,60}\s*\)[^()]*$/i.test(text);
  if (name === "data-slot") return place(text);
  if (name === "data-image") return PICTURE_KEY.test(text) && (!pictures || pictures.includes(text));
  if (name === "class") return /^[A-Za-z0-9_\- ]{0,400}$/.test(text);
  if (name === "id") return /^[A-Za-z][\w-]{0,60}$/.test(text);
  return true;
}

// A published look's tree, checked again before drawing: the same elements, attributes and limits the cleaner keeps,
// and no words. Anything else makes the whole look unusable (null): a look is drawn as written or not at all.
export function checkLookTree(tree, { place = isEventPlace, pictures = [] } = {}) {
  let count = 0;
  const ok = (node, depth, svg) => {
    if (typeof node === "string") return !node.trim();
    if (!Array.isArray(node) || typeof node[0] !== "string" || depth > LOOK_LIMITS.depth || ++count > LOOK_LIMITS.nodes) return false;
    const [tag, attributes, ...children] = node;
    const inSvg = svg || tag === "svg";
    if (!(inSvg ? LOOK_SVG : LOOK_HTML).includes(tag)) return false;
    if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) return false;
    const allowed = inSvg ? LOOK_SVG_ATTRIBUTES : LOOK_HTML_ATTRIBUTES;
    for (const [name, value] of Object.entries(attributes)) {
      if (!allowed.includes(name) || typeof value !== "string" || !lookAttribute(name, value, { place, pictures })) return false;
    }
    if (tag === "img" && !attributes["data-image"]) return false;
    if (VOID.has(tag) && !inSvg && children.length) return false;
    return children.every((child) => ok(child, depth + 1, inSvg));
  };
  return Array.isArray(tree) && tree.length && tree.every((node) => ok(node, 0, false)) ? tree : null;
}

// The places a tree names, in the order they appear.
export function lookPlaces(tree) {
  const out = [];
  const walk = (node) => {
    if (!Array.isArray(node)) return;
    const slot = node[1]?.["data-slot"];
    if (slot) out.push(slot);
    node.slice(2).forEach(walk);
  };
  (Array.isArray(tree) ? tree : []).forEach(walk);
  return out;
}

// The website's published looks (site-integrations/<site>/events/looks.json): { version: 1, looks: { id: { v, tree,
// css: [rules], pictures: { key: src } } } } -> Map(id -> { id, v, tree, css, pictures }). A look that fails its checks
// is left out, so the page it names draws its standard page.
export function parseLooks(text, { place = isEventPlace } = {}) {
  const looks = new Map();
  let value;
  try { value = typeof text === "string" ? (text ? JSON.parse(text) : null) : text; } catch { return looks; }
  if (!value || typeof value !== "object" || value.version !== LOOK_VERSION || !value.looks || typeof value.looks !== "object") return looks;
  for (const [id, look] of Object.entries(value.looks)) {
    if (!LOOK_ID.test(id) || !look || typeof look !== "object") continue;
    const pictures = {};
    for (const [key, src] of Object.entries(look.pictures && typeof look.pictures === "object" ? look.pictures : {}).slice(0, LOOK_LIMITS.pictures)) {
      if (PICTURE_KEY.test(key) && lookPictureSrc(src)) pictures[key] = lookPictureSrc(src);
    }
    const tree = checkLookTree(look.tree, { place, pictures: Object.keys(pictures) });
    const css = Array.isArray(look.css) ? look.css.filter((rule) => typeof rule === "string") : [];
    const size = css.reduce((total, rule) => total + rule.length, 0);
    // The styles go into a <style> element as they are: nothing in them may close it, and each rule must be the look's
    // own (scoped to it when it was published) or an at-rule the cleaner keeps.
    const own = `[data-ww-look="${id}"]`;
    const scoped = css.every((rule) => rule.startsWith(own) || /^@(media|supports|container|keyframes)\b/.test(rule));
    if (!tree || css.length > LOOK_LIMITS.rules || size > LOOK_LIMITS.css || css.some((rule) => rule.includes("<")) || !scoped) continue;
    looks.set(id, { id, v: Number.isInteger(look.v) ? look.v : 0, tree, css: css.join("\n"), pictures });
  }
  return looks;
}

const escapeAttribute = (value) => String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);

// The look's tree as HTML. fill(place) returns the place's markup, already escaped by the caller, or "" when the page
// has nothing for it: such a place is drawn with hidden, and so is a box whose every place is empty. A look's picture
// is drawn from its own list, as decoration (alt=""). Drawings are hidden from assistive technology. Ids in a drawing
// become the look's own, so two drawings on one page never share one. marks(place): an attribute value naming the
// place's field, for a preview only (data-ww-field); the website never carries it.
export function drawLook(look, fill, { marks = null } = {}) {
  const prefix = `wl${String(look.id).slice(0, 8)}-`;
  const own = (value) => String(value).replace(/#([A-Za-z][\w-]{0,60})/g, `#${prefix}$1`);
  const write = (node, svg) => {
    if (typeof node === "string") return { html: "", places: 0, filled: 0 };
    const [tag, attributes = {}, ...children] = node;
    const inSvg = svg || tag === "svg";
    const parts = [];
    let places = 0, filled = 0, inner = "";
    const slot = inSvg ? "" : attributes["data-slot"];
    if (slot) {
      inner = String(fill(slot) ?? "");
      places = 1;
      filled = inner ? 1 : 0;
    } else {
      for (const child of children) {
        const drawn = write(child, inSvg);
        inner += drawn.html;
        places += drawn.places;
        filled += drawn.filled;
      }
    }
    for (const [name, value] of Object.entries(attributes)) {
      if (name === "data-image") {
        const src = look.pictures?.[value];
        if (!src) return { html: "", places: 0, filled: 0 };
        parts.push(`src="${escapeAttribute(src)}"`, 'alt=""', 'loading="lazy"', 'decoding="async"');
        continue;
      }
      const written = name === "id" ? `${prefix}${value}` : name === "href" || /url\s*\(/i.test(value) ? own(value) : value;
      parts.push(`${name}="${escapeAttribute(written)}"`);
      if (name === "data-slot" && marks) parts.push(`data-ww-field="${escapeAttribute(marks(value))}"`);
    }
    if (tag === "svg" && !svg) parts.push('aria-hidden="true"', 'focusable="false"');
    if (places && !filled) parts.push("hidden");
    const open = `<${tag}${parts.length ? ` ${parts.join(" ")}` : ""}>`;
    if (VOID.has(tag) && !inSvg) return { html: open, places, filled };
    return { html: `${open}${inner}</${tag}>`, places, filled };
  };
  return (Array.isArray(look.tree) ? look.tree : []).map((node) => write(node, false).html).join("");
}

