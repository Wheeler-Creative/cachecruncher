// Classify a fresh GitHub pull request before offering or merging a tested preview.
// The caller reconciles a completed merge first. A 405 alone says nothing about conflicts.
const sha = (value) => /^[a-f0-9]{40}$/i.test(value || "") ? value.toLowerCase() : null;

export function mergeReadiness(pull, { commit, baseCommit } = {}) {
  const approvedCommit = sha(commit), branchHead = sha(pull?.head?.sha);
  const base = sha(pull?.base?.sha);
  const refuse = (reason) => ({ reason, approvedCommit, branchHead, baseCommit: base });
  if (!approvedCommit) return refuse("untested");
  if (branchHead && branchHead !== approvedCommit) return refuse("branch_moved");
  if (!pull || !branchHead || !base || !pull.base.ref || !pull.state) return refuse("merge_unknown");
  if (pull.state !== "open" || pull.merged || pull.merged_at || pull.base.ref !== "main" || pull.draft) return refuse("merge_blocked");
  if (pull.mergeable_state === "dirty") return refuse("merge_conflict");
  if (baseCommit && sha(baseCommit) !== base) return refuse("base_moved");
  if (pull.mergeable_state === "behind") return refuse("base_moved");
  if (["blocked", "draft", "unstable"].includes(pull.mergeable_state)) return refuse("merge_blocked");
  if (pull.mergeable === false && !pull.mergeable_state) return refuse("merge_conflict");
  if (pull.mergeable !== true || pull.mergeable_state === "unknown") return refuse("merge_unknown");
  return null;
}
