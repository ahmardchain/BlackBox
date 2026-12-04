// Read-only LLM check: live snapshot, hypothetical "above the range for 45 min, 6x size" scenario (no tx), ask the LLM backend.
import { SaucerSwapV2, configFromEnv } from "../../src/chains/hedera/saucerswap.js";
import { HederaObserver, toDecisionInput } from "../../src/chains/hedera/observe.js";
import { decide, DEFAULT_CONFIG, DEFAULT_GUARDRAILS } from "../../src/engine/decide.js";
import { choose, llmFromEnv } from "../../src/engine/llm.js";

const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY);
const acct = await ss.account();
const sn = BigInt(process.env.RK_TOKEN_SN ?? "519");
const snap = await new HederaObserver(ss, { accountId: acct.accountId, evm: ss.me }).snapshot("0.0.9283328", sn);
const outTick = snap.position.tickUpper + 60;
const inp = toDecisionInput(snap, []);
inp.position.liquidity *= 6;
inp.pool = { tick: outTick, activeLiquidity: Number(snap.poolLiquidity) - Number(snap.position.liquidity) };
inp.history = [...snap.history.filter((p) => p.t < snap.now - 3600), { t: snap.now - 3000, tick: outTick }, { t: snap.now - 1, tick: outTick }];
const d = decide(inp, DEFAULT_CONFIG, { ...DEFAULT_GUARDRAILS, askAboveUsd: 1e9 });
console.log("engine:", d.action, "allowed:", d.allowed.join(", "));
for (const x of d.candidates) console.log(" ", x.action, { fees: x.expectedFeesUsd.toFixed(2), cost: x.costUsd.toFixed(2), net: x.netBenefitUsd.toFixed(2), ev: x.expectedValueUsd.toFixed(2) });
const t0 = Date.now();
const c = await choose(d, llmFromEnv());
console.log(`choice (${Date.now() - t0} ms):`, c);
