import { SaucerSwapV2, configFromEnv } from "../../src/chains/hedera/saucerswap.js";
import { HederaObserver } from "../../src/chains/hedera/observe.js";
import { positionEvents, uncollectedFees, ledgerScore } from "../../src/chains/hedera/ledger.js";
const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY);
const ev = await positionEvents(ss, 516n);
console.log(ev);
const acct = await ss.account();
const snap = await new HederaObserver(ss, { accountId: acct.accountId, evm: ss.me }).snapshot("0.0.9283328", 516n);
const s = ledgerScore({ pair: snap.pair, chain: [ev], swaps: [], positionNow: snap.amounts, uncollected: await uncollectedFees(ss, 516n), gasHbar: 0,
  usd0: snap.usd.usd0, usd1: snap.usd.usd1, hbarNetworkUsd: snap.usd.hbarNetworkUsd, priceSource: snap.usd.source });
console.log(s);
