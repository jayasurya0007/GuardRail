import { connection, NextResponse } from 'next/server';
import {
  fetchMirrorNodeHcsMessages,
  getHashScanTopicUrl,
  getHederaAccountBalances,
} from '@/lib/hedera';

export async function GET() {
  await connection();
  const topicId = process.env.HEDERA_HCS_TOPIC_ID?.trim() || null;

  try {
    const [messages, balances] = await Promise.all([
      topicId ? fetchMirrorNodeHcsMessages(25) : Promise.resolve([]),
      getHederaAccountBalances().catch(() => ({
        buyerAccountId: process.env.BUYER_HEDERA_ACCOUNT_ID?.trim() || null,
        buyerBalanceHbar: null,
        primeAccountId: process.env.PRIME_HEDERA_ACCOUNT_ID?.trim() || null,
        primeBalanceHbar: null,
      })),
    ]);

    let grossRevenueHbar = 0;
    let totalSubcontractCostHbar = 0;
    let totalLlmCostHbar = 0;
    let totalNetProfitHbar = 0;

    for (const msg of messages) {
      const p = msg.payload;
      if (!p) continue;
      if (typeof p.revenueHbar === 'number') grossRevenueHbar += p.revenueHbar;
      if (typeof p.subcontractCostHbar === 'number')
        totalSubcontractCostHbar += p.subcontractCostHbar;
      if (typeof p.llmCostHbar === 'number') totalLlmCostHbar += p.llmCostHbar;
      if (typeof p.netProfitHbar === 'number') totalNetProfitHbar += p.netProfitHbar;
    }

    const totalCostHbar = Number((totalSubcontractCostHbar + totalLlmCostHbar).toFixed(4));
    const marginPct =
      grossRevenueHbar > 0
        ? Number(((totalNetProfitHbar / grossRevenueHbar) * 100).toFixed(1))
        : 0;

    return NextResponse.json({
      ok: true,
      topicId,
      hashscanTopicUrl: topicId ? getHashScanTopicUrl(topicId) : null,
      balances,
      aggregates: {
        totalJobs: messages.filter((m) => m.payload && typeof m.payload.jobId === 'string').length,
        grossRevenueHbar: Number(grossRevenueHbar.toFixed(4)),
        totalSubcontractCostHbar: Number(totalSubcontractCostHbar.toFixed(4)),
        totalLlmCostHbar: Number(totalLlmCostHbar.toFixed(4)),
        totalCostHbar,
        totalNetProfitHbar: Number(totalNetProfitHbar.toFixed(4)),
        marginPct,
      },
      entries: messages,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        topicId,
        hashscanTopicUrl: topicId ? getHashScanTopicUrl(topicId) : null,
        error: err instanceof Error ? err.message : 'Failed to fetch Hedera HCS ledger',
      },
      { status: 500 }
    );
  }
}
