// Merge or verify a managed website promotion in Actions using the same checks as AWS.
import { execFileSync } from "node:child_process";
import { appendFile } from "node:fs/promises";
import { mergeReadiness } from "./merge-readiness.mjs";
import { approvedPull, githubApi, mergePull, verifyDeployment } from "./publish-approved.mjs";

const { APPROVED: approvedCommit, APPROVED_BASE_COMMIT: baseCommit, GITHUB_REPOSITORY: repositorySlug,
  BRANCH: requestBranch, GATE: gate, MERGE_COMMIT: mergeCommitSha } = process.env;
const sha = /^[0-9a-f]{40}$/;
if (!sha.test(approvedCommit) || (baseCommit && !sha.test(baseCommit))) throw new Error("No approved commit to publish");
const readGit = async (args) => execFileSync("git", args, { encoding: "utf8" }).trim();

if (process.argv[2] === "verify") {
  await verifyDeployment(readGit, { approvedCommit, baseCommit, mergeCommitSha }, readGit);
} else if (process.argv[2] === "merge") {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repositorySlug) || !/^[\w./-]+$/.test(requestBranch) || requestBranch === "main") {
    throw new Error("Invalid repository or request branch");
  }
  const api = githubApi(process.env.GH_TOKEN);
  const target = { repositorySlug, approvedCommit, baseCommit, requestBranch, gate };
  const standing = await approvedPull(api, target);
  const result = standing.standing === "merge"
    ? await mergePull(api, { ...target, ...standing }, { mergeReadiness, readGit }) : standing;
  if (result.refused) {
    const { reason, branchHead, baseCommit: current, detail } = result.refused;
    await appendFile(process.env.GITHUB_OUTPUT, `refusal=${reason}\nhead=${branchHead || ""}\nbase=${current || ""}\n`);
    if (detail) await appendFile(process.env.GITHUB_OUTPUT, `detail=${detail}\n`);
    console.error(`::error::Website promotion held (${reason}).`);
    process.exitCode = 1;
  } else {
    await appendFile(process.env.GITHUB_OUTPUT, `merge_commit=${result.mergeCommitSha}\n`);
  }
} else throw new Error("Expected merge or verify");
