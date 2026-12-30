// Publish only the reviewed pull request, shared by AWS and the managed website workflow.
// The installer supplies the same mergeReadiness function the platform runs when recording approval.
const SHA = /^[0-9a-f]{40}$/i;
const GITHUB_API = "https://api.github.com";
export const MERGE_TRIES = 4;
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const denied = (answer) => [401, 403].includes(answer.status) && !faultOnGitHub(answer);

// One GitHub API call: { ok, status, body }, status 0 when GitHub could not be reached.
export function githubApi(token, fetchImpl = fetch) {
  return async (method, apiPath, body = undefined) => {
    try {
      const response = await fetchImpl(`${GITHUB_API}${apiPath}`, {
        method, signal: AbortSignal.timeout(15_000),
        headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`,
          "x-github-api-version": "2022-11-28", "user-agent": "wheelerswebsites-build",
          ...(body === undefined ? {} : { "content-type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      const text = await response.text();
      let parsed = null;
      try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { message: text.slice(0, 300) }; }
      return { ok: response.ok, status: response.status, body: parsed };
    } catch (error) {
      return { ok: false, status: 0, body: { message: String(error?.message || error).slice(0, 300) } };
    }
  };
}

const faultOnGitHub = (answer) => answer.status === 0 || answer.status === 429 || answer.status >= 500
  || /already in progress|timed? ?out|rate limit/i.test(String(answer.body?.message || ""));

// The request's pull request: the newest one whose head is the request branch, open or not.
export async function findPullRequest(api, { repositorySlug, requestBranch }) {
  const owner = repositorySlug.split("/")[0];
  const listed = await api("GET", `/repos/${repositorySlug}/pulls?state=all&per_page=10&head=${encodeURIComponent(`${owner}:${requestBranch}`)}`);
  if (!listed.ok) {
    throw Object.assign(new Error(`site.publish could not read the pull request (${listed.status || "unreachable"})`),
      { denied: denied(listed) });
  }
  const pulls = (Array.isArray(listed.body) ? listed.body : []).filter((pull) => pull?.head?.ref === requestBranch);
  pulls.sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
  return pulls.find((pull) => pull.state === "open") || pulls[0] || null;
}

// Where the pull request stands for this approval: "merge" (open at the approved commit), "merged" (merged at it
// already: an earlier attempt), or a refusal { refused: { reason, approvedCommit, branchHead } }.
export function pullRequestStanding(pull, approvedCommit) {
  const head = SHA.test(pull?.head?.sha || "") ? pull.head.sha.toLowerCase() : null;
  if (!pull) return { refused: { reason: "merge_unknown", approvedCommit, branchHead: null, detail: "no pull request" } };
  if (!head) return { refused: { reason: "merge_unknown", approvedCommit, branchHead: null } };
  if (pull.merged_at || pull.merged) {
    if (head === approvedCommit && (!SHA.test(pull.merge_commit_sha || "") || pull.base?.ref !== "main")) {
      return { refused: { reason: "merge_unknown", approvedCommit, branchHead: head } };
    }
    return head === approvedCommit && SHA.test(pull.merge_commit_sha || "")
      ? { standing: "merged", mergeCommitSha: pull.merge_commit_sha.toLowerCase(), number: pull.number }
      : { refused: { reason: "branch_moved", approvedCommit, branchHead: head, detail: "merged at another commit" } };
  }
  if (pull.state !== "open") return { refused: { reason: "merge_blocked", approvedCommit, branchHead: head, detail: "pull request closed" } };
  if (head !== approvedCommit) return { refused: { reason: "branch_moved", approvedCommit, branchHead: head } };
  return { standing: "merge", number: pull.number, title: String(pull.title || "").slice(0, 200) };
}

// Listing a pull request can fail independently of merging it. A missing result is not proof the branch moved.
export async function approvedPull(api, target, { wait = pause, tries = MERGE_TRIES } = {}) {
  for (let attempt = 1; ; attempt++) {
    let standing;
    try {
      const pull = await findPullRequest(api, target);
      standing = pullRequestStanding(pull, target.approvedCommit);
      if (standing.refused && SHA.test(pull?.base?.sha || "")) standing.refused.baseCommit = pull.base.sha.toLowerCase();
    } catch (error) {
      if (!("denied" in error)) throw error;
      standing = { refused: { reason: error.denied ? "merge_blocked" : "merge_unknown",
        approvedCommit: target.approvedCommit, branchHead: null } };
    }
    if (standing.refused?.reason !== "merge_unknown" || attempt >= tries) {
      if (standing.refused && target.baseCommit) standing.refused.approvedBaseCommit = target.baseCommit;
      return standing;
    }
    await wait(attempt * 1000);
  }
}

// A 405 does not identify the cause. Check both check runs and older commit statuses.
// No registered checks is valid on sites with path-filtered workflows.
async function checkBlocker(api, repo, sha) {
  const [runs, status] = await Promise.all([
    api("GET", `${repo}/commits/${sha}/check-runs?filter=latest&per_page=100`),
    api("GET", `${repo}/commits/${sha}/status`)
  ]);
  if (denied(runs) || denied(status)) return "permission_denied";
  const checks = runs.body?.check_runs;
  if (status.ok && ["error", "failure"].includes(status.body?.state)) return "status_failed";
  if (runs.ok && Array.isArray(checks) && checks.some((run) => run.status === "completed"
    && !["neutral", "skipped", "success"].includes(run.conclusion))) return "check_failed";
  if (!runs.ok || !Array.isArray(checks) || runs.body.total_count > checks.length || checks.some((run) => run.status !== "completed")
    || !status.ok || !status.body?.state || (status.body.state === "pending" && status.body.total_count !== 0)) return "merge_unknown";
  return null;
}

// Re-read after every failed write, including the final one. An uncertain read never authorizes another write.
export async function mergePull(api, target, { mergeReadiness, readGit, message, wait = pause, tries = MERGE_TRIES }) {
  const { repositorySlug, number, title, approvedCommit, baseCommit, gate } = target;
  const repo = `/repos/${repositorySlug}`;
  const path = `${repo}/pulls/${number}`;
  const pin = baseCommit ? { approvedBaseCommit: baseCommit } : {};
  let lastWrite;
  let writes = 0;
  let reads = 0;
  for (;;) {
    const read = await api("GET", path);
    const pull = read.ok ? read.body : null;
    let detail;
    const refuse = (reason, observed = pull?.base?.sha) => ({ refused: {
      reason, approvedCommit, branchHead: SHA.test(pull?.head?.sha || "") ? pull.head.sha.toLowerCase() : null,
      ...pin, ...(detail ? { detail } : {}), baseCommit: SHA.test(observed || "") ? observed.toLowerCase() : null
    } });
    const merged = pull?.merged || pull?.merged_at;
    if (merged) {
      const standing = pullRequestStanding(pull, approvedCommit);
      if (standing.mergeCommitSha) return { mergeCommitSha: standing.mergeCommitSha };
      if (standing.refused.reason !== "merge_unknown") return refuse(standing.refused.reason);
    }
    let reason = denied(read) ? "merge_blocked" : merged ? "merge_unknown"
      : mergeReadiness(pull, { commit: approvedCommit, baseCommit })?.reason;
    if (!reason && target.requestBranch && pull.head.ref !== target.requestBranch) return refuse("branch_moved");
    if (pull && !merged && !["branch_moved", "merge_conflict", "base_moved"].includes(reason)
      && (lastWrite?.status === 405 || gate || ["blocked", "unstable"].includes(pull.mergeable_state))) {
      const checks = await checkBlocker(api, repo, approvedCommit);
      if (checks && checks !== "merge_unknown") {
        reason = "merge_blocked";
        detail = checks;
      } else if (checks || gate) reason ||= "merge_unknown";
    }
    if (pull && !merged && lastWrite && !faultOnGitHub(lastWrite) && (!reason || reason === "merge_unknown")) {
      const policy = denied(lastWrite) || /permission|protected|policy|rule|review|check|not allowed/i.test(lastWrite.body?.message || "");
      reason = policy ? "merge_blocked" : "merge_unknown";
      if (policy) detail = denied(lastWrite) ? "permission_denied" : "repository_policy";
      else if (lastWrite.status === 405) detail = "merge_denied";
    }
    if (!reason) {
      // Also protect approvals predating the base pin. The current main must already be in the approved tree's history.
      const expected = baseCommit || pull.base.sha;
      const ancestor = await readGit(["merge-base", expected, approvedCommit]).catch(() => null);
      if (!SHA.test(ancestor || "")) reason = "merge_unknown";
      else if (ancestor !== expected) return refuse("base_moved");
      else {
        const main = await api("GET", `${repo}/git/ref/heads/main`);
        if (!main.ok || !SHA.test(main.body?.object?.sha || "")) reason = denied(main) ? "merge_blocked" : "merge_unknown";
        else if (main.body.object.sha !== expected) return refuse("base_moved", main.body.object.sha);
      }
    }
    if (reason) {
      if (reason !== "merge_unknown" || ++reads >= tries) return refuse(reason);
      await wait(reads * 1000);
      continue;
    }
    if (lastWrite) {
      if (writes >= tries) return refuse("merge_unknown");
      // Wait after readback, then do a fresh preflight before retrying a transient failure.
      await wait(writes * 60_000);
      lastWrite = null;
      continue;
    }
    writes++;
    lastWrite = await api("PUT", `${path}/merge`, {
      sha: approvedCommit, merge_method: "squash", commit_title: `${title || "Website change"} (#${number})`,
      ...(message ? { commit_message: message } : {})
    });
    if (lastWrite.ok && lastWrite.body?.merged !== false && SHA.test(lastWrite.body?.sha || "")) {
      return { mergeCommitSha: lastWrite.body.sha.toLowerCase() };
    }
  }
}

// GitHub's squash API accepts a head precondition only. Do not deploy if main moved during the call or the build,
// or if the squash produced anything other than the exact approved tree. Also runs on recovery after a lost response.
export async function verifyDeployment(readGit, { approvedCommit, baseCommit, mergeCommitSha }, remoteGit) {
  const [head, parents, tree, approvedTree] = await Promise.all([
    readGit(["rev-parse", "HEAD"]), readGit(["show", "-s", "--format=%P", "HEAD"]),
    readGit(["rev-parse", "HEAD^{tree}"]), readGit(["rev-parse", `${approvedCommit}^{tree}`])
  ]);
  if (!SHA.test(head) || head !== mergeCommitSha || (baseCommit && parents !== baseCommit)
    || !SHA.test(tree) || tree !== approvedTree) throw new Error("The merged revision does not match the approved website and base");
  if (remoteGit) {
    const latest = await remoteGit(["ls-remote", "--heads", "origin", "refs/heads/main"]);
    if (latest.split(/\s+/)[0] !== head) throw new Error("Main moved while building the approved website");
  }
  return head;
}
