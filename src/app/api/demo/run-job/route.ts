import { NextResponse } from 'next/server';
import { POST as primeAnalyzePost } from '@/app/api/prime/analyze/route';
import { transferHbar } from '@/lib/hedera';

export async function POST(request: Request) {
  const buyerId = process.env.BUYER_HEDERA_ACCOUNT_ID?.trim();
  const buyerKey = process.env.BUYER_HEDERA_PRIVATE_KEY?.trim();
  const primeId = process.env.PRIME_HEDERA_ACCOUNT_ID?.trim();

  if (!buyerId || !buyerKey || !primeId) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Missing BUYER_HEDERA_ACCOUNT_ID, BUYER_HEDERA_PRIVATE_KEY, or PRIME_HEDERA_ACCOUNT_ID in environment',
      },
      { status: 500 }
    );
  }

  let body: { query?: string } = {};
  try {
    body = (await request.json()) as { query?: string };
  } catch {
    body = {};
  }

  const query =
    body.query?.trim() || 'Synthesize HBAR/ETH volatility and DeFi TVL positioning';

  try {
    // Step 1: Trigger genuine HTTP 402 x402 challenge from Prime Agent
    const challengeRes = await primeAnalyzePost(
      new Request(new URL('/api/prime/analyze', request.url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      })
    );

    const challengeBody = (await challengeRes.json()) as {
      x402?: { amountHbar: number; recipientAccountId: string };
    };
    const requiredHbar = challengeBody?.x402?.amountHbar ?? 0.5;
    const recipient = challengeBody?.x402?.recipientAccountId ?? primeId;

    // Step 2: Counterparty Buyer pays Prime Agent on Hedera Testnet
    const buyerTx = await transferHbar(buyerId, buyerKey, recipient, requiredHbar);

    // Step 3: Re-submit request with X-Payment-Proof header
    const paidRes = await primeAnalyzePost(
      new Request(new URL('/api/prime/analyze', request.url), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Payment-Proof': buyerTx.transactionId,
        },
        body: JSON.stringify({ query }),
      })
    );

    const paidJson = await paidRes.json();

    return NextResponse.json(
      {
        ...paidJson,
        x402ChallengeStatus: challengeRes.status,
        buyerTransfer: buyerTx,
      },
      { status: paidRes.status }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Demo job execution failed',
      },
      { status: 500 }
    );
  }
}
