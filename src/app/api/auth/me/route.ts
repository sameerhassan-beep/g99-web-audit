import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { CRO_SESSION_COOKIE } from '@/lib/ted/constants';
import { verifyCroSession } from '@/lib/ted/session';

// Lets client components (the profile menu) show who's signed in, purely from cro_session — never
// from Supabase — so the identity shown always matches what actually gates access.
export async function GET() {
  const session = await verifyCroSession((await cookies()).get(CRO_SESSION_COOKIE)?.value);
  if (!session) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ email: session.email, name: session.name, photo: session.photo });
}
