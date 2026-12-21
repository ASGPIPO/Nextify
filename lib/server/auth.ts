import "server-only";
import { cookies, draftMode } from 'next/headers';
import { jwtVerify, createRemoteJWKSet } from 'jose';
import { cache } from 'react';

const jwksByTeam = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getJWKS(teamDomain: string) {
  let jwks = jwksByTeam.get(teamDomain);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}.cloudflareaccess.com/cdn-cgi/access/certs`));
    jwksByTeam.set(teamDomain, jwks);
  }
  return jwks;
}

export async function verifyCloudflareAccess(token: string | undefined): Promise<boolean> {
  if (process.env.NODE_ENV === 'development' && process.env.LOCAL_ADMIN === '1') {
    return true;
  }

  if (!token) {
    return false;
  }

  const TEAM_DOMAIN = process.env.TEAM_DOMAIN;
  const AUDIENCE_TAG = process.env.CF_ACCESS_AUD;
  const ADMIN_EMAILS = (process.env.ADMIN_EMAILS ?? '').split(',').map(e => e.trim()).filter(Boolean);

  if (!TEAM_DOMAIN || !AUDIENCE_TAG || ADMIN_EMAILS.length === 0) {
    console.error('Missing required environment variables for CF Access auth');
    return false;
  }

  try {
    const JWKS = getJWKS(TEAM_DOMAIN);
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://${TEAM_DOMAIN}.cloudflareaccess.com`,
      audience: AUDIENCE_TAG,
      algorithms: ['RS256'],
    });

    const email = typeof payload.email === 'string' ? payload.email : null;
    if (email && ADMIN_EMAILS.includes(email)) {
      return true;
    }

    console.debug(`User ${email} is not in admin list`);
    return false;
  } catch (error) {
    console.error('JWT verification failed:', error);
    return false;
  }
}

export const isAdmin = cache(async () => {
  if (process.env.STATIC_EXPORT === '1') {
    return false;
  }

  if (process.env.NODE_ENV === 'development' && process.env.LOCAL_ADMIN === '1') {
    return true;
  }

  const { isEnabled } = await draftMode();
  if (!isEnabled) {
    return false;
  }

  // Draft mode is on, but the underlying CF Access JWT may have expired or been
  // revoked since /auth ran. Re-verify the signature (not merely decode) against
  // Cloudflare's JWKS so the admin session auto-expires with the JWT, and a
  // client-forged CF_Authorization cookie can never grant admin.
  const cookieStore = await cookies();
  const token = cookieStore.get('CF_Authorization')?.value;
  return verifyCloudflareAccess(token);
});
