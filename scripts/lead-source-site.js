// Where a visit started, on every website and on the platform: the small script that remembers it in the visitor's browser
// until the tab closes, the one check every value from a browser passes, the one set of rules that names the source, and
// the words an owner reads (docs/get-found/lead-source.md).
//
// This file ships into every website (scripts/lead-source-site.js there) and the platform imports the same one, so a
// website's email and the platform's list can never name a source differently. It imports nothing.
//
// What travels: { v, p: page, f: first page, r: referring host ("self" for the website's own), u: campaign tags,
// a: whose ad was clicked, c: ad click codes }, as one URL-encoded JSON header (x-ww-source) on the calls the website's own
// pages make, or a hidden field (ww_source) in a form the browser sends by itself. Everything in it is the visitor's
// browser's word: a value of the wrong shape is dropped, never repaired, and nothing here may stop a form.
//
// Never kept: an IP address, the pages between the first and this one, or anything about a visitor who does nothing.
// Global Privacy Control: the source is remembered, no ad click code is. Europe: nothing is stored and no click code is read.

export const LEAD_SOURCE_VERSION = 1;
export const LEAD_SOURCE_PATH = "/_ww/source.js";
export const LEAD_SOURCE_HEADER = "x-ww-source";
export const LEAD_SOURCE_FIELD = "ww_source";
export const SOURCE_KINDS = Object.freeze(["google_search", "google_ad", "bing_search", "facebook", "instagram", "meta_ad", "chatgpt",
  "ai_assistant", "email", "ad", "other_site", "direct", "unknown"]);
export const CLICK_KEYS = Object.freeze(["gclid", "gbraid", "wbraid", "fbclid", "msclkid", "oppref"]);
export const UTM_KEYS = Object.freeze(["source", "medium", "campaign", "term", "content"]);
const PLATFORMS = ["google", "meta", "bing", "chatgpt"];
const MOST = 6000;

// ── The check ─────────────────────────────────────────────────────────────────────────────────────────────────────
const PATH = /^\/(?!\/)[A-Za-z0-9._~%/+,@:-]{0,199}$/;
// A path that carries a key or an address (an invitation's code, an account's link) names a person, not a page.
const PRIVATE_PATH = /@|%40|[0-9a-f]{16,}|[A-Za-z0-9_]{32,}/i;
const HOST = /^(?=.{3,120}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
// Letters of any language, digits and plain marks. No @, so an email address a mailing tool put in a tag is dropped.
const TAG = /^[\p{L}\p{N}][\p{L}\p{N} ._~+:|/()&-]{0,99}$/u;
const CLICK = { gclid: /^[A-Za-z0-9_-]{8,512}$/, gbraid: /^[A-Za-z0-9_-]{8,512}$/, wbraid: /^[A-Za-z0-9_-]{8,512}$/, fbclid: /^[A-Za-z0-9_-]{8,512}$/,
  msclkid: /^[A-Za-z0-9_-]{8,100}$/, oppref: /^[A-Za-z0-9_=-]{8,1024}$/ };

const plainObject = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : null);
const own = (object, key) => (Object.hasOwn(object, key) && typeof object[key] === "string" ? object[key] : "");
const pagePath = (value) => (typeof value === "string" && PATH.test(value) && !PRIVATE_PATH.test(value) ? value : null);

// Use the visitor request for website events. Never trust the hidden field to provide a browser.
export const metaBrowser = (value) => typeof value === "string" && /^Mozilla\/5\.0 [\x20-\x7e]{5,480}$/.test(value) && !/[@<>]/.test(value) ? value : "";
function fromWebsite(raw, request) {
  const checked = readSource(raw, { noClicks: refusesClicks(request) });
  if (checked?.click?.fbclid) {
    const browser = metaBrowser(request?.headers?.get?.("user-agent"));
    if (browser && Object.keys(checked.click).length === 1) checked.browser = browser;
    else delete checked.browser;
  }
  return checked;
}

// The facts as they may be kept, or null when there are none to read. `noClicks` takes every ad click code out.
export function readSource(raw, { noClicks = false } = {}) {
  try {
    let value = raw;
    if (typeof raw === "string") {
      if (!raw || raw.length > MOST) return null;
      value = JSON.parse(raw.startsWith("{") ? raw : decodeURIComponent(raw));
    }
    value = plainObject(value);
    if (!value || value.v !== 1) return null;
    const utm = {}, click = {};
    const tags = plainObject(value.u) || {}, clicks = plainObject(value.c) || {};
    for (const key of UTM_KEYS) if (TAG.test(own(tags, key))) utm[key] = own(tags, key);
    if (!noClicks) for (const key of CLICK_KEYS) if (CLICK[key].test(own(clicks, key))) click[key] = own(clicks, key);
    const referrer = own(value, "r").toLowerCase();
    return {
      page: pagePath(own(value, "p")), firstPage: pagePath(own(value, "f")),
      // "self" says nothing about where the visit came from, and so does a referrer of the wrong shape.
      referrer: !referrer ? null : HOST.test(referrer) ? referrer : "self",
      utm: Object.keys(utm).length ? utm : null, click: Object.keys(click).length ? click : null,
      ...(click.fbclid && Object.keys(click).length === 1 && metaBrowser(value.b) ? { browser: value.b } : {}),
      adBy: PLATFORMS.includes(value.a) ? value.a : null
    };
  } catch { return null; }
}

// The facts back as the header the website's server sends on.
export function sourceHeader(source) {
  if (!source) return "";
  const text = encodeURIComponent(JSON.stringify({ v: 1, ...(source.click?.fbclid && metaBrowser(source.browser) ? { b: source.browser } : {}), ...(source.page ? { p: source.page } : {}), ...(source.firstPage ? { f: source.firstPage } : {}),
    ...(source.referrer ? { r: source.referrer } : {}), ...(source.utm ? { u: source.utm } : {}), ...(source.adBy ? { a: source.adBy } : {}), ...(source.click ? { c: source.click } : {}) }));
  return text.length <= MOST ? text : source.browser ? sourceHeader({ ...source, browser: null }) : "";
}

// ── The rules ─────────────────────────────────────────────────────────────────────────────────────────────────────
const under = (host, ...names) => names.some((name) => host === name || host.endsWith(`.${name}`));
const GOOGLE = /^(?:[a-z0-9-]+\.)*google\.(?:com|[a-z]{2}|com?\.[a-z]{2})$/;
function hostKind(host) {
  if (under(host, "chatgpt.com", "chat.openai.com")) return "chatgpt";
  if (under(host, "claude.ai", "perplexity.ai", "gemini.google.com", "bard.google.com", "copilot.microsoft.com", "copilot.com", "meta.ai", "grok.com", "poe.com",
    "you.com", "chat.deepseek.com", "chat.mistral.ai")) return "ai_assistant";
  if (under(host, "mail.google.com", "outlook.live.com", "outlook.office.com", "outlook.office365.com", "mail.yahoo.com", "mail.aol.com", "mail.proton.me")
    || host === "com.google.android.gm" || host === "com.microsoft.office.outlook") return "email";
  if (under(host, "googleadservices.com", "doubleclick.net", "googlesyndication.com")) return "google_ad";
  if (host === "com.google.android.googlequicksearchbox") return "google_search";
  if (GOOGLE.test(host)) return /^(?:(?:www|m|maps|images|news)\.)?google\./.test(host) ? "google_search" : "other_site";
  if (under(host, "bing.com")) return "bing_search";
  if (under(host, "instagram.com") || host === "com.instagram.android") return "instagram";
  if (under(host, "facebook.com", "fb.com", "fb.me", "messenger.com") || host === "com.facebook.katana" || host === "com.facebook.orca") return "facebook";
  return "other_site";
}
const PAID = /^(?:cpc|ppc|cpm|cpv|cpa|paid|paid[ _-]?(?:search|social|ad|ads|media|video)|(?:search|social|display)[ _-]?(?:paid|ads?)|display|banner|retargeting|remarketing|ads?|sponsored)$/i;
const tagSource = (value) => {
  const said = String(value || "").toLowerCase().replace(/^www\./, "");
  if (/^(?:google|adwords|google[ _-]?ads|google\.com|gmb|gbp|google[ _-]?(?:business|my[ _-]?business|maps))$/.test(said)) return "google";
  if (/^(?:bing|microsoft|bing\.com|bing[ _-]?ads|microsoft[ _-]?ads)$/.test(said)) return "bing";
  if (/^(?:ig|instagram|instagram\.com)$/.test(said)) return "instagram";
  if (/^(?:fb|facebook|facebook\.com|meta|an|msg|messenger|facebook[ _-]?ads|meta[ _-]?ads)$/.test(said)) return "facebook";
  if (/^(?:chatgpt|chatgpt\.com|openai|chat\.openai\.com)$/.test(said)) return "chatgpt";
  if (/^(?:perplexity|perplexity\.ai|claude|claude\.ai|gemini|gemini\.google\.com|copilot|copilot\.com|copilot\.microsoft\.com)$/.test(said)) return "ai";
  if (/^(?:newsletter|email|e-mail|mailchimp|campaign[ _-]?monitor|klaviyo|constant[ _-]?contact)$/.test(said)) return "email";
  return "";
};
const AD = { google: ["google_ad", "google"], bing: ["ad", "bing"], instagram: ["meta_ad", "meta"], facebook: ["meta_ad", "meta"], chatgpt: ["ad", "chatgpt"] };
const PLAIN = { google: "google_search", bing: "bing_search", instagram: "instagram", facebook: "facebook", chatgpt: "chatgpt", ai: "ai_assistant", email: "email" };

// What brought the visit: { kind, platform, referrerHost }. An ad's click code wins over everything, then the campaign tags
// on the address, then the referring site. Google and Bing put their code on ads only; Facebook and Instagram put theirs on every
// link people tap, so it makes an ad only beside a paid tag, and otherwise says Facebook or Instagram.
export function classifySource({ referrer = "", utm = null, click = null, adBy = null, firstPage = null, ownHosts = [] } = {}) {
  let host = String(referrer || "").trim().toLowerCase();
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(host)) host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").split(/[/?#]/)[0].split("@").at(-1);
  host = host.replace(/:\d+$/, "");
  const bare = (name) => String(name || "").toLowerCase().replace(/^www\./, "");
  const self = host === "self" || (Boolean(host) && ownHosts.some((name) => bare(name) === bare(host)));
  if (self || !HOST.test(host)) host = "";
  const code = click || {}, tags = utm || {};
  const paid = PAID.test(String(tags.medium || "").trim()), said = tagSource(tags.source);
  const named = host ? hostKind(host) : "";
  const is = (kind, platform = null) => ({ kind, platform, referrerHost: host || null });

  if (code.gclid || code.gbraid || code.wbraid || adBy === "google") return is("google_ad", "google");
  if (code.msclkid || adBy === "bing") return is("ad", "bing");
  if (code.oppref || adBy === "chatgpt") return is("ad", "chatgpt");
  if (code.fbclid || adBy === "meta") {
    if (paid) return is("meta_ad", "meta");
    return is(said === "instagram" || (!["facebook"].includes(said) && named === "instagram") ? "instagram" : "facebook", code.fbclid ? "meta" : null);
  }
  if (paid) {
    const ad = AD[said] || AD[{ google_search: "google", google_ad: "google", bing_search: "bing", facebook: "facebook", instagram: "instagram", chatgpt: "chatgpt" }[named]];
    return ad && (said || !tags.source) ? is(...ad) : is("ad");
  }
  if (/^e-?mail$|^newsletter$/i.test(String(tags.medium || "").trim())) return is("email");
  if (said) return is(PLAIN[said]);
  if (named === "google_ad") return is("google_ad", "google");
  if (named) return is(named);
  // No referrer: typed, saved or scanned. The website's own page as referrer, or tags nobody recognises, say nothing.
  if (self || tags.source || tags.medium || tags.campaign) return is("unknown");
  return is(firstPage ? "direct" : "unknown");
}

// The source of one checked set of facts (readSource).
export function sourceOf(source, ownHosts = []) {
  return source ? classifySource({ referrer: source.referrer || "", utm: source.utm, click: source.click, adBy: source.adBy, firstPage: source.firstPage || source.page, ownHosts })
    : { kind: "unknown", platform: null, referrerHost: null };
}

// ── The words ─────────────────────────────────────────────────────────────────────────────────────────────────────
// The email's line is English on every website, as every other line of it is (scripts/contact-form-lib.mjs).
const CAME = Object.freeze({
  google_search: "Came from Google search.", google_ad: "Came from a Google ad.", bing_search: "Came from Bing search.", facebook: "Came from Facebook.",
  instagram: "Came from Instagram.", meta_ad: "Came from a Facebook or Instagram ad.", chatgpt: "Came from ChatGPT.", ai_assistant: "Came from an AI assistant.",
  email: "Came from your email.", ad: "Came from an ad.", other_site: "Came from another website.", direct: "Came straight to the website."
});
export function sourceLine(source, ownHosts = []) {
  if (!source) return "";
  const { kind, referrerHost } = sourceOf(source, ownHosts);
  const came = kind === "other_site" && referrerHost ? `Came from another website (${referrerHost}).` : CAME[kind] || "";
  return [came, source.firstPage ? `First page: ${source.firstPage}` : ""].filter(Boolean).join(" ");
}
// The line read back: { kind, referrerHost, firstPage }, or null for a line that is not exactly one sourceLine writes.
export function readSourceLine(line) {
  const text = String(line ?? "");
  const [, start, page] = /^(.*?)(?:(?:^| )First page: (\S+))?$/.exec(text) || [];
  if (!text || start === undefined || (page !== undefined && !pagePath(page))) return null;
  const site = /^Came from another website \(([a-z0-9.-]+)\)\.$/.exec(start);
  const kind = site && HOST.test(site[1]) ? "other_site" : start ? Object.keys(CAME).find((key) => CAME[key] === start) : page ? "unknown" : "";
  return kind ? { kind, referrerHost: kind === "other_site" && site ? site[1] : null, firstPage: page || null } : null;
}

// ── Europe and Global Privacy Control ─────────────────────────────────────────────────────────────────────────────
// The EU, the EEA, the United Kingdom, Switzerland, and the territories that follow their rules.
const EUROPE = new Set(("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH "
  + "AX GF GP MF MQ RE YT GI GG JE IM").split(" "));
// true, false, or null when Cloudflare does not say (a Tor exit, a local run): the script then goes by the clock's zone.
export function inEurope(request) {
  const country = String(request?.cf?.country || request?.headers?.get?.("cf-ipcountry") || "").toUpperCase();
  return /^[A-Z]{2}$/.test(country) && country !== "XX" ? EUROPE.has(country) : null;
}
// No ad click code is taken from this visitor, whatever their browser sent.
export const refusesClicks = (request) => request?.headers?.get?.("sec-gpc") === "1" || inEurope(request) === true;

// The request with its source checked, before anything else on the website reads it. Every call the website's server
// makes on to the platform then only has to pass the header along.
export function withCheckedSource(request) {
  try {
    const raw = request.headers.get(LEAD_SOURCE_HEADER);
    if (raw === null) return request;
    const checked = sourceHeader(fromWebsite(raw, request));
    const headers = new Headers(request.headers);
    if (checked) headers.set(LEAD_SOURCE_HEADER, checked); else headers.delete(LEAD_SOURCE_HEADER);
    return new Request(request, { headers });
  } catch { return request; }
}
// Takes the hidden field out of a sent form (it is not part of what the visitor wrote) and answers the facts, from it or
// from the header. The field is always removed, so a form never fails for carrying it.
export function takeSource(body, request) {
  let raw = "";
  if (plainObject(body) && Object.hasOwn(body, LEAD_SOURCE_FIELD)) {
    raw = body[LEAD_SOURCE_FIELD];
    delete body[LEAD_SOURCE_FIELD];
  }
  try {
    return fromWebsite(request?.headers?.get?.(LEAD_SOURCE_HEADER) || (typeof raw === "string" ? raw : ""), request);
  } catch { return null; }
}
export const passSource = (source) => {
  const text = sourceHeader(source);
  return text ? { [LEAD_SOURCE_HEADER]: text } : {};
};
// The checked header of a request (withCheckedSource), to send on as it is.
export const passSourceOf = (request) => {
  const text = request?.headers?.get?.(LEAD_SOURCE_HEADER) || "";
  return text && text.length <= MOST && /^[\x21-\x7e]+$/.test(text) ? { [LEAD_SOURCE_HEADER]: text } : {};
};

// ── In the visitor's browser ──────────────────────────────────────────────────────────────────────────────────────
// Written as text, never as a function's source (a bundler would add calls to helpers the page does not have). It shows
// nothing, waits for nothing, and leaves everything as it was when anything at all goes wrong.
const SCRIPT = String.raw`(function () {
  try {
    if (window.wwSource) return;
    window.wwSource = true;
    var KEY = "ww-source", CLICKS = ["gclid", "gbraid", "wbraid", "fbclid", "msclkid", "oppref"], TAGS = ["source", "medium", "campaign", "term", "content"];
    var BY = { gclid: "google", gbraid: "google", wbraid: "google", fbclid: "meta", msclkid: "bing", oppref: "chatgpt" };
    var CALLS = /^\/(?:api\/(?:contact|subscribe|join|checkout|rsvp\/save)|_account\/api\/bookings|_ww\/messages\/send)\/?$/;
    var FORMS = /^\/api\/(?:contact|subscribe|join)\/?$/;
    var quiet = navigator.globalPrivacyControl === true;
    function europe() {
      if (country !== null) return country;
      var zone = "";
      try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
      return !zone || /^(?:Europe\/|Arctic\/|Atlantic\/(?:Azores|Canary|Faeroe|Faroe|Jan_Mayen|Madeira|Reykjavik)$|Africa\/Ceuta$|Asia\/(?:Famagusta|Nicosia)$|America\/(?:Cayenne|Guadeloupe|Marigot|Martinique)$|Indian\/(?:Mayotte|Reunion)$|GB|Eire$|WET$|CET$|MET$|EET$|Iceland$|Poland$|Portugal$)/.test(zone);
    }
    var inEurope = europe();
    function from() {
      var said = document.referrer || "", host = "";
      if (said) { host = (/^[a-z][a-z0-9+.-]*:\/\/(?:[^\/?#@]*@)?([^\/?#:]+)/i.exec(said) || [])[1] || ""; }
      host = host.toLowerCase();
      if (host && host.replace(/^www\./, "") === location.hostname.toLowerCase().replace(/^www\./, "")) return "self";
      if (!host) {
        var agent = navigator.userAgent || "";
        if (/\bInstagram\b/.test(agent)) return "instagram.com";
        if (/\bFBA[NV]\b/.test(agent)) return "facebook.com";
      }
      return host;
    }
    function here() {
      var asked = new URLSearchParams(location.search), out = { f: location.pathname, r: from(), u: {}, c: {} };
      TAGS.forEach(function (name) { var value = asked.get("utm_" + name); if (value) out.u[name] = value.slice(0, 101); });
      if (!inEurope) CLICKS.forEach(function (name) {
        var value = asked.get(name);
        if (!value) return;
        if (!out.a) out.a = BY[name];
        if (!quiet && value.length <= 1024) out.c[name] = value;
      });
      return out;
    }
    function tagged(facts) { return Boolean(facts.a || Object.keys(facts.u).length); }
    var now = here(), kept = null;
    if (inEurope) {
      if (now.r === "self" && !tagged(now)) delete now.f;
      kept = now;
    } else {
      try { kept = JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (e) {}
      if (!kept || typeof kept !== "object" || (now.r !== "self" && tagged(now))) {
        kept = now;
        try { sessionStorage.setItem(KEY, JSON.stringify(kept)); } catch (e) {}
      }
    }
    function facts() {
      var out = { v: 1, p: location.pathname, f: kept.f, r: kept.r, u: kept.u, a: kept.a };
      if (!quiet && !inEurope) out.c = kept.c;
      var text = encodeURIComponent(JSON.stringify(out));
      return text.length <= 6000 ? text : "";
    }
    function ours(address, which) {
      var url = new URL(address, location.href);
      return url.origin === location.origin && which.test(url.pathname);
    }
    var send = window.fetch;
    if (typeof send === "function") window.fetch = function (input, init) {
      try {
        var method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
        var address = typeof input === "string" ? input : input && (input.url || input.href);
        // The booking page asks for times and prices the same way it books: only the booking itself is something they did.
        var asking = /^\/_account\//.test(address ? new URL(address, location.href).pathname : "") && !/"action"\s*:\s*"reserve"/.test(String((init && init.body) || ""));
        if (method === "POST" && address && !asking && ours(address, CALLS)) {
          var text = facts();
          if (text) {
            var headers = new Headers((init && init.headers) || (input && typeof input === "object" && input.headers) || undefined);
            headers.set("x-ww-source", text);
            return send.call(window, input, Object.assign({}, init, { headers: headers }));
          }
        }
      } catch (e) {}
      return send.apply(window, arguments);
    };
    window.addEventListener("submit", function (event) {
      try {
        var form = event.target;
        if (event.defaultPrevented || !form || !form.getAttribute || String(form.getAttribute("method") || "").toLowerCase() !== "post") return;
        if (!ours((event.submitter && event.submitter.getAttribute("formaction")) || form.getAttribute("action") || "", FORMS)) return;
        var field = form.querySelector('input[type="hidden"][name="ww_source"]'), text = facts();
        if (!text) return;
        if (!field) { field = document.createElement("input"); field.type = "hidden"; field.name = "ww_source"; form.appendChild(field); }
        field.value = text;
      } catch (e) {}
    });
  } catch (e) {}
})();
`;
export const leadSourceScript = (europe = null) => `(function () { var country = ${europe === true ? "true" : europe === false ? "false" : "null"};\n${SCRIPT}})();\n`;

// The script's address answers for one visitor (it says whether they are in Europe), so nobody but their own browser may
// keep it. The page itself stays the same for everybody and can be cached as it always was.
export function leadSourceAsset(request) {
  if (new URL(request.url).pathname !== LEAD_SOURCE_PATH || !["GET", "HEAD"].includes(request.method)) return null;
  return new Response(request.method === "HEAD" ? null : leadSourceScript(inEurope(request)), { headers: {
    "content-type": "text/javascript; charset=utf-8", "cache-control": "private, max-age=600", "x-content-type-options": "nosniff", "x-ww-source-version": String(LEAD_SOURCE_VERSION), "x-ww-meta-website": "1" } });
}

// A website's own privacy page gains one paragraph, unless it already has it (as it does for its forms' spam check,
// scripts/form-check-rewriter.js).
const PRIVACY_PATH = /(?:^|\/)(?:privacy|privacy-policy|privacy-notice|gizlilik|gizlilik-politikasi|privacidad|politica-de-privacidad|aviso-de-privacidad)(?:\.html)?\/?$/i;
export const LEAD_SOURCE_PRIVACY = Object.freeze({
  en: "When you send a form, sign up, reply to an invitation, book or order on this website, we also receive how you found it: the website or ad that brought you here, the first page you opened and the page you were on. Your browser keeps this only until you close the tab, and it is not sent if you do none of these things. We also keep a scrambled form of your email address or phone number, different for every website and impossible to read back, so a returning person can be told from a new one. If you came from an ad, we may tell the company that showed it (such as Google or Meta) that the visit led to an inquiry, a booking or a sale, with its time, its value and the ad's click code. We never send them your name, contact details or message. If your browser sends the Global Privacy Control signal, or you are in the European Economic Area, the United Kingdom or Switzerland, no ad click code is kept or shared. You can opt out of personalized ads at aboutads.info/choices. We delete these records after 13 months. We also keep daily totals of visits (by page, where visitors came from, type of device, hour and country) for as long as this website is hosted where it is now. We keep monthly totals of how many people got in touch, how, and where they came from, for just as long; neither holds anything about any one person. For eligible Facebook and Instagram ad results we may also send Meta the website address and your browser’s user agent. We keep the user agent with the click code for up to 90 days.",
  es: "Cuando envías un formulario, te registras, respondes a una invitación, reservas o haces un pedido en este sitio web, también recibimos cómo lo encontraste: el sitio web o el anuncio que te trajo, la primera página que abriste y la página en la que estabas. Tu navegador guarda esto solo hasta que cierras la pestaña, y no se envía si no haces ninguna de estas cosas. También guardamos una forma codificada de tu correo electrónico o número de teléfono, distinta para cada sitio web e imposible de volver a leer, para distinguir a una persona que regresa de una nueva. Si llegaste por un anuncio, podemos decirle a la empresa que lo mostró (como Google o Meta) que la visita llevó a una consulta, una reserva o una venta, con su hora, su valor y el código de clic del anuncio. Nunca les enviamos tu nombre, tus datos de contacto ni tu mensaje. Si tu navegador envía la señal Global Privacy Control, o estás en el Espacio Económico Europeo, el Reino Unido o Suiza, no se guarda ni se comparte ningún código de clic. Puedes rechazar los anuncios personalizados en aboutads.info/choices. Eliminamos estos registros después de 13 meses. También guardamos totales diarios de visitas (por página, de dónde llegaron los visitantes, tipo de dispositivo, hora y país) mientras este sitio web siga alojado donde está ahora. Durante el mismo tiempo guardamos totales mensuales de cuántas personas se pusieron en contacto, cómo y desde dónde llegaron; ninguno contiene nada sobre una persona en particular. Para resultados de anuncios de Facebook e Instagram que cumplan los requisitos, también podemos enviar a Meta la dirección del sitio y el agente de usuario del navegador. Guardamos este último con el código de clic hasta 90 días.",
  tr: "Bu web sitesinde bir form gönderdiğinizde, kaydolduğunuzda, bir davete yanıt verdiğinizde, rezervasyon yaptığınızda veya sipariş verdiğinizde, siteyi nasıl bulduğunuzu da alırız: sizi buraya getiren web sitesi veya reklam, açtığınız ilk sayfa ve bulunduğunuz sayfa. Tarayıcınız bunu yalnızca sekmeyi kapatana kadar saklar; bunlardan hiçbirini yapmazsanız gönderilmez. Ayrıca, daha önce gelmiş bir kişiyi yeni bir kişiden ayırt edebilmek için e-posta adresinizin veya telefon numaranızın her web sitesinde farklı olan ve geri okunamayan karıştırılmış bir biçimini saklarız. Bir reklamdan geldiyseniz, reklamı gösteren şirkete (Google veya Meta gibi) ziyaretin bir talep, rezervasyon veya satışla sonuçlandığını; zamanı, değeri ve reklamın tıklama koduyla birlikte bildirebiliriz. Adınızı, iletişim bilgilerinizi veya mesajınızı onlara asla göndermeyiz. Tarayıcınız Global Privacy Control sinyali gönderiyorsa ya da Avrupa Ekonomik Alanı, Birleşik Krallık veya İsviçre'deyseniz hiçbir reklam tıklama kodu saklanmaz veya paylaşılmaz. Kişiselleştirilmiş reklamları aboutads.info/choices adresinden reddedebilirsiniz. Bu kayıtları 13 ay sonra sileriz. Ayrıca bu web sitesi şu anki yerinde barındırıldığı sürece günlük ziyaret toplamlarını (sayfaya, ziyaretçilerin nereden geldiğine, cihaz türüne, saate ve ülkeye göre) tutarız. Kaç kişinin iletişime geçtiğine, bunu nasıl yaptığına ve nereden geldiğine ilişkin aylık toplamları da aynı süre boyunca tutarız; ikisi de tek bir kişi hakkında hiçbir bilgi içermez. Uygun Facebook ve Instagram reklam sonuçları için site adresini ve tarayıcının kullanıcı aracısı bilgisini de Meta ile paylaşabiliriz. Bu bilgiyi tıklama koduyla birlikte en fazla 90 gün saklarız."
});

// The script on a page, and the paragraph on a privacy page.
export function addLeadSource(response, { pathname = "/", script = true } = {}) {
  if (typeof HTMLRewriter === "undefined" || !response?.ok || !String(response.headers?.get?.("content-type") || "").includes("text/html")) return response;
  let placed = false, language = "en", mains = 0, said = false;
  const rewriter = new HTMLRewriter();
  if (script) rewriter.on("head", { element(element) {
    if (placed) return;
    placed = true;
    element.append(`<script src="${LEAD_SOURCE_PATH}?v=${LEAD_SOURCE_VERSION}" defer></script>`, { html: true });
  } });
  if (PRIVACY_PATH.test(pathname)) rewriter
    .on("html", { element(element) { language = String(element.getAttribute("lang") || "en").toLowerCase().slice(0, 2); } })
    .on(".ww-source-privacy", { element() { said = true; } })
    .on("main", { element(element) {
      if (mains++) return;
      element.onEndTag((end) => { if (!said) end.before(`<p class="ww-source-privacy">${LEAD_SOURCE_PRIVACY[language] || LEAD_SOURCE_PRIVACY.en}</p>`, { html: true }); });
    } });
  return rewriter.transform(response);
}
