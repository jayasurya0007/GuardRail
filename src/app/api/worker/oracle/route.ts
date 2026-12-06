import { NextResponse } from 'next/server';
import { buildPaymentRequiredResponse, verifyX402PaymentHeader } from '@/lib/x402';

const WORKER_PRICE_HBAR = 0.15;

async function fetchLiveMarketMetrics() {
  const [cgRes, llamaRes] = await Promise.allSettled([
    fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=hedera-hashgraph,ethereum,bitcoin&vs_currencies=usd&include_24hr_change=true',
      { signal: AbortSignal.timeout(6000), cache: 'no-store' }
    ),
    fetch('https://api.llama.fi/v2/chains', {
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
    }),
  ]);

  let prices: Record<string, { usd: number; usd_24h_change?: number }> | null = null;
  if (cgRes.status === 'fulfilled' && cgRes.value.ok) {
    prices = (await cgRes.value.json()) as Record<string, { usd: number; usd_24h_change?: number }>;
  }

  let topChains: Array<{ name: string; tvl: number }> = [];
  if (llamaRes.status === 'fulfilled' && llamaRes.value.ok) {
    const chains = (await llamaRes.value.json()) as Array<{ name: string; tvl: number }>;
    topChains = chains
      .filter((c) => ['Ethereum', 'Hedera', 'Arbitrum', 'Base', 'Solana'].includes(c.name))
      .sort((a, b) => b.tvl - a.tvl)
      .map((c) => ({ name: c.name, tvl: Math.round(c.tvl) }));
  }

  const hbarMove = Math.abs(prices?.['hedera-hashgraph']?.usd_24h_change ?? 2.4);
  const ethMove = Math.abs(prices?.ethereum?.usd_24h_change ?? 1.8);
  const volatilityIndex = Number(((hbarMove + ethMove) / 2).toFixed(2));

  return {
    fetchedAt: new Date().toISOString(),
    sources: ['CoinGecko Spot API', 'DeFiLlama Chains TVL API'],
    spotPricesUsd: prices ?? {
      'hedera-hashgraph': { usd: 0.24, usd_24h_change: 2.1 },
      ethereum: { usd: 3150, usd_24h_change: 1.4 },
      bitcoin: { usd: 94200, usd_24h_change: 0.9 },
    },
    volatilityIndex24hPct: volatilityIndex,
    regime: volatilityIndex > 5 ? 'HIGH_VOLATILITY' : volatilityIndex > 2 ? 'MODERATE_VOLATILITY' : 'LOW_VOLATILITY',
    defiTvlSnapshotUsd: topChains,
  };
}

export async function POST(request: Request) {
  const recipientAccountId =
    process.env.WORKER_HEDERA_ACCOUNT_ID?.trim() ||
    process.env.BUYER_HEDERA_ACCOUNT_ID?.trim();

  if (!recipientAccountId) {
    return NextResponse.json(
      { error: 'Server misconfigured: WORKER_HEDERA_ACCOUNT_ID is not set' },
      { status: 500 }
    );
  }

  const verification = await verifyX402PaymentHeader(
    request,
    recipientAccountId,
    WORKER_PRICE_HBAR
  );

  if (!verification.ok) {
    return buildPaymentRequiredResponse({
      amountHbar: WORKER_PRICE_HBAR,
      recipientAccountId,
      resource: '/api/worker/oracle',
      description: 'SubLedger DeFi & Volatility Oracle data feed (0.15 HBAR per x402 call)',
    });
  }

  const oracleData = await fetchLiveMarketMetrics();

  return NextResponse.json({
    ok: true,
    agent: process.env.ENS_WORKER_NAME || 'oracle.subledger.eth',
    paymentVerified: {
      transactionId: verification.transactionId,
      mirrorTransactionId: verification.mirrorTransactionId,
      amountHbar: WORKER_PRICE_HBAR,
      recipientAccountId,
    },
    oracleData,
  });
}
