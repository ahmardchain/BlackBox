// HCS decision log. Uses the Hiero SDK's gRPC-web client (HTTPS) because plain gRPC (port 50211) is often blocked
// behind corporate/cloud proxies; gRPC-web goes over 443 like any HTTPS call.
import "../../net.js";
import type * as SdkTypes from "@hiero-ledger/sdk";
// @ts-ignore - the browser build exposes WebClient; the package export map only exposes it under the "browser" condition
import * as sdkBrowser from "../../../../node_modules/@hiero-ledger/sdk/lib/browser.js";
const sdk = sdkBrowser as unknown as typeof SdkTypes & { WebClient: any };

const WEB_NODES: Record<string, string> = {
  "testnet-node01-00-grpc.hedera.com:443": "0.0.4",
  "testnet-node02-00-grpc.hedera.com:443": "0.0.5",
};

export function hcsClient(accountId: string, privateKeyHex: string) {
  const c = sdk.WebClient.forNetwork(WEB_NODES);
  c.setMirrorNetwork(["testnet.mirrornode.hedera.com:443"]);
  c.setOperator(sdk.AccountId.fromString(accountId), sdk.PrivateKey.fromStringECDSA(privateKeyHex.replace(/^0x/, "")));
  c.setRequestTimeout(30_000);
  return c;
}

export async function createTopic(client: any, memo: string, submitKeyHex?: string) {
  const tx = new sdk.TopicCreateTransaction().setTopicMemo(memo);
  if (submitKeyHex) tx.setSubmitKey(sdk.PrivateKey.fromStringECDSA(submitKeyHex.replace(/^0x/, "")).publicKey);
  const resp = await tx.execute(client);
  const rcpt = await resp.getReceipt(client);
  return { topicId: rcpt.topicId!.toString(), txId: resp.transactionId.toString() };
}

export async function submitMessage(client: any, topicId: string, message: string | object) {
  const body = typeof message === "string" ? message : JSON.stringify(message);
  const resp = await new sdk.TopicMessageSubmitTransaction().setTopicId(topicId).setMessage(body).execute(client);
  const rcpt = await resp.getReceipt(client);
  return { sequence: Number(rcpt.topicSequenceNumber), txId: resp.transactionId.toString() };
}

export async function readMessages(mirrorUrl: string, topicId: string, limit = 25, order: "asc" | "desc" = "desc") {
  const r = await fetch(`${mirrorUrl}/api/v1/topics/${topicId}/messages?limit=${limit}&order=${order}`);
  if (!r.ok) throw new Error(`Mirror node returned ${r.status} for topic ${topicId}`);
  const j: any = await r.json();
  return (j.messages ?? []).map((m: any) => ({
    sequence: m.sequence_number, consensusTimestamp: m.consensus_timestamp,
    text: Buffer.from(m.message, "base64").toString("utf8"),
  }));
}

export const hashscanTopic = (topicId: string) => `https://hashscan.io/testnet/topic/${topicId}`;
/** SDK tx id 0.0.x@secs.nanos -> HashScan URL form 0.0.x-secs-nanos */
export const hashscanSdkTx = (txId: string) => `https://hashscan.io/testnet/transaction/${txId.replace("@", "-").replace(/\.(\d+)$/, "-$1")}`;
