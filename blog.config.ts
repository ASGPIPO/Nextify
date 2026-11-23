// =================================================================================
// 🚀 Blog Configuration
// Site identity is read from NEXT_PUBLIC_* environment variables (build-time),
// so this file is identical across the public template and private deployments —
// no per-repo scrubbing needed. Set values via `.env.local` (dev) or your CI's
// environment (see `.env.example`). Falls back to generic placeholders.
// =================================================================================

const configuredPostsPerPage = Number(process.env.POSTS_PER_PAGE);

export const siteConfig = {
  // --------------------------------------------------------
  // 1. Site Metadata & SEO (build-time baked into static pages)
  // --------------------------------------------------------
  title: process.env.NEXT_PUBLIC_SITE_TITLE || "Your Site Title",
  description: process.env.NEXT_PUBLIC_SITE_DESCRIPTION || "Your blog description",
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://your-domain.com",
  author: process.env.NEXT_PUBLIC_SITE_AUTHOR || "Your Name",

  // --------------------------------------------------------
  // 2. Navigation & Social Links
  // --------------------------------------------------------
  github: process.env.NEXT_PUBLIC_SITE_GITHUB || "https://github.com/your-username",

  // --------------------------------------------------------
  // 3. Blog System Settings
  // --------------------------------------------------------
  postsPerPage:
    Number.isSafeInteger(configuredPostsPerPage) && configuredPostsPerPage > 0
      ? configuredPostsPerPage
      : 40,
};

export type SiteConfig = typeof siteConfig;
