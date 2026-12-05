import fs from 'node:fs';
import { createPublicClient, createWalletClient, formatEther, http, zeroHash } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { ABIS, BasicFactory } from '@bloxchain/sdk';

if (fs.existsSync('.env.local')) {
  process.loadEnvFile('.env.local');
}

const DEFAULT_FACTORY = '0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8';
const DEFAULT_RPC = 'https://ethereum-sepolia-rpc.publicnode.com';

const rpcUrl = process.env.SEPOLIA_RPC_URL?.trim() || DEFAULT_RPC;
if (rpcUrl.toLowerCase().includes('mainnet')) {
  console.error(`Testnet-only policy violation: SEPOLIA_RPC_URL cannot target mainnet (${rpcUrl})`);
  process.exit(1);
}

const rawKey = process.env.EVM_PRIVATE_KEY?.trim();
if (!rawKey || rawKey === '0x...') {
  console.error(
    'Missing EVM_PRIVATE_KEY in .env.local.\n' +
      'Add your 0x066ae107Ef0FdF393DeF2f6f546865581482845B private key to EVM_PRIVATE_KEY in .env.local first.'
  );
  process.exit(1);
}

const normalizedKey = rawKey.startsWith('0x') ? rawKey : `0x${rawKey}`;
const signer = privateKeyToAccount(normalizedKey);

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

const factoryAddress = getArg('--factory') || DEFAULT_FACTORY;
const gasOverride = getArg('--gas');
const timeLockSec = BigInt(getArg('--timelock') || '86400'); // BasicAccount requires 1-90 days (86400s = 1 day)

const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account: signer, chain: sepolia, transport: http(rpcUrl) });
const factory = new BasicFactory(publicClient, walletClient, factoryAddress, sepolia);

const balance = await publicClient.getBalance({ address: signer.address });
console.log(`Signer:  ${signer.address}`);
console.log(`Balance: ${formatEther(balance)} Sepolia ETH`);
console.log(`Factory: ${factoryAddress}`);

// Find the next un-minted deterministic index starting from 0n
let index = 0n;
let predictedAddress = await factory.predictClone({
  deployer: signer.address,
  initialOwner: signer.address,
  index,
  salt: zeroHash,
});
while (await factory.isClone(predictedAddress)) {
  index += 1n;
  predictedAddress = await factory.predictClone({
    deployer: signer.address,
    initialOwner: signer.address,
    index,
    salt: zeroHash,
  });
}

console.log(`Next free index: ${index.toString()}`);
console.log(`Predicted BasicAccount: ${predictedAddress}`);

const args = [signer.address, signer.address, signer.address, timeLockSec, index, zeroHash];

const estimatedGas = await publicClient.estimateContractGas({
  account: signer.address,
  address: factoryAddress,
  abi: ABIS.BasicFactory,
  functionName: 'cloneBloxDeterministic',
  args,
});
console.log(`RPC estimateContractGas: ${estimatedGas.toString()}`);

// Note: Sepolia estimateContractGas is ~77.35M due to EIP-150 nested init overhead;
// cap slightly above the estimate (80M < Sepolia 200M block limit) unless --gas is explicitly passed.
const sendGasLimit = gasOverride ? BigInt(gasOverride) : estimatedGas + 2_500_000n;
console.log(`Using explicit capped gas limit: ${sendGasLimit.toString()}`);

await publicClient.simulateContract({
  account: signer.address,
  address: factoryAddress,
  abi: ABIS.BasicFactory,
  functionName: 'cloneBloxDeterministic',
  args,
  gas: sendGasLimit,
});

const txHash = await walletClient.writeContract({
  chain: sepolia,
  address: factoryAddress,
  abi: ABIS.BasicFactory,
  functionName: 'cloneBloxDeterministic',
  args,
  gas: sendGasLimit,
});

console.log(`Broadcasted Tx: https://sepolia.etherscan.io/tx/${txHash}`);
console.log('Waiting for Sepolia confirmation...');

const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
const clonedAddress = factory.cloneAddressFromReceipt(receipt) || predictedAddress;

console.log('\n=== Bloxchain BasicAccount Minted on Sepolia ===');
console.log(`Status:   ${receipt.status}`);
console.log(`Gas Used: ${receipt.gasUsed.toString()}`);
console.log(`BLOXCHAIN_ACCOUNT_ADDRESS=${clonedAddress}`);
console.log(`Account Explorer: https://sepolia.etherscan.io/address/${clonedAddress}`);

if (process.argv.includes('--write') && fs.existsSync('.env.local')) {
  let envText = fs.readFileSync('.env.local', 'utf-8');
  const lineRegex = /^BLOXCHAIN_ACCOUNT_ADDRESS=.*$/m;
  if (lineRegex.test(envText)) {
    envText = envText.replace(lineRegex, `BLOXCHAIN_ACCOUNT_ADDRESS=${clonedAddress}`);
  } else {
    envText += `\nBLOXCHAIN_ACCOUNT_ADDRESS=${clonedAddress}`;
  }
  fs.writeFileSync('.env.local', envText, 'utf-8');
  console.log('Updated BLOXCHAIN_ACCOUNT_ADDRESS in .env.local automatically.');
}
