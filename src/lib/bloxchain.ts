import {
  ALL_ERROR_ABI,
  explainError,
  GuardController,
  RuntimeRBAC,
  SecureOwnable,
} from '@bloxchain/sdk';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  type Hex,
  http,
  isAddress,
  parseAbiParameters,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';

const DEFAULT_SEPOLIA_RPC = 'https://ethereum-sepolia-rpc.publicnode.com';

const ERC20_TRANSFER_SELECTOR = '0xa9059cbb' as Hex;
const ERC20_TRANSFER_OPERATION_TYPE =
  '0xe24d44a191ef8d85246f55e6af92a50eac5a8eebeb30d6037150b06f93bb12e5' as Hex;

export function getSepoliaTxUrl(txHash: string): string {
  return `https://sepolia.etherscan.io/tx/${txHash}`;
}

export function getSepoliaAddressUrl(address: string): string {
  return `https://sepolia.etherscan.io/address/${address}`;
}

function getBloxchainContext() {
  const rpcUrl = process.env.SEPOLIA_RPC_URL?.trim() || DEFAULT_SEPOLIA_RPC;
  if (rpcUrl.toLowerCase().includes('mainnet')) {
    throw new Error('Testnet-only policy violation: SEPOLIA_RPC_URL cannot target mainnet');
  }
  const rawPrivateKey = process.env.EVM_PRIVATE_KEY?.trim();
  const rawAccountAddress = process.env.BLOXCHAIN_ACCOUNT_ADDRESS?.trim();

  if (!rawPrivateKey) {
    throw new Error('Missing required environment variable: EVM_PRIVATE_KEY');
  }
  if (!rawAccountAddress || !isAddress(rawAccountAddress)) {
    throw new Error('Missing or invalid environment variable: BLOXCHAIN_ACCOUNT_ADDRESS');
  }

  const normalizedKey = (rawPrivateKey.startsWith('0x')
    ? rawPrivateKey
    : `0x${rawPrivateKey}`) as Hex;
  const signer = privateKeyToAccount(normalizedKey);
  const accountAddress = rawAccountAddress as Address;

  const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });
  const walletClient = createWalletClient({
    account: signer,
    chain: sepolia,
    transport: http(rpcUrl),
  });

  const guardController = new GuardController(
    publicClient,
    walletClient,
    accountAddress,
    sepolia,
    signer.address
  );
  const runtimeRBAC = new RuntimeRBAC(
    publicClient,
    walletClient,
    accountAddress,
    sepolia,
    signer.address
  );
  const secureOwnable = new SecureOwnable(
    publicClient,
    walletClient,
    accountAddress,
    sepolia,
    signer.address
  );

  return {
    rpcUrl,
    signer,
    accountAddress,
    publicClient,
    walletClient,
    guardController,
    runtimeRBAC,
    secureOwnable,
  };
}

export interface GovernancePolicySnapshot {
  network: 'sepolia';
  accountAddress: Address;
  explorerUrl: string;
  signerAddress: Address;
  owner: Address;
  recovery: Address;
  broadcasters: Address[];
  timeLockPeriodSec: string;
  signerRoles: Hex[];
  supportedFunctions: Hex[];
  nativeTransferWhitelist: Address[];
}

export async function inspectGovernancePolicy(): Promise<GovernancePolicySnapshot> {
  const { signer, accountAddress, guardController, runtimeRBAC, secureOwnable } =
    getBloxchainContext();

  const [
    owner,
    recovery,
    broadcasters,
    timeLockPeriodSec,
    signerRoles,
    supportedFunctions,
    nativeTransferWhitelist,
  ] = await Promise.all([
    secureOwnable.owner(),
    secureOwnable.getRecovery(),
    secureOwnable.getBroadcasters(),
    secureOwnable.getTimeLockPeriodSec(),
    runtimeRBAC.getWalletRoles(signer.address).catch(() => [] as Hex[]),
    guardController.getSupportedFunctions().catch(() => [] as Hex[]),
    guardController
      .getFunctionWhitelistTargets(ERC20_TRANSFER_SELECTOR)
      .catch(() => [] as Address[]),
  ]);

  return {
    network: 'sepolia',
    accountAddress,
    explorerUrl: getSepoliaAddressUrl(accountAddress),
    signerAddress: signer.address,
    owner,
    recovery,
    broadcasters,
    timeLockPeriodSec: timeLockPeriodSec.toString(),
    signerRoles,
    supportedFunctions,
    nativeTransferWhitelist,
  };
}

export interface GovernedExecutionResult {
  allowed: boolean;
  network: 'sepolia';
  accountAddress: Address;
  target: Address;
  functionSelector: Hex;
  txHash?: Hex;
  explorerUrl?: string;
  reason?: string;
  errorName?: string;
  whitelistedTargets: Address[];
  activeRoles: Hex[];
}

/**
 * Verifies policy state and executes a governed call through Bloxchain's GuardController on Sepolia.
 * Unauthorized targets or unwhitelisted selectors revert on-chain and return `{ allowed: false, ... }`.
 */
export async function executeGovernedSubcontract(params: {
  target: Address;
  subcontractAmountUnits?: bigint;
  valueWei?: bigint;
  functionSelector?: Hex;
  encodedParams?: Hex;
  operationType?: Hex;
  gasLimit?: bigint;
}): Promise<GovernedExecutionResult> {
  const { signer, accountAddress, guardController, runtimeRBAC } = getBloxchainContext();

  const functionSelector = params.functionSelector || ERC20_TRANSFER_SELECTOR;
  const encodedParams =
    params.encodedParams ||
    encodeAbiParameters(parseAbiParameters('address, uint256'), [
      params.target,
      params.subcontractAmountUnits ?? 150_000n,
    ]);
  const valueWei = params.valueWei ?? 0n;
  const operationType = params.operationType || ERC20_TRANSFER_OPERATION_TYPE;
  const gasLimit = params.gasLimit ?? 300_000n;

  const [whitelistedTargets, activeRoles] = await Promise.all([
    guardController
      .getFunctionWhitelistTargets(functionSelector)
      .catch(() => [] as Address[]),
    runtimeRBAC.getWalletRoles(signer.address).catch(() => [] as Hex[]),
  ]);

  try {
    const txResult = await guardController.executeWithTimeLock(
      params.target,
      valueWei,
      functionSelector,
      encodedParams,
      gasLimit,
      operationType,
      { from: signer.address, gas: 2_500_000n }
    );

    const receipt = await guardController.waitForTransactionAndAssertInner(txResult, {
      abi: ALL_ERROR_ABI,
    });

    return {
      allowed: true,
      network: 'sepolia',
      accountAddress,
      target: params.target,
      functionSelector,
      txHash: receipt.transactionHash,
      explorerUrl: getSepoliaTxUrl(receipt.transactionHash),
      whitelistedTargets,
      activeRoles,
    };
  } catch (err: unknown) {
    const explained = explainError(err, { abi: ALL_ERROR_ABI });
    return {
      allowed: false,
      network: 'sepolia',
      accountAddress,
      target: params.target,
      functionSelector,
      errorName: explained.errorName,
      reason: explained.message || 'Blocked by Bloxchain GuardController on-chain policy',
      whitelistedTargets,
      activeRoles,
    };
  }
}
