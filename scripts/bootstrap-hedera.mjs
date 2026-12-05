import fs from 'node:fs';
import {
  AccountCreateTransaction,
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TopicCreateTransaction,
} from '@hiero-ledger/sdk';

if (fs.existsSync('.env.local')) {
  process.loadEnvFile('.env.local');
}

const configuredNetwork = process.env.HEDERA_NETWORK?.trim().toLowerCase();
if (configuredNetwork && configuredNetwork !== 'testnet') {
  console.error(`Testnet-only policy violation: HEDERA_NETWORK must be "testnet" (got "${configuredNetwork}")`);
  process.exit(1);
}

const primeId = process.env.PRIME_HEDERA_ACCOUNT_ID?.trim();
const primeKeyRaw = process.env.PRIME_HEDERA_PRIVATE_KEY?.trim();

if (!primeId || !primeKeyRaw) {
  console.error(
    'Missing PRIME_HEDERA_ACCOUNT_ID or PRIME_HEDERA_PRIVATE_KEY in .env.local.\n' +
      'Copy .env.example to .env.local and paste your Hedera Testnet Account ID (e.g. 0.0.11759064) and HEX Encoded Private Key first.'
  );
  process.exit(1);
}

const client = Client.forTestnet();
client.setOperator(
  AccountId.fromString(primeId),
  PrivateKey.fromStringECDSA(primeKeyRaw)
);

async function createTestnetEcdsaAccount(label, initialHbar) {
  const newKey = PrivateKey.generateECDSA();
  const tx = await new AccountCreateTransaction()
    .setECDSAKeyWithAlias(newKey.publicKey)
    .setInitialBalance(new Hbar(initialHbar))
    .setAccountMemo(`SubLedger ${label} (Testnet)`)
    .execute(client);

  const receipt = await tx.getReceipt(client);
  if (!receipt.accountId) {
    throw new Error(`AccountCreateTransaction for ${label} failed to return an accountId`);
  }
  return {
    accountId: receipt.accountId.toString(),
    privateKeyHex: `0x${newKey.toStringRaw()}`,
  };
}

try {
  const results = {};

  if (!process.env.BUYER_HEDERA_ACCOUNT_ID?.trim() || process.env.BUYER_HEDERA_ACCOUNT_ID.includes('x')) {
    console.log('Creating Counterparty Buyer ECDSA account on Hedera Testnet (200 HBAR)...');
    const buyer = await createTestnetEcdsaAccount('Counterparty Buyer', 200);
    results.BUYER_HEDERA_ACCOUNT_ID = buyer.accountId;
    results.BUYER_HEDERA_PRIVATE_KEY = buyer.privateKeyHex;
  }

  if (!process.env.WORKER_HEDERA_ACCOUNT_ID?.trim() || process.env.WORKER_HEDERA_ACCOUNT_ID.includes('x')) {
    console.log('Creating Worker Oracle ECDSA account on Hedera Testnet (50 HBAR)...');
    const worker = await createTestnetEcdsaAccount('Worker Oracle', 50);
    results.WORKER_HEDERA_ACCOUNT_ID = worker.accountId;
    results.WORKER_HEDERA_PRIVATE_KEY = worker.privateKeyHex;
  }

  if (!process.env.HEDERA_HCS_TOPIC_ID?.trim() || process.env.HEDERA_HCS_TOPIC_ID.includes('x')) {
    console.log('Creating public HCS P&L Audit Topic on Hedera Testnet...');
    const topicTx = await new TopicCreateTransaction()
      .setTopicMemo('SubLedger Autonomous P&L Audit Ledger (Testnet)')
      .execute(client);
    const topicReceipt = await topicTx.getReceipt(client);
    results.HEDERA_HCS_TOPIC_ID = topicReceipt.topicId?.toString();
  }

  console.log('\n=== Hedera Testnet Bootstrap Complete ===');
  for (const [key, val] of Object.entries(results)) {
    console.log(`${key}=${val}`);
  }

  if (process.argv.includes('--write') && fs.existsSync('.env.local')) {
    let envText = fs.readFileSync('.env.local', 'utf-8');
    for (const [key, val] of Object.entries(results)) {
      if (!val) continue;
      const lineRegex = new RegExp(`^${key}=.*$`, 'm');
      if (lineRegex.test(envText)) {
        envText = envText.replace(lineRegex, `${key}=${val}`);
      } else {
        envText += `\n${key}=${val}`;
      }
    }
    fs.writeFileSync('.env.local', envText, 'utf-8');
    console.log('\nUpdated .env.local automatically.');
  }

  if (results.BUYER_HEDERA_ACCOUNT_ID) {
    console.log(`Buyer HashScan:  https://hashscan.io/testnet/account/${results.BUYER_HEDERA_ACCOUNT_ID}`);
  }
  if (results.WORKER_HEDERA_ACCOUNT_ID) {
    console.log(`Worker HashScan: https://hashscan.io/testnet/account/${results.WORKER_HEDERA_ACCOUNT_ID}`);
  }
  if (results.HEDERA_HCS_TOPIC_ID) {
    console.log(`HCS HashScan:    https://hashscan.io/testnet/topic/${results.HEDERA_HCS_TOPIC_ID}`);
  }
  console.log('\nNext: run `npm run verify:setup` after adding your Sepolia EVM_PRIVATE_KEY & BLOXCHAIN_ACCOUNT_ADDRESS.\n');
} finally {
  client.close();
}
