"use client";
// Ask the keeper about its own decisions. Answers come from /api/chat, which reads ONLY the keeper's HCS records and
// rejects any reply with a number that is not in those records. Read-only: chat cannot move funds or approve anything.
// Original code, made in the style of the prompt-composer / message / streamed-reply components on 21st.dev.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Lock } from "lucide-react";
import AgentOrb from "./AgentOrb";
import { Shimmer } from "./ThinkingTrace";
import { hashscan } from "@/lib/feed";

interface Msg { role: "user" | "assistant"; content: string; cites?: { seq: number; ts: string }[]; error?: boolean; model?: string }
const SUGGEST = ["Why did you make your last decision?", "Are you beating just holding?", "When did you last move my range?", "What are my guardrails?"];

function Reveal({ text }: { text: string }) {                       // word-by-word reveal of a finished reply
  const words = text.split(/(\s+)/);
  const [n, setN] = useState(0);
  useEffect(() => { setN(0); const t = setInterval(() => setN((k) => (k >= words.length ? (clearInterval(t), k) : k + 2)), 22); return () => clearInterval(t); }, [text, words.length]);
  return <>{words.slice(0, n).join("")}</>;
}

export default function ChatPanel({ chain, agent, onBusy }: { chain: "hedera" | "sepolia"; agent: string; onBusy?: (b: boolean) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [msgs, busy]);
  useEffect(() => { const el = box.current; if (el) { el.style.height = "0px"; el.style.height = Math.min(el.scrollHeight, 140) + "px"; } }, [text]);

  async function send(q: string) {
    q = q.trim();
    if (!q || busy) return;
    const next = [...msgs, { role: "user" as const, content: q }];
    setMsgs(next); setText(""); setBusy(true); onBusy?.(true);
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ chain, messages: next.filter((m) => !m.error).slice(-8).map(({ role, content }) => ({ role, content })) }) });
      const j = await r.json();
      setMsgs((m) => [...m, r.ok ? { role: "assistant", content: j.reply, cites: j.cites, model: j.model } : { role: "assistant", content: j.error ?? `Error ${r.status}`, error: true }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", content: (e as Error).message, error: true }]);
    } finally { setBusy(false); onBusy?.(false); }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="max-h-[520px] min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 lg:max-h-none">
        {msgs.length === 0 && (
          <div className="flex h-full min-h-[150px] flex-col items-center justify-center gap-3 px-4 py-6 text-center">
            <AgentOrb state="idle" size={56} />
            <div>
              <p className="text-[15px] font-semibold">Ask me why I did what I did</p>
              <p className="cb-muted mx-auto mt-1 max-w-[300px] text-[13px]">I answer only from my records on Hedera ({agent}), and link every record I use. I won&apos;t make up a number.</p>
            </div>
          </div>
        )}
        <AnimatePresence initial={false}>
          {msgs.map((m, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={m.role === "user" ? "flex justify-end" : "flex items-start gap-2.5"}>
              {m.role === "assistant" && <AgentOrb state={m.error ? "offline" : "idle"} size={22} />}
              <div className={m.role === "user" ? "max-w-[85%] rounded-2xl rounded-br-md bg-white/10 px-3.5 py-2 text-sm" : `min-w-0 max-w-[92%] text-sm leading-relaxed ${m.error ? "text-amber-300" : ""}`}>
                {m.role === "assistant" && !m.error && i === msgs.length - 1 ? <Reveal text={m.content} /> : m.content}
                {!!m.cites?.length && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.cites.map((c) => <a key={c.seq} href={hashscan.msg(c.ts)} target="_blank" rel="noreferrer" className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] cb-muted ring-1 ring-white/10 hover:text-[var(--cb-text)]">HCS #{c.seq}</a>)}
                  </div>
                )}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {busy && <div className="flex items-center gap-2.5 text-sm"><AgentOrb state="thinking" size={22} /><Shimmer>Reading the records…</Shimmer></div>}
        <div ref={end} />
      </div>

      {msgs.length === 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGEST.map((s) => <button key={s} type="button" onClick={() => send(s)} className="rounded-full bg-white/5 px-3 py-1.5 text-xs cb-muted ring-1 ring-white/10 transition hover:bg-white/10 hover:text-[var(--cb-text)]">{s}</button>)}
        </div>
      )}

      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="mt-3 flex items-end gap-2 rounded-2xl bg-black/30 p-2 ring-1 ring-white/10 focus-within:ring-white/25">
        <textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={500}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
          placeholder="Ask about a decision…" aria-label="Message the keeper"
          className="min-h-[36px] flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-zinc-500" />
        <button type="submit" disabled={busy || !text.trim()} aria-label="Send" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--cb-text,#fafafa)] text-black transition disabled:opacity-30">
          <ArrowUp className="h-4 w-4" />
        </button>
      </form>
      <p className="mt-2 flex items-center gap-1.5 text-[11px] cb-faint"><Lock className="h-3 w-3" />Read-only. Chat can&apos;t move funds or approve moves; numbers are checked against the records.</p>
    </div>
  );
}
