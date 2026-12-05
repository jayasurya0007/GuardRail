import fs from 'node:fs';
import { createPublicClient, createWalletClient, http, isAddress } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import {
  ABIS,
  ALL_ERROR_ABI,
  encodeAddFunctionToRole,
  encodeAddTargetToWhitelist,
  explainError,
  GUARD_CONTROLLER_FUNCTION_SELECTORS,
  GUARD_CONTROLLER_OPERATION_TYPES,
  GuardConfigActionType,
  guardConfigBatchExecutionParams,
  GuardController,
  metaTxDeadlineFor,
  MetaTransactionSigner,
  RoleConfigActionType,
  roleConfigBatchExecutionParams,
  RUNTIME_RBAC_FUNCTION_SELECTORS,
  RUNTIME_RBAC_OPERATION_TYPES,
  RuntimeRBAC,
  TxAction,
} from '@bloxchain/sdk';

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
const accountAddress = process.env.BLOXCHAIN_ACCOUNT_ADDRESS?.trim();

if (!rawKey || rawKey === '0x...' || !accountAddress || !isAddress(accountAddress)) {
  console.error('Missing EVM_PRIVATE_KEY or valid BLOXCHAIN_ACCOUNT_ADDRESS in .env.local');
  process.exit(1);
}

const normalizedKey = rawKey.startsWith('0x') ? rawKey : `0x${rawKey}`;
const signer = privateKeyToAccount(normalizedKey);

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

const envTarget = process.env.BLOXCHAIN_APPROVED_TARGET?.trim();
const targetToWhitelist =
  getArg('--target') ||
  (envTarget && envTarget !== '0x...' && isAddress(envTarget) ? envTarget : signer.address);

if (!isAddress(targetToWhitelist)) {
  console.error(`Invalid target address: ${targetToWhitelist}`);
  process.exit(1);
}

const GUARD_DEFS = '0x8e8f6c8a11161214fdf04c702981bcd8b78f2fe0';
const RBAC_DEFS = '0x55ff61c065025e4a521532f1366981805230f988';
const ERC20_TRANSFER_SELECTOR = '0xa9059cbb';

const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account: signer, chain: sepolia, transport: http(rpcUrl) });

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
const metaTxSigner = new MetaTransactionSigner(publicClient, walletClient, accountAddress, sepolia);

const existingWhitelist = await guardController.getFunctionWhitelistTargets(ERC20_TRANSFER_SELECTOR);
const roles = await runtimeRBAC.getWalletRoles(signer.address);
const ownerRoleHash = roles[0];

if (!ownerRoleHash) {
  console.error('Signer holds no roles on BasicAccount');
  process.exit(1);
}

const existingPerms = await runtimeRBAC.getActiveRolePermissions(ownerRoleHash);
const hasTransferPerm = existingPerms.some(
  (p) => p.functionSelector.toLowerCase() === ERC20_TRANSFER_SELECTOR
);

console.log(`BasicAccount: ${accountAddress}`);
console.log(`Selector:     ${ERC20_TRANSFER_SELECTOR} (ERC20 transfer(address,uint256))`);
console.log(`Target:       ${targetToWhitelist}`);
console.log(`Whitelisted:  ${existingWhitelist.join(', ') || '(none)'}`);
console.log(`Role grant:   ${hasTransferPerm ? 'already granted' : 'needs ADD_FUNCTION_TO_ROLE'}`);

const guardBatchParams = guardConfigBatchExecutionParams(publicClient, GUARD_DEFS, [
  {
    actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
    data: encodeAddTargetToWhitelist(publicClient, GUARD_DEFS, ERC20_TRANSFER_SELECTOR, targetToWhitelist),
  },
]);

const roleBatchParams = roleConfigBatchExecutionParams(publicClient, RBAC_DEFS, [
  {
    actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
    data: encodeAddFunctionToRole(publicClient, RBAC_DEFS, ownerRoleHash, {
      functionSelector: ERC20_TRANSFER_SELECTOR,
      grantedActionsBitmap: 1, // TxAction.EXECUTE_TIME_DELAY_REQUEST
      handlerForSelectors: [ERC20_TRANSFER_SELECTOR],
    }),
  },
]);

if (process.argv.includes('--dry-run')) {
  await publicClient.simulateContract({
    account: accountAddress,
    address: accountAddress,
    abi: ABIS.BasicAccount,
    functionName: 'executeGuardConfigBatch',
    args: [
      [
        {
          actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
          data: encodeAddTargetToWhitelist(publicClient, GUARD_DEFS, ERC20_TRANSFER_SELECTOR, targetToWhitelist),
        },
      ],
    ],
  });
  await publicClient.simulateContract({
    account: accountAddress,
    address: accountAddress,
    abi: ABIS.BasicAccount,
    functionName: 'executeRoleConfigBatch',
    args: [
      [
        {
          actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
          data: encodeAddFunctionToRole(publicClient, RBAC_DEFS, ownerRoleHash, {
            functionSelector: ERC20_TRANSFER_SELECTOR,
            grantedActionsBitmap: 1,
            handlerForSelectors: [ERC20_TRANSFER_SELECTOR],
          }),
        },
      ],
    ],
  });
  console.log('Dry-run simulations for GuardConfigBatch and RoleConfigBatch both SUCCEEDED!');
  process.exit(0);
}

const gasPrice = await publicClient.getGasPrice();
const maxGasPrice = gasPrice * 3n > 50_000_000_000n ? gasPrice * 3n : 50_000_000_000n;

try {
  if (!existingWhitelist.some((a) => a.toLowerCase() === targetToWhitelist.toLowerCase())) {
    const deadline = await metaTxDeadlineFor(publicClient, 600n);
    const metaTxParams = await guardController.createMetaTxParams(
      accountAddress,
      GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_META_SELECTOR,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
      deadline,
      maxGasPrice,
      signer.address
    );
    const unsigned = await metaTxSigner.createUnsignedMetaTransactionForNew(
      {
        requester: signer.address,
        target: accountAddress,
        value: 0n,
        gasLimit: 3_000_000n,
        operationType: GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH,
        executionSelector: GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR,
        executionParams: guardBatchParams,
      },
      metaTxParams
    );
    const signed = await metaTxSigner.signMetaTransaction(unsigned, signer.address, normalizedKey);
    const txResult = await guardController.guardConfigBatchRequestAndApprove(signed, {
      from: signer.address,
      gas: 5_000_000n,
    });
    console.log(`GuardConfig Tx: https://sepolia.etherscan.io/tx/${txResult.hash}`);
    await guardController.waitForTransactionAndAssertInner(txResult, { abi: ALL_ERROR_ABI });
    console.log('GuardController whitelist updated!');
  }

  if (!hasTransferPerm) {
    const deadline = await metaTxDeadlineFor(publicClient, 600n);
    const metaTxParams = await runtimeRBAC.createMetaTxParams(
      accountAddress,
      RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_META_SELECTOR,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
      deadline,
      maxGasPrice,
      signer.address
    );
    const unsigned = await metaTxSigner.createUnsignedMetaTransactionForNew(
      {
        requester: signer.address,
        target: accountAddress,
        value: 0n,
        gasLimit: 3_000_000n,
        operationType: RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH,
        executionSelector: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
        executionParams: roleBatchParams,
      },
      metaTxParams
    );
    const signed = await metaTxSigner.signMetaTransaction(unsigned, signer.address, normalizedKey);
    const txResult = await runtimeRBAC.roleConfigBatchRequestAndApprove(signed, {
      from: signer.address,
      gas: 5_000_000n,
    });
    console.log(`RoleConfig Tx:  https://sepolia.etherscan.io/tx/${txResult.hash}`);
    await runtimeRBAC.waitForTransactionAndAssertInner(txResult, { abi: ALL_ERROR_ABI });
    console.log('RuntimeRBAC permission granted!');
  }

  if (process.argv.includes('--write') && fs.existsSync('.env.local')) {
    let envText = fs.readFileSync('.env.local', 'utf-8');
    const r = /^BLOXCHAIN_APPROVED_TARGET=.*$/m;
    envText = r.test(envText)
      ? envText.replace(r, `BLOXCHAIN_APPROVED_TARGET=${targetToWhitelist}`)
      : `${envText}\nBLOXCHAIN_APPROVED_TARGET=${targetToWhitelist}`;
    fs.writeFileSync('.env.local', envText, 'utf-8');
    console.log(`Updated BLOXCHAIN_APPROVED_TARGET=${targetToWhitelist} in .env.local`);
  }
} catch (err) {
  const explained = explainError(err, { abi: ALL_ERROR_ABI });
  console.error('Configuration failed:', explained.errorName, explained.message);
  process.exit(1);
}
