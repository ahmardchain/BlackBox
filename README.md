# Rangekeeper

**An AI agent that manages your concentrated-liquidity position like a pro: it keeps it earning, moves it only when moving pays, and shows you whether you'd be better off just holding.**

> Status: work in progress (ETHGlobal Agentic Markets, Dec 3–10, 2026). Sections marked _TODO_ are not done yet.

## The problem

- On Uniswap v3-style pools, ~49.5% of LPs had negative returns vs simply holding, and in >80% of the pools studied, impermanent loss wiped out fee income. — Loesch, Hindman, Richardson, Welch, *Impermanent Loss in Uniswap v3* (arXiv:2111.09192). Note: this study was commissioned by Bancor.
- The neutral view (arXiv:2205.08904): providing liquidity can pay, but only when it's managed. Once the price leaves your range you earn **zero** fees, and your loss vs holding keeps growing.
- Regular users set a range once and walk away. Pros rebalance all the time. SaucerSwap V2 on Hedera uses the same concentrated-liquidity design, so its users have the same problem.

## Demo video + live link

_TODO_

## For judges: start here

_TODO_

## How the agent decides

_TODO_ (features → candidate actions → math → LLM's limited role → guardrails)

## Architecture

_TODO_

## Prize-by-prize mapping

_TODO_ (Hedera, Uniswap with exact files/lines, ENS)

## What's real vs simulated

- Testnet pools are thin. In the demo **we move the testnet pool price ourselves** with our own swaps to push a position out of range. We say so in the video.

## AI-tool usage

This project is built with Claude Code (Anthropic) as a coding assistant, following the spec in [`docs/build-prompt.md`](docs/build-prompt.md). _TODO: per-file breakdown._

## "From Scratch" track

All project code in this repo was written after Dec 3, 2026, 18:00 Lagos. We use public libraries (listed in each `package.json`) and no starter kits beyond them.

## Setup

_TODO_

## Limits

_TODO_
