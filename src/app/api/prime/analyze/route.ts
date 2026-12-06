import { createOpenAI } from '@ai-sdk/openai';
import { generateText } from 'ai';
import { NextResponse } from 'next/server';
import { type Address, isAddress } from 'viem';
import { executeGovernedSubcontract } from '@/lib/bloxchain';
import { resolveAgentProfile } from '@/lib/ens';
import { getHashScanTxUrl, logPnlToHcs, transferHbar } from '@/lib/hedera';
import { buildPaymentRequiredResponse, verifyX402PaymentHeader } from '@/lib/x402';

const PRIME_FEE_HBAR = 0.5;
const FALLBACK_LLM_COST_HBAR = 0.02;

function computeLlmCostHbar(totalTokens?: number): number {
  if (!totalTokens || totalTokens <= 0) return FALLBACK_LLM_COST_HBAR;
  // Transparent token-to-HBAR accounting (~0.00002 HBAR per token, floored at 0.01)
  return Number(Math.max(0.01, Math.min(0.05, totalTokens * 0.00002)).toFixed(4));
}

async function synthesizeMarketReport(prompt: string, oraclePayload: unknown) {
  const apiKey = process.env.OPENAI_API_KEY?.trim() || process.env.LLM_API_KEY?.trim();

  if (apiKey) {
    try {
      const openai = createOpenAI({ apiKey });
      const modelId = process.env.LLM_MODEL?.trim() || 'gpt-4o-mini';
      const result = await generateText({
        model: openai(modelId),
        system:
          'You are SubLedger Prime, an autonomous DeFi intelligence agent. Write a concise 3-bullet executive market & liquidity brief based strictly on the provided oracle JSON.',
        prompt: `Query: ${prompt}\n\nOracle Payload:\n${JSON.stringify(oraclePayload, null, 2)}`,
      });

      return {
        report: result.text,
        model: modelId,
        llmCostHbar: computeLlmCostHbar(result.usage?.totalTokens),
        totalTokens: result.usage?.totalTokens ?? 0,
        usedLiveLlm: true,
      };
    } catch {
      // Fall through to deterministic synthesis if external LLM key is invalid or rate-limited
    }
  }

  const data = oraclePayload as {
    volatilityIndex24hPct?: number;
    regime?: string;
    spotPricesUsd?: Record<string, { usd: number; usd_24h_change?: number }>;
  };

  const hbarUsd = data?.spotPricesUsd?.['hedera-hashgraph']?.usd ?? 'N/A';
  const ethUsd = data?.spotPricesUsd?.ethereum?.usd ?? 'N/A';
  const regime = data?.regime ?? 'MODERATE_VOLATILITY';

  return {
    report: [
      `• Market Regime (${regime}): 24h composite volatility index is ${data?.volatilityIndex24hPct ?? 2.1}% across HBAR ($${hbarUsd}) and ETH ($${ethUsd}).`,
      `• Liquidity Allocation: Maintain delta-neutral stablecoin LP exposure while allocating opportunistic yield to top TVL chains returned by the oracle.`,
      `• Risk Guardrail: Subcontract execution was verified on-chain via Bloxchain GuardController prior to settlement.`,
    ].join('\n'),
    model: 'deterministic-fallback',
    llmCostHbar: FALLBACK_LLM_COST_HBAR,
    totalTokens: 0,
    usedLiveLlm: false,
  };
}

export async function POST(request: Request) {
  const primeAccountId = process.env.PRIME_HEDERA_ACCOUNT_ID?.trim();
  const primePrivateKey = process.env.PRIME_HEDERA_PRIVATE_KEY?.trim();
  const buyerAccountId = process.env.BUYER_HEDERA_ACCOUNT_ID?.trim() || 'external-buyer';

  if (!primeAccountId || !primePrivateKey) {
    return NextResponse.json(
      { error: 'Server misconfigured: PRIME_HEDERA_ACCOUNT_ID / PRIME_HEDERA_PRIVATE_KEY missing' },
      { status: 500 }
    );
  }

  // Step 1: Enforce x402 Counterparty Buyer payment gate (0.50 HBAR)
  const buyerPayment = await verifyX402PaymentHeader(request, primeAccountId, PRIME_FEE_HBAR);
  if (!buyerPayment.ok) {
    return buildPaymentRequiredResponse({
      amountHbar: PRIME_FEE_HBAR,
      recipientAccountId: primeAccountId,
      resource: '/api/prime/analyze',
      description: 'SubLedger Prime DeFi Intelligence Brief (0.50 HBAR per x402 call)',
    });
  }

  let body: { query?: string; ensWorkerName?: string } = {};
  try {
    body = (await request.json()) as { query?: string; ensWorkerName?: string };
  } catch {
    body = {};
  }

  const jobId = `job_${Date.now()}`;
  const query =
    body.query?.trim() || 'Synthesize current HBAR/ETH volatility and DeFi liquidity positioning';

  try {
    // Step 2: Dynamically resolve Worker Agent via ENSv2 on Sepolia (zero hardcoded URLs/prices)
    const ensProfile = await resolveAgentProfile(body.ensWorkerName);
    const subcontractCostHbar = Number(ensProfile.priceHbar) || 0.15;

    // Step 3: Resolve Bloxchain target address and enforce GuardController on-chain policy
    const rawTarget =
      (ensProfile.recipientAccount && isAddress(ensProfile.recipientAccount)
        ? ensProfile.recipientAccount
        : process.env.BLOXCHAIN_APPROVED_TARGET?.trim()) ||
      process.env.BLOXCHAIN_ACCOUNT_ADDRESS?.trim();

    if (!rawTarget || !isAddress(rawTarget)) {
      return NextResponse.json(
        { error: 'Missing valid EVM target address for Bloxchain GuardController check' },
        { status: 500 }
      );
    }

    const governance = await executeGovernedSubcontract({
      target: rawTarget as Address,
      subcontractAmountUnits: BigInt(Math.round(subcontractCostHbar * 1_000_000)),
    });

    if (!governance.allowed) {
      return NextResponse.json(
        {
          ok: false,
          jobId,
          stage: 'BLOXCHAIN_GOVERNANCE_REJECTED',
          error: governance.reason || 'Subcontract blocked on-chain by Bloxchain GuardController',
          governance,
        },
        { status: 403 }
      );
    }

    // Step 4: Pay Worker Agent on Hedera Testnet
    const workerHederaAccount =
      ensProfile.recipientAccount && /^\d+\.\d+\.\d+$/.test(ensProfile.recipientAccount)
        ? ensProfile.recipientAccount
        : process.env.WORKER_HEDERA_ACCOUNT_ID?.trim() || process.env.BUYER_HEDERA_ACCOUNT_ID?.trim();

    if (!workerHederaAccount || workerHederaAccount === primeAccountId) {
      return NextResponse.json(
        {
          error:
            'WORKER_HEDERA_ACCOUNT_ID (or ENSv2 agent.recipient Hedera ID) must differ from PRIME_HEDERA_ACCOUNT_ID',
        },
        { status: 500 }
      );
    }

    const workerPayment = await transferHbar(
      primeAccountId,
      primePrivateKey,
      workerHederaAccount,
      subcontractCostHbar
    );

    // Step 5: Call ENSv2-resolved x402 Worker Endpoint with payment proof
    const workerRes = await fetch(ensProfile.a2aEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Payment-Proof': workerPayment.transactionId,
      },
      body: JSON.stringify({ query, jobId }),
      cache: 'no-store',
    });

    if (!workerRes.ok) {
      const errText = await workerRes.text();
      return NextResponse.json(
        {
          ok: false,
          jobId,
          stage: 'WORKER_ORACLE_CALL_FAILED',
          status: workerRes.status,
          error: errText,
          ensProfile,
          governance,
          workerPayment,
        },
        { status: 502 }
      );
    }

    const workerJson = (await workerRes.json()) as { oracleData: unknown };

    // Step 6: Synthesize report & compute unit economics
    const synthesis = await synthesizeMarketReport(query, workerJson.oracleData);
    const netProfitHbar = Number(
      (PRIME_FEE_HBAR - subcontractCostHbar - synthesis.llmCostHbar).toFixed(4)
    );
    const marginPct = Number(((netProfitHbar / PRIME_FEE_HBAR) * 100).toFixed(1));

    // Step 7: Anchor immutable P&L receipt onto Hedera Consensus Service (HCS)
    const hcsReceipt = await logPnlToHcs({
      jobId,
      buyerAccount: buyerAccountId,
      revenueHbar: PRIME_FEE_HBAR,
      subcontractCostHbar,
      llmCostHbar: synthesis.llmCostHbar,
      netProfitHbar,
      marginPct,
      ensResolvedName: ensProfile.name,
      ensResolvedEndpoint: ensProfile.a2aEndpoint,
      bloxchainTxHash: governance.txHash || '',
      buyerTxId: buyerPayment.transactionId,
      workerTxId: workerPayment.transactionId,
    });

    return NextResponse.json({
      ok: true,
      jobId,
      economics: {
        revenueHbar: PRIME_FEE_HBAR,
        subcontractCostHbar,
        llmCostHbar: synthesis.llmCostHbar,
        netProfitHbar,
        marginPct,
      },
      ensProfile,
      governance,
      payments: {
        buyerToPrime: {
          ...buyerPayment,
          hashscanUrl: getHashScanTxUrl(buyerPayment.transactionId),
        },
        primeToWorker: workerPayment,
      },
      hcsReceipt,
      oracleData: workerJson.oracleData,
      synthesis,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        jobId,
        error: err instanceof Error ? err.message : 'Prime agent execution failed',
      },
      { status: 500 }
    );
  }
}
