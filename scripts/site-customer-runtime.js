// This module ships with customer Workers. Private data stays behind the platform API.
import { composeCollectionPage } from './collection-pages-site.js';
import { LEAD_SOURCE_HEADER, passSourceOf, readSource } from './lead-source-site.js';
// 5 (2026-10-22): the website answers booking partners at its own address, /_booking-api/booking/v1 (partnerApiRoute).
// 6 (2026-10-23): the website serves its own web app at /_app/ when it is on the Web App tier (webAppRoute).
// 7 (2026-10-23): the web app takes file uploads (a CV) and hands files back (/_app/api/upload, /_app/api/file).
// 8 (2026-10-23): the web app shows on the website itself: app components on any page, a sign-in button, public lists.
// 9 (2026-10-23): the app's calls carry which action a button started and which role a form is for (key, as).
// 10 (2026-10-23): pages read their snapshots together (site-content-worker), the app's files may be cached for five
// minutes, and its list styles load only on pages that have a list, so no page waits for them.
// 11 (2026-10-31): the booking page is part of the website's design: drawn inside its pages whenever bookings are on
// (customer accounts or not), in its typography and its own primary button (booking-site.css, a measured probe), and the
// pages' Book buttons and request forms are shown or hidden as bookings are on or off (bookingPlaces).
// 12 (2026-12-04): people the owner chooses send documents from their account (docs/web-app/ai-helpers.md 13.23): the
// account's documents section (/_account/documents/, customer-documents.js) and its file path (/_account/api/upload, a
// file of up to 25 MB as itself). The account page says which runtime drew it (data-ww-account-runtime), so the page
// offers the section only where the website can take the files.
// 13 (2026-12-10): the member front door's addresses (/_account/dates/, /_account/dates/<id>/, /_account/reply/<id>/,
// /_account/guests/, /_account/statement/, /_account/membership/, /_account/history/, /_account/apply/, /_account/invitation/ with its token in the fragment) and its
// three files. Only an account summary that says door: true loads the door (public/member-door.js; an invitation address
// loads it only when the summary says invitations: true); every other website's account page answers those addresses with the
// page at /_account/.
export const CUSTOMER_RUNTIME_VERSION = 13;
// What a website's pages say they know about bookings (x-ww-scheduler): 1 the Book now menu link and the platform's
// booking page; 2 the booking page in the website's own look and the pages' booking places; 3 the seat map modules the
// booking page loads for an event with assigned seats (scheduler/seat-map.js, scheduler/seat-picker.js); 5 the booking page's words
// in the website's language (booking.words.js, data-ww-lang, /<language>/_booking/) and the switched-off page that says how to
// book; 6 the free dates and price of one service on the website's own page about it (booking-box.js, addBookingBox in
// site-content-worker.js). The platform asks a website below the current version to update itself the first time bookings are saved
// (src/worker.js ensureRuntime).
export const SCHEDULER_RENDER_VERSION = 6;
// A page's address as bookings know it, the same however the page was reached: decoded, with no trailing slash and no
// index.html. A service names its page by it (site_schedule_resources.page_path), and the website matches its pages by it.
export function bookingPageKey(path) {
  let key = String(path || '');
  try { key = decodeURI(key); } catch { /* an address that does not decode is matched as it stands */ }
  return key.replace(/\/index\.html?$/i, '/').replace(/\/+$/, '') || '/';
}
const privateHeaders = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff' };
const escape = text => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const origins = ['https://jaybirddigital.com', 'https://dev.jaybirddigital.com', 'https://wheelerswebsites-staging.jaybirddigital.workers.dev'];
// The booking page's bundle is the portal's: its modules and stylesheets are fetched from the platform origin by name.
// This list ships inside each website's own Worker, so a name added here reaches a website only when that Worker updates
// (most updates wait for the owner). A file already in this list must therefore never start importing a file that is not:
// the website would answer 404 for the import and break sign-in and booking until it updated. Put shared code into a file
// that is already here (the clock helpers are in scheduler-ui.js for this reason). scripts/scheduler/served-assets.test.mjs
// pins today's list and fails on such an import. A file that is new (booking.words.js, render version 5) is loaded by the
// served files only with a dynamic import() that falls back when the website answers 404 (public/booking-ui.js pageWords).
const assets = new Set(['customer-account.js', 'customer-account.css', 'customer-documents.js', 'member-door.js', 'member-door.css', 'member-door.words.js', 'customer-session.js', 'customer-login.js', 'guest-auth.js', 'vendor/supabase-js.mjs', 'scheduler-ui.js', 'booking.js', 'booking-ui.js', 'booking.css',
  'booking-site.css', 'scheduler-intake.js', 'scheduler-policy.js', 'scheduler-policy-rules.js', 'scheduler.css', 'portal.css', 'jaybird-logo.png', 'scheduler/seat-map.js', 'scheduler/seat-picker.js', 'scheduler/seat-map.css',
  'booking.words.js', 'booking-box.js']);
// ── Booking partners at the website's own address ──────────────────────────────────────────────────────────────────
// An outside booking channel (docs/booking-partner-api.md) may call the platform's /booking/v1 or, with the same paths and
// the same key, the property's own address: https://<website>/_booking-api/booking/v1/... . This hands the call to the
// platform, which runs the one handler both addresses share (src/scheduler/partner-api.js), and tells it which website
// the call arrived at in x-ww-site-id so that a key from another website is refused there (a pin can only narrow a key,
// never widen it, so the platform needs no proof that the header came from a Worker). The method, the query, the body
// and the Authorization header go through as they came; nothing here reads a cookie or caches an answer.
//
// What is answered here, in the API's own error shape and without a call to the platform: an address that is not under
// /_booking-api/booking/v1, no key of the right shape, and a body past the API's 20 KB. Every other answer, a method the
// API does not use included, is the platform's.
export const PARTNER_SITE_PREFIX = '/_booking-api';
const PARTNER_PLATFORM_PATH = '/booking/v1';
const PARTNER_BODY_LIMIT = 20000;
// The shape of a key (src/scheduler/partner-keys.js KEY_PATTERN); a test keeps the two equal.
const PARTNER_KEY = /^Bearer\s+wwbk_[A-Za-z0-9_-]{43}$/i;
const PARTNER_PASS_BACK = ['content-type', 'x-request-id', 'x-booking-api-version', 'idempotent-replayed', 'retry-after', 'allow', 'www-authenticate'];
export async function partnerApiRoute(request, env, { siteId, platformOrigin } = {}) {
  const url = new URL(request.url), path = url.pathname;
  if (path !== PARTNER_SITE_PREFIX && !path.startsWith(`${PARTNER_SITE_PREFIX}/`)) return null;
  const requestId = crypto.randomUUID();
  const reply = (status, code, message, extra = {}) => Response.json({ error: { code, message }, request_id: requestId },
    { status, headers: { ...privateHeaders, 'x-request-id': requestId, 'x-booking-api-version': '1', ...extra } });
  const rest = path.slice(PARTNER_SITE_PREFIX.length);
  if (!siteId || (rest !== PARTNER_PLATFORM_PATH && !rest.startsWith(`${PARTNER_PLATFORM_PATH}/`))) return reply(404, 'not_found', 'There is nothing at this address.');
  if (!PARTNER_KEY.test(request.headers.get('authorization') || '')) return reply(401, 'unauthorized', 'Send your API key as "Authorization: Bearer <key>". Ask the property for a key.', { 'www-authenticate': 'Bearer' });
  if (!origins.includes(platformOrigin)) return reply(503, 'temporarily_unavailable', 'We could not complete this. Try again in a moment.');
  let body;
  if (request.method === 'POST' || request.method === 'PATCH') {
    if (Number(request.headers.get('content-length') || 0) > PARTNER_BODY_LIMIT) { await request.body?.cancel(); return reply(413, 'too_large', 'The request is over 20 KB.'); }
    const reader = request.body?.getReader(), chunks = []; let size = 0;
    if (reader) {
      try {
        while (true) {
          const { done, value } = await reader.read(); if (done) break;
          size += value.byteLength;
          if (size > PARTNER_BODY_LIMIT) { await reader.cancel(); return reply(413, 'too_large', 'The request is over 20 KB.'); }
          chunks.push(value);
        }
      } catch { return reply(400, 'invalid_request', 'The request could not be read.'); }
      body = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
    }
  }
  const destination = new URL(`${PARTNER_PLATFORM_PATH}${rest.slice(PARTNER_PLATFORM_PATH.length)}`, platformOrigin);
  if (destination.origin !== platformOrigin || (destination.pathname !== PARTNER_PLATFORM_PATH && !destination.pathname.startsWith(`${PARTNER_PLATFORM_PATH}/`))) return reply(404, 'not_found', 'There is nothing at this address.');
  destination.search = url.search;
  // Only these travel; anything else the caller sent, x-ww-* included, stays here. The client address is advice for the
  // platform's budgets, as on the account routes, never a security bound.
  const client = String(request.headers.get('cf-connecting-ip') || '').slice(0, 60);
  const headers = { authorization: request.headers.get('authorization'), accept: request.headers.get('accept') || 'application/json', 'x-ww-site-id': siteId,
    ...(request.headers.get('content-type') && body ? { 'content-type': request.headers.get('content-type') } : {}),
    ...(request.headers.get('user-agent') ? { 'user-agent': String(request.headers.get('user-agent')).slice(0, 200) } : {}),
    ...(client ? { 'x-ww-client-ip': client } : {}) };
  try {
    const upstream = await fetch(destination, { method: request.method, redirect: 'manual', headers, ...(body && body.byteLength ? { body } : {}), signal: AbortSignal.timeout(25000) });
    // A redirect, or a failure that is not the API's own (an error page from in front of it), is not an answer to pass on.
    if ((upstream.status >= 300 && upstream.status < 400) || (upstream.status >= 500 && !/json/i.test(upstream.headers.get('content-type') || ''))) {
      await upstream.body?.cancel(); return reply(503, 'temporarily_unavailable', 'We could not complete this. Try again in a moment.');
    }
    const out = new Headers(privateHeaders);
    for (const name of PARTNER_PASS_BACK) if (upstream.headers.has(name)) out.set(name, upstream.headers.get(name));
    return new Response(upstream.body, { status: upstream.status, headers: out });
  } catch { return reply(503, 'temporarily_unavailable', 'We could not complete this. Try again in a moment.'); }
}
// ── The website's own web app ──────────────────────────────────────────────────────────────────────────────────────
// docs/site-web-apps.md. When the platform has published site-integrations/<id>/web-app.json with enabled true (the
// website is on the Web App tier and has an app), the website answers:
//   /_app/ and /<lang>/_app/   the app, drawn inside the website's own page (its header, footer and stylesheet)
//   /_app/assets/<name>        the app's screen code, fetched from the platform by name
//   /_app/api/<action>         the app's API, handed to the platform with this website and its address pinned
// The browser's persona choice (demo) or sign-in (live) rides in its own headers; the platform decides what it means.
const appAssets = new Set(['web-app-ui.js', 'web-app-ui.css', 'web-app-embed.js', 'web-app-embed.css', 'guest-auth.js', 'vendor/supabase-js.mjs', 'customer-login.js']);
const APP_BODY_LIMIT = 65536;
export const APP_QUERY_PARAMETERS = Object.freeze(['kind', 'id', 'lang', 'demo', 'field', 'key', 'as']);
const APP_UPLOAD_LIMIT = 10 * 1024 * 1024;
const APP_UPLOAD_TYPES = /^(application\/pdf|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|text\/plain|image\/jpeg|image\/png|application\/octet-stream)(?:;|$)/i;
export function webAppSnapshot(text, siteId) {
  try { const value = JSON.parse(text || '{}'); return value.version === 1 && value.siteId === siteId && value.enabled === true ? value : null; } catch { return null; }
}
export async function webAppRoute(request, env, { siteId, snapshot, shell, platformOrigin } = {}) {
  const url = new URL(request.url), path = url.pathname;
  const page = /^\/(?:([a-z]{2})\/)?_app\/?$/.exec(path);
  if (!page && !path.startsWith('/_app/')) return null;
  if (!snapshot || !origins.includes(platformOrigin)) return null;
  const reply = (message, status) => Response.json({ error: message }, { status, headers: privateHeaders });
  if (path.startsWith('/_app/assets/')) {
    const name = path.slice('/_app/assets/'.length);
    if (!appAssets.has(name)) return reply('Not found.', 404);
    if (!['GET', 'HEAD'].includes(request.method)) return reply('Method not allowed.', 405);
    try {
      const response = await fetch(new URL(`/${name}`, platformOrigin), { redirect: 'manual', signal: AbortSignal.timeout(15000) });
      if (response.status >= 300 && response.status < 400) { await response.body?.cancel(); return reply('The app is temporarily unavailable.', 503); }
      // The app's own code, the same for everyone: a browser may keep it for five minutes, so moving between pages
      // does not fetch it again each time.
      return new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, headers: { 'cache-control': response.ok ? 'public, max-age=300' : 'no-store',
        'x-content-type-options': 'nosniff', 'content-type': name.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8' } });
    } catch { return reply('The app is temporarily unavailable.', 503); }
  }
  if (path.startsWith('/_app/api/')) {
    const action = path.slice('/_app/api/'.length);
    if (!/^[a-z][a-z-]{1,30}$/.test(action)) return reply('Not found.', 404);
    if (!['GET', 'POST'].includes(request.method)) return reply('Method not allowed.', 405);
    const uploading = action === 'upload';
    if (request.method === 'POST' && (request.headers.get('origin') !== url.origin
      || !(uploading ? APP_UPLOAD_TYPES : /^application\/json(?:;|$)/i).test(request.headers.get('content-type') || ''))) return reply('Use this website to open the app.', 403);
    if (!env.CUSTOMER_ACCOUNT_ACTOR_RATE || !env.CUSTOMER_ACCOUNT_SITE_RATE) return reply('The app is temporarily unavailable.', 503);
    const limits = await Promise.all([env.CUSTOMER_ACCOUNT_ACTOR_RATE.limit({ key: `app:${request.headers.get('cf-connecting-ip') || 'unknown'}` }), env.CUSTOMER_ACCOUNT_SITE_RATE.limit({ key: `app:${siteId}` })]);
    if (limits.some(limit => !limit.success)) return reply('Please wait a moment and try again.', 429);
    const destination = new URL('/api/web-app', platformOrigin);
    // Only these travel. A new query parameter the app sends must be added here too: one that is not reaches the
    // platform missing, and the call answers as if it had never been asked (runtime 8 lost key and as).
    for (const key of APP_QUERY_PARAMETERS) if (url.searchParams.has(key)) destination.searchParams.set(key, url.searchParams.get(key).slice(0, 80));
    destination.searchParams.set('action', action); destination.searchParams.set('siteId', siteId); destination.searchParams.set('siteOrigin', url.origin);
    let body;
    if (request.method === 'POST') {
      const reader = request.body?.getReader(), chunks = []; let size = 0;
      const limit = uploading ? APP_UPLOAD_LIMIT : APP_BODY_LIMIT;
      if (!reader) return reply('Missing request.', 400);
      try {
        while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > limit) { await reader.cancel(); return reply(uploading ? 'The file is larger than 10 MB.' : 'Request is too large.', 413); } chunks.push(value); }
        const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        if (uploading) body = bytes;
        else {
          const parsed = JSON.parse(new TextDecoder().decode(bytes));
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return reply('Invalid request.', 400);
          body = JSON.stringify({ ...parsed, action, siteId, siteOrigin: url.origin });
        }
      } catch { return reply('Invalid request.', 400); }
    }
    const persona = String(request.headers.get('x-ww-app-persona') || '');
    try {
      const client = String(request.headers.get('cf-connecting-ip') || '').slice(0, 60);
      const fileName = String(request.headers.get('x-ww-file-name') || '').slice(0, 600);
      const upstream = await fetch(destination, { method: request.method, redirect: 'manual', headers: { 'content-type': uploading ? request.headers.get('content-type') : 'application/json', accept: 'application/json', origin: url.origin,
        ...(client ? { 'x-ww-client-ip': client } : {}), ...(/^[0-9a-f-]{36}$/i.test(persona) ? { 'x-ww-app-persona': persona } : {}),
        ...(uploading && fileName ? { 'x-ww-file-name': fileName } : {}),
        ...(request.headers.get('authorization') ? { authorization: request.headers.get('authorization') } : {}) }, ...(body ? { body } : {}), signal: AbortSignal.timeout(90000) });
      if (upstream.status >= 300 && upstream.status < 400) { await upstream.body?.cancel(); return reply('The app is temporarily unavailable.', 503); }
      // A file comes back as itself, to be saved, never shown in the website's frame.
      if (action === 'file' && upstream.ok) {
        return new Response(upstream.body, { status: 200, headers: { ...privateHeaders, 'content-type': upstream.headers.get('content-type') || 'application/octet-stream',
          'content-disposition': upstream.headers.get('content-disposition') || 'attachment' } });
      }
      return new Response(upstream.body, { status: upstream.status, headers: { ...privateHeaders, 'content-type': 'application/json; charset=utf-8' } });
    } catch { return reply('The app is temporarily unavailable.', 503); }
  }
  if (!page) return reply('Not found.', 404);
  if (!['GET', 'HEAD'].includes(request.method)) return reply('Method not allowed.', 405);
  const languages = Array.isArray(snapshot.languages) && snapshot.languages.length ? snapshot.languages : ['tr'];
  const lang = page[1] && languages.includes(page[1]) ? page[1] : languages[0];
  if (page[1] && !languages.includes(page[1])) return new Response(null, { status: 302, headers: { ...privateHeaders, location: '/_app/' } });
  // The website's own page in that language is the frame; its first language lives at /.
  let home = await shell(lang === languages[0] ? '/' : `/${lang}/`);
  if (!home.ok && lang !== languages[0]) home = await shell('/');
  if (!home.ok || !/text\/html/.test(home.headers.get('content-type') || '')) return reply('The app is temporarily unavailable.', 503);
  if (!/<main(?:\s|>)/i.test(await home.clone().text())) return reply('The website needs a page layout before its app can be shown.', 409);
  const title = (snapshot.name && (snapshot.name[lang] || Object.values(snapshot.name)[0])) || 'App';
  const body = `<section class="ww-app" data-ww-app-site="${escape(siteId)}" data-ww-app-lang="${escape(lang)}" data-ww-app-languages="${escape(languages.join(','))}"><div id="ww-app-root" aria-live="polite"><p class="ww-app-loading">${lang === 'tr' ? 'Yükleniyor…' : 'Loading…'}</p></div><noscript>${lang === 'tr' ? 'Uygulamayı kullanmak için JavaScript gerekir.' : 'Enable JavaScript to use the app.'}</noscript></section>`;
  const head = '<meta name="robots" content="noindex,nofollow"><link rel="stylesheet" href="/_app/assets/web-app-ui.css"><script type="module" src="/_app/assets/web-app-ui.js"></script>';
  const composed = composeCollectionPage(home, { head, body }, { title, origin: url.origin, canonical: new URL(path, url.origin).href, keepMain: true });
  const headers = new Headers(composed.headers); for (const [key, value] of Object.entries(privateHeaders)) headers.set(key, value);
  headers.delete('content-security-policy');
  headers.set('content-security-policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' https://*.supabase.co; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  return new Response(request.method === 'HEAD' ? null : composed.body, { headers });
}
// ── The web app on the website's own pages ─────────────────────────────────────────────────────────────────────────
// Any page may hold app components, written by the owner's assistant in the website's own markup:
//   <div data-ww-app="list" data-kind="job" data-actions="refer,apply">[<template> a card of its own </template>]</div>
//   <a data-ww-app="signin">…</a>    <a data-ww-app-action="apply" data-kind="job" data-record="<id>">…</a>
// /_app/assets/web-app-embed.js fills them in from the app's public lists. Besides those, the owner's choices place a
// sign-in button in the header and lists on the pages the blueprint names (into a selector, or at the end of <main>).
// This plans what a page gets; addWebAppEntry applies it.
export function webAppPagePlan(snapshot, pathname) {
  // Every page of an app's website gets the loader, so components the assistant wrote come alive with or without
  // any placement the owner chose.
  if (!snapshot) return null;
  const presentation = snapshot.presentation || {};
  const languages = Array.isArray(snapshot.languages) && snapshot.languages.length ? snapshot.languages : ['tr'];
  const path = String(pathname || '/');
  if (/^\/(?:[a-z]{2}\/)?_app(?:\/|$)/.test(path)) return null;
  const lang = languages.slice(1).find((code) => path === `/${code}` || path.startsWith(`/${code}/`)) || languages[0];
  const appPath = lang === languages[0] ? '/_app/' : `/${lang}/_app/`;
  const header = presentation.header?.on ? { href: appPath, label: String(presentation.header.label?.[lang] || presentation.header.label?.[languages[0]] || 'App').slice(0, 40) } : null;
  const normal = (value) => String(value || '').replace(/\/?$/, '/');
  const lists = (presentation.lists || []).filter((item) => item.on && item.pages?.[lang] && normal(item.pages[lang]) === normal(path))
    .map((item) => ({ kind: String(item.kind), into: item.into || null }));
  return { lang, appPath, header, lists };
}

export function addWebAppEntry(response, snapshot, siteId, pathname) {
  if (!snapshot || typeof HTMLRewriter === 'undefined') return response;
  const plan = webAppPagePlan(snapshot, pathname);
  if (!plan) return response;
  const marker = (kind) => `<div class="ww-app-embed-list" data-ww-app="list" data-kind="${escape(kind)}"></div>`;
  let header = 'pending', content = false, menu = false, nav = false, linked = false, itemClass = '', linkClass = '', itemSeen = false, linkSeen = false;
  const placed = new Set();
  const cleanClass = value => String(value || '').split(/\s+/).filter(token => /^[a-zA-Z0-9_-]+$/.test(token) && !['active', 'current', 'selected', 'is-active', 'is-current'].includes(token)).join(' ');
  const link = () => ` <a${linkClass ? ` class="${linkClass}"` : ''} href="${escape(plan.header.href)}" data-ww-app="signin">${escape(plan.header.label)}</a>`;
  let rewriter = new HTMLRewriter()
    .on('body', { element(element) { element.append(`<script type="module" src="/_app/assets/web-app-embed.js" data-ww-app-site="${escape(siteId)}" data-ww-app-lang="${escape(plan.lang)}" data-ww-app-path="${escape(plan.appPath)}"></script>`, { html: true }); } });
  if (plan.header) {
    rewriter = rewriter.on('main, article', { element() { content = true; } })
      .on('header', { element(element) {
        if (header !== 'pending' || content) return;
        header = 'open'; element.onEndTag(end => { if (!linked && !menu && !nav) end.before(link(), { html: true }); header = 'closed'; });
      } })
      .on('header nav', { element(element) {
        if (header !== 'open' || nav) return;
        nav = true; element.onEndTag(end => { if (!linked && !menu) end.before(link(), { html: true }); });
      } })
      .on('header nav ul, header ul.nav-list, header ul#primary-nav, header ul.navigation', { element(element) {
        if (header !== 'open' || menu) return;
        menu = true; element.onEndTag(end => { if (!linked) { linked = true; end.before(`<li${itemClass ? ` class="${itemClass}"` : ''}>${link()}</li>`, { html: true }); } });
      } })
      .on('header nav ul > li, header ul.nav-list > li, header ul#primary-nav > li, header ul.navigation > li', { element(element) {
        if (header === 'open' && !itemSeen) { itemSeen = true; itemClass = cleanClass(element.getAttribute('class')); }
      } })
      .on('header a[href]', { element(element) {
        if (header !== 'open') return;
        if (element.getAttribute('data-ww-app') === 'signin' || /^\/(?:[a-z]{2}\/)?_app\/?$/.test(element.getAttribute('href') || '')) linked = true;
      } })
      .on('header nav a[href], header ul.nav-list a[href], header ul#primary-nav a[href]', { element(element) {
        if (header === 'open' && !linkSeen) { linkSeen = true; linkClass = cleanClass(element.getAttribute('class')); }
      } });
  }
  for (const list of plan.lists) {
    const into = list.into || 'main';
    rewriter = rewriter.on(into, { element(element) {
      if (placed.has(list)) return;
      placed.add(list);
      element.append(marker(list.kind), { html: true });
    } });
  }
  return rewriter.transform(response);
}

export function customerAccountSnapshot(text, siteId) {
  try { const value = JSON.parse(text || '{}'); return value.version === 1 && value.siteId === siteId && value.enabled === true ? value : null; } catch { return null; }
}
// The website's own primary button, as its pages were written: the first link or button in the home page's content
// whose class is "btn", "button" or "btn-primary" (a variant such as outline or secondary is passed over, and its variant
// token dropped). The booking page carries one of them, hidden, as a probe: the booking script measures it
// (customer-login.js applyCustomerTheme), so the booking controls take the website's button shape and lettering, not
// only its colours. A page with no such button leaves the controls to the website's design tokens.
export function siteButtonClass(html) {
  const text = String(html || '');
  const start = text.search(/<main[\s>]/i);
  const main = start >= 0 ? text.slice(start) : text;
  const lists = [...main.matchAll(/<(?:a|button)\b[^>]*\bclass=["']([^"']*)["']/gi)]
    .map((match) => match[1].split(/\s+/).filter((token) => /^[a-zA-Z0-9_-]+$/.test(token)));
  const base = (token) => /^(?:btn|button)$/i.test(token);
  const variant = (token) => /^(?:btn|button)(?:-|--|_)(?:outline|outlined|ghost|secondary|tertiary|link|accent|alt|quiet|text|plain|small|sm|large|lg|xl|dark|light|inverse|white|block|wide|icon)$/i.test(token)
    || /^(?:secondary|outline|outlined|ghost|quiet|alt|link|small|large)$/i.test(token);
  const primary = lists.find((tokens) => tokens.some((token) => /^(?:btn|button)(?:-|--|_)primary$/i.test(token)));
  const plain = lists.find((tokens) => tokens.some(base) && !tokens.some(variant));
  const chosen = primary || plain || lists.find((tokens) => tokens.some(base));
  return chosen ? chosen.filter((token) => !variant(token)).join(' ') : '';
}
// The account pages' and the booking page's CSP: the website's own assets, plus the sign-in and payment services the
// customer controls connect to.
const ACCOUNT_CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://www.recaptcha.net https://js.stripe.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' https://*.supabase.co; frame-src https://challenges.cloudflare.com https://www.google.com/recaptcha/ https://www.recaptcha.net https://*.stripe.com; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
// The tag a file carries (an ETag), as it is passed between the browser and the platform: quoted, never longer than a hash.
const ASSET_TAG = /^(?:W\/)?"[A-Za-z0-9+/=_.:-]{1,128}"(?:\s*,\s*(?:W\/)?"[A-Za-z0-9+/=_.:-]{1,128}"){0,3}$/;
// WHAT THE ACCOUNT PAGE STARTS AT ONCE. Its script and the files that script imports are one after another (a file is
// asked for only when the one before it has come), and its first calls (the sign-in settings, the account summary, for a
// returning member the member screens' first read) used to wait for all of them, so a visit was the sum of the three.
// The page now names the whole chain up front, so the browser asks for every file together, and starts those calls
// itself from the top of its head, ahead of the website's stylesheets. The page's own script takes what was started
// (once, for the same sign-in) and asks the usual way for anything it does not find (public/customer-login.js
// takePageStart, public/guest-auth.js, public/member-door.js warmHome). Only an ordinary visit to /_account/ starts the
// summary and member screens: no address tokens, no owner's view, and a sign-in good for another minute (customer-login.js
// savedSession, which this repeats).
const ACCOUNT_CHAIN = ['guest-auth.js', 'customer-login.js', 'scheduler-ui.js', ...[...assets].filter((name) => name.startsWith('vendor/'))];
export function accountPageStart(siteId) {
  const id = JSON.stringify(String(siteId)).replace(/</g, '\\u003c');
  const script = `(function(){try{var id=${id},w=window,e=w.__wwEarly={site:id};`
    + `function get(k){try{return localStorage.getItem(k)}catch(x){return null}}`
    + `function done(r){return r.json().then(function(j){return{ok:r.ok,result:j}},function(){return{ok:r.ok,result:{}}})}`
    + `function more(){return typeof AbortSignal!=='undefined'&&AbortSignal.timeout?{signal:AbortSignal.timeout(30000)}:{}}`
    + `e.config=fetch('/_account/api/config',more()).then(done);e.config.catch(function(){});`
    + `if(location.pathname.replace(/\\/+$/,'')!=='/_account'||location.search||location.hash)return;`
    + `try{if(sessionStorage.getItem('ww-account-view:'+id))return}catch(x){return}`
    + `var h='',raw=get('ww-guest-'+id);`
    + `if(raw){var s=JSON.parse(raw);if(s&&typeof s.access_token==='string'&&s.access_token&&Number(s.expires_at)*1000>Date.now()+60000)h='Bearer '+s.access_token;else return}`
    + `var a=h?{authorization:h}:{};`
    + `e.summary={header:h,read:fetch('/_account/api/account?action=summary',Object.assign({headers:Object.assign({'content-type':'application/json'},a)},more())).then(done)};e.summary.read.catch(function(){});`
    + `if(h&&get('ww-door-'+id)==='1'){e.home={header:h,at:Date.now(),read:fetch('/_account/api/members?action=home',Object.assign({method:'POST',headers:Object.assign({'content-type':'application/json'},a),body:'{"action":"home"}'},more())).then(done)};e.home.read.catch(function(){});`
    + `['member-door.js','member-door.words.js'].forEach(function(n){var l=document.createElement('link');l.rel='modulepreload';l.href='/_account/assets/'+n;document.head.appendChild(l)});`
    + `var c=document.createElement('link');c.rel='preload';c.as='style';c.href='/_account/assets/member-door.css';document.head.appendChild(c)}`
    + `}catch(x){}})();`;
  return ACCOUNT_CHAIN.map((name) => `<link rel="modulepreload" href="/_account/assets/${name}">`).join('') + `<script>${script}</script>`;
}
function privatePage(composed, { head = false, referrer = privateHeaders['referrer-policy'] } = {}) {
  const headers = new Headers(composed.headers); for (const [key, value] of Object.entries(privateHeaders)) headers.set(key, value);
  headers.set('referrer-policy', referrer);
  headers.delete('content-security-policy');
  headers.set('content-security-policy', ACCOUNT_CSP);
  return new Response(head ? null : composed.body, { headers });
}
// THE BOOKING PAGE, ON THE WEBSITE. /_booking/ is the website's own page: its header, footer and stylesheet around the
// booking flow (public/booking.js), with the controls drawn from the website's design tokens and its measured primary
// button (booking-site.css). It is served whenever bookings are on (the scheduler snapshot), with or without customer
// accounts; without them the page offers no sign-in (data-ww-accounts). It is never indexed. A website whose home
// page has no <main> to draw it into gets null here, and the platform's own booking page answers instead
// (site-content-worker.js schedulerEntry).
// THE BOOKING PAGE'S LANGUAGE is the website's own: the language prefix of the address (/es/_booking/), else the website's
// main language (options.language of its Worker). It is never the visitor's browser's. A language the booking words do not
// cover reads as English. The page carries it as data-ww-lang and <html lang>; the script loads the words for it.
const BOOKING_LANGUAGES = ['en', 'tr', 'es', 'de', 'fr'];
export function bookingLanguage(prefix, main) {
  const tag = String(prefix || main || 'en').trim();
  const code = tag.slice(0, 2).toLowerCase();
  if (!BOOKING_LANGUAGES.includes(code)) return 'en';
  return /^[a-z]{2}(?:-[A-Za-z0-9]{2,8})*$/i.test(tag) ? tag : code;
}
// What the switched-off page says, written here (not in booking.words.js) because the website writes it as the page is served.
// [English, Turkish, Spanish (tú), German, French]; {business} is the website's name.
const OFF_PHRASES = [
  ['Book', 'Rezervasyon', 'Reservar', 'Buchen', 'Réserver'],
  ['Loading…', 'Yükleniyor…', 'Cargando…', 'Wird geladen…', 'Chargement…'],
  ['Online booking is not available on this website.', 'Bu web sitesinde çevrimiçi rezervasyon yapılamıyor.', 'La reserva en línea no está disponible en este sitio web.', 'Online-Buchungen sind auf dieser Website nicht möglich.', "La réservation en ligne n'est pas disponible sur ce site."],
  ['To book, get in touch with {business}:', 'Rezervasyon için {business} ile iletişime geçin:', 'Para reservar, ponte en contacto con {business}:', 'Zum Buchen wenden Sie sich bitte an {business}:', 'Pour réserver, contactez {business} :'],
  ['To book, get in touch:', 'Rezervasyon için iletişime geçin:', 'Para reservar, ponte en contacto:', 'Zum Buchen nehmen Sie bitte Kontakt auf:', 'Pour réserver, prenez contact :'],
  ['Phone', 'Telefon', 'Teléfono', 'Telefon', 'Téléphone'],
  ['Email', 'E-posta', 'Correo electrónico', 'E-Mail', 'E-mail'],
  ['Address', 'Adres', 'Dirección', 'Adresse', 'Adresse'],
  ['Back to the website', 'Web sitesine dön', 'Volver al sitio web', 'Zurück zur Website', 'Retour au site']
];
export const BOOKING_OFF_PHRASES = OFF_PHRASES;
const offWord = (lang, phrase, business = '') => {
  const at = BOOKING_LANGUAGES.indexOf(String(lang).slice(0, 2).toLowerCase());
  const row = OFF_PHRASES.find(item => item[0] === phrase);
  return (row?.[at >= 0 ? at : 0] || phrase).replace('{business}', business);
};
const plainText = (markup) => String(markup || '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>/gi, ', ').replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
  .replace(/&#(\d{2,5});/g, (_, code) => String.fromCodePoint(Number(code))).replace(/\s+/g, ' ').replace(/\s+,/g, ',').replace(/,(?:\s*,)+/g, ',').trim();
// How to reach the business, as the website's own home page already says it (its telephone and email links, its address element or
// structured data) and its name; anything the page does not say is left out, never guessed.
export function siteContact(html) {
  const text = String(html || '');
  const contact = { name: '', phone: null, email: null, address: '' };
  const blocks = [];
  for (const match of text.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { const value = JSON.parse(match[1]); blocks.push(...(Array.isArray(value) ? value : [value, ...(Array.isArray(value?.['@graph']) ? value['@graph'] : [])])); } catch { /* not readable data */ }
  }
  const business = blocks.find(item => item && typeof item === 'object' && /Organization|Business|Hotel|Restaurant|Store|Inn|Salon|Spa/i.test(String(item['@type'] || '')));
  const named = typeof business?.name === 'string' ? business.name : '';
  const og = /<meta\b[^>]*property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i.exec(text) || /<meta\b[^>]*content=["']([^"']+)["'][^>]*property=["']og:site_name["']/i.exec(text);
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text)?.[1] || '';
  contact.name = plainText(named || og?.[1] || title.split(/\s+[|–—·]\s+|\s+-\s+/)[0]).slice(0, 80);
  const tel = /<a\b[^>]*\bhref=["']tel:([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i.exec(text);
  const number = tel ? decodeURIComponent(tel[1]).trim() : '';
  if (/^\+?[\d\s().-]{7,25}$/.test(number)) contact.phone = { href: number.replace(/[\s().-]/g, ''), text: plainText(tel[2]).slice(0, 40) || number };
  const mail = /<a\b[^>]*\bhref=["']mailto:([^"'?]+)[^"']*["']/i.exec(text);
  const address = mail ? decodeURIComponent(mail[1]).trim() : '';
  if (/^[^\s@<>"']+@[^\s@<>"']+\.[A-Za-z]{2,}$/.test(address)) contact.email = address;
  const place = business?.address && typeof business.address === 'object' ? [business.address.streetAddress, business.address.addressLocality, business.address.addressRegion, business.address.postalCode].filter(part => typeof part === 'string' && part.trim()).join(', ') : '';
  contact.address = plainText(/<address\b[^>]*>([\s\S]*?)<\/address>/i.exec(text)?.[1] || place).slice(0, 200);
  return contact;
}
// THE SWITCHED-OFF BOOKING PAGE. With bookings off, the page does not load a calendar to say "unavailable" seconds later: the
// website says at once how to book instead, with whatever contact details its home page gives, and a way home.
function bookingOffBody({ siteId, accounts, lang, contact, home }) {
  const say = (phrase) => offWord(lang, phrase, escape(contact.name));
  const rows = [
    contact.phone ? `<li>${say('Phone')}: <a href="tel:${escape(contact.phone.href)}">${escape(contact.phone.text)}</a></li>` : '',
    contact.email ? `<li>${say('Email')}: <a href="mailto:${escape(contact.email)}">${escape(contact.email)}</a></li>` : '',
    contact.address ? `<li>${say('Address')}: ${escape(contact.address)}</li>` : ''
  ].join('');
  return `<section class="ww-customer-account ww-booking ww-booking-off" data-ww-customer-site="${escape(siteId)}" data-ww-account-section="booking" data-ww-accounts="${accounts ? 'on' : 'off'}" data-ww-bookings="off" data-ww-lang="${escape(lang)}">`
    + `<div class="ww-booking-head"><h1 id="title">${say('Book')}</h1><p id="intro">${say('Online booking is not available on this website.')}</p></div>`
    + `<div id="content">${rows ? `<p>${contact.name ? say('To book, get in touch with {business}:') : say('To book, get in touch:')}</p><ul class="booking-off-contact">${rows}</ul>` : ''}<p><a href="${escape(home)}">${say('Back to the website')}</a></p></div><p id="status" role="status" aria-live="polite"></p></section>`;
}
function bookingPage(home, html, { siteId, accounts, origin, path, head, scheduler = true, lang = 'en', prefix = '' }) {
  const probe = siteButtonClass(html);
  const off = !scheduler;
  const headScript = '<link rel="stylesheet" href="/_account/assets/booking-site.css"><script type="module" src="/_account/assets/booking.js"></script>';
  const words = !off && lang.slice(0, 2).toLowerCase() !== 'en' ? '<link rel="modulepreload" href="/_account/assets/booking.words.js">' : '';
  if (off) {
    const contact = siteContact(html);
    const offHead = '<meta name="robots" content="noindex,nofollow"><link rel="stylesheet" href="/_account/assets/customer-account.css"><link rel="stylesheet" href="/_account/assets/booking.css">' + headScript;
    return privatePage(withLanguage(composeCollectionPage(home, { head: offHead, body: bookingOffBody({ siteId, accounts, lang, contact, home: prefix ? `/${prefix}/` : '/' }) }, { title: offWord(lang, 'Book'), origin, canonical: new URL(path, origin).href, keepMain: true }), lang), { head });
  }
  const body = `<section class="ww-customer-account ww-booking" data-ww-customer-site="${escape(siteId)}" data-ww-account-section="booking" data-ww-accounts="${accounts ? 'on' : 'off'}" data-ww-lang="${escape(lang)}">`
    + `<div class="ww-booking-head"><h1 id="title">${offWord(lang, 'Book')}</h1><p id="intro">${offWord(lang, 'Loading…')}</p></div>`
    + '<div id="content"></div><p id="status" role="status" aria-live="polite"></p>'
    + '<noscript>Enable JavaScript to book online.</noscript>'
    + (probe ? `<div hidden aria-hidden="true"><a class="${escape(probe)}" href="/_booking/" tabindex="-1" data-ww-booking-probe>Book</a></div>` : '')
    + '</section>';
  const headHtml = '<meta name="robots" content="noindex,nofollow"><link rel="stylesheet" href="/_account/assets/customer-account.css"><link rel="stylesheet" href="/_account/assets/booking.css">'
    + words + headScript;
  // Its own calls say which page made them (callingLanguage); no other website is told. A booking's link has its key after the #,
  // which a browser never sends.
  return privatePage(withLanguage(composeCollectionPage(home, { head: headHtml, body }, { title: offWord(lang, 'Book'), origin, canonical: new URL(path, origin).href, keepMain: true }), lang), { head, referrer: 'same-origin' });
}
// The page's <html lang>: the language the words are in, not the home page's it borrowed its frame from.
const withLanguage = (response, lang) => {
  const written = typeof HTMLRewriter === 'undefined' ? response : new HTMLRewriter().on('html', { element(element) { element.setAttribute('lang', lang); } }).transform(response);
  // The words are not all ASCII: a home page that never said its encoding is read as UTF-8 here.
  const headers = new Headers(written.headers), type = headers.get('content-type') || '';
  if (/text\/html/i.test(type) && !/charset/i.test(type)) headers.set('content-type', 'text/html; charset=utf-8');
  return new Response(written.body, { status: written.status, headers });
};
const bookingPrefix = (path, languagePrefixes) => (Array.isArray(languagePrefixes) ? languagePrefixes : []).find(code => typeof code === 'string' && code && (path === `/${code}/_booking` || path === `/${code}/_booking/`)) || '';
// The language of the booking page a call came from, for the emails about the booking (src/scheduler/notice-words.js): the page is
// the call's own Referer, else the page the visit's source names. One that names no page is in the website's main language.
function callingLanguage(request, origin, language, languagePrefixes) {
  let page = '';
  try { const from = new URL(request.headers.get('referer') || ''); if (from.origin === origin) page = from.pathname; } catch { /* no page to read */ }
  return bookingLanguage(bookingPrefix(page || readSource(request.headers.get(LEAD_SOURCE_HEADER) || '')?.page || '', languagePrefixes), language);
}
// `snapshot` is the customer-accounts snapshot (customerAccountSnapshot), `scheduler` the bookings one
// (site-content-worker.js schedulerSnapshot). Either lets the website serve the booking page, its assets and the
// guest booking API; the account pages and the account API need accounts.
// language and languagePrefixes are the website's own (options.language and options.languagePrefixes of its Worker): the
// booking page also answers at /<prefix>/_booking/ in that language.
export async function customerAccountRoute(request, env, { siteId, snapshot, scheduler = null, shell, platformOrigin, language = 'en', languagePrefixes = [] } = {}) {
  const url = new URL(request.url), path = url.pathname;
  if ((!snapshot && !scheduler) || !origins.includes(platformOrigin)) return null;
  const reply = (message, status) => Response.json({ error: message }, { status, headers: privateHeaders });
  if (path.startsWith('/_account/assets/')) {
    const name = path.slice('/_account/assets/'.length);
    if (!assets.has(name)) return reply('Not found.', 404);
    if (!['GET', 'HEAD'].includes(request.method)) return reply('Method not allowed.', 405);
    try {
      // A file the browser already holds is asked about, not sent again: the platform's own tag for it goes both ways, and an
      // unchanged file answers 304. Every visit still asks, so the files of one page always come from one release.
      const known = request.headers.get('if-none-match') || '';
      const response = await fetch(new URL(name === 'jaybird-logo.png' ? '/img/jaybird-logo.png' : `/${name}`, platformOrigin), { redirect: 'manual', signal: AbortSignal.timeout(15000),
        ...(ASSET_TAG.test(known) ? { headers: { 'if-none-match': known } } : {}) });
      if (response.status >= 300 && response.status < 400 && response.status !== 304) { await response.body?.cancel(); return reply('Account assets are temporarily unavailable.', 503); }
      const kept = response.ok || response.status === 304, tag = kept ? response.headers.get('etag') : null;
      return new Response(request.method === 'HEAD' || response.status === 304 ? null : response.body, { status: response.status, headers: { ...privateHeaders,
        ...(kept ? { 'cache-control': 'public, max-age=0, must-revalidate', ...(tag && ASSET_TAG.test(tag) ? { etag: tag } : {}) } : {}),
        'content-type': name === 'jaybird-logo.png' ? 'image/png' : name.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8' } });
    } catch { return reply('Account assets are temporarily unavailable.', 503); }
  }
  if (path === '/_account/api/upload') return accountUpload(request, env, { siteId, snapshot, url, platformOrigin, reply });
  if (path.startsWith('/_account/api/')) {
    const action = path.slice('/_account/api/'.length);
    // members: the member's front door (src/members/door.js), which answers as unknown while the website has members off.
    if (!['config', 'account', 'bookings', 'members'].includes(action)) return reply('Not found.', 404);
    // Without customer accounts the website answers only what its booking page asks for.
    if (!snapshot && ['account', 'members'].includes(action)) return reply('Not found.', 404);
    if (!['GET', 'POST'].includes(request.method) || (action === 'config' && request.method !== 'GET')) return reply('Method not allowed.', 405);
    if (request.method === 'POST' && (request.headers.get('origin') !== url.origin || !/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || ''))) return reply('Use this website to access your account.', 403);
    if (!env.CUSTOMER_ACCOUNT_ACTOR_RATE || !env.CUSTOMER_ACCOUNT_SITE_RATE) return reply('Account access is temporarily unavailable.', 503);
    const limits = await Promise.all([env.CUSTOMER_ACCOUNT_ACTOR_RATE.limit({ key: `account:${request.headers.get('cf-connecting-ip') || 'unknown'}` }), env.CUSTOMER_ACCOUNT_SITE_RATE.limit({ key: `account:${siteId}` })]);
    if (limits.some(limit => !limit.success)) return reply('Please wait a moment and try again.', 429);
    const destination = new URL(action === 'bookings' ? '/api/guest-scheduler' : action === 'members' ? '/api/member-door' : '/api/customer-account', platformOrigin);
    for (const key of ['action', 'section', 'cursor', ...(action === 'members' ? ['eventId', 'from', 'to'] : [])]) if (url.searchParams.has(key)) destination.searchParams.set(key, url.searchParams.get(key));
    if (action === 'config') destination.searchParams.set('action', 'config');
    destination.searchParams.set('siteId', siteId); destination.searchParams.set('siteOrigin', url.origin);
    let body;
    if (request.method === 'POST') {
      const reader = request.body?.getReader(), chunks = []; let size = 0;
      if (!reader) return reply('Missing request.', 400);
      try {
        while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 8192) { await reader.cancel(); return reply('Request is too large.', 413); } chunks.push(value); }
        const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        const parsed = JSON.parse(new TextDecoder().decode(bytes));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return reply('Invalid request.', 400);
        body = JSON.stringify({ ...parsed, siteId, siteOrigin: url.origin });
      } catch { return reply('Invalid request.', 400); }
    }
    try {
      // The connecting address rides along as advice for the platform's request budgets (it is never a security bound).
      const client = String(request.headers.get('cf-connecting-ip') || '').slice(0, 60);
      const upstream = await fetch(destination, { method: request.method, redirect: 'manual', headers: { 'content-type': 'application/json', accept: 'application/json', origin: url.origin,
        ...(client ? { 'x-ww-client-ip': client } : {}), ...(action === 'bookings' ? { ...passSourceOf(request), 'x-ww-language': callingLanguage(request, url.origin, language, languagePrefixes) } : {}), ...(request.headers.get('authorization') ? { authorization: request.headers.get('authorization') } : {}) }, ...(body ? { body } : {}), signal: AbortSignal.timeout(20000) });
      if (upstream.status >= 300 && upstream.status < 400) { await upstream.body?.cancel(); return reply('Your account is temporarily unavailable.', 503); }
      return new Response(upstream.body, { status: upstream.status, headers: { ...privateHeaders, 'content-type': 'application/json; charset=utf-8' } });
    } catch { return reply('Your account is temporarily unavailable.', 503); }
  }
  const prefix = bookingPrefix(path, languagePrefixes);
  const booking = /^\/_booking\/?$/.test(path) || Boolean(prefix);
  const account = /^\/_account(?:\/(?:stays|reservations|events|purchases|documents|callback|guests|membership|history|apply|invitation|(?:dates|reply|statement)(?:\/[A-Za-z0-9_-]{1,80})?))?\/?$/.test(path) || /^\/_guest-account\/?$/.test(path);
  if (!booking && !account) return null;
  if (account && !snapshot) return null;
  if (!['GET', 'HEAD'].includes(request.method)) return reply('Method not allowed.', 405);
  if (/^\/_guest-account/.test(path)) return new Response(null, { status: 302, headers: { ...privateHeaders, location: '/_account/' } });
  // Existing static pages at the reserved route need an explicit integration choice.
  if (env.ASSETS) {
    const existing = await env.ASSETS.fetch(new Request(new URL(`${path.replace(/\/$/, '')}/index.html`, url.origin)));
    const conflict = existing.ok; await existing.body?.cancel();
    if (conflict) return reply('This website already has a page at this account route. Contact the business to connect its account pages.', 409);
  }
  // The booking page in a language is drawn in that language's own home page when it has one, else in the main home page.
  let home = await shell(prefix ? `/${prefix}/` : '/'), homeHtml = '', usable = false;
  const read = async () => { usable = home.ok && /text\/html/.test(home.headers.get('content-type') || ''); homeHtml = usable ? await home.clone().text() : ''; usable = usable && /<main(?:\s|>)/i.test(homeHtml); };
  await read();
  if (prefix && !usable) { await home.body?.cancel(); home = await shell('/'); await read(); }
  if (!home.ok || !/text\/html/.test(home.headers.get('content-type') || '')) { await home.body?.cancel(); return booking ? null : reply('The website account page is temporarily unavailable.', 503); }
  const html = homeHtml;
  if (!/<main(?:\s|>)/i.test(html)) return booking ? null : reply('The website needs an account layout before accounts can be displayed.', 409);
  if (booking) return bookingPage(home, html, { siteId, accounts: Boolean(snapshot), origin: url.origin, path, head: request.method === 'HEAD', scheduler: Boolean(scheduler), lang: bookingLanguage(prefix, language), prefix });
  const section = path.split('/')[2] || 'summary';
  const body = `<section class="ww-customer-account" data-ww-customer-site="${escape(siteId)}" data-ww-account-section="${escape(section)}" data-ww-account-runtime="${CUSTOMER_RUNTIME_VERSION}"><nav aria-label="Customer account"><a href="/">Website</a> <a href="/_account/">My account</a> <a id="website-link" href="/" hidden>Visit website</a></nav><h1 id="title">My account</h1><p id="intro">Loading…</p><div id="content"></div><p id="status" role="status" aria-live="polite"></p><noscript>Enable JavaScript to sign in and manage your account.</noscript></section>`;
  // The account pages wear the site's own customer-account theme; portal.css stays on the portal, since its :root tokens
  // would restyle the website around them.
  const head = '<meta name="robots" content="noindex,nofollow"><link rel="stylesheet" href="/_account/assets/customer-account.css"><script type="module" src="/_account/assets/customer-account.js"></script>';
  return privatePage(composeCollectionPage(home, { head, first: accountPageStart(siteId), body }, { title: 'My account', origin: url.origin, canonical: new URL(path, url.origin).href, keepMain: true }), { head: request.method === 'HEAD' });
}
// A file sent from the account's documents section: same origin, one of the kinds a document may be, up to 25 MB, read
// to its end here so nothing larger reaches the platform. The sign-in rides along; the platform decides who may send.
const ACCOUNT_UPLOAD_LIMIT = 25 * 1024 * 1024;
async function accountUpload(request, env, { siteId, snapshot, url, platformOrigin, reply }) {
  if (!snapshot) return reply('Not found.', 404);
  if (request.method !== 'POST') return reply('Method not allowed.', 405);
  if (request.headers.get('origin') !== url.origin || !APP_UPLOAD_TYPES.test(request.headers.get('content-type') || '')) return reply('Use this website to access your account.', 403);
  if (!env.CUSTOMER_ACCOUNT_ACTOR_RATE || !env.CUSTOMER_ACCOUNT_SITE_RATE) return reply('Account access is temporarily unavailable.', 503);
  const limits = await Promise.all([env.CUSTOMER_ACCOUNT_ACTOR_RATE.limit({ key: `account:${request.headers.get('cf-connecting-ip') || 'unknown'}` }), env.CUSTOMER_ACCOUNT_SITE_RATE.limit({ key: `account:${siteId}` })]);
  if (limits.some(limit => !limit.success)) return reply('Please wait a moment and try again.', 429);
  if (Number(request.headers.get('content-length') || 0) > ACCOUNT_UPLOAD_LIMIT) return reply('That file is over 25 MB. Split it into parts and add each.', 413);
  const reader = request.body?.getReader(), chunks = []; let size = 0;
  if (!reader) return reply('Missing request.', 400);
  try {
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > ACCOUNT_UPLOAD_LIMIT) { await reader.cancel(); return reply('That file is over 25 MB. Split it into parts and add each.', 413); } chunks.push(value); }
  } catch { return reply('Invalid request.', 400); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const destination = new URL('/api/customer-account', platformOrigin);
  destination.searchParams.set('action', 'upload'); destination.searchParams.set('siteId', siteId); destination.searchParams.set('siteOrigin', url.origin);
  try {
    const client = String(request.headers.get('cf-connecting-ip') || '').slice(0, 60), fileName = String(request.headers.get('x-ww-file-name') || '').slice(0, 600);
    const upstream = await fetch(destination, { method: 'POST', redirect: 'manual', body: bytes, signal: AbortSignal.timeout(60000), headers: { 'content-type': request.headers.get('content-type'), accept: 'application/json', origin: url.origin,
      ...(client ? { 'x-ww-client-ip': client } : {}), ...(fileName ? { 'x-ww-file-name': fileName } : {}), ...(request.headers.get('authorization') ? { authorization: request.headers.get('authorization') } : {}) } });
    if (upstream.status >= 300 && upstream.status < 400) { await upstream.body?.cancel(); return reply('Your account is temporarily unavailable.', 503); }
    return new Response(upstream.body, { status: upstream.status, headers: { ...privateHeaders, 'content-type': 'application/json; charset=utf-8' } });
  } catch { return reply('Your account is temporarily unavailable.', 503); }
}
export function addCustomerAccountNav(response, snapshot, siteId) {
  if (!snapshot || typeof HTMLRewriter === 'undefined') return response;
  // The owner may leave the link out of the menu, or name it (customer-accounts.js). Left out, none is added and the rest
  // stays: a link of the website's own still opens the sign-in panel, and the shop still knows who is signed in.
  let header = 'pending', content = false, menu = false, nav = false, linked = snapshot.menuLink === false, itemClass = '', linkClass = '', itemSeen = false, linkSeen = false, styled = false;
  const label = escape(String(snapshot.menuLabel || '').slice(0, 30) || 'My account');
  const cleanClass = value => String(value || '').split(/\s+/).filter(token => /^[a-zA-Z0-9_-]+$/.test(token)
    && !['active', 'current', 'selected', 'is-active', 'is-current'].includes(token)).join(' ');
  const link = () => ` <a${linkClass ? ` class="${linkClass}"` : ''} href="/_account/" data-ww-account-link>${label}</a>`;
  return new HTMLRewriter().on('main, article', { element() { content = true; } })
    .on('header', { element(element) {
      if (header !== 'pending' || content) return;
      header = 'open'; element.onEndTag(end => { if (!linked && !menu && !nav) end.before(link(), { html: true }); header = 'closed'; });
    } })
    .on('header nav', { element(element) {
      if (header !== 'open' || nav) return;
      nav = true; element.onEndTag(end => { if (!linked && !menu) end.before(link(), { html: true }); });
    } })
    .on('header nav ul, header ul.nav-list, header ul#primary-nav', { element(element) {
      if (header !== 'open' || menu) return;
      menu = true; element.setAttribute('data-ww-customer-nav', ''); element.onEndTag(end => { if (!linked) end.before(`<li${itemClass ? ` class="${itemClass}"` : ''}>${link()}</li>`, { html: true }); });
    } })
    .on('header nav ul > li, header ul.nav-list > li, header ul#primary-nav > li', { element(element) {
      if (header === 'open' && !itemSeen) { itemSeen = true; itemClass = cleanClass(element.getAttribute('class')); }
    } })
    .on('header a[href]', { element(element) {
      if (header !== 'open') return;
      if (/^\/_account\/?$/.test(element.getAttribute('href') || '')) { linked = true; element.setAttribute('data-ww-account-link', ''); }
    } })
    .on('header nav a[href], header ul.nav-list a[href], header ul#primary-nav a[href]', { element(element) {
      if (header === 'open' && !linkSeen) { linkSeen = true; linkClass = cleanClass(element.getAttribute('class')); }
    } })
    .on('head', { element(element) { element.onEndTag(end => { if (!styled) end.before('<link rel="stylesheet" href="/_account/assets/customer-account.css">', { html: true }); }); } })
    .on('link[href="/_account/assets/customer-account.css"]', { element() { styled = true; } })
    .on('body', { element(element) { element.append(`<script type="module" src="/_account/assets/customer-session.js" data-ww-customer-site="${escape(siteId)}"></script>`, { html: true }); } }).transform(response);
}
