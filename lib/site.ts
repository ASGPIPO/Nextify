import { siteConfig } from "@/blog.config";

/**
 * Canonical site URL (no trailing slash). Used for RSS, search, etc.
 *
 * Overridden by NEXT_PUBLIC_SITE_URL build-time env variable.
 * Set this env when migrating to a real domain, no code change needed.
 */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? siteConfig.url;
