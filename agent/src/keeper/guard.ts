// The owner's guardrails as one pure check, shared by every chain (Hedera runs it inside an Agent Kit policy,
// Uniswap/Sepolia runs it right before the executor). Defence in depth: the engine applied the same limits already.
import type { Candidate } from "../engine/decide.js";
import type { StoredDecision } from "../chains/hedera/kit.js";

export const MAX_DECISION_AGE_SEC = 600;

/** Reasons the action must NOT run. Empty array = allowed. */
export function guardReasons(stored: StoredDecision, action: string, candidate: Candidate | undefined, now = Date.now() / 1000, maxAgeSec = MAX_DECISION_AGE_SEC): string[] {
  const reasons: string[] = [];
  if (!candidate) return [`decision ${stored.id} has no ${action} candidate`];
  if (!stored.decision.allowed.includes(action as never)) reasons.push(`${action} is not in the allowed list [${stored.decision.allowed.join(", ")}]`);
  if (candidate.blockedBy.length) reasons.push(...candidate.blockedBy);
  if (stored.choice.action !== action) reasons.push(`the chosen action was ${stored.choice.action}, not ${action}`);
  if (candidate.needsApproval && !stored.approvedBy) reasons.push("this move is above your ask-me threshold and has not been approved");
  if (now - stored.at > maxAgeSec) reasons.push(`decision is ${Math.round((now - stored.at) / 60)} min old; re-run the engine`);
  return reasons;
}
