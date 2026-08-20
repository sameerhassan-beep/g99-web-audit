import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getServiceSupabase } from '@/database/client';
import { verifyTedSsoTicket, TedTicketClaims } from '@/lib/ted/verifyTicket';
import { signCroSession } from '@/lib/ted/session';
import { CRO_SESSION_COOKIE } from '@/lib/ted/constants';

/**
 * Redeems a TED SSO ticket and issues CRO's own session cookie — the TED -> CRO login handoff.
 * TED is the identity provider for LOGIN only: once this exchange succeeds, CRO owns its session
 * independently (own secret, own expiry, own logout) — there is no ongoing link back to TED's
 * session state. TED logging out later has no effect on an already-issued cro_session, and this
 * route is never polled or re-invoked outside of a fresh login.
 *
 * TED's ticket, verified with our own crypto below, is the ONLY thing that gates access — mirrors
 * website-build-tool's verify-ticket-then-issue-own-credential pattern exactly. Supabase Auth is
 * used only as a best-effort side effect (existing dashboard pages read/write `audits`/`projects`
 * via RLS and need a live Supabase session for that) — its failure never blocks TED SSO itself.
 */
async function exchange(ticket: string | null) {
  const claims = verifyTedSsoTicket(ticket);
  if (!claims) {
    return { error: 'invalid_or_expired_ticket' as const };
  }

  (await cookies()).set(CRO_SESSION_COOKIE, await signCroSession(claims), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });

  await syncSupabaseSession(claims);

  return { error: null };
}

/**
 * Best-effort: mints/refreshes a real Supabase session for the matching user so existing
 * RLS-scoped dashboard pages keep working. Never throws — a Supabase Auth hiccup degrades those
 * pages, not TED SSO.
 */
async function syncSupabaseSession(claims: TedTicketClaims): Promise<void> {
  try {
    const admin = getServiceSupabase();
    // `generateLink` creates the auth.users row on first sign-in (options.data becomes its
    // user_metadata) and just mints a link for existing users — no separate find-or-create needed.
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: claims.email,
      options: { data: { name: claims.name, photo: claims.photo, source: 'ted' } },
    });
    if (error || !data?.properties?.hashed_token) {
      console.warn('[ted-exchange] Supabase session sync skipped:', error?.message);
      return;
    }

    const supabase = await createClient();
    const { error: verifyError } = await supabase.auth.verifyOtp({
      type: 'magiclink',
      token_hash: data.properties.hashed_token,
      email: claims.email,
    });
    if (verifyError) {
      console.warn('[ted-exchange] Supabase session sync failed:', verifyError.message);
    }
  } catch (err) {
    console.warn('[ted-exchange] Supabase session sync threw:', err);
  }
}

// TED redirects the browser here with ?ted_sso=<ticket> — on the initial "Continue with TED"
// login, and on the "already signed into TED" auto-reconfirm bounce from TED's own login page.
export async function GET(req: NextRequest) {
  const ticket = req.nextUrl.searchParams.get('ted_sso');
  const { error } = await exchange(ticket);
  if (error) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?error=${error}`;
    return NextResponse.redirect(url);
  }
  const url = req.nextUrl.clone();
  url.pathname = '/dashboard';
  url.search = '';
  return NextResponse.redirect(url);
}
