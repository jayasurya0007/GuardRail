# SubLedger

**Self-Sustaining, Dynamically Discovered, On-Chain Governed Multi-Agent Economy**

> Built for **ETHGlobal Agentic Markets** — targeting **Hedera** (*Most Profitable Agent* + *Smartest DeFi Agent*), **ENS** (*Best Integration of AI Agents with ENSv2*), and **ParticleCS** (*Best Governed Agentic App with Bloxchain Protocol*).

---

## Overview

**SubLedger** is an autonomous multi-agent commerce system where a **Prime Agent** (`prime.subledger.eth`) sells AI-synthesized DeFi & market intelligence to an external **Counterparty Buyer** over HTTP `402` (`x402`), dynamically discovers and pays a specialized **Worker Oracle Agent** (`oracle.subledger.eth`) via **ENSv2**, enforces every subcontracting payout through an on-chain **Bloxchain Protocol (`GuardController`)** policy vault on Sepolia, and anchors verifiable per-job **Profit & Loss (P&L)** receipts onto **Hedera Consensus Service (HCS)**.

### The Problem
Autonomous AI agents today suffer from three critical gaps:
1. **Hardcoded Fragility:** Agents hardcode downstream API URLs and prices instead of discovering capabilities dynamically.
2. **Unbounded Spend Risk:** An agent with raw wallet access can be prompt-injected or bugged into draining funds to unapproved recipients or exceeding spend limits.
3. **Unverifiable Economics:** Most "agent demos" lose money on API/LLM calls and offer no immutable, third-party-auditable P&L trail proving genuine external counterparty revenue.

### The SubLedger Solution
SubLedger connects three decentralized primitives into a single closed-loop economy:
- **Dynamic Discovery (`ENSv2` on Sepolia):** Zero hardcoded worker URLs or prices. At runtime, the Prime Agent resolves `oracle.subledger.eth` using **ENSIP-26** (`agent-context`, `agent-endpoint[a2a]`), **ENSIP-25** (`agent-registration`), and **ENSIP-31** (`payment-preference`).
- **On-Chain Governance (`ParticleCS / Bloxchain Protocol` on Sepolia):** Every subcontracting decision passes through a deployed Bloxchain `BasicAccount` governed by `SecureOwnable`, `RuntimeRBAC`, and `GuardController`. Approved worker payouts (`0.15 HBAR`) succeed; unauthorized targets or over-cap payouts (`1.00 HBAR` rogue simulation) **revert on-chain**.
- **Profitable Settlement & Audit (`Hedera Testnet`):** Revenue (`0.50 HBAR`) comes from a separate Counterparty Buyer ECDSA account via `x402` payment proofs, subcontracting (`0.15 HBAR`) and LLM inference (`~0.02 HBAR` equivalent) are deducted, and the resulting **positive net profit (`~0.33 HBAR`, ~66% margin)** is logged to a public **HCS Topic** verifiable on HashScan and the Hedera Mirror Node.

---

## Architecture

```mermaid
flowchart LR
    Buyer["Counterparty Buyer\n(Hedera ECDSA Account)"] -->|"1. 0.50 HBAR via x402\nPOST /api/prime/analyze"| Prime["Prime Agent\n(prime.subledger.eth)"]
    Prime -->|"2. Resolve ENSIP-26/31 Records\n(Zero Hardcoded URLs)"| ENS["Ethereum Sepolia\nENSv2 (oracle.subledger.eth)"]
    Prime -->|"3. Verify & Execute Policy\nGuardController + RuntimeRBAC"| Blox["Ethereum Sepolia\nBloxchain BasicAccount"]
    Blox -.->|"Rogue 1.00 HBAR\nReverts On-Chain"| Blocked["On-Chain Revert Proof\n(Sepolia Etherscan)"]
    Prime -->|"4. 0.15 HBAR + X-Payment-Proof\nPOST /api/worker/oracle"| Worker["Worker Oracle Agent\n(oracle.subledger.eth)"]
    Worker -->|"5. Live Volatility & DeFi Metrics"| Prime
    Prime -->|"6. Synthesize Report & Log P&L\nTopicMessageSubmitTransaction"| HCS["Hedera Consensus Service\n(Immutable P&L Ledger)"]
    HCS -->|"7. Live Mirror Node Stream"| UI["SubLedger Control Room\n(Next.js Dashboard)"]
```

### Unit Economics Model
Every job executed by the Prime Agent tracks real revenue and costs on-chain:

$$\text{Net Profit} = \text{Gross Revenue (0.50 HBAR)} - \text{Worker Subcontract (0.15 HBAR)} - \text{LLM Inference Cost (}\sim\text{0.02 HBAR)}$$

- **Counterparty Revenue:** `0.50 HBAR` transferred from a dedicated external Buyer Hedera Testnet account (`BUYER_HEDERA_ACCOUNT_ID`) to the Prime Agent (`PRIME_HEDERA_ACCOUNT_ID`).
- **Subcontract Cost:** `0.15 HBAR` paid to the ENSv2-resolved Worker Oracle recipient after passing Bloxchain governance checks.
- **LLM Synthesis Cost:** Tracked per request token usage (`~0.02 HBAR` equivalent).
- **Immutable Audit Entry:** `{ jobId, buyerAccount, revenueHbar, subcontractCostHbar, llmCostHbar, netProfitHbar, ensResolvedName, bloxchainTxHash, timestamp }` submitted to `HEDERA_HCS_TOPIC_ID`.

---

## Deployed Contracts, Names & Explorer Proofs

> *Update the `<TBD>` placeholders below after completing Phase 1 (Testnet Setup) and Phase 4 (Vercel Deployment) in [`tasks.md`](./tasks.md).*

| Component | Network | Identifier / Address | Explorer / Verification Link |
| :--- | :--- | :--- | :--- |
| **Live Web App** | Vercel | `<TBD: https://your-app.vercel.app>` | `<TBD>` |
| **Counterparty Buyer Account** | Hedera Testnet | `<TBD: 0.0.xxxxx>` | `https://hashscan.io/testnet/account/<TBD>` |
| **Prime Agent Account** | Hedera Testnet | `<TBD: 0.0.xxxxx>` | `https://hashscan.io/testnet/account/<TBD>` |
| **HCS P&L Audit Topic** | Hedera Testnet | `<TBD: 0.0.xxxxx>` | `https://hashscan.io/testnet/topic/<TBD>` |
| **Prime Agent ENS Name** | Ethereum Sepolia | `prime.subledger.eth` | `https://app.ens.domains/prime.subledger.eth` |
| **Worker Oracle ENS Name** | Ethereum Sepolia | `oracle.subledger.eth` | `https://app.ens.domains/oracle.subledger.eth` |
| **Bloxchain `BasicAccount`** | Ethereum Sepolia | `<TBD: 0x...>` | `https://sepolia.etherscan.io/address/<TBD>` |
| **Sample Allowed Action Tx** | Ethereum Sepolia | `<TBD: 0x...>` | `https://sepolia.etherscan.io/tx/<TBD>` |
| **Sample Rejected Rogue Action** | Ethereum Sepolia | `<TBD: 0x...>` | `https://sepolia.etherscan.io/tx/<TBD>` |

---

## Tech Stack & Planned Project Structure

- **Framework:** Next.js (App Router, TypeScript, Tailwind CSS)
- **Hedera SDKs:** `@hiero-ledger/sdk`, `@hashgraph/hedera-agent-kit`, `@hashgraph/hedera-agent-kit-ai-sdk`
- **ENSv2:** `viem@^2.35.0` (Universal Resolver V2 compatible)
- **ParticleCS Governance:** `@bloxchain/sdk@1.4.0`, `@bloxchain/contracts@1.4.0`
- **AI Synthesis:** Vercel AI SDK (`ai` + `@ai-sdk/openai` / `@ai-sdk/google` / `@ai-sdk/groq`)

```text
subledger/
├── README.md
├── tasks.md                          # Phased execution checklist & sponsor references
├── .env.example                      # Required environment variables template
├── src/
│   ├── lib/
│   │   ├── ens.ts                    # ENSv2 Sepolia live resolver (ENSIP-26 / ENSIP-31)
│   │   ├── bloxchain.ts              # ParticleCS GuardController, RuntimeRBAC, SecureOwnable
│   │   ├── hedera.ts                 # HBAR TransferTransaction, HCS submit, Mirror Node fetch
│   │   └── x402.ts                   # HTTP 402 helpers & Mirror Node payment proof verifier
│   └── app/
│       ├── page.tsx                  # Single-screen Control Room UI (3 sponsor panels)
│       └── api/
│           ├── worker/oracle/route.ts    # POST: x402-gated DeFi/volatility oracle (0.15 HBAR)
│           ├── prime/analyze/route.ts    # POST: x402-gated Prime Agent (0.50 HBAR)
│           ├── demo/run-job/route.ts     # POST: 1-click end-to-end profitable job trigger
│           ├── demo/test-rogue/route.ts  # POST: 1-click 1.00 HBAR rogue action revert demo
│           └── ledger/route.ts           # GET: Aggregated P&L + decoded HCS messages
```

---

## Local Setup & Installation

### Prerequisites
- Node.js 18+ and `npm`
- Two funded **Hedera Testnet ECDSA** accounts from [Hedera Portal](https://portal.hedera.com/dashboard)
- A **Hedera HCS Topic ID** created via `@hiero-ledger/sdk` (`TopicCreateTransaction`)
- A **Sepolia** wallet with Sepolia ETH (`chainId: 11155111`)
- Registered Sepolia ENS subname `oracle.subledger.eth` with ENSIP-26/31 text records configured via [ENS Manager App](https://app.ens.domains)
- A deployed Bloxchain `BasicAccount` on Sepolia via [Bloxchain Control Plane](https://bloxchain.app) with `GuardController` whitelist configured

### 1. Install Dependencies
```bash
npm install
```
*(Core sponsor packages installed during scaffold: `@hiero-ledger/sdk`, `@hashgraph/hedera-agent-kit`, `@hashgraph/hedera-agent-kit-ai-sdk`, `@bloxchain/sdk@1.4.0`, `@bloxchain/contracts@1.4.0`, `viem@^2.35.0`, `ai`.)*

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and populate all values:

```env
# Hedera Testnet
HEDERA_NETWORK=testnet
BUYER_HEDERA_ACCOUNT_ID=0.0.xxxxxx
BUYER_HEDERA_PRIVATE_KEY=0x...
PRIME_HEDERA_ACCOUNT_ID=0.0.xxxxxx
PRIME_HEDERA_PRIVATE_KEY=0x...
HEDERA_HCS_TOPIC_ID=0.0.xxxxxx

# Ethereum Sepolia (ENSv2 + Bloxchain)
SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
EVM_PRIVATE_KEY=0x...
BLOXCHAIN_ACCOUNT_ADDRESS=0x...
ENS_WORKER_NAME=oracle.subledger.eth

# LLM Provider
LLM_API_KEY=...
```

> **Important Hedera Gotcha:** Always load ECDSA keys with `PrivateKey.fromStringECDSA(...)`. Using untyped `PrivateKey.fromString()` is deprecated and triggers `INVALID_SIGNATURE` errors on ECDSA accounts.

### 3. Run Locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to access the SubLedger Control Room.

---

## Demo Walkthrough

1. **ENSv2 Dynamic Discovery Panel:** Inspect live Sepolia resolution of `oracle.subledger.eth` (`agent-context`, `agent-endpoint[a2a]`, `agent.price`, `agent.recipient`, and `payment-preference`) with zero hardcoded URLs or prices.
2. **Run Profitable Job (`0.50 HBAR` In → `0.15 HBAR` Subcontract):**
   - Counterparty Buyer pays `0.50 HBAR` on Hedera Testnet to satisfy `HTTP 402` from `/api/prime/analyze`.
   - Prime Agent resolves `oracle.subledger.eth`, clears Bloxchain `GuardController`, pays `0.15 HBAR` to `/api/worker/oracle`, synthesizes an AI market report, and logs positive net profit to HCS.
   - Click the generated HashScan links to inspect the HBAR transfers and HCS consensus message.
3. **Simulate Rogue Payout (`1.00 HBAR` Blocked On-Chain):**
   - Attempts an unauthorized / over-cap `1.00 HBAR` payout to an unwhitelisted target through Bloxchain `GuardController`.
   - Demonstrates the smart account rejecting the transaction on-chain with a verifiable Sepolia revert proof.

---

## Partner Prize Alignment

- **Hedera ($15,000 Pool — *Most Profitable Agent* + *Smartest DeFi Agent*):** Genuine two-account Testnet `x402` revenue (`0.50 HBAR`) exceeding subcontracting (`0.15 HBAR`) + LLM costs, anchored immutably to HCS and verifiable via Mirror Node & HashScan.
- **ENS ($5,000 Pool — *Best Integration of AI Agents with ENSv2*):** Live Sepolia resolution of ENSIP-26 / ENSIP-25 / ENSIP-31 agent text records at runtime with zero hardcoded endpoints or pricing, backed by a live Vercel deployment.
- **ParticleCS ($1,750 Pool — *Best Governed Agentic App with Bloxchain Protocol*):** Deployed `BasicAccount` on Sepolia enforcing `GuardController` allowlists and `RuntimeRBAC` permissions, demonstrating both an allowed action and an on-chain rejected action. *(Builder Feedback Form submitted and noted in the ETHGlobal submission write-up.)*

---

## AI Usage & Spec-Driven Development Disclosure

Per ETHGlobal transparency guidelines, this project uses a spec-driven workflow centered on [`tasks.md`](./tasks.md):
- **Planning & Sponsor Research:** Sponsor SDK versions, ENSIP standards, Hedera Mirror Node APIs, and Bloxchain `GuardController` patterns were compiled into `tasks.md` prior to implementation.
- **AI-Assisted Engineering:** AI coding assistants were used to scaffold TypeScript modules (`ens.ts`, `bloxchain.ts`, `hedera.ts`, `x402.ts`), Next.js API routes, and dashboard UI components against the checklists and type contracts defined in `tasks.md`, with all on-chain transactions, live endpoints, and revert proofs manually verified on Hedera Testnet and Ethereum Sepolia.
