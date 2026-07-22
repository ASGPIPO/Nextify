// =================================================================================
// 🚀 Blog Configuration
// This file acts as the central configuration for the entire blog.
// Anyone forking this repository should only need to modify this file 
// to instantly personalize the entire site!
// =================================================================================

export const siteConfig = {
  // --------------------------------------------------------
  // 1. Site Metadata & SEO
  // --------------------------------------------------------
  title: "My Blog",                       // The default title of the website
  description: "blog collections",        // The default description / subtitle
  url: "https://your-domain.com",         // The absolute domain URL for SEO & Sitemap
  author: "Your Name",                    // The author name (displayed in Footer and Meta)
  
  // --------------------------------------------------------
  // 2. Navigation & Social Links
  // --------------------------------------------------------
  github: "https://github.com/your-username", // Your GitHub profile URL (used in Header)
  
  // --------------------------------------------------------
  // 3. Blog System Settings
  // --------------------------------------------------------
  // You can extend this config later with more features, e.g.:
  // postsPerPage: 10,
  // enableComments: true,
};

export type SiteConfig = typeof siteConfig;
