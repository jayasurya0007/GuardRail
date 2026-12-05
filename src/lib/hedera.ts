import {
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
  TransferTransaction,
} from '@hiero-ledger/sdk';

const MIRROR_NODE_BASE = 'https://testnet.mirrornode.hedera.com';

export interface HederaTransferResult {
  transactionId: string;
  mirrorTransactionId: string;
  hashscanUrl: string;
}

export interface HcsPnlEntry {
  jobId: string;
  buyerAccount: string;
  revenueHbar: number;
  subcontractCostHbar: number;
  llmCostHbar: number;
  netProfitHbar: number;
  marginPct: number;
  ensResolvedName: string;
  ensResolvedEndpoint: string;
  bloxchainTxHash: string;
  buyerTxId: string;
  workerTxId: string;
  timestamp?: string;
}

export interface HcsSubmitResult {
  topicId: string;
  topicRef: string;
  sequenceNumber: string;
  transactionId: string;
  hashscanTopicUrl: string;
  hashscanTxUrl: string;
}

export interface MirrorHcsMessage {
  sequenceNumber: number;
  consensusTimestamp: string;
  payload: Record<string, unknown> | null;
  rawText: string;
  hashscanTopicUrl: string;
}

/**
 * Converts SDK transactionId (`0.0.123@1700000000.000000000`) into Mirror Node REST format (`0.0.123-1700000000-000000000`).
 */
export function toMirrorTransactionId(txId: string): string {
  const trimmed = txId.trim();
  if (!trimmed.includes('@')) return trimmed;
  const [accountPart, timePart] = trimmed.split('@');
  return `${accountPart}-${timePart.replace('.', '-')}`;
}

export function getHashScanTxUrl(txId: string): string {
  return `https://hashscan.io/testnet/transaction/${encodeURIComponent(txId)}`;
}

export function getHashScanTopicUrl(topicId: string): string {
  return `https://hashscan.io/testnet/topic/${encodeURIComponent(topicId)}`;
}

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`Missing required Hedera environment variable: ${name}`);
  }
  return val;
}

export function getHederaClient(accountId: string, privateKey: string): Client {
  const configuredNetwork = process.env.HEDERA_NETWORK?.trim().toLowerCase();
  if (configuredNetwork && configuredNetwork !== 'testnet') {
    throw new Error(
      `Testnet-only policy violation: HEDERA_NETWORK must be "testnet" (got "${configuredNetwork}")`
    );
  }
  const client = Client.forTestnet();
  // Always use fromStringECDSA — untyped PrivateKey.fromString() is deprecated and fails on ECDSA keys
  client.setOperator(
    AccountId.fromString(accountId),
    PrivateKey.fromStringECDSA(privateKey)
  );
  return client;
}

export async function createHcsTopic(memo = 'SubLedger Autonomous P&L Audit Ledger'): Promise<string> {
  const primeId = requireEnv('PRIME_HEDERA_ACCOUNT_ID');
  const primeKey = requireEnv('PRIME_HEDERA_PRIVATE_KEY');
  const client = getHederaClient(primeId, primeKey);

  try {
    const tx = await new TopicCreateTransaction().setTopicMemo(memo).execute(client);
    const receipt = await tx.getReceipt(client);
    if (!receipt.topicId) {
      throw new Error('TopicCreateTransaction succeeded without returning a topicId');
    }
    return receipt.topicId.toString();
  } finally {
    client.close();
  }
}

export async function transferHbar(
  fromAccountId: string,
  fromPrivateKey: string,
  toAccountId: string,
  amountHbar: number
): Promise<HederaTransferResult> {
  const client = getHederaClient(fromAccountId, fromPrivateKey);
  try {
    const tx = await new TransferTransaction()
      .addHbarTransfer(AccountId.fromString(fromAccountId), new Hbar(-amountHbar))
      .addHbarTransfer(AccountId.fromString(toAccountId), new Hbar(amountHbar))
      .execute(client);

    await tx.getReceipt(client);
    const transactionId = tx.transactionId.toString();
    return {
      transactionId,
      mirrorTransactionId: toMirrorTransactionId(transactionId),
      hashscanUrl: getHashScanTxUrl(transactionId),
    };
  } finally {
    client.close();
  }
}

export async function logPnlToHcs(entry: HcsPnlEntry): Promise<HcsSubmitResult> {
  const primeId = requireEnv('PRIME_HEDERA_ACCOUNT_ID');
  const primeKey = requireEnv('PRIME_HEDERA_PRIVATE_KEY');
  const topicId = requireEnv('HEDERA_HCS_TOPIC_ID');
  const client = getHederaClient(primeId, primeKey);

  try {
    const tx = await new TopicMessageSubmitTransaction({
      topicId,
      message: JSON.stringify({
        ...entry,
        network: 'testnet',
        timestamp: entry.timestamp || new Date().toISOString(),
      }),
    }).execute(client);

    const receipt = await tx.getReceipt(client);
    const sequenceNumber = receipt.topicSequenceNumber?.toString() ?? '0';
    const transactionId = tx.transactionId.toString();

    return {
      topicId,
      topicRef: `${topicId}@${sequenceNumber}`,
      sequenceNumber,
      transactionId,
      hashscanTopicUrl: getHashScanTopicUrl(topicId),
      hashscanTxUrl: getHashScanTxUrl(transactionId),
    };
  } finally {
    client.close();
  }
}

export async function fetchMirrorNodeHcsMessages(limit = 25): Promise<MirrorHcsMessage[]> {
  const topicId = process.env.HEDERA_HCS_TOPIC_ID?.trim();
  if (!topicId) {
    throw new Error('Missing required Hedera environment variable: HEDERA_HCS_TOPIC_ID');
  }

  const res = await fetch(
    `${MIRROR_NODE_BASE}/api/v1/topics/${encodeURIComponent(topicId)}/messages?limit=${limit}&order=desc`,
    { cache: 'no-store' }
  );

  if (!res.ok) {
    throw new Error(`Hedera Mirror Node HCS query failed (${res.status} ${res.statusText})`);
  }

  const data = (await res.json()) as {
    messages?: Array<{
      sequence_number: number;
      consensus_timestamp: string;
      message: string;
    }>;
  };

  const topicUrl = getHashScanTopicUrl(topicId);

  return (data.messages || []).map((m) => {
    const rawText = Buffer.from(m.message, 'base64').toString('utf-8');
    let payload: Record<string, unknown> | null = null;
    try {
      payload = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      payload = null;
    }

    return {
      sequenceNumber: m.sequence_number,
      consensusTimestamp: m.consensus_timestamp,
      payload,
      rawText,
      hashscanTopicUrl: topicUrl,
    };
  });
}

export async function verifyMirrorNodeTransaction(
  transactionId: string,
  expectedRecipientAccountId?: string,
  minAmountHbar = 0
): Promise<{
  verified: boolean;
  mirrorTransactionId: string;
  result?: string;
  amountTinybarsReceived?: number;
  reason?: string;
}> {
  const mirrorTxId = toMirrorTransactionId(transactionId);

  // Mirror Node can take 1-4 seconds after receipt to index a fresh transaction
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(
      `${MIRROR_NODE_BASE}/api/v1/transactions/${encodeURIComponent(mirrorTxId)}`,
      { cache: 'no-store' }
    );

    if (res.status === 404 && attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      continue;
    }

    if (!res.ok) {
      return {
        verified: false,
        mirrorTransactionId: mirrorTxId,
        reason: `Mirror Node returned HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      transactions?: Array<{
        result: string;
        transfers?: Array<{ account: string; amount: number }>;
      }>;
    };

    const tx = data.transactions?.[0];
    if (!tx) {
      return {
        verified: false,
        mirrorTransactionId: mirrorTxId,
        reason: 'Transaction not found in Mirror Node response',
      };
    }

    if (tx.result !== 'SUCCESS') {
      return {
        verified: false,
        mirrorTransactionId: mirrorTxId,
        result: tx.result,
        reason: `Transaction status is ${tx.result}`,
      };
    }

    if (expectedRecipientAccountId) {
      const credit = (tx.transfers || []).find(
        (t) => t.account === expectedRecipientAccountId && t.amount > 0
      );
      const minTinybars = Math.round(minAmountHbar * 100_000_000);
      if (!credit || credit.amount < minTinybars) {
        return {
          verified: false,
          mirrorTransactionId: mirrorTxId,
          result: tx.result,
          amountTinybarsReceived: credit?.amount ?? 0,
          reason: `Expected >= ${minAmountHbar} HBAR to ${expectedRecipientAccountId}`,
        };
      }

      return {
        verified: true,
        mirrorTransactionId: mirrorTxId,
        result: tx.result,
        amountTinybarsReceived: credit.amount,
      };
    }

    return {
      verified: true,
      mirrorTransactionId: mirrorTxId,
      result: tx.result,
    };
  }

  return {
    verified: false,
    mirrorTransactionId: mirrorTxId,
    reason: 'Timed out waiting for Hedera Mirror Node indexing',
  };
}

async function fetchMirrorAccountBalanceHbar(accountId: string): Promise<string | null> {
  try {
    const res = await fetch(
      `${MIRROR_NODE_BASE}/api/v1/accounts/${encodeURIComponent(accountId)}`,
      { cache: 'no-store' }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { balance?: { balance?: number } };
    const tinybars = data?.balance?.balance;
    if (typeof tinybars !== 'number') return null;
    return `${(tinybars / 100_000_000).toFixed(2)} ℏ`;
  } catch {
    return null;
  }
}

export async function getHederaAccountBalances(): Promise<{
  buyerAccountId: string | null;
  buyerBalanceHbar: string | null;
  primeAccountId: string | null;
  primeBalanceHbar: string | null;
}> {
  const buyerId = process.env.BUYER_HEDERA_ACCOUNT_ID?.trim() || null;
  const primeId = process.env.PRIME_HEDERA_ACCOUNT_ID?.trim() || null;

  const [buyerBalanceHbar, primeBalanceHbar] = await Promise.all([
    buyerId ? fetchMirrorAccountBalanceHbar(buyerId) : Promise.resolve(null),
    primeId ? fetchMirrorAccountBalanceHbar(primeId) : Promise.resolve(null),
  ]);

  return {
    buyerAccountId: buyerId,
    buyerBalanceHbar,
    primeAccountId: primeId,
    primeBalanceHbar,
  };
}
