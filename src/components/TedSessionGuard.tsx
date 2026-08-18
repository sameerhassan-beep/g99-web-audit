'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

const RECHECK_INTERVAL_MS = 3 * 60 * 1000;
const TED_BASE_URL = process.env.NEXT_PUBLIC_TED_BASE_URL || '';

type SilentCheckMessage =
  | { status: 'ok'; ticket: string }
  | { status: 'unauthenticated' }
  | { status: 'error' };

/**
 * Keeps this CRO session honest against TED without ever navigating the tab away — a full-page
 * redirect round trip (the only other way to ask TED anything, since its JWT lives in TED's own
 * localStorage and is unreachable from this origin) would abort an in-progress /api/audit stream.
 *
 * A hidden iframe loads TED's /sso/silent-check, which runs on TED's own origin and can read its
 * own localStorage, then postMessages back whether this browser is still signed into TED. See
 * TED's SsoSilentCheckComponent for the other half of this handshake.
 */
export function TedSessionGuard() {
  const router = useRouter();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!TED_BASE_URL) return; // SSO not configured for this environment — nothing to guard.

    const tedOrigin = new URL(TED_BASE_URL).origin;
    const target = window.location.origin;
    const silentCheckUrl = `${TED_BASE_URL}/sso/silent-check?target=${encodeURIComponent(target)}`;

    async function handleUnauthenticated() {
      // /api/auth/logout clears cro_session (the sole access authority) plus, best-effort, the
      // Supabase session riding alongside it.
      await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
      router.push('/login');
    }

    async function handleTicket(ticket: string) {
      await fetch('/api/auth/ted-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket }),
      }).catch(() => {
        // A network hiccup refreshing cro_session isn't a TED logout — the next tick retries, and
        // cro_session's own (much longer) expiry is the real backstop if refreshes keep failing.
      });
    }

    function onMessage(event: MessageEvent) {
      if (event.origin !== tedOrigin) return;
      const data = event.data as SilentCheckMessage;
      if (!data || typeof data.status !== 'string') return;

      if (data.status === 'unauthenticated') {
        void handleUnauthenticated();
      } else if (data.status === 'ok') {
        void handleTicket(data.ticket);
      }
      // 'error' (mint failed transiently): ignore, retry next tick.
    }

    function runCheck() {
      const iframe = iframeRef.current;
      if (!iframe) return;
      // Reassigning src (rather than reusing a stale loaded frame) forces TED to re-read its own
      // current localStorage state on every tick instead of reporting a cached first answer.
      iframe.src = silentCheckUrl;
    }

    window.addEventListener('message', onMessage);
    const interval = setInterval(runCheck, RECHECK_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runCheck();
    };
    document.addEventListener('visibilitychange', onVisibility);

    runCheck();

    return () => {
      window.removeEventListener('message', onMessage);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!TED_BASE_URL) return null;

  return <iframe ref={iframeRef} title="ted-sso-silent-check" style={{ display: 'none' }} />;
}
