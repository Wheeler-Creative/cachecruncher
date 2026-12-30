// Record a promotion only for the exact approval this run was given.
import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { headers, insertRow, patchRows, restUrl, requireEnvironment, updateBuildsForRequest, updateRequest } from "./lib.mjs";

const invokedDirectly = process.argv[1]
  && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);

export async function applyRequestStatus({ status, requestId, env = process.env, fetchImpl = fetch, now = new Date() }) {
  if (!status) throw new Error("Status is required");
  if (!requestId) throw new Error("Request id is required");
  const commit = (value) => (/^[0-9a-f]{40}$/.test(value || "") ? value : null);
  const approved = commit(env.APPROVED_COMMIT), base = commit(env.APPROVED_BASE_COMMIT);
  // A late workflow must not update a new preview of the same request, or mark a deployment failed
  // after a later step did not finish. Legacy approvals have no base pin.
  const pinned = base && ["preview-cleaned", "failed", "deployed"].includes(status);
  if (pinned && !approved) throw new Error("Missing approved commit");
  const query = pinned && `?id=eq.${encodeURIComponent(requestId)}&approved_commit_sha=eq.${approved}`
    + `&planning_context->>approvedBaseCommit=eq.${base}&approval_status=eq.approved`
    + (status === "preview-cleaned" ? "&status=eq.deployed" : "&status=eq.preview_ready&deployed_at=is.null");
  async function record(patch) {
    if (!pinned) return updateRequest(requestId, patch, fetchImpl);
    const response = await fetchImpl(restUrl("edit_requests", query + "&select=id"), {
      method: "PATCH", headers: headers({ Prefer: "return=representation" }), body: JSON.stringify(patch)
    });
    if (!response.ok || !(await response.json()).length) throw new Error("This promotion could not update its approval");
  }
  if (status === "preview-cleaned") {
    await record({ preview_worker_name: null });
    return;
  }
  // The publish refused a branch that was not the commit the owner approved (find-approved.mjs). Nothing is written
  // to the request itself: it stays approved, not failed, and the platform's publish recovery reads this event, hands
  // the preview back to the owner with the reason, and never starts the publish again for that approval.
  if (status === "refused") {
    await insertRow("edit_request_events", {
      request_id: requestId,
      event_type: "promotion_refused",
      payload: {
        reason: env.REFUSAL || "branch_moved",
        approvedCommit: approved,
        ...(env.REFUSAL_DETAIL ? { detail: env.REFUSAL_DETAIL.slice(0, 200) } : {}),
        ...(base ? { approvedBaseCommit: base } : {}),
        ...(commit(env.BASE_COMMIT) ? { baseCommit: env.BASE_COMMIT } : {}),
        branchHead: commit(env.BRANCH_HEAD),
        run: env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY && env.GITHUB_RUN_ID
          ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : null,
        at: now.toISOString()
      }
    }, fetchImpl);
    return;
  }
  const timestamp = now.toISOString();
  const patch = {
    status,
    updated_at: timestamp,
    ...(env.PREVIEW_URL ? { preview_url: env.PREVIEW_URL } : {}),
    ...(status === "preview_ready" ? { approval_status: "pending" } : {}),
    ...(env.PREVIEW_WORKER_NAME ? { preview_worker_name: env.PREVIEW_WORKER_NAME } : {}),
    ...(env.REQUEST_BRANCH ? { request_branch: env.REQUEST_BRANCH } : {}),
    ...(env.PULL_REQUEST_URL ? { pull_request_url: env.PULL_REQUEST_URL } : {}),
    ...(status === "deployed" ? {
      deployed_at: timestamp,
      ...(commit(env.MERGE_COMMIT) ? { merged_commit_sha: env.MERGE_COMMIT } : {}),
      preview_url: null
    } : {})
  };

  // The AWS coordinator keeps site_builds and edit_requests together. The
  // Actions fallback must do the same or the operator console reports a
  // successfully published change as preview_ready forever. Patch the build
  // first: if Supabase refuses it, the request remains approved and retryable.
  if (status === "deployed") {
    const deployed = {
      status: "deployed",
      deployed_at: timestamp,
      updated_at: timestamp
    };
    if (pinned) {
      const current = await fetchImpl(restUrl("edit_requests", query + "&select=id"), { headers: headers() });
      if (!current.ok || !(await current.json()).length) throw new Error("This promotion is no longer current");
      await patchRows("site_builds", `?edit_request_id=eq.${encodeURIComponent(requestId)}&tested_commit_sha=eq.${approved}`, deployed, fetchImpl);
    } else await updateBuildsForRequest(requestId, deployed, fetchImpl);
  }
  await record(patch);
}

if (invokedDirectly) {
  const [status] = process.argv.slice(2);
  requireEnvironment(["REQUEST_ID", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  await applyRequestStatus({ status, requestId: process.env.REQUEST_ID });
  console.log(`Request ${process.env.REQUEST_ID} updated to ${status}`);
}
