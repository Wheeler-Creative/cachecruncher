import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { headers, loadConfig, requireEnvironment, restUrl, waitForRepositoryRegistration } from "./lib.mjs";
import { recordCopiedForms, scanCopiedForms, websiteQuestionReader } from "./copied-forms.mjs";

// Run only when executed as the workflow's script; imported (by a test of chunksFor) it does nothing.
const isMain = Boolean(process.argv[1]) && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
if (isMain && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
  console.log("Supabase credentials not configured in this repository; skipping index.");
  process.exit(0);
}
if (isMain) requireEnvironment(["GITHUB_REPOSITORY"]);
const config = isMain ? await loadConfig() : null;
const MAX_CHUNK_CHARS = 3500;
// The files an owner's change touches most are read first, so the source budget (maxSourceBytes) is never spent before
// them. In name order, Banner's Cave's 36 copied pages and the platform's scripts filled its 500 KB ahead of
// public/styles.css (2026-12-15), and its assistant could not read the styles its home page's flip book was made of.
const FIRST = ["public/index.html", "public/styles.css"];
export function indexOrder(a, b) {
  const rank = (file) => (FIRST.includes(file) ? 0 : file.startsWith("layout/") ? 1 : 2);
  return rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);
}
const CHUNK_OVERLAP_CHARS = 300;

function allowedPath(filePath) {
  const normalized = path.posix.normalize(String(filePath).replaceAll("\\", "/"));
  const root = normalized.split("/")[0];
  return !normalized.startsWith("../")
    && config.allowedRoots.includes(root)
    && config.allowedExtensions.includes(path.posix.extname(normalized));
}

async function listFiles(directory) {
  if (!existsSync(directory)) return [];
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const relative = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) return listFiles(relative);
    return entry.isFile() && allowedPath(relative) ? [relative] : [];
  }));
  return nested.flat();
}

// A chunk boundary never splits a surrogate pair: an emoji cut in half is an unpaired surrogate, which the
// database refuses as invalid text (Flyloop carried this fix in its own copy of this file, 2026-08-30, and a
// runtime upgrade would have put the unsafe version back).
function safeUnicodeBoundary(content, index) {
  if (index <= 0 || index >= content.length) return index;
  const previous = content.charCodeAt(index - 1);
  const current = content.charCodeAt(index);
  return previous >= 0xD800 && previous <= 0xDBFF && current >= 0xDC00 && current <= 0xDFFF ? index - 1 : index;
}

export function chunksFor(filePath, content, repositoryId, commit) {
  const chunks = [];
  let start = 0;
  while (start < content.length) {
    let end = Math.min(start + MAX_CHUNK_CHARS, content.length);
    if (end < content.length) {
      const newline = content.lastIndexOf("\n", end);
      if (newline > start + MAX_CHUNK_CHARS / 2) end = newline;
    }
    end = safeUnicodeBoundary(content, end);
    const chunk = content.slice(start, end).trim();
    if (chunk) {
      chunks.push({
        repository_id: repositoryId,
        file_path: filePath,
        chunk_index: chunks.length,
        content: chunk,
        content_hash: createHash("sha256").update(chunk).digest("hex"),
        indexed_commit: commit,
        updated_at: new Date().toISOString()
      });
    }
    if (end >= content.length) break;
    start = safeUnicodeBoundary(content, Math.max(end - CHUNK_OVERLAP_CHARS, start + 1));
  }
  return chunks;
}

async function findRepository({
  attempts = Number(process.env.INDEX_REGISTRATION_ATTEMPTS || 12),
  waitMs = Number(process.env.INDEX_REGISTRATION_WAIT_MS || 5000)
} = {}) {
  // A new repository's first push starts this workflow immediately. The build
  // coordinator registers it after consuming site.assemble's completed result,
  // so this action can reach Supabase before that coordinator pass does.
  // Wait through that bounded handoff instead of failing a successful build.
  const repository = await waitForRepositoryRegistration({
    config,
    attempts,
    waitMs,
    load: async () => {
      const response = await fetch(restUrl("site_repositories", "?select=id,repo_slug,site_id"), { headers: headers() });
      if (!response.ok) throw new Error(`Unable to load repository registration: ${await response.text()}`);
      return response.json();
    },
    onWait: (attempt) => {
      console.log(`Repository registration is not visible yet; waiting (${attempt}/${attempts})`);
    }
  });
  if (repository) return repository;
  throw new Error(`No site repository registration matches ${config.repository} after ${attempts} checks`);
}

async function indexAvailable() {
  const response = await fetch(restUrl("site_code_chunks", "?select=id&limit=1"), { headers: headers() });
  if (response.ok) return true;
  const detail = await response.text();
  if (response.status === 404 || /PGRST205|site_code_chunks/.test(detail)) {
    console.log("Code index migration 0008 is not applied; skipping index refresh");
    return false;
  }
  throw new Error(`Unable to probe code index: ${detail}`);
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One database write, tried again when the database is busy or cannot be reached.
async function write(what, url, init, wait) {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(url, init).catch((error) => ({ ok: false, status: 503, text: async () => error?.message || String(error) }));
    if (response.ok) return;
    if (attempt >= 4 || (response.status !== 429 && response.status < 500)) throw new Error(`${what}: ${await response.text()}`);
    await wait(attempt * 2000);
  }
}

// The new rows go in over the old ones (one row for each piece of a file), and only once every one is written are the
// rows this run did not write removed: a write that fails leaves the assistant the files it had.
export async function replaceIndex(repositoryId, chunks, { wait = pause } = {}) {
  const writtenAt = new Date().toISOString();
  for (let offset = 0; offset < chunks.length; offset += 100) {
    await write("Unable to write code index", restUrl("site_code_chunks", "?on_conflict=repository_id,file_path,chunk_index"), {
      method: "POST",
      headers: headers({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify(chunks.slice(offset, offset + 100).map((chunk) => ({ ...chunk, updated_at: writtenAt })))
    }, wait);
  }
  await write("Unable to clear previous code index", restUrl("site_code_chunks", `?repository_id=eq.${encodeURIComponent(repositoryId)}&updated_at=lt.${encodeURIComponent(writtenAt)}`), {
    method: "DELETE",
    headers: headers({ Prefer: "return=minimal" })
  }, wait);
}

// The forms copied from the old website, for the owner's portal (copied-forms.mjs). A failure here is a warning: the
// code index below still refreshes, and the next deploy records the forms again.
async function refreshCopiedForms(repository) {
  try {
    const read = await websiteQuestionReader();
    if (!read || !repository.site_id) return;
    const forms = await scanCopiedForms("public", { read });
    const result = await recordCopiedForms({ siteId: repository.site_id, forms, restUrl, headers });
    if (!result.skipped) console.log(`Recorded ${result.recorded} copied form(s); removed ${result.removed}`);
  } catch (error) {
    console.log(`::warning::Copied forms were not recorded: ${String(error?.message || error).slice(0, 300)}`);
  }
}

if (isMain && await indexAvailable()) {
  const repository = await findRepository();
  await refreshCopiedForms(repository);
  const files = (await Promise.all(config.allowedRoots.map(listFiles))).flat().sort(indexOrder);
  const commit = process.env.GITHUB_SHA || execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const chunks = [];
  let usedBytes = 0;

  for (const file of files) {
    const content = (await readFile(file, "utf8")).slice(0, config.maxFileBytes);
    const bytes = Buffer.byteLength(content);
    if (usedBytes + bytes > config.maxSourceBytes) continue;
    chunks.push(...chunksFor(file, content, repository.id, commit));
    usedBytes += bytes;
  }

  if (!chunks.length) throw new Error("No eligible source code found for indexing");
  await replaceIndex(repository.id, chunks);
  console.log(`Indexed ${chunks.length} chunks from ${files.length} candidate files at ${commit}`);
}
