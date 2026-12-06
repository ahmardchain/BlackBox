# Demo video script (3:12, your own voice, 1080p, no speed-up or music)

The video is a screen recording of the real app reading live testnet data (Hedera mirror node, Sepolia ENSv2, the HCS log), plus two HashScan pages. The chat answer is a live answer from the keeper's records. Captions are burned in, so the video also works muted.

**How to record the voice:** play the silent video and read each block when its timestamp comes up. Any phone or laptop mic is fine; one take per block is easier than one long take. Then lay the audio under the video in any editor, or send the audio file to Claude to put together.

The words are a guide. Say them your own way, but keep every fact as written.

---

**0:00 · Title** (5 s)
> Blackbox: an AI agent that manages your liquidity position like a pro.

**0:05 · The problem** (18 s)
> On Uniswap-style pools you only earn fees while the price stays inside your range. About half of Uniswap v3 LPs did worse than just holding. Blackbox moves your position only when moving beats holding, and it records every decision on Hedera.

**0:23 · Found by its ENS name** (26 s)
> Nothing is hard-coded here. I type keeper1.blackbox.eth, and the dashboard resolves it on Sepolia ENSv2. Its records say which chain, pool and position it manages, where its decision log lives, its guardrails, and an ENSIP-26 agent context. The agent keeps its own position record up to date.

**0:50 · A decision, explained** (38 s)
> This is its latest decision, replayed step by step from its record on Hedera. Every cycle it reads the pool and the last 24 hours of swaps, and values hold, recenter, widen and exit against the cost of moving. The rules decide which moves are allowed. The LLM can only pick among those and explain why. It can't invent a move or set an amount. This card is the honest score: fees, minus what price moves cost, minus gas, compared with just holding.

**1:28 · Guardrails and owner approval** (36 s)
> It runs inside my guardrails: at most three moves a day, a minimum gain after costs, and anything above fifty dollars waits for me. Here it wanted to exit position 521 because HBAR was trending down, so it asked. I approved with one transaction from my wallet: a zero-value transaction to myself carrying the exact approval text. No keys on any server. The keeper saw it, withdrew the position and swapped to USDC. Here it is on HashScan.

**2:04 · Uniswap v3 on Sepolia** (26 s)
> The same engine runs a Uniswap v3 position on Sepolia, as keeper2.blackbox.eth, and it's running right now. Here it widened its range: close, swap, mint, each one a linked transaction. One mint ran out of gas, and the log says exactly that, and how it was finished.

**2:30 · Ask the keeper** (24 s)
> I can ask it why it exited. This is a live answer. It answers only from its own records on Hedera, and cites them. Any number that isn't in those records is rejected before I ever see it.

**2:53 · The public log** (13 s)
> And all of it is public. This is the HCS topic. Its submit key is the keeper's, so only the agent can write here: every decision, every approval, even its own correction.

**3:06 · Close** (6 s)
> Blackbox: your liquidity, managed like a pro, with the receipts.

---

## Re-recording the screen yourself

If you'd rather record the screen live, follow the same order on https://blackbox-keeper.vercel.app/dashboard?keeper=keeper1.blackbox.eth:

1. Landing page → problem section.
2. Type `keeper1.blackbox.eth` in the ENS box → scroll to the ENS records.
3. Open "Decided EXIT in 8 steps" → the "vs just holding" card.
4. "Why you can leave it running" → an "Asked owner" record → "approved by the owner's wallet tx" (opens HashScan) → the withdraw tx.
5. Ethereum Sepolia card → the WIDEN records and their tx links.
6. Ask the chat "Why did you exit?" (the live chat needs `GROQ_API_KEY` set on Vercel).
7. "Audit log on HashScan" → the submit key → the Messages tab.

Notes:
- **Hedera keeper idle:** it's idle after its last exit (see Limits in the README), so the video shows recorded decisions, with dates.
- **Live approval:** if an approval request is open when you record, you can approve it live: Connect wallet → "Owner" badge → "Approve with one transaction". Then wait about 15 s for "Approved and done".
