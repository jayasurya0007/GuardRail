import fs from 'node:fs';
import { AccountId, Client, PrivateKey, TopicCreateTransaction } from '@hiero-ledger/sdk';

if (fs.existsSync('.env.local')) {
  process.loadEnvFile('.env.local');
}

const accountId = process.env.PRIME_HEDERA_ACCOUNT_ID?.trim();
const privateKey = process.env.PRIME_HEDERA_PRIVATE_KEY?.trim();

if (!accountId || !privateKey) {
  console.error(
    'Missing PRIME_HEDERA_ACCOUNT_ID or PRIME_HEDERA_PRIVATE_KEY in .env.local'
  );
  process.exit(1);
}

const client = Client.forTestnet();
client.setOperator(
  AccountId.fromString(accountId),
  PrivateKey.fromStringECDSA(privateKey)
);

try {
  const tx = await new TopicCreateTransaction()
    .setTopicMemo('SubLedger Autonomous P&L Audit Ledger')
    .execute(client);
  const receipt = await tx.getReceipt(client);
  const topicId = receipt.topicId?.toString();
  console.log('\nCreated Hedera Testnet HCS Topic!');
  console.log(`HEDERA_HCS_TOPIC_ID=${topicId}`);
  console.log(`HashScan: https://hashscan.io/testnet/topic/${topicId}\n`);
} finally {
  client.close();
}
