// Messages' box on the website (docs/email/visitor-messages-plan.md; the platform's side is src/email/site-messages.js).
// The platform publishes site-integrations/<site>/messages.json while the owner has the box on; this adds the Message us
// button to the website's pages, serves the box's script from the website's own address (so a strict
// Content-Security-Policy, 'self', still allows it), and carries the box's two calls to the platform with the website's
// id: /_ww/messages/thread (GET, the visitor's conversation) and /_ww/messages/send (POST, what they wrote).
//
// The box keeps a random key in the visitor's browser; the platform stores only its hash and finds the conversation by
// it, so a visitor sees the answers again on any page, and no one else does. The visitor gives an email address, which
// the answers also go to. Nothing here is the owner's: the owner answers by email or from the dashboard.
//
// Once they have written, the box offers "Get a notification when we reply" where the browser can show one (not in an
// iPhone or iPad Safari tab, whose way is email): /_ww/messages/sw.js is the website's service worker for it (scope
// /_ww/messages/, so it touches none of the website's pages), and /_ww/messages/notify carries the subscription to the
// platform (docs/email/visitor-messages-plan.md, "Notifications on the phone and the computer").

// 1: the button, the box and its two calls. 3: answers show without a reload. 4: a notification of the answer on the
// visitor's device (/_ww/messages/sw.js). 5: automatic replies. 6: what was typed while a message was going stays, and
// a translated answer says so. 7: a conversation of 100 lines or more still shows new ones.
import { SITE_HIDE_SOURCE } from "./site-hide.js";
import { passSourceOf } from "./lead-source-site.js";
export const MESSAGES_RENDER_VERSION = 7;
export const MESSAGES_SCRIPT_PATH = "/_ww/messages.js";
export const MESSAGES_API_PREFIX = "/_ww/messages/";
export const MESSAGES_WORKER_PATH = "/_ww/messages/sw.js";
const PLATFORM_ORIGINS = ["https://jaybirddigital.com", "https://dev.jaybirddigital.com", "https://wheelerswebsites-staging.jaybirddigital.workers.dev"];
const PLATFORM_PATH = "/api/site-messages/visitor";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VISITOR_KEY = /^[A-Za-z0-9_-]{32,64}$/;
const SIGN_IN = /^Bearer [A-Za-z0-9._~+/=-]{20,4096}$/;
// Pages the box is not on: paying, the visitor's own account, the website's web app, the sign-up pages.
const NOT_ON = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:_account|_app|_join|cart|checkout)(?:\/|$)/i;
const MAX_BODY = 20000;

export function parseMessages(text) {
  try {
    const value = JSON.parse(text || "{}");
    return { enabled: value?.boxEnabled === true, label: String(value?.label || "").replace(/[\u0000-\u001f\u007f<>"&]/g, "").trim().slice(0, 40) };
  } catch { return { enabled: false, label: "" }; }
}

export const messagesShownOn = (pathname) => !NOT_ON.test(String(pathname || "/"));

// The button's script at the end of the page, once. The box draws itself from it.
export function addMessagesBox(response, settings, { pathname = "/" } = {}) {
  if (!settings?.enabled || typeof HTMLRewriter === "undefined" || !messagesShownOn(pathname)) return response;
  if (!response?.ok || !String(response.headers?.get?.("content-type") || "").includes("text/html")) return response;
  let placed = false;
  const label = settings.label ? ` data-label="${settings.label}"` : "";
  return new HTMLRewriter().on("body", { element(element) {
    if (placed) return;
    placed = true;
    element.append(`<script src="${MESSAGES_SCRIPT_PATH}?v=${MESSAGES_RENDER_VERSION}" defer data-ww-messages${label}></script>`, { html: true });
  } }).transform(response);
}

export function messagesAsset(request) {
  const pathname = new URL(request.url).pathname;
  if (!["GET", "HEAD"].includes(request.method) || ![MESSAGES_SCRIPT_PATH, MESSAGES_WORKER_PATH].includes(pathname)) return null;
  const worker = pathname === MESSAGES_WORKER_PATH;
  return new Response(request.method === "HEAD" ? null : worker ? MESSAGES_WORKER_SOURCE : MESSAGES_RUNTIME_SOURCE, { headers: { "content-type": "text/javascript; charset=utf-8",
    // A service worker is checked for a newer copy each time the browser looks; the box's script may wait five minutes.
    "cache-control": worker ? "no-cache" : "public, max-age=300, stale-while-revalidate=86400", "x-ww-messages": String(MESSAGES_RENDER_VERSION), "x-content-type-options": "nosniff" } });
}

const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

// The box's calls, carried to the platform. Null for any other address.
export async function serveMessagesApi(request, { siteId, platformOrigin, settings }) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(MESSAGES_API_PREFIX)) return null;
  if (!UUID.test(String(siteId || "")) || !PLATFORM_ORIGINS.includes(platformOrigin) || !settings?.enabled) return answer({ error: "Messages are not open on this website." }, 404);
  const which = url.pathname.slice(MESSAGES_API_PREFIX.length);
  const client = String(request.headers.get("cf-connecting-ip") || "").slice(0, 60);
  // A visitor signed in to the website's customer account: their sign-in goes on, so the platform knows who they are.
  // Nothing else of theirs does (no cookie).
  const signIn = SIGN_IN.test(request.headers.get("authorization") || "") ? request.headers.get("authorization") : "";
  const headers = { accept: "application/json", "x-ww-site-id": siteId, ...(client ? { "x-ww-client-ip": client } : {}), ...(signIn ? { authorization: signIn } : {}) };
  let init;
  const destination = new URL(PLATFORM_PATH, platformOrigin);
  if (which === "thread" && request.method === "GET") {
    const key = url.searchParams.get("key") || "";
    if (!VISITOR_KEY.test(key) && !signIn) return answer({ conversation: null, messages: [], account: null });
    if (VISITOR_KEY.test(key)) destination.searchParams.set("key", key);
    init = { method: "GET", headers };
  } else if ((which === "send" || which === "notify") && request.method === "POST") {
    // Only the box's own JSON: a form posted from another website cannot send it.
    if (!/^application\/json\b/i.test(request.headers.get("content-type") || "")) return answer({ error: "Send JSON data." }, 415);
    const body = await request.text();
    if (body.length > MAX_BODY) return answer({ error: "Your message is too long." }, 413);
    init = { method: "POST", headers: { ...headers, "content-type": "application/json", ...(which === "send" ? passSourceOf(request) : {}) }, body };
  } else {
    return answer({ error: "There is nothing at this address." }, 404);
  }
  try {
    const upstream = await fetch(destination, { ...init, redirect: "manual", signal: AbortSignal.timeout(20000) });
    if (!/json/i.test(upstream.headers.get("content-type") || "") || (upstream.status >= 300 && upstream.status < 400)) {
      await upstream.body?.cancel();
      return answer({ error: "Your message could not be sent. Try again in a moment." }, 503);
    }
    return new Response(upstream.body, { status: upstream.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  } catch {
    return answer({ error: "Your message could not be sent. Try again in a moment." }, 503);
  }
}

// The website's service worker for the answers' notifications: it shows one, and a tap opens the box on the answer, in
// a page of the website already open or a new one at the page the visitor wrote from.
export const MESSAGES_WORKER_SOURCE = String.raw`self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (event) { event.waitUntil(self.clients.claim()); });
function target(value) {
  try { var url = new URL(String(value || "/"), self.location.origin); if (url.origin === self.location.origin) return url.href; } catch (e) {}
  return new URL("/#ww-messages", self.location.origin).href;
}
self.addEventListener("push", function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data ? event.data.text() : "" }; }
  event.waitUntil(self.registration.showNotification(String(data.title || self.location.hostname).slice(0, 120), {
    body: String(data.body || "").slice(0, 300), tag: data.tag ? String(data.tag).slice(0, 64) : undefined, data: { url: target(data.url) } }));
});
self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var url = new URL(target(event.notification.data && event.notification.data.url));
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (windows) {
    var open = null;
    for (var i = 0; i < windows.length; i++) { if (new URL(windows[i].url).pathname === url.pathname) { open = windows[i]; break; } }
    open = open || windows[0];
    if (!open) return self.clients.openWindow(url.href);
    return open.focus().then(function () { open.postMessage({ type: "ww-messages-open" }); });
  }));
});`;

// The box itself, in the visitor's browser. Words in the page's language (its <html lang>), English otherwise.
export const MESSAGES_RUNTIME_SOURCE = String.raw`(function () {${SITE_HIDE_SOURCE}
  if (window.__wwMessages) return;
  window.__wwMessages = true;
  var tag = document.querySelector("script[data-ww-messages]");
  var WORDS = {
    en: { open: "Message us", title: "Send us a message", intro: "We answer by email, and here while you are on the website.", name: "Your name (optional)", email: "Your email",
      message: "Message", send: "Send", sending: "Sending…", sent: "Sent. We will answer by email, and here while you are on the website.", failed: "Your message could not be sent. Try again in a moment.",
      close: "Close", you: "You", them: "Answer", to: "Answers go to", change: "Change", signedIn: "Signed in as", fresh: "New answer", empty: "Write your message.", noEmail: "Enter your email address, so the answer can reach you.",
      notify: "Get a notification when we reply", later: "Not now", notifyOn: "Done. We will let you know on this device when we reply.", notifyFailed: "Notifications could not be turned on in this browser. We will still answer by email.", auto: "Automatic reply", from: "From", translated: "Translated automatically" },
    es: { open: "Escríbenos", title: "Envíanos un mensaje", intro: "Te respondemos por correo, y aquí mientras estés en la web.", name: "Tu nombre (opcional)", email: "Tu correo",
      message: "Mensaje", send: "Enviar", sending: "Enviando…", sent: "Enviado. Te responderemos por correo, y aquí mientras estés en la web.", failed: "No se pudo enviar tu mensaje. Inténtalo de nuevo en un momento.",
      close: "Cerrar", you: "Tú", them: "Respuesta", to: "Las respuestas van a", change: "Cambiar", signedIn: "Has iniciado sesión como", fresh: "Nueva respuesta", empty: "Escribe tu mensaje.", noEmail: "Escribe tu correo para que te llegue la respuesta.",
      notify: "Recibe un aviso cuando respondamos", later: "Ahora no", notifyOn: "Listo. Te avisaremos en este dispositivo cuando respondamos.", notifyFailed: "No se pudieron activar los avisos en este navegador. Igual te responderemos por correo.", auto: "Respuesta automática", from: "De", translated: "Traducido automáticamente" },
    tr: { open: "Bize yazın", title: "Bize mesaj gönderin", intro: "E-postayla, siz sitedeyken de burada yanıt veriyoruz.", name: "Adınız (isteğe bağlı)", email: "E-posta adresiniz",
      message: "Mesaj", send: "Gönder", sending: "Gönderiliyor…", sent: "Gönderildi. E-postayla, siz sitedeyken de burada yanıt vereceğiz.", failed: "Mesajınız gönderilemedi. Biraz sonra yeniden deneyin.",
      close: "Kapat", you: "Siz", them: "Yanıt", to: "Yanıtlar şu adrese gider:", change: "Değiştir", signedIn: "Giriş yaptığınız hesap:", fresh: "Yeni yanıt", empty: "Mesajınızı yazın.", noEmail: "Yanıtın size ulaşması için e-posta adresinizi yazın.",
      notify: "Yanıt verdiğimizde bildirim alın", later: "Şimdi değil", notifyOn: "Tamam. Yanıt verdiğimizde bu cihazda size haber vereceğiz.", notifyFailed: "Bu tarayıcıda bildirimler açılamadı. Yine de e-postayla yanıt vereceğiz.", auto: "Otomatik yanıt", from: "Kaynak", translated: "Otomatik olarak çevrildi" },
    de: { open: "Schreiben Sie uns", title: "Senden Sie uns eine Nachricht", intro: "Wir antworten per E-Mail und hier, solange Sie auf der Website sind.", name: "Ihr Name (optional)", email: "Ihre E-Mail-Adresse",
      message: "Nachricht", send: "Senden", sending: "Wird gesendet…", sent: "Gesendet. Wir antworten per E-Mail und hier, solange Sie auf der Website sind.", failed: "Ihre Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es gleich noch einmal.",
      close: "Schließen", you: "Sie", them: "Antwort", to: "Antworten gehen an", change: "Ändern", signedIn: "Angemeldet als", fresh: "Neue Antwort", empty: "Schreiben Sie Ihre Nachricht.", noEmail: "Geben Sie Ihre E-Mail-Adresse ein, damit die Antwort Sie erreicht.",
      notify: "Benachrichtigen, wenn wir antworten", later: "Nicht jetzt", notifyOn: "Erledigt. Wir benachrichtigen Sie auf diesem Gerät, wenn wir antworten.", notifyFailed: "Benachrichtigungen ließen sich in diesem Browser nicht einschalten. Wir antworten trotzdem per E-Mail.", auto: "Automatische Antwort", from: "Quelle", translated: "Automatisch übersetzt" },
    fr: { open: "Écrivez-nous", title: "Envoyez-nous un message", intro: "Nous répondons par e-mail, et ici tant que vous êtes sur le site.", name: "Votre nom (facultatif)", email: "Votre e-mail",
      message: "Message", send: "Envoyer", sending: "Envoi…", sent: "Envoyé. Nous répondrons par e-mail, et ici tant que vous êtes sur le site.", failed: "Votre message n'a pas pu être envoyé. Réessayez dans un instant.",
      close: "Fermer", you: "Vous", them: "Réponse", to: "Les réponses vont à", change: "Modifier", signedIn: "Connecté en tant que", fresh: "Nouvelle réponse", empty: "Écrivez votre message.", noEmail: "Indiquez votre e-mail pour recevoir la réponse.",
      notify: "Recevoir une notification quand nous répondons", later: "Pas maintenant", notifyOn: "C'est fait. Nous vous préviendrons sur cet appareil quand nous répondrons.", notifyFailed: "Les notifications n'ont pas pu être activées dans ce navigateur. Nous répondrons quand même par e-mail.", auto: "Réponse automatique", from: "Source", translated: "Traduit automatiquement" }
  };
  var lang = String(document.documentElement.lang || "en").toLowerCase().slice(0, 2);
  var w = WORDS[lang] || WORDS.en;
  var label = (tag && tag.getAttribute("data-label")) || w.open;
  var store = { get: function (k) { try { return localStorage.getItem("ww-msg-" + k) || ""; } catch (e) { return ""; } },
    set: function (k, v) { try { localStorage.setItem("ww-msg-" + k, v); } catch (e) {} } };
  function newKey() {
    var bytes = new Uint8Array(24); crypto.getRandomValues(bytes);
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", out = "";
    for (var i = 0; i < bytes.length; i++) out += chars[bytes[i] % 64];
    return out + out.slice(0, 8);
  }
  function el(name, attrs, text) {
    var node = document.createElement(name);
    for (var k in attrs || {}) if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    if (text) node.textContent = text;
    return node;
  }
  var style = el("style");
  style.textContent = [
    ".ww-msg-launch{position:fixed;right:20px;bottom:20px;z-index:2147482000;display:inline-flex;align-items:center;gap:8px;padding:12px 18px;border:0;border-radius:999px;background:#1f2937;color:#fff;font:600 15px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:pointer}",
    ".ww-msg-launch:focus-visible,.ww-msg-panel button:focus-visible,.ww-msg-panel input:focus-visible,.ww-msg-panel textarea:focus-visible{outline:3px solid #2563eb;outline-offset:2px}",
    ".ww-msg-launch svg{width:18px;height:18px;flex:none}",
    ".ww-msg-dot{width:10px;height:10px;border-radius:50%;background:#f59e0b;border:2px solid #fff}",
    ".ww-msg-panel{position:fixed;right:20px;bottom:84px;z-index:2147482001;width:min(380px,calc(100vw - 24px));max-height:min(600px,calc(100vh - 110px));display:flex;flex-direction:column;background:#fff;color:#111827;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.3);font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;overflow:hidden}",
    ".ww-msg-panel[hidden]{display:none}",
    ".ww-msg-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px 16px;background:#1f2937;color:#fff}",
    ".ww-msg-head h2{margin:0;font-size:16px;font-weight:700;color:#fff;font-family:inherit}",
    ".ww-msg-close{border:0;background:transparent;color:#fff;font-size:22px;line-height:1;padding:4px 8px;cursor:pointer;border-radius:6px}",
    ".ww-msg-body{padding:12px 16px;overflow:auto;flex:1}",
    ".ww-msg-intro{margin:0 0 10px;color:#374151;font-size:14px}",
    ".ww-msg-log{display:flex;flex-direction:column;gap:8px;margin:0 0 10px}",
    ".ww-msg-item{max-width:85%;padding:8px 12px;border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere}",
    ".ww-msg-item.you{align-self:flex-end;background:#e5e7eb;color:#111827}",
    ".ww-msg-item.them{align-self:flex-start;background:#1f2937;color:#fff}",
    ".ww-msg-item.auto{align-self:flex-start;background:#fff;color:#111827;border:1px solid #9ca3af}",
    ".ww-msg-mark{display:block;margin:0 0 2px;font-size:12px;font-weight:600;color:#4b5563;white-space:normal}",
    ".ww-msg-note{display:block;margin:2px 0 0;font-size:12px;color:#4b5563;white-space:pre-wrap}",
    ".ww-msg-note summary{cursor:pointer}",
    ".ww-msg-from{display:block;margin:4px 0 0;font-size:13px;white-space:normal}",
    ".ww-msg-from a{color:#1d4ed8}",
    ".ww-msg-who{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}",
    ".ww-msg-form{display:flex;flex-direction:column;gap:8px;padding:12px 16px;border-top:1px solid #e5e7eb}",
    ".ww-msg-form label{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;color:#374151}",
    ".ww-msg-form input,.ww-msg-form textarea{font:inherit;font-weight:400;color:#111827;background:#fff;border:1px solid #9ca3af;border-radius:8px;padding:8px 10px;width:100%;box-sizing:border-box}",
    ".ww-msg-form textarea{min-height:76px;resize:vertical}",
    ".ww-msg-send{align-self:flex-end;border:0;border-radius:8px;background:#1f2937;color:#fff;font-size:15px;font-weight:600;line-height:1.2;font-family:inherit;padding:10px 18px;cursor:pointer}",
    ".ww-msg-send[disabled]{opacity:.6;cursor:wait}",
    ".ww-msg-to{margin:0;font-size:13px;color:#374151}",
    ".ww-msg-to button{border:0;background:none;color:#1d4ed8;text-decoration:underline;font:inherit;cursor:pointer;padding:0 2px}",
    ".ww-msg-status{margin:0;font-size:13px;color:#374151;min-height:1em}",
    ".ww-msg-status.error{color:#b91c1c}",
    ".ww-msg-trap{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}",
    ".ww-msg-notify{margin:0;font-size:13px;color:#374151}",
    ".ww-msg-notify button{border:1px solid #1f2937;border-radius:8px;background:#fff;color:#1f2937;font:600 14px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:8px 12px;cursor:pointer}",
    ".ww-msg-notify button:focus-visible{outline:3px solid #2563eb;outline-offset:2px}",
    ".ww-msg-notify .ww-msg-later{margin-left:8px;border-color:transparent;text-decoration:underline}",
    "@media (max-width:480px){.ww-msg-panel{right:12px;left:12px;width:auto;bottom:76px}.ww-msg-launch{right:12px;bottom:12px}}",
    "@media print{.ww-msg-launch,.ww-msg-panel{display:none}}"
  ].join("");
  document.head.appendChild(style);

  var launch = el("button", { type: "button", class: "ww-msg-launch", "aria-expanded": "false", "aria-controls": "ww-msg-panel" });
  launch.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
  var launchText = el("span", null, label);
  launch.appendChild(launchText);
  var dot = el("span", { class: "ww-msg-dot", hidden: "" });
  var dotText = el("span", { class: "ww-msg-who" }, w.fresh);
  dot.appendChild(dotText);
  launch.appendChild(dot);

  var panel = el("section", { id: "ww-msg-panel", class: "ww-msg-panel", role: "dialog", "aria-labelledby": "ww-msg-title", hidden: "" });
  var head = el("div", { class: "ww-msg-head" });
  head.appendChild(el("h2", { id: "ww-msg-title" }, w.title));
  var close = el("button", { type: "button", class: "ww-msg-close", "aria-label": w.close }, "×");
  head.appendChild(close);
  var body = el("div", { class: "ww-msg-body" });
  body.appendChild(el("p", { class: "ww-msg-intro" }, w.intro));
  var log = el("div", { class: "ww-msg-log", role: "log", "aria-live": "polite" });
  body.appendChild(log);
  var form = el("form", { class: "ww-msg-form", novalidate: "" });
  var to = el("p", { class: "ww-msg-to", hidden: "" });
  var who = el("div");
  function field(text, input) { var l = el("label", null, text); l.appendChild(input); return l; }
  var nameInput = el("input", { type: "text", name: "name", autocomplete: "name", maxlength: "100" });
  var emailInput = el("input", { type: "email", name: "email", autocomplete: "email", required: "", maxlength: "320" });
  var textInput = el("textarea", { name: "message", required: "", maxlength: "4000", rows: "3" });
  var trap = el("div", { class: "ww-msg-trap", "aria-hidden": "true" });
  trap.appendChild(field("Website", el("input", { type: "text", name: "website", tabindex: "-1", autocomplete: "off" })));
  who.appendChild(field(w.name, nameInput));
  who.appendChild(field(w.email, emailInput));
  var status = el("p", { class: "ww-msg-status", role: "status" });
  var send = el("button", { type: "submit", class: "ww-msg-send" }, w.send);
  var notifyBox = el("div", { class: "ww-msg-notify", hidden: "" });
  form.appendChild(to); form.appendChild(who); form.appendChild(field(w.message, textInput)); form.appendChild(trap); form.appendChild(status); form.appendChild(send); form.appendChild(notifyBox);
  panel.appendChild(head); panel.appendChild(body); panel.appendChild(form);
  document.body.appendChild(panel);
  document.body.appendChild(launch);

  // A visitor signed in to the website's customer account (public/customer-session.js): their account's email is the
  // one the answers go to, so there is nothing to type or change. Asked when the box opens, not on every page.
  var account = null;
  function signIn() {
    if (typeof window.wwCustomerSession !== "function") return Promise.resolve({});
    return Promise.resolve().then(function () { return window.wwCustomerSession(); })
      .then(function (s) { var a = s && s.headers && s.headers.authorization; return a ? { authorization: a } : {}; })
      .catch(function () { return {}; });
  }
  function showTo() {
    if (account) {
      to.textContent = w.signedIn + " " + account.email;
      emailInput.value = account.email;
      wwHide(to, false); wwHide(who, true); return;
    }
    var email = store.get("email");
    nameInput.value = nameInput.value || store.get("name");
    emailInput.value = emailInput.value || email;
    if (!email) { wwHide(to, true); wwHide(who, false); return; }
    to.textContent = w.to + " " + email + " ";
    var change = el("button", { type: "button" }, w.change);
    change.addEventListener("click", function () { wwHide(to, true); wwHide(who, false); emailInput.focus(); });
    to.appendChild(change);
    wwHide(to, false); wwHide(who, true);
  }
  // What the box shows now. The count alone says nothing once a conversation is as long as the platform sends (100).
  var shown = "";
  function draw(messages) {
    var lines = messages ? JSON.stringify(messages) : shown;
    if (lines === shown) return;
    log.textContent = "";
    for (var i = 0; i < messages.length; i++) {
      var m = messages[i], mine = m.author === "visitor", auto = m.author === "ai";
      var item = el("div", { class: "ww-msg-item " + (mine ? "you" : auto ? "auto" : "them") });
      item.appendChild(el("span", { class: "ww-msg-who" }, (mine ? w.you : w.them) + ": "));
      // An automatic reply says so (AI for Messages), with the pages of this website its answer came from.
      if (auto) item.appendChild(el("span", { class: "ww-msg-mark" }, w.auto));
      item.appendChild(document.createTextNode(m.body));
      // An answer the visitor reads in their language says it was translated, with what the owner wrote a click away.
      if (m.original) {
        var original = el("details", { class: "ww-msg-note" });
        original.appendChild(el("summary", {}, w.translated));
        original.appendChild(document.createTextNode(m.original));
        item.appendChild(original);
      }
      var links = auto && m.sources ? sourceLinks(m.sources) : null;
      if (links) item.appendChild(links);
      log.appendChild(item);
    }
    shown = lines;
    body.scrollTop = body.scrollHeight;
  }
  function sourceLinks(sources) {
    var box = el("span", { class: "ww-msg-from" }, w.from + ": "), any = false;
    for (var i = 0; i < sources.length && i < 5; i++) {
      var url = null;
      try { url = new URL(String(sources[i].url || "")); } catch (e) { url = null; }
      if (!url || !/^https?:$/.test(url.protocol)) continue;
      if (any) box.appendChild(document.createTextNode(", "));
      box.appendChild(el("a", { href: url.href }, String(sources[i].title || url.pathname)));
      any = true;
    }
    return any ? box : null;
  }
  function latestAnswer(messages) {
    for (var i = (messages || []).length - 1; i >= 0; i--) if (messages[i].author === "owner" || messages[i].author === "ai") return messages[i].at || "";
    return "";
  }
  function thread(auth) {
    var key = store.get("key");
    auth = auth || {};
    if (!key && !auth.authorization) return Promise.resolve(null);
    var headers = { accept: "application/json" };
    if (auth.authorization) headers.authorization = auth.authorization;
    return fetch("/_ww/messages/thread" + (key ? "?key=" + encodeURIComponent(key) : ""), { headers: headers, credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  var timer = null;
  // An answer shows without a reload: while the page is in view the box looks again every 15 seconds while it is open,
  // and every minute while it is closed (for the dot on the button); a page out of view looks at nothing, and looks at
  // once when it comes back. Only a browser with a conversation looks while the box is closed (owner, 2026-12-15: "it
  // makes me refresh the page to get the answer": closed, the box had looked once, when the page loaded).
  function looking() { return Boolean(store.get("key")) || (!panel.hidden && typeof window.wwCustomerSession === "function"); }
  function schedule() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (document.hidden || !looking()) return;
    timer = setTimeout(function () { timer = null; poll(); schedule(); }, panel.hidden ? 60000 : 15000);
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { if (timer) { clearTimeout(timer); timer = null; } return; }
    if (looking()) poll();
    schedule();
  });
  // On a page with the box closed, only this browser's own conversation is looked at; open, the sign-in is asked too.
  function poll() {
    (panel.hidden ? Promise.resolve({}) : signIn()).then(thread).then(function (data) {
      if (!data || !data.messages) return;
      if (!panel.hidden) {
        var was = account && account.email; account = data.account || null;
        if ((account && account.email) !== was) { var typing = who.contains(document.activeElement); showTo(); if (typing && account) textInput.focus(); }
      }
      draw(data.messages);
      var answer = latestAnswer(data.messages);
      if (panel.hidden) { wwHide(dot, !(answer && answer > store.get("seen"))); }
      else if (answer) store.set("seen", answer);
    });
  }
  function open() {
    wwHide(panel, false); launch.setAttribute("aria-expanded", "true"); wwHide(dot, true);
    showTo(); poll();
    (store.get("email") ? textInput : (nameInput.value ? emailInput : nameInput)).focus();
    schedule();
  }
  function shut() {
    wwHide(panel, true); launch.setAttribute("aria-expanded", "false");
    schedule();
    launch.focus();
  }
  launch.addEventListener("click", function () { if (panel.hidden) open(); else shut(); });
  close.addEventListener("click", shut);
  // Escape closes it from anywhere on the page while it is open: sending takes the focus off a button for a moment.
  document.addEventListener("keydown", function (event) { if (event.key === "Escape" && !panel.hidden) shut(); });
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var email = account ? account.email : emailInput.value.trim(), text = textInput.value.trim();
    status.className = "ww-msg-status";
    if (!text) { status.textContent = w.empty; status.className = "ww-msg-status error"; textInput.focus(); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { wwHide(to, true); wwHide(who, false); status.textContent = w.noEmail; status.className = "ww-msg-status error"; emailInput.focus(); return; }
    var key = store.get("key") || newKey();
    send.disabled = true; status.textContent = w.sending;
    signIn().then(function (auth) {
      var headers = { "content-type": "application/json", accept: "application/json" };
      if (auth.authorization) headers.authorization = auth.authorization;
      return fetch("/_ww/messages/send", { method: "POST", credentials: "same-origin", headers: headers,
        body: JSON.stringify({ key: key, name: nameInput.value.trim(), email: email, message: text, page: location.pathname + location.search, lang: document.documentElement.lang || "", website: form.elements.website.value }) });
    })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (data) { return { ok: r.ok, data: data }; }); })
      .then(function (result) {
        if (!result.ok || !result.data.sent) { status.textContent = result.data.error || w.failed; status.className = "ww-msg-status error"; return; }
        account = result.data.account || null;
        store.set("key", key);
        // A signed-in visitor's account address is not kept in the browser: signing out leaves nothing of it behind.
        if (!account) { store.set("email", email); store.set("name", nameInput.value.trim()); }
        // Only what went is taken out: words typed while it was going stay in the box, ready to send.
        var left = textInput.value.trim();
        textInput.value = left.indexOf(text) === 0 ? left.slice(text.length).trim() : left === text ? "" : textInput.value;
        status.textContent = w.sent; showTo(); textInput.focus();
        offerNotify(result.data.notifyKey);
        if (result.data.messages && result.data.messages.length) draw(result.data.messages);
        // An automatic reply is on its way, after a short pause for more lines: a few quick looks rather than the usual 15 seconds.
        if (result.data.answering) [7000, 10000, 14000, 20000].forEach(function (ms) { setTimeout(poll, ms); });
        schedule();
      })
      .catch(function () { status.textContent = w.failed; status.className = "ww-msg-status error"; })
      .then(function () { send.disabled = false; });
  });
  // Told of the answer on this device: where the browser can show a notification, and not in an iPhone or iPad Safari
  // tab (only a website added to the Home Screen can there; their way is email). Asking is the tap's.
  function canNotify() {
    var agent = navigator.userAgent || "";
    var ios = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
    var home = navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
    if (ios && !home) return false;
    return "serviceWorker" in navigator && typeof window.PushManager === "function" && typeof window.Notification === "function" && Notification.permission !== "denied";
  }
  var worker = null;
  function readyWorker() {
    worker = worker || navigator.serviceWorker.register("/_ww/messages/sw.js", { scope: "/_ww/messages/" });
    return worker.then(function (reg) {
      var pending = reg.installing || reg.waiting;
      if (reg.active || !pending) return reg;
      return new Promise(function (resolve) { pending.addEventListener("statechange", function () { if (pending.state === "activated") resolve(reg); }); });
    });
  }
  function keyBytes(value) {
    var plain = value.replace(/-/g, "+").replace(/_/g, "/"), binary = atob(plain + "====".slice((plain.length % 4) || 4)), out = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  // Offered right after they write; "Not now" is kept in this browser and the offer comes back after LATER_DAYS.
  var LATER_DAYS = 14;
  function offerNotify(publicKey) {
    var put = Number(store.get("notifyLater") || 0);
    if (!publicKey || !canNotify() || store.get("notify") === store.get("key") || (put && Date.now() - put < LATER_DAYS * 86400000)) return;
    readyWorker().catch(function () {});
    var ask = el("button", { type: "button" }, w.notify);
    ask.addEventListener("click", function () {
      ask.disabled = true;
      readyWorker().then(function (reg) {
        return reg.pushManager.getSubscription().then(function (kept) { return kept || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }); });
      }).then(function (subscription) {
        return signIn().then(function (auth) {
          var headers = { "content-type": "application/json", accept: "application/json" };
          if (auth.authorization) headers.authorization = auth.authorization;
          return fetch("/_ww/messages/notify", { method: "POST", credentials: "same-origin", headers: headers,
            body: JSON.stringify({ action: "notify", key: store.get("key"), subscription: subscription.toJSON() }) });
        });
      }).then(function (r) {
        if (!r.ok) throw new Error("refused");
        store.set("notify", store.get("key"));
        notifyBox.textContent = w.notifyOn;
      }).catch(function () { notifyBox.textContent = w.notifyFailed; });
    });
    var later = el("button", { type: "button", class: "ww-msg-later" }, w.later);
    later.addEventListener("click", function () { store.set("notifyLater", String(Date.now())); wwHide(notifyBox, true); textInput.focus(); });
    notifyBox.textContent = "";
    notifyBox.appendChild(ask);
    notifyBox.appendChild(later);
    wwHide(notifyBox, false);
  }
  // A notification tapped (/_ww/messages/sw.js): the box opens on the answer, on this page or the one it opened.
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener("message", function (event) {
    if (event.data && event.data.type === "ww-messages-open" && panel.hidden) open();
  });
  if (location.hash === "#ww-messages") {
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    open();
  }
  // A visitor who wrote before sees that an answer came, on any page.
  else if (store.get("key")) poll();
  schedule();
})();`;
