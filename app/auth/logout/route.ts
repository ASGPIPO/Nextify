import { draftMode } from 'next/headers';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return new Response('Forbidden', { status: 403 });
  }

  const draft = await draftMode();
  draft.disable();

  const teamDomain = process.env.TEAM_DOMAIN;
  if (!teamDomain) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  // Redirect to Cloudflare Access logout URL
  return NextResponse.redirect(`https://${teamDomain}.cloudflareaccess.com/cdn-cgi/access/logout`);
}
