// Records the forms copied from a website's old site (each <form data-ww-form="<id>"> in public/**/*.html) in the
// platform's site_copied_forms, so the owner's portal lists them (docs/email/email-setup.md, "Forms from the old
// website"). Run by index-code.mjs on every deploy: the website's rows are replaced by what its pages carry now.
//
// A copied form (scripts/migration/source-form-lib.mjs in the platform) is written as
//   <form action="/api/contact" method="post" data-ww-form="<id>" data-ww-form-questions="<JSON, entity-escaped>">
//     <input type="hidden" name="form" value="<id>"><input type="hidden" name="page" value="<path>"> ...
// Its questions are read as strictly as the website's own Worker reads them (readFormQuestions in
// scripts/contact-form-lib.mjs, which every website has); a form whose questions it would refuse is left out here too.
// Nothing here needs a parser library: the form's opening tag is read attribute by attribute, with its characters
// unescaped as a browser would.
import { existsSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const FORM_ID = /^[a-z0-9-]{1,64}$/;
const PAGE = /^[/][A-Za-z0-9._~%/-]{0,300}$/;
// At most this many forms a website, and pages read no larger than this: a website is far below both.
export const COPIED_FORM_LIMITS = Object.freeze({ forms: 500, fileBytes: 5 * 1024 * 1024, title: 200 });

const NAMED = { quot: "\"", amp: "&", lt: "<", gt: ">", apos: "'", nbsp: " " };
// An attribute's characters as written in the page, unescaped: the named entities a page uses for markup and numeric
// ones. Anything else is left as written.
export function decodeEntities(value) {
  return String(value ?? "").replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name) => {
    const key = name.toLowerCase();
    if (key[0] !== "#") return Object.hasOwn(NAMED, key) ? NAMED[key] : whole;
    const code = key[1] === "x" ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
  });
}

// The attributes of one opening tag ("<form a="1" b='2' c=3 d>"), names in lower case, values unescaped. The first of
// a repeated name wins, as in a browser.
export function parseAttributes(tag) {
  const attributes = {};
  const source = String(tag).replace(/^<[a-z0-9-]+/i, "").replace(/\/?>$/, "");
  const pattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const match of source.matchAll(pattern)) {
    const name = match[1].toLowerCase();
    if (Object.hasOwn(attributes, name)) continue;
    attributes[name] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

// Every opening tag of one element in html: its source and where it ends. A quoted ">" stays inside the tag.
function openingTags(html, name) {
  const tags = [];
  const start = new RegExp(`<${name}(?=[\\s>/])`, "gi");
  for (let match = start.exec(html); match; match = start.exec(html)) {
    let at = match.index + match[0].length;
    let quote = "";
    for (; at < html.length; at += 1) {
      const character = html[at];
      if (quote) { if (character === quote) quote = ""; } else if (character === "\"" || character === "'") quote = character;
      else if (character === ">") break;
    }
    if (at >= html.length) break;
    tags.push({ source: html.slice(match.index, at + 1), start: match.index, end: at + 1 });
    start.lastIndex = at + 1;
  }
  return tags;
}

// Comments, scripts, styles and templates hold no form a visitor sees: blanked (same length, so places still line up).
const blank = (text) => text.replace(/[^\n]/g, " ");
const visible = (html) => String(html).replace(/<!--[\s\S]*?(?:-->|$)/g, blank)
  .replace(/<(script|style|template)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, blank);

// The address a page file is served at: public/index.html is /, public/about/index.html is /about/, public/a.html is /a.
export function pagePathFor(file, root = "public") {
  const relative = path.posix.relative(root.replaceAll("\\", "/"), String(file).replaceAll("\\", "/"));
  if (relative === "index.html") return "/";
  if (relative.endsWith("/index.html")) return `/${relative.slice(0, -"index.html".length)}`;
  return `/${relative.replace(/\.html?$/i, "")}`;
}

// The copied forms of one page, in the order they appear: { id, page, title, core, questions } each. `read` is the
// website's own readFormQuestions; a form it refuses, or one without a usable id, is left out.
export function copiedFormsInHtml(html, { page = "/", read } = {}) {
  const text = visible(html);
  const forms = [];
  for (const tag of openingTags(text, "form")) {
    const attributes = parseAttributes(tag.source);
    const id = String(attributes["data-ww-form"] || "");
    if (!FORM_ID.test(id) || !Object.hasOwn(attributes, "data-ww-form-questions")) continue;
    const questions = read(attributes["data-ww-form-questions"]);
    if (!questions) continue;
    // The page the form names in its hidden input, up to the form's end; the file's own address otherwise.
    const close = text.slice(tag.end).search(/<\/form\s*>/i);
    const inside = text.slice(tag.end, close < 0 ? undefined : tag.end + close);
    let named = "";
    for (const input of openingTags(inside, "input")) {
      const field = parseAttributes(input.source);
      if (field.name === "page") { named = String(field.value || ""); break; }
    }
    const own = PAGE.test(named) && !named.includes("..") && !named.includes("//");
    forms.push({ id, page: own ? named : page, ownPage: !own || named === page, title: String(questions.title || "").slice(0, COPIED_FORM_LIMITS.title),
      core: questions.core || {}, questions: questions.questions.map(({ key, kind, label, required, options }) => ({ key, kind, label, required: required === true, ...(options ? { options } : {}) })) });
  }
  return forms;
}

async function htmlFiles(directory) {
  if (!existsSync(directory)) return [];
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const relative = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) return htmlFiles(relative);
    return entry.isFile() && /\.html?$/i.test(entry.name) ? [relative] : [];
  }));
  return nested.flat();
}

// Every copied form of the website under root, in a stable order (by page address, then by place on the page), each
// once: a form that appears on more than one page (a translated copy of its page) is kept where its own page is.
export async function scanCopiedForms(root = "public", { read }) {
  const found = [];
  for (const file of (await htmlFiles(root)).sort()) {
    if ((await stat(file)).size > COPIED_FORM_LIMITS.fileBytes) continue;
    const html = await readFile(file, "utf8");
    if (!html.includes("data-ww-form")) continue;
    const page = pagePathFor(file, root);
    copiedFormsInHtml(html, { page, read }).forEach((form, order) => found.push({ ...form, file: page, order }));
  }
  found.sort((a, b) => (a.page < b.page ? -1 : a.page > b.page ? 1 : a.file < b.file ? -1 : a.file > b.file ? 1 : a.order - b.order));
  const byId = new Map();
  for (const form of found) {
    const seen = byId.get(form.id);
    if (!seen || (!seen.ownPage && form.ownPage)) byId.set(form.id, form);
  }
  return [...byId.values()].slice(0, COPIED_FORM_LIMITS.forms)
    .map(({ id, page, title, core, questions }, position) => ({ id, page, title, core, questions, position }));
}

// The website's own question reader (scripts/contact-form-lib.mjs, beside this folder in every website). A website
// without one cannot answer a copied form either, so it has none to list.
export async function websiteQuestionReader(root = process.cwd()) {
  const library = path.join(root, "scripts", "contact-form-lib.mjs");
  if (!existsSync(library)) return null;
  const { readFormQuestions } = await import(pathToFileURL(library).href).catch(() => ({}));
  return typeof readFormQuestions === "function" ? readFormQuestions : null;
}

// The rows for site_copied_forms.
export function copiedFormRows(siteId, forms, now = new Date().toISOString()) {
  return forms.map((form) => ({ site_id: siteId, form_id: form.id, page: form.page, title: form.title, questions: form.questions, core: form.core,
    position: form.position, updated_at: now }));
}

// Replaces the website's rows with forms: writes each (a form already there is updated), then removes the ones its pages
// no longer carry. Quietly does nothing where the table is not there yet. Returns { skipped } or { recorded, removed }.
export async function recordCopiedForms({ siteId, forms, restUrl, headers, fetchImpl = fetch, log = console.log }) {
  const probe = await fetchImpl(restUrl("site_copied_forms", "?select=form_id&limit=1"), { headers: headers() });
  if (!probe.ok) {
    const detail = await probe.text();
    if (probe.status === 404 || /PGRST205|site_copied_forms/.test(detail)) {
      log("The copied forms table is not there yet; skipping copied forms");
      return { skipped: "no_table" };
    }
    throw new Error(`Unable to probe copied forms: ${detail}`);
  }
  const site = `site_id=eq.${encodeURIComponent(siteId)}`;
  if (forms.length) {
    const write = await fetchImpl(restUrl("site_copied_forms", "?on_conflict=site_id,form_id"), {
      method: "POST",
      headers: headers({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify(copiedFormRows(siteId, forms))
    });
    if (!write.ok) throw new Error(`Unable to record copied forms: ${await write.text()}`);
  }
  // Every id is [a-z0-9-], so the list needs no quoting.
  const keep = forms.length ? `&form_id=not.in.(${forms.map((form) => form.id).join(",")})` : "";
  const remove = await fetchImpl(restUrl("site_copied_forms", `?${site}${keep}`), { method: "DELETE", headers: headers({ Prefer: "return=representation" }) });
  if (!remove.ok) throw new Error(`Unable to remove old copied forms: ${await remove.text()}`);
  const removed = (await remove.json().catch(() => [])).length || 0;
  return { recorded: forms.length, removed };
}
