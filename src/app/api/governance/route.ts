import { connection, NextResponse } from 'next/server';
import { inspectGovernancePolicy } from '@/lib/bloxchain';

export async function GET() {
  await connection();
  try {
    const policy = await inspectGovernancePolicy();
    return NextResponse.json({ ok: true, policy });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to inspect Bloxchain governance policy',
      },
      { status: 422 }
    );
  }
}
