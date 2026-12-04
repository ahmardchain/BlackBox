import { SaucerSwapV2, configFromEnv } from "../../src/chains/hedera/saucerswap.js";
const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY);
const MAX = (1n << 128n) - 1n;
const npmAddr = await ss.npm.getAddress();
for (const recipient of [ss.me, npmAddr]) {
  try { const r = await ss.npm.collect.staticCall({ tokenSN: 516n, recipient, amount0Max: MAX, amount1Max: MAX }, { from: ss.me }); console.log("ok", recipient === ss.me ? "owner" : "npm", r[0], r[1]); }
  catch (e: any) { console.log("fail", recipient === ss.me ? "owner" : "npm", String(e.shortMessage ?? e.message).slice(0, 160)); }
}
