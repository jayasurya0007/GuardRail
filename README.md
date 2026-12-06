# SubLedger (Testnet)

**Self-Sustaining, Dynamically Discovered, On-Chain Governed Multi-Agent Economy — 100% Testnet**

> **Network Policy:** Runs **100% on testnet** (**Hedera Testnet** + **Ethereum Sepolia Testnet**, `chainId: 11155111`). Zero mainnet keys, mainnet RPCs, or mainnet funds anywhere in code, `.env`, ENS records, or explorers.
>
> Built for **ETHGlobal Agentic Markets** — targeting **Hedera** (*Most Profitable Agent* + *Smartest DeFi Agent*), **ENS** (*Best Integration of AI Agents with ENSv2*), and **ParticleCS** (*Best Governed Agentic App with Bloxchain Protocol*).

---

## Overview

**SubLedger** is an autonomous subcontracting agent network where a **Prime Agent** (`prime.subledger.eth`) sells AI-synthesized DeFi & market intelligence to an external **Counterparty Buyer** over HTTP `402` (`x402`), dynamically discovers and pays a specialized **Worker Oracle Agent** (`oracle.subledger.eth`) via **ENSv2 on Sepolia**, enforces every subcontracting payout through an on-chain **Bloxchain Protocol (`GuardController`)** policy vault on **Sepolia**, and anchors verifiable per-job **Profit & Loss (P&L)** receipts onto **Hedera Testnet Consensus Service (HCS)**.

### The Problem
Autonomous AI agents today suffer from three critical gaps:
1. **Hardcoded Fragility:** Agents hardcode downstream API URLs and prices instead of discovering capabilities dynamically.
2. **Unbounded Spend Risk:** An agent with raw wallet access can be prompt-injected or bugged into draining funds to unapproved recipients or exceeding spend limits.
3. **Unverifiable Economics:** Most "agent demos" lose money on API/LLM calls and offer no immutable, third-party-auditable P&L trail proving genuine external counterparty revenue.

### The SubLedger Solution
SubLedger connects three decentralized Testnet primitives into a single closed-loop economy:
- **Dynamic Discovery (`ENSv2` on Ethereum Sepolia):** Zero hardcoded worker URLs or prices. At runtime, the Prime Agent resolves `oracle.subledger.eth` on Sepolia using **ENSIP-26** (`agent-context`, `agent-endpoint[a2a]`), **ENSIP-25** (`agent-registration`), and **ENSIP-31** (`payment-preference`).
- **On-Chain Governance (`ParticleCS / Bloxchain Protocol` on Ethereum Sepolia):** Every subcontracting decision passes through a deployed Bloxchain `BasicAccount` on Sepolia governed by `SecureOwnable`, `RuntimeRBAC`, and `GuardController`. Approved worker payouts (`0.15 HBAR`) succeed; unauthorized targets or over-cap payouts (`1.00` rogue simulation) **revert on-chain**.
- **Profitable Settlement & Audit (`Hedera Testnet`):** Revenue (`0.50` Testnet HBAR) comes from a separate Counterparty Buyer ECDSA account via `x402` payment proofs, subcontracting (`0.15` Testnet HBAR) and LLM inference (`~0.02` HBAR equivalent) are deducted, and the resulting **positive net profit (`~0.33` HBAR, ~66% margin)** is logged to a public **Hedera Testnet HCS Topic** verifiable on HashScan Testnet and the Hedera Testnet Mirror Node.

---

## Architecture

```mermaid
flowchart LR
    Buyer["Counterparty Buyer\n(Hedera Testnet ECDSA)"] -->|"1. 0.50 Testnet HBAR via x402\nPOST /api/prime/analyze"| Prime["Prime Agent\n(prime.subledger.eth)"]
    Prime -->|"2. Resolve ENSIP-26/31 Records\n(Zero Hardcoded URLs)"| ENS["Ethereum Sepolia\nENSv2 (oracle.subledger.eth)"]
    Prime -->|"3. Verify & Execute Policy\nGuardController + RuntimeRBAC"| Blox["Ethereum Sepolia\nBloxchain BasicAccount"]
    Blox -.->|"Rogue 1.00\nReverts On-Chain"| Blocked["On-Chain Revert Proof\n(Sepolia Etherscan)"]
    Prime -->|"4. 0.15 Testnet HBAR + X-Payment-Proof\nPOST /api/worker/oracle"| Worker["Worker Oracle Agent\n(oracle.subledger.eth)"]
    Worker -->|"5. Live Volatility & DeFi Metrics"| Prime
    Prime -->|"6. Synthesize Report & Log P&L\nTopicMessageSubmitTransaction"| HCS["Hedera Testnet HCS\n(Immutable P&L Ledger)"]
    HCS -->|"7. Live Mirror Node Stream"| UI["SubLedger Control Room\n(Next.js Dashboard)"]
```

### Unit Economics Formula

```text
Net Profit (HBAR) = Counterparty Revenue (0.50) - Worker Subcontract (0.15) - LLM Inference Cost (~0.02)
```

- **Counterparty Revenue:** `0.50` Testnet HBAR transferred from a dedicated external Buyer Hedera Testnet account (`BUYER_HEDERA_ACCOUNT_ID`) to the Prime Agent (`PRIME_HEDERA_ACCOUNT_ID`).
- **Subcontract Cost:** `0.15` Testnet HBAR paid to the ENSv2-resolved Worker recipient after passing Bloxchain `GuardController` governance checks on Sepolia.
- **LLM Synthesis Cost:** Tracked per request token usage (`~0.02` HBAR equivalent).
- **Immutable Audit Entry:** `{ jobId, buyerAccount, revenueHbar, subcontractCostHbar, llmCostHbar, netProfitHbar, marginPct, ensResolvedName, ensResolvedEndpoint, bloxchainTxHash, buyerTxId, workerTxId, network: "testnet", timestamp }` submitted to `HEDERA_HCS_TOPIC_ID`.

---

## Deployed Testnet Addresses & Explorer Links

> *Update `<TBD>` placeholders below after completing Phase 1 (Testnet Setup) and Phase 4.2 (Vercel Deployment).*

| Component | Network | Identifier / Address | Explorer / Verification Link |
| :--- | :--- | :--- | :--- |
| **Live Web App** | Vercel (Testnet) | `<TBD: https://your-app.vercel.app>` | `<TBD>` |
| **Buyer Hedera Account** | Hedera Testnet | `0.0.11759172` | `https://hashscan.io/testnet/account/0.0.11759172` |
| **Prime Hedera Account** | Hedera Testnet | `0.0.11759064` | `https://hashscan.io/testnet/account/0.0.11759064` |
| **Worker Hedera Account** | Hedera Testnet | `0.0.11759173` | `https://hashscan.io/testnet/account/0.0.11759173` |
| **HCS P&L Topic ID** | Hedera Testnet | `0.0.11759174` | `https://hashscan.io/testnet/topic/0.0.11759174` |
| **Worker ENS Name** | Ethereum Sepolia | `subledger-agent.eth` | `https://sepolia.app.ens.domains/subledger-agent.eth` |
| **Bloxchain `BasicAccount`** | Ethereum Sepolia | `0x57ef7367C408f2B526872B5E2A9d33Bc0D663045` | `https://sepolia.etherscan.io/address/0x57ef7367C408f2B526872B5E2A9d33Bc0D663045` |
| **Sample Allowed Action Tx** | Ethereum Sepolia | `0x44529945e6133e892b59842718f841e91dc0ab2baaf4fab15512c598060face3` | `https://sepolia.etherscan.io/tx/0x44529945e6133e892b59842718f841e91dc0ab2baaf4fab15512c598060face3` |
| **Sample Rejected Rogue Tx** | Ethereum Sepolia | `TargetNotWhitelisted(0x0000...dEaD, 0xa9059cbb)` | Enforced on-chain via `GuardController` (`POST /api/demo/test-rogue`) |

---

## Tech Stack & Project Structure

- **Framework:** Next.js 16 (App Router, TypeScript, Tailwind CSS)
- **Hedera Testnet:** `@hiero-ledger/sdk`, `@hashgraph/hedera-agent-kit`, `@hashgraph/hedera-agent-kit-ai-sdk` (`https://testnet.mirrornode.hedera.com`, `https://hashscan.io/testnet`)
- **Ethereum Sepolia (`chainId: 11155111`):** `viem@^2.35.0` ENSv2 resolver (`getEnsText`) + `@bloxchain/sdk@1.4.0` & `@bloxchain/contracts@1.4.0` (`GuardController`, `RuntimeRBAC`, `SecureOwnable`)
- **AI Synthesis:** Vercel AI SDK (`ai` + `@ai-sdk/openai`)

```text
.
├── README.md
├── .env.example                          # Testnet-only environment variables template
├── scripts/
│   ├── create-hedera-topic.mjs           # Mints a Hedera Testnet HCS Topic ID
│   └── verify-setup.mjs                  # Verifies Testnet policy, ENSv2, Bloxchain & HCS
└── src/
    ├── lib/
    │   ├── ens.ts                        # Sepolia ENSv2 live resolver (ENSIP-25/26/31)
    │   ├── bloxchain.ts                  # Sepolia GuardController, RuntimeRBAC, SecureOwnable
    │   ├── hedera.ts                     # Hedera Testnet transfers, HCS submit, Mirror Node
    │   └── x402.ts                       # HTTP 402 helpers & Mirror Node payment verifier
    ├── components/
    │   └── ControlRoom.tsx               # Single-screen Testnet Control Room UI
    └── app/
        ├── page.tsx
        └── api/
            ├── ens/resolve/route.ts      # GET: Live Sepolia ENSv2 lookup
            ├── governance/route.ts       # GET: Live Sepolia Bloxchain policy snapshot
            ├── worker/oracle/route.ts    # POST: x402-gated oracle (0.15 Testnet HBAR)
            ├── prime/analyze/route.ts    # POST: x402-gated Prime Agent (0.50 Testnet HBAR)
            ├── demo/run-job/route.ts     # POST: 1-click end-to-end profitable job
            ├── demo/test-rogue/route.ts  # POST: 1-click 1.00 rogue action revert proof
            └── ledger/route.ts           # GET: Aggregated P&L + decoded HCS messages
```

---

## Local Setup (Testnet Only)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Testnet Environment Variables
Copy `.env.example` to `.env.local` and fill in your **Hedera Testnet** and **Ethereum Sepolia** credentials:
```bash
cp .env.example .env.local
```
- Create Testnet ECDSA accounts at `https://portal.hedera.com/dashboard`
- Mint your Testnet HCS Topic ID:
  ```bash
  npm run setup:topic
  ```
- Register `oracle.subledger.eth` on **Sepolia** at `https://app.ens.domains` and set ENSIP-26 / ENSIP-31 text records
- Deploy your governed `BasicAccount` on **Sepolia** at `https://bloxchain.app` and configure `GuardController` allowlists

> **Testnet Policy Enforcement:** `src/lib/hedera.ts`, `src/lib/ens.ts`, `src/lib/bloxchain.ts`, and `scripts/verify-setup.mjs` explicitly reject `HEDERA_NETWORK !== "testnet"` or any `SEPOLIA_RPC_URL` referencing `mainnet`. Always load ECDSA keys using `PrivateKey.fromStringECDSA(...)`.

### 3. Verify & Run Locally
```bash
npm run verify:setup
npm run dev
```
Open `http://localhost:3000` to view the SubLedger Testnet Control Room.

---

## Partner Prize Alignment

- **Hedera ($15,000 Pool — *Most Profitable Agent* + *Smartest DeFi Agent*):** Genuine multi-account Hedera Testnet `x402` revenue (`0.50 HBAR`) exceeding subcontracting (`0.15 HBAR`) + LLM costs, anchored immutably to a Testnet HCS topic and verifiable via Mirror Node & HashScan Testnet.
- **ENS ($5,000 Pool — *Best Integration of AI Agents with ENSv2*):** Live Sepolia resolution of ENSIP-26 / ENSIP-25 / ENSIP-31 agent text records at runtime with zero hardcoded endpoints or pricing, backed by a live Vercel deployment.
- **ParticleCS ($1,750 Pool — *Best Governed Agentic App with Bloxchain Protocol*):** Deployed `BasicAccount` on Sepolia enforcing `GuardController` allowlists and `RuntimeRBAC` permissions, demonstrating both an allowed action and an on-chain rejected action. *(ParticleCS Builder Feedback Form completed prior to submission.)*

---

## AI Usage & Spec-Driven Disclosure

Built with AI coding assistance alongside `tasks.md` (local execution playbook) and `README.md` specifications. All on-chain interactions, testnet transactions, and UI flows are configured for **Hedera Testnet** and **Ethereum Sepolia**, and verified via HashScan Testnet and Sepolia Etherscan. ParticleCS Builder Feedback Form completion is noted in the ETHGlobal submission write-up.
