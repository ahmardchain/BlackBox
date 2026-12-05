# Demo script (2–4 min, your own voice, ≥720p, no speed-up or music)

Open these tabs first:

1. https://blackbox-keeper.vercel.app/dashboard?keeper=keeper1.blackbox.eth
2. https://hashscan.io/testnet/topic/0.0.11735558
3. https://sepolia.etherscan.io/address/0x5Fd947F862829B993b5C32A8C90A9587F72b3bEe
4. A browser wallet with the **testnet** owner key (Hedera account 0.0.11735189), for the approval step

Everything shown is real testnet data. Where the price moved because of our own swaps, say so.

---

**1. Problem (≈20 s)** · on the landing page
> "About half of Uniswap v3 LPs did worse than just holding their tokens. Once the price leaves your range, you earn nothing. Pros rebalance; most people set a range and walk away. Blackbox is an AI keeper that does it for you, and it shows you the receipts."

**2. Find the agent by name (≈30 s)** · dashboard, type `keeper1.blackbox.eth` in the ENS box
> "There's nothing hard-coded here. The page resolves `keeper1.blackbox.eth` on Sepolia ENSv2. Its text records say which chain, pool and position it manages and where its log lives. Scroll down and you see the records themselves, including the ENSIP-26 agent context."

Switch to `keeper2.blackbox.eth`: "Same thing for my Uniswap v3 keeper on Sepolia."

**3. A decision, explained (≈45 s)** · keeper1, latest decisions
> "Here's the agent's reasoning, replayed from its record on Hedera. It reads the pool and the last 24 hours of swaps, works out fees, volatility and trend, and values each move (hold, recenter, widen, exit) against the cost of making it. The rules decide which moves are allowed. The language model picks among those and explains, and it can't invent an action or change an amount."

Point at the "vs just holding" card:
> "This is the honest score: fees, minus what price moves cost me, minus gas. Right now I'd be better off just holding, and it says so."

**4. Guardrails and approval (≈45 s)** · trust panel and the EXIT records in the log
> "Big moves wait for me. Here the agent wanted to exit position 521 because HBAR was trending down. I approved it from my wallet: one transaction to myself with the approval text. The keeper saw it, exited, and logged it with a link to my approval."

Click "approved by the owner's wallet tx", then the withdraw tx on HashScan.

If a request is open when you record, do it live: Connect wallet → "Owner" badge → "Approve with one transaction" → wait about 15 s for "Approved and done".

> "And when a move is under my threshold, it acts alone. Here it exited the next position by itself, still inside its limits, all on the log."

**5. Uniswap on Sepolia (≈25 s)** · switch to the Ethereum Sepolia card
> "The same engine runs a Uniswap v3 position on Sepolia. Here it widened the range: close, swap, mint. One mint ran out of gas, and the log says exactly that, plus how I finished it."

Click a tx to Etherscan.

**6. Ask it (≈20 s)** · chat
> Ask "Why did you exit?" → it answers from its records and cites HCS numbers. "It only answers from its own on-chain records, and numbers that aren't in them are rejected."

**7. The public log (≈10 s)** · HashScan topic tab
> "Every decision, request, approval, and even a correction when it got one wrong, is on Hedera Consensus Service for anyone to check."

**8. Close (≈10 s)**
> "Blackbox: your liquidity, managed like a pro, with the receipts."

---

Notes:
- **Hedera keeper idle:** it's idle after its last exit. If you want a live decision on camera, ask Claude to mint and adopt a new position first; it may decide to exit again while HBAR trends down.
- **Live chat:** needs `GROQ_API_KEY` in Vercel's environment variables.
