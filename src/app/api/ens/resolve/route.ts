import { NextResponse } from 'next/server';
import { resolveAgentProfile } from '@/lib/ens';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const name = searchParams.get('name')?.trim() || process.env.ENS_WORKER_NAME || 'oracle.subledger.eth';

  try {
    const profile = await resolveAgentProfile(name);
    return NextResponse.json({ ok: true, profile });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        name,
        error: err instanceof Error ? err.message : 'ENSv2 resolution failed',
      },
      { status: 422 }
    );
  }
}
