import fs from 'node:fs';
import { createPublicClient, http } from 'viem';
import { sepolia } from 'viem/chains';
import { normalize } from 'viem/ens';
import { SecureOwnable } from '@bloxchain/sdk';

if (fs.existsSync('.env.local')) {
  process.loadEnvFile('.env.local');
}

const requiredVars = [
  'BUYER_HEDERA_ACCOUNT_ID',
  'BUYER_HEDERA_PRIVATE_KEY',
  'PRIME_HEDERA_ACCOUNT_ID',
  'PRIME_HEDERA_PRIVATE_KEY',
  'HEDERA_HCS_TOPIC_ID',
  'EVM_PRIVATE_KEY',
  'BLOXCHAIN_ACCOUNT_ADDRESS',
  'ENS_WORKER_NAME',
];

console.log('--- SubLedger Phase 1 Setup Verification ---');
let missingCount = 0;
for (const key of requiredVars) {
  const val = process.env[key]?.trim() || '';
  const isPlaceholder = !val || val === '0x...' || val === '0.0.xxxxxx';
  console.log(`[${isPlaceholder ? 'MISSING' : 'OK'}] ${key}`);
  if (isPlaceholder) missingCount++;
}

const hederaNetwork = process.env.HEDERA_NETWORK?.trim().toLowerCase();
if (hederaNetwork && hederaNetwork !== 'testnet') {
  console.error(`[POLICY VIOLATION] HEDERA_NETWORK must be "testnet" (got "${hederaNetwork}")`);
  process.exit(1);
}

const rpcUrl = process.env.SEPOLIA_RPC_URL?.trim() || 'https://ethereum-sepolia-rpc.publicnode.com';
if (rpcUrl.toLowerCase().includes('mainnet')) {
  console.error(`[POLICY VIOLATION] SEPOLIA_RPC_URL cannot target mainnet: ${rpcUrl}`);
  process.exit(1);
}
const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });
const chainId = await publicClient.getChainId().catch(() => null);
console.log(`[Network Policy] Hedera: testnet | EVM Chain ID: ${chainId ?? 'unreachable'} (expected 11155111 Sepolia)`);

const ensName = process.env.ENS_WORKER_NAME || 'oracle.subledger.eth';
try {
  const endpoint = await publicClient.getEnsText({
    name: normalize(ensName),
    key: 'agent-endpoint[a2a]',
  });
  console.log(`[ENSv2] ${ensName} agent-endpoint[a2a] => ${endpoint || '(not set)'}`);
} catch (err) {
  console.error(`[ENSv2] Failed resolving ${ensName}:`, err instanceof Error ? err.message : err);
}

const bloxAddr = process.env.BLOXCHAIN_ACCOUNT_ADDRESS?.trim();
if (bloxAddr) {
  try {
    const ownable = new SecureOwnable(publicClient, undefined, bloxAddr, sepolia);
    const owner = await ownable.owner();
    const lockSec = await ownable.getTimeLockPeriodSec();
    console.log(`[Bloxchain] Account ${bloxAddr} | Owner: ${owner} | TimeLock: ${lockSec}s`);
  } catch (err) {
    console.error('[Bloxchain] Failed querying BasicAccount:', err instanceof Error ? err.message : err);
  }
}

const topicId = process.env.HEDERA_HCS_TOPIC_ID?.trim();
if (topicId) {
  try {
    const res = await fetch(`https://testnet.mirrornode.hedera.com/api/v1/topics/${topicId}`);
    console.log(`[Hedera HCS] Topic ${topicId} Mirror Node status: HTTP ${res.status}`);
  } catch (err) {
    console.error('[Hedera HCS] Mirror Node check failed:', err instanceof Error ? err.message : err);
  }
}

if (missingCount > 0) {
  console.log(`\n${missingCount} environment variable(s) still missing in .env.local.`);
  process.exitCode = 1;
}
