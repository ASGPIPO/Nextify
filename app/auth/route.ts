import { cookies, draftMode } from 'next/headers';
import { NextResponse } from 'next/server';
import { verifyCloudflareAccess } from '@/lib/auth';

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

  // Redirect to the home page or a provided redirect URL
  const { searchParams } = new URL(request.url);
  const redirectUrl = searchParams.get('redirect') || '/';
  return NextResponse.redirect(new URL(redirectUrl, request.url));
}
