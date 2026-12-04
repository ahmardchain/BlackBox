// Read-only: snapshot the live SaucerSwap position, run the engine, print the decision. Sends no transactions.
import { SaucerSwapV2, configFromEnv } from "../../src/chains/hedera/saucerswap.js";
import { HederaObserver, toDecisionInput } from "../../src/chains/hedera/observe.js";
import { decide, DEFAULT_CONFIG, DEFAULT_GUARDRAILS } from "../../src/engine/decide.js";

const poolId = process.env.RK_POOL ?? "0.0.9283328";
const tokenSN = BigInt(process.env.RK_TOKEN_SN ?? "516");
const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY);
const acct = await ss.account();
const obs = new HederaObserver(ss, { accountId: acct.accountId, evm: ss.me });
const snap = await obs.snapshot(poolId, tokenSN);
const d = decide(toDecisionInput(snap, []), DEFAULT_CONFIG, DEFAULT_GUARDRAILS);
console.log({
  tick: snap.tick, range: [snap.position.tickLower, snap.position.tickUpper],
  hbarUsdPool: snap.usd.usd1.toFixed(4), hbarUsdNetwork: snap.usd.hbarNetworkUsd.toFixed(4),
  positionUsd: d.positionValueUsd.toFixed(2), amounts: snap.amounts,
  poolShare: (Number(snap.position.liquidity) / Number(snap.poolLiquidity) * 100).toFixed(2) + "%",
  gas: { rebalanceUsd: snap.gas.rebalanceUsd.toFixed(3), exitUsd: snap.gas.exitUsd.toFixed(3), mintFeeUsd: snap.gas.mintFeeUsd.toFixed(3) },
  volume: snap.volume, historyPoints: snap.history.length,
  features: { ...d.features },
});
for (const c of d.candidates) console.log(c.action.padEnd(8), "net", c.netBenefitUsd.toFixed(3), "fees", c.expectedFeesUsd.toFixed(3), "cost", c.costUsd.toFixed(3), c.blockedBy.join("; "));
console.log("\nACTION:", d.action, "\n" + d.summary);
