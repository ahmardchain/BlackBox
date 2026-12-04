// S3: create an HCS topic, write a decision message, read it back from the mirror node.
import { save, load, log } from "./common.js";
import { SaucerSwapV2, configFromEnv } from "../../src/chains/hedera/saucerswap.js";
import { hcsClient, createTopic, submitMessage, readMessages, hashscanTopic, hashscanSdkTx } from "../../src/chains/hedera/hcs.js";

const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY);
const { accountId } = await ss.account();
const client = hcsClient(process.env.HEDERA_ACCOUNT_ID || accountId, process.env.HEDERA_PRIVATE_KEY!);

const prev = load("s3-hcs.json");
const topic = prev?.topicId ? { topicId: prev.topicId, txId: prev.createTx } : await createTopic(client, "Rangekeeper decision log (spike)", process.env.HEDERA_PRIVATE_KEY);
log("topic", topic.topicId, hashscanTopic(topic.topicId));

const s1 = load("s1-saucerswap.json");
const msg = { v: 1, kind: "decision", keeper: "spike", chain: "hedera-testnet", pool: s1?.poolId ?? "0.0.9283328", tokenSN: s1?.tokenSN,
  action: "HOLD", reason: "Spike test message: price is inside the range, so moving would only cost gas and earn nothing extra.", at: new Date().toISOString() };
const sub = await submitMessage(client, topic.topicId, msg);
log("submitted seq", sub.sequence, hashscanSdkTx(sub.txId));

let back: any[] = [];
for (let i = 0; i < 15 && !back.some((m) => m.sequence === sub.sequence); i++) {
  await new Promise((r) => setTimeout(r, 2000));
  back = await readMessages(ss.cfg.mirrorUrl, topic.topicId, 5);
}
const found = back.find((m) => m.sequence === sub.sequence);
log(found ? "✓ read back from mirror node:" : "✗ not yet on mirror node", found?.text);
save("s3-hcs.json", { when: new Date().toISOString(), topicId: topic.topicId, createTx: topic.txId, hashscanTopic: hashscanTopic(topic.topicId),
  submitTx: sub.txId, submitHashscan: hashscanSdkTx(sub.txId), sequence: sub.sequence, readBack: found ?? null });
client.close();
