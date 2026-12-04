// Network setup: honour HTTPS_PROXY for both global fetch and ethers v6 (which otherwise uses node:https directly).
import { EnvHttpProxyAgent, setGlobalDispatcher, fetch as ufetch } from "undici";
import { FetchRequest } from "ethers";

let done = false;
export function setupNetwork(): void {
  if (done) return;
  done = true;
  if (process.env.HTTPS_PROXY || process.env.https_proxy) setGlobalDispatcher(new EnvHttpProxyAgent());
  FetchRequest.registerGetUrl(async (req) => {
    const res = await ufetch(req.url, {
      method: req.method,
      headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => k.toLowerCase() !== "content-length")),
      body: req.body ? Buffer.from(req.body) : undefined,
    });
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
    return { statusCode: res.status, statusMessage: res.statusText, headers, body: new Uint8Array(await res.arrayBuffer()) };
  });
}
setupNetwork();
