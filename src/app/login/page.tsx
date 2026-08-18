const TED_BASE_URL = process.env.NEXT_PUBLIC_TED_BASE_URL || '';
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || '';

const ERROR_MESSAGES: Record<string, string> = {
  invalid_or_expired_ticket: 'Your TED sign-in link expired before it reached us. Please try again.',
};

export default async function LoginPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ error?: string }>;
}>) {
  const { error } = await searchParams;
  const errorMessage = error ? ERROR_MESSAGES[error] ?? 'Something went wrong signing you in.' : null;

  const returnTo = `${APP_URL}/api/auth/ted-exchange`;
  const tedLoginUrl = TED_BASE_URL
    ? `${TED_BASE_URL}/login?webAuditReturnTo=${encodeURIComponent(returnTo)}`
    : null;

  return (
    <div className="flex-1 flex flex-col w-full px-8 sm:max-w-md justify-center gap-2 mx-auto min-h-screen">
      <div className="bg-white p-8 rounded-[2rem] shadow-sm border border-slate-100 flex flex-col items-center gap-4 text-center">
        <div className="w-12 h-12 rounded-2xl bg-black text-white flex items-center justify-center text-xl font-bold">
          g
        </div>
        <h1 className="text-2xl font-bold text-slate-900">Growth99</h1>
        <p className="text-sm font-semibold text-slate-500 -mt-2">CRO Website Audit</p>

        {errorMessage && (
          <div className="w-full rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm px-4 py-3">
            {errorMessage}
          </div>
        )}

        {tedLoginUrl ? (
          <a
            href={tedLoginUrl}
            className="w-full bg-black hover:bg-slate-800 text-white rounded-xl px-4 py-3 font-bold transition-all shadow-sm"
          >
            Continue with TED
          </a>
        ) : (
          <div className="w-full rounded-xl bg-amber-50 border border-amber-100 text-amber-800 text-sm px-4 py-3">
            TED sign-in is not configured for this environment.
          </div>
        )}

        <p className="text-xs text-slate-400">
          You&apos;ll be redirected to TED to sign in, then brought back here automatically.
        </p>
      </div>
    </div>
  );
}
