import { createPublicClient, http } from 'viem';
import { sepolia } from 'viem/chains';
import { normalize } from 'viem/ens';

const DEFAULT_SEPOLIA_RPC = 'https://ethereum-sepolia-rpc.publicnode.com';

function getSepoliaRpcUrl(): string {
  const rpcUrl = process.env.SEPOLIA_RPC_URL?.trim() || DEFAULT_SEPOLIA_RPC;
  if (rpcUrl.toLowerCase().includes('mainnet')) {
    throw new Error('Testnet-only policy violation: SEPOLIA_RPC_URL cannot target mainnet');
  }
  return rpcUrl;
}

function getSepoliaPublicClient() {
  return createPublicClient({
    chain: sepolia,
    transport: http(getSepoliaRpcUrl()),
  });
}

export interface AgentEnsProfile {
  name: string;
  network: 'sepolia';
  resolvedAt: string;
  rpcUrl: string;
  context: string | null;
  a2aEndpoint: string;
  webEndpoint: string | null;
  registration: string | null;
  priceHbar: string;
  recipientAccount: string | null;
  paymentPreference: string | null;
}

/**
 * Dynamically resolves an agent's ENSIP-26 / ENSIP-25 / ENSIP-31 profile from Ethereum Sepolia.
 * Throws if `agent-endpoint[a2a]` is missing so zero hardcoded URLs are ever used in runtime calls.
 */
export async function resolveAgentProfile(ensName?: string): Promise<AgentEnsProfile> {
  const targetName = ensName || process.env.ENS_WORKER_NAME || 'oracle.subledger.eth';
  const normalized = normalize(targetName);
  const rpcUrl = getSepoliaRpcUrl();
  const sepoliaClient = getSepoliaPublicClient();

  const [
    context,
    a2aEndpoint,
    webEndpoint,
    registration,
    price,
    recipient,
    paymentPreference,
  ] = await Promise.all([
    sepoliaClient.getEnsText({ name: normalized, key: 'agent-context' }),
    sepoliaClient.getEnsText({ name: normalized, key: 'agent-endpoint[a2a]' }),
    sepoliaClient.getEnsText({ name: normalized, key: 'agent-endpoint[web]' }),
    sepoliaClient.getEnsText({ name: normalized, key: 'agent-registration' }),
    sepoliaClient.getEnsText({ name: normalized, key: 'agent.price' }),
    sepoliaClient.getEnsText({ name: normalized, key: 'agent.recipient' }),
    sepoliaClient.getEnsText({ name: normalized, key: 'payment-preference' }),
  ]);

  if (!a2aEndpoint) {
    throw new Error(
      `ENSv2 resolution failed: missing "agent-endpoint[a2a]" text record on Sepolia for "${normalized}"`
    );
  }

  return {
    name: normalized,
    network: 'sepolia',
    resolvedAt: new Date().toISOString(),
    rpcUrl,
    context,
    a2aEndpoint,
    webEndpoint,
    registration,
    priceHbar: price || '0.15',
    recipientAccount: recipient,
    paymentPreference,
  };
}
