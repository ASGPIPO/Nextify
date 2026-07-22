import { cookies } from 'next/headers';
import { draftMode } from 'next/headers';
import { jwtVerify, createRemoteJWKSet } from 'jose';
import { cache } from 'react';

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let cachedTeamDomain: string | null = null;

function getJWKS() {
  const TEAM_DOMAIN = process.env.TEAM_DOMAIN;
  if (!TEAM_DOMAIN) {
    throw new Error('TEAM_DOMAIN environment variable is missing');
  }
  if (!jwks || cachedTeamDomain !== TEAM_DOMAIN) {
    const jwksUrl = new URL(`https://${TEAM_DOMAIN}.cloudflareaccess.com/cdn-cgi/access/certs`);
    jwks = createRemoteJWKSet(jwksUrl);
    cachedTeamDomain = TEAM_DOMAIN;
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
    const JWKS = getJWKS();
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://${TEAM_DOMAIN}.cloudflareaccess.com`,
      audience: AUDIENCE_TAG,
      algorithms: ['RS256'],
    });

    const email = typeof payload.email === 'string' ? payload.email : null;
    if (email && ADMIN_EMAILS.includes(email)) {
      return true;
    }

    console.debug(`User ${email} is not in admin list:`, ADMIN_EMAILS);
    return false;
  } catch (error) {
    console.error('JWT verification failed:', error);
    return false;
  }
}

export const isAdmin = cache(async () => {
  if (process.env.NODE_ENV === 'development' && process.env.LOCAL_ADMIN === '1') {
    return true;
  }

  const { isEnabled } = await draftMode();
  return isEnabled;
});
