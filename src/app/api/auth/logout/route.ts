import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { CRO_SESSION_COOKIE } from '@/lib/ted/constants';

// Clears CRO's own session (the sole authority for access) and, best-effort, the Supabase session
// riding alongside it for RLS-scoped pages. Cannot reach into TED to invalidate that session too —
// TED's logout is documented as client-side-only, so no app can force that from the outside.
// Callers should send the user to TED's own login page next.
export async function POST() {
  (await cookies()).delete(CRO_SESSION_COOKIE);
  const supabase = await createClient();
  await supabase.auth.signOut().catch(() => {});
  return NextResponse.json({ ok: true });
}
