import { NextResponse } from 'next/server';
import { verifyMirrorNodeTransaction } from './hedera';

// In-memory replay guard for verified x402 payment proofs within the current runtime
const spentPaymentProofs = new Set<string>();

export interface X402PaymentChallenge {
  scheme: 'hedera-hbar';
  network: 'hedera-testnet';
  amountHbar: number;
  recipientAccountId: string;
  resource: string;
  description: string;
  headerName: 'X-Payment-Proof';
}

export function buildPaymentRequiredResponse(challenge: Omit<X402PaymentChallenge, 'scheme' | 'network' | 'headerName'>) {
  const payload: X402PaymentChallenge = {
    scheme: 'hedera-hbar',
    network: 'hedera-testnet',
    headerName: 'X-Payment-Proof',
    ...challenge,
  };

  return NextResponse.json(
    {
      error: 'Payment Required',
      x402: payload,
    },
    {
      status: 402,
      headers: {
        'WWW-Authenticate': `x402 scheme="hedera-hbar", network="hedera-testnet", amount="${challenge.amountHbar}", recipient="${challenge.recipientAccountId}"`,
        'X-Payment-Required': JSON.stringify(payload),
      },
    }
  );
}

export async function verifyX402PaymentHeader(
  request: Request,
  expectedRecipientAccountId: string,
  requiredAmountHbar: number
): Promise<
  | { ok: true; transactionId: string; mirrorTransactionId: string }
  | { ok: false; reason: string; status: 402 | 409 }
> {
  const proof = request.headers.get('x-payment-proof')?.trim();
  if (!proof) {
    return {
      ok: false,
      reason: 'Missing X-Payment-Proof header containing Hedera Testnet transaction ID',
      status: 402,
    };
  }

  if (spentPaymentProofs.has(proof)) {
    return {
      ok: false,
      reason: `Payment proof ${proof} has already been redeemed`,
      status: 409,
    };
  }

  const verification = await verifyMirrorNodeTransaction(
    proof,
    expectedRecipientAccountId,
    requiredAmountHbar
  );

  if (!verification.verified) {
    return {
      ok: false,
      reason: verification.reason || 'Hedera Mirror Node payment verification failed',
      status: 402,
    };
  }

  spentPaymentProofs.add(proof);
  return {
    ok: true,
    transactionId: proof,
    mirrorTransactionId: verification.mirrorTransactionId,
  };
}
