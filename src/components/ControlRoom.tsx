'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  Globe,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  TrendingUp,
} from 'lucide-react';

interface LedgerEntry {
  sequenceNumber: number;
  consensusTimestamp: string;
  payload: {
    jobId?: string;
    buyerAccount?: string;
    revenueHbar?: number;
    subcontractCostHbar?: number;
    llmCostHbar?: number;
    netProfitHbar?: number;
    marginPct?: number;
    ensResolvedName?: string;
    bloxchainTxHash?: string;
    buyerTxId?: string;
    workerTxId?: string;
    timestamp?: string;
  } | null;
  hashscanTopicUrl: string;
}

interface LedgerResponse {
  ok: boolean;
  topicId: string | null;
  hashscanTopicUrl: string | null;
  error?: string;
  balances?: {
    buyerAccountId: string | null;
    buyerBalanceHbar: string | null;
    primeAccountId: string | null;
    primeBalanceHbar: string | null;
  };
  aggregates?: {
    totalJobs: number;
    grossRevenueHbar: number;
    totalSubcontractCostHbar: number;
    totalLlmCostHbar: number;
    totalCostHbar: number;
    totalNetProfitHbar: number;
    marginPct: number;
  };
  entries?: LedgerEntry[];
}

interface EnsProfile {
  name: string;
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

interface GovernancePolicy {
  accountAddress: string;
  explorerUrl: string;
  signerAddress: string;
  owner: string;
  recovery: string;
  broadcasters: string[];
  timeLockPeriodSec: string;
  signerRoles: string[];
  supportedFunctions: string[];
  nativeTransferWhitelist: string[];
}

interface JobResult {
  ok: boolean;
  jobId?: string;
  error?: string;
  x402ChallengeStatus?: number;
  economics?: {
    revenueHbar: number;
    subcontractCostHbar: number;
    llmCostHbar: number;
    netProfitHbar: number;
    marginPct: number;
  };
  ensProfile?: EnsProfile;
  governance?: {
    allowed: boolean;
    txHash?: string;
    explorerUrl?: string;
    reason?: string;
  };
  payments?: {
    buyerToPrime: { transactionId: string; hashscanUrl: string };
    primeToWorker: { transactionId: string; hashscanUrl: string };
  };
  hcsReceipt?: {
    topicRef: string;
    hashscanTopicUrl: string;
    hashscanTxUrl: string;
  };
  synthesis?: {
    report: string;
    model: string;
    usedLiveLlm: boolean;
  };
}

interface RogueResult {
  ok: boolean;
  simulatedAmount?: string;
  rogueTarget?: string;
  blockedOnChain?: boolean;
  error?: string;
  attempt?: {
    allowed: boolean;
    errorName?: string;
    reason?: string;
    whitelistedTargets?: string[];
  };
}

export default function ControlRoom() {
  const [ledger, setLedger] = useState<LedgerResponse | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(true);

  const [ensName, setEnsName] = useState('subledger-agent.eth');
  const [ensProfile, setEnsProfile] = useState<EnsProfile | null>(null);
  const [ensError, setEnsError] = useState<string | null>(null);
  const [ensLoading, setEnsLoading] = useState(true);

  const [policy, setPolicy] = useState<GovernancePolicy | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const [jobQuery, setJobQuery] = useState(
    'Synthesize HBAR/ETH 24h volatility and DeFi TVL yield positioning'
  );
  const [runningJob, setRunningJob] = useState(false);
  const [jobResult, setJobResult] = useState<JobResult | null>(null);

  const [runningRogue, setRunningRogue] = useState(false);
  const [rogueResult, setRogueResult] = useState<RogueResult | null>(null);

  const loadLedger = useCallback(async () => {
    setLedgerLoading(true);
    try {
      const res = await fetch('/api/ledger', { cache: 'no-store' });
      const data = (await res.json()) as LedgerResponse;
      setLedger(data);
    } catch {
      setLedger({ ok: false, topicId: null, hashscanTopicUrl: null, error: 'Failed to load ledger' });
    } finally {
      setLedgerLoading(false);
    }
  }, []);

  const resolveEns = useCallback(async (targetName: string) => {
    setEnsLoading(true);
    setEnsError(null);
    try {
      const res = await fetch(`/api/ens/resolve?name=${encodeURIComponent(targetName)}`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        ok: boolean;
        profile?: EnsProfile;
        error?: string;
      };
      if (data.ok && data.profile) {
        setEnsProfile(data.profile);
      } else {
        setEnsProfile(null);
        setEnsError(data.error || 'ENSv2 resolution failed');
      }
    } catch {
      setEnsProfile(null);
      setEnsError('Network error resolving Sepolia ENSv2 name');
    } finally {
      setEnsLoading(false);
    }
  }, []);

  const loadGovernance = useCallback(async () => {
    try {
      const res = await fetch('/api/governance', { cache: 'no-store' });
      const data = (await res.json()) as {
        ok: boolean;
        policy?: GovernancePolicy;
        error?: string;
      };
      if (data.ok && data.policy) {
        setPolicy(data.policy);
        setPolicyError(null);
      } else {
        setPolicy(null);
        setPolicyError(data.error || 'Bloxchain account not configured');
      }
    } catch {
      setPolicyError('Failed to query Sepolia Bloxchain account');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function initDashboard() {
      const [ledgerRes, ensRes, govRes] = await Promise.allSettled([
        fetch('/api/ledger', { cache: 'no-store' }).then((r) => r.json() as Promise<LedgerResponse>),
        fetch(`/api/ens/resolve?name=${encodeURIComponent('subledger-agent.eth')}`, {
          cache: 'no-store',
        }).then((r) => r.json() as Promise<{ ok: boolean; profile?: EnsProfile; error?: string }>),
        fetch('/api/governance', { cache: 'no-store' }).then(
          (r) => r.json() as Promise<{ ok: boolean; policy?: GovernancePolicy; error?: string }>
        ),
      ]);

      if (cancelled) return;

      if (ledgerRes.status === 'fulfilled') {
        setLedger(ledgerRes.value);
      } else {
        setLedger({
          ok: false,
          topicId: null,
          hashscanTopicUrl: null,
          error: 'Failed to load ledger',
        });
      }
      setLedgerLoading(false);

      if (ensRes.status === 'fulfilled') {
        if (ensRes.value.ok && ensRes.value.profile) {
          setEnsProfile(ensRes.value.profile);
          setEnsError(null);
        } else {
          setEnsProfile(null);
          setEnsError(ensRes.value.error || 'ENSv2 resolution failed');
        }
      } else {
        setEnsProfile(null);
        setEnsError('Network error resolving Sepolia ENSv2 name');
      }
      setEnsLoading(false);

      if (govRes.status === 'fulfilled') {
        if (govRes.value.ok && govRes.value.policy) {
          setPolicy(govRes.value.policy);
          setPolicyError(null);
        } else {
          setPolicy(null);
          setPolicyError(govRes.value.error || 'Bloxchain account not configured');
        }
      } else {
        setPolicyError('Failed to query Sepolia Bloxchain account');
      }
    }

    void initDashboard();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleRunProfitableJob() {
    setRunningJob(true);
    setJobResult(null);
    try {
      const res = await fetch('/api/demo/run-job', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: jobQuery }),
      });
      const data = (await res.json()) as JobResult;
      setJobResult(data);
      await loadLedger();
    } catch {
      setJobResult({ ok: false, error: 'Request to /api/demo/run-job failed' });
    } finally {
      setRunningJob(false);
    }
  }

  async function handleSimulateRogue() {
    setRunningRogue(true);
    setRogueResult(null);
    try {
      const res = await fetch('/api/demo/test-rogue', { method: 'POST' });
      const data = (await res.json()) as RogueResult;
      setRogueResult(data);
    } catch {
      setRogueResult({ ok: false, error: 'Request to /api/demo/test-rogue failed' });
    } finally {
      setRunningRogue(false);
    }
  }

  const agg = ledger?.aggregates;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-slate-800/80 bg-slate-900/60 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <TrendingUp className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-white">SubLedger</h1>
                <p className="text-xs text-slate-400">
                  Self-Sustaining x402 Economy · ENSv2 Discovery · Bloxchain Guarded
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Hedera Testnet (x402 + HCS)
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-cyan-300">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
              Sepolia ENSv2
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-violet-300">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
              Sepolia Bloxchain
            </span>

            {ledger?.hashscanTopicUrl && (
              <a
                href={ledger.hashscanTopicUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-slate-200 hover:border-emerald-500/50 hover:text-emerald-300 transition"
              >
                HashScan Topic
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            )}
            {policy?.explorerUrl && (
              <a
                href={policy.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-slate-200 hover:border-violet-500/50 hover:text-violet-300 transition"
              >
                Sepolia Vault
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        {/* Panel 1: Self-Sustaining Unit Economics (Hedera) */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Coins className="h-5 w-5 text-emerald-400" />
              <h2 className="text-base font-semibold text-white">
                1. Self-Sustaining Unit Economics (Hedera Testnet + HCS)
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-400">
              {ledger?.balances?.buyerAccountId && (
                <span>
                  Buyer ({ledger.balances.buyerAccountId}):{' '}
                  <strong className="text-slate-200">
                    {ledger.balances.buyerBalanceHbar ?? '—'}
                  </strong>
                </span>
              )}
              {ledger?.balances?.primeAccountId && (
                <span>
                  Prime ({ledger.balances.primeAccountId}):{' '}
                  <strong className="text-slate-200">
                    {ledger.balances.primeBalanceHbar ?? '—'}
                  </strong>
                </span>
              )}
              <button
                onClick={() => void loadLedger()}
                disabled={ledgerLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${ledgerLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4">
              <div className="text-xs text-slate-400">Gross Revenue (Buyer → Prime)</div>
              <div className="mt-1 text-2xl font-semibold text-white">
                {agg ? `${agg.grossRevenueHbar.toFixed(2)} ℏ` : '0.00 ℏ'}
              </div>
              <div className="mt-1 text-xs text-slate-500">{agg?.totalJobs ?? 0} settled jobs</div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4">
              <div className="text-xs text-slate-400">Subcontract + LLM Cost</div>
              <div className="mt-1 text-2xl font-semibold text-amber-300">
                {agg ? `${agg.totalCostHbar.toFixed(4)} ℏ` : '0.0000 ℏ'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Oracle {agg?.totalSubcontractCostHbar.toFixed(2) ?? '0.00'} ℏ + LLM{' '}
                {agg?.totalLlmCostHbar.toFixed(4) ?? '0.0000'} ℏ
              </div>
            </div>

            <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-4">
              <div className="text-xs text-emerald-300">Net Autonomous Profit</div>
              <div className="mt-1 text-2xl font-semibold text-emerald-400">
                {agg ? `+${agg.totalNetProfitHbar.toFixed(4)} ℏ` : '+0.0000 ℏ'}
              </div>
              <div className="mt-1 text-xs text-emerald-300/80">
                Margin: {agg ? `${agg.marginPct}%` : '0%'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4">
              <div className="text-xs text-slate-400">Immutable HCS Topic</div>
              <div className="mt-1 truncate font-mono text-sm text-slate-200">
                {ledger?.topicId || 'Not configured'}
              </div>
              <div className="mt-2">
                {ledger?.hashscanTopicUrl ? (
                  <a
                    href={ledger.hashscanTopicUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:underline"
                  >
                    Verify Mirror Stream
                    <ArrowUpRight className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="text-xs text-slate-500">Set HEDERA_HCS_TOPIC_ID</span>
                )}
              </div>
            </div>
          </div>

          {ledger?.error && (
            <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              {ledger.error}
            </div>
          )}

          {/* HCS Audit Log Stream */}
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/80 text-slate-400">
                <tr>
                  <th className="px-3 py-2">Seq #</th>
                  <th className="px-3 py-2">Job ID</th>
                  <th className="px-3 py-2">ENS Worker</th>
                  <th className="px-3 py-2">Revenue</th>
                  <th className="px-3 py-2">Costs</th>
                  <th className="px-3 py-2">Net Profit</th>
                  <th className="px-3 py-2">Proofs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {ledger?.entries && ledger.entries.length > 0 ? (
                  ledger.entries.map((entry) => {
                    const p = entry.payload;
                    const cost =
                      (p?.subcontractCostHbar ?? 0) + (p?.llmCostHbar ?? 0);
                    return (
                      <tr key={entry.sequenceNumber} className="hover:bg-slate-800/30">
                        <td className="px-3 py-2 font-mono text-slate-300">
                          #{entry.sequenceNumber}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-200">
                          {p?.jobId ?? 'raw-msg'}
                        </td>
                        <td className="px-3 py-2 text-cyan-300">
                          {p?.ensResolvedName ?? '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-200">
                          {typeof p?.revenueHbar === 'number' ? `${p.revenueHbar.toFixed(2)} ℏ` : '—'}
                        </td>
                        <td className="px-3 py-2 text-amber-300">
                          {cost > 0 ? `${cost.toFixed(4)} ℏ` : '—'}
                        </td>
                        <td className="px-3 py-2 font-medium text-emerald-400">
                          {typeof p?.netProfitHbar === 'number'
                            ? `+${p.netProfitHbar.toFixed(4)} ℏ (${p.marginPct ?? 0}%)`
                            : '—'}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            {p?.buyerTxId && (
                              <a
                                href={`https://hashscan.io/testnet/transaction/${encodeURIComponent(p.buyerTxId)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-emerald-400 hover:underline"
                              >
                                BuyerTx
                              </a>
                            )}
                            {p?.bloxchainTxHash && (
                              <a
                                href={`https://sepolia.etherscan.io/tx/${p.bloxchainTxHash}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-violet-400 hover:underline"
                              >
                                BloxchainTx
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                      No HCS P&amp;L entries yet. Run a profitable job below to mint an immutable audit record.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Panels 2 & 3 */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Panel 2: ENSv2 Dynamic Discovery */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
            <div className="mb-4 flex items-center gap-2">
              <Globe className="h-5 w-5 text-cyan-400" />
              <h2 className="text-base font-semibold text-white">
                2. ENSv2 Dynamic Discovery (Ethereum Sepolia)
              </h2>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void resolveEns(ensName);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={ensName}
                onChange={(e) => setEnsName(e.target.value)}
                placeholder="subledger-agent.eth"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={ensLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/40 px-3.5 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50"
              >
                {ensLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Resolve Live
              </button>
            </form>

            {ensError && (
              <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <div className="font-medium">Sepolia ENSv2 Resolution Pending</div>
                <div className="mt-1 text-amber-200/80">{ensError}</div>
              </div>
            )}

            {ensProfile && (
              <div className="mt-4 space-y-2.5 text-xs">
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-slate-400">agent-endpoint[a2a] (ENSIP-26)</div>
                  <div className="mt-0.5 break-all font-mono text-cyan-300">
                    {ensProfile.a2aEndpoint}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-slate-400">agent-context (ENSIP-26)</div>
                  <div className="mt-0.5 text-slate-200">
                    {ensProfile.context || '—'}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                    <div className="text-slate-400">agent.price</div>
                    <div className="mt-0.5 font-mono text-emerald-300">
                      {ensProfile.priceHbar} HBAR
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                    <div className="text-slate-400">agent.recipient</div>
                    <div className="mt-0.5 truncate font-mono text-slate-200">
                      {ensProfile.recipientAccount || '—'}
                    </div>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-slate-400">payment-preference (ENSIP-31)</div>
                  <div className="mt-0.5 break-all font-mono text-slate-300">
                    {ensProfile.paymentPreference || '—'}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Panel 3: Bloxchain Governance Sandbox (ParticleCS) */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-violet-400" />
                <h2 className="text-base font-semibold text-white">
                  3. Bloxchain Governance Sandbox (ParticleCS · Sepolia)
                </h2>
              </div>
              <button
                onClick={() => void loadGovernance()}
                className="text-xs text-slate-400 hover:text-slate-200"
              >
                Sync Policy
              </button>
            </div>

            {policy ? (
              <div className="mb-4 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                  <div className="text-slate-400">BasicAccount</div>
                  <div className="mt-0.5 truncate font-mono text-violet-300">
                    {policy.accountAddress}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                  <div className="text-slate-400">TimeLock / Whitelisted Targets</div>
                  <div className="mt-0.5 font-mono text-slate-200">
                    {policy.timeLockPeriodSec}s · {policy.nativeTransferWhitelist.length} target(s)
                  </div>
                </div>
              </div>
            ) : (
              <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                {policyError || 'Configure BLOXCHAIN_ACCOUNT_ADDRESS & EVM_PRIVATE_KEY in .env.local'}
              </div>
            )}

            <div className="space-y-3">
              <label className="block text-xs text-slate-400">
                Market Intelligence Query (Buyer pays 0.50 ℏ)
                <input
                  type="text"
                  value={jobQuery}
                  onChange={(e) => setJobQuery(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  onClick={() => void handleRunProfitableJob()}
                  disabled={runningJob}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition"
                >
                  {runningJob ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Activity className="h-4 w-4" />
                  )}
                  Run Profitable Job (0.50 In → 0.15 Out)
                </button>

                <button
                  onClick={() => void handleSimulateRogue()}
                  disabled={runningRogue}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50 transition"
                >
                  {runningRogue ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldAlert className="h-4 w-4" />
                  )}
                  Simulate Rogue Payout (1.00 Blocked)
                </button>
              </div>
            </div>

            {/* Rogue Revert Proof Card */}
            {rogueResult && (
              <div
                className={`mt-4 rounded-lg border p-3.5 text-xs ${
                  rogueResult.blockedOnChain
                    ? 'border-rose-500/40 bg-rose-950/25 text-rose-100'
                    : 'border-amber-500/40 bg-amber-950/25 text-amber-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-rose-300">
                    <AlertTriangle className="h-4 w-4" />
                    {rogueResult.blockedOnChain
                      ? 'REJECTED ON-CHAIN BY BLOXCHAIN GUARDCONTROLLER'
                      : 'Rogue Simulation Output'}
                  </span>
                  {rogueResult.attempt?.errorName && (
                    <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-[11px] text-rose-200">
                      {rogueResult.attempt.errorName}
                    </span>
                  )}
                </div>
                <div className="mt-2 font-mono text-[11px] text-slate-300">
                  Target: {rogueResult.rogueTarget || '—'} · Value: {rogueResult.simulatedAmount || '1.00'}
                </div>
                <div className="mt-1.5 break-words text-rose-200/90">
                  {rogueResult.attempt?.reason || rogueResult.error}
                </div>
              </div>
            )}

            {/* Profitable Job Execution Trace */}
            {jobResult && (
              <div
                className={`mt-4 rounded-lg border p-3.5 text-xs ${
                  jobResult.ok
                    ? 'border-emerald-500/40 bg-emerald-950/20'
                    : 'border-rose-500/40 bg-rose-950/20'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                    {jobResult.ok ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-rose-400" />
                    )}
                    {jobResult.ok ? `Job Settled (${jobResult.jobId})` : 'Job Failed'}
                  </span>
                  {jobResult.economics && (
                    <span className="font-mono text-emerald-300">
                      +{jobResult.economics.netProfitHbar} ℏ ({jobResult.economics.marginPct}%)
                    </span>
                  )}
                </div>

                {jobResult.error && (
                  <p className="mt-2 text-rose-200">{jobResult.error}</p>
                )}

                {jobResult.ok && (
                  <div className="mt-3 space-y-2">
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      {jobResult.payments?.buyerToPrime && (
                        <a
                          href={jobResult.payments.buyerToPrime.hashscanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300 hover:underline"
                        >
                          Buyer 0.50 ℏ Tx ↗
                        </a>
                      )}
                      {jobResult.governance?.explorerUrl && (
                        <a
                          href={jobResult.governance.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-violet-300 hover:underline"
                        >
                          Bloxchain Guard Tx ↗
                        </a>
                      )}
                      {jobResult.payments?.primeToWorker && (
                        <a
                          href={jobResult.payments.primeToWorker.hashscanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-cyan-300 hover:underline"
                        >
                          Worker 0.15 ℏ Tx ↗
                        </a>
                      )}
                      {jobResult.hcsReceipt && (
                        <a
                          href={jobResult.hcsReceipt.hashscanTxUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded border border-slate-600 bg-slate-800 px-2 py-0.5 text-slate-200 hover:underline"
                        >
                          HCS Log ({jobResult.hcsReceipt.topicRef}) ↗
                        </a>
                      )}
                    </div>

                    {jobResult.synthesis && (
                      <div className="rounded border border-slate-800 bg-slate-950/80 p-3">
                        <div className="mb-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                          <Terminal className="h-3.5 w-3.5" />
                          Synthesized Report ({jobResult.synthesis.model})
                        </div>
                        <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-200">
                          {jobResult.synthesis.report}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
