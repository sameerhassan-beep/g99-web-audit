import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { CRO_SESSION_COOKIE } from '@/lib/ted/constants'
import { verifyCroSession } from '@/lib/ted/session'

// Routes gated by CRO's own auth (protected pages get redirected, protected APIs get a 401 JSON).
// /api/webhooks/stripe is deliberately excluded — it authenticates via Stripe's own signature, not
// a user session.
function isProtectedApi(pathname: string) {
  return pathname.startsWith('/api/audit')
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder_key',
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Best-effort only: this refreshes Supabase's own session cookies (existing RLS-scoped dashboard
  // pages need a live one), but its result never decides whether a request is let into CRO — TED,
  // via cro_session below, is the sole authority for that. A Supabase outage must never lock out a
  // user TED has already vouched for.
  await supabase.auth.getUser().catch(() => {})

  const pathname = request.nextUrl.pathname
  const isProtectedPage = pathname.startsWith('/dashboard')

  const session = await verifyCroSession(request.cookies.get(CRO_SESSION_COOKIE)?.value)
  const authenticated = !!session

  // Any response other than plain `supabaseResponse` must carry its cookies forward explicitly —
  // NextResponse.redirect()/json() start a brand-new response, so a Supabase refresh recorded on
  // `supabaseResponse` above would otherwise never reach the browser.
  function withCookies(response: NextResponse) {
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie))
    return response
  }

  if (!authenticated && isProtectedPage) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return withCookies(NextResponse.redirect(url))
  }

  if (!authenticated && isProtectedApi(pathname)) {
    return withCookies(NextResponse.json({ error: 'unauthorized' }, { status: 401 }))
  }

  // If user is signed in and visits login page, redirect to dashboard
  if (
    authenticated &&
    (pathname === '/login' || pathname === '/')
  ) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return withCookies(NextResponse.redirect(url))
  }

  return supabaseResponse
}
