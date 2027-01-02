import { evaluateSubmission, FORM_ID_PATTERN, MAX_PAYLOAD_BYTES, readFormQuestions, takeNewsTick, withNewsTick, withoutPaymentQuestions } from "../scripts/contact-form-lib.mjs";
import { withSiteContent } from "../scripts/site-content-worker.js";
import { passSource, passSourceOf, sourceLine, takeSource } from "../scripts/lead-source-site.js";
import { formCheckCapabilities, formCheckFields, formCheckLoader, formCheckSettings, takeFormCheckToken, verifyFormCheck, withManagedFormCheck } from "../scripts/form-check-rewriter.js";
import { siteRoutes } from "./site-routes.js";
import { SITE_API_PREFIX, siteApiEgress, siteApiResponse } from "../scripts/site-api-runtime.js";
// Text, not code: wrangler.jsonc carries this file in as a string, and it runs in an isolate of its own.
import SITE_API_SOURCE from "./site-api.js";

// Every request the website's own API makes goes out through this. The base class exists only on
// Cloudflare; anywhere else (the test suite) there is no loader either, so a stand-in is enough.
const { WorkerEntrypoint: SiteApiEntrypoint } = await import("cloudflare:workers").catch(() => ({ WorkerEntrypoint: class {} }));
export class SiteApiEgress extends SiteApiEntrypoint {
  fetch(request) { return siteApiEgress(request, this.env); }
}

const MEDIA_PREFIX = "sites/b97ce281-ffaf-4808-b4d6-9778c1d2d95e/";
const VIDEO_TYPES = {"m4v":"video/mp4","mov":"video/quicktime","mp4":"video/mp4","ogv":"video/ogg","webm":"video/webm"};
const INSTAGRAM_FEED_KEY = "site-integrations/b97ce281-ffaf-4808-b4d6-9778c1d2d95e/instagram/feed.json";
const FACEBOOK_FEED_KEY = "site-integrations/b97ce281-ffaf-4808-b4d6-9778c1d2d95e/facebook/feed.json";
const EVENTS_JSON_KEY = "site-integrations/b97ce281-ffaf-4808-b4d6-9778c1d2d95e/events/events.json";
const EVENTS_ICS_KEY = "site-integrations/b97ce281-ffaf-4808-b4d6-9778c1d2d95e/events/feed.ics";
const UPDATES_JSON_KEY = "site-integrations/b97ce281-ffaf-4808-b4d6-9778c1d2d95e/updates/updates.json";
const PRODUCTS_JSON_KEY = "site-integrations/b97ce281-ffaf-4808-b4d6-9778c1d2d95e/products/products.json";
const STORE_FILES_PREFIX = "site-integrations/b97ce281-ffaf-4808-b4d6-9778c1d2d95e/products/";
const STORE_NO_IMAGE = "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"/><circle cx=\"9\" cy=\"10\" r=\"2\"/><path d=\"m21 16-5-5-9 9\"/></svg><span>No image</span>";
const COMMERCE_PRODUCT_PATHS = [];
// The source shop's own product page, which the store fills (product-template-runtime.mjs); null draws the store's own.
const STORE_PRODUCT_TEMPLATE = null;
// The source shop's own product cards, cart page and where it linked its policies (source-product-card-lib.mjs); null
// draws the store's own.
const STORE_SHOP_THEME = null;
const PENDING_COLLECTION_SOURCES = {};
const SUBSCRIBERS_CONFIGURED = false;
const SHOP_PAGE_DESIGNED = false;
// The platform's browser script, which runs the store's pages (scripts/upgrade-site-runtime.mjs ships it under another
// name beside a website's own app.js).
const PLATFORM_SCRIPT = "/app.js";
const SUBSCRIBER_CAPTURE_TOKEN = "";
const SUBSCRIBER_PLATFORM_ORIGIN = "https://jaybirddigital.com";
const COMMERCE_PLATFORM_ORIGIN = "https://jaybirddigital.com";
const STORE_SITE_NAME = "CacheCruncher";
const CONTACT_CONFIGURED = false;
const CONTACT_RECIPIENT = "";
const CONTACT_SENDER = "";
const CONTACT_FALLBACK_SENDER = "";
// A migrated site's icon kept in media, served when the site has no /favicon.ico of its own.
const FAVICON_MEDIA_PATH = "";
const CONTACT_SITE_ID = "b97ce281-ffaf-4808-b4d6-9778c1d2d95e";
// IndexNow: the search engines fetch this file to confirm the submitter controls the host (src/get-found/indexnow.js).
const INDEXNOW_KEY = "4191c1807a314d0eb0f11091ad2ac0c4";
const CONTACT_SITE_LABEL = "CacheCruncher";
const CONTACT_RATE_SALT = "3ede3976d99d2c3df76ceecec0b06ffa78073b193cb19f77bcd6ddc2869bd370";
// Permanent redirects from the URLs this site used before it was rebuilt. These
// are donor bookmarks, links in grant applications and search rankings; cleaning
// a URL without redirecting the old one is a 404 with better spelling.
const REDIRECTS = {};
const imageVariants = (function createImageVariants(prefix, inspectWebp, maxOutput, lightBytes) {
  const sizes = new Set([160, 240, 480, 640, 800, 1080, 1200, 1280, 1600, 2000]);
  const encoder = new TextEncoder();
  const etag = value => typeof value === "string" ? value.replace(/^"([^"]+)"$/, "$1") : "";

  async function digest(value) {
    const buffer = await crypto.subtle.digest("SHA-256", encoder.encode(value));
    return Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, "0")).join("");
  }

  async function key(sourceKey, sourceEtag, width) {
    const tag = etag(sourceEtag);
    if (!sizes.has(width) || typeof sourceKey !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(tag)
      || !/^sites\/[a-zA-Z0-9_-]{1,80}\/(?!meta\/|snapshots\/|blueprints\/|source\/|pages\/|sitemaps\/).+\.(?:webp|jpe?g|png|avif)$/i.test(sourceKey)
      || !sourceKey.startsWith("sites/") || /[\\\p{Cc}]/u.test(sourceKey)
      || sourceKey.split("/").some(part => !part || part === "." || part === "..")
      || encoder.encode(sourceKey).length > 768) return "";
    const [pathHash, versionHash] = await Promise.all([digest(sourceKey), digest(tag)]);
    return prefix + sourceKey.split("/")[1] + "/" + pathHash + "/" + versionHash + "/" + width + ".webp";
  }
  function acceptsWebp(request) {
    return (request.headers.get("accept") || "").split(",").some(part => {
      const [mime, ...params] = part.toLowerCase().trim().split(";");
      return mime.trim() === "image/webp" && params.every(param => !/^\s*q\s*=/.test(param) || Number(param.split("=")[1]) > 0);
    });
  }

  // Only the normal scale-down WebP, quality 80. Never let arbitrary query strings populate storage.
  function defaultRecipe(url, portal = false) {
    for (const name of url.searchParams.keys()) {
      if (name !== "w" && !(portal && ["siteId", "key", "name"].includes(name))) return false;
    }
    const widths = url.searchParams.getAll("w");
    return !widths.length || (widths.length === 1 && /^[1-9]\d{0,6}$/.test(widths[0]));
  }

  function matches(original, dims) {
    const stored = original.customMetadata || {};
    if (stored["ww-width"] === undefined && stored["ww-height"] === undefined) return true;
    return Number(stored["ww-width"]) === dims.width && Number(stored["ww-height"]) === dims.height;
  }

  // The authorized source has already been read. Looking at small WebPs only consumes a bounded body.
  // Return the replayable bytes even if the header or stored dimensions cannot be trusted.
  async function prepare(bucket, sourceKey, original, width, webp) {
    const type = original.httpMetadata?.contentType?.split(";")[0].toLowerCase();
    const result = {};
    if (!width || !(original.size > 0) || !/^image\/(?:webp|jpe?g|png|avif)$/.test(type)) return result;
    if (webp && original.size <= lightBytes && type === "image/webp" && /\.webp$/i.test(sourceKey)) {
      const bytes = await original.arrayBuffer();
      result.bytes = bytes;
      const dims = bytes.byteLength === original.size && inspectWebp(bytes);
      if (dims && dims.width <= width && dims.height <= 2000 && matches(original, dims)) {
        result.response = new Response(bytes, { headers: { "content-type": "image/webp" } });
        return result;
      }
    }
    if (!original.etag || typeof bucket.put !== "function") return result;
    try {
      const sourceEtag = etag(original.etag);
      const address = await key(sourceKey, sourceEtag, width);
      if (!address) return result;
      result.preset = true;
      const customMetadata = { sourceKey, sourceEtag };
      // A short claim coalesces simultaneous misses across locations. Keep it separate from the final WebP:
      // R2 rate-limits writes to the same name, and a failed encoder must never become a cached response.
      const pendingKey = address + ".pending";
      const createOnly = { etagDoesNotMatch: "*" };
      const expires = Date.now() + 15000;
      async function claim(onlyIf) {
        return bucket.put(pendingKey, crypto.randomUUID(), {
          customMetadata: { ...customMetadata, pending: String(expires) }, onlyIf
        });
      }
      let entry = await bucket.get(address);
      if (!entry) {
        let lease = await claim(createOnly).catch(() => null);
        if (!lease) {
          const pending = await bucket.head(pendingKey);
          if (pending?.etag && pending.customMetadata?.sourceKey === sourceKey &&
            pending.customMetadata.sourceEtag === sourceEtag && Number(pending.customMetadata.pending) <= Date.now()) {
            lease = await claim({ etagMatches: pending.etag });
          }
          if (!lease) {
            // Wait briefly for a simultaneous writer. On persistent failure prefer rendering to blocking the page.
            for (const delay of [30, 60, 120, 240]) {
              if (pending) await new Promise(resolve => setTimeout(resolve, delay));
              entry = await bucket.get(address);
              if (entry || !pending) break;
            }
          }
        }
        if (lease) {
          result.finish = async bytes => {
            try {
              if (bytes?.byteLength && bytes.byteLength <= maxOutput && bytes.byteLength < original.size &&
                inspectWebp(bytes)?.width <= width) {
                await bucket.put(address, bytes, {
                  onlyIf: createOnly, customMetadata, httpMetadata: { contentType: "image/webp" }
                });
              }
            } catch { /* Storage is optional. The current reader still gets the transformed image. */ }
            // Clear a completed or unproductive claim promptly. Leave late writers to the hourly sweep.
            if (Date.now() < expires - 1000) {
              try { await bucket.delete(pendingKey); } catch { /* The claim also expires independently. */ }
            }
          };
          return result;
        }
      }
      if (entry?.customMetadata?.sourceKey === sourceKey && entry.customMetadata.sourceEtag === sourceEtag &&
        entry.httpMetadata?.contentType === "image/webp" && entry.size > 0 && entry.size <= maxOutput &&
        entry.size < original.size && entry.body) {
        result.response = new Response(entry.body, { headers: { "content-type": "image/webp" } });
        if (!result.bytes) original.body?.cancel?.().catch(() => {});
      } else {
        entry?.body?.cancel?.().catch(() => {});
      }
    } catch { /* Derived storage must never prevent rendering from the original. */ }
    return result;
  }
  return { key, acceptsWebp, defaultRecipe, prepare };
})("site-image-variants/v1/", function staticWebpDimensions(buffer) {
  try {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (bytes.byteLength < 20) return null;
    const ascii = (start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
    if (ascii(0, 4) !== "RIFF" || ascii(8, 4) !== "WEBP") return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const declaredEnd = view.getUint32(4, true) + 8;
    if (declaredEnd !== bytes.byteLength) return null;
    let offset = 12, extended = false, alphaChunk = false, imageHasAlpha = false, imageCount = 0, imageType = "", imageWidth = 0, imageHeight = 0;
    let canvasWidth = 0, canvasHeight = 0;
    while (offset < declaredEnd) {
      if (offset + 8 > declaredEnd) return null;
      const type = ascii(offset, 4), size = view.getUint32(offset + 4, true);
      const data = offset + 8, end = data + size + (size & 1);
      if (end > declaredEnd) return null;
      if (type === "VP8X") {
        if (extended || offset !== 12 || size !== 10) return null;
        extended = true;
        const flags = bytes[data];
        // ICC, EXIF, XMP, animation, and reserved bits are all refused.
        if (flags & 0xef) return null;
        canvasWidth = 1 + bytes[data + 4] + (bytes[data + 5] << 8) + (bytes[data + 6] << 16);
        canvasHeight = 1 + bytes[data + 7] + (bytes[data + 8] << 8) + (bytes[data + 9] << 16);
      } else if (type === "ALPH") {
        if (!extended || alphaChunk || imageCount || size < 1) return null;
        alphaChunk = true;
      } else if (type === "VP8 ") {
        if (++imageCount !== 1 || size < 10) return null;
        if ((bytes[data] & 1) !== 0 || bytes[data + 3] !== 0x9d || bytes[data + 4] !== 0x01 || bytes[data + 5] !== 0x2a) return null;
        imageWidth = view.getUint16(data + 6, true) & 0x3fff;
        imageHeight = view.getUint16(data + 8, true) & 0x3fff;
        imageType = type;
      } else if (type === "VP8L") {
        if (++imageCount !== 1 || size < 5 || bytes[data] !== 0x2f) return null;
        imageWidth = 1 + bytes[data + 1] + ((bytes[data + 2] & 0x3f) << 8);
        imageHeight = 1 + (bytes[data + 2] >> 6) + (bytes[data + 3] << 2) + ((bytes[data + 4] & 0x0f) << 10);
        imageHasAlpha = Boolean(bytes[data + 4] & 0x10);
        if ((bytes[data + 4] >> 5) !== 0) return null;
        imageType = type;
      } else return null;
      offset = end;
    }
    if (imageCount !== 1 || !imageWidth || !imageHeight) return null;
    if (alphaChunk && imageType !== "VP8 ") return null;
    if (extended && (imageWidth !== canvasWidth || imageHeight !== canvasHeight || Boolean(bytes[20] & 0x10) !== (alphaChunk || imageHasAlpha))) return null;
    return { width: imageWidth, height: imageHeight };
  } catch {
    return null;
  }
}, 2097152, 153600);
const MAX_WIDTH = 2000;
// The width of a picture whose address does not say.
const SCREEN_WIDTH = 1600;
// The most a phone is sent. Its screen is about this many pixels across, so anything wider is weight it throws away.
// The exception is a picture the visitor opened large (MAX_WIDTH, a gallery's lightbox), which they can zoom into.
const PHONE_WIDTH = 1080;
// Left to itself the resizer is close to lossless: a 960 KB photograph resized to 1600 wide came out at 2 MB. At 80 it
// is 270 KB and looks the same beside the original. A picture that can afford less asks with ?q=.
const IMAGE_QUALITY = 80;
// Up to this weight a bare address serves the stored bytes. They are already light enough, and it spends no resize.
const LIGHT_IMAGE_BYTES = 153600;
const RESIZABLE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/avif"]);
// Bump to abandon everything cached under the old behaviour.
//
// Responses here are cached "immutable" for a year, so a fix to how an image
// is produced does not reach anyone already holding the old one - a photo that
// was being re-encoded to 3.4MB kept being served at 3.4MB from whichever edge
// had it. The version is part of the cache key, not the URL the page asks for,
// so nothing in the site's markup has to change.
const CACHE_VERSION = "5";
const FORMATS = { webp: "image/webp", avif: "image/avif", jpeg: "image/jpeg", png: "image/png" };

// The managed forms' bot check (scripts/form-check-rewriter.js): reCAPTCHA, Turnstile or none, read from secrets.
async function managedFormCheck(body, env, request, action) {
  const check = await verifyFormCheck(takeFormCheckToken(body), env, request, action);
  return check?.status ? check : null;
}

// The footer signup band and the sign-up forms are drawn by the content layer after the page's forms were given their
// check, so they ask here: "subscribe" for the band, "join" for the forms (handleSignupJoin checks that action).
function signupFormCheck(env, language, action = "subscribe") {
  const settings = formCheckSettings(env);
  return settings && !settings.incomplete ? formCheckFields(settings, action, language) + formCheckLoader(settings) : "";
}

// What the address does not say and the answer depends on. An iPad's screen is not a phone's, though an older one says
// Mobile. WebP is sent only to a reader that asks for it: a crawler or a mail proxy gets the stored picture as it was.
function imageVariant(request) {
  const agent = request.headers.get("user-agent") || "";
  return {
    phone: /Mobi/i.test(agent) && !/iPad/i.test(agent),
    webp: imageVariants.acceptsWebp(request)
  };
}

// Not a vector, an animation, or a video left beside the images, and heavy enough to be worth the resize.
function worthResizing(object, key) {
  const type = (object.httpMetadata && object.httpMetadata.contentType || "").toLowerCase();
  return object.size > LIGHT_IMAGE_BYTES && (RESIZABLE_TYPES.has(type) || /\.(?:jpe?g|png|webp|avif)$/i.test(key));
}

function imageCacheKey(request, url, variant) {
  const key = new URL(url.toString());
  key.searchParams.set("__v", CACHE_VERSION);
  key.searchParams.set("__d", (variant.phone ? "phone" : "wide") + (variant.webp ? "-webp" : ""));
  return new Request(key.toString(), { method: "GET", headers: request.headers });
}

async function serveImage(request, env, ctx, url) {
  const variant = imageVariant(request);
  const cache = caches.default;
  const cacheKey = imageCacheKey(request, url, variant);
  if (!env.MEDIA) return new Response("Not found", { status: 404 });
  const relative = decodeURIComponent(url.pathname.slice("/images/".length));
  // The platform's records sit beside the pictures (meta/, snapshots/, blueprints/, source/, pages/, sitemaps/): never served.
  if (/^(?:meta|snapshots|blueprints|source|pages|sitemaps)\//i.test(relative) || /(?:^|\/)\.\.(?:\/|$)/.test(relative)) return new Response("Not found", { status: 404 });
  const key = MEDIA_PREFIX + relative;
  const cached = await cache.match(cacheKey);
  if (cached) {
    // A cached rendition cannot outlive a replacement or deletion. Only its cache copy carries the source tag.
    const version = cached.headers.get("x-ww-source-tag");
    if (!version) return cached;
    const source = await env.MEDIA.head(key).catch(() => null);
    if (source?.etag === version) {
      const fresh = new Response(cached.body, cached);
      fresh.headers.delete("x-ww-source-tag");
      return fresh;
    }
    cached.body?.cancel().catch(() => {});
  }
  const object = await env.MEDIA.get(key);
  // Not in media: a photo committed under public/images/ is still this site's to serve.
  if (!object) return url.pathname === new URL(request.url).pathname ? env.ASSETS.fetch(request) : new Response("Not found", { status: 404 });

  const askedWidth = Math.max(parseInt(url.searchParams.get("w") || "0", 10) || 0, 0);
  // Asked for by a picture that can afford it, such as a page backdrop. Out of range is the ordinary quality.
  const asked = parseInt(url.searchParams.get("q") || "0", 10) || 0;
  const quality = asked >= 40 && asked <= 90 ? asked : IMAGE_QUALITY;
  const requestedFormat = (url.searchParams.get("format") || "").toLowerCase();
  const format = FORMATS[requestedFormat] || "image/webp";
  // No size or format in the address. Pictures reach a site by several doors and only one of them makes them web-ready,
  // and a stylesheet, a store card or a popup can name one directly, so this is the one place all of them pass through.
  const bare = !askedWidth && !requestedFormat;
  const width = askedWidth >= MAX_WIDTH ? MAX_WIDTH
    : Math.min(askedWidth || (bare ? SCREEN_WIDTH : 0), variant.phone ? PHONE_WIDTH : MAX_WIDTH);

  let response;
  const standard = variant.webp && imageVariants.defaultRecipe(url);
  let ready = {};
  let rendition;
  try {
    if (bare && !(variant.webp && worthResizing(object, key))) {
      const headers = new Headers({ "cache-control": "public, max-age=31536000, immutable" });
      object.writeHttpMetadata(headers);
      headers.set("etag", object.httpEtag);
      response = new Response(object.body, { headers });
    } else {
      if (standard) ready = await imageVariants.prepare(env.MEDIA, key, object, width, variant.webp);
      response = ready.response;
      if (!response) {
        if (!env.IMAGES) throw new Error("no images binding");
        let pipeline = env.IMAGES.input(ready.bytes ? new Response(ready.bytes).body : object.body);
        if (width) pipeline = pipeline.transform({ width, fit: "scale-down" });
        const result = await pipeline.output(format === "image/png" ? { format } : { format, quality });
        const resized = result.response();
        if (!resized.ok) throw new Error("image processing failed");
        const bytes = await resized.arrayBuffer();
        if (!bytes.byteLength || (!requestedFormat && bytes.byteLength >= object.size)) throw new Error("the stored picture is lighter");
        if (resized.headers.get("content-type") === "image/webp") rendition = bytes;
        response = new Response(bytes, { headers: resized.headers });
      }
      response.headers.set("cache-control", "public, max-age=31536000, immutable");
    }
  } catch {
    // Images may consume the stream before rejecting an unsupported source.
    // Fetch the object again: reusing the disturbed body throws error 1101 and
    // turns a perfectly good original into a broken image.
    const original = await env.MEDIA.get(key);
    if (!original) return new Response("Not found", { status: 404 });
    const headers = new Headers({ "cache-control": "public, max-age=86400" });
    if (original.httpMetadata && original.httpMetadata.contentType) {
      headers.set("content-type", original.httpMetadata.contentType);
    }
    response = new Response(original.body, { headers });
  } finally {
    if (ready.finish) ctx.waitUntil(ready.finish(rendition));
  }

  response.headers.set("vary", "Accept, User-Agent");
  const copy = response.clone();
  if (ready.preset && (ready.response || rendition)) copy.headers.set("x-ww-source-tag", object.etag);
  ctx.waitUntil(cache.put(cacheKey, copy));
  return response;
}

// VIDEO IS STREAMED, NEVER DOWNLOADED. A player asks for a video a piece at a time; answering with the
// whole file makes a visitor fetch all of it before they can seek, and some browsers will not play it at
// all. So a ranged request is answered with that range, read from storage as a range.
async function serveMedia(request, env, url) {
  if (!env.MEDIA) return new Response("Not found", { status: 404 });
  const relative = decodeURIComponent(url.pathname.slice("/media/".length));
  // The platform's records sit beside the files: never served. source/<host>/ holds a copied website's own files, so only
  // a build's raw pages (source/<build id>/) are refused there. INTERNAL_MEDIA_FILE in site-content-worker.js is the same rule.
  if (/^(?:meta|snapshots|blueprints|sitemaps|source\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/./i.test(relative) || /(?:^|\/)\.\.(?:\/|$)/.test(relative)) return new Response("Not found", { status: 404 });
  const key = MEDIA_PREFIX + relative;
  // One range, as a player sends it. Anything else is answered with the whole file, which every client accepts.
  const asked = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get("range") || "").trim());
  let object = null;
  let span = null;
  if (asked && (asked[1] || asked[2])) {
    try { object = await env.MEDIA.get(key, { range: request.headers }); } catch { object = null; }
    // A range past the end of the file is refused with the file's size. Storage itself refuses to read one,
    // so the size is asked for separately when it gave nothing back.
    const stored = object || await env.MEDIA.head(key);
    if (!stored) return new Response("Not found", { status: 404 });
    if (asked[1] ? Number(asked[1]) >= stored.size : Number(asked[2]) === 0) {
      if (object && object.body) await object.body.cancel();
      return new Response(null, { status: 416, headers: { "content-range": "bytes */" + stored.size, "accept-ranges": "bytes" } });
    }
    if (object && object.body) {
      const size = object.size;
      const offset = asked[1] ? Number(asked[1]) : Math.max(0, size - Number(asked[2]));
      const end = asked[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1;
      // Only what storage says it read is announced: a reply that names one range and carries another cannot be played.
      const read = object.range || {};
      const readOffset = read.suffix !== undefined ? Math.max(0, size - read.suffix) : read.offset;
      const readLength = read.suffix !== undefined ? size - readOffset : read.length === undefined ? size - readOffset : read.length;
      if (end >= offset && readOffset === offset && readLength === end - offset + 1) span = { offset, length: readLength };
      else await object.body.cancel();
    }
  }
  if (!span) object = await env.MEDIA.get(key);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers({ "cache-control": "public, max-age=31536000, immutable", "accept-ranges": "bytes" });
  object.writeHttpMetadata(headers);
  // A copied video can be stored as plain bytes. A player needs its real type, so the name supplies it,
  // as the portal's preview does; a file stored with a type keeps it.
  const storedType = (headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!storedType || storedType === "application/octet-stream" || storedType === "binary/octet-stream") {
    const videoType = VIDEO_TYPES[key.slice(key.lastIndexOf(".") + 1).toLowerCase()];
    if (videoType) headers.set("content-type", videoType);
  }
  if (/^font\//i.test(headers.get("content-type") || "")) {
    headers.set("access-control-allow-origin", "*");
    headers.set("cross-origin-resource-policy", "cross-origin");
  }
  if (/^application\/pdf(?:$|;)/i.test(headers.get("content-type") || "")) {
    headers.set("content-disposition", "inline");
  }
  headers.set("etag", object.httpEtag);
  if (span) {
    headers.set("content-range", "bytes " + span.offset + "-" + (span.offset + span.length - 1) + "/" + object.size);
    headers.set("content-length", String(span.length));
    return new Response(object.body, { status: 206, headers });
  }
  return new Response(object.body, { headers });
}

// A stored file under /images/ or /media/, else the website's own page at that address. Brooke Arnold's Wix site has a
// MEDIA page at /media, copied to public/media/, and her copy answered it "Not found" from storage (Dec 16 2026): every
// address under these two went to storage, so the page was never reached. A stored file is served exactly as before.
async function serveStoredOrPage(request, env, ctx, url) {
  const stored = url.pathname.startsWith("/images/") ? await serveImage(request, env, ctx, url) : await serveMedia(request, env, url);
  if (stored.status !== 404 || !env.ASSETS) return stored;
  const page = await env.ASSETS.fetch(request);
  if (!page.ok) return stored;
  stored.body?.cancel().catch(() => {});
  return page;
}

async function serveInstagramFeed(env) {
  if (!env.MEDIA) return Response.json({ connected: false, items: [] }, { headers: { "cache-control": "public, max-age=60" } });
  const object = await env.MEDIA.get(INSTAGRAM_FEED_KEY);
  if (!object) return Response.json({ connected: false, items: [] }, { headers: { "cache-control": "public, max-age=60" } });
  return new Response(object.body, { headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "public, max-age=300, stale-while-revalidate=86400"
  } });
}

async function serveFacebookFeed(env) {
  if (!env.MEDIA) return Response.json({ connected: false, items: [] }, { headers: { "cache-control": "public, max-age=60" } });
  const object = await env.MEDIA.get(FACEBOOK_FEED_KEY);
  if (!object) return Response.json({ connected: false, items: [] }, { headers: { "cache-control": "public, max-age=60" } });
  return new Response(object.body, { headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "public, max-age=300, stale-while-revalidate=86400"
  } });
}

async function serveEventSnapshot(request, env, calendar = false) {
  if (!env.MEDIA) return new Response("Not found", { status: 404 });
  const object = await env.MEDIA.get(calendar ? EVENTS_ICS_KEY : EVENTS_JSON_KEY);
  if (!object) return new Response("Not found", { status: 404 });
  const etag = object.customMetadata?.etag || object.httpEtag;
  if (etag && request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });
  const headers = new Headers({
    "content-type": calendar ? "text/calendar; charset=utf-8" : "application/json; charset=utf-8",
    "cache-control": calendar ? "public, max-age=300, stale-while-revalidate=86400" : "public, max-age=60, stale-while-revalidate=3600"
  });
  if (etag) headers.set("etag", etag);
  if (calendar) headers.set("content-disposition", 'inline; filename="events.ics"');
  if (calendar) return new Response(object.body, { headers });
  // The list and the calendar read only the events: the parts' blocks and the seating charts stay for the event pages.
  const text = await object.text();
  let body = text;
  try { const { parts, seating, ...rest } = JSON.parse(text); if (parts || seating) body = JSON.stringify(rest); } catch { /* as published */ }
  return new Response(body, { headers });
}

let eventSnapshotCache = { checkedAt: 0, value: null };
async function readEventSnapshot(env) {
  if (eventSnapshotCache.checkedAt > Date.now() - 5000) return eventSnapshotCache.value;
  const object = env.MEDIA ? await env.MEDIA.get(EVENTS_JSON_KEY) : null;
  let value = null;
  if (object) {
    try { value = JSON.parse(await object.text()); } catch { /* an incomplete snapshot cannot become a page */ }
  }
  eventSnapshotCache = { checkedAt: Date.now(), value };
  return value;
}

// The events with a page of their own. ownPages: every event's and series' own page (public/event-page-site.js, drawn by
// the content layer), for the sitemap and for answering at those addresses; without it only an address the owner gave
// an event, as the site's page list has always had them.
function eventDetailRoutes(snapshot, { ownPages = false } = {}) {
  if (!snapshot?.enabled) return [];
  const routes = new Map();
  if (ownPages) for (const series of Object.values(snapshot.series || {})) {
    const raw = String(series?.path || "");
    if (/^\/(?:[A-Za-z0-9._~%-]+\/){1,6}$/.test(raw)) routes.set(raw, { path: raw, name: String(series.title || "Event").slice(0, 200), event: null });
  }
  for (const event of snapshot.events || []) {
    const raw = String((ownPages && event.path) || event.url || "");
    if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("?") || raw.includes("#")) continue;
    const route = raw.endsWith("/") ? raw : raw + "/";
    if (route === "/" || route.startsWith("/api/")) continue;
    routes.set(route, { path: route, name: String(event.title || "Event").slice(0, 200), event });
  }
  return [...routes.values()];
}

async function serveUpdateSnapshot(request, env) {
  if (!env.MEDIA) return new Response("Not found", { status: 404 });
  const object = await env.MEDIA.get(UPDATES_JSON_KEY);
  if (!object) return new Response("Not found", { status: 404 });
  const etag = object.customMetadata?.etag || object.httpEtag;
  if (etag && request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "public, max-age=60, stale-while-revalidate=3600"
  });
  if (etag) headers.set("etag", etag);
  return new Response(object.body, { headers });
}

// The shop as published for this website (src/commerce/store-layout.js). A shop on the split layout is its settings
// (store.json, read again every second) and its list (list.json, parsed once per version); an older shop is one file
// (products.json). The same version is the same object, so the projection over every product is worked out once per
// version for a few seconds, not on every call.
let commerceSnapshotCache = { checkedAt: 0, key: "", raw: null };
let storeListCache = { version: "", rows: null };
let storeProjectionCache = { raw: null, at: 0, value: null };
// list.json is every product, several megabytes in a big shop, and each new copy of this Worker read it from storage
// before its first page, 1-2 seconds of it (Banner's Cave, 2026-12-26). A version never changes, so it is kept in the
// edge cache under its version, and only the first copy in a city reads storage. The address is nobody's page: this
// Worker answers every request itself and never looks a request up there.
async function readStoreList(env, version, ctx) {
  let cache = null, kept = null;
  const address = "https://store-list.invalid/" + STORE_FILES_PREFIX + encodeURIComponent(version);
  try {
    cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
    kept = cache ? await cache.match(address) : null;
    if (kept) { const list = JSON.parse(await kept.text()); if (list.version === version) return list; }
  } catch { /* read from storage */ }
  const object = await env.MEDIA.get(STORE_FILES_PREFIX + "list.json").catch(() => null);
  if (!object) return null;
  const text = await object.text(), list = JSON.parse(text);
  if (cache && list.version === version) {
    const keep = cache.put(address, new Response(text, { headers: { "content-type": "application/json", "cache-control": "public, max-age=86400" } })).catch(() => {});
    if (ctx?.waitUntil) ctx.waitUntil(keep);
  }
  return list;
}

async function readStoreState(env, ctx = null) {
  if (commerceSnapshotCache.checkedAt > Date.now() - 1000) return commerceSnapshotCache;
  const previous = commerceSnapshotCache;
  let key = "", raw = null;
  const settings = env.MEDIA ? await env.MEDIA.get(STORE_FILES_PREFIX + "store.json").catch(() => null) : null;
  if (settings) {
    try {
      const store = JSON.parse(await settings.text());
      if (store.listVersion && storeListCache.version !== store.listVersion) {
        const list = await readStoreList(env, store.listVersion, ctx);
        // A list newer than the settings is used, and read again until the settings catch up.
        if (list) storeListCache = { version: list.version === store.listVersion ? list.version : "", rows: Array.isArray(list.products) ? list.products : [] };
      }
      key = "store " + (settings.etag || settings.httpEtag || "") + " " + store.listVersion + " " + storeListCache.version;
      raw = { ...store, products: storeListCache.rows || [], sourceProducts: [], storeLayout: Number(store.layout) || 3 };
    } catch { raw = null; key = ""; }
  }
  if (!raw && env.MEDIA) {
    const object = await env.MEDIA.get(PRODUCTS_JSON_KEY).catch(() => null);
    if (object) {
      try { raw = JSON.parse(await object.text()); key = "file " + (object.etag || object.httpEtag || ""); } catch { raw = null; key = ""; }
    }
  }
  if (key && key.trim() !== "file" && previous.key === key && previous.raw) raw = previous.raw;
  commerceSnapshotCache = { checkedAt: Date.now(), key, raw };
  return commerceSnapshotCache;
}

async function readCommerceSnapshot(env, ctx = null) {
  const { raw } = await readStoreState(env, ctx);
  if (!raw) return null;
  if (storeProjectionCache.raw !== raw || storeProjectionCache.at < Date.now() - 15000) {
    storeProjectionCache = { raw, at: Date.now(), value: projectShopCatalog(raw, new URLSearchParams()) };
  }
  return storeProjectionCache.value;
}

// One product page, with everything its page shows. On the split layout its rows come from its product file, with the
// list's price, stock and availability over them: the list is always current, a product file can be a minute behind it.
async function readStoreDetail(env, pathname) {
  const snapshot = await readCommerceSnapshot(env);
  if (!snapshot) return null;
  const params = new URLSearchParams([["view", "detail"], ["path", pathname]]);
  const { raw } = commerceSnapshotCache;
  if (!raw?.storeLayout) return projectShopCatalog(snapshot, params);
  const route = (value) => { let text = String(value || "/"); while (text.length > 1 && text.endsWith("/")) text = text.slice(0, -1); return text; };
  const listed = (raw.products || []).filter((row) => route(row.sourcePath) === route(pathname));
  const full = new Map();
  for (const name of [...new Set(listed.map((row) => row.chunk).filter(Boolean))]) {
    const object = await env.MEDIA.get(STORE_FILES_PREFIX + "p/" + name + ".json").catch(() => null);
    try { for (const row of (object ? JSON.parse(await object.text()).rows : null) || []) full.set(row.id, row); } catch { /* the list row alone */ }
  }
  const rows = listed.map((row) => {
    const stored = full.get(row.id);
    if (!stored) return row;
    const current = { ...row };
    delete current.description;
    return { ...stored, ...current, catalog: { ...stored.catalog, ...current.catalog } };
  });
  return projectShopCatalog({ ...raw, products: rows, sourceProducts: [] }, params);
}

// How the owner set the store up in the menu (shop console, Settings); the platform defaults otherwise.
function storeNavigationSettings(snapshot) {
  const saved = snapshot?.storeNavigation || {};
  let today = new Date().toISOString().slice(0, 10);
  try { today = new Intl.DateTimeFormat("en-CA", { timeZone: snapshot?.collectionTimeZone || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); } catch {}
  const local = (href) => String(href || "").startsWith("/") && !String(href).startsWith("//");
  const lists = (from) => (Array.isArray(from) ? from : []).map((group) => ({
    title: String(group.title || ""),
    items: (Array.isArray(group.items) ? group.items : []).filter((item) => local(item.href) && (!item.until || String(item.until) >= today))
  })).filter((group) => group.items.length);
  const groups = lists(saved.groups);
  // A gallery or catalog sells nothing, so it has no cart (storeMode in shop-policy.js).
  const selling = storeMode(snapshot?.storeDisplay) === "shop";
  // Nor has a shop that cannot take an order yet, unless its owner asked for one (cartChosen, normalizeStoreNavigation): a
  // menu saved for its words or its lists has the cart on without anyone having chosen it.
  const cartWaits = selling && saved.showCart !== false && !shopCanSell(snapshot) && saved.cartChosen !== true;
  return {
    // The owner's own store buttons (storeNavigation.buttons): a name, the filtered store page it opens and its own lists.
    buttons: (Array.isArray(saved.buttons) ? saved.buttons : []).filter((button) => button?.label && local(button.href))
      .map((button) => ({ label: String(button.label), href: String(button.href), groups: lists(button.groups) })),
    showStore: saved.showStore !== false, label: String(saved.label || snapshot?.built?.name || "Store"), allLabel: String(saved.allLabel || "All products"),
    cartWaits, showCart: selling && saved.showCart !== false && !cartWaits, cartLabel: String(saved.cartLabel || "Cart"), groups,
    // Whether the cart opens beside the page or on its own page: the shop's setting, or "" to leave each cart link as
    // the website was built (storeCartOpens in shop-policy.js; docs/commerce/store-browsing-extras.md).
    cartOpens: storeCartOpens(snapshot?.storeDisplay, snapshot?.built),
    // A link of the website's own menu the store's drop-down hangs under, instead of a Store button (storeMenuAt in shop-policy.js).
    menuAt: typeof saved.menuAt === "string" && saved.menuAt.startsWith("/") && !saved.menuAt.startsWith("//") ? saved.menuAt : "",
    // Snapshots from before order history was opt-in say enabled without the owner choosing it.
    orderHistory: snapshot?.customerOrderHistory?.optIn === true && snapshot.customerOrderHistory.enabled === true
  };
}

// Whether the shop can take an order: payments connected and working, and sales tax decided (accountReady in
// src/commerce/site-commerce.js). A store file that does not say counts as able, as it did before this was asked.
function shopCanSell(snapshot) {
  return snapshot?.checkoutReady !== false;
}

function cartLinkContent(label) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'
    + '<circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle>'
    + '<path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"></path></svg><span>' + escapeStoreHtml(label) + '</span>';
}

// The Store item: a link to the store, plus (with lists) a button opening a drop-down. It stays a real
// link so the site's own menu-link styles apply to it, and the store opens even without JavaScript.
function storeLinkMarkup(settings, classes) {
  return '<a class="' + classes + '" href="/shop/">' + escapeStoreHtml(settings.label) + '</a>' + storeSubmenuMarkup(settings);
}

function storeListsMarkup(groups) {
  return groups.map((group) => '<li class="ww-store-submenu-group">'
    + (group.title ? '<span class="ww-store-submenu-title">' + escapeStoreHtml(group.title) + '</span>' : "")
    + '<ul>' + group.items.map((item) => '<li><a href="' + escapeStoreHtml(item.href) + '">' + escapeStoreHtml(item.label) + '</a></li>').join("") + '</ul></li>').join("");
}

function storeToggleMarkup(label) {
  return '<button type="button" class="ww-store-toggle" aria-expanded="false" aria-label="' + escapeStoreHtml("More in " + label) + '"><span aria-hidden="true"></span></button>';
}

// attached: under a page of the website's own menu, which is itself the way into the store, so no all-products link.
function storeSubmenuMarkup(settings, attached) {
  if (!settings.groups.length && !settings.orderHistory) return "";
  const lists = storeListsMarkup(settings.groups);
  const history = settings.orderHistory ? '<li><a class="ww-store-submenu-orders" href="/orders/" data-ww-order-history-link>Order history</a></li>' : "";
  return storeToggleMarkup(settings.label) + '<ul class="ww-store-submenu">' + (attached ? "" : '<li><a class="ww-store-submenu-all" href="/shop/">' + escapeStoreHtml(settings.allLabel) + '</a></li>') + lists + history + '</ul>';
}

// Store and Cart as items of the site's own menu: wrapped like its other items and carrying their link class.
function commerceNavigationMarkup({ itemClass = "", linkClass = "", wrap = false, store = true, cart = true, settings = storeNavigationSettings(null) } = {}) {
  const classes = (extra) => [linkClass, extra].filter(Boolean).join(" ");
  const links = [];
  if (store && settings.showStore) links.push(storeLinkMarkup(settings, classes("ww-commerce-nav-link")));
  if (cart && settings.showCart) links.push('<a class="' + classes("ww-commerce-nav-link ww-cart-nav") + '" href="/cart/"' + (settings.cartOpens === "drawer" ? ' data-ww-cart-drawer' : '') + ' aria-label="View shopping cart" title="Shopping cart">'
    + cartLinkContent(settings.cartLabel) + '</a>');
  if (!wrap) return links.join("");
  return links.map((link) => {
    const itemClasses = [itemClass, link.includes("ww-store-submenu") ? "ww-store-menu" : ""].filter(Boolean).join(" ");
    return '<li' + (itemClasses ? ' class="' + itemClasses + '"' : "") + ' data-ww-store-nav>' + link + '</li>';
  }).join("");
}

// Class tokens safe to copy into markup; state classes belong to the item they were on.
function navigationClass(value) {
  return String(value || "").split(" ").filter((token) => /^[A-Za-z0-9_-]+$/.test(token)
    && !["active", "current", "is-active", "is-current", "selected"].includes(token)).join(" ");
}

// A link to one view of the store's list: a sale, a category, a product detail, a date, a search.
function storeListView(href) {
  const path = href.split("?")[0].split("#")[0];
  return (path === "/shop" || path === "/shop/")
    && [...new URLSearchParams(href.split("#")[0].split("?").slice(1).join("?").replace(/&amp;/g, "&"))].some(([key, value]) =>
      value && value !== "*" && (["category", "cutoffDate", "window", "q", "sale", "list"].includes(key) || key.startsWith("attr.")));
}

async function legacyaddCommerceNavigation(response, env) {
  if (!response.ok || !String(response.headers.get("content-type") || "").includes("text/html")
    || typeof HTMLRewriter === "undefined") return response;
  const snapshot = await readCommerceSnapshot(env);
  if (!snapshot?.enabled) return response;
  // Only the site header takes store links; a <header> inside page content
  // (product summaries, articles) is content and must stay untouched.
  const settings = storeNavigationSettings(snapshot);
  const configured = snapshot.storeNavigation?.configured === true;
  let menuFound = false, siteHeader = "pending", contentStarted = false, listClaimed = false;
  let storeLinked = !settings.showStore, cartLinked = !settings.showCart;
  // Under a link of the site's own menu, the store needs no button of its own once that link is found.
  const menuAt = settings.showStore ? settings.menuAt : "";
  const atMenuLink = (path) => Boolean(menuAt) && (path.endsWith("/") ? path : path + "/") === menuAt;
  // Order history goes in the first store menu of the header: the platform Store drop-down or the site's own (renamed) store folder.
  let historyPlaced = !settings.orderHistory;
  const withHistory = () => { const current = historyPlaced ? { ...settings, orderHistory: false } : settings; historyPlaced = true; return current; };
  const folders = [];
  const itemClasses = new Map(), linkClasses = new Map();
  const tally = (counts, value) => counts.set(value, (counts.get(value) || 0) + 1);
  // The most common item and link class is an ordinary menu item; a call-to-action button is the exception.
  const common = (counts) => [...counts].sort((left, right) => right[1] - left[1])[0]?.[0] || "";
  const missing = (wrap) => commerceNavigationMarkup({ itemClass: common(itemClasses), linkClass: common(linkClasses), wrap,
    store: !storeLinked, cart: !cartLinked, settings: !storeLinked && settings.showStore ? withHistory() : settings });
  const MENU = "header nav ul, header ul.nav-list, header ul#primary-nav";
  // Store styles load first, so the site's own stylesheet can restyle the store.
  return addStoreButtons(new HTMLRewriter().on("head", { element(element) { element.prepend('<link rel="stylesheet" href="/shop.css">', { html: true }); } }).on("main, article", {
    element() { contentStarted = true; }
  }).on("header", {
    element(element) {
      if (siteHeader !== "pending" || contentStarted) return;
      siteHeader = "open";
      menuFound = element.getAttribute("data-ww-commerce-nav") === "true";
      element.onEndTag((endTag) => {
        siteHeader = "closed";
        if (!menuFound && (!storeLinked || !cartLinked)) endTag.before('<nav aria-label="Store" class="ww-commerce-navigation">' + missing(false) + '</nav>', { html: true });
      });
    }
  }).on("header a[href]", {
    element(element) {
      if (siteHeader !== "open") return;
      const folder = folders[folders.length - 1];
      if (folder && element.getAttribute("data-ww-store-entry") === "true" && !folder.store) {
        folder.store = true;
        folder.linkClass = navigationClass(element.getAttribute("class"));
      }
      const href = String(element.getAttribute("href") || "");
      if (!href.startsWith("/") || href.startsWith("//")) return;
      const path = href.split("?")[0].split("#")[0];
      const store = path === "/shop" || path.startsWith("/shop/"), cart = path === "/cart" || path.startsWith("/cart/");
      // A link to one view of the store's list (a sale, a category, a detail) is not the way into the store, so the
      // header still gets its Store button (the same list as isShopView in scripts/commerce/shop-connections.mjs).
      const view = storeListView(href);
      if (store && !view) storeLinked = true;
      if (cart) cartLinked = true;
      // The store's script opens the cart beside the page from a link marked for it, and adding a product opens it too.
      if (cart && settings.cartOpens === "drawer") element.setAttribute("data-ww-cart-drawer", "");
      else if (cart && settings.cartOpens === "page") element.removeAttribute("data-ww-cart-drawer");
      // Links the platform put in the menu at build time follow the owner's menu settings too.
      const classes = " " + String(element.getAttribute("class") || "") + " ";
      if (!classes.includes(" ww-commerce-nav-link ")) return;
      if (store && (path === "/shop" || path === "/shop/")) {
        if (configured && !settings.showStore) element.replace('<span hidden data-ww-store-hidden></span>', { html: true });
        else if (configured || settings.orderHistory) {
          if (configured) element.setInnerContent(settings.label);
          element.after(storeSubmenuMarkup(withHistory()), { html: true });
        }
      } else if (cart && (configured || !settings.showCart)) {
        // A copied header's own cart icon is part of its design, so it stays while the shop is being set up.
        const icon = classes.includes(" ww-sh-icon ");
        if (!settings.showCart) { if (!settings.cartWaits || !icon) element.replace('<span hidden data-ww-store-hidden></span>', { html: true }); }
        else if (classes.includes(" ww-cart-nav ") && !icon) element.setInnerContent(cartLinkContent(settings.cartLabel), { html: true });
      }
    }
  }).on("header nav a[href], header ul.nav-list a[href], header ul#primary-nav a[href]", {
    element(element) {
      if (siteHeader !== "open" || !menuAt) return;
      const href = String(element.getAttribute("href") || "");
      if (!href.startsWith("/") || href.startsWith("//") || !atMenuLink(href.split("?")[0].split("#")[0])) return;
      // Every copy of the link (a phone menu repeats the header's) carries the drop-down; Order history goes in the first.
      storeLinked = true;
      element.after(storeSubmenuMarkup(withHistory(), true), { html: true });
    }
  }).on("header ul.nav-submenu", {
    element(element) {
      if (siteHeader !== "open") return;
      const folder = { store: false, linkClass: "" };
      folders.push(folder);
      element.onEndTag((endTag) => {
        folders.pop();
        if (!folder.store || historyPlaced) return;
        historyPlaced = true;
        endTag.before('<li><a' + (folder.linkClass ? ' class="' + folder.linkClass + '"' : "") + ' href="/orders/" data-ww-order-history-link>Order history</a></li>', { html: true });
      });
    }
  }).on(MENU, {
    element(element) {
      if (siteHeader !== "open" || menuFound || listClaimed) return;
      // The first list is the menu; a nested list is a dropdown inside it.
      listClaimed = true;
      if (element.getAttribute("data-ww-commerce-nav") === "true") { menuFound = true; return; }
      element.onEndTag((endTag) => {
        if (menuFound) return;
        menuFound = true;
        if (!storeLinked || !cartLinked) endTag.before(missing(true), { html: true });
      });
    }
  }).on("header nav li, header ul.nav-list li, header ul#primary-nav li", {
    element(element) { if (siteHeader === "open" && !menuFound) tally(itemClasses, navigationClass(element.getAttribute("class"))); }
  }).on("header nav a[href], header ul.nav-list a[href], header ul#primary-nav a[href]", {
    element(element) { if (siteHeader === "open" && !menuFound) tally(linkClasses, navigationClass(element.getAttribute("class"))); }
  }).on("header nav", {
    element(element) {
      if (siteHeader !== "open") return;
      // An element can only be read inside its own handler; reading it at the end tag throws and cuts the page off.
      const declared = element.getAttribute("data-ww-commerce-nav") === "true";
      element.onEndTag((endTag) => {
        if (menuFound || declared) return;
        menuFound = true;
        if (!storeLinked || !cartLinked) endTag.before(missing(false), { html: true });
      });
    }
  }).transform(response), settings);
}

// The owner's own store buttons, as items of the header's menu just before the Store item (before the cart when there is no
// Store, else last), in every copy of the menu that has one. Where they go is only known once the whole menu has been
// read, so the page is read first and written second; a website with no such buttons never pays for it.
async function addStoreButtons(response, settings) {
  const buttons = settings.buttons;
  if (!buttons.length || !response.ok || !String(response.headers.get("content-type") || "").includes("text/html")
    || typeof HTMLRewriter === "undefined") return response;
  const html = await response.text();
  const LISTS = "header nav ul, header ul.nav-list, header ul#primary-nav", ITEMS = "header nav li, header ul.nav-list li, header ul#primary-nav li";
  // A Store item the owner switched off leaves its place behind (data-ww-store-hidden), which still says where the store goes.
  const LINKS = "header nav a[href], header ul.nav-list a[href], header ul#primary-nav a[href], header [data-ww-store-hidden]";
  // The site header only, as addCommerceNavigation: the first header, and none inside the page's content.
  const walk = (visit) => {
    let state = "pending", depth = 0, item = -1, list = -1;
    return new HTMLRewriter().on("main, article", { element() { if (state === "pending") state = "closed"; } }).on("header", {
      element(element) {
        if (state !== "pending") return;
        state = "open";
        element.onEndTag((endTag) => { state = "closed"; visit.header?.(endTag); });
      }
    }).on(LISTS, {
      element(element) {
        if (state !== "open" || depth) return;
        list += 1;
        const index = list;
        element.onEndTag((endTag) => visit.list?.(endTag, index));
      }
    }).on(ITEMS, {
      element(element) {
        if (state !== "open") return;
        depth += 1;
        element.onEndTag(() => { depth -= 1; });
        if (depth === 1) { item += 1; visit.item?.(element, item); }
      }
    }).on(LINKS, { element(element) { if (state === "open" && depth) visit.link?.(element, item, depth, list); } });
  };
  // One place in each copy of the menu: the first item of each kind, by the copy it is in.
  const storeItems = new Map(), hiddenItems = new Map(), cartItems = new Map();
  const first = (places, list, item) => { if (!places.has(list)) places.set(list, item); };
  const itemClasses = new Map(), linkClasses = new Map();
  const tally = (counts, value) => counts.set(value, (counts.get(value) || 0) + 1);
  const common = (counts) => [...counts].sort((left, right) => right[1] - left[1])[0]?.[0] || "";
  let lists = 0;
  await walk({
    list: () => { lists += 1; },
    item: (element) => {
      const classes = navigationClass(element.getAttribute("class")).split(" ").filter((token) => token && token !== "ww-store-menu").join(" ");
      if (!element.hasAttribute("data-ww-store-nav")) tally(itemClasses, classes);
    },
    link: (element, item, depth, list) => {
      if (element.hasAttribute("data-ww-store-hidden")) { first(hiddenItems, list, item); return; }
      const href = String(element.getAttribute("href") || ""), path = href.split("?")[0].split("#")[0], classes = navigationClass(element.getAttribute("class"));
      const platform = (" " + classes + " ").includes(" ww-commerce-nav-link ");
      if (((path === "/shop" || path === "/shop/") && !storeListView(href)) || (settings.showStore && settings.menuAt && (path.endsWith("/") ? path : path + "/") === settings.menuAt)) first(storeItems, list, item);
      if (path === "/cart" || path === "/cart/") first(cartItems, list, item);
      if (depth === 1 && !platform) tally(linkClasses, classes);
    }
  }).transform(new Response(html, { headers: { "content-type": "text/html" } })).arrayBuffer();
  const before = new Set(([storeItems, hiddenItems, cartItems].find((found) => found.size) || cartItems).values());
  const link = (button) => '<a class="' + [common(linkClasses), "ww-store-button"].filter(Boolean).join(" ") + '" href="' + escapeStoreHtml(button.href) + '">' + escapeStoreHtml(button.label) + '</a>';
  const items = buttons.map((button) => {
    const classes = [common(itemClasses), button.groups.length ? "ww-store-menu" : ""].filter(Boolean).join(" ");
    return '<li' + (classes ? ' class="' + classes + '"' : "") + ' data-ww-store-button>' + link(button)
      + (button.groups.length ? storeToggleMarkup(button.label) + '<ul class="ww-store-submenu">' + storeListsMarkup(button.groups) + '</ul>' : "") + '</li>';
  }).join("");
  return walk({
    item: (element, item) => { if (before.has(item)) element.before(items, { html: true }); },
    list: (endTag, index) => { if (!before.size && index === 0) endTag.before(items, { html: true }); },
    // A header with no list for its menu takes them as plain links.
    header: (endTag) => { if (!before.size && !lists) endTag.before('<nav aria-label="Shop" class="ww-commerce-navigation">' + buttons.map(link).join("") + '</nav>', { html: true }); }
  }).transform(new Response(html, response));
}

async function legacycommerceRoutes(env) {
  const snapshot = await readCommerceSnapshot(env);
  if (!snapshot?.enabled) return [];
  // A gallery has no product pages and a catalog nothing to check out (storeMode in shop-policy.js).
  const mode = storeMode(snapshot.storeDisplay);
  const routes = new Map([["/shop/", { path: "/shop/", name: "Store" }],
    ...(mode === "shop" ? [["/checkout/", { path: "/checkout/", name: "Checkout" }]] : [])]);
  for (const product of mode === "gallery" ? [] : [...(snapshot?.sourceProducts || []), ...(snapshot?.products || [])]) {
    const rawPath = String(product.sourcePath || "");
    if (!rawPath.startsWith("/") || rawPath.startsWith("//")) continue;
    try {
      const parsed = new URL(rawPath, "https://store.invalid");
      if (parsed.origin !== "https://store.invalid" || parsed.search || parsed.hash) continue;
      const route = parsed.pathname.endsWith("/") ? parsed.pathname : parsed.pathname + "/";
      routes.set(route, { path: route, name: String(product.title || "Product").slice(0, 200) });
    } catch { /* invalid owner/source paths do not become public routes */ }
  }
  return [...routes.values()].sort((left, right) => left.path.localeCompare(right.path));
}

function isPageListAddress(pathname) {
  try { return decodeURIComponent(pathname).replace(/^[/]+/, "/") === "/site-manifest.json"; } catch { return false; }
}

async function legacyaddCommerceRoutesToManifest(response, env) {
  if (!response.ok) return response;
  let manifest;
  try { manifest = await response.json(); } catch { return response; }
  const hidden = new Set((await readCommerceSnapshot(env))?.hiddenProductPaths || []);
  const routes = new Map((manifest.routes || []).filter((route) => !hidden.has(route.path)).map((route) => [route.path, route]));
  const storeRoutes = await commerceRoutes(env);
  for (const route of storeRoutes) {
    if (!routes.has(route.path)) routes.set(route.path, { ...route, purpose: "Managed product detail" });
  }
  if (storeRoutes.some((route) => route.path === "/checkout/") && !routes.has("/cart/")) {
    routes.set("/cart/", { path: "/cart/", name: "Cart", purpose: "Review your selected products" });
  }
  for (const route of eventDetailRoutes(await readEventSnapshot(env))) {
    routes.set(route.path, { path: route.path, name: route.name, purpose: "Managed event detail" });
  }
  // Public: only names and addresses leave, never the plan's notes, which files written before Dec 23 2026 still hold.
  return Response.json({ ...manifest,
    routes: [...routes.values()].map(({ name, path, sourcePath }) => ({ name, path, ...(sourcePath ? { sourcePath } : {}) })),
    ...(Array.isArray(manifest.sections) ? { sections: manifest.sections.map(({ name, anchor }) => ({ name, anchor })) } : {})
  }, {
    headers: { "cache-control": "public, max-age=60, stale-while-revalidate=3600" }
  });
}

async function legacyaddCommerceRoutesToSitemap(body, env, origin) {
  const snapshot = await readCommerceSnapshot(env);
  // Search engines are not sent to a cart nobody can fill: a gallery's, a catalog's, or a shop's before it can take an
  // order. The two pages can be in the file written at build time as well.
  const closed = snapshot?.enabled && !(storeMode(snapshot.storeDisplay) === "shop" && shopCanSell(snapshot)) ? ["/cart/", "/checkout/"] : [];
  const hidden = new Set([...(snapshot?.hiddenProductPaths || []), ...closed]);
  body = String(body).replace(/<url>\s*<loc>([^<]+)<\/loc>[\s\S]*?<\/url>/g, (entry, loc) => {
    try { return hidden.has(new URL(loc, origin).pathname) ? "" : entry; } catch { return entry; }
  });
  const known = new Set([...String(body).matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => {
    try { return new URL(match[1], origin).pathname; } catch { return ""; }
  }));
  const storeRoutes = (await commerceRoutes(env)).filter((route) => !closed.includes(route.path));
  const routes = [...storeRoutes, ...(storeRoutes.some((route) => route.path === "/checkout/") ? [{ path: "/cart/", name: "Cart" }] : []),
    // The shop's written policy pages (serveStorePolicy), which have no file behind them either.
    ...(snapshot?.enabled ? snapshot.storePolicies || [] : []),
    ...eventDetailRoutes(await readEventSnapshot(env), { ownPages: true })];
  if (!routes.length) return String(body);
  const additions = routes.filter((route) => !known.has(route.path)).map((route) => {
    const loc = escapeStoreHtml(new URL(route.path, origin).href);
    return "<url><loc>" + loc + "</loc></url>";
  }).join("");
  return additions ? String(body).replace(/<\/urlset>\s*$/i, additions + "</urlset>") : String(body);
}

function projectShopCatalog(snapshot, params) {
  snapshot = { ...snapshot, collectionTimeZone: SHOP_COLLECTION_CONFIG.timeZone || snapshot.collectionTimeZone || "UTC" };
  const route = (value) => String(value || "/").replace(/\/+$/, "") || "/";
  const byId = new Map();
  for (const row of [...snapshot.sourceProducts || [], ...snapshot.products || []]) byId.set(row.id, row);
  const expired = [...byId.values()].filter(row => productExpired(row, snapshot.retentionPolicy));
  const expiredIds = new Set(expired.map(row => row.id));
  let rows = [...byId.values()].filter((row) => row.catalog?.visible !== false && !expiredIds.has(row.id)).map((row) => {
    const closed = row.catalog?.saleType === "preorder" && row.catalog?.orderCutoffAt
      && Date.parse(row.catalog.orderCutoffAt) <= Date.now();
    return { ...productSalePrice(row), purchasable: row.purchasable && !closed, orderingClosed: Boolean(closed) };
  });
  // A product the source priced as a range ($2.50 to $4.50) is marked, when it is the only option on sale of its product
  // (its active ones, else all) and not itself on sale: every place that draws a price then reads the one mark.
  const ofProduct = new Map();
  for (const row of rows) ofProduct.set(row.sourceKey || row.id, [...(ofProduct.get(row.sourceKey || row.id) || []), row]);
  for (const group of ofProduct.values()) {
    const shown = group.some((row) => row.active) ? group.filter((row) => row.active) : group;
    const only = shown.length === 1 ? shown[0] : null;
    if (only && !only.onSale && Number.isSafeInteger(only.sourcePriceHigh) && Number.isSafeInteger(Number(only.priceAmount)) && only.sourcePriceHigh > Number(only.priceAmount)) only.sourceRange = true;
  }
  const view = params.get("view");
  const visiblePaths = new Set(rows.map(row => row.sourcePath));
  const base = { ...snapshot, hiddenProductPaths: [...new Set([...(snapshot.hiddenProductPaths || []), ...expired.filter(row => !visiblePaths.has(row.sourcePath)).map(row => row.sourcePath)])], products: [], sourceProducts: [] };
  const result = (selected) => ({ ...base, sourceProducts: selected.filter((row) => !row.active), products: selected.filter((row) => row.active) });
  if (view === "detail") return result(rows.filter((row) => route(row.sourcePath) === route(params.get("path"))));
  if (view === "cart") {
    const ids = new Set(String(params.get("ids") || "").split(",").slice(0, 100));
    return result(rows.filter((row) => ids.has(row.id)));
  }
  if (view !== "list") return result(rows);
  const category = params.get("category") || "*";
  const categoriesOf = (row) => [row.categoryPath, ...(row.catalog?.categories || []).map((item) => item.path || item.label)].filter(Boolean);
  const attributesOf = (row) => ({ ...(row.catalog?.attributes || {}), ...(row.variantOptions || {}) });
  const categories = new Map();
  const attributes = new Map();
  for (const row of rows) {
    // A name the shop was given (from any of its products) wins over one made from the address (named: false), and an
    // address alone is never shown: it is put in words.
    for (const value of categoriesOf(row)) {
      const entry = row.catalog?.categories?.find((item) => (item.path || item.label) === value);
      const given = entry?.label && entry.named !== false;
      const before = categories.get(value);
      if (before?.given && !given) continue;
      categories.set(value, { value, label: entry?.label || (value.startsWith("/") ? categoryName(value) || value : value), given });
    }
  }
  const layout = storeCardLayout(snapshot.storeDisplay);
  const gallery = storeMode(snapshot.storeDisplay) === "gallery";
  // Cards that show pre-order dates let shoppers pick one of the order-by days still to come.
  const today = new Date().toISOString().slice(0, 10);
  const cutoffDates = layout.parts.includes("dates") ? [...new Set(rows.map(row => productCutoffDay(row, snapshot.collectionTimeZone || "UTC")).filter(day => day && day >= today))].sort().slice(0, 30) : [];
  if (params.get("cutoffDate")) rows = rows.filter(row => productCutoffDay(row, snapshot.collectionTimeZone || "UTC") === params.get("cutoffDate"));
  // Suggestions (docs/commerce/product-suggestions.md): the products to show beside one product (related=<its page's
  // address>) or beside a cart (with=<the ids in it>). Never the products themselves, and in a shop only what can be
  // bought online now. The owner's picks for those products come first, in the order given; then whatever shares the
  // most categories, brand and tags with them; then the rest, so a small shop with no categories still has some.
  const inCart = new Set(String(params.get("with") || "").split(",").slice(0, 100));
  const beside = params.has("related") ? rows.filter((row) => route(row.sourcePath) === route(params.get("related")))
    : params.has("with") ? rows.filter((row) => inCart.has(row.id)) : null;
  let suggestionRank = null;
  if (beside) {
    const own = new Set(beside.map((row) => row.sourceKey || row.id));
    const selling = storeMode(snapshot.storeDisplay) === "shop";
    rows = !beside.length ? [] : rows.filter((row) => !own.has(row.sourceKey || row.id)
      && (!selling || (row.active && row.purchasable && row.catalog?.inStoreOnly !== true)));
    const picks = beside.flatMap((row) => row.catalog?.related || []).map(String);
    const lower = (value) => String(value || "").toLowerCase();
    const besideCategories = new Set(beside.flatMap(categoriesOf).map(route));
    const besideTags = new Set(beside.flatMap((row) => row.catalog?.tags || []).map(lower));
    const besideBrands = new Set(beside.map((row) => lower(row.catalog?.brand)).filter(Boolean));
    suggestionRank = (group) => {
      const picked = group.map((row) => picks.findIndex((pick) => pick === row.sourceKey || pick === row.id || route(pick) === route(row.sourcePath)))
        .filter((at) => at !== -1);
      const row = group[0];
      return { pick: picked.length ? Math.min(...picked) : Infinity,
        score: categoriesOf(row).filter((value) => besideCategories.has(route(value))).length * 4
          + (besideBrands.has(lower(row.catalog?.brand)) ? 2 : 0)
          + (row.catalog?.tags || []).filter((tag) => besideTags.has(lower(tag))).length,
        place: Number.isSafeInteger(row.catalog?.position) ? row.catalog.position : Infinity };
    };
  }
  if (category !== "*") rows = rows.filter((row) => categoriesOf(row).some((value) => route(value) === route(category)));
  // The products a shopper looked at before (paths=<their pages' addresses>, newest first; docs/commerce/store-browsing-extras.md):
  // those products and no others, in the order asked for, whether or not they can be bought now.
  const viewed = params.has("paths") ? String(params.get("paths") || "").split(",").slice(0, 200).map(route) : null;
  if (viewed) rows = rows.filter((row) => viewed.includes(route(row.sourcePath)));
  // A shopper's own list (ids=<product ids>, in the order asked for; docs/commerce/shopper-lists.md). With buy=1, only
  // what can be bought online now.
  const listed = params.has("ids") ? String(params.get("ids") || "").split(",").slice(0, 200) : null;
  if (listed) rows = rows.filter((row) => listed.includes(row.id) && (params.get("buy") !== "1" || (row.active && row.purchasable && row.catalog?.inStoreOnly !== true)));
  // A rolling window: only products whose order cutoff is the next one still open.
  let cutoffWindow = null;
  if (params.get("window") === "next-cutoff") {
    const day = (row) => { const at = Date.parse(row.catalog?.orderCutoffAt || ""); return at > Date.now() ? new Date(at).toISOString().slice(0, 10) : ""; };
    const next = rows.map(day).filter(Boolean).sort()[0] || "";
    rows = next ? rows.filter((row) => day(row) === next) : [];
    const first = rows[0]?.catalog?.orderCutoffAt || null;
    cutoffWindow = { name: "next-cutoff", cutoffAt: first };
  }
  // One row per upcoming order cutoff date (window=cutoffs, groups=N, at most 12): the products of the next N dates still
  // open, nearest first, so a list of rows by date rolls forward on its own as each date passes. Each date keeps its own
  // first pageSize products (cutoffGroups says how many it has), so no row crowds out the next.
  let cutoffDays = null, open = null;
  if (params.get("window") === "cutoffs") {
    const zone = snapshot.collectionTimeZone || "UTC";
    open = (row) => Date.parse(row.catalog?.orderCutoffAt || "") > Date.now() ? productCutoffDay(row, zone) : "";
    // At most 12 (Banner's Cave asked for seven, 2026-12-15; six was the old cap). Written here, never as a module
    // constant: a site's own server code is a copy of this function without the module around it, so a name defined
    // outside it is undefined there (PR 1489 did that, and every rows-by-date list on the site answered 500).
    const wanted = Math.min(12, Math.max(1, Math.floor(Number(params.get("groups")) || 4)));
    cutoffDays = [...new Set(rows.map(open).filter(Boolean))].sort().slice(0, wanted);
    rows = rows.filter((row) => cutoffDays.includes(open(row)));
    cutoffDays = cutoffDays.map((day) => ({ day, cutoffAt: rows.find((row) => open(row) === day)?.catalog?.orderCutoffAt || null }));
  }
  // What is on sale now (sale=1): the Sale link's list. How many products are, before that filter, tells the filter
  // bar whether to offer it.
  const onSaleCount = new Set(rows.filter((row) => row.onSale).map((row) => row.sourceKey || row.id)).size;
  if (params.get("sale") === "1") rows = rows.filter((row) => row.onSale);
  const query = String(params.get("q") || "").trim().toLowerCase().slice(0, 200);
  if (query) rows = rows.filter((row) => [row.title, row.description, row.sku, row.catalog?.brand, ...(row.catalog?.tags || [])].join(" ").toLowerCase().includes(query));
  // Cross-category variant choices (meal preparation, clothing size, etc.)
  // are not useful together. Collect relevant facets before attribute filters.
  for (const row of rows) {
    const valuesByName = category !== "*" || categories.size <= 1 ? attributesOf(row)
      : Object.fromEntries(Object.entries(row.catalog?.attributes || {}).filter(([name]) => !Object.hasOwn(row.variantOptions || {}, name)));
    for (const [name, values] of Object.entries(valuesByName)) {
      const facet = attributes.get(name) || new Set();
      for (const value of [].concat(values || [])) facet.add(String(value));
      attributes.set(name, facet);
    }
  }
  // One attr.<Detail> parameter: a value, A|B for any of several, !A|B for none of them (a store menu's limited list).
  // Written inline: this function is copied into every site's server, so nothing outside it travels with it.
  // A value some product really has, exactly as written (a detail called "!Hot" or "Fast|Loud"), is that value and nothing else.
  // A link made before the owner renamed the detail says its earlier name (storeDisplay.renamed).
  for (const [key, value] of params) if (key.startsWith("attr.")) {
    const renamed = snapshot.storeDisplay?.renamed || {}, asked = key.slice(5);
    const name = !attributes.has(asked) && Object.hasOwn(renamed, asked) ? renamed[asked] : asked;
    const exact = Boolean(attributes.get(name)?.has(value));
    const none = !exact && value.startsWith("!"), wanted = exact ? [value] : (none ? value.slice(1) : value).split("|");
    rows = rows.filter((row) => {
      const have = [].concat(attributesOf(row)[name] || []).map(String);
      return none ? !wanted.some((item) => have.includes(item)) : wanted.some((item) => have.includes(item));
    });
  }
  const groups = new Map();
  for (const row of rows) {
    const key = row.sourceKey || row.id;
    const group = groups.get(key) || []; group.push(row); groups.set(key, group);
  }
  let entries = [...groups.values()];
  const amount = (group) => Math.min(...group.filter((row) => row.priceAmount != null && Number.isFinite(Number(row.priceAmount))).map((row) => Number(row.priceAmount)));
  // The shopper's choice, else the first order the owner chose for the filter bar (storeDisplay.defaultSort), else the
  // list's own: a list copied from another site asks for that site's order (order=source), any other is by name.
  const sort = params.get("sort") || snapshot.storeDisplay?.defaultSort || (params.get("order") === "source" ? "source" : "") || "name";
  const byTitle = (a, b) => String(a[0].title).localeCompare(String(b[0].title));
  // The source's order: each product's place in this list's collection on the site it was copied from, or in its list of
  // all products for a list of everything (TheGlamourAddict's hand-ordered /collections/frontpage/, Nov 23 2026). What
  // the source did not list (added since, or never seen) follows, by name.
  const places = sort === "source" ? new Map(entries.map((group) => [group, Math.min(...group.map((row) => {
    const at = category === "*" ? row.catalog?.position
      : (row.catalog?.categories || []).find((item) => route(item.path || item.label) === route(category))?.position;
    return Number.isSafeInteger(at) ? at : Infinity;
  }))])) : null;
  // Newest: when the product was added. Order-by date: the next cutoff still open first; closed or undated ones last.
  const when = (group) => sort === "newest"
    ? Math.max(...group.map((row) => Date.parse(row.createdAt || "") || -Infinity))
    : Math.min(...group.map((row) => { const at = Date.parse(row.catalog?.orderCutoffAt || ""); return at > Date.now() ? at : Infinity; }));
  const ranks = suggestionRank ? new Map(entries.map((group) => [group, suggestionRank(group)])) : null;
  entries.sort((a, b) => {
    if (viewed) return viewed.indexOf(route(a[0].sourcePath)) - viewed.indexOf(route(b[0].sourcePath));
    if (listed) return Math.min(...a.map((row) => listed.indexOf(row.id))) - Math.min(...b.map((row) => listed.indexOf(row.id)));
    if (ranks) {
      const left = ranks.get(a), right = ranks.get(b);
      if (left.pick !== right.pick) return left.pick < right.pick ? -1 : 1;
      if (left.score !== right.score) return right.score - left.score;
      return left.place === right.place ? byTitle(a, b) : left.place < right.place ? -1 : 1;
    }
    if (places) { const left = places.get(a), right = places.get(b); return left === right ? byTitle(a, b) : left < right ? -1 : 1; }
    if (sort === "name-desc") return byTitle(b, a);
    if (sort === "newest" || sort === "cutoff") {
      const left = when(a), right = when(b);
      if (left === right) return byTitle(a, b);
      return Math.sign(sort === "newest" ? right - left : left - right);
    }
    if (!["price-asc", "price-desc"].includes(sort)) return byTitle(a, b);
    const left = amount(a), right = amount(b);
    if (!Number.isFinite(left) || !Number.isFinite(right)) return Number.isFinite(left) ? -1 : Number.isFinite(right) ? 1 : 0;
    // Different currencies are grouped, never presented as converted prices.
    return String(a[0].currency).localeCompare(String(b[0].currency)) || (sort === "price-desc" ? right - left : left - right);
  });
  const pageSize = Math.min(48, Math.max(1, Math.floor(Number(params.get("pageSize")) || 24)));
  const total = entries.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.get("page")) || 1)));
  // Rows by date: each date's first pageSize products, in the list's order, the nearest date first.
  let cutoffGroups = null, shown = entries.slice((page - 1) * pageSize, page * pageSize);
  if (cutoffDays) {
    const dayOf = (group) => group.map(open).filter(Boolean).sort()[0] || "";
    const byDay = new Map(cutoffDays.map(({ day }) => [day, []]));
    for (const group of entries) byDay.get(dayOf(group))?.push(group);
    shown = [...byDay.values()].flatMap((list) => list.slice(0, pageSize));
    cutoffGroups = cutoffDays.map(({ day, cutoffAt }) => ({ day, cutoffAt, total: byDay.get(day).length }));
  }
  // Lists use only a thumbnail and the data needed to summarize the real variants.
  const selected = shown.map((group) => {
    const active = group.filter((variant) => variant.active);
    const displayed = active.length ? active : group;
    const row = displayed[0];
    const amounts = displayed.filter((variant) => variant.priceAmount != null && Number.isFinite(Number(variant.priceAmount))).map((variant) => Number(variant.priceAmount));
    const currencies = new Map();
    for (const variant of displayed) {
      if (variant.priceAmount == null || !Number.isFinite(Number(variant.priceAmount))) continue;
      const values = currencies.get(variant.currency) || []; values.push(Number(variant.priceAmount)); currencies.set(variant.currency, values);
    }
    // One product the source priced as a range ($2.50 to $4.50) draws its range, unless it is on sale.
    const sourceHigh = row.sourceRange === true ? row.sourcePriceHigh : null;
    if (sourceHigh !== null) amounts.push(sourceHigh);
    if (sourceHigh !== null) currencies.set(row.currency, [...(currencies.get(row.currency) || []), sourceHigh]);
    return { priceRanges: [...currencies].map(([currency, values]) => ({ currency, low: Math.min(...values), high: Math.max(...values) })),
      id: row.id, sourceKey: row.sourceKey, sourcePath: row.sourcePath, categoryPath: row.categoryPath,
      // The product's own picture where it keeps one apart from its options' (catalog.productImage), else its first row's.
      title: row.title, imageUrl: row.catalog?.productImage || row.imageUrl || row.catalog?.images?.[0]?.url,
      // Its published reviews' average and count (docs/commerce/product-reviews.md), for the card's stars.
      ...(row.rating?.count > 0 ? { rating: { average: row.rating.average, count: row.rating.count } } : {}),
      // A gallery has no product pages, so its cards carry the whole description, not the first few words.
      ...((gallery || layout.parts.includes("summary")) && row.description ? { summary: (() => {
        const text = String(row.description).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
        const most = gallery ? 1200 : 160;
        return text.length > most ? text.slice(0, most).replace(/\s+\S*$/, "") + "…" : text;
      })() } : {}),
      priceAmount: amounts.length ? Math.min(...amounts) : null,
      ...(sourceHigh !== null ? { sourceRange: true } : {}),
      ...(layout.details.length ? { details: Object.fromEntries(layout.details.map((name) => [name, [].concat(attributesOf(row)[name] ?? []).map(String).filter(Boolean)]).filter(([, values]) => values.length)) } : {}),
      priceHighAmount: amounts.length ? Math.max(...amounts) : null,
      regularPriceAmount: row.regularPriceAmount, onSale: displayed.some(variant => variant.onSale),
      // Every option on sale from one regular price (a Shopify product's sizes, each with the same compare-at
      // price): the card can show that price crossed out. Options at different regular prices, or only some on
      // sale, never are.
      ...(displayed.length > 1 && displayed.every((variant) => variant.onSale && variant.regularPriceAmount != null
        && variant.currency === row.currency && Number(variant.regularPriceAmount) === Number(row.regularPriceAmount)) ? { regularShared: true } : {}),
      catalog: { saleType: row.catalog?.saleType, orderCutoffAt: row.catalog?.orderCutoffAt, orderCutoffTimeZone: row.catalog?.orderCutoffTimeZone,
        releaseAt: row.catalog?.releaseAt, releaseDate: row.catalog?.releaseDate, ...(row.catalog?.inStoreOnly === true ? { inStoreOnly: true } : {}),
        // Its maker, for a card that shows it (a copied Shopify theme's vendor line, product-card-runtime.mjs).
        ...(row.catalog?.brand ? { brand: row.catalog.brand } : {}) },
      orderingClosed: group.every((variant) => variant.orderingClosed),
      // Which row by date it belongs to (window=cutoffs).
      ...(open ? { cutoffDay: group.map(open).filter(Boolean).sort()[0] || "" } : {}),
      currency: row.currency, active: group.some((variant) => variant.active),
      purchasable: group.some((variant) => variant.active && variant.purchasable), variantCount: group.length
    };
  });
  return { ...result(selected), pagination: cutoffGroups ? { page: 1, pageSize, pages: 1, total: selected.length } : { page, pageSize, pages, total },
    ...(cutoffWindow ? { cutoffWindow } : {}), ...(cutoffGroups ? { cutoffGroups } : {}), facets: {
    categories: [...categories.values()].map(({ value, label }) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
    ...(cutoffDates.length ? { cutoffDates } : {}),
    ...(onSaleCount ? { onSale: onSaleCount } : {}),
    attributes: Object.fromEntries([...attributes].sort(([a], [b]) => a.localeCompare(b)).map(([name, values]) => [name, [...values].sort((a, b) => {
      // Dates in order, and $5–$10 before $10–$25; everything else as before.
      const day = /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/, price = /^\D{0,3}\d[\d,]*(?:–|\+)/;
      if (day.test(a) && day.test(b)) return Date.parse(a) - Date.parse(b);
      if (price.test(a) && price.test(b)) return Number(a.match(/\d[\d,]*/)[0].replace(/,/g, "")) - Number(b.match(/\d[\d,]*/)[0].replace(/,/g, ""));
      return a < b ? -1 : a > b ? 1 : 0;
    })]))
  } };
}


function productTemplateMoney(amount, currency, format) {
  if (amount === null || amount === undefined || amount === "" || !Number.isFinite(Number(amount)) || !currency) return "";
  const code = String(currency).toUpperCase();
  let digits = 2;
  try { digits = new Intl.NumberFormat("en-US", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits; }
  catch { return ""; }
  const major = Number(amount) / Math.pow(10, digits);
  if (!format || String(format.currency || "").toUpperCase() !== code) {
    try { return new Intl.NumberFormat("en-US", { style: "currency", currency: code }).format(major); } catch { return ""; }
  }
  const fraction = format.fraction === 0 && Math.round(major * 100) % 100 !== 0 ? 2 : Number.isInteger(format.fraction) ? format.fraction : digits;
  const parts = major.toFixed(fraction).split(".");
  const whole = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, typeof format.thousands === "string" ? format.thousands : ",");
  return String(format.prefix || "") + whole + (parts[1] ? String(format.decimal || ".") + parts[1] : "") + String(format.suffix || "");
}
function descriptionFrameSource(value) {
  const src = String(value ?? "").trim();
  return /^https:\/\/(?:(?:www\.)?giphy\.com\/embed\/[A-Za-z0-9]+(?:\/video)?|(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/[A-Za-z0-9_-]{6,20}|player\.vimeo\.com\/video\/\d{4,12})(?:\?[^\s"'<>\\#]*)?$/.test(src) ? src : "";
}
function productDescriptionHtml(description, rich) {
  if (!rich || typeof rich !== "object" || typeof rich.html !== "string" || typeof rich.text !== "string") return "";
  const plain = (value) => String(value ?? "").replace(/\r\n?/g, "\n").trim();
  const html = rich.html;
  if (!html.trim() || html.length > 60000 || !plain(rich.text) || plain(rich.text) !== plain(description)) return "";
  const shapes = { p: "", div: "", br: "", hr: "", h1: "", h2: "", h3: "", h4: "", h5: "", h6: "", ul: "", ol: "start type", li: "",
    strong: "", b: "", em: "", i: "", u: "", s: "", sub: "", sup: "", small: "", blockquote: "", table: "", caption: "", thead: "",
    tbody: "", tfoot: "", tr: "", th: "colspan rowspan", td: "colspan rowspan", a: "href", img: "src alt width height loading decoding",
    iframe: "src width height title allowfullscreen frameborder loading style" };
  const empty = { br: true, hr: true, img: true };
  // The markup as the migration wrote it: an attribute's value escapes only & and ", as &amp; and &quot;.
  const decoded = (value) => value.replace(/&quot;/g, "\"").replace(/&amp;/g, "&");
  const fits = {
    href: (value) => /^(?:\/(?![/\\])|https?:\/\/[^/\\]|mailto:|tel:)[^\s\\]*$/i.test(value),
    src: (value) => /^\/images\/[^\s\\]+$/.test(value),
    "iframe src": (value) => descriptionFrameSource(value) === value,
    alt: () => true,
    title: (value) => /\S/.test(value),
    width: (value) => /^\d{1,5}$/.test(value), height: (value) => /^\d{1,5}$/.test(value),
    colspan: (value) => /^\d{1,3}$/.test(value), rowspan: (value) => /^\d{1,3}$/.test(value), start: (value) => /^\d{1,6}$/.test(value),
    type: (value) => /^[1aAiI]$/.test(value), loading: (value) => value === "lazy" || value === "eager",
    decoding: (value) => value === "async" || value === "sync" || value === "auto",
    allowfullscreen: (value) => value === "", frameborder: (value) => value === "0" || value === "1",
    // An embed's size as its owner set it, scaled down to a narrower screen (written by the migration, never copied).
    style: (value) => /^width:100%;max-width:\d{1,5}px;height:auto;aspect-ratio:\d{1,5}\/\d{1,5}$/.test(value)
  };
  const open = [];
  let fine = true;
  // An embed holds nothing: its closing tag follows its opening tag at once.
  let frameEnd = -1;
  const rest = html.replace(/<(\/?)([a-z][a-z0-9]*)((?:\s+[a-z-]+="[^"<>]*")*)\s*(\/?)>/g, (match, closing, name, attributes, selfClosing, offset) => {
    if (frameEnd >= 0 && (!closing || name !== "iframe" || offset !== frameEnd)) fine = false;
    frameEnd = -1;
    if (!Object.prototype.hasOwnProperty.call(shapes, name)) { fine = false; return ""; }
    if (closing) {
      if (attributes || selfClosing || empty[name] || open.pop() !== name) fine = false;
      return "";
    }
    if (selfClosing && !empty[name]) fine = false;
    if (!empty[name]) open.push(name);
    if (name === "iframe") frameEnd = offset + match.length;
    const allowed = shapes[name].split(" ");
    const seen = {};
    for (const found of attributes.matchAll(/\s+([a-z-]+)="([^"<>]*)"/g)) {
      const attribute = found[1];
      const check = fits[name + " " + attribute] || fits[attribute];
      if (!allowed.includes(attribute) || seen[attribute] || /&(?!amp;|quot;)/.test(found[2]) || !check(decoded(found[2]))) fine = false;
      seen[attribute] = true;
    }
    if (name === "iframe" && (!seen.src || !seen.title)) fine = false;
    return "";
  });
  return fine && frameEnd < 0 && !open.length && !/[<>]/.test(rest) ? html : "";
}
function productTemplateDescription(text, rich) {
  const formatted = productDescriptionHtml(text, rich);
  if (formatted) return formatted;
  const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character]);
  // A bullet alone on its line belongs to the words under it (a description kept before Nov 24 2026 has them so).
  return String(text || "").replace(/\r\n?/g, "\n").replace(/^([ \t]*•)[ \t]*\n(?=[ \t]*[^\s•])/gm, "$1 ").trim().split(/\n{2,}/).map((block) => {
    let html = "";
    let list = [];
    let lines = [];
    const flushList = () => { if (list.length) html += "<ul>" + list.map((item) => "<li>" + escape(item) + "</li>").join("") + "</ul>"; list = []; };
    const flushLines = () => { if (lines.length) html += "<p>" + lines.map(escape).join("<br>") + "</p>"; lines = []; };
    for (const line of block.split("\n")) {
      const item = line.match(/^\s*•\s?(.*)$/);
      if (item) { flushLines(); list.push(item[1].trim()); } else if (line.trim()) { flushList(); lines.push(line.trim()); }
    }
    flushLines();
    flushList();
    return html;
  }).join("");
}
function renderProductTemplate(template, rows, context) {
  const options = context || {};
  if (!template || template.version !== 1 || typeof template.html !== "string" || !template.html.includes("{{ww:title}}")) return "";
  // A row the store lists twice (a source row and the live one) is one row: the later one is current.
  const byId = new Map();
  (Array.isArray(rows) ? rows : []).filter((row) => row && typeof row === "object").forEach((row, index) => byId.set(row.id ?? "row-" + index, row));
  const all = Array.from(byId.values());
  if (!all.length) return "";
  const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character]);
  const activeRows = all.filter((row) => row.active);
  const variants = activeRows.length ? activeRows : all;
  const product = variants[0];
  // The option chosen as the page opens: as Shopify's selected_or_first_available_variant, the first one that can be
  // bought, else the first. While none is on sale here (a copied shop not yet selling), the first its old shop had
  // in stock; else the first. The rows come in the shop's order (orderProductOptions), so its picture is the one
  // the page shows.
  const selected = variants.find((row) => row.active && row.purchasable)
    || (activeRows.length ? null : variants.find((row) => row.sourceAvailability === "available")) || product;
  const selling = options.mode === "shop";
  const money = (amount) => productTemplateMoney(amount, product.currency, template.money);
  const local = (url) => (url.startsWith("/") && !url.startsWith("//")) || url.startsWith("https://");
  const sized = (url, width) => url.startsWith("/images/") ? url + (url.includes("?") ? "&" : "?") + "w=" + width : url;

  // The product's pictures, in the store's order; an option's own picture first when it is the one chosen.
  const pictures = [];
  const addPicture = (url, alt) => {
    const value = String(url || "");
    if (!value || !local(value) || pictures.some((entry) => entry.url === value)) return;
    pictures.push({ url: value, alt: String(alt || "") });
  };
  for (const image of product.catalog?.images || []) addPicture(image?.url, image?.alt);
  addPicture(product.imageUrl, "");
  // An option's own picture: its row's, or the one its catalog keeps apart (optionImage: a product that is its one
  // option, whose own picture is the product's first, as lists show it, and its option's another - TheGlamourAddict's
  // satin bonnet, Nov 24 2026), while that is one of the product's pictures.
  const optionPicture = (row) => {
    const kept = String(row.catalog?.optionImage || "");
    return kept && pictures.some((entry) => entry.url === kept) ? kept : String(row.imageUrl || "");
  };
  // The options' own pictures (catalog images marked variant). A theme that shows them only as the chosen option's
  // picture lists the others apart (Narrative's pictures under the product: TheGlamourAddict, Nov 24 2026): its
  // template's list repeats otherImages. A picture that no option shows is never left out.
  const optionPictures = new Set();
  for (const row of all) {
    for (const image of row.catalog?.images || []) {
      if (image?.variant === true && all.some((other) => optionPicture(other) === String(image.url || ""))) optionPictures.add(String(image.url));
    }
  }
  const otherPictures = pictures.filter((entry) => !optionPictures.has(entry.url));
  const lists = Array.isArray(template.lists) ? template.lists : [];
  const picture = (entry, index) => {
    const view = { src: sized(entry.url, 1200), thumb: sized(entry.url, 600), full: entry.url,
      alt: entry.alt || product.title || "", position: String(index + 1) };
    lists.forEach((list, number) => { view["listClass-" + number] = index === 0 ? String(list.first || "") : String(list.rest || ""); });
    return view;
  };
  // A list whose class names how many pictures it holds (Narrative's product__subimage-list--r1: four pictures, one
  // past a row of three) names it for the pictures it holds here.
  const counts = {};
  lists.forEach((list, number) => {
    const modulo = Number(list?.count?.modulo);
    if (Number.isInteger(modulo) && modulo >= 2) counts["listCount-" + number] = String((list.pictures === "others" ? otherPictures : pictures).length % modulo);
  });
  const chosen = optionPicture(selected);
  const chosenPicture = chosen && local(chosen) ? { url: chosen, alt: pictures.find((entry) => entry.url === chosen)?.alt || "" } : pictures[0];

  // Choices: one per option name, its values in the store's order; a product whose options have no names (an older
  // import) chooses among its rows.
  const names = [];
  for (const row of variants) for (const name of Object.keys(row.variantOptions || {})) if (name && !names.includes(name)) names.push(name);
  let choices = [];
  if (variants.length > 1 && names.length) {
    choices = names.map((name, index) => {
      const values = [];
      for (const row of variants) {
        const value = row.variantOptions?.[name];
        if (value !== undefined && value !== null && String(value) !== "" && !values.includes(String(value))) values.push(String(value));
      }
      const current = String(selected.variantOptions?.[name] ?? values[0] ?? "");
      return { name, id: "ww-option-" + (index + 1),
        values: values.map((value) => '<option value="' + escape(value) + '"' + (value === current ? " selected" : "") + ">" + escape(value) + "</option>").join(""),
        choices: values.map((value, number) => ({ value, choiceId: "ww-option-" + (index + 1) + "-" + (number + 1), "flag-checked": value === current ? " checked" : "" })) };
    }).filter((choice) => choice.choices.length);
  } else if (variants.length > 1) {
    choices = [{ name: "", id: "ww-option-1",
      values: variants.map((row) => '<option value="' + escape(row.id) + '"' + (row === selected ? " selected" : "") + ">" + escape(row.variantLabel || row.variantKey || "Standard") + "</option>").join(""),
      choices: variants.map((row, number) => ({ value: String(row.id), choiceId: "ww-option-1-" + (number + 1), "flag-checked": row === selected ? " checked" : "" })) }];
  }
  // A template captured from a product with no choices has nowhere to put them: the platform's own picker stands in
  // before the add to cart button.
  const fallback = choices.length && !template.html.includes("{{#ww:options}}")
    ? choices.map((choice) => '<label class="ww-store-variant-label">' + escape(choice.name || "Choose an option")
      + ' <select class="ww-store-variant-select" data-ww-product-part="option" data-ww-product-option="' + escape(choice.name) + '">' + choice.values + "</select></label>").join("")
    : "";

  const orderable = selling && selected.active && selected.purchasable && !selected.orderingClosed && selected.catalog?.inStoreOnly !== true;
  const addLabel = !selling || orderable
    ? (selected.catalog?.saleType === "preorder" ? "Pre-order" : String(template.addLabel || "Add to cart"))
    : selected.catalog?.inStoreOnly === true ? "Available in our shop" : !selected.active || options.ready === false ? "Unavailable" : "Sold out";
  const onSale = Boolean(selected.onSale) && selected.regularPriceAmount !== null && selected.regularPriceAmount !== undefined;
  // A product the source priced as a range shows both ends, unless it is on sale or has other options (the projection marks it, shop-catalog.js).
  const language = String(options.language || "").slice(0, 2).toLowerCase();
  const price = money(selected.priceAmount) && !onSale && selected.sourceRange === true && Number(selected.sourcePriceHigh) > Number(selected.priceAmount)
    ? money(selected.priceAmount) + (language === "es" ? " a " : language === "tr" ? " – " : " to ") + money(selected.sourcePriceHigh)
    : money(selected.priceAmount);
  const vendor = String(product.catalog?.brand || "");
  const page = String(options.origin || "") + String(options.path || "");
  const firstPicture = pictures[0] ? (local(pictures[0].url) && pictures[0].url.startsWith("/") ? String(options.origin || "") + pictures[0].url : pictures[0].url) : "";
  const title = String(product.title || "");
  const encode = encodeURIComponent;
  const view = {
    path: String(options.path || ""),
    title,
    vendor,
    price,
    compare: onSale ? money(selected.regularPriceAmount) : "",
    saleClass: onSale && template.sale?.className ? " " + template.sale.className : "",
    description: productTemplateDescription(product.description, product.catalog?.richDescription),
    images: pictures.map(picture),
    otherImages: otherPictures.map(picture),
    ...counts,
    image: chosenPicture ? picture(chosenPicture, 0) : null,
    options: choices,
    optionsFallback: fallback,
    variants: variants.map((row) => '<option value="' + escape(row.id) + '"' + (row === selected ? ' selected="selected"' : "")
      + ">" + escape((row.variantLabel || row.variantKey || "Default") + (money(row.priceAmount) ? " - " + money(row.priceAmount) : "")) + "</option>").join(""),
    variantId: String(selected.id || ""),
    addLabel,
    selling,
    "flag-disabled": orderable ? "" : " disabled",
    "flag-compare": onSale ? "" : " hidden",
    "flag-vendor": vendor ? "" : " hidden",
    "flag-mode": selling ? "" : ' data-ww-store-mode="' + (options.mode === "catalog" ? "catalog" : "gallery") + '"',
    "share-facebook": "https://www.facebook.com/sharer.php?u=" + encode(page),
    "share-twitter": "https://twitter.com/share?text=" + encode(title) + "&url=" + encode(page),
    "share-pinterest": "https://pinterest.com/pin/create/button/?url=" + encode(page) + (firstPicture ? "&media=" + encode(firstPicture) : "") + "&description=" + encode(title),
    "share-linkedin": "https://www.linkedin.com/sharing/share-offsite/?url=" + encode(page),
    "share-email": "mailto:?subject=" + encode(title) + "&body=" + encode(page),
    "share-whatsapp": "https://wa.me/?text=" + encode(title + " " + page)
  };

  // A small part of Mustache: {{#ww:name}}…{{/ww:name}} repeats for a list, shows once for a value and not at all
  // for none; {{ww:name}} is escaped text; {{{ww:name}}} is markup made above. One pass over the template, so a
  // product's own words are never read as a mark.
  const TOKEN = /\{\{#ww:([\w-]+)\}\}([\s\S]*?)\{\{\/ww:\1\}\}|\{\{\{ww:([\w-]+)\}\}\}|\{\{ww:([\w-]+)\}\}/g;
  const lookup = (stack, name) => {
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      if (stack[index] && typeof stack[index] === "object" && Object.prototype.hasOwnProperty.call(stack[index], name)) return stack[index][name];
    }
    return undefined;
  };
  const fill = (text, stack, depth) => text.replace(TOKEN, (_, section, inner, raw, plain) => {
    if (section) {
      const value = lookup(stack, section);
      if (depth > 6) return "";
      if (Array.isArray(value)) return value.map((item) => fill(inner, stack.concat([item]), depth + 1)).join("");
      if (value && typeof value === "object") return fill(inner, stack.concat([value]), depth + 1);
      return value ? fill(inner, stack, depth + 1) : "";
    }
    if (raw) { const value = lookup(stack, raw); return value === undefined || value === null ? "" : String(value); }
    const value = lookup(stack, plain);
    return value === undefined || value === null || typeof value === "object" ? "" : escape(value);
  });
  return fill(template.html, [view], 0);
}
function renderProductCardList(template, groups, context) {
  const options = context || {};
  if (!template || template.version !== 1 || !template.card || typeof template.container !== "string" || !template.container.includes("{{{ww:cards}}}")) return "";
  const regular = typeof template.card.regular === "string" ? template.card.regular : "";
  const sale = typeof template.card.sale === "string" ? template.card.sale : "";
  if (!regular && !sale) return "";
  const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character]);
  const local = (url) => (url.startsWith("/") && !url.startsWith("//")) || url.startsWith("https://");
  const sized = (url, width) => url.startsWith("/images/") ? url + (url.includes("?") ? "&" : "?") + "w=" + width : url;
  // The same small part of Mustache the product page uses (renderProductTemplate): {{#ww:name}}…{{/ww:name}} shows for a
  // value, {{ww:name}} is escaped text, {{{ww:name}}} markup made here. One pass, so a product's own words are never a mark.
  const TOKEN = /\{\{#ww:([\w-]+)\}\}([\s\S]*?)\{\{\/ww:\1\}\}|\{\{\{ww:([\w-]+)\}\}\}|\{\{ww:([\w-]+)\}\}/g;
  const fill = (text, view) => text.replace(TOKEN, (_, section, inner, raw, plain) => {
    if (section) return view[section] ? fill(inner, view) : "";
    if (raw) return view[raw] === undefined || view[raw] === null ? "" : String(view[raw]);
    const value = view[plain];
    return value === undefined || value === null || typeof value === "object" ? "" : escape(value);
  });

  const cards = (Array.isArray(groups) ? groups : []).map((group) => (Array.isArray(group) ? group : [group]).filter((row) => row && typeof row === "object"))
    .filter((rows) => rows.length).map((rows, index) => {
      const product = rows[0];
      const amounts = rows.flatMap((row) => [row.priceAmount, row.priceHighAmount]).filter((value) => value !== null && value !== undefined && Number.isFinite(Number(value))).map(Number);
      const low = amounts.length ? Math.min(...amounts) : null;
      const high = amounts.length ? Math.max(...amounts) : null;
      const money = (amount) => productTemplateMoney(amount, product.currency, template.money);
      // The regular price crossed out only where it is the product's own: one option, or every option on sale from it.
      const regularAmount = product.regularPriceAmount;
      const crossed = Boolean(product.onSale) && regularAmount !== null && regularAmount !== undefined && Number(regularAmount) > Number(low)
        && (!(product.variantCount > 1) || product.regularShared === true);
      const picture = String(product.imageUrl || product.catalog?.images?.[0]?.url || "");
      // A product the source priced as a range shows both ends ("$2.50 to $4.50", "a" in Spanish, a dash in Turkish);
      // one whose options cost different amounts is "From" its lowest.
      const language = String(options.language || "").slice(0, 2).toLowerCase();
      const join = language === "es" ? " a " : language === "tr" ? " – " : " to ";
      const price = low === null ? "" : high !== null && high > low
        ? (rows.length === 1 && product.sourceRange === true ? money(low) + join + money(high) : String(template.fromLabel || "From ") + money(low))
        : money(low);
      const view = {
        index: String(index),
        key: String(product.id || product.sourceKey || index).replace(/[^\w-]/g, ""),
        href: /^\/[^/\\]/.test(String(product.sourcePath || "")) ? String(product.sourcePath) : "/shop/",
        title: String(product.title || ""),
        alt: String(product.title || ""),
        vendor: String(product.catalog?.brand || ""),
        price,
        compare: crossed ? money(regularAmount) : "",
        onSale: crossed,
        image: Boolean(picture && local(picture)),
        src: picture && local(picture) ? sized(picture, 720) : ""
      };
      return fill(crossed && sale ? sale : regular || sale, view);
    });
  if (!cards.length) return "";
  // A theme that deals its cards into columns (Narrative's masonry) gets them dealt the same way: the first card in the
  // first column, the second in the second, and so on along each row. One product has the source's own column for one.
  const column = template.column && typeof template.column.html === "string" && template.column.html.includes("{{{ww:cards}}}") ? template.column : null;
  let inner = cards.join("");
  if (column) {
    const one = cards.length === 1 && typeof column.single === "string" && column.single.includes("{{{ww:cards}}}");
    const most = Math.max(1, Math.min(8, Number(column.count) || 1));
    const count = one ? 1 : Math.max(1, Math.min(most, Number(options.columns) || most));
    const dealt = Array.from({ length: count }, () => []);
    cards.forEach((card, index) => dealt[index % count].push(card));
    inner = dealt.map((list) => (one ? column.single : column.html).split("{{{ww:cards}}}").join(list.join(""))).join("");
  }
  return template.container.split("{{{ww:cards}}}").join(inner);
}
function renderProductCardPager(template, pagination, href) {
  const pager = template && template.pager;
  const page = Math.floor(Number(pagination && pagination.page)), pages = Math.floor(Number(pagination && pagination.pages));
  if (!pager || pager.version !== 1 || typeof pager.html !== "string" || !pager.html.includes("{{{ww:pages}}}") || typeof pager.page !== "string"
    || typeof pager.current !== "string" || typeof href !== "function" || !(pages > 1) || !(page >= 1) || page > pages) return "";
  const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character]);
  const fill = (text, number) => text.replace(/\{\{ww:(href|number)\}\}/g, (_, name) => escape(name === "number" ? number : href(number)));
  const items = [];
  let last = 0;
  for (let number = 1; number <= pages; number++) {
    if (pages > 7 && number !== 1 && number !== pages && Math.abs(number - page) > 2) continue;
    if (number - last > 1 && typeof pager.ellipsis === "string") items.push(pager.ellipsis);
    items.push(fill(number === page ? pager.current : pager.page, number));
    last = number;
  }
  const control = (forms, number) => {
    if (!forms) return "";
    const live = number >= 1 && number <= pages;
    const form = live ? forms.live : forms.disabled;
    return typeof form === "string" ? (live ? fill(form, number) : form) : "";
  };
  const parts = { previous: control(pager.previous, page - 1), next: control(pager.next, page + 1), pages: items.join(typeof pager.gap === "string" ? pager.gap : "") };
  return pager.html.replace(/\{\{\{ww:(previous|next|pages)\}\}\}/g, (_, name) => parts[name]);
}

function productImageLayout(catalog, display) {
  if (['single','carousel','lux'].includes(catalog?.imageLayout)) return catalog.imageLayout;
  if (catalog?.imageLayout === undefined && catalog?.imagePresentation === 'single') return 'single';
  if (catalog?.imageLayout === undefined && catalog?.imagePresentation === 'luxury') return 'lux';
  return ['single','carousel','lux'].includes(display?.productPhotos) ? display.productPhotos : 'carousel';
}
function productOrderDates(catalog, timeZone, locale) {
  const day = (at, zone) => {
    if (!at || !Number.isFinite(Date.parse(at))) return '';
    try { return new Intl.DateTimeFormat(locale, { timeZone: zone, month: 'numeric', day: 'numeric', year: '2-digit' }).format(new Date(at)); } catch { return ''; }
  };
  return {
    cutoff: day(catalog?.orderCutoffAt, catalog?.orderCutoffTimeZone || timeZone || 'UTC'),
    release: /^\d{4}-\d{2}-\d{2}$/.test(String(catalog?.releaseDate || '')) ? day(catalog.releaseDate + 'T12:00:00Z', 'UTC') : day(catalog?.releaseAt, timeZone || 'UTC')
  };
}

const STORE_PHOTO_RATIOS = {"square":1,"portrait":0.75,"landscape":1.333};

// x-ww-store says which store layout this server reads (src/commerce/store-layout.js), so the platform knows when a shop
// too big for the one-file layout can be published for this website.
async function serveCommerceSnapshot(request, env) {
  const params = new URL(request.url).searchParams;
  const headers = { "cache-control": "no-store", "x-ww-store": "3" };
  const snapshot = params.get("view") === "detail" ? await readStoreDetail(env, params.get("path") || "/") : await readCommerceSnapshot(env);
  const catalog = projectShopCatalog(snapshot || { enabled: false, siteId: CONTACT_SITE_ID }, params);
  // A list the source shop's cards draw (data-ww-product-cards) is filled by the store's script from this template.
  if (params.get("view") === "list" && STORE_SHOP_THEME?.cards) catalog.cardTemplate = STORE_SHOP_THEME.cards;
  return Response.json(catalog, { headers });
}

function escapeStoreHtml(value) {
  const entities = { 34: "&quot;", 39: "&#39;", 38: "&amp;", 60: "&lt;", 62: "&gt;" };
  return String(value || "").replace(/[&<>"']/g, (character) => entities[character.charCodeAt(0)]);
}

async function commercePage(title, main, env, url, description = "", pageTitle = "", options = {}) {
  const ownTitle = String(pageTitle || title || "").trim();
  const siteName = String(STORE_SITE_NAME || "").trim();
  const fullTitle = !siteName || ownTitle.toLowerCase().includes(siteName.toLowerCase()) ? ownTitle || siteName : ownTitle + " | " + siteName;
  const share = { title: fullTitle, description: String(description || title).slice(0, 300), url: url.origin + url.pathname,
    ...(options.image ? { image: new URL(options.image, url.origin).href } : {}) };
  const shareTags = Object.entries(share).map(([key, value]) => '<meta property="og:' + key + '" content="' + escapeStoreHtml(value) + '">').join("");
  // The home page's own, which those replace; the twitter ones are read from the og ones when they are not there.
  const homeShare = options.image ? /^(?:og|twitter):(?:title|description|url|image(?::.*)?)$/i : /^(?:og|twitter):(?:title|description|url)$/i;
  if (env.ASSETS) {
    const homepage = await env.ASSETS.fetch(new Request(new URL("/", url.origin)));
    if (homepage.ok && String(homepage.headers.get("content-type") || "").includes("text/html")) {
      if (typeof HTMLRewriter === "undefined") {
        const html = (await homepage.text())
          .replace(/\s+aria-current="page"/g, "")
          .replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, "<title>" + escapeStoreHtml(fullTitle) + "</title>")
          .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, '<meta name="description" content="' + escapeStoreHtml(String(description || title).slice(0, 300)) + '">')
          .replace(/<meta\b[^>]*?\b(?:property|name)="([^"]*)"[^>]*>/gi, (tag, name) => homeShare.test(name) ? "" : tag)
          .replace(/<\/head>/i, () => shareTags + "</head>")
          .replace(/<main\b([^>]*)>[\s\S]*?<\/main>/i, (_, attributes) => "<main" + attributes + ">" + main + "</main>")
          .replace(/(<body\b[^>]*\bclass=")([^"]*)"/i, (_, start, names) => start + storePageBodyClasses(names).join(" ") + '"');
        return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "Link": "<" + url.origin + url.pathname + ">; rel=canonical" } });
      }
      // Store pages are run by the shared behaviour runtime, whether or not the site's other pages load it.
      // A website whose own script has the name /app.js is given the platform's under another (PLATFORM_SCRIPT).
      const platformScript = typeof PLATFORM_SCRIPT === "string" ? PLATFORM_SCRIPT : "/app.js";
      let sharedRuntime = false;
      const composed = new HTMLRewriter()
        // The shell is the home page's, and this is not the home page.
        .on('[aria-current="page"]', { element(element) { element.removeAttribute("aria-current"); } })
        .on("title", { element(element) { element.setInnerContent(fullTitle); } })
        .on('link[rel="canonical"]', { element(element) { element.setAttribute("href", url.origin + url.pathname); } })
        .on('meta[name="description"]', { element(element) { element.setAttribute("content", String(description || title).slice(0, 300)); } })
        .on("meta", { element(element) { if (homeShare.test(element.getAttribute("property") || element.getAttribute("name") || "")) element.remove(); } })
        .on("head", { element(element) { element.onEndTag((end) => { end.before(shareTags, { html: true }); }); } })
        .on("main", { element(element) { element.setAttribute("class", (element.getAttribute("class") || "") + (options.themed ? " ww-commerce-themed" : " ww-commerce-main")); element.setInnerContent(main, { html: true }); } })
        .on('script[src="' + platformScript + '"]', { element() { sharedRuntime = true; } })
        .on("body", { element(element) {
          const pageClasses = (options.bodyClasses || []).filter((name) => /^template-[\w-]+$/.test(name));
          const homeClasses = storePageBodyClasses(element.getAttribute("class"));
          const classes = pageClasses.length ? homeClasses.filter((name) => !/^template-/.test(name)).concat(pageClasses) : homeClasses;
          if (classes.join(" ") !== String(element.getAttribute("class") || "").trim()) element.setAttribute("class", classes.join(" "));
          element.onEndTag((end) => { if (!sharedRuntime) end.before('<script src="' + platformScript + '" defer></script>', { html: true }); });
        } })
        .transform(homepage);
      return finishCommercePage(composed, env, url);
    }
  }
  return new Response("The shared site layout is temporarily unavailable.", { status: 503, headers: { "retry-after": "5" } });
}

// The home page's body classes a store page keeps. With the header over the hero go the home page's colours for it
// (ww-header-look-N): white words for its dark first screen, unreadable on a pale store page (Roosevelt Library's
// product pages, Dec 4 2026). The header is then drawn in its own colours, which read on its own surface. The looks'
// own styles leave store pages out as well (headerLooksCss); this reaches a site whose styles predate that.
function storePageBodyClasses(value) {
  const names = String(value || "").split(/\s+/).filter(Boolean);
  const overlay = names.includes("ww-header-overlay");
  return names.filter((name) => name !== "ww-header-overlay" && !(overlay && /^ww-header-look-\d+$/.test(name)));
}

// What every store page gets on its way out, whichever page it was made from.
async function finishCommercePage(composed, env, url) {
  const commerceNavigation = await addCommerceNavigation(composed, env);
  const ordered = typeof addOrderHistoryNavigation === "function" ? await addOrderHistoryNavigation(commerceNavigation, env) : commerceNavigation;
  // After the store's own links are added: the page's own menu link is marked as the current one.
  const navigated = /^[\w/.-]+$/.test(url.pathname)
    ? new HTMLRewriter().on('a[href="' + url.pathname + '"]', { element(element) { element.setAttribute("aria-current", "page"); } }).transform(ordered) : ordered;
  const response = new Response(navigated.body, navigated);
  response.headers.set("cache-control", "no-store");
  response.headers.append("Link", "<" + url.origin + url.pathname + ">; rel=canonical");
  // A shop that offers "Email me when it's back" (stockAlerts in its published settings) draws that form on its product
  // pages, so they carry the form check's fields for it (productForm in scripts/form-check-rewriter.js).
  const stockAlerts = typeof commerceSnapshotCache !== "undefined" && commerceSnapshotCache.raw && commerceSnapshotCache.raw.stockAlerts === true;
  return withManagedFormCheck(response, env, null, { productForm: stockAlerts ? "stock_alert" : "" });
}

async function serveManagedEventPage(env, url, route) {
  const event = route.event;
  const title = escapeStoreHtml(event.title || "Event");
  const location = escapeStoreHtml(event.location || "");
  const description = escapeStoreHtml(event.description || "").replace(/\n/g, "<br>");
  const date = String(event.startAt || "");
  let displayDate = date;
  try {
    displayDate = new Intl.DateTimeFormat("en", {
      dateStyle: "long", ...(event.allDay ? {} : { timeStyle: "short" }),
      timeZone: event.timeZone || "UTC"
    }).format(new Date(date));
  } catch { /* keep the recorded date when its zone is unknown */ }
  const image = String(event.imageUrl || "");
  const imageMarkup = (image.startsWith("/images/") || image.startsWith("https://"))
    ? '<img src="' + escapeStoreHtml(image) + '" alt="' + title + '" loading="lazy">' : "";
  const main = '<article class="ww-event-detail" data-ww-behavior="dated-events" data-ww-event-id="'
    + escapeStoreHtml(event.id || "") + '"><h1>' + title + '</h1>'
    + '<p><time datetime="' + escapeStoreHtml(date) + '">' + escapeStoreHtml(displayDate) + '</time></p>'
    + (location ? '<p>' + location + '</p>' : "") + imageMarkup
    + (description ? '<div class="ww-event-description"><p>' + description + '</p></div>' : "")
    + (event.status === "cancelled" ? '<p role="status">This event has been cancelled.</p>' : "")
    + '</article>';
  const page = await commercePage(event.title || "Event", main, env, url, "", "", { image: imageMarkup ? image : "" });
  const marked = new Response(page.body, page);
  marked.headers.set("x-ww-managed-event", "1");
  return marked;
}

// A description more than one product page has (Best Local Pub's owner gave four shirts the same words, Nov 2026): each
// of those pages tells search engines its product's name first, so no two pages give them the same description. Read
// as the shop's list keeps it (src/commerce/store-layout.js: plain words, first 200 characters), once per version.
const sharedDescriptionCache = new WeakMap();
const storeDescriptionKey = (value) => String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
function sharedStoreDescription(raw, product) {
  const own = storeDescriptionKey(product.description);
  if (!own || !raw) return false;
  let shared = sharedDescriptionCache.get(raw);
  if (!shared) {
    const pages = new Map();
    for (const row of [...(raw.sourceProducts || []), ...(raw.products || [])]) {
      const text = storeDescriptionKey(row.description);
      const route = String(row.sourcePath || "").replace(/\/+$/, "");
      if (!text || !route) continue;
      if (!pages.has(text)) pages.set(text, new Set());
      pages.get(text).add(route);
    }
    shared = new Set([...pages].filter(([, routes]) => routes.size > 1).map(([text]) => text));
    sharedDescriptionCache.set(raw, shared);
  }
  return shared.has(own);
}
function namedDescription(title, description) {
  const name = String(title || "").trim();
  const words = String(description || "").replace(/\s+/g, " ").trim();
  if (!name || !words || words.toLowerCase().startsWith(name.toLowerCase())) return words;
  return name + (/[.!?:]$/.test(name) ? " " : ". ") + words;
}

// The addresses the store's product pages answer at: each one named when the website was built, and /products/<handle>/.
function storeProductRoute(route) {
  return COMMERCE_PRODUCT_PATHS.includes(route) || /^\/products\/[a-z0-9-]+\/$/i.test(route);
}

// A product of a copied Shopify shop also answered inside every collection that held it
// (/collections/<collection>/products/<handle>), and search engines and bookmarks still hold those addresses. Here it
// is one product with one page, so an old address of it is sent there for good. Which addresses are one product is
// the builder's own rule, written in as the builder has it (scripts/migration/source-product-data-lib.mjs): a rule and
// not the addresses each product was seen at, because a shop has more collections than a product remembers. Only
// where that product's page answers, and never over a page this website has at the address itself.
function sourceProductHandle(pathname) {
  const match = String(pathname || "").match(/\/products\/([^/?#]+)\/?$/i);
  if (!match) return "";
  try { return decodeURIComponent(match[1]).toLowerCase(); } catch { return match[1].toLowerCase(); }
}
function canonicalProductPath(pathname) {
  const path = String(pathname || "");
  if (!sourceProductHandle(path)) return "";
  const canonical = path.replace(/\/collections\/[^/]+(?=\/products\/[^/]+\/?$)/i, "");
  return canonical.endsWith("/") ? canonical : `${canonical}/`;
}
async function oldProductAddress(env, url) {
  const asked = url.pathname.endsWith("/") ? url.pathname : url.pathname + "/";
  const own = canonicalProductPath(url.pathname);
  if (!own || own === asked || !storeProductRoute(own)) return null;
  const snapshot = await readCommerceSnapshot(env);
  // A gallery's products have no pages, and a product its owner hid or that has run out its time is not in the list.
  if (!snapshot?.enabled || storeMode(snapshot.storeDisplay) === "gallery") return null;
  const sold = [...(snapshot.sourceProducts || []), ...(snapshot.products || [])].some((entry) => {
    const sourcePath = String(entry.sourcePath || "");
    return sourcePath && (sourcePath.endsWith("/") ? sourcePath : sourcePath + "/") === own;
  });
  if (!sold) return null;
  // The website's own files come first, and only their plain "no such page" lets the address move: a page they have
  // at it, with or without its closing slash, is theirs to answer.
  const page = await env.ASSETS.fetch(new Request(new URL(asked, url)));
  page.body?.cancel().catch(() => {});
  if (page.status !== 404) return null;
  return Response.redirect(new URL(own + url.search, url.origin).toString(), 301);
}

async function serveCommerceProductPage(request, env, pathname) {
  const snapshot = await readStoreDetail(env, pathname);
  const route = pathname.endsWith("/") ? pathname : pathname + "/";
  const products = [...(snapshot?.sourceProducts || []), ...(snapshot?.products || [])];
  const onPage = (entry) => {
    const sourcePath = String(entry.sourcePath || "");
    return sourcePath && (sourcePath.endsWith("/") ? sourcePath : sourcePath + "/") === route;
  };
  const product = products.find(onPage);
  if (!product) return new Response("Product not found", { status: 404 });
  // The option the page opens on (the store's script and a copied theme choose the same): the first that can be bought,
  // else the first on sale. Its price and availability are the page's; the first row can be a size that is sold out or
  // switched off.
  const rows = products.filter(onPage);
  const offered = rows.find((row) => row.active && row.purchasable) || rows.find((row) => row.active) || product;
  // A gallery's products have no pages; a catalog's pages describe the product and sell nothing.
  const mode = storeMode(snapshot.storeDisplay);
  if (mode === "gallery") return notFoundPage(env, new URL(request.url), new Response("Product not found", { status: 404 }));
  const image = product.imageUrl || product.catalog?.images?.[0]?.url || "";
  const available = offered.active && offered.purchasable;
  // Sold in the shop only (catalog.inStoreOnly): never on sale online. Said with where to find the shop before any
  // script runs, and told to search engines as in store only, not out of stock.
  const inStore = offered.catalog?.inStoreOnly === true;
  const status = inStore ? "Available in our shop. Not sold online." + (snapshot.inStoreNote ? " " + escapeStoreHtml(snapshot.inStoreNote) : "")
    : offered.orderingClosed ? "Pre-orders closed" : available
    ? offered.catalog?.saleType === "preorder" ? "Available to pre-order" : "Available"
    : "Not currently available to order";
  // Its customers' reviews (shop-reviews.js on the platform writes them; the list row names their file), drawn into the
  // page and given to search engines with the stars they add up to.
  const reviews = await readProductReviews(env, product);
  const schema = { "@context": "https://schema.org", "@type": "Product", name: product.title,
    description: product.description || "", sku: product.sku || undefined,
    ...(product.catalog?.brand ? { brand: { "@type": "Brand", name: product.catalog.brand } } : {}),
    ...productReviewSchema(reviews),
    image: [...new Set([product.imageIsDefault ? "" : image, ...(product.catalog?.images || []).map((entry) => entry.url)].filter(Boolean))].map((value) => new URL(value, request.url).href),
    ...(offered.priceAmount != null ? { offers: { "@type": "Offer", url: new URL(request.url).origin + route,
      priceCurrency: offered.currency,
      price: offered.priceAmount / (10 ** new Intl.NumberFormat("en", { style: "currency", currency: offered.currency }).resolvedOptions().maximumFractionDigits),
      ...(mode === "shop" ? { availability: "https://schema.org/" + (inStore ? "InStoreOnly" : available ? offered.catalog?.saleType === "preorder" ? "PreOrder" : "InStock" : "OutOfStock") } : {}) } } : {}) };
  const publicationLabels = { publisher: "Publisher", format: "Format", writer: "Writer", artist: "Artist", coverArtist: "Cover artist", series: "Series", issueNumber: "Issue / volume", rating: "Rating", variantDescription: "Cover variant", numberOfPages: "Pages" };
  const specs = product.catalog?.specs || [];
  const publicationMarkup = specs.length ? '<dl class="ww-store-publication ww-store-specs">' + specs.map((spec) => '<dt>' + escapeStoreHtml(spec.label) + '</dt><dd>' + escapeStoreHtml(spec.value) + '</dd>').join("") + '</dl>'
    : product.catalog?.showPublicationFacts ? '<dl class="ww-store-publication">' + Object.entries(publicationLabels)
    .filter(([key]) => product.catalog.publication?.[key]).map(([key, label]) => '<dt>' + label + '</dt><dd>' + escapeStoreHtml(product.catalog.publication[key]) + '</dd>').join("") + '</dl>' : "";
  // The source shop's own product page, filled from the store, unless the owner chose a photo layout of the store's.
  const layoutChosen = ["single", "carousel", "lux"].includes(product.catalog?.imageLayout) || ["single", "carousel", "lux"].includes(snapshot.storeDisplay?.productPhotos)
    || (product.catalog?.imageLayout === undefined && ["single", "luxury"].includes(product.catalog?.imagePresentation));
  const themed = STORE_PRODUCT_TEMPLATE && !layoutChosen ? renderProductTemplate(STORE_PRODUCT_TEMPLATE, products.filter(onPage),
    { mode, origin: new URL(request.url).origin, path: route, ready: snapshot.checkoutReady !== false }) : "";
  // Where the page's script lists other products to suggest (storeSuggestions in shop-policy.js;
  // docs/commerce/product-suggestions.md): after the reviews, wearing the copied shop's own cards where it kept them.
  const suggested = storeSuggestions(snapshot.storeDisplay, snapshot.built).product
    ? '<section class="ww-store-suggestions" data-ww-suggestions="product"' + (themed && STORE_SHOP_THEME?.cards ? ' data-ww-product-cards' : '') + ' hidden></section>' : "";
  // And where it lists the products this shopper looked at before (storeBrowsing; docs/commerce/store-browsing-extras.md).
  const viewedBefore = storeBrowsing(snapshot.storeDisplay, snapshot.built).recentlyViewed
    ? '<section class="ww-store-suggestions" data-ww-recently-viewed' + (themed && STORE_SHOP_THEME?.cards ? ' data-ww-product-cards' : '') + ' hidden></section>' : "";
  // What the store says beyond the theme's section (where the shop is, the product's facts, reviews, suggestions,
  // policies) follows it, in one box at the store's width.
  const after = themed ? (inStore && snapshot.inStoreNote ? '<p class="ww-store-status" role="status">' + status + '</p>' : "")
    + publicationMarkup + storeReviewsMarkup(reviews) + suggested + viewedBefore + storePolicyLinks(snapshot, "product") : "";
  // A copied product's description as its owner formatted it, while its words are the ones it came with.
  const formattedDescription = themed ? "" : productDescriptionHtml(product.description, product.catalog?.richDescription);
  const main = themed ? themed + (after ? '<div class="ww-store-after">' + after + '</div>' : "")
    + '<script type="application/ld+json">' + JSON.stringify(schema).replace(/</g, "\\u003c") + '</script>'
    : '<article class="ww-product-detail" data-ww-behavior="commerce-store" data-ww-product-detail data-ww-detail-layout="' + productImageLayout(product.catalog, snapshot.storeDisplay) + '"'
    + (mode === "shop" ? "" : ' data-ww-store-mode="' + mode + '"') + '>'
    + '<h1>' + escapeStoreHtml(product.title) + '</h1>' + storePriceMarkup([offered]) + (formattedDescription
      ? '<div class="ww-store-description ww-store-description--formatted">' + formattedDescription + '</div>'
      : '<p class="ww-store-description">' + escapeStoreHtml(product.description) + '</p>')
    + (image ? '<img class="ww-store-image" src="' + escapeStoreHtml(image) + '" alt="' + escapeStoreHtml(product.title) + '" loading="eager">' : '')
    + (product.catalog?.releaseAt ? '<p>Expected release: <time datetime="' + escapeStoreHtml(product.catalog.releaseAt) + '">' + escapeStoreHtml(product.catalog.releaseDate || product.catalog.releaseAt.slice(0, 10)) + '</time></p>' : '')
    + publicationMarkup + (mode === "shop" ? '<p role="status" aria-live="polite">' + status + '</p>' : '') + '</article>' + storeReviewsMarkup(reviews) + suggested + viewedBefore + storePolicyLinks(snapshot, "product")
    + '<script type="application/ld+json">' + JSON.stringify(schema).replace(/</g, "\\u003c") + '</script>';
  // The owner's search title and description (catalog.search) when set, from whichever option of the product has them
  // (Shopify's export gives them on its first row only); the website's name follows a search title that does not already
  // say it, as Shopify's themes do, so a moved shop's search results read the same.
  const search = products.find((entry) => onPage(entry) && entry.catalog?.search)?.catalog.search || {};
  const siteName = String(STORE_SITE_NAME || "");
  const searchTitle = !search.title ? "" : !siteName || search.title.toLowerCase().includes(siteName.toLowerCase()) ? search.title : search.title + " | " + siteName;
  // The product's own words, led by its name when another product page has the same ones; the owner's search
  // description as they wrote it.
  const pageDescription = search.description
    || (sharedStoreDescription(commerceSnapshotCache.raw, product) ? namedDescription(product.title, product.description) : product.description);
  return commercePage(product.title || "Product", main, env, new URL(request.url), pageDescription, searchTitle,
    { image: schema.image[0] || "", ...(themed ? { themed: true, bodyClasses: STORE_PRODUCT_TEMPLATE.bodyClasses || [] } : {}) });
}

// A product's reviews file, reviews/<file>.json beside the shop's other files: its newest published reviews (up to 100),
// their count and average, and its answered questions. Read only for a product whose list row says it has either. With
// it, whether a visitor may write a review or ask a question from this page (storeReviewForms in shop-policy.js: the
// owner's choice, else what the shop was built with); a page that takes them shows its section before it has any.
async function readProductReviews(env, product) {
  const rating = product && product.rating;
  const store = commerceSnapshotCache.raw || {};
  const forms = typeof storeReviewForms === "function" ? storeReviewForms(store.reviewForms, store.built) : { write: false, questions: false };
  const page = String((product && product.sourcePath) || "");
  const path = !page.startsWith("/") || page.startsWith("//") ? "" : page.endsWith("/") ? page : page + "/";
  let file = null;
  if (rating && (Number(rating.count) > 0 || Number(rating.questions) > 0) && /^[0-9a-f]{1,16}$/.test(String(rating.file || "")) && env.MEDIA) {
    const object = await env.MEDIA.get(STORE_FILES_PREFIX + "reviews/" + rating.file + ".json").catch(() => null);
    try { file = object ? JSON.parse(await object.text()) : null; } catch { file = null; }
  }
  const reviews = file && Array.isArray(file.reviews) ? file.reviews : [];
  // Answered questions only (the platform writes no other), each with its answer.
  const questions = (file && Array.isArray(file.questions) ? file.questions : []).filter((entry) => entry && entry.question && entry.answer);
  const write = forms.write && Boolean(path), ask = forms.questions && Boolean(path);
  if (!reviews.length && !questions.length && !write && !ask) return null;
  return { count: reviews.length ? Number(file.count) || reviews.length : 0, average: reviews.length ? Number(file.average) || 0 : 0, reviews, questions, path, write, ask };
}

function reviewDay(value) {
  try { return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(value)); }
  catch { return String(value || "").slice(0, 10); }
}

const REVIEWS_SHOWN_FIRST = 10;
// The reviews section after the product: the average, then each review newest first (the first ten open, the rest a
// click away). A reviewer rewarded for the review is said to be, and the shop's reply follows the review it answers.
function storeReviewsMarkup(file) {
  if (!file) return "";
  // "Write a review" opens the website's own review form for this product (/order-review/?product=<this page>).
  const write = file.write ? '<p class="ww-store-review-write"><a href="/order-review/?product=' + encodeURIComponent(file.path) + '" rel="nofollow">Write a review</a></p>' : "";
  const paragraphs = (text) => escapeStoreHtml(text).split(/\n{2,}/).map((part) => '<p>' + part.replace(/\n/g, "<br>") + '</p>').join("");
  // Questions, under the reviews: each answered question with the shop's answer, newest first, and "Ask a question"
  // (/order-review/?ask=<this page>). A question shows only once answered. Nothing is added to the page's structured data.
  const asked = file.questions || [];
  const oneQuestion = (entry) => '<li class="ww-store-review"><div class="ww-store-question">' + paragraphs(entry.question) + '</div>'
    + '<p class="ww-store-review-meta">Asked by ' + escapeStoreHtml(String(entry.name || "").trim() || "a shopper")
    + (entry.asked ? ' · <time datetime="' + escapeStoreHtml(String(entry.asked).slice(0, 10)) + '">' + escapeStoreHtml(reviewDay(entry.asked)) + '</time>' : '') + '</p>'
    + '<div class="ww-store-review-reply"><p><strong>Answer from ' + escapeStoreHtml(STORE_SITE_NAME || "the shop") + '</strong></p>' + paragraphs(entry.answer) + '</div></li>';
  const questions = !asked.length && !file.ask ? "" : '<section class="ww-store-reviews ww-store-questions" id="questions" aria-labelledby="ww-store-questions-title"><h2 id="ww-store-questions-title">Questions</h2>'
    + (asked.length ? '' : '<p class="ww-store-review-summary">No questions yet.</p>')
    + (file.ask ? '<p class="ww-store-review-write"><a href="/order-review/?ask=' + encodeURIComponent(file.path) + '" rel="nofollow">Ask a question</a></p>' : '')
    + (asked.length ? '<ol class="ww-store-review-list">' + asked.slice(0, REVIEWS_SHOWN_FIRST).map(oneQuestion).join("") + '</ol>' : '')
    + (asked.length > REVIEWS_SHOWN_FIRST ? '<details class="ww-store-reviews-more"><summary>Show ' + (asked.length - REVIEWS_SHOWN_FIRST) + ' more ' + (asked.length - REVIEWS_SHOWN_FIRST === 1 ? 'question' : 'questions')
      + '</summary><ol class="ww-store-review-list">' + asked.slice(REVIEWS_SHOWN_FIRST).map(oneQuestion).join("") + '</ol></details>' : '')
    + '</section>';
  if (!file.reviews.length) return (file.write ? '<section class="ww-store-reviews" id="reviews" aria-labelledby="ww-store-reviews-title"><h2 id="ww-store-reviews-title">Customer reviews</h2>'
    + '<p class="ww-store-review-summary">No reviews yet. Be the first to review this.</p>' + write + '</section>' : '') + questions;
  const count = Number(file.count) || file.reviews.length;
  const average = Math.round((Number(file.average) || 0) * 10) / 10;
  const one = (review) => {
    const name = String(review.name || "").trim() || "A customer";
    const photos = (Array.isArray(review.photos) ? review.photos : []).filter((url) => typeof url === "string" && url.startsWith("/") && !url.startsWith("//"));
    // A thumbnail is asked for small (the image route sizes it); the link opens the whole photo.
    const thumb = (url) => url.startsWith("/images/") ? url + (url.includes("?") ? "&" : "?") + "w=192" : url;
    return '<li class="ww-store-review"><p>' + storeStars(review.rating, "Rated " + review.rating + " out of 5") + '</p>'
      + (review.title ? '<h3>' + escapeStoreHtml(review.title) + '</h3>' : '')
      + (review.body ? paragraphs(review.body) : '')
      + (photos.length ? '<div class="ww-store-review-photos">' + photos.map((url, index) => '<a href="' + escapeStoreHtml(url) + '"><img src="' + escapeStoreHtml(thumb(url))
        + '" alt="Photo ' + (index + 1) + ' from ' + escapeStoreHtml(name) + '’s review" loading="lazy" width="96" height="96"></a>').join("") + '</div>' : '')
      + '<p class="ww-store-review-meta">' + escapeStoreHtml(name) + (review.location ? ', ' + escapeStoreHtml(review.location) : '')
      + ' · <time datetime="' + escapeStoreHtml(String(review.date || "").slice(0, 10)) + '">' + escapeStoreHtml(reviewDay(review.date)) + '</time>'
      + (review.verified ? ' · Verified buyer' : '') + '</p>'
      + (review.rewarded ? '<p class="ww-store-review-badge">Received a reward for this review</p>' : '')
      + (review.reply ? '<div class="ww-store-review-reply"><p><strong>Reply from ' + escapeStoreHtml(STORE_SITE_NAME || "the shop") + '</strong></p>' + paragraphs(review.reply) + '</div>' : '')
      + '</li>';
  };
  const first = file.reviews.slice(0, REVIEWS_SHOWN_FIRST), rest = file.reviews.slice(REVIEWS_SHOWN_FIRST);
  return '<section class="ww-store-reviews" id="reviews" aria-labelledby="ww-store-reviews-title"><h2 id="ww-store-reviews-title">Customer reviews</h2>'
    + '<p class="ww-store-review-summary">' + storeStars(average) + '<span>' + average.toFixed(1) + ' out of 5</span><span>' + count + (count === 1 ? ' review' : ' reviews') + '</span></p>' + write
    + '<ol class="ww-store-review-list">' + first.map(one).join("") + '</ol>'
    + (rest.length ? '<details class="ww-store-reviews-more"><summary>Show ' + rest.length + ' more ' + (rest.length === 1 ? 'review' : 'reviews') + '</summary><ol class="ww-store-review-list">' + rest.map(one).join("") + '</ol></details>' : '')
    + (count > file.reviews.length ? '<p>Showing the ' + file.reviews.length + ' most recent of ' + count + ' reviews.</p>' : '')
    + '</section>' + questions;
}

// The reviews in the Product's structured data: the average of all of them, and the newest ten that name their writer
// (Google asks for a reviewer's real name).
function productReviewSchema(file) {
  if (!file || !file.reviews.length) return {};
  const count = Number(file.count) || file.reviews.length;
  const ratingOf = (value) => ({ "@type": "Rating", ratingValue: value, bestRating: 5, worstRating: 1 });
  const named = file.reviews.filter((review) => String(review.name || "").trim()).slice(0, REVIEWS_SHOWN_FIRST);
  return {
    aggregateRating: { "@type": "AggregateRating", ratingValue: Math.round((Number(file.average) || 0) * 10) / 10, reviewCount: count, bestRating: 5, worstRating: 1 },
    ...(named.length ? { review: named.map((review) => ({ "@type": "Review", author: { "@type": "Person", name: String(review.name).trim().slice(0, 100) },
      datePublished: String(review.date || "").slice(0, 10), reviewRating: ratingOf(review.rating),
      ...(review.title ? { name: review.title } : {}), ...(review.body ? { reviewBody: review.body } : {}) })) } : {})
  };
}


// Links to the shop's written policies, drawn into the page itself so they show before any script runs. A copied shop
// whose own product pages or cart page had none there (STORE_SHOP_THEME.policyLinks) has none there now: her menu
// still leads to them (TheGlamourAddict, Nov 24 2026).
function storePolicyLinks(snapshot, place = "") {
  const pages = Array.isArray(snapshot?.storePolicies) ? snapshot.storePolicies : [];
  if (!pages.length || (place && STORE_SHOP_THEME?.policyLinks?.[place] === false)) return "";
  return '<nav class="ww-store-policies" aria-label="Store policies">' + pages.map((page) => '<a href="' + escapeStoreHtml(page.path) + '">' + escapeStoreHtml(page.title) + '</a>').join(" ") + '</nav>';
}

// /policies/ and /policies/<name>/ are the shop's own pages. A file the site already has at that address is left alone.
async function serveStorePolicy(request, env, url, snapshot) {
  const pages = Array.isArray(snapshot?.storePolicies) ? snapshot.storePolicies : [];
  if (!pages.length) return null;
  const route = url.pathname.endsWith("/") ? url.pathname : url.pathname + "/";
  const page = pages.find((entry) => entry.path === route);
  if (!page && route !== "/policies/") return null;
  const existing = await env.ASSETS.fetch(request);
  if (existing.status < 400) return existing;
  if (!page) {
    const main = '<section class="ww-store-policy"><h1>Store policies</h1><ul>' + pages.map((entry) => '<li><a href="' + escapeStoreHtml(entry.path) + '">' + escapeStoreHtml(entry.title) + '</a></li>').join("") + '</ul></section>';
    return commercePage("Store policies", main, env, url);
  }
  if (route !== url.pathname) return Response.redirect(new URL(route + url.search, url).toString(), 301);
  const main = '<article class="ww-store-policy"><h1>' + escapeStoreHtml(page.title) + '</h1>' + page.html + '</article>' + storePolicyLinks(snapshot);
  return commercePage(page.title, main, env, url);
}

async function serveCommerceCart(env, url) {
  const snapshot = await readCommerceSnapshot(env);
  if (!snapshot?.enabled) return new Response("Store not found", { status: 404 });
  if (storeMode(snapshot.storeDisplay) !== "shop") return notFoundPage(env, url, new Response("Page not found", { status: 404 }));
  // With signups on, the cart carries the name the shop's news comes from, and the store script draws the box above Check out.
  const signups = await siteSignupsSettings(env);
  const newsFrom = signups && signups.enabled === true ? String(signups.name || CONTACT_SITE_LABEL || "").slice(0, 80) : null;
  const news = newsFrom === null ? '' : ' data-ww-news-from="' + escapeStoreHtml(newsFrom) + '"';
  // The source shop's own cart page (her "Shopping Cart" with its empty state), the store's cart where its lines were.
  const page = STORE_SHOP_THEME?.cartPage;
  if (page?.version === 1 && typeof page.html === "string" && page.html.includes("{{{ww:lines}}}")) {
    const lines = '<div class="ww-cart" data-ww-behavior="commerce-store" data-ww-cart data-ww-cart-page' + news + '>'
      + '<p role="status" aria-live="polite">Loading cart…</p></div>';
    return commercePage(page.title || "Your cart", page.html.split("{{{ww:lines}}}").join(lines) + storePolicyLinks(snapshot, "cart"), env, url, "", page.pageTitle || "",
      { themed: true, bodyClasses: page.bodyClasses || [] });
  }
  const main = '<section class="ww-cart" data-ww-behavior="commerce-store" data-ww-cart' + news + '>'
    + '<h1>Your cart</h1><p role="status" aria-live="polite">Loading cart…</p></section>' + storePolicyLinks(snapshot, "cart");
  return commercePage("Your cart", main, env, url);
}

async function serveCommerceShop(env, url) {
  const snapshot = await readCommerceSnapshot(env);
  if (!snapshot?.enabled) return new Response("Store not found", { status: 404 });
  const params = new URLSearchParams(url.search); params.set("view", "list");
  // The source shop's own cards (product-card-runtime.mjs), unless the owner chose a card of the store's: her list and
  // her columns, with the store's search and sort only where her lists had their own (a copied page says so itself),
  // and as many products a page as her pages showed (TheGlamourAddict's 18, Nov 24 2026), so her page links match.
  const display = snapshot.storeDisplay || {};
  const cardStyle = storeCardLayout(display).cards;
  const mode = storeMode(display);
  const theme = STORE_SHOP_THEME?.cards && !cardStyle && mode !== "gallery" ? STORE_SHOP_THEME.cards : null;
  const themePageSize = Math.floor(Number(theme?.pageSize)) > 0 ? Math.min(Math.floor(Number(theme.pageSize)), 48) : 0;
  if (themePageSize && !params.has("pageSize")) params.set("pageSize", String(themePageSize));
  const page = projectShopCatalog(snapshot, params);
  // One card per product; its options (sizes, colours) share the card and its price range.
  const groups = new Map();
  for (const row of [...page.sourceProducts, ...page.products]) {
    const key = row.sourceKey || row.id;
    groups.set(key, [...(groups.get(key) || []), row]);
  }
  const cards = [...groups.values()].map((rows) => storeCardMarkup(rows, snapshot.storeDisplay, snapshot.collectionTimeZone, shopCanSell(snapshot))).join("");
  // Menu links open filtered views; paging keeps the filter, and the page says which one it is.
  const pageLink = (number) => { const next = new URLSearchParams(url.search); next.delete("view"); next.set("page", String(number)); return '?' + escapeStoreHtml(next.toString()); };
  const pagination = page.pagination?.pages > 1 ? '<nav class="ww-store-pagination" aria-label="Product pages">'
    + (page.pagination.page > 1 ? '<a href="' + pageLink(page.pagination.page - 1) + '">Previous</a>' : "")
    + '<span>Page ' + page.pagination.page + ' of ' + page.pagination.pages + '</span>'
    + (page.pagination.page < page.pagination.pages ? '<a href="' + pageLink(page.pagination.page + 1) + '">Next</a>' : "") + '</nav>' : "";
  const settings = storeNavigationSettings(snapshot);
  const filtered = [...url.searchParams.keys()].some((key) => key === "category" || key === "cutoffDate" || key.startsWith("attr."));
  const filterLabel = filtered ? settings.groups.flatMap((group) => group.items).find((item) => {
    const target = new URL(item.href, url.origin);
    return target.pathname === url.pathname && [...target.searchParams].every(([key, value]) => url.searchParams.get(key) === value);
  })?.label || "" : "";
  const filterNote = filtered ? '<p class="ww-store-filter">' + (filterLabel ? 'Showing ' + escapeStoreHtml(filterLabel) + '. ' : 'Showing a filtered selection. ')
    + '<a href="/shop/">' + escapeStoreHtml(settings.allLabel) + '</a></p>' : "";
  const ratio = STORE_PHOTO_RATIOS[display.photoShape];
  const columns = [2, 3, 4, 5, 6].includes(display.columns) ? display.columns : 0;
  const style = (columns ? '--ww-store-columns:' + columns + ';--ww-store-columns-md:' + Math.min(columns, 3) + ';' : "")
    + (ratio ? '--ww-store-ratio:' + ratio + ';' : "") + '--ww-store-fit:' + (display.photoFit === "fill" ? "cover" : "contain");
  const attributes = { "data-ww-store-display": "", "data-ww-store-fit": "", ...(display.photoShape === "natural" ? { "data-ww-store-natural": "" } : {}),
    // Gallery or catalog, said where the store's stylesheet, its script and the platform's runtime check read it.
    ...(mode === "shop" ? {} : { "data-ww-store-mode": mode }),
    ...(cardStyle ? { "data-ww-store-cards": cardStyle } : {}), ...(columns ? { "data-ww-product-columns": String(columns) } : {}),
    ...(ratio ? { "data-ww-product-image-ratio": ratio } : {}),
    // The owner's filter bar layout and look, read by the store's stylesheet before the bar is drawn.
    ...(["row", "side", "menu"].includes(display.filterLayout) ? { "data-ww-store-filter-layout": display.filterLayout } : {}),
    ...(display.filterLook === "quiet" ? { "data-ww-store-filter-look": "quiet" } : {}),
    ...(display.filterOptions?.count === false ? { "data-ww-store-no-count": "" } : {}), style };
  if (theme) attributes["data-ww-product-cards"] = "";
  if (themePageSize) attributes["data-ww-product-page-size"] = String(themePageSize);
  const look = (theme?.controls ? " data-ww-product-controls" : "") + Object.entries(attributes).map(([name, value]) => ' ' + name + (value === "" ? "" : '="' + value + '"')).join("");
  const category = url.searchParams.get("category") || "*";
  const cutoff = url.searchParams.get("cutoffDate") || "";
  const themed = theme && groups.size ? renderProductCardList(theme, [...groups.values()], { mode }) : "";
  // Her own page links where her theme kept them (renderProductCardPager), the store's where it kept none.
  const themedPager = themed ? renderProductCardPager(theme, page.pagination, (number) => {
    const next = new URLSearchParams(url.search); next.delete("view"); next.set("page", String(number)); return url.pathname + "?" + next.toString();
  }) : "";
  const products = filterNote + (themed ? themed + (themedPager || pagination) : cards ? '<div class="ww-store-grid">' + cards + '</div>' + pagination
    : '<p class="ww-store-empty">Products will appear here when they are available.</p>');
  const designed = await designedShopPage(env, url, products, { ...attributes, "data-ww-product-category": category, ...(cutoff ? { "data-ww-product-cutoff": cutoff } : {}) });
  if (designed) return designed;
  const main = '<section class="ww-shop" data-ww-behavior="commerce-store" data-ww-product-list data-ww-product-category="' + escapeStoreHtml(category) + '"' + look
    + (cutoff ? ' data-ww-product-cutoff="' + escapeStoreHtml(cutoff) + '"' : "") + '>'
    + '<h1>' + escapeStoreHtml(settings.label) + '</h1>' + products + '</section>';
  return commercePage(settings.label, main, env, url);
}

// The store page a new website was written with keeps its design: the products go where the page marks them. A
// migration's copied all-products page (SHOP_PAGE_DESIGNED names it) is worn the same way, at the store's address.
async function designedShopPage(env, url, products, attributes) {
  if (!SHOP_PAGE_DESIGNED || !env.ASSETS || typeof HTMLRewriter === "undefined") return null;
  const asset = await env.ASSETS.fetch(new Request(new URL(SHOP_PAGE_DESIGNED === true ? "/shop/" : SHOP_PAGE_DESIGNED, url.origin)));
  if (!asset.ok || !String(asset.headers.get("content-type") || "").includes("text/html")) return null;
  const page = await asset.text();
  if (!/\bdata-ww-product-list\b/.test(page)) return null;
  let sharedRuntime = false;
  let placed = false;
  const filled = new HTMLRewriter()
    .on("[data-ww-product-list]", { element(element) {
      if (placed) return;
      placed = true;
      element.setAttribute("data-ww-shop-designed", "");
      for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
      element.setInnerContent(products, { html: true });
    } })
    .on('link[rel="canonical"]', { element(element) { element.setAttribute("href", url.origin + url.pathname); } })
    .on('script[src="/app.js"]', { element() { sharedRuntime = true; } })
    .on("body", { element(element) { element.onEndTag((end) => { if (!sharedRuntime) end.before('<script src="/app.js" defer></script>', { html: true }); }); } })
    .transform(new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } }));
  return finishCommercePage(filled, env, url);
}

// An address with no page says so on the website's own layout, not as a blank tab.
async function notFoundPage(env, url, missing) {
  const page = await commercePage("Page not found", '<section class="ww-not-found"><h1>We can’t find that page</h1><p><a href="/">Go to the home page</a></p></section>', env, url);
  return page.ok ? new Response(page.body, { status: 404, headers: page.headers }) : missing;
}

// The website's pages, as its list of pages names them (public/site-manifest.json). Its files only change with a new
// version of this server, so they are read once.
// Kept only once read: a failed read is tried again by the next visitor, never kept as a website with no pages.
let sitePagePaths = null;
function listedPagePaths(env, url) {
  if (!sitePagePaths) {
    const reading = (env?.ASSETS ? env.ASSETS.fetch(new Request(new URL("/site-manifest.json", url.origin))) : Promise.reject(new Error("no assets")))
      .then((response) => {
        if (!response || !response.ok) throw new Error("no page list");
        return response.json();
      })
      .then((manifest) => {
        if (!Array.isArray(manifest?.routes)) throw new Error("no page list");
        return manifest.routes.map((route) => String(route?.path || "")).filter((path) => path.startsWith("/"));
      });
    sitePagePaths = reading;
    reading.catch(() => { if (sitePagePaths === reading) sitePagePaths = null; });
  }
  return sitePagePaths.catch(() => []);
}

// A redirect keeps what followed the address, ahead of the part of the page it jumps to: /about/?ref=mail goes to
// /?ref=mail#home-about, where the browser finds the section, never /#home-about?ref=mail, where it does not.
function withAskedQuery(target, search) {
  return String(target).replace(/(#.*)?$/, (part) => search + (part || ""));
}

// Where an address with nothing here has gone. First the website's own list of old addresses (REDIRECTS), which the
// store's collections and products answer ahead of: an address they find nothing at still goes where the list says.
// Then a page of the same name in one other folder. A copy files each page where its kind belongs, and Shopify keeps a
// shop's collection and its page of the same name side by side: Banner's Cave's menu and old links name
// /collections/back-issue-bin, and its page is /pages/back-issue-bin/ on the copy (Dec 2026). Only when exactly one
// page has that name at that depth, so a guess between two pages is never made.
// It answers where, and whether that was guessed: a guess is sent for good to search engines, but a browser keeps it
// for an hour only, so a page or collection the owner adds at the old address later is seen.
async function movedPageAddress(env, url) {
  const asked = url.pathname;
  const listed = REDIRECTS[asked] || REDIRECTS[asked + "/"] || REDIRECTS[asked.replace(/\/$/, "")];
  if (listed && listed !== asked) return { to: listed, guessed: false };
  const parts = asked.split("/").filter(Boolean);
  if (parts.length < 2) return "";
  const name = parts[parts.length - 1].toLowerCase();
  const same = (await listedPagePaths(env, url)).filter((path) => {
    const its = path.split("/").filter(Boolean);
    return its.length === parts.length && its[its.length - 1].toLowerCase() === name;
  });
  return same.length === 1 && same[0].replace(/\/$/, "") !== asked.replace(/\/$/, "") ? { to: same[0], guessed: true } : null;
}

// Who gets that page in place of a plain 404: a visitor asking for a page's address, whichever part of this server
// found nothing there (the website's files, the store's collections, its products). An address whose page is now at
// another one is sent there for good, a link check's HEAD too. A file's address, a link check's HEAD and a 404 that is
// already a page keep the answer they have.
async function missingPage(request, env, url, missing) {
  const pageAddress = !/\.[a-z0-9]+$/i.test(url.pathname);
  if (pageAddress && (request.method === "GET" || request.method === "HEAD")) {
    const moved = await movedPageAddress(env, url).catch(() => null);
    if (moved) {
      const location = new URL(withAskedQuery(moved.to, url.search), url.origin).toString();
      return moved.guessed ? new Response(null, { status: 301, headers: { location, "cache-control": "public, max-age=3600" } })
        : Response.redirect(location, 301);
    }
  }
  const drawn = String(missing.headers.get("content-type") || "").includes("text/html");
  return request.method === "GET" && !drawn && pageAddress ? notFoundPage(env, url, missing) : missing;
}

// A product with no picture yet: the same "No image" panel the store's own script draws.
function storeBlankPicture() {
  return '<div class="ww-store-image-placeholder" aria-hidden="true">' + STORE_NO_IMAGE + '</div>';
}

// Five stars to the nearest half: filled and empty stars are the characters themselves, so a rating reads right with no
// stylesheet at all; only a half star is drawn by the shop stylesheet (.ww-star-half). Said in words beside it, or by
// its own label where nothing beside it does.
function storeStars(value, label) {
  const halves = Math.min(10, Math.max(0, Math.round(Number(value) * 2)));
  const whole = Math.floor(halves / 2), part = halves % 2;
  return '<span class="ww-stars"' + (label ? ' role="img" aria-label="' + escapeStoreHtml(label) + '"' : ' aria-hidden="true"') + '>'
    + "★".repeat(whole) + (part ? '<span class="ww-star-half">★</span>' : '') + "☆".repeat(5 - whole - part) + '</span>';
}

// A product's stars on its card: its published reviews' average and count (rating, from the shop's list).
function storeRatingMarkup(product) {
  const rating = product && product.rating;
  if (!rating || !(Number(rating.count) > 0)) return "";
  const average = Math.round(Number(rating.average) * 10) / 10, count = Number(rating.count);
  return '<p class="ww-store-rating">' + storeStars(average) + '<span><span class="ww-store-visually-hidden">Rated </span>' + average.toFixed(1)
    + '<span class="ww-store-visually-hidden"> out of 5</span> (' + count + (count === 1 ? ' review' : ' reviews') + ')</span></p>';
}

// Prices are stored in minor units; the currency says how many digits that is.
function storeMoneyText(amount, currency) {
  if (amount === null || amount === undefined || !currency) return "";
  try {
    const format = new Intl.NumberFormat("en-US", { style: "currency", currency: String(currency).toUpperCase() });
    return format.format(Number(amount) / (10 ** format.resolvedOptions().maximumFractionDigits));
  } catch { return ""; }
}

function storePriceMarkup(rows) {
  const product = rows[0];
  const amounts = rows.map((row) => row.priceAmount).filter((value) => value !== null && value !== undefined).map(Number).filter(Number.isFinite);
  if (!amounts.length) return "";
  const low = Math.min(...amounts), high = Math.max(...amounts);
  // A product the source priced as a range reads "$2.50 to $4.50" (the projection marks it); options that differ keep the dash.
  const sourceHigh = rows.length === 1 && product.sourceRange === true ? Number(product.sourcePriceHigh ?? product.priceHighAmount) : NaN;
  const price = Number.isFinite(sourceHigh) && sourceHigh > low && storeMoneyText(sourceHigh, product.currency) ? storeMoneyText(low, product.currency) + " to " + storeMoneyText(sourceHigh, product.currency)
    : low === high ? storeMoneyText(low, product.currency) : storeMoneyText(low, product.currency) + " – " + storeMoneyText(high, product.currency);
  if (!price) return "";
  const regular = rows.length === 1 && product.onSale && product.regularPriceAmount != null
    ? '<del>' + escapeStoreHtml(storeMoneyText(product.regularPriceAmount, product.currency)) + '</del> <span class="ww-store-sale-label">Sale · </span>' : "";
  return '<p class="ww-store-price">' + regular + escapeStoreHtml(price) + '</p>';
}

function storeImageSource(product, width) {
  const image = String(product.imageUrl || product.catalog?.images?.[0]?.url || "");
  if (image.startsWith("/images/")) return image + (image.includes("?") ? "&" : "?") + "w=" + width;
  return (image.startsWith("/") && !image.startsWith("//")) || image.startsWith("https://") ? image : "";
}

function storeCardMarkup(rows, display, timeZone, canSell = true) {
  const { cards, parts, details } = storeCardLayout(display);
  const product = rows[0];
  const href = escapeStoreHtml(product.sourcePath || "/shop/");
  const title = escapeStoreHtml(product.title || "Product");
  const image = storeImageSource(product, 640);
  const mode = storeMode(display);
  // A gallery card is the photo, the name and the description, with nowhere to go: its products have no pages.
  if (mode === "gallery") return '<article class="ww-store-card"><div class="ww-store-image-link">'
    + (image ? '<img class="ww-store-image" src="' + escapeStoreHtml(image) + '" alt="' + (cards === "photo" ? "" : title) + '" loading="lazy">' : storeBlankPicture())
    + '</div><h2 class="ww-store-title' + (cards === "photo" ? ' ww-store-visually-hidden' : '') + '">' + title + '</h2>'
    + (cards !== "photo" && product.summary ? '<p class="ww-store-summary">' + escapeStoreHtml(product.summary) + '</p>' : '') + '</article>';
  // A catalog sells nothing: each card opens its product, with the price only when one is set.
  const buyable = mode === "catalog" || rows.some((row) => row.active && row.purchasable);
  if (cards === "photo") return '<article class="ww-store-card">'
    + '<a class="ww-store-image-link" href="' + href + '" aria-label="' + title + '" title="' + title + '">'
    + (image ? '<img class="ww-store-image" src="' + escapeStoreHtml(image) + '" alt="" loading="lazy">' : storeBlankPicture())
    + '</a><h2 class="ww-store-title ww-store-visually-hidden">' + title + '</h2></article>';
  const owned = Boolean(cards);
  const dates = parts.includes("dates") ? productOrderDates(product.catalog, timeZone, "en-US") : {};
  const closed = rows.every((row) => row.orderingClosed);
  // Why it cannot be bought. "Coming soon" is a promise, so a shop that cannot take an order yet says it only of a product
  // with a release date ahead, and otherwise what the store's own script says (commerce-store-runtime.mjs).
  const waiting = closed && parts.includes("dates") ? "Pre-orders closed."
    : canSell || Date.parse(product.catalog?.releaseAt || "") > Date.now() ? "Coming soon"
    : rows.every((row) => row.catalog?.inStoreOnly === true) ? "Available in our shop." : "Not available for purchase yet.";
  const dateLine = dates.cutoff || dates.release ? '<p class="ww-store-dates">'
    + (dates.cutoff ? '<span>Order by: ' + escapeStoreHtml(dates.cutoff) + (closed ? ' (closed)' : '') + '</span>' : '')
    + (dates.release ? '<span>Release: ' + escapeStoreHtml(dates.release) + '</span>' : '') + '</p>' : '';
  const detailLines = details.map((name) => {
    const value = [].concat(product.details?.[name] ?? []).join(", ");
    return value ? '<p class="ww-store-detail"><span class="ww-store-detail-name">' + escapeStoreHtml(name) + ':</span> ' + escapeStoreHtml(value) + '</p>' : '';
  }).join('');
  return '<article class="ww-store-card">'
    + '<a class="ww-store-image-link" href="' + href + '" tabindex="-1" aria-hidden="true">'
    + (image ? '<img class="ww-store-image" src="' + escapeStoreHtml(image) + '" alt="' + title + '" loading="lazy">' : storeBlankPicture())
    + '</a><h2 class="ww-store-title"><a href="' + href + '">' + title + '</a></h2>' + storeRatingMarkup(product) + dateLine + detailLines + (!cards || parts.includes("price") ? storePriceMarkup(rows) : '')
    + (parts.includes("summary") && product.summary ? '<p class="ww-store-summary">' + escapeStoreHtml(product.summary) + '</p>' : '')
    + (buyable ? (owned ? '' : '<a class="ww-store-link" href="' + href + '">View details</a>') : '<p class="ww-store-status">' + waiting + '</p>')
    + '</article>';
}

async function serveCommerceCheckout(env, url) {
  const snapshot = await readCommerceSnapshot(env);
  if (!snapshot?.enabled) return new Response("Store not found", { status: 404 });
  if (storeMode(snapshot.storeDisplay) !== "shop") return notFoundPage(env, url, new Response("Page not found", { status: 404 }));
  if (url.searchParams.has("session_id")) return serveCommerceSuccess(env, url);
  const main = '<section class="ww-checkout" data-ww-behavior="commerce-store" data-ww-cart data-ww-checkout-page>'
    + '<h1>Checkout</h1><p role="status" aria-live="polite">Loading checkout…</p></section>' + storePolicyLinks(snapshot);
  return commercePage("Checkout", main, env, url);
}

function serveCommerceSuccess(env, url) {
  const main = '<section class="ww-store-confirmation"><h1>Payment submitted</h1>'
    + '<p>Your payment is being confirmed. Check your email for your receipt and order updates.</p>'
    + '<a href="/orders/" data-ww-order-history-link>Order history</a> '
    + '<a href="/">Return to the website</a>'
    + '<div data-ww-behavior="commerce-store" data-ww-checkout-complete hidden></div></section>';
  return commercePage("Payment submitted", main, env, url);
}

async function handleStoreCheckout(request, env, url) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const parsed = await contactBody(request);
  if (parsed.rawBytes > MAX_PAYLOAD_BYTES) return Response.json({ error: "Your cart is too large." }, { status: 413 });
  if (!parsed.body || typeof parsed.body !== "object" || Array.isArray(parsed.body)) {
    return Response.json({ error: "Your cart could not be read." }, { status: 400 });
  }
  if (!env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return Response.json({ error: "Checkout is temporarily unavailable." }, { status: 503 });
  const limits = await Promise.all([
    env.CONTACT_ACTOR_RATE.limit({ key: "checkout-ip:" + (request.headers.get("cf-connecting-ip") || "unknown") }),
    env.CONTACT_SITE_RATE.limit({ key: "checkout-site:" + CONTACT_SITE_ID })
  ]);
  if (limits.some((limit) => !limit.success)) return Response.json({ error: "Please wait a moment and try again." }, { status: 429 });
  const formCheck = await managedFormCheck(parsed.body, env, request, "checkout");
  if (formCheck) return Response.json({ error: formCheck.message }, { status: formCheck.status });
  const response = await fetch(COMMERCE_PLATFORM_ORIGIN + "/api/site-checkout", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0", ...passSourceOf(request),
      ...(request.headers.get("authorization") ? { authorization: request.headers.get("authorization") } : {}) },
    body: JSON.stringify({
      siteId: CONTACT_SITE_ID,
      siteOrigin: url.origin,
      checkoutKey: parsed.body.checkoutKey,
      // The checkout this cart was in before the shopper changed it, closed so its stock is theirs again.
      replacesKey: parsed.body.replacesKey,
      embedded: parsed.body.embedded === true,
      items: parsed.body.items,
      shippingQuoteId: parsed.body.shippingQuoteId,
      shippingRateId: parsed.body.shippingRateId,
      shippingSession: shippingPlanSession(request),
      couponCode: typeof parsed.body.couponCode === "string" ? parsed.body.couponCode.slice(0, 40) : undefined,
      // The shopper ticked the cart's news box; anything else is no answer at all.
      newsConsent: parsed.body.newsConsent === true ? true : undefined,
      // This website can bring a cart back from a reminder's link (/api/cart-saved and the cart page that reads it), so
      // the platform may plan one. A website not yet upgraded says nothing, and none is planned for it.
      savedCart: true,
      // This website can show the review form a review request links to (/order-review/), so the buyer may be asked for
      // a review once their order has gone (src/commerce/review-requests.js).
      reviewForm: true
    })
  });
  return new Response(response.body, {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") || "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

// What a discount code would take off the cart, asked of the platform; checkout checks the code again.
async function handleStoreCheckoutCoupon(request, env) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const parsed = await contactBody(request);
  if (parsed.rawBytes > MAX_PAYLOAD_BYTES) return Response.json({ error: "Your cart is too large." }, { status: 413 });
  if (!parsed.body || typeof parsed.body !== "object" || Array.isArray(parsed.body)) {
    return Response.json({ error: "Your cart could not be read." }, { status: 400 });
  }
  if (!env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return Response.json({ error: "Discount codes are temporarily unavailable." }, { status: 503 });
  const limits = await Promise.all([
    env.CONTACT_ACTOR_RATE.limit({ key: "coupon-ip:" + (request.headers.get("cf-connecting-ip") || "unknown") }),
    env.CONTACT_SITE_RATE.limit({ key: "coupon-site:" + CONTACT_SITE_ID })
  ]);
  if (limits.some((limit) => !limit.success)) return Response.json({ error: "Please wait a moment and try again." }, { status: 429 });
  const response = await fetch(COMMERCE_PLATFORM_ORIGIN + "/api/site-checkout-coupon", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0" },
    body: JSON.stringify({ siteId: CONTACT_SITE_ID, code: String(parsed.body.code || "").slice(0, 40), items: parsed.body.items })
  });
  return new Response(response.body, {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") || "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

// What was paid, for the website's tracking tags: asked of the platform by the payment session in the page's own
// address after checkout. Nothing about the shopper comes back, only the order's number, amounts and items.
async function handleStoreOrderPaid(request, env) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const parsed = await contactBody(request);
  const sessionId = String(parsed.body && parsed.body.sessionId || "");
  if (parsed.rawBytes > 1024 || !/^(?:cs_(?:test|live)_[A-Za-z0-9]{8,200}|sq_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(sessionId)) return Response.json({ paid: false }, { status: 400 });
  if (!env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return Response.json({ paid: false }, { status: 503 });
  const limits = await Promise.all([
    env.CONTACT_ACTOR_RATE.limit({ key: "order-paid-ip:" + (request.headers.get("cf-connecting-ip") || "unknown") }),
    env.CONTACT_SITE_RATE.limit({ key: "order-paid-site:" + CONTACT_SITE_ID })
  ]);
  if (limits.some((limit) => !limit.success)) return Response.json({ paid: false }, { status: 429 });
  const response = await fetch(COMMERCE_PLATFORM_ORIGIN + "/api/site-order-paid", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0" },
    body: JSON.stringify({ siteId: CONTACT_SITE_ID, sessionId })
  });
  return new Response(response.body, {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") || "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

// The link in a cart reminder (/cart/?saved=<token>): the cart as the shopper left it, asked of the platform by the
// link's token, or, with stop, no more reminders from this shop.
async function handleStoreCartSaved(request, env) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const parsed = await contactBody(request);
  const token = String(parsed.body && parsed.body.token || "");
  if (parsed.rawBytes > 2048 || !/^[0-9a-f]{64}$/.test(token)) return Response.json({ error: "This link can't be used." }, { status: 400 });
  if (!env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return Response.json({ error: "Your cart could not be brought back just now." }, { status: 503 });
  const limits = await Promise.all([
    env.CONTACT_ACTOR_RATE.limit({ key: "cart-saved-ip:" + (request.headers.get("cf-connecting-ip") || "unknown") }),
    env.CONTACT_SITE_RATE.limit({ key: "cart-saved-site:" + CONTACT_SITE_ID })
  ]);
  if (limits.some((limit) => !limit.success)) return Response.json({ error: "Please wait a moment and try again." }, { status: 429 });
  const response = await fetch(COMMERCE_PLATFORM_ORIGIN + "/api/site-cart-saved", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0" },
    body: JSON.stringify({ siteId: CONTACT_SITE_ID, token, stop: parsed.body.stop === true })
  });
  return new Response(response.body, {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") || "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

// "Email me when it's back" on a sold-out product (docs/commerce/back-in-stock-emails.md on the platform): the option
// and the address alone are passed to the platform, for this website, once the limits and the form's check have passed.
async function handleStoreStockAlert(request, env) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const parsed = await contactBody(request);
  const body = parsed.body && typeof parsed.body === "object" && !Array.isArray(parsed.body) ? parsed.body : {};
  const productId = String(body.productId || ""), email = String(body.email || "").trim().toLowerCase();
  if (parsed.rawBytes > 8192 || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(productId)) return Response.json({ error: "This product can't be found." }, { status: 400 });
  if (email.length > 320 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return Response.json({ error: "Enter your email address." }, { status: 400 });
  // A field no person sees or fills: answered like a request that was kept, and nothing is.
  if (String(body.website || "").trim()) return Response.json({ ok: true });
  if (!env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return Response.json({ error: "This is temporarily unavailable. Please try again later." }, { status: 503 });
  const limits = await Promise.all([
    env.CONTACT_ACTOR_RATE.limit({ key: "stock-alert-ip:" + (request.headers.get("cf-connecting-ip") || "unknown") }),
    env.CONTACT_SITE_RATE.limit({ key: "stock-alert-site:" + CONTACT_SITE_ID })
  ]);
  if (limits.some((limit) => !limit.success)) return Response.json({ error: "Please wait a moment and try again." }, { status: 429 });
  const formCheck = await managedFormCheck(body, env, request, "stock_alert");
  if (formCheck) return Response.json({ error: formCheck.message }, { status: formCheck.status });
  const response = await fetch(COMMERCE_PLATFORM_ORIGIN + "/api/site-stock-alert", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0" },
    body: JSON.stringify({ siteId: CONTACT_SITE_ID, productId, email })
  });
  return new Response(response.body, {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") || "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

// Carrier rates for the cart and the address the customer typed, asked of the platform before they pay.
async function handleStoreShippingRates(request, env, url) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const parsed = await contactBody(request);
  if (parsed.rawBytes > MAX_PAYLOAD_BYTES) return Response.json({ error: "Your cart is too large." }, { status: 413 });
  if (!parsed.body || typeof parsed.body !== "object" || Array.isArray(parsed.body)) {
    return Response.json({ error: "Your cart could not be read." }, { status: 400 });
  }
  if (!env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return Response.json({ error: "Shipping rates are temporarily unavailable." }, { status: 503 });
  const limits = await Promise.all([
    env.CONTACT_ACTOR_RATE.limit({ key: "shipping-ip:" + (request.headers.get("cf-connecting-ip") || "unknown") }),
    env.CONTACT_SITE_RATE.limit({ key: "shipping-site:" + CONTACT_SITE_ID })
  ]);
  if (limits.some((limit) => !limit.success)) return Response.json({ error: "Please wait a moment and try again." }, { status: 429 });
  const response = await fetch(COMMERCE_PLATFORM_ORIGIN + "/api/site-shipping-rates", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0" },
    body: JSON.stringify({ siteId: CONTACT_SITE_ID, siteOrigin: url.origin, items: parsed.body.items, addressTo: parsed.body.addressTo })
  });
  return new Response(response.body, {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") || "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

// The embedded checkout form sends the address the customer typed so the platform can price carrier rates for it.
async function handleStoreCheckoutShipping(request, env, url) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const parsed = await contactBody(request);
  if (parsed.rawBytes > MAX_PAYLOAD_BYTES) return Response.json({ type: "error", message: "That request is too large." }, { status: 413 });
  if (!parsed.body || typeof parsed.body !== "object" || Array.isArray(parsed.body)) {
    return Response.json({ type: "error", message: "The address could not be read." }, { status: 400 });
  }
  const response = await fetch(COMMERCE_PLATFORM_ORIGIN + "/api/site-checkout-shipping", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0" },
    body: JSON.stringify({ siteId: CONTACT_SITE_ID, siteOrigin: url.origin, sessionId: parsed.body.sessionId, shippingDetails: parsed.body.shippingDetails })
  });
  return new Response(response.body, {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") || "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

// The page a signup was made on, without its query, except the tag a link carries to say where it was followed from: the
// shop's in-store QR code opens /?from=counter, so a signup made at the counter is recorded as one.
function consentSource(request) {
  const referer = request.headers.get("referer") || "managed signup form";
  try {
    const url = new URL(referer);
    const from = url.searchParams.get("from") || "";
    return url.origin + url.pathname + (/^[A-Za-z0-9_-]{1,32}$/.test(from) ? "?from=" + from : "");
  } catch { return "managed signup form"; }
}

// What proves to the platform that a signup came from this website; empty when the website takes none.
function signupToken(env) {
  return SUBSCRIBERS_CONFIGURED || env.SUBSCRIBER_CAPTURE_TOKEN ? String(env.SUBSCRIBER_CAPTURE_TOKEN || SUBSCRIBER_CAPTURE_TOKEN).trim() : "";
}

// The one way this website adds someone to its list: its signup form, and the news tick on a message form. The platform
// keeps the consent record, sends the confirmation, and leaves an address already on the list as it is.
function captureSubscriber(request, env, { email, consent, name, source }) {
  return fetch(SUBSCRIBER_PLATFORM_ORIGIN + "/api/subscribers/capture", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0", ...passSource(source) },
    body: JSON.stringify({
      siteId: CONTACT_SITE_ID, captureToken: signupToken(env), email, consent,
      // The name a sign-up asked for beside the address (a copied newsletter bar's "First name"), kept with it.
      ...(String(name || "").trim() ? { name: String(name).trim().slice(0, 200) } : {}),
      consentSource: consentSource(request)
    })
  });
}

// Whether a message form's news tick is offered: while the website takes email signups. Its published setting decides,
// so a preview, which holds no signup secret, shows what the live website will; without one, the secret does.
async function newsTickOffered(env) {
  const signups = await siteSignupsSettings(env);
  return signups ? signups.enabled === true : Boolean(signupToken(env));
}

async function handleSubscriberCapture(request, env) {
  if (!signupToken(env) || !env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return new Response("Not found", { status: 404 });
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const parsed = await contactBody(request);
  const source = takeSource(parsed.body, request);
  if (String(parsed.body?.website || "").trim()) return Response.json({ ok: true, message: "If the address can subscribe, you will receive a confirmation email." }, { status: 202 });
  const email = String(parsed.body?.email || "").trim().toLowerCase();
  const consent = ["true", "1", "yes", "on"].includes(String(parsed.body?.consent || "").toLowerCase());
  const limits = await Promise.all([
    env.CONTACT_ACTOR_RATE.limit({ key: "subscribe-ip:" + (request.headers.get("cf-connecting-ip") || "unknown") }),
    env.CONTACT_SITE_RATE.limit({ key: "subscribe-site:" + CONTACT_SITE_ID })
  ]);
  if (limits.some((limit) => !limit.success)) return Response.json({ error: "Please wait a moment and try again." }, { status: 429 });
  const formCheck = await managedFormCheck(parsed.body, env, request, "subscribe");
  if (formCheck) return Response.json({ error: formCheck.message }, { status: formCheck.status });
  const response = await captureSubscriber(request, env, { email, consent, name: parsed.body?.name, source });
  return new Response(response.body, { status: response.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

// A sign-up form (docs/customer-accounts/sign-up-forms.md): the news signup's token, limits, honeypot and bot check,
// with the form it was made on and the name and phone a form may ask for. The platform keeps only what that form asks,
// and answers the same whoever signs up.
async function handleSignupJoin(request, env) {
  const captureToken = String(env.SUBSCRIBER_CAPTURE_TOKEN || SUBSCRIBER_CAPTURE_TOKEN).trim();
  if ((!SUBSCRIBERS_CONFIGURED && !env.SUBSCRIBER_CAPTURE_TOKEN) || !captureToken || !env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return new Response("Not found", { status: 404 });
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const parsed = await contactBody(request);
  const source = takeSource(parsed.body, request);
  if (String(parsed.body?.website || "").trim()) return Response.json({ ok: true, message: "Check your email to confirm your address." }, { status: 202 });
  const limits = await Promise.all([
    env.CONTACT_ACTOR_RATE.limit({ key: "join-ip:" + (request.headers.get("cf-connecting-ip") || "unknown") }),
    env.CONTACT_SITE_RATE.limit({ key: "join-site:" + CONTACT_SITE_ID })
  ]);
  if (limits.some((limit) => !limit.success)) return Response.json({ error: "Please wait a moment and try again." }, { status: 429 });
  const formCheck = await managedFormCheck(parsed.body, env, request, "join");
  if (formCheck) return Response.json({ error: formCheck.message }, { status: formCheck.status });
  const text = (value, most) => String(value || "").trim().slice(0, most);
  const response = await fetch(SUBSCRIBER_PLATFORM_ORIGIN + "/api/signups/capture", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0", ...passSource(source) },
    body: JSON.stringify({
      siteId: CONTACT_SITE_ID, captureToken, formId: text(parsed.body?.formId, 64).toLowerCase(),
      email: text(parsed.body?.email, 320).toLowerCase(), name: text(parsed.body?.name, 200), phone: text(parsed.body?.phone, 60),
      source: consentSource(request),
      // The confirmation link may open on this website, which draws the platform's page in its own look.
      confirmPath: "/join/confirm/"
    })
  });
  return new Response(response.body, { status: response.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

const sharedContactResponsePage = async (title, main, env, url) => {
  if (!env?.ASSETS || typeof HTMLRewriter === "undefined") {
    return new Response("The shared site layout is temporarily unavailable.", { status: 503, headers: { "retry-after": "5", "cache-control": "no-store" } });
  }
  const homepage = await env.ASSETS.fetch(new Request(new URL("/", url.origin)));
  if (!homepage.ok || !String(homepage.headers.get("content-type") || "").includes("text/html")) {
    return new Response("The shared site layout is temporarily unavailable.", { status: 503, headers: { "retry-after": "5", "cache-control": "no-store" } });
  }
  const rendered = new HTMLRewriter()
    .on("title", { element(element) { element.setInnerContent(title); } })
    .on('link[rel="canonical"]', { element(element) { element.setAttribute("href", url.origin + url.pathname); } })
    .on('meta[name="description"]', { element(element) { element.setAttribute("content", title.slice(0, 300)); } })
    .on("main", { element(element) { element.setInnerContent(main, { html: true }); } })
    .transform(homepage);
  const response = new Response(rendered.body, rendered);
  response.headers.set("cache-control", "no-store");
  response.headers.append("Link", "<" + url.origin + url.pathname + ">; rel=canonical");
  return response;
};

const contactResponse = async (result, request, status = result.status, env) => {
  if ((request.headers.get("accept") || "").includes("application/json")) {
    return Response.json(result.response, { status, headers: { "cache-control": "no-store" } });
  }
  const title = result.response.ok ? "Message received" : "Please check the form";
  const siteLabel = typeof CONTACT_SITE_LABEL === "undefined" ? "" : String(CONTACT_SITE_LABEL);
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => {
    if (character === "&") return "&amp;";
    if (character === "<") return "&lt;";
    if (character === ">") return "&gt;";
    return character === "'" ? "&#39;" : "&quot;";
  });
  const returnLink = { href: "/", label: "Return to the website" };
  try {
    const referer = request.headers.get("referer");
    const previous = referer ? new URL(referer) : null;
    if (previous && previous.origin === new URL(request.url).origin && previous.pathname !== "/api/contact") {
      returnLink.href = previous.pathname;
      returnLink.label = "Return to the form";
    }
  } catch { /* use the safe same-origin homepage fallback */ }
  const main = '<section class="section section-muted" aria-labelledby="contact-response-title"><div class="container"><p><strong>'
    + escapeHtml(siteLabel) + '</strong></p><h1 id="contact-response-title">' + escapeHtml(title)
    + '</h1><p>' + escapeHtml(result.response.message) + '</p><p><a class="button btn btn-primary" href="'
    + escapeHtml(returnLink.href) + '">' + escapeHtml(returnLink.label)
    + '</a></p></div></section>';
  const url = new URL(request.url);
  const pageTitle = siteLabel ? title + " | " + siteLabel : title;
  const rendered = typeof commercePage === "function"
    ? await commercePage(title, main, env, url)
    : await sharedContactResponsePage(pageTitle, main, env, url);
  return new Response(rendered.body, { status: rendered.ok ? status : rendered.status, headers: rendered.headers });
};

async function contactBody(request) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_PAYLOAD_BYTES) return { body: {}, rawBytes: contentLength };
  if (!request.body) return { body: null, rawBytes: 0 };
  const reader = request.body.getReader();
  const chunks = [];
  let rawBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    rawBytes += value.byteLength;
    if (rawBytes > MAX_PAYLOAD_BYTES) {
      try { await reader.cancel(); } catch { /* already closed */ }
      return { body: {}, rawBytes };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(rawBytes);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const raw = new TextDecoder().decode(bytes);
  if ((request.headers.get("content-type") || "").includes("application/json")) {
    try { return { body: JSON.parse(raw), rawBytes }; } catch { return { body: null, rawBytes }; }
  }
  const body = {};
  for (const [key, value] of new URLSearchParams(raw)) {
    if (Object.hasOwn(body, key)) body[key] = Array.isArray(body[key]) ? [...body[key], value] : [body[key], value];
    else body[key] = value;
  }
  return { body, rawBytes };
}

// A website whose server holds the platform's form token hands each checked message to the platform, which sends it
// to the recipient the owner chose (and can change without touching this code) and records the delivery. The local
// EMAIL binding is the fallback while the platform cannot be reached, and a message neither could send is kept for the
// platform to deliver (deliverOrKeep).
const FORM_PROOF_HEADER = "x-ww-form-proof";

async function handleContact(request, env, ctx) {
  const platformDelivery = Boolean(env.WW_FORM_DELIVERY_TOKEN);
  if ((!platformDelivery && (!CONTACT_CONFIGURED || !env.EMAIL)) || !env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return new Response("Not found", { status: 404 });
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const parsed = await contactBody(request);
  const formCheckToken = takeFormCheckToken(parsed.body);
  // Where the visit started: never part of what the visitor wrote, and never a reason to refuse it.
  const source = takeSource(parsed.body, request);
  const news = takeNewsTick(parsed.body);
  // A form copied with its own questions names itself and its page; the questions are read from that page as this
  // website serves it, never from what the visitor sent.
  const questions = parsed.body && typeof parsed.body === "object" && Object.hasOwn(parsed.body, "form")
    ? await copiedFormQuestions(env, request, parsed.body) : null;
  if (questions === false) {
    return contactResponse({ response: { ok: false, message: "This form could not be found. Reload the page and try again.", field: null }, status: 400 }, request, 400, env);
  }
  // Which form sent it, for the owner's portal: a copied form's own id, read from its page above; none for the contact form.
  const formId = questions ? parsed.body.form : "";
  const result = evaluateSubmission({
    ...parsed,
    questions,
    news,
    ip: request.headers.get("cf-connecting-ip") || "unknown",
    salt: CONTACT_RATE_SALT,
    siteId: CONTACT_SITE_ID,
    // With platform delivery the platform chooses the recipient and sender; these only shape the message.
    recipient: CONTACT_RECIPIENT || (platformDelivery ? "form-recipient@jaybirddigital.com" : ""),
    from: { name: CONTACT_SITE_LABEL, email: CONTACT_SENDER || (platformDelivery ? "forms@jaybirddigital.com" : "") },
    siteLabel: CONTACT_SITE_LABEL,
    sourceLine: sourceLine(source, [new URL(request.url).hostname]),
    receivedAt: new Date().toISOString()
  });

  const limits = await Promise.all([
    env.CONTACT_ACTOR_RATE.limit({ key: result.rateLimit.ipKey }),
    ...(result.rateLimit.emailKey ? [env.CONTACT_ACTOR_RATE.limit({ key: result.rateLimit.emailKey })] : []),
    env.CONTACT_SITE_RATE.limit({ key: result.rateLimit.siteKey || CONTACT_SITE_ID })
  ]);
  if (limits.some((limit) => !limit.success)) {
    return contactResponse({ response: { ok: false, message: "Please wait a moment and try again.", field: null }, status: 429 }, request, 429, env);
  }

  // The platform's setup test carries a one-time proof the platform itself checks before delivering, so it skips the
  // visitor check here; a made-up proof only gets the message refused by the platform.
  const proof = platformDelivery ? String(request.headers.get(FORM_PROOF_HEADER) || "").slice(0, 200) : "";
  const formCheck = proof ? null : await verifyFormCheck(formCheckToken, env, request, "contact");
  if (formCheck?.status === 503) {
    return contactResponse({ response: { ok: false, message: formCheck.message, field: null }, status: 503 }, request, 503, env);
  }
  if (formCheck?.status) {
    return contactResponse({ response: { ok: false, message: "Please complete the security check and submit the form again.", field: null }, status: 400 }, request, 400, env);
  }
  // Google could not be asked, so the message goes through and tells the owner it was not checked.
  if (formCheck?.unverified && result.outcome === "deliver" && result.email) result.email = uncheckedEmail(result.email);

  console.log(JSON.stringify({ event: result.log.event, outcome: result.log.outcome, discardReason: result.log.discardReason, bytes: result.log.bytes }));
  if (proof) {
    const outcome = result.outcome === "deliver" ? await deliverThroughPlatform(env, result.email, proof, formId)
      : { delivered: false, detail: "The test message was not accepted by the form (" + (result.discardReason || result.outcome) + ")." };
    return Response.json({ ok: outcome.delivered, delivered: outcome.delivered, via: outcome.via || null, detail: outcome.detail || null },
      { status: result.outcome === "reject" ? 400 : 200, headers: { "cache-control": "no-store" } });
  }
  if (result.outcome === "deliver") {
    ctx.waitUntil(deliverOrKeep(env, result.email, formId, source));
    // The news tick: apart from the message, which is delivered whatever becomes of the signup.
    if (result.news && signupToken(env)) {
      ctx.waitUntil(captureSubscriber(request, env, { ...result.news, consent: true, source })
        .then((response) => { if (!response.ok) throw new Error(String(response.status)); })
        .catch((error) => console.error(JSON.stringify({ event: "contact_news_failed", detail: String(error?.message || "").slice(0, 60) }))));
    }
  }
  return contactResponse(result, request, result.status, env);
}

// The questions of a copied form (scripts/migration/source-form-lib.mjs), from the page that carries it: the form
// names itself (form) and its page (page); the page is read from this website's own files. False when either is not one
// this website has.
async function copiedFormQuestions(env, request, body) {
  const id = typeof body.form === "string" ? body.form : "";
  const page = typeof body.page === "string" ? body.page : "";
  if (!FORM_ID_PATTERN.test(id) || !/^[/][A-Za-z0-9._~%/-]{0,300}$/.test(page) || page.includes("..") || page.includes("//") || !env.ASSETS) return false;
  let data = "";
  try {
    const response = await env.ASSETS.fetch(new Request(new URL(page, request.url), { headers: { accept: "text/html" } }));
    if (!response.ok) return false;
    await new HTMLRewriter().on('form[data-ww-form="' + id + '"]', {
      element(element) { if (!data) data = element.getAttribute("data-ww-form-questions") || ""; }
    }).transform(response).arrayBuffer();
  } catch { return false; }
  // HTMLRewriter gives an attribute as it is written in the page, its characters still escaped.
  const named = { quot: '"', amp: "&", lt: "<", gt: ">", apos: "'", nbsp: " " };
  const text = data.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name) => {
    const key = name.toLowerCase();
    if (key[0] !== "#") return Object.hasOwn(named, key) ? named[key] : whole;
    const code = key[1] === "x" ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
  });
  return readFormQuestions(text) || false;
}

async function formTokenKey(token) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(token))));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 12);
}

const UNCHECKED_NOTE = "Note: the spam check could not be reached when this was sent, so it was delivered without one.";
function uncheckedEmail(email) {
  return { ...email,
    text: UNCHECKED_NOTE + "\n\n" + String(email.text || ""),
    html: String(email.html || "").replace("<body>", "<body><p><em>" + UNCHECKED_NOTE + "</em></p>") };
}

// The visitor is thanked before their message is delivered, so one that nobody could send is kept in private storage, where
// the platform finds it and delivers it (src/email/waiting-form-messages.js there). It holds no token.
async function deliverOrKeep(env, email, formId, source) {
  if (env.WW_FORM_DELIVERY_TOKEN) {
    const outcome = await deliverThroughPlatform(env, email, "", formId, source);
    if (outcome.delivered) return;
    console.error(JSON.stringify({ event: "contact_platform_fallback", detail: String(outcome.detail || "").slice(0, 120) }));
  }
  if (CONTACT_CONFIGURED && env.EMAIL) {
    try {
      await deliverContactEmail(env, email);
      return;
    } catch { console.error(JSON.stringify({ event: "contact_delivery_failed" })); }
  }
  const key = "site-forms-waiting/" + CONTACT_SITE_ID + "/" + crypto.randomUUID() + ".json";
  const waiting = JSON.stringify({ v: 1, at: new Date().toISOString(), form: formId || "", source: Object.values(passSource(source ? { ...source, browser: null } : null))[0] || "",
    email: { subject: email.subject, text: email.text, html: email.html, replyTo: email.replyTo } });
  for (const pause of [0, 1500]) {
    try {
      if (pause) await new Promise((resolve) => setTimeout(resolve, pause));
      await env.MEDIA.put(key, waiting, { httpMetadata: { contentType: "application/json" } });
      console.log(JSON.stringify({ event: "contact_message_waiting" }));
      return;
    } catch { /* tried once more, then said below */ }
  }
  console.error(JSON.stringify({ event: "contact_message_lost" }));
}

// Work done after the answer has about thirty seconds, so a message in the background is not waited for longer than
// leaves time to send it another way or keep it. The setup test waits for its answer.
const PLATFORM_DELIVERY_MS = 20000;
async function deliverThroughPlatform(env, email, proof, formId = "", source = null) {
  try {
    const response = await fetch(SUBSCRIBER_PLATFORM_ORIGIN + "/api/forms/deliver", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0", ...passSource(source) },
      ...(proof ? {} : { signal: AbortSignal.timeout(PLATFORM_DELIVERY_MS) }),
      body: JSON.stringify({ siteId: CONTACT_SITE_ID, token: env.WW_FORM_DELIVERY_TOKEN, ...(proof ? { proof } : {}), ...(formId ? { form: formId } : {}),
        email: { subject: email.subject, text: email.text, html: email.html, replyTo: email.replyTo } })
    });
    const body = await response.json().catch(() => ({}));
    // Anything short of a confirmed delivery falls back to the site's own send when it has one: a stale token, an
    // outage or a refusal must never lose a visitor's message. The platform replaces a stale token within the hour.
    const delivered = response.ok && body.delivered === true;
    return { delivered, via: body.via, detail: body.detail, fallback: !delivered };
  } catch {
    return { delivered: false, fallback: true, detail: "The platform could not be reached." };
  }
}

async function deliverContactEmail(env, email) {
  try {
    await env.EMAIL.send(email);
  } catch (error) {
    if (!CONTACT_FALLBACK_SENDER) throw error;
    console.error(JSON.stringify({ event: "contact_delivery_retry", sender: CONTACT_FALLBACK_SENDER }));
    await env.EMAIL.send({ ...email, from: String(email.from).replace(CONTACT_SENDER, CONTACT_FALLBACK_SENDER) });
  }
}

const { serveOrderHistoryPage, proxyOrderHistory, addOrderHistoryNavigation } = (function createOrderHistoryRuntime({ readCommerceSnapshot, escapeStoreHtml, siteId, siteName, platformOrigin }) {
  const privateHeaders = { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow", "x-content-type-options": "nosniff" };
  // Snapshots from before order history was opt-in say enabled without the owner choosing it.
  const enabled = snapshot => snapshot?.enabled && snapshot.customerOrderHistory?.optIn === true && snapshot.customerOrderHistory.enabled === true;
  async function serveOrderHistoryPage(request, env) {
    if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405, headers: privateHeaders });
    if (!enabled(await readCommerceSnapshot(env))) return new Response("Not found", { status: 404, headers: privateHeaders });
    const original = await env.ASSETS.fetch(new Request(new URL("/orders/index.html", request.url)));
    if (original.ok) return new Response("The existing orders page needs a route review before customer history can be enabled.", { status: 409, headers: privateHeaders });
    const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Order history | ' + escapeStoreHtml(siteName)
      + '</title><meta name="robots" content="noindex,nofollow"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/order-history.css"><script src="/order-history.js" defer></script></head><body class="ww-orders-body"><header class="ww-orders-header"><a href="/">'
      + escapeStoreHtml(siteName) + '</a><a href="/shop/">Store</a></header><main class="ww-order-history" data-ww-order-history><h1>Order history</h1><p role="status">Loading...</p><noscript>JavaScript is required to request and open your order history.</noscript></main></body></html>';
    return new Response(request.method === "HEAD" ? null : html, { headers: { ...privateHeaders, "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" } });
  }
  async function proxyOrderHistory(request, env) {
    const url = new URL(request.url), action = url.pathname.split("/").filter(Boolean).at(-1);
    const methods = { request: "POST", redeem: "POST", logout: "POST", list: "GET" };
    if (!methods[action] || request.method !== methods[action]) return Response.json({ error: "Method not allowed." }, { status: 405, headers: privateHeaders });
    if (request.method === "POST" && (request.headers.get("origin") !== url.origin || !/^application\/json(?:;|$)/i.test(request.headers.get("content-type") || ""))) return Response.json({ error: "Use this website to access order history." }, { status: 403, headers: privateHeaders });
    if (!env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return Response.json({ error: "Order history is temporarily unavailable." }, { status: 503, headers: privateHeaders });
    const limits = await Promise.all([
      env.CONTACT_ACTOR_RATE.limit({ key: "order-history:" + (request.headers.get("cf-connecting-ip") || "unknown") }),
      env.CONTACT_SITE_RATE.limit({ key: "order-history:" + siteId })
    ]);
    if (limits.some(limit => !limit.success)) return Response.json({ error: "Please wait a moment and try again." }, { status: 429, headers: privateHeaders });
    let body = null;
    if (request.method === "POST") {
      const reader = request.body?.getReader(), chunks = []; let size = 0;
      if (!reader) return Response.json({ error: "Missing request." }, { status: 400, headers: privateHeaders });
      try {
        while (true) {
          const { done, value } = await reader.read(); if (done) break;
          size += value.byteLength; if (size > 4096) { await reader.cancel(); return Response.json({ error: "Request is too large." }, { status: 413, headers: privateHeaders }); }
          chunks.push(value);
        }
        const bytes = new Uint8Array(size); let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        const parsed = JSON.parse(new TextDecoder().decode(bytes));
        body = { siteId, siteOrigin: url.origin, email: parsed.email, token: parsed.token };
      } catch { return Response.json({ error: "Invalid request." }, { status: 400, headers: privateHeaders }); }
    }
    const destination = new URL("/api/order-history/" + action, platformOrigin);
    destination.searchParams.set("siteId", siteId); destination.searchParams.set("siteOrigin", url.origin);
    for (const key of ["cursor", "limit"]) if (url.searchParams.has(key)) destination.searchParams.set(key, url.searchParams.get(key));
    const cookie = (request.headers.get("cookie") || "").split(";").map(part => part.trim()).find(part => /^__Host-ww-order-session=[a-f0-9]{64}$/.test(part));
    try {
      const upstream = await fetch(destination, { method: request.method, redirect: "manual", headers: { accept: "application/json", "content-type": "application/json", origin: url.origin, ...(cookie ? { cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) });
      // Workers throw on the redirect mode "error" before anything is sent, so a redirect is not followed. It is refused here
      // instead, which keeps the cookie and body from travelling to a second address.
      if (upstream.type === "opaqueredirect" || (upstream.status >= 300 && upstream.status < 400)) { await upstream.body?.cancel().catch(() => {}); throw new Error("redirect"); }
      const headers = new Headers({ ...privateHeaders, "content-type": "application/json; charset=utf-8" });
      const session = upstream.headers.get("set-cookie");
      if (session && /^__Host-ww-order-session=(?:[a-f0-9]{64})?;/.test(session)) headers.set("set-cookie", session);
      return new Response(upstream.body, { status: upstream.status, headers });
    } catch { return Response.json({ error: "Order history is temporarily unavailable." }, { status: 503, headers: privateHeaders }); }
  }
  // The menu item lives in the Store drop-down (storeSubmenuMarkup); this only drops links once history is off.
  async function addOrderHistoryNavigation(response, env) {
    if (!response.ok || !String(response.headers.get("content-type") || "").includes("text/html") || typeof HTMLRewriter === "undefined") return response;
    if (enabled(await readCommerceSnapshot(env))) return response;
    return new HTMLRewriter().on("[data-ww-order-history-link]", { element(element) { element.remove(); } }).transform(response);
  }
  return { serveOrderHistoryPage, proxyOrderHistory, addOrderHistoryNavigation };
})({ readCommerceSnapshot, escapeStoreHtml, siteId: CONTACT_SITE_ID, siteName: STORE_SITE_NAME, platformOrigin: COMMERCE_PLATFORM_ORIGIN });
const { serveShippingPlanPage, proxyShippingPlan, shippingPlanSession } = (function createShippingPlanRuntime({ readCommerceSnapshot, commercePage, siteId, platformOrigin }) {
  const privateHeaders = { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow", "x-content-type-options": "nosniff" };
  const PAGE_POLICY = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; img-src 'self' data: https:; connect-src 'self' https://*.supabase.co; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
  const enabled = snapshot => snapshot?.enabled && snapshot.shippingPlans?.enabled === true;
  const sessionPattern = /^__Host-ww-ship-session=([a-f0-9]{64})$/;
  // Checkout passes the plan session along so a member's order ships with their plan instead of paying shipping now.
  function shippingPlanSession(request) {
    const part = (request.headers.get("cookie") || "").split(";").map(entry => entry.trim()).find(entry => sessionPattern.test(entry));
    return part ? sessionPattern.exec(part)[1] : "";
  }
  async function serveShippingPlanPage(request, env) {
    if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405, headers: privateHeaders });
    if (!enabled(await readCommerceSnapshot(env))) return new Response("Not found", { status: 404, headers: privateHeaders });
    const original = await env.ASSETS.fetch(new Request(new URL("/shipping-plan/index.html", request.url)));
    if (original.ok) return new Response("The existing shipping-plan page needs a route review before shipping plans can be offered.", { status: 409, headers: privateHeaders });
    // The website's own page, as the cart is: its header, footer, letters and colours around the plan.
    const main = '<link rel="stylesheet" href="/shipping-plan.css"><section class="ww-ship" data-ww-shipping-plan><h1>Shipping plan</h1><p role="status">Loading…</p>'
      + '<noscript>Turn on JavaScript to open your shipping plan.</noscript></section><script src="/shipping-plan.js" defer></script>';
    const page = await commercePage("Shipping plan", main, env, new URL(request.url));
    // An emailed link's key is in this page's address, and a customer's orders are on it, so none of the scripts a website may
    // carry from elsewhere (its statistics, its ads) runs here. Its pictures, letters and styles do.
    const headers = new Headers(page.headers);
    for (const [name, value] of Object.entries({ ...privateHeaders, "content-security-policy": PAGE_POLICY })) headers.set(name, value);
    if (request.method === "HEAD") page.body?.cancel().catch(() => {});
    return new Response(request.method === "HEAD" ? null : page.body, { status: page.status, headers });
  }
  async function proxyShippingPlan(request, env) {
    const url = new URL(request.url), action = url.pathname.split("/").filter(Boolean).at(-1);
    const methods = { status: "GET", link: "POST", request: "POST", redeem: "POST", accept: "POST", card: "POST", logout: "POST" };
    if (!methods[action] || request.method !== methods[action]) return Response.json({ error: "Method not allowed." }, { status: 405, headers: privateHeaders });
    if (request.method === "POST" && (request.headers.get("origin") !== url.origin || !/^application\/json(?:;|$)/i.test(request.headers.get("content-type") || ""))) return Response.json({ error: "Use this website to open your shipping plan." }, { status: 403, headers: privateHeaders });
    if (!env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return Response.json({ error: "Shipping plans are temporarily unavailable." }, { status: 503, headers: privateHeaders });
    const limits = await Promise.all([
      env.CONTACT_ACTOR_RATE.limit({ key: "shipping-plan:" + (request.headers.get("cf-connecting-ip") || "unknown") }),
      env.CONTACT_SITE_RATE.limit({ key: "shipping-plan:" + siteId })
    ]);
    if (limits.some(limit => !limit.success)) return Response.json({ error: "Please wait a moment and try again." }, { status: 429, headers: privateHeaders });
    let body = null;
    if (request.method === "POST") {
      const reader = request.body?.getReader(), chunks = []; let size = 0;
      if (!reader) return Response.json({ error: "Missing request." }, { status: 400, headers: privateHeaders });
      try {
        while (true) {
          const { done, value } = await reader.read(); if (done) break;
          size += value.byteLength; if (size > 4096) { await reader.cancel(); return Response.json({ error: "Request is too large." }, { status: 413, headers: privateHeaders }); }
          chunks.push(value);
        }
        const bytes = new Uint8Array(size); let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        const parsed = JSON.parse(new TextDecoder().decode(bytes));
        body = { siteId, siteOrigin: url.origin, email: parsed.email, token: parsed.token, planId: parsed.planId, agree: parsed.agree === true, cadence: parsed.cadence };
      } catch { return Response.json({ error: "Invalid request." }, { status: 400, headers: privateHeaders }); }
    }
    const destination = new URL("/api/shipping-plan/" + action, platformOrigin);
    destination.searchParams.set("siteId", siteId); destination.searchParams.set("siteOrigin", url.origin);
    if (action === "status" && /^cs_[A-Za-z0-9_]{1,200}$/.test(url.searchParams.get("setup") || "")) destination.searchParams.set("setup", url.searchParams.get("setup"));
    const session = shippingPlanSession(request), account = request.headers.get("authorization");
    try {
      const upstream = await fetch(destination, { method: request.method, redirect: "manual", headers: { accept: "application/json", "content-type": "application/json", origin: url.origin, ...(session ? { cookie: "__Host-ww-ship-session=" + session } : {}), ...(account ? { authorization: account } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) });
      // Workers throw on the redirect mode "error" before anything is sent, so a redirect is not followed. It is refused here
      // instead, which keeps the cookie and body from travelling to a second address.
      if (upstream.type === "opaqueredirect" || (upstream.status >= 300 && upstream.status < 400)) { await upstream.body?.cancel().catch(() => {}); throw new Error("redirect"); }
      const headers = new Headers({ ...privateHeaders, "content-type": "application/json; charset=utf-8" });
      const cookie = upstream.headers.get("set-cookie");
      if (cookie && /^__Host-ww-ship-session=(?:[a-f0-9]{64})?;/.test(cookie)) headers.set("set-cookie", cookie);
      return new Response(upstream.body, { status: upstream.status, headers });
    } catch { return Response.json({ error: "Shipping plans are temporarily unavailable." }, { status: 503, headers: privateHeaders }); }
  }
  return { serveShippingPlanPage, proxyShippingPlan, shippingPlanSession };
})({ readCommerceSnapshot, commercePage, siteId: CONTACT_SITE_ID, platformOrigin: COMMERCE_PLATFORM_ORIGIN });
const { serveReviewPage, proxyReview } = (function createReviewRuntime({ escapeStoreHtml, siteId, siteName, platformOrigin, formCheck }) {
  // no-transform: Cloudflare adds nothing to these answers either (its analytics beacon, which the page's policy refuses).
  const privateHeaders = { "cache-control": "no-store, no-transform", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow", "x-content-type-options": "nosniff" };
  // Product pictures may be the website's own or at the address the shop's products were brought from.
  const policy = (scripts, frames, connects) => "default-src 'none'; script-src 'self'" + scripts + "; style-src 'self'; font-src 'self' data:; img-src 'self' https: data:; connect-src 'self'" + connects
    + (frames ? "; frame-src" + frames : "") + "; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
  // A page opened from an emailed link carries that link's key: nothing but the website's own files runs on it.
  const linkPolicy = policy("", "", "");
  // A form anyone can open carries no key, and its bot check needs the checker's own script and frame (Google's
  // reCAPTCHA or Cloudflare's Turnstile, whichever this website's forms use).
  const formPolicy = policy(" https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://challenges.cloudflare.com",
    " https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/ https://challenges.cloudflare.com", " https://www.google.com/recaptcha/");
  const TITLES = { write: "Write a review", ask: "Ask a question", link: "Review your order" };
  async function serveReviewPage(request) {
    if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405, headers: privateHeaders });
    const asked = new URL(request.url).searchParams;
    const view = asked.has("product") ? "write" : asked.has("ask") ? "ask" : "link";
    const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + TITLES[view] + ' | ' + escapeStoreHtml(siteName)
      + '</title><meta name="robots" content="noindex,nofollow"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/order-review.css"><script src="/order-review.js" defer></script></head><body class="ww-review-page"><header class="ww-review-header"><a href="/">'
      + escapeStoreHtml(siteName) + '</a><a href="/shop/">Store</a></header><main class="ww-review" data-ww-review data-ww-review-forms="1"><h1>' + TITLES[view] + '</h1><p role="status">Loading...</p><noscript>JavaScript is required to write a review.</noscript></main></body></html>';
    return new Response(request.method === "HEAD" ? null : html, { headers: { ...privateHeaders, "content-type": "text/html; charset=utf-8", "content-security-policy": view === "link" ? linkPolicy : formPolicy } });
  }
  const refuse = (error, status) => Response.json({ error }, { status, headers: privateHeaders });
  const text = (value, most) => typeof value === "string" ? value.slice(0, most) : "";
  // The whole body, or null once it is past the most this call may carry.
  async function readBytes(request, most) {
    const reader = request.body?.getReader(), chunks = []; let size = 0;
    if (!reader) return new Uint8Array(0);
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength; if (size > most) { await reader.cancel().catch(() => {}); return null; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes;
  }
  const limited = async (request, env, key) => (await Promise.all([
    env.CONTACT_ACTOR_RATE.limit({ key: key + ":" + (request.headers.get("cf-connecting-ip") || "unknown") }),
    env.CONTACT_SITE_RATE.limit({ key: key + ":" + siteId })
  ])).some(limit => !limit.success);
  // The platform's answer, never a redirect: a redirect is refused, not followed, so a link's token never travels to a
  // second address.
  async function platform(path, init) {
    const upstream = await fetch(platformOrigin + path, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000), ...init,
      headers: { accept: "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0", ...init.headers } });
    if (upstream.type === "opaqueredirect" || (upstream.status >= 300 && upstream.status < 400)) { await upstream.body?.cancel().catch(() => {}); throw new Error("redirect"); }
    return upstream;
  }
  const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"], PHOTO_BYTES = 8 * 1024 * 1024;
  // The calls with an emailed link's token, and the calls of the form anyone can open.
  const LINK_ACTIONS = ["load", "save", "stop", "pending", "confirm"], FORM_ACTIONS = ["product", "submit", "ask"];
  async function proxyReview(request, env) {
    const url = new URL(request.url), action = url.pathname.split("/").filter(Boolean).at(-1);
    if (![...LINK_ACTIONS, ...FORM_ACTIONS, "photo"].includes(action) || request.method !== "POST") return refuse("Method not allowed.", 405);
    const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    // From this website's own page only, as JSON (or a photo as its own type), which a form on another site can't send.
    if (request.headers.get("origin") !== url.origin || (action === "photo" ? !PHOTO_TYPES.includes(type) : type !== "application/json")) return refuse("Use this website to write your review.", 403);
    if (!env.CONTACT_ACTOR_RATE || !env.CONTACT_SITE_RATE) return refuse("Reviews can't be written just now.", 503);
    if (await limited(request, env, action === "photo" ? "order-review-photo" : "order-review")) return refuse("Please wait a moment and try again.", 429);
    const unavailable = () => refuse("Reviews can't be written just now. Please try again in a minute.", 503);

    // A buyer's photo for their review: the bytes themselves, with the link's token beside them.
    if (action === "photo") {
      if (Number(request.headers.get("content-length") || 0) > PHOTO_BYTES) return refuse("A photo can be up to 8 MB.", 413);
      const bytes = await readBytes(request, PHOTO_BYTES).catch(() => null);
      if (!bytes) return refuse("A photo can be up to 8 MB.", 413);
      if (!bytes.byteLength) return refuse("Choose a photo.", 400);
      try {
        const upstream = await platform("/api/site-review-photo", { body: bytes, signal: AbortSignal.timeout(45000), headers: { "content-type": type, "x-ww-site": siteId,
          "x-ww-review-token": text(request.headers.get("x-review-token"), 64), "x-ww-review-product": text(request.headers.get("x-review-product"), 2000) } });
        return new Response(upstream.body, { status: upstream.status, headers: { ...privateHeaders, "content-type": "application/json; charset=utf-8" } });
      } catch { return unavailable(); }
    }

    let parsed;
    try {
      const bytes = await readBytes(request, 65536);
      if (!bytes) return refuse("Your review is too long.", 413);
      if (!bytes.byteLength) return refuse("Missing request.", 400);
      parsed = JSON.parse(new TextDecoder().decode(bytes));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    } catch { return refuse("Invalid request.", 400); }
    // Only what each form sends; the website's own id, never one the page names.
    const body = { siteId, action };
    if (LINK_ACTIONS.includes(action)) {
      body.token = String(parsed.token || "").slice(0, 64);
      if (action === "save") { body.reviews = parsed.reviews; body.name = parsed.name; }
    } else {
      body.product = text(parsed.product, 2000);
      if (action !== "product") {
        // A field people never see: something that fills it in is answered as if its review had been taken.
        if (String(parsed.website || "").trim()) return Response.json({ sent: true }, { headers: privateHeaders });
        // The website's own form check (scripts/form-check-rewriter.js), as its contact form and checkout are held to.
        const check = formCheck ? await formCheck.verify(formCheck.take(parsed), env, request, action === "ask" ? "question" : "review") : null;
        if (check?.status) return refuse(check.message, check.status);
        body.name = text(parsed.name, 200); body.email = text(parsed.email, 320);
        if (action === "ask") body.question = text(parsed.question, 4000);
        else { body.rating = parsed.rating; body.title = text(parsed.title, 600); body.body = text(parsed.body, 20000); }
      }
    }
    try {
      const upstream = await platform("/api/site-review", { body: JSON.stringify(body), headers: { "content-type": "application/json" } });
      if (action === "product" && upstream.ok) {
        // The form is told which check this website's forms use, so it can ask for a token before it sends.
        const answer = await upstream.json();
        const settings = formCheck ? formCheck.settings(env) : null;
        return Response.json({ ...answer, check: settings && !settings.incomplete ? { provider: settings.provider, kind: settings.kind, key: settings.siteKey } : null }, { headers: privateHeaders });
      }
      return new Response(upstream.body, { status: upstream.status, headers: { ...privateHeaders, "content-type": "application/json; charset=utf-8" } });
    } catch { return unavailable(); }
  }
  return { serveReviewPage, proxyReview };
})({ escapeStoreHtml, siteId: CONTACT_SITE_ID, siteName: STORE_SITE_NAME, platformOrigin: COMMERCE_PLATFORM_ORIGIN,
  formCheck: typeof verifyFormCheck === "function" && typeof formCheckSettings === "function" && typeof takeFormCheckToken === "function" ? { settings: formCheckSettings, verify: verifyFormCheck, take: takeFormCheckToken } : null });
const { routeRsvp } = (function createRsvpRuntime({ siteId, siteName, platformOrigin, version = 1, assetsFromPlatform = false }) {
  const files = ["ww-rsvp.js", "ww-rsvp.css", "ww-rsvp-card.js", "ww-rsvp-card.css"];
  const privateHeaders = { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow", "x-content-type-options": "nosniff" };
  // The card's pictures may be the website's own or anywhere on https; its type and everything else come from the
  // website itself.
  const pagePolicy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...privateHeaders, "content-type": "application/json; charset=utf-8" } });

  // What a link to this page shows where it is pasted (a text, a chat): the preview is read without running the page, and
  // the household's code is after #, so ?invite names the invitation and the platform says what to show of it. Nothing is
  // added for any other address, or when the platform doesn't answer.
  async function previewTags(request) {
    const key = new URL(request.url).searchParams.get("invite") || "";
    if (request.method !== "GET" || !/^[0-9a-f]{8}$/.test(key)) return "";
    try {
      const upstream = await fetch(platformOrigin + "/api/site-rsvp-preview?siteId=" + encodeURIComponent(siteId) + "&invite=" + key, { redirect: "manual", signal: AbortSignal.timeout(8000) });
      if (!upstream.ok) { await upstream.body?.cancel().catch(() => {}); return ""; }
      const said = await upstream.json();
      const meta = (name, value) => (value ? '<meta property="' + name + '" content="' + escape(value) + '">' : "");
      if (!said.title) return "";
      return meta("og:type", "website") + meta("og:title", said.title) + meta("og:description", said.description) + meta("og:image", said.image)
        + meta("og:image:width", said.image && said.width) + meta("og:image:height", said.image && said.height)
        + (said.image ? '<meta name="twitter:card" content="summary_large_image">' : "");
    } catch { return ""; }
  }

  async function servePage(request) {
    if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405, headers: { ...privateHeaders, allow: "GET, HEAD" } });
    const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
      + '<title>Invitation' + (siteName ? ' | ' + escape(siteName) : '') + '</title><meta name="robots" content="noindex,nofollow"><meta name="color-scheme" content="light">'
      + await previewTags(request)
      + '<link rel="stylesheet" href="/ww-rsvp-card.css"><link rel="stylesheet" href="/ww-rsvp.css"><script type="module" src="/ww-rsvp.js"></script></head>'
      + '<body class="wwr-body"><main class="wwr" data-ww-rsvp data-site-name="' + escape(siteName) + '"><p class="wwr-loading" role="status">Opening your invitation…</p>'
      + '<noscript><p class="wwr-loading">Please turn on JavaScript to open your invitation.</p></noscript></main></body></html>';
    return new Response(request.method === "HEAD" ? null : html, { headers: { ...privateHeaders, "content-type": "text/html; charset=utf-8", "content-security-policy": pagePolicy, "x-ww-rsvp": String(version) } });
  }

  // A website hosted as written has none of the page's files: they come from the platform, as they are there.
  async function serveFile(request, name) {
    if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
    try {
      const upstream = await fetch(platformOrigin + "/" + name, { redirect: "manual", signal: AbortSignal.timeout(10000) });
      if (!upstream.ok) { await upstream.body?.cancel().catch(() => {}); return new Response("Not found", { status: 404 }); }
      return new Response(request.method === "HEAD" ? null : upstream.body, { headers: {
        "content-type": name.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8",
        "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } });
    } catch { return new Response("Unavailable", { status: 503, headers: { "retry-after": "30" } }); }
  }

  // The card's type: one font file, kept by the platform (/api/site-rsvp-fonts/), passed on as it is.
  async function serveFont(request, path) {
    if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
    try {
      const upstream = await fetch(platformOrigin + "/api/site-rsvp-fonts/" + path, { redirect: "manual", signal: AbortSignal.timeout(20000) });
      if (!upstream.ok) { await upstream.body?.cancel().catch(() => {}); return new Response("Not found", { status: upstream.status === 404 ? 404 : 503, headers: { "cache-control": "no-store" } }); }
      return new Response(request.method === "HEAD" ? null : upstream.body, { headers: {
        "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
    } catch { return new Response("Unavailable", { status: 503, headers: { "retry-after": "30", "cache-control": "no-store" } }); }
  }

  async function proxy(request, env) {
    const url = new URL(request.url), action = url.pathname.split("/").filter(Boolean).at(-1);
    if (!["load", "save"].includes(action) || request.method !== "POST") return reply({ error: "Method not allowed." }, 405);
    if (request.headers.get("origin") !== url.origin || !/^application\/json(?:;|$)/i.test(request.headers.get("content-type") || "")) return reply({ error: "Use the invitation's own page to reply." }, 403);
    // A built website counts its visitors' calls (its contact form's limits); one hosted as written leaves it to the platform.
    if (env?.CONTACT_ACTOR_RATE && env?.CONTACT_SITE_RATE) {
      const limits = await Promise.all([
        env.CONTACT_ACTOR_RATE.limit({ key: "rsvp:" + (request.headers.get("cf-connecting-ip") || "unknown") }),
        env.CONTACT_SITE_RATE.limit({ key: "rsvp:" + siteId })
      ]);
      if (limits.some((limit) => !limit.success)) return reply({ error: "Please wait a moment and try again." }, 429);
    }
    let body;
    const reader = request.body?.getReader(), chunks = []; let size = 0;
    if (!reader) return reply({ error: "Missing request." }, 400);
    try {
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.byteLength; if (size > 65536) { await reader.cancel(); return reply({ error: "Your reply is too long." }, 413); }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      const parsed = JSON.parse(new TextDecoder().decode(bytes));
      // Only what the page sends, and this website's own id, never one the page names.
      body = { siteId, action, code: String(parsed.code || "").slice(0, 32), ...(action === "save" ? { reply: parsed.reply, ...(typeof parsed.version === "string" ? { version: parsed.version.slice(0, 40) } : {}) } : {}) };
    } catch { return reply({ error: "Invalid request." }, 400); }
    // Where the visit started (public/lead-source-site.js), as the website checked it; the platform checks it again.
    const source = action === "save" ? request.headers.get("x-ww-source") || "" : "";
    const cameFrom = source.length <= 6000 && /^[A-Za-z0-9%._~!*'()-]+$/.test(source) ? { "x-ww-source": source } : {};
    try {
      const upstream = await fetch(platformOrigin + "/api/site-rsvp", { method: "POST", redirect: "manual", headers: { accept: "application/json", "content-type": "application/json", "user-agent": "WheelerWebsites-Generated-Site/1.0", ...cameFrom }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
      // A redirect is refused, not followed, so the code never travels to a second address.
      if (upstream.type === "opaqueredirect" || (upstream.status >= 300 && upstream.status < 400)) { await upstream.body?.cancel().catch(() => {}); throw new Error("redirect"); }
      return new Response(upstream.body, { status: upstream.status, headers: { ...privateHeaders, "content-type": "application/json; charset=utf-8" } });
    } catch { return reply({ error: "Replies can't be sent just now. Please try again in a minute." }, 503); }
  }

  // The page, its calls, the card's type, and (hosted as written) its files; anything else is not this runtime's.
  // ownPage answers the website's own file at the address, if it has one (a built website's ASSETS), and it wins unless
  // the link is an invitation's.
  async function routeRsvp(request, env, { ownPage } = {}) {
    const url = new URL(request.url), pathname = url.pathname;
    if (pathname === "/rsvp" || pathname === "/rsvp/") {
      if (ownPage && !url.searchParams.has("invite") && ["GET", "HEAD"].includes(request.method)) {
        const own = await Promise.resolve().then(() => ownPage(request)).catch(() => null);
        if (own && own.status < 400) return own;
        await own?.body?.cancel().catch(() => {});
      }
      return servePage(request);
    }
    if (pathname.startsWith("/api/rsvp/")) return proxy(request, env);
    const font = /^\/ww-rsvp-fonts\/([a-z0-9-]{1,60}\/[1-9]00-(?:latin|latin-ext)\.woff2)$/.exec(pathname);
    if (font) return serveFont(request, font[1]);
    if (assetsFromPlatform && files.includes(pathname.slice(1))) return serveFile(request, pathname.slice(1));
    return null;
  }
  return { routeRsvp };
})({ siteId: CONTACT_SITE_ID, siteName: STORE_SITE_NAME, platformOrigin: COMMERCE_PLATFORM_ORIGIN, version: 4 });

// The website's icon (docs/site-icon.md): the picture the owner chose, or the website's initials on its own button
// colour, drawn here. Share the warm read with this request only. A different page or an older icon URL
// must see a new selection right away, including a reset back to initials.
const iconReads = new WeakMap();
let lastSiteIcon = null;
async function readSiteIconSettings(env) {
  try {
    const object = env.MEDIA ? await env.MEDIA.get("site-integrations/" + CONTACT_SITE_ID + "/icon.json") : null;
    const settings = object ? await object.json() : null;
    lastSiteIcon = settings;
    return { settings, failed: false };
  } catch {
    // Never remember a failed read as a reset. Retry on the next request.
    return { settings: lastSiteIcon, failed: true };
  }
}
function siteIconSettings(env, request) {
  if (!iconReads.has(request)) iconReads.set(request, readSiteIconSettings(env));
  return iconReads.get(request);
}
// The brand kit's picture for shared links (docs/brand-kit-plan.md): a page with no og:image of its own gets it. One the
// owner chose is also the home page's, and takes the place of any the build picked by itself (data-ww-auto,
// scripts/get-found/seo-complete.mjs).
let siteBrandCache = null;
async function siteBrandSettings(env) {
  if (siteBrandCache && Date.now() - siteBrandCache.at < 60000) return siteBrandCache.value;
  let value = null;
  try {
    const object = env.MEDIA ? await env.MEDIA.get("site-integrations/" + CONTACT_SITE_ID + "/brand.json") : null;
    value = object ? await object.json() : null;
  } catch { value = null; }
  siteBrandCache = { at: Date.now(), value };
  return value;
}
// Whether the website takes email signups (site-integrations/<site>/signups.json, which the platform publishes as the
// owner turns them on or off), read at most once a minute: the cart offers its "email me news" box only then.
let siteSignupsCache = null;
async function siteSignupsSettings(env) {
  if (siteSignupsCache && Date.now() - siteSignupsCache.at < 60000) return siteSignupsCache.value;
  let value = null;
  try {
    const object = env.MEDIA ? await env.MEDIA.get("site-integrations/" + CONTACT_SITE_ID + "/signups.json") : null;
    value = object ? await object.json() : null;
  } catch { value = null; }
  siteSignupsCache = { at: Date.now(), value };
  return value;
}
function siteSharePath(brand) {
  const path = String((brand && brand.share && brand.share.mediaPath) || "").replace(/^[/]+/, "");
  return /^[A-Za-z0-9][A-Za-z0-9/_. -]{0,300}[.](?:png|jpe?g|webp|gif|avif)$/i.test(path) && path.indexOf("..") < 0 ? path : "";
}
function siteIconInitials(name) {
  const words = String(name || "").replace(/[^\p{L}\p{N}\s&-]/gu, " ").split(/[\s&-]+/).filter(Boolean);
  const meaningful = words.filter((word) => !/^(?:the|a|an|of|and|de|la|le|el)$/i.test(word));
  const use = meaningful.length ? meaningful : words;
  if (!use.length) return "W";
  if (use.length === 1) return use[0].slice(0, use[0].length > 4 ? 2 : 1).toUpperCase();
  return (use[0][0] + use[1][0]).toUpperCase();
}
function siteIconSvg(settings) {
  const colour = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(String(value || "")) ? value : fallback);
  const initials = String((settings && settings.initials) || siteIconInitials(CONTACT_SITE_LABEL)).replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2) || "W";
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="' + colour(settings && settings.background, "#1f2933") + '"/>'
    + '<text x="32" y="32" dy=".35em" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-weight="700" font-size="' + (initials.length > 1 ? 28 : 36) + '" fill="'
    + colour(settings && settings.color, "#ffffff") + '">' + initials + '</text></svg>';
}
// The icon picture: in the shared bucket, or, for a website that keeps its photos in a bucket of its own (bound as PHOTOS,
// every name starting photos/), there.
async function siteIconObject(env, mediaPath) {
  const relative = String(mediaPath).replace(/^\/+/, "");
  const shared = env.MEDIA ? await env.MEDIA.get(MEDIA_PREFIX + relative) : null;
  if (shared) return shared;
  return env.PHOTOS && relative.indexOf("photos/") === 0 && relative.indexOf("..") < 0 ? env.PHOTOS.get(relative) : null;
}
function siteIconVersion(settings) {
  // New URL for existing selections too: older workers cached initials under a picture's URL.
  return settings && settings.updatedAt ? "2-" + settings.updatedAt : "1";
}
function iconUnavailable() {
  return new Response(null, { status: 503, headers: { "cache-control": "no-store", "retry-after": "5" } });
}
async function serveSiteIcon(env, size, url, { settings, failed }) {
  if (!settings?.mediaPath) {
    if (failed) return iconUnavailable();
    return new Response(siteIconSvg(settings), { headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "no-store" } });
  }
  // Revalidate aliases and old versions. Only cache a picture under its own version.
  const cache = failed ? "no-store" : url.searchParams.get("v") === siteIconVersion(settings) ? "public, max-age=3600" : "no-cache";
  try {
    let object = await siteIconObject(env, settings.mediaPath);
    if (!object) return iconUnavailable();
    if (env.IMAGES) {
      try {
        const result = await env.IMAGES.input(object.body).transform({ width: size, height: size, fit: "cover" }).output({ format: "image/png" });
        const response = result.response();
        if (!response.ok) throw new Error("Icon resizing failed");
        response.headers.set("cache-control", cache);
        return response;
      } catch {
        object = await siteIconObject(env, settings.mediaPath);
        if (!object) return iconUnavailable();
      }
    }
    const headers = new Headers({ "cache-control": cache });
    if (object.httpMetadata?.contentType) headers.set("content-type", object.httpMetadata.contentType);
    return new Response(object.body, { headers });
  } catch { return iconUnavailable(); }
}
// Browsers also probe these names directly, even when the page supplies a link.
function iconRequestSize(url) {
  if (url.pathname === "/_ww/icon") return Math.min(512, Math.max(16, parseInt(url.searchParams.get("size"), 10) || 64));
  const match = /^\/(favicon|apple-touch-icon)(?:-(\d+)(?:x\d+)?)?(?:-precomposed)?\.(?:ico|png|svg)$/i.exec(url.pathname);
  return match ? Math.min(512, Math.max(16, Number(match[2]) || (match[1].toLowerCase() === "favicon" ? 48 : 180))) : 0;
}
// A local web app manifest can supply a third icon to a phone. Keep the app identity, shortcuts,
// start URL and other settings. Never fetch a manifest from a URL supplied by a page.
function iconManifestPath(path) {
  return /(?:\.webmanifest|\/manifest\.json)$/i.test(path);
}
async function withManifestIcon(response, version) {
  if (Number(response.headers.get("content-length")) > 256000) return response;
  const app = await response.clone().json().catch(() => null);
  if (!Array.isArray(app?.icons) || !(app.name || app.short_name || app.start_url)) return response;
  app.icons = [192, 512].map(size => ({ src: "/_ww/icon?size=" + size + "&v=" + version, sizes: size + "x" + size }));
  const headers = new Headers(response.headers);
  for (const name of ["content-length", "content-encoding", "etag", "last-modified", "content-md5"]) headers.delete(name);
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(app), { headers });
}
function withSiteIcon(handler) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const size = iconRequestSize(url);
      if (size && (request.method === "GET" || request.method === "HEAD")) {
        const read = await siteIconSettings(env, request);
        if (url.pathname === "/_ww/icon" || read.failed || read.settings?.mediaPath || read.settings?.useDefault) {
          return serveSiteIcon(env, size, url, read);
        }
      }
      const response = await handler.fetch(request, env, ctx);
      if (request.method !== "GET" || response.status !== 200) return response;
      const type = String(response.headers.get("content-type") || "").toLowerCase();
      const manifest = !url.pathname.startsWith("/api/") && iconManifestPath(url.pathname) && (type.includes("application/manifest+json") || type.includes("application/json"));
      if (!manifest && (typeof HTMLRewriter === "undefined" || !type.includes("text/html"))) return response;
      const { settings, failed } = await siteIconSettings(env, request);
      const chosen = Boolean(settings?.mediaPath || settings?.useDefault);
      const version = encodeURIComponent(siteIconVersion(settings));
      if (manifest) return chosen ? withManifestIcon(response, version) : response;
      const brand = await siteBrandSettings(env);
      const share = siteSharePath(brand);
      const ownerShare = Boolean(share) && brand.share.source === "owner";
      const shareUrl = share ? url.origin + "/images/" + share.split("/").map(encodeURIComponent).join("/") + "?w=1200" : "";
      let hasIcon = false;
      let hasShare = false;
      return new HTMLRewriter()
        .on("link[rel]", { element(element) {
          if (chosen && element.getAttribute("rel")?.toLowerCase() === "manifest") {
            const href = element.getAttribute("href");
            if (href && !href.includes("?") && !href.includes("#") && iconManifestPath(href)) {
              try {
                if (new URL(href, url).origin === url.origin) element.setAttribute("href", href + "?ww-icon=" + version);
              } catch { /* Leave invalid addresses alone. */ }
            }
          }
          if (!/(?:^|\s)(?:icon|apple-touch-icon(?:-precomposed)?|mask-icon)(?:\s|$)/i.test(element.getAttribute("rel") || "")) return;
          if (chosen) element.remove(); else hasIcon = true;
        } })
        .on("meta[name]", { element(element) {
          if (chosen && /^msapplication-TileImage$/i.test(element.getAttribute("name") || "")) {
            element.setAttribute("content", "/_ww/icon?size=144&v=" + version);
          }
        } })
        .on('meta[property="og:image"], meta[name="twitter:image"]', { element(element) {
          if (ownerShare && (url.pathname === "/" || element.getAttribute("data-ww-auto") !== null)) element.setAttribute("content", shareUrl);
          if (String(element.getAttribute("content") || "").trim()) hasShare = true;
        } })
        .on("head", { element(element) {
          element.onEndTag((end) => {
            if (chosen) end.before('<link rel="icon" href="/_ww/icon?v=' + version + '"><link rel="apple-touch-icon" href="/_ww/icon?size=180&v=' + version + '">', { html: true });
            else if (!hasIcon && !failed) end.before('<link rel="icon" href="/_ww/icon?v=' + version + '">', { html: true });
            if (shareUrl && !hasShare) end.before('<meta property="og:image" content="' + shareUrl.replace(/"/g, "&quot;") + '"><meta name="twitter:image" content="' + shareUrl.replace(/"/g, "&quot;") + '">', { html: true });
          });
        } })
        .transform(response);
    }
  };
}

const siteRequestHandler = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // This site's own server code (src/site-routes.js) answers first; everything it passes on is the platform's.
    const own = await siteRoutes(request, env, ctx);
    if (own) return own;
    // The website's own API (src/site-api.js) answers under its prefix, apart from this server, and nothing else does.
    if (url.pathname.startsWith(SITE_API_PREFIX)) return siteApiResponse(request, env, ctx, { siteId: CONTACT_SITE_ID, source: SITE_API_SOURCE });
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/" + INDEXNOW_KEY + ".txt") {
      return new Response(request.method === "HEAD" ? null : INDEXNOW_KEY, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
    }
    if (url.pathname === "/_ww/security/capabilities" && request.method === "GET") {
      return Response.json({
        siteId: CONTACT_SITE_ID,
        turnstile: true,
        ...formCheckCapabilities(env),
        contactForm: CONTACT_CONFIGURED,
        formDelivery: 1,
        // Copied forms ask for no card or bank details and /api/contact keeps none (scripts/contact-form-lib.mjs).
        paymentDetailsGuard: 1,
        // A message form may carry a "Sign up for news and updates" tick (withNewsTick, handleContact).
        formNews: 1,
        platformDelivery: Boolean(env.WW_FORM_DELIVERY_TOKEN),
        // A short key of the token, so the platform can tell a stale one and replace it; it reveals nothing usable.
        ...(env.WW_FORM_DELIVERY_TOKEN ? { platformDeliveryKey: await formTokenKey(env.WW_FORM_DELIVERY_TOKEN) } : {}),
        turnstileEnabled: formCheckCapabilities(env).formCheckProvider === "turnstile",
        siteApi: SITE_API_PREFIX,
        // The invitation page (/rsvp/) and its replies, at this version (scripts/invitations/rsvp-runtime.mjs).
        rsvp: 4
      }, {
        headers: { "cache-control": "no-store" }
      });
    }
    if (url.pathname === "/api/contact") return handleContact(request, env, ctx);
    if (url.pathname === "/api/instagram-feed" && request.method === "GET") return serveInstagramFeed(env);
    if (url.pathname === "/api/facebook-feed" && request.method === "GET") return serveFacebookFeed(env);
    if (url.pathname === "/api/events" && request.method === "GET") return serveEventSnapshot(request, env, false);
    if (url.pathname === "/events.ics" && request.method === "GET") return serveEventSnapshot(request, env, true);
    if (url.pathname === "/api/updates" && request.method === "GET") return serveUpdateSnapshot(request, env);
    if (url.pathname === "/api/subscribe") return handleSubscriberCapture(request, env);
    if (url.pathname === "/api/join") return handleSignupJoin(request, env);
    // A household's invitation (/rsvp/) and its replies (scripts/invitations/rsvp-runtime.mjs). A page of the website's
    // own at /rsvp/ wins unless the link is an invitation's.
    const invitation = await routeRsvp(request, env, { ownPage: () => env.ASSETS.fetch(request) });
    if (invitation) return invitation;
    if (url.pathname === "/api/store") {
      return request.method === "GET" ? serveCommerceSnapshot(request, env)
        : new Response("Method not allowed", { status: 405, headers: { allow: "GET" } });
    }
    if (url.pathname === "/api/checkout") return handleStoreCheckout(request, env, url);
    if (url.pathname === "/api/checkout-coupon") return handleStoreCheckoutCoupon(request, env);
    if (url.pathname === "/api/order-paid") return handleStoreOrderPaid(request, env);
    if (url.pathname === "/api/cart-saved") return handleStoreCartSaved(request, env);
    if (url.pathname === "/api/stock-alert") return handleStoreStockAlert(request, env);
    if (url.pathname === "/api/shipping-rates") return handleStoreShippingRates(request, env, url);
    if (url.pathname === "/api/checkout-shipping") return handleStoreCheckoutShipping(request, env, url);
    if (url.pathname.startsWith("/api/order-history/")) return proxyOrderHistory(request, env);
    if (["/orders", "/orders/", "/orders/access", "/orders/access/"].includes(url.pathname)) return serveOrderHistoryPage(request, env);
    if (url.pathname.startsWith("/api/shipping-plan/")) return proxyShippingPlan(request, env);
    if (["/shipping-plan", "/shipping-plan/", "/shipping-plan/access", "/shipping-plan/access/"].includes(url.pathname)) return serveShippingPlanPage(request, env);
    if (url.pathname.startsWith("/api/order-review/")) return proxyReview(request, env);
    if (["/order-review", "/order-review/"].includes(url.pathname)) return serveReviewPage(request);
    // The store's pages answer HEAD as they answer GET, without the body. A link check asks with HEAD, and Best Local
    // Pub's working Store page was reported as a link that leads nowhere (Nov 2026): HEAD went past these pages to the
    // website's files, which have no /shop/.
    const asAsked = async (answer) => {
      const response = await answer;
      if (request.method !== "HEAD" || !response) return response;
      response.body?.cancel().catch(() => {});
      return new Response(null, response);
    };
    if ((request.method === "GET" || request.method === "HEAD") && !url.pathname.startsWith("/images/")
      && !url.pathname.startsWith("/media/")) {
      const movedProduct = await oldProductAddress(env, url);
      if (movedProduct) return movedProduct;
      const collectionPage = await serveManagedShopCollection(request, env);
      if (collectionPage) return collectionPage;
      const productRoute = url.pathname.endsWith("/") ? url.pathname : url.pathname + "/";
      const dynamicProductRoute = storeProductRoute(productRoute);
      const commerceRoute = ["/shop", "/shop/", "/cart", "/cart/", "/checkout", "/checkout/",
        "/checkout/success", "/checkout/success/"].includes(url.pathname) || dynamicProductRoute;
      const policyRoute = url.pathname === "/policies" || url.pathname.startsWith("/policies/");
      const commerceSnapshot = commerceRoute || policyRoute ? await readCommerceSnapshot(env) : null;
      if (policyRoute && commerceSnapshot?.enabled) {
        const policyPage = await serveStorePolicy(request, env, url, commerceSnapshot);
        if (policyPage) return asAsked(policyPage);
      }
      if (commerceSnapshot?.enabled && (commerceSnapshot.hiddenProductPaths || []).includes(productRoute)) return asAsked(missingPage(request, env, url, new Response("Product not found", { status: 404 })));
      if (commerceRoute && commerceSnapshot?.enabled) {
        if (url.pathname === "/shop" || url.pathname === "/shop/") return asAsked(serveCommerceShop(env, url));
        if (url.pathname === "/cart" || url.pathname === "/cart/") return asAsked(serveCommerceCart(env, url));
        if (url.pathname === "/checkout" || url.pathname === "/checkout/") return asAsked(serveCommerceCheckout(env, url));
        if (url.pathname === "/checkout/success" || url.pathname === "/checkout/success/") return asAsked(serveCommerceSuccess(env, url));
        if (dynamicProductRoute) {
          const productPage = await serveCommerceProductPage(request, env, productRoute);
          if (productPage.status !== 404) return asAsked(productPage);
          if (!PENDING_COLLECTION_SOURCES[productRoute]) return asAsked(missingPage(request, env, url, productPage));
        }
      }
      const managedEvent = eventDetailRoutes(await readEventSnapshot(env), { ownPages: true })
        .find((entry) => entry.path === productRoute);
      if (managedEvent) {
        // A migrated route may have a verified source-backed page with booking,
        // RSVP or other details the managed event row does not represent yet.
        // Keep that page. Owner-created events have no asset: the content layer
        // draws their page (public/event-page-site.js); this plain one answers
        // only where it did not, and says so, so the layer never takes it for a
        // page of the website's own.
        const copiedPage = await env.ASSETS.fetch(request);
        if (!copiedPage.ok && managedEvent.event) return asAsked(serveManagedEventPage(env, url, managedEvent));
      }
      // Not imported yet: the source page, until this site replaces it on that domain.
      const pendingSource = !managedEvent && PENDING_COLLECTION_SOURCES[productRoute];
      if (pendingSource && new URL(pendingSource).host !== url.host) return Response.redirect(pendingSource, 302);
    }
    if (url.pathname.startsWith("/images/") || url.pathname.startsWith("/media/")) return serveStoredOrPage(request, env, ctx, url);
    if (url.pathname === "/favicon.ico" && FAVICON_MEDIA_PATH) {
      const icon = await env.ASSETS.fetch(request);
      if (icon.ok) return icon;
      return serveImage(request, env, ctx, new URL("/images/" + FAVICON_MEDIA_PATH, url.origin));
    }
    // The sitemap is written with relative <loc> values, which is invalid per
    // the sitemaps.org protocol — a <loc> must be an absolute URL. Rewrite them
    // on the fly using the request origin, so the same file works for the
    // *.workers.dev preview and any custom domain alike.
    // robots.txt exists to point a crawler at the sitemap, and the directive has
    // to be an absolute URL. The origin is only known per request - the same
    // site answers on *.workers.dev and on its custom domain - so it is added
    // here rather than baked into the file, exactly as the sitemap below is.
    if (url.pathname === "/robots.txt") {
      const robots = await env.ASSETS.fetch(new Request(new URL("/robots.txt", url.origin), request));
      if (robots.ok) {
        const body = await robots.text();
        const withSitemap = /^\s*sitemap\s*:/im.test(body)
          ? body
          : `${body.replace(/\s*$/, "")}\nSitemap: ${url.origin}/sitemap.xml\n`;
        return new Response(withSitemap, { headers: { "content-type": "text/plain; charset=utf-8" } });
      }
      return robots;
    }
    if (url.pathname === "/sitemap.xml") {
      const sitemap = await env.ASSETS.fetch(new Request(new URL("/sitemap.xml", url.origin), request));
      if (sitemap.ok) {
        let body = await sitemap.text();
        body = await addCommerceRoutesToSitemap(body, env, url.origin);
        // Every backslash here is doubled because this whole Worker is written
        // from a template literal: "/" in the template becomes "/" in the
        // generated file, which turned this regex into /<loc>(/ — an
        // unterminated group that failed the wrangler build.
        const rewritten = body.replace(/<loc>(\/[^<]*)<\/loc>/g, (_, path) => `<loc>${url.origin}${path}</loc>`);
        return new Response(rewritten, { headers: { "content-type": "application/xml; charset=utf-8" } });
      }
      return sitemap;
    }
    // The file store decodes an address, so /site%2Dmanifest.json is the same file and gets the same answer.
    if (isPageListAddress(url.pathname)) {
      return addCommerceRoutesToManifest(
        await env.ASSETS.fetch(new Request(new URL("/site-manifest.json", url.origin), request)), env
      );
    }
    // Try the path as sent and with a trailing slash, so both /about-us and
    // /about-us/ find the same redirect.
    const target = REDIRECTS[url.pathname] || REDIRECTS[url.pathname + "/"] || REDIRECTS[url.pathname.replace(/\/$/, "")];
    if (target && target !== url.pathname) {
      return Response.redirect(new URL(withAskedQuery(target, url.search), url.origin).toString(), 301);
    }
    // Canonical is declared here, not in the page, and as a header rather than
    // a <link>.
    //
    // The generator cannot know this site's address: it answers on a
    // *.workers.dev preview and, later, on a custom domain. A canonical baked
    // in at build time would name the workers.dev URL and tell Google to
    // deindex the real domain the day it is attached - worse than none at all.
    // Google reads Link: rel="canonical" exactly as it reads the tag, and doing
    // it in a header costs nothing: the HTML is not parsed or rewritten.
    // A copied form never asks for card or bank details, even on a page built before the rule (contact-form-lib.mjs).
    const response = withNewsTick(withoutPaymentQuestions(withManagedFormCheck(
      await addOrderHistoryNavigation(await addCommerceNavigation(await env.ASSETS.fetch(request), env, url), env), env, request
    )), () => newsTickOffered(env));
    const type = response.headers.get("content-type") || "";
    if (response.status === 404) return missingPage(request, env, url, response);
    if (!type.includes("text/html") || !response.ok) return response;
    const canonical = new Response(response.body, response);
    canonical.headers.append("Link", `<${url.origin}${url.pathname}>; rel="canonical"`);

    return canonical;
  }
};

// Every request passes the icon first (src/content/site-icon.js on the platform writes what it reads).
const siteHandler = withSiteIcon(siteRequestHandler);

// The owner's own content, resolved while the page streams.
//
// Wrapped around the handler rather than written into it, so this site and a
// site retrofitted afterwards resolve content through the same code. Anything
// that is not an HTML page passes straight through.
export default withSiteContent(siteHandler, {
  key: "site-content/b97ce281-ffaf-4808-b4d6-9778c1d2d95e.json",
  binding: "MEDIA",
  formCheck: signupFormCheck,
  // This Worker takes sign-up forms at /api/join, so the content layer draws them (public/signup-forms-site.js).
  joinFormCheck: (env, language) => signupFormCheck(env, language, "join"),
  // What this Worker reads for a page, read while the content layer reads its own: one wait instead of five in a row.
  warm: (env, request, ctx) => Promise.all([readCommerceSnapshot(env, ctx), readEventSnapshot(env), siteIconSettings(env, request), siteBrandSettings(env), siteSignupsSettings(env)].map((read) => read.catch(() => null))),
  // This Worker takes where a visit started out of its forms and carries it on, so its pages may send it (public/lead-source-site.js).
  leadSource: true
});

// BEGIN MANAGED SHOP COLLECTIONS
const SHOP_COLLECTION_CONFIG = {"routes":[]};
function productExpired(product, policy, now = Date.now()) {
  const at = retentionHideAt(product, policy);
  return at !== null && at <= now;
}
function retentionHideAt(product, policy) {
  if (!policy?.enabled || product.catalog?.retentionExempt === true) return null;
  if (policy.keepStock !== false && product.inventoryMode === 'tracked' && Number(product.inventoryQuantity) > 0) return null;
  const months = Number(policy.months);
  if (!Number.isInteger(months) || months < 1 || months > 240) return null;
  const catalog = product.catalog || {};
  let raw;
  if (typeof policy.basis === 'string' && policy.basis.startsWith('field:')) {
    const key = policy.basis.slice(6), attribute = catalog.attributes?.[policy.basisLabel];
    const value = [catalog.fields?.[key], catalog.publication?.[key], Array.isArray(attribute) ? attribute[0] : attribute].find((entry) => typeof entry === 'string' && entry.trim());
    const text = String(value || '').trim(), us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(text), iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|[ T])/.exec(text);
    raw = us ? `${us[3].length === 2 ? `20${us[3]}` : us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : '';
  } else raw = policy.basis === 'cutoff' ? catalog.orderCutoffAt : policy.basis === 'created' ? product.createdAt : catalog.releaseDate || catalog.releaseAt;
  const date = new Date(raw || product.createdAt || '');
  if (!Number.isFinite(date.getTime())) return null;
  const day = date.getUTCDate();
  date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  date.setUTCDate(Math.min(day,last));
  return date.getTime();
}
function productSalePrice(product, now = Date.now()) {
  const regular = product.regularPriceAmount ?? product.priceAmount;
  const sale = product.catalog?.sale;
  const ruleSales = Array.isArray(product.catalog?.ruleSales) ? product.catalog.ruleSales : [];
  let amount = regular;
  for (const offer of [sale?.enabled ? sale : null, ...ruleSales]) {
    if (!offer || regular == null || (offer.startsAt && Date.parse(offer.startsAt) > now) || (offer.endsAt && Date.parse(offer.endsAt) <= now)) continue;
    let price = regular;
    if (Number.isInteger(offer.percentOff) && offer.percentOff > 0 && offer.percentOff < 100) price = Number.isSafeInteger(Number(regular)) ? Number((BigInt(regular) * BigInt(100 - offer.percentOff) + 50n) / 100n) : regular;
    else if (Number.isSafeInteger(offer.amountOff) && offer.amountOff > 0) price = Math.max(0, Number(regular) - offer.amountOff);
    else if (offer === sale && Number.isSafeInteger(sale.priceAmount) && sale.priceAmount >= 0) price = sale.priceAmount;
    if (price < amount) amount = price;
  }
  const onSale = amount != null && amount < regular;
  return {...product,priceAmount:onSale?amount:regular,regularPriceAmount:regular,onSale};
}
function storeCardLayout(display) {
  const style = display && display.cards;
  const cards = style === 'preorder' ? 'custom' : ['photo','price','details','custom'].indexOf(style) !== -1 ? style : '';
  const known = ['price','summary','dates','add'];
  const chosen = style === 'preorder' ? ['dates','price','add'] : Array.isArray(display && display.cardParts) ? display.cardParts : ['price','add'];
  const parts = cards === 'price' ? ['price'] : cards === 'details' ? ['price','summary'] : cards === 'custom' ? known.filter((part) => chosen.indexOf(part) !== -1) : [];
  const details = cards === 'custom' && Array.isArray(display.cardDetails) ? display.cardDetails.filter((name) => typeof name === 'string' && name).slice(0, 6) : [];
  return { cards, parts, details };
}
function storeMode(display) {
  const mode = display && display.mode;
  return mode === 'gallery' || mode === 'catalog' ? mode : 'shop';
}
function categoryName(path) {
  const last = String(path || '').split('/').filter(Boolean).pop() || '';
  let words = last.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length > 1 && /^\d{1,2}$/.test(words[words.length - 1])) words = words.slice(0, -1);
  const text = words.map((word) => (word.length <= 4 && /^[b-df-hj-np-tv-z]+$/i.test(word) ? word.toUpperCase() : word.toLowerCase())).join(' ');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}
function storeSuggestions(display, shop) {
  const choice = display && display.suggestions;
  const built = shop && shop.suggestions && typeof shop.suggestions === 'object' ? shop.suggestions : {};
  const words = display && display.suggestionWords && typeof display.suggestionWords === 'object' ? display.suggestionWords : {};
  const gallery = display && display.mode === 'gallery';
  const place = (name, heading, count) => {
    const from = built[name] && typeof built[name] === 'object' ? built[name] : {};
    const on = !gallery && (choice === 'both' || choice === name || ((choice === undefined || choice === null || choice === 'site') && Boolean(built[name])));
    if (!on || (name === 'cart' && display && display.mode === 'catalog')) return null;
    const limit = Math.floor(Number(from.limit));
    return { heading: String(words[name] || from.heading || heading).slice(0, 80), limit: limit >= 1 && limit <= 12 ? limit : count };
  };
  return { product: place('product', 'You may also like', 4), cart: place('cart', 'You might also like', 3) };
}
function storeReviewForms(choice, shop) {
  const own = choice && typeof choice === 'object' ? choice : {};
  const built = shop && shop.reviews && typeof shop.reviews === 'object' ? shop.reviews : {};
  const on = (name) => typeof own[name] === 'boolean' ? own[name] : built[name] === true;
  return { write: on('write'), questions: on('questions') };
}
function storeBrowsing(display, shop) {
  const built = shop && shop.browsing && typeof shop.browsing === 'object' ? shop.browsing : {};
  const mode = display && display.mode;
  const shown = (choice, was) => choice === 'on' || ((choice === undefined || choice === null || choice === 'site') && Boolean(was));
  return { quickView: mode !== 'gallery' && shown(display && display.quickView, built.quickView),
    recentlyViewed: mode !== 'gallery' && shown(display && display.recentlyViewed, built.recentlyViewed) };
}
function storeCartOpens(display, shop) {
  const choice = display && display.cart;
  if (choice === 'drawer' || choice === 'page') return choice;
  return shop && shop.cartDrawer === true ? 'drawer' : '';
}
function freeShippingFrom(store) {
  if (!store) return 0;
  if (store.freeShippingFrom !== undefined && store.freeShippingFrom !== null) {
    const from = Number(store.freeShippingFrom);
    return Number.isSafeInteger(from) && from > 0 ? from : 0;
  }
  const flat = store.shippingMode === 'flat_rate' ? Number(store.freeShippingOverAmount) : 0;
  return Number.isSafeInteger(flat) && flat > 0 ? flat : 0;
}
function freeShippingMoney(amount, currency) {
  const code = /^[A-Z]{3}$/i.test(String(currency || '')) ? String(currency).toUpperCase() : 'USD';
  try {
    const digits = new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;
    const value = Number(amount) / Math.pow(10, digits);
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: code, minimumFractionDigits: Number.isInteger(value) ? 0 : digits, maximumFractionDigits: digits }).format(value);
  } catch (_) { return String(amount); }
}
function readableBannerColors(banner) {
  const TONES = {accent:['#213e52','#ffffff'],neutral:['#eef2f4','#243542'],warm:['#f2e4c8','#41331d']};
  const REQUIRED = 4.5, TARGET = 4.54; // a little over, so a browser's rounding never lands under the rule
  const hex = value => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toLowerCase() : null;
  const channels = value => [1,3,5].map(at => parseInt(value.slice(at,at+2),16));
  const toHex = values => '#'+values.map(value => Math.max(0,Math.min(255,value)).toString(16).padStart(2,'0')).join('');
  const luminance = value => {
    const [r,g,b] = channels(value).map(channel => {const s = channel/255;return s <= 0.03928 ? s/12.92 : ((s+0.055)/1.055)**2.4;});
    return 0.2126*r+0.7152*g+0.0722*b;
  };
  const contrast = (first,second) => {const [light,dark] = [luminance(first),luminance(second)].sort((x,y)=>y-x);return (light+0.05)/(dark+0.05);};
  const tone = TONES[banner?.tone] || TONES.accent;
  const givenBackground = hex(banner?.backgroundColor), givenText = hex(banner?.textColor);
  const background = givenBackground || tone[0];
  let text = givenText || tone[1];
  if (contrast(background,text) >= REQUIRED) return {backgroundColor:givenBackground,textColor:givenText,adjusted:false};
  if (!givenText) {
    text = contrast(background,'#111111') >= contrast(background,'#ffffff') ? '#111111' : '#ffffff';
    if (contrast(background,text) >= REQUIRED) return {backgroundColor:background,textColor:text,adjusted:true};
  }
  // One colour stepped toward black or toward white until the pair is readable; null when that direction never is.
  const moved = (colour,against,darker) => {
    let values = channels(colour);
    for (let step = 0; step < 255; step += 1) {
      values = values.map(value => darker ? Math.floor(value*0.96) : Math.ceil(value+(255-value)*0.06));
      const next = toHex(values);
      if (contrast(next,against) >= TARGET) return next;
      if (next === (darker ? '#000000' : '#ffffff')) return null;
    }
    return null;
  };
  const distance = (first,second) => {const a = channels(first), b = channels(second);return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);};
  const choices = [];
  for (const darker of [true,false]) {
    const newText = moved(text,background,darker);
    if (newText) choices.push({backgroundColor:background,textColor:newText,cost:distance(text,newText)});
    const newBackground = moved(background,text,darker);
    if (newBackground) choices.push({backgroundColor:newBackground,textColor:text,cost:1.5*distance(background,newBackground)});
  }
  // Black or white text always reads on any one background, so there is always a choice; this is for a bad input.
  if (!choices.length) return {backgroundColor:'#213e52',textColor:'#ffffff',adjusted:true};
  const best = choices.sort((first,second)=>first.cost-second.cost)[0];
  return {backgroundColor:best.backgroundColor,textColor:best.textColor,adjusted:true};
}
function storeBannerColorRules(banners) {
  return (Array.isArray(banners) ? banners : []).map((banner,index) => {
    const shown = readableBannerColors(banner);
    const background = shown.backgroundColor ? 'background:'+shown.backgroundColor+';' : '';
    const color = shown.textColor ? 'color:'+shown.textColor+';' : '';
    return background || color ? '.ww-store-announcements>.ww-store-announcement:nth-child('+(index+1)+'){'+background+color+'}' : '';
  }).join('');
}
function productCutoffDay(product, fallbackZone = "UTC") {
  const catalog = product.catalog || {};
  if (!catalog.orderCutoffAt || !Number.isFinite(Date.parse(catalog.orderCutoffAt))) return "";
  try {
    const zone = catalog.orderCutoffTimeZone || fallbackZone;
    const formats = productCutoffDay.formats || (productCutoffDay.formats = new Map());
    if (!formats.has(zone)) { if (formats.size >= 64) formats.clear(); formats.set(zone,new Intl.DateTimeFormat("en", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" })); }
    const parts = formats.get(zone).formatToParts(new Date(catalog.orderCutoffAt));
    const value = type => parts.find(part => part.type === type)?.value;
    return `${value("year")}-${value("month")}-${value("day")}`;
  } catch { return ""; }
}
function shopCollectionIndex(snapshot, config = {}) {
  if (!snapshot?.enabled) return [];
  const normalize = value => { try { const u = new URL(value, "https://collection.invalid"); return u.origin === "https://collection.invalid" && !u.search && !u.hash ? `${u.pathname.replace(/\/+$/, "")}/` : ""; } catch { return ""; } };
  const configuredRoutes = new Map((config.routes || []).map(route => [normalize(route.path), route]));
  const cutoffDays = new Map();
  const groups = new Map();
  const seen = new Set();
  for (const product of [...snapshot.sourceProducts || [], ...snapshot.products || []]) {
    if (seen.has(product.id) || product.catalog?.visible === false) continue;
    seen.add(product.id);
    const cutoffKey = String(product.catalog?.orderCutoffAt || "") + ":" + String(product.catalog?.orderCutoffTimeZone || "");
    if (!cutoffDays.has(cutoffKey)) cutoffDays.set(cutoffKey, productCutoffDay(product, config.timeZone || snapshot.collectionTimeZone || "UTC"));
    const day = cutoffDays.get(cutoffKey);
    const entries = day ? [{ path: `/shop/foc/${day}/`, title: `FOC ${day.slice(5,7)}/${day.slice(8,10)}/${day.slice(0,4)}`, kind: "foc", cutoffDate: day }] : [];
    const categories = new Map((product.catalog?.categories || []).map(c => [normalize(c.path), c.label]));
    if (product.categoryPath && !categories.has(normalize(product.categoryPath))) categories.set(normalize(product.categoryPath), "");
    for (const [path, label] of categories) {
      if (!path || path === "/" || /^\/(?:collections\/foc-|shop\/foc\/|products\/|api\/|images\/|media\/)/i.test(path) || ["/shop/","/cart/","/checkout/"].includes(path)) continue;
      const configured = configuredRoutes.get(path);
      entries.push({ path, title: configured?.title || label || decodeURIComponent(path.split("/").filter(Boolean).at(-1)).replace(/-/g," "), kind: "category", categoryPath: path });
    }
    for (const entry of entries) {
      const group = groups.get(entry.path) || { ...entry, products: [] };
      group.products.push(product);
      groups.set(entry.path, group);
    }
  }
  return [...groups.values()].sort((a,b) => a.path.localeCompare(b.path));
}
function shopMenuFilter(snapshot, samples = [], contrast = []) {
  const key = path => `${String(path || "").replace(/\/+$/, "")}/`;
  const wanted = new Set((samples || []).map(key).filter(path => path !== "/"));
  const others = new Set((contrast || []).map(key).filter(path => path !== "/" && !wanted.has(path)));
  if (!wanted.size) return "";
  const rows = [...snapshot?.sourceProducts || [], ...snapshot?.products || []];
  const counts = new Map();
  const matched = [];
  const contrasted = [];
  for (const row of rows) {
    for (const [name, values] of Object.entries(row.catalog?.attributes || {})) {
      for (const value of [].concat(values)) counts.set(name + "\u0000" + value, (counts.get(name + "\u0000" + value) || 0) + 1);
    }
    if (row.sourcePath && wanted.has(key(row.sourcePath))) matched.push(row);
    else if (row.sourcePath && others.has(key(row.sourcePath))) contrasted.push(row);
  }
  if (matched.length < 3) return "";
  const has = (row, name, value) => [].concat(row.catalog?.attributes?.[name] || []).includes(value);
  let best = null;
  for (const [name, values] of Object.entries(matched[0].catalog?.attributes || {})) {
    for (const value of [].concat(values)) {
      if (!matched.every(row => has(row, name, value))) continue;
      if (contrasted.length && contrasted.filter(row => has(row, name, value)).length * 2 >= contrasted.length) continue;
      const count = counts.get(name + "\u0000" + value) || 0;
      if (count < rows.length && (!best || count > best.count)) best = { name, value, count };
    }
  }
  return best ? new URLSearchParams([["attr." + best.name, best.value]]).toString() : "";
}
function shopMenuGroups(index, kind, timeZone = "UTC", now = Date.now()) {
  const today = productCutoffDay({ catalog: { orderCutoffAt: new Date(now).toISOString() } }, timeZone);
  return index.filter(group => group.kind === kind && (kind !== "foc" || group.cutoffDate >= today));
}
function resolveShopCollection(snapshot, pathname, config = {}, collections = null) {
  const path = `${String(pathname).replace(/\/+$/, "")}/`;
  const index = collections || shopCollectionIndex(snapshot, config);
  const direct = index.find(group => group.path === path);
  if (direct) return { group: direct, path };
  // /shop/ is the store itself, whatever category path its products carry. A shop copied from Squarespace keeps its
  // products under /shop, so it was read as an empty category and its menu link removed (Grade A Jumbo Egg, Dec 2026).
  if (path === "/shop/") return null;
  const alias = path.match(/^\/collections\/foc-(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})(?:-[a-z0-9-]+)?\/$/i);
  if (alias) {
    const year = alias[3].length === 2 ? `20${alias[3]}` : alias[3];
    const canonical = `/shop/foc/${year}-${alias[1].padStart(2,"0")}-${alias[2].padStart(2,"0")}/`;
    const exact = index.find(group => group.path === canonical);
    if (exact) return { path: canonical, group: exact };
    // A shop names its cutoff lists by another day of the same week than its products carry: Banner's Cave's Shopify
    // collections are named by the Sunday (foc-12-27-2026) and each comic's cutoff is the Monday (2026-12-28), so every
    // old link to an upcoming list answered "not found" on the copy (a check of its menu's addresses, Dec 23). The
    // nearest list within three days is that week's; with none, the cutoff has passed and the address is not found.
    const asked = Date.UTC(Number(year), Number(alias[1]) - 1, Number(alias[2]));
    let nearest = null, distance = 3 * 86400000 + 1;
    for (const group of index) {
      const day = /^\/shop\/foc\/(\d{4})-(\d{2})-(\d{2})\/$/.exec(group.path || "");
      const apart = day ? Math.abs(Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3])) - asked) : Infinity;
      if (apart < distance) { nearest = group; distance = apart; }
    }
    return nearest ? { path: nearest.path, group: nearest } : { path: canonical, group: null };
  }
  const known = [...config.routes || [], ...(snapshot?.collectionRoutePaths || []).map(path=>({path}))].some(route => `${route.path.replace(/\/+$/, "")}/` === path);
  if (known || /^\/(?:shop\/foc\/|categories\/|collections\/)/i.test(path)) return { path, group: null };
  return null;
}
const { serveManagedShopCollection, commerceRoutes, addCommerceNavigation,
      addCommerceRoutesToManifest, addCommerceRoutesToSitemap } = (function createShopCollectionRuntime({
  config: SHOP_COLLECTION_CONFIG, readCommerceSnapshot, escapeStoreHtml, commercePage, shopMenuGroups,
  projectShopCatalog, shopCollectionIndex, shopMenuFilter, resolveShopCollection, legacycommerceRoutes,
  legacyaddCommerceNavigation, legacyaddCommerceRoutesToManifest, legacyaddCommerceRoutesToSitemap, storeBannerColorRules,
  freeShippingFrom, freeShippingMoney, storeFiles = "", productDescriptionHtml = null,
  shopTheme = null, renderProductCardList = null, missingPage = null
}) {
  // A page's menus and links count the shop's products many times over; each count is worked out once per published
  // shop. readCommerceSnapshot hands back the same object for a few seconds, so this lasts that long and no longer.
  const memo = new WeakMap();
  const remembered = (snapshot, key, make) => {
    let entry = memo.get(snapshot);
    if (!entry) memo.set(snapshot, entry = new Map());
    if (!entry.has(key)) entry.set(key, make());
    return entry.get(key);
  };
  // Whether the website publishes its own page at an address: "list" for one made to list that category's products,
  // "page" for any other, "" for none. Its files are fixed for as long as this server runs, so each address is asked once.
  const ownPages = new WeakMap();
  const ownPage = (env, path) => {
    if (!env?.ASSETS) return Promise.resolve(false);
    let asked = ownPages.get(env.ASSETS);
    if (!asked) ownPages.set(env.ASSETS, asked = new Map());
    if (!asked.has(path)) asked.set(path, env.ASSETS.fetch(new Request(new URL(path, "https://site.invalid"))).then(async (response) => !response.ok ? ""
      : String(response.headers.get("content-type") || "").includes("text/html") && (await response.text()).includes('data-ww-product-category="'+escapeStoreHtml(path)+'"') ? "list" : "page").catch(() => ""));
    return asked.get(path);
  };
  // Whether a category with nothing in it is left out of the menu, the page list and the sitemap. Not where the website
  // has a page of its own there: that page is served (serveManagedShopCollection), so it keeps its place. Nor where the
  // whole shop is empty: the page that is the shop stays in the menu until its first product is in. Grade A Jumbo Egg's
  // "Shop" had left its menu this way while its shop was on (Dec 14 2026). Under a collection's own prefixes an empty
  // list page is left out, but a page of the website's own words is not: Banner's Cave's /collections/ and
  // /collections/about-us/ were served and missing from its sitemap (December 2026). /collections/all/ is always the
  // store's redirect.
  const leftOut = async (env, path, index) => {
    if (/^\/collections\/all\/?$/i.test(path)) return true;
    const own = await ownPage(env, path);
    if (/^\/(?:shop\/foc|categories|collections)\//i.test(path)) return own !== "page";
    return own === "list" ? index.length > 0 : !own;
  };
  // The website's own page of collections (/collections/) stands while one of the collections it lists still leads
  // somewhere. With every one gone it was pictures with no names or links (Banner's Cave, Dec 23 2026), and the address is
  // the store's again. Not while the whole shop is empty, and never a page that lists no collections.
  const ownCollectionsPage = (env, snapshot) => remembered(snapshot, "own collections", async () => {
    if (!await ownPage(env, "/collections/")) return false;
    const index = indexOf(snapshot);
    if (!index.length) return true;
    const html = await env.ASSETS.fetch(new Request("https://site.invalid/collections/")).then(response => response.text()).catch(() => "");
    const main = html.slice(Math.max(0, html.search(/<main\b/i))).split(/<\/main>/i)[0];
    const listed = [...new Set([...main.matchAll(/<a\b[^>]*\shref="(\/[^"?#]+)/gi)].map(match => match[1]))].filter(path => !/^\/collections\/?$/i.test(path));
    if (listed.length < 2) return true;
    for (const path of listed) {
      const match = resolveShopCollection(snapshot, path, SHOP_COLLECTION_CONFIG, index);
      if (!match || match.group || !await leftOut(env, match.path, index)) return true;
    }
    return false;
  });
  const totalOf = (snapshot, params) => remembered(snapshot, "total " + params.toString(), () => projectShopCatalog(snapshot, params).pagination?.total);
  const indexOf = snapshot => remembered(snapshot, "index", () => shopCollectionIndex(snapshot, SHOP_COLLECTION_CONFIG));
  // The descriptions the shop keeps for its collections (public/commerce/shop-collection-descriptions.js), in a file of
  // their own that is read only for a collection's page and once for each version the shop's settings name; a shop with
  // none names no version, and nothing is read. One collection's entry, or null.
  let descriptions = { version: "", byPath: new Map() };
  const addressOf = (path) => { let text = String(path || ""); try { text = decodeURI(text); } catch { /* as it was sent */ } return text.replace(/\/+$/, "") + "/"; };
  async function collectionDescription(snapshot, env, path) {
    const version = snapshot?.enabled ? String(snapshot.collectionDescriptions || "") : "";
    if (!version || !storeFiles || !env?.MEDIA) return null;
    let read = descriptions;
    if (read.version !== version) {
      const object = await env.MEDIA.get(storeFiles + "collections.json").catch(() => null);
      let file = null;
      try { file = object ? JSON.parse(await object.text()) : null; } catch { file = null; }
      if (!Array.isArray(file?.descriptions)) return null;
      read = { version: String(file.version || ""), byPath: new Map(file.descriptions.map((entry) => [addressOf(entry.path), entry])) };
      descriptions = read;
    }
    return read.byPath.get(addressOf(path)) || null;
  }
  // As a product's description is shown: the formatting it came with while its words are the ones it came with, else
  // its words with their line breaks.
  const descriptionMarkup = (entry) => {
    const html = entry?.html && productDescriptionHtml ? productDescriptionHtml(entry.text, { html: entry.html, text: entry.text }) : "";
    return html ? '<div class="ww-store-description ww-store-description--formatted ww-collection-description">'+html+'</div>'
      : entry?.text ? '<p class="ww-store-description ww-collection-description">'+escapeStoreHtml(entry.text)+'</p>' : "";
  };
  // The letters and digits of a text, to tell whether a page already says it.
  const lettersOf = (text) => String(text || "").replace(/&(?:#\d+|#x[\da-f]+|[a-z]+);/gi, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const says = new Map();
  async function ownPageSays(env, path, entry, version) {
    const key = path + " " + version;
    if (!says.has(key)) {
      if (says.size > 200) says.clear();
      const own = env?.ASSETS ? await env.ASSETS.fetch(new Request(new URL(path, "https://site.invalid"))).catch(() => null) : null;
      const page = own?.ok ? (await own.text()).replace(/<(script|style|template|head)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ") : "";
      says.set(key, lettersOf(page).includes(lettersOf(entry.text)));
    }
    return says.get(key);
  }
  async function serveManagedShopCollection(request, env) {
    const url = new URL(request.url);
    const snapshot = await readCommerceSnapshot(env);
    // The source store's search address searches the product module. With nothing asked yet, a copied search page
    // (TheGlamourAddict's "Search our site", Nov 23 2026) is served as it was: its form asks this address again.
    if (snapshot?.enabled && ["/search", "/search/"].includes(url.pathname)) {
      const query = url.searchParams.get("q");
      if (!query && env?.ASSETS && (await env.ASSETS.fetch(new Request(new URL("/search/", url)))).ok) return null;
      return Response.redirect(new URL("/shop/" + (query ? "?" + new URLSearchParams([["q", query]]) : ""), url), 301);
    }
    // /collections/ is the store only on a website with no page of its own there. A copied Shopify shop's is her list of
    // collections (Shopify keeps that address for it: Caley Cosmetics', Dec 2026, was sent to the store's list of
    // products instead), and a gallery's or an artist's collections are theirs. /collections/all/ is Shopify's list of
    // every product, which is the store's /shop/.
    if (snapshot?.enabled && ["/collections", "/collections/"].includes(url.pathname) && await ownPage(env, "/collections/")) {
      // 302: its collections may have products again.
      return await ownCollectionsPage(env, snapshot) ? null : Response.redirect(new URL("/shop/"+url.search,url),302);
    }
    if (snapshot?.enabled && ["/collections", "/collections/", "/collections/all", "/collections/all/"].includes(url.pathname)) return Response.redirect(new URL("/shop/"+url.search,url),301);
    const match = resolveShopCollection(snapshot, url.pathname, SHOP_COLLECTION_CONFIG, snapshot ? indexOf(snapshot) : undefined);
    if (!match) return null;
    if (!snapshot?.enabled || !match.group) {
      // A page the website itself publishes at this address is served, not hidden behind an empty store category.
      const own = env?.ASSETS ? await env.ASSETS.fetch(new Request(new URL(match.path, url))) : null;
      if (own?.ok) return null;
      // No collection here: the website's own not-found page, where its server has one to give (missingPage in
      // scripts/scaffold-site-build.mjs; a server from before it keeps the plain answer).
      const missing = new Response("Collection not found", {status:404,headers:{"cache-control":"no-store"}});
      return missingPage ? missingPage(request, env, url, missing) : missing;
    }
    if (url.pathname !== match.path) return Response.redirect(new URL(match.path + url.search,url),301);
    const group = match.group;
    // A copied collection page whose store list is this collection keeps the source's page around it (heading, words,
    // layout); the generic page is for a collection the website has no page of its own for. TheGlamourAddict's
    // /collections/frontpage/ and /collections/glamour-reloved/ (Nov 23 2026) were otherwise replaced by it.
    if (group.kind === "category" && env?.ASSETS) {
      const own = await env.ASSETS.fetch(new Request(new URL(match.path, url)));
      if (own.ok && String(own.headers.get("content-type") || "").includes("text/html")
        && (await own.text()).includes('data-ww-product-category="'+escapeStoreHtml(group.categoryPath)+'"')) return null;
    }
    // A category's page lists it in the order the site it was copied from did (a Shopify collection's own order, kept as
    // each product's place in it, TheGlamourAddict Nov 23 2026); a category the owner made has none, so it lists by name.
    const attributes = group.kind === "foc" ? 'data-ww-product-category="*" data-ww-product-cutoff="'+escapeStoreHtml(group.cutoffDate)+'"'
      : 'data-ww-product-category="'+escapeStoreHtml(group.categoryPath)+'" data-ww-product-order="source"';
    // A copied shop's own cards (product-card-runtime.mjs) draw the list here too, as on its copied collection pages:
    // no count the source never printed, the store's search and sort only where its lists had their own, and as many
    // products a page as its pages showed (TheGlamourAddict's theme: 18, Nov 24 2026).
    const mode = storeMode(snapshot.storeDisplay);
    const theme = shopTheme?.cards && renderProductCardList && !storeCardLayout(snapshot.storeDisplay).cards && mode !== "gallery" ? shopTheme.cards : null;
    const pageSize = Math.floor(Number(theme?.pageSize)) > 0 ? Math.min(Math.floor(Number(theme.pageSize)), 48) : 0;
    const params = new URLSearchParams(url.search);params.set("view","list");params.set("pageSize",String(pageSize || 24));
    params.set("category",group.kind === "category" ? group.categoryPath : "*");
    if(group.kind === "category")params.set("order","source");
    if(group.kind === "foc")params.set("cutoffDate",group.cutoffDate);
    const listing = projectShopCatalog(snapshot,params);
    // A gallery's products have no pages of their own: its cards are the photo, the name and the description.
    const cards = [...listing.products || [], ...listing.sourceProducts || []].map(product => {
      const image = product.imageUrl || product.catalog?.images?.[0]?.url;
      const title = escapeStoreHtml(product.title);
      const path = escapeStoreHtml(product.sourcePath || "/shop/");
      const picture = image ? '<img class="ww-store-image" src="'+escapeStoreHtml(image)+'" alt="'+title+'" loading="lazy">' : '';
      if (mode === "gallery") return '<article class="ww-store-card">'+picture+'<h2>'+title+'</h2>'+(product.summary ? '<p class="ww-store-summary">'+escapeStoreHtml(product.summary)+'</p>' : '')+'</article>';
      let price = ""; try { if (product.priceAmount != null) price = new Intl.NumberFormat("en",{style:"currency",currency:product.currency}).format(product.priceAmount / 10 ** new Intl.NumberFormat("en",{style:"currency",currency:product.currency}).resolvedOptions().maximumFractionDigits); } catch {}
      if (price && product.sourceRange === true && product.sourcePriceHigh > product.priceAmount) try { const formatter = new Intl.NumberFormat("en",{style:"currency",currency:product.currency}); price += " to " + formatter.format(product.sourcePriceHigh / 10 ** formatter.resolvedOptions().maximumFractionDigits); } catch {}
      return '<article class="ww-store-card"><a href="'+path+'">'+picture+'<h2>'+title+'</h2></a>'+(price ? '<p>'+escapeStoreHtml(price)+'</p>' : '')+'</article>';
    }).join("");
    const modeAttribute = mode === "shop" ? "" : ' data-ww-store-mode="'+mode+'"';
    const rows = [...listing.sourceProducts || [], ...listing.products || []];
    const themed = theme && rows.length ? renderProductCardList(theme, rows.map(row => [row]), { mode }) : "";
    // The collection's own description stands under its name, and is what a search result says of the page.
    const described = group.kind === "category" ? await collectionDescription(snapshot, env, match.path) : null;
    const about = descriptionMarkup(described);
    const summary = String(described?.text || "").replace(/\s+/g, " ");
    if (themed) return commercePage(group.title, '<section class="ww-product-section"><h1>'+escapeStoreHtml(group.title)+'</h1>'+about+'<div data-ww-behavior="commerce-store" data-ww-product-list data-ww-product-cards'+(theme.controls ? ' data-ww-product-controls' : '')+(pageSize ? ' data-ww-product-page-size="'+pageSize+'"' : '')+' '+attributes+modeAttribute+' aria-live="polite">'+themed+'</div></section>',env,url,summary);
    return commercePage(group.title, '<section class="ww-product-section"><h1>'+escapeStoreHtml(group.title)+'</h1>'+about+'<p>'+listing.pagination.total+(listing.pagination.total === 1 ? ' product' : ' products')+'</p><div data-ww-behavior="commerce-store" data-ww-product-list '+attributes+modeAttribute+' aria-live="polite"><div class="ww-store-grid">'+cards+'</div></div></section>',env,url,summary);
  }

  // `url` is the address asked for, given only for the website's own pages: a page of its own that lists a collection
  // shows the description the shop keeps for it too.
  async function rewriteShopCollectionLinks(response, env, url = null) {
    if (!response.ok || !String(response.headers.get("content-type") || "").includes("text/html") || typeof HTMLRewriter === "undefined") return response;
    const snapshot = await readCommerceSnapshot(env);
    if (!snapshot?.enabled) return response;
    const index = indexOf(snapshot);
    const resolve = path => resolveShopCollection(snapshot,path,SHOP_COLLECTION_CONFIG,index);
    const ownCollections = await ownCollectionsPage(env, snapshot);
    const now = Date.now();
    // The free-shipping announcement (docs/commerce/free-shipping-bar.md) shows only while the shop sells and has an amount
    // orders ship free from; {amount} in its words is that amount, and the store's script counts the shopper's cart toward it.
    const shipsFreeFrom = ["gallery","catalog"].includes(snapshot.storeDisplay?.mode) ? 0 : freeShippingFrom(snapshot);
    const shipsFreeCurrency = /^[A-Za-z]{3}$/.test(String(snapshot.shippingCurrency || "")) ? String(snapshot.shippingCurrency).toUpperCase() : "USD";
    const banners = (snapshot.storeBanners || []).map((banner,position)=>({...banner,position})).filter(banner=>banner.enabled && (!banner.startsAt || Date.parse(banner.startsAt)<=now) && (!banner.endsAt || Date.parse(banner.endsAt)>now) && (banner.freeShipping !== true || shipsFreeFrom > 0)).slice(0,4);
    const bannerWords = banner => banner.freeShipping === true ? String(banner.message).split("{amount}").join(freeShippingMoney(shipsFreeFrom, shipsFreeCurrency)) : banner.message;
    const bannersAbove = banners[0]?.placement === "above";
    const bannerMarkup = banners.length ? '<aside class="ww-store-announcements" aria-label="Store announcements">'+banners.map(banner=>'<div class="ww-store-announcement" data-ww-banner-index="'+banner.position+'" data-tone="'+escapeStoreHtml(banner.tone)+'"'+(banner.freeShipping === true ? ' data-ww-free-shipping="'+shipsFreeFrom+'" data-ww-free-shipping-currency="'+shipsFreeCurrency+'" data-ww-store-site="'+escapeStoreHtml(snapshot.siteId || "")+'"' : '')+'><span'+(banner.freeShipping === true ? ' aria-live="polite"' : '')+'>'+escapeStoreHtml(bannerWords(banner))+'</span>'+(banner.href?'<a href="'+escapeStoreHtml(banner.href)+'">'+escapeStoreHtml(banner.linkLabel || 'Learn more')+'</a>':'')+'</div>').join('')+'</aside>' : '';
    // Each banner's own colours, kept readable: one saved before colours were checked is corrected here.
    const bannerColors = storeBannerColorRules(banners);
    const ownPath = url ? addressOf(url.pathname) : "";
    const described = ownPath ? await collectionDescription(snapshot, env, ownPath) : null;
    // A copied page marks its own description (data-ww-collection-description). It stays as the page wrote it until the
    // owner changes or clears it in the shop. On a page with no mark, the shop's words go over the list, unless the page
    // already says them.
    let describedHere = !described?.text || await ownPageSays(env, ownPath, described, String(snapshot.collectionDescriptions));
    let headerFound = false, contentStarted = false, headerEnded = false, bannersAfterBars = false;
    let hasMenu = false, storeNavigation = false;
    const STORE_PATH = /^\/(?:shop|collections|categories|products)(?:\/|$)/;
    const menuItems = (kind, filter = "", suffix = "") => shopMenuGroups(index, kind, SHOP_COLLECTION_CONFIG.timeZone || snapshot.collectionTimeZone || "UTC").filter(group => {
      if (!filter) return true;
      const params = new URLSearchParams(filter);params.set("view","list");params.set("pageSize","1");
      params.set("category",group.kind === "category" ? group.categoryPath : "*");
      if(group.kind === "foc")params.set("cutoffDate",group.cutoffDate);
      return totalOf(snapshot,params) > 0;
    }).map(group=>'<li><a class="nav-link" href="'+escapeStoreHtml(group.path+(filter?"?"+filter:""))+'">'+escapeStoreHtml(group.title+suffix)+'</a></li>').join("");
    const menu = kind => { const items = menuItems(kind); return items ? '<li class="nav-folder" data-ww-shop-collection-menu="'+kind+'"><details name="ww-nav-folders"><summary class="nav-link">'+(kind === "foc" ? "Preorders by FOC date" : "Shop categories")+'</summary><ul class="nav-submenu">'+items+'</ul></details></li>' : ""; };
    // What stands in for a link that goes hides its menu item as well, where removing the link alone left an empty one
    // (li:has(>[data-ww-store-hidden])).
    const gone = "<span hidden data-ww-store-hidden></span>";
    const rewritten = new HTMLRewriter()
      .on("head",{element(element){if(banners.length)element.append('<style>.ww-store-announcements{display:grid;position:relative;z-index:2}.ww-store-announcement{display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:.5rem 1rem;padding:.7rem 1.25rem;text-align:center;background:#213e52;color:#fff;font-size:.95rem;line-height:1.5}.ww-store-announcement[data-tone="neutral"]{background:#eef2f4;color:#243542}.ww-store-announcement[data-tone="warm"]{background:#f2e4c8;color:#41331d}.ww-store-announcement a{color:inherit;font-weight:600;text-decoration:underline;text-underline-offset:.2em}'+bannerColors+'</style>',{html:true});}})
      .on("main,article",{element(){contentStarted=true;}})
      .on("[data-ww-collection-description]",{element(element){
        if(!described)return;
        describedHere=true;
        if(described.source==="copy")return;
        const markup=descriptionMarkup(described);
        if(markup)element.setInnerContent(markup,{html:true});else element.remove();}})
      .on("[data-ww-product-list]",{element(element){
        if(describedHere||addressOf(element.getAttribute("data-ww-product-category"))!==ownPath)return;
        describedHere=true;
        element.before(descriptionMarkup(described),{html:true});}})
      .on("header",{element(element){if(headerFound || contentStarted)return;headerFound=true;if(element.hasAttribute("data-ww-source-header"))storeNavigation=true;
        // Announcements the old site showed above its header open the page (placement "above": Caley Cosmetics' pink
        // free-shipping bar, Dec 2026, came out under her header). Otherwise a source header's own bars come first and
        // announcements follow them, as on the source.
        if(bannerMarkup&&bannersAbove){element.before(bannerMarkup,{html:true});return;}
        bannersAfterBars=element.hasAttribute("data-ww-bands-after");
        element.onEndTag(end=>{headerEnded=true;if(bannerMarkup&&!bannersAfterBars)end.after(bannerMarkup,{html:true});});}})
      .on("aside.ww-sh-bands",{element(element){if(!headerEnded||!bannersAfterBars||!bannerMarkup)return;bannersAfterBars=false;element.onEndTag(end=>end.after(bannerMarkup,{html:true}));}})
      // A header that already reaches the catalog keeps its own menu: generic
      // menus are only offered where the source had no store navigation.
      .on("header a[href]",{element(element){try{if(STORE_PATH.test(new URL(element.getAttribute("href"),"https://store.invalid").pathname))storeNavigation=true;}catch{}}})
      .on("header ul#primary-nav, header ul.nav-list", {element(element) { element.onEndTag(end=>{if (!hasMenu && !storeNavigation) {hasMenu=true;end.before(menu("foc") + menu("category"),{html:true});}}); }}).on("[data-ww-shop-collection-menu]", { element(element) {
      hasMenu = true;
      // HTMLRewriter returns attribute values with their entities still encoded.
      const attribute = name => String(element.getAttribute(name) || "").replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, entity) => ({amp:"&",lt:"<",gt:">",quot:'"',"#39":"'","#x27":"'"})[entity]);
      const kind = attribute("data-ww-shop-collection-menu");
      const samples = attribute("data-ww-menu-samples"), contrast = attribute("data-ww-menu-contrast");
      const filter = remembered(snapshot, "filter " + samples + "\n" + contrast, () => shopMenuFilter(snapshot, samples.split(/\s+/).filter(Boolean), contrast.split(/\s+/).filter(Boolean)));
      const items = menuItems(kind, filter, attribute("data-ww-menu-item-suffix"));
      if (!items) { element.remove(); return; }
      const label = attribute("data-ww-menu-label") || (kind === "foc" ? "Preorders by FOC date" : "Shop categories");
      element.setInnerContent('<details name="ww-nav-folders"><summary class="nav-link">'+escapeStoreHtml(label)+'</summary><ul class="nav-submenu">'+items+'</ul></details>',{html:true});
    }}).on("[data-ww-collection-path]",{element(element){const match=resolve(element.getAttribute("data-ww-collection-path"));if(match&&!match.group)element.remove();}})
      .on("a[href]",{async element(element){const path=element.getAttribute("href");if(!/^\/(?!\/)/.test(path))return;let url;try{url=new URL(path,"https://store.invalid");}catch{return;}const match=resolve(url.pathname);
        if(url.search && (match?.group || ["/shop/","/shop","/collections/all/"].includes(url.pathname))){
          const params = new URLSearchParams(url.search);params.set("view","list");params.set("pageSize","1");
          if(match?.group?.kind === "category")params.set("category",match.group.categoryPath);
          if(match?.group?.kind === "foc")params.set("cutoffDate",match.group.cutoffDate);
          const total=totalOf(snapshot,params);
          if(total===0){element.replace(gone,{html:true});return;}
        }
        if(["/collections/","/collections"].includes(url.pathname)&&ownCollections)return;
        if(["/collections/all/","/collections/all","/collections/","/collections"].includes(url.pathname)){element.setAttribute("href","/shop/"+url.search);return;}
        if(!match)return;
        if(!match.group){if(await leftOut(env,match.path,index))element.replace(gone,{html:true});return;}
        element.setAttribute("href",match.path+url.search+url.hash);}}).transform(response);
    const result = new Response(rewritten.body, rewritten);
    result.headers.set("cache-control", "no-store");
    return result;
  }

  async function commerceRoutes(env) {
    const routes = await legacycommerceRoutes(env);
    const snapshot = await readCommerceSnapshot(env);
    const collections = (snapshot ? indexOf(snapshot) : shopCollectionIndex(snapshot, SHOP_COLLECTION_CONFIG)).map(group => ({path:group.path,name:group.title,purpose:"Managed shop collection"}));
    return [...new Map([...routes, ...collections].map(route => [route.path,route])).values()];
  }
  async function addCommerceNavigation(response, env, url = null) {
    return legacyaddCommerceNavigation(await rewriteShopCollectionLinks(response, env, url), env);
  }
  async function addCommerceRoutesToManifest(response, env) {
    const updated = await legacyaddCommerceRoutesToManifest(response, env);
    if (!updated.ok) return updated;
    const snapshot = await readCommerceSnapshot(env);
    if (!snapshot?.enabled) return updated;
    const manifest = await updated.json();
    const index = shopCollectionIndex(snapshot, SHOP_COLLECTION_CONFIG);
    const shown = await Promise.all((manifest.routes || []).map(async route => {
      const match = resolveShopCollection(snapshot,route.path,SHOP_COLLECTION_CONFIG,index);
      return !match || (match.path === route.path && (Boolean(match.group) || !await leftOut(env,match.path,index)));
    }));
    manifest.routes = (manifest.routes || []).filter((_,at) => shown[at]);
    return Response.json(manifest, {headers:updated.headers});
  }
  async function addCommerceRoutesToSitemap(body, env, origin) {
    // Never the cart or the checkout, which no search engine should list, whether the store added them or a sitemap saved
    // when the website was made still names them: in a catalog or a gallery both answer 404.
    const updated = String(await legacyaddCommerceRoutesToSitemap(body,env,origin)).replace(/<url>\s*<loc>([^<]+)<\/loc>[\s\S]*?<\/url>/g, (entry, loc) => {
      try { return /^\/(?:cart|checkout(?:\/success)?)\/?$/.test(new URL(loc,origin).pathname) ? "" : entry; } catch { return entry; }
    });
    const snapshot = await readCommerceSnapshot(env);
    if (!snapshot?.enabled) return updated;
    const index = shopCollectionIndex(snapshot, SHOP_COLLECTION_CONFIG);
    const entries = /<url>\s*<loc>([^<]+)<\/loc>[\s\S]*?<\/url>/g;
    const shown = await Promise.all([...String(updated).matchAll(entries)].map(async ([,loc]) => {
      try {
        const path = new URL(loc,origin).pathname;
        const match = resolveShopCollection(snapshot,path,SHOP_COLLECTION_CONFIG,index);
        return !match || (match.path === path && (Boolean(match.group) || !await leftOut(env,match.path,index)));
      } catch { return true; }
    }));
    let at = 0;
    return String(updated).replace(entries, entry => shown[at++] ? entry : "");
  }

  return {serveManagedShopCollection, commerceRoutes, addCommerceNavigation,
    addCommerceRoutesToManifest, addCommerceRoutesToSitemap};
})({
      config: SHOP_COLLECTION_CONFIG, readCommerceSnapshot, escapeStoreHtml, commercePage, shopMenuGroups,
      projectShopCatalog, shopCollectionIndex, shopMenuFilter, resolveShopCollection, legacycommerceRoutes,
      legacyaddCommerceNavigation, legacyaddCommerceRoutesToManifest, legacyaddCommerceRoutesToSitemap, storeBannerColorRules,
      freeShippingFrom, freeShippingMoney,
      storeFiles: typeof STORE_FILES_PREFIX === "undefined" ? "" : STORE_FILES_PREFIX,
      productDescriptionHtml: typeof productDescriptionHtml === "function" ? productDescriptionHtml : null,
      shopTheme: typeof STORE_SHOP_THEME === "undefined" ? null : STORE_SHOP_THEME,
      renderProductCardList: typeof renderProductCardList === "function" ? renderProductCardList : null,
      missingPage: typeof missingPage === "function" ? missingPage : null
    });
// END MANAGED SHOP COLLECTIONS
