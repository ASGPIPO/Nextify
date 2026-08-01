import { siteConfig } from "@/blog.config";

/**
 * Canonical site URL (no trailing slash). Used for RSS, search, etc.
 *
 * Source: NEXT_PUBLIC_SITE_URL env (build-time), via siteConfig.
 * See `.env.example` for local dev setup.
 */
export const SITE_URL = siteConfig.url;
