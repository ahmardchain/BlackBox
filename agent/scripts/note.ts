// Owner tool: post a correction/note record to the keeper's HCS topic (kind "note"), e.g. to flag a wrong record.
//   npm run note -- <seq> "<text>"
import { SaucerSwapV2, configFromEnv } from "../src/chains/hedera/saucerswap.js";
import { hcsClient, submitMessage, hashscanSdkTx } from "../src/chains/hedera/hcs.js";
import { loadState } from "../src/keeper/hedera.js";
const [seq, text] = process.argv.slice(2);
if (!seq || !text) throw new Error('usage: note <seq> "<text>"');
const key = process.env.HEDERA_PRIVATE_KEY!;
const acct = await new SaucerSwapV2(configFromEnv(), key).account();
const st = loadState<{ topicId?: string; agent: string }>(new URL("../state/hedera.json", import.meta.url).pathname)!;
const r = await submitMessage(hcsClient(acct.accountId, key), st.topicId!, JSON.stringify({ p: "blackbox/1", kind: "note", agent: st.agent, about: Number(seq), note: text, t: new Date().toISOString() }));
console.log(`note posted as HCS #${r.sequence}: ${hashscanSdkTx(r.txId)}`);
process.exit(0);
