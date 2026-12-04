// @ts-ignore
import * as sdk from "../../../node_modules/@hiero-ledger/sdk/lib/browser.js";
const { TransactionReceiptQuery, TransactionId, AccountId, WebClient, Logger, LogLevel } = sdk as any;
const addr = process.argv[2], id = process.argv[3];
const c = WebClient.forNetwork({[addr]: id}); c.setRequestTimeout(10000); c.setMaxAttempts(2);
c.setLogger(new Logger(LogLevel.Trace));
const q = new TransactionReceiptQuery().setTransactionId(TransactionId.generate(AccountId.fromString("0.0.2")));
setTimeout(()=>{console.log("TIMEOUT");process.exit(0)}, 12000);
try { const r = await q.execute(c); console.log("ok", r.status.toString()); }
catch(e:any){ console.log("RESULT", e.status?.toString(), e.message?.slice(0,200)); }
process.exit(0);
