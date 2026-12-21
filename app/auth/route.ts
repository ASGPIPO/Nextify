import { cookies, draftMode } from 'next/headers';
import { NextResponse } from 'next/server';
import { verifyCloudflareAccess } from '@/lib/server/auth';

export async function GET(request: Request) {
  // Check token via cookies (CF sets it on domain)
  const cookieStore = await cookies();
  const token = cookieStore.get('CF_Authorization')?.value;
  
  const isAuthorized = await verifyCloudflareAccess(token);

  if (!isAuthorized) {
    return new Response('Unauthorized', { status: 401 });
  }

  // Enable Draft Mode
  const draft = await draftMode();
  draft.enable();

  // Redirect to the home page or a provided redirect URL.
  // Resolve first, then require same-origin: this is the only robust check,
  // because WHATWG normalizes "\" to "/" in special schemes (so "/\evil.com"
  // would otherwise redirect off-site).
  const reqUrl = new URL(request.url);
  const raw = reqUrl.searchParams.get('redirect') || '/';
  const home = new URL('/', request.url);
  let target = home;
  try {
    target = new URL(raw, request.url);
  } catch {}
  const safe = target.origin === reqUrl.origin ? target : home;

  return NextResponse.redirect(safe);
}
