import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  formatEther,
  http,
  namehash,
  parseAbi,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';

if (fs.existsSync('.env.local')) {
  process.loadEnvFile('.env.local');
}

const DEFAULT_RPC = 'https://ethereum-sepolia-rpc.publicnode.com';
const rpcUrl = process.env.SEPOLIA_RPC_URL?.trim() || DEFAULT_RPC;
if (rpcUrl.toLowerCase().includes('mainnet')) {
  console.error(`Testnet-only policy violation: SEPOLIA_RPC_URL cannot target mainnet (${rpcUrl})`);
  process.exit(1);
}

const rawKey = process.env.EVM_PRIVATE_KEY?.trim();
if (!rawKey || rawKey === '0x...') {
  console.error('Missing EVM_PRIVATE_KEY in .env.local');
  process.exit(1);
}

const normalizedKey = rawKey.startsWith('0x') ? rawKey : `0x${rawKey}`;
const signer = privateKeyToAccount(normalizedKey);

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

const label = getArg('--label') || 'subledger-hq';
const sublabel = getArg('--sublabel') || 'oracle';
const rootName = `${label}.eth`;
const workerName = `${sublabel}.${rootName}`;
const endpointA2A = getArg('--endpoint') || 'http://localhost:3000/api/worker/oracle';
const endpointWeb = getArg('--web') || 'http://localhost:3000';
const workerHederaId = process.env.WORKER_HEDERA_ACCOUNT_ID?.trim() || '0.0.11759173';

const ETH_REGISTRAR_CONTROLLER = '0xFED6a969AaA60E4961FCD3EBF1A2e8913ac65B72';
const PUBLIC_RESOLVER = '0x8948458626811dd0c23EB25Cc74291247077cC51';
const NAME_WRAPPER = '0x0635513f179D50A207757E05759CbD106d7dFcE8';
const DURATION = 31536000n; // 1 year

const controllerAbi = parseAbi([
  'function available(string name) view returns (bool)',
  'function rentPrice(string name, uint256 duration) view returns (uint256 base, uint256 premium)',
  'function minCommitmentAge() view returns (uint256)',
  'function makeCommitment(string name, address owner, uint256 duration, bytes32 secret, address resolver, bytes[] data, bool reverseRecord, uint16 ownerControlledFuses) pure returns (bytes32)',
  'function commit(bytes32 commitment)',
  'function register(string name, address owner, uint256 duration, bytes32 secret, address resolver, bytes[] data, bool reverseRecord, uint16 ownerControlledFuses) payable',
]);

const resolverAbi = parseAbi([
  'function setAddr(bytes32 node, address a) external',
  'function setText(bytes32 node, string key, string value) external',
  'function multicall(bytes[] data) external returns (bytes[] results)',
]);

const nameWrapperAbi = parseAbi([
  'function ownerOf(uint256 id) view returns (address)',
  'function setSubnodeRecord(bytes32 parentNode, string label, address owner, address resolver, uint64 ttl, uint32 fuses, uint64 expiry) external returns (bytes32)',
]);

const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account: signer, chain: sepolia, transport: http(rpcUrl) });

const records = [
  ['agent-context', 'Testnet Volatility & DeFi Liquidity Oracle Agent. Price: 0.15 Testnet HBAR per call. Governed by Bloxchain on Sepolia.'],
  ['agent-endpoint[a2a]', endpointA2A],
  ['agent-endpoint[web]', endpointWeb],
  ['agent.price', '0.15'],
  ['agent.recipient', workerHederaId],
  ['payment-preference', `eip155:11155111:${signer.address}`],
];

const bal = await publicClient.getBalance({ address: signer.address });
console.log(`Signer:   ${signer.address}`);
console.log(`Balance:  ${formatEther(bal)} Sepolia ETH`);
console.log(`Root ENS: ${rootName}`);
console.log(`Worker:   ${workerName}`);

const rootNode = namehash(rootName);
const workerNode = namehash(workerName);

if (!process.argv.includes('--update-only')) {
  const isAvailable = await publicClient.readContract({
    address: ETH_REGISTRAR_CONTROLLER,
    abi: controllerAbi,
    functionName: 'available',
    args: [label],
  });

  if (isAvailable) {
    const [base, premium] = await publicClient.readContract({
      address: ETH_REGISTRAR_CONTROLLER,
      abi: controllerAbi,
      functionName: 'rentPrice',
      args: [label, DURATION],
    });
    const priceWei = base + premium;
    const valueWithBuffer = (priceWei * 110n) / 100n;
    console.log(`Registering ${rootName} on Sepolia (~${formatEther(priceWei)} Sepolia ETH)...`);

    const secret = `0x${crypto.randomBytes(32).toString('hex')}`;
    const rootInitData = [];

    const commitment = await publicClient.readContract({
      address: ETH_REGISTRAR_CONTROLLER,
      abi: controllerAbi,
      functionName: 'makeCommitment',
      args: [label, signer.address, DURATION, secret, PUBLIC_RESOLVER, rootInitData, false, 0],
    });

    const commitHash = await walletClient.writeContract({
      address: ETH_REGISTRAR_CONTROLLER,
      abi: controllerAbi,
      functionName: 'commit',
      args: [commitment],
    });
    console.log(`Commit Tx: https://sepolia.etherscan.io/tx/${commitHash}`);
    await publicClient.waitForTransactionReceipt({ hash: commitHash });

    const minAge = await publicClient.readContract({
      address: ETH_REGISTRAR_CONTROLLER,
      abi: controllerAbi,
      functionName: 'minCommitmentAge',
    });
    const waitMs = Number(minAge + 5n) * 1000;
    console.log(`Waiting ${waitMs / 1000}s for ENS commitment age...`);
    await new Promise((r) => setTimeout(r, waitMs));

    const regHash = await walletClient.writeContract({
      address: ETH_REGISTRAR_CONTROLLER,
      abi: controllerAbi,
      functionName: 'register',
      args: [label, signer.address, DURATION, secret, PUBLIC_RESOLVER, rootInitData, false, 0],
      value: valueWithBuffer,
    });
    console.log(`Register Tx: https://sepolia.etherscan.io/tx/${regHash}`);
    await publicClient.waitForTransactionReceipt({ hash: regHash });
    console.log(`${rootName} registered on Sepolia!`);
  } else {
    console.log(`${rootName} is already registered; checking subname ${workerName}...`);
  }

  const workerOwner = await publicClient.readContract({
    address: NAME_WRAPPER,
    abi: nameWrapperAbi,
    functionName: 'ownerOf',
    args: [BigInt(workerNode)],
  });

  if (workerOwner === '0x0000000000000000000000000000000000000000') {
    const expiry = BigInt(Math.floor(Date.now() / 1000) + 31536000);
    const subHash = await walletClient.writeContract({
      address: NAME_WRAPPER,
      abi: nameWrapperAbi,
      functionName: 'setSubnodeRecord',
      args: [rootNode, sublabel, signer.address, PUBLIC_RESOLVER, 0n, 0, expiry],
    });
    console.log(`Subname Tx: https://sepolia.etherscan.io/tx/${subHash}`);
    await publicClient.waitForTransactionReceipt({ hash: subHash });
  }
}

const calls = [
  encodeFunctionData({
    abi: resolverAbi,
    functionName: 'setAddr',
    args: [workerNode, signer.address],
  }),
  ...records.map(([k, v]) =>
    encodeFunctionData({
      abi: resolverAbi,
      functionName: 'setText',
      args: [workerNode, k, v],
    })
  ),
];

const setTextHash = await walletClient.writeContract({
  address: PUBLIC_RESOLVER,
  abi: resolverAbi,
  functionName: 'multicall',
  args: [calls],
});
console.log(`Text Records Tx: https://sepolia.etherscan.io/tx/${setTextHash}`);
await publicClient.waitForTransactionReceipt({ hash: setTextHash });

if (fs.existsSync('.env.local')) {
  let envText = fs.readFileSync('.env.local', 'utf-8');
  const updates = {
    ENS_WORKER_NAME: workerName,
    ENS_PRIME_NAME: rootName,
  };
  for (const [k, v] of Object.entries(updates)) {
    const r = new RegExp(`^${k}=.*$`, 'm');
    envText = r.test(envText) ? envText.replace(r, `${k}=${v}`) : `${envText}\n${k}=${v}`;
  }
  fs.writeFileSync('.env.local', envText, 'utf-8');
  console.log(`Updated ENS_WORKER_NAME=${workerName} in .env.local`);
}

console.log(`\nENSv2 Sepolia setup complete for ${workerName}!`);
