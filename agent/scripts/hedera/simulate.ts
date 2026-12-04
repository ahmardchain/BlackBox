// Planning only (no tx): take the LIVE snapshot, pretend the price sat above the range for 45 min, and size the position.
import { SaucerSwapV2, configFromEnv } from "../../src/chains/hedera/saucerswap.js";
import { HederaObserver, toDecisionInput } from "../../src/chains/hedera/observe.js";
import { decide, DEFAULT_CONFIG, DEFAULT_GUARDRAILS } from "../../src/engine/decide.js";

const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY);
const acct = await ss.account();
const snap = await new HederaObserver(ss, { accountId: acct.accountId, evm: ss.me }).snapshot("0.0.9283328", 516n);
const outTick = snap.position.tickUpper + 60;
for (const k of [1, 2, 4, 6, 8]) {
  const inp = toDecisionInput(snap, []);
  inp.position.liquidity *= k;
  inp.pool = { tick: outTick, activeLiquidity: Number(snap.poolLiquidity) - Number(snap.position.liquidity) };
  inp.history = [...snap.history.filter((p) => p.t < snap.now - 3600), { t: snap.now - 3000, tick: outTick }, { t: snap.now - 1, tick: outTick }];
  const d = decide(inp, DEFAULT_CONFIG, { ...DEFAULT_GUARDRAILS, askAboveUsd: 1e9 });
  const r = d.candidates.find((c) => c.action === "RECENTER");
  console.log(`x${k} value $${d.positionValueUsd.toFixed(2)} -> ${d.action}; RECENTER net ${r?.netBenefitUsd.toFixed(2)} fees ${r?.expectedFeesUsd.toFixed(2)} cost ${r?.costUsd.toFixed(2)} ${r?.blockedBy.join("; ") ?? ""}`);
}
