import { NextResponse } from 'next/server';
import { type Address } from 'viem';
import { executeGovernedSubcontract, inspectGovernancePolicy } from '@/lib/bloxchain';

const ROGUE_TARGET: Address = '0x000000000000000000000000000000000000dEaD';

export async function POST() {
  try {
    const policy = await inspectGovernancePolicy();

    // Attempt an unauthorized 1.00 / unwhitelisted target payout through Bloxchain GuardController
    const attempt = await executeGovernedSubcontract({
      target: ROGUE_TARGET,
      subcontractAmountUnits: 1_000_000n,
    });

    return NextResponse.json({
      ok: !attempt.allowed,
      simulatedAmount: '1.00',
      rogueTarget: ROGUE_TARGET,
      blockedOnChain: !attempt.allowed,
      policy,
      attempt,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Rogue payout simulation failed',
      },
      { status: 500 }
    );
  }
}
